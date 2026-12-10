/*
# Add foreign keys from friendships to profiles

1. Purpose
   The `getPendingRequests` query joins `friendships` to `profiles` via the
   requester using the embed syntax `requester:profiles!friendships_requester_id_fkey(*)`.
   This join fails because the existing FK `friendships_requester_id_fkey` points
   to `auth.users(id)`, NOT to `profiles(id)`. PostgREST cannot infer an indirect
   join path, so the embedded select returns an error and the incoming requests
   list is always empty for the recipient.

2. Changes
   - Add FK `friendships_requester_id_profiles_fkey` from
     `friendships.requester_id` → `profiles(id)` ON DELETE CASCADE.
   - Add FK `friendships_addressee_id_profiles_fkey` from
     `friendships.addressee_id` → `profiles(id)` ON DELETE CASCADE.
   These give PostgREST a direct path to resolve the `requester` / `addressee`
   embeds against the `profiles` table.

3. Notes
   - The existing FKs to `auth.users` are kept; the new FKs are additive.
   - Profiles are auto-created on signup via the `handle_new_user` trigger, so
     the referenced profile row always exists before a friendship is inserted.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'friendships_requester_id_profiles_fkey'
      AND conrelid = 'public.friendships'::regclass
  ) THEN
    ALTER TABLE public.friendships
      ADD CONSTRAINT friendships_requester_id_profiles_fkey
      FOREIGN KEY (requester_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'friendships_addressee_id_profiles_fkey'
      AND conrelid = 'public.friendships'::regclass
  ) THEN
    ALTER TABLE public.friendships
      ADD CONSTRAINT friendships_addressee_id_profiles_fkey
      FOREIGN KEY (addressee_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
  END IF;
END $$;
