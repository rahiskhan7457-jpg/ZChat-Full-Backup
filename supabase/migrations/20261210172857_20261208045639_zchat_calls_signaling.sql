/*
# Voice & Video Calling — signaling tables and media size limit increase

- New tables `calls` and `call_signals` for WebRTC call signaling over Supabase
  Realtime, with participant-scoped RLS and column-level UPDATE grants.
- Raises the zchat-media bucket size limit from 25 MB to 100 MB.
*/

CREATE TABLE IF NOT EXISTS calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  caller_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  callee_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'voice' CHECK (kind IN ('voice','video')),
  status text NOT NULL DEFAULT 'ringing' CHECK (status IN ('ringing','accepted','declined','missed','ended')),
  started_at timestamptz,
  ended_at timestamptz,
  duration_secs integer,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS call_signals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  call_id uuid NOT NULL REFERENCES calls(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('offer','answer','candidate')),
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS calls_caller_idx ON calls (caller_id, created_at DESC);
CREATE INDEX IF NOT EXISTS calls_callee_idx ON calls (callee_id, created_at DESC);
CREATE INDEX IF NOT EXISTS call_signals_call_idx ON call_signals (call_id, created_at);

ALTER TABLE calls ENABLE ROW LEVEL SECURITY;
ALTER TABLE call_signals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "calls_select_participant" ON calls;
CREATE POLICY "calls_select_participant" ON calls FOR SELECT
TO authenticated
USING (auth.uid() = caller_id OR auth.uid() = callee_id);

DROP POLICY IF EXISTS "calls_insert_caller" ON calls;
CREATE POLICY "calls_insert_caller" ON calls FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = caller_id);

DROP POLICY IF EXISTS "calls_update_participant" ON calls;
CREATE POLICY "calls_update_participant" ON calls FOR UPDATE
TO authenticated
USING (auth.uid() = caller_id OR auth.uid() = callee_id)
WITH CHECK (auth.uid() = caller_id OR auth.uid() = callee_id);

DROP POLICY IF EXISTS "call_signals_select_participant" ON call_signals;
CREATE POLICY "call_signals_select_participant" ON call_signals FOR SELECT
TO authenticated
USING (EXISTS (
  SELECT 1 FROM calls c
  WHERE c.id = call_id AND (c.caller_id = auth.uid() OR c.callee_id = auth.uid())
));

DROP POLICY IF EXISTS "call_signals_insert_participant" ON call_signals;
CREATE POLICY "call_signals_insert_participant" ON call_signals FOR INSERT
TO authenticated
WITH CHECK (
  sender_id = auth.uid() AND EXISTS (
    SELECT 1 FROM calls c
    WHERE c.id = call_id AND (c.caller_id = auth.uid() OR c.callee_id = auth.uid())
  )
);

GRANT SELECT, INSERT, UPDATE ON calls TO authenticated;
GRANT SELECT, INSERT ON call_signals TO authenticated;

REVOKE UPDATE ON calls FROM authenticated;
GRANT UPDATE (status, started_at, ended_at, duration_secs) ON calls TO authenticated;

UPDATE storage.buckets SET file_size_limit = 105910000 WHERE id = 'zchat-media';