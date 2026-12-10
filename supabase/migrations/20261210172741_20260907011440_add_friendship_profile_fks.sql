/*
# Add foreign keys from friendships to profiles

- Adds FK `friendships_requester_id_profiles_fkey` and
  `friendships_addressee_id_profiles_fkey` so PostgREST can resolve
  `requester` / `addressee` embeds against the `profiles` table.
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