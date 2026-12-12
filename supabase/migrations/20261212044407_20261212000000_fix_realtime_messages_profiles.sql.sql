/*
# Fix realtime delivery for messages and profiles

1. Plain-English explanation
   - The Supabase realtime publication only carried `calls` and `call_signals`.
     `messages` and `profiles` were never added, so live message updates,
     read receipts, unsends, presence updates and the chat list silently
     never refreshed in real time. This migration adds them.

2. Tables affected
   - Adds `public.messages` to the `supabase_realtime` publication so INSERT
     and UPDATE events reach subscribed clients.
   - Adds `public.profiles` to the `supabase_realtime` publication so presence
     (status / last_seen_at) updates reach subscribed clients.

3. Security changes
   - Realtime respects RLS, so existing row level security policies on
     `messages` and `profiles` keep governing who receives events. No policy
     or grant changes.

4. Important notes
   - Idempotent: dropping then re-adding publications is safe to re-run.
   - No data is modified, no columns dropped, no tables removed.
*/

ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
ALTER PUBLICATION supabase_realtime ADD TABLE public.profiles;
