/*
# Add calls and call_signals to the realtime publication

1. Plain-English explanation
   - Supabase Realtime only broadcasts changes for tables listed in the
     `supabase_realtime` publication. `calls` and `call_signals` were created
     but never added, so:
     - the callee never received the caller's connection handshake reliably
       (the caller's early signal rows were not pushed), and
     - neither side was told when the other person declined or hung up —
       the caller's screen stayed on "Connecting…" until timeout.
   - Adding both tables makes call status changes (accept/decline/end) and
     signaling messages broadcast instantly to the other participant.

2. Changes
   - `ALTER PUBLICATION supabase_realtime ADD TABLE public.calls`
   - `ALTER PUBLICATION supabase_realtime ADD TABLE public.call_signals`
   - Wrapped in a DO block so re-running is safe.

3. Notes
   - Row-level security on both tables already restricts payloads to call
     participants (Realtime respects RLS for postgres_changes).
   - No data is modified.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'calls'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.calls;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'call_signals'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.call_signals;
  END IF;
END $$;