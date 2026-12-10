/*
# Fix auth signup — "Database error saving new user"

- Recreate `profiles_select_all` with `TO anon, authenticated` so the
  pre-signup username availability check works for unauthenticated users.
- Recreate `handle_new_user` with `SET search_path = public` and duplicate
  username handling (random suffix).
*/

DROP POLICY IF EXISTS "profiles_select_all" ON profiles;
CREATE POLICY "profiles_select_all"
  ON profiles FOR SELECT TO anon, authenticated
  USING (true);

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

  v_suffix := '';
  WHILE EXISTS (SELECT 1 FROM profiles WHERE username = v_username || v_suffix) LOOP
    v_suffix := '_' || substr(md5(random()::text), 1, 6);
  END LOOP;

  INSERT INTO profiles (id, username, full_name)
  VALUES (NEW.id, v_username || v_suffix, v_full_name);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();