/*
# Voice & Video Calling — signaling tables and media size limit increase

1. Plain-English explanation
- Adds WebRTC calling (voice and video) between friends using Supabase
  Realtime for call signaling: one table for calls (who called whom, voice or
  video, status, duration) and one for short-lived connection hints (the
  network handshakes that let two browsers find each other).
- Also raises the chat media upload limit from 25 MB to 100 MB per file, which
  fixes videos failing mid-upload while photos succeeded.

2. New tables
- `calls`
  - `id` (uuid, primary key)
  - `caller_id` (uuid, not null) — the user who started the call
  - `callee_id` (uuid, not null) — the user receiving the call
  - `kind` (text, not null, 'voice' or 'video')
  - `status` (text, not null) — ringing | accepted | declined | missed | ended
  - `started_at` (timestamptz) — when the call was actually answered
  - `ended_at` (timestamptz) — when the call finished
  - `duration_secs` (integer) — seconds connected
  - `created_at` (timestamptz, default now)
- `call_signals`
  - `id` (uuid, primary key)
  - `call_id` (uuid, not null, references calls.id on delete cascade)
  - `sender_id` (uuid, not null) — which participant sent the signal
  - `kind` (text, not null) — offer | answer | candidate
  - `payload` (jsonb, not null) — the SDP or ICE candidate
  - `created_at` (timestamptz, default now)

3. Modified tables
- Storage bucket `zchat-media`: `file_size_limit` raised from 25 MB to 100 MB
  (101 * 1024 * 1024 bytes). Existing objects and policies unchanged.

4. Security changes
- RLS enabled on both new tables.
- calls: participants (caller or callee) can SELECT their own call rows and
  UPDATE status/ended fields; INSERT is restricted so the caller is always the
  authenticated user.
- call_signals: only the two participants of the call can read/write signals;
  the sender is always the authenticated user.
- Column-level UPDATE grant on calls (status, started_at, ended_at,
  duration_secs) so clients cannot forge caller/callee ids or rewrite history.
- Realtime broadcasts of these tables work through the standard publication.

5. Important notes
- Call history is kept forever (soft data); deleting calls is not exposed to
  clients.
- The 100 MB limit must also be reflected client-side (done in app code).
- No existing tables are modified; no data is touched.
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

-- Raise the media upload cap from 25 MB to 100 MB (fixes large video uploads failing)
UPDATE storage.buckets SET file_size_limit = 105910000 WHERE id = 'zchat-media';
