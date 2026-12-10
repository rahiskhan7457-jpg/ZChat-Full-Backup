/*
# Fix auth signup — "Database error saving new user"

1. Root Cause
   The `profiles_select_all` SELECT policy was scoped `TO authenticated`
   only. The `signUp` flow in the frontend pre-checks username availability
   by querying `profiles` BEFORE the user is signed in — i.e. as the `anon`
   role. RLS blocked the query, it silently returned nothing, and the
   duplicate-username check always passed. When a duplicate username was
   submitted, `auth.signUp()` created the auth user, the `handle_new_user`
   trigger fired, the INSERT into `profiles` hit the UNIQUE constraint on
   `username`, and the resulting exception surfaced to the client as
   "Database error saving new user".

2. Changes
   a. Recreate `profiles_select_all` with `TO anon, authenticated` so the
      pre-signup username availability check (and the live check on the
      signup form) work for unauthenticated users. Profile data (username,
      full_name, avatar, bio, status) is intentionally public in this social
      chat app — all authenticated users can already read all profiles.
   b. Recreate `handle_new_user` with `SET search_path = public` (fixes the
      security advisor warning about mutable search_path).
   c. Make `handle_new_user` handle duplicate usernames by appending a short
      random suffix, so a race condition between the pre-check and the
      trigger never causes a constraint violation.

3. Notes
   - No data is lost. No tables or columns are dropped or renamed.
   - The existing `on_auth_user_created` trigger is reused (dropped and
     recreated pointing at the updated function).
*/

-- a. Allow anon to read profiles (for pre-signup username checks)
DROP POLICY IF EXISTS "profiles_select_all" ON profiles;
CREATE POLICY "profiles_select_all"
  ON profiles FOR SELECT TO anon, authenticated
  USING (true);

-- b + c. Recreate handle_new_user with search_path and duplicate handling
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_username text;
  v_full_name text;
  v_suffix text;
BEGIN
  v_username := COALESCE(NEW.raw_user_meta_data->>'username', split_part(NEW.email, '@', 1));
  v_full_name := COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1));

  -- If username is already taken, append a short random suffix
  v_suffix := '';
  WHILE EXISTS (SELECT 1 FROM profiles WHERE username = v_username || v_suffix) LOOP
    v_suffix := '_' || substr(md5(random()::text), 1, 6);
  END LOOP;

  INSERT INTO profiles (id, username, full_name)
  VALUES (NEW.id, v_username || v_suffix, v_full_name);

  RETURN NEW;
END;
$$;

-- Recreate the trigger (function signature unchanged)
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
