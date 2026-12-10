/*
# Phone Auth + Soft-Delete Migration

- Adds `phone`, `is_deleted`, `deleted_at`, `deleted_until` to profiles with a
  partial unique index on active phone numbers.
- Updates `handle_new_user` for phone auth and soft-delete recovery.
- Hides soft-deleted profiles from public view.
- Adds `recover_account`, `soft_delete_account`, `permanently_delete_account`.
- Presence functions skip soft-deleted profiles.
*/

-- 1. Add columns to profiles
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS phone text;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS is_deleted boolean NOT NULL DEFAULT false;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS deleted_until timestamptz;

DROP INDEX IF EXISTS profiles_phone_active_unique;
CREATE UNIQUE INDEX IF NOT EXISTS profiles_phone_active_unique
  ON profiles (phone)
  WHERE is_deleted = false AND phone IS NOT NULL;

-- 2. Update the handle_new_user trigger function for phone auth
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_phone text;
  v_username text;
  v_full_name text;
  v_suffix text;
  v_existing_profile record;
BEGIN
  v_phone := NEW.phone;
  v_username := COALESCE(NEW.raw_user_meta_data->>'username', '');
  v_full_name := COALESCE(NEW.raw_user_meta_data->>'full_name', '');

  IF v_phone IS NOT NULL THEN
    SELECT * INTO v_existing_profile
    FROM profiles
    WHERE phone = v_phone AND is_deleted = true
    LIMIT 1;

    IF FOUND THEN
      UPDATE profiles
      SET id = NEW.id,
          is_deleted = false,
          deleted_at = NULL,
          deleted_until = NULL,
          status = 'offline',
          last_seen_at = now()
      WHERE id = v_existing_profile.id;

      RETURN NEW;
    END IF;
  END IF;

  IF v_username = '' THEN
    IF v_phone IS NOT NULL THEN
      v_username := 'user_' || replace(replace(v_phone, '+', ''), ' ', '');
    ELSE
      v_username := 'user_' || substr(md5(random()::text), 1, 8);
    END IF;
  END IF;

  IF v_full_name = '' THEN
    v_full_name := v_username;
  END IF;

  v_suffix := '';
  WHILE EXISTS (SELECT 1 FROM profiles WHERE username = v_username || v_suffix) LOOP
    v_suffix := '_' || substr(md5(random()::text), 1, 6);
  END LOOP;

  INSERT INTO profiles (id, username, full_name, phone)
  VALUES (NEW.id, v_username || v_suffix, v_full_name, v_phone);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 3. Hide soft-deleted profiles from public view
DROP POLICY IF EXISTS "profiles_select_all" ON profiles;
CREATE POLICY "profiles_select_all"
  ON profiles FOR SELECT TO anon, authenticated
  USING (is_deleted = false OR id = auth.uid());

-- 4. Recovery function
CREATE OR REPLACE FUNCTION public.recover_account(p_phone text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile_id uuid;
BEGIN
  SELECT id INTO v_profile_id
  FROM profiles
  WHERE phone = p_phone AND is_deleted = true
  ORDER BY deleted_at DESC
  LIMIT 1;

  IF v_profile_id IS NULL THEN
    RETURN NULL;
  END IF;

  UPDATE profiles
  SET is_deleted = false,
      deleted_at = NULL,
      deleted_until = NULL,
      status = 'offline',
      last_seen_at = now()
  WHERE id = v_profile_id;

  RETURN v_profile_id;
END;
$$;

-- 5. Soft-delete function
CREATE OR REPLACE FUNCTION public.soft_delete_account()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE profiles
  SET is_deleted = true,
      deleted_at = now(),
      deleted_until = now() + interval '30 days',
      status = 'offline'
  WHERE id = auth.uid();
END;
$$;

-- 6. Permanent-delete function
CREATE OR REPLACE FUNCTION public.permanently_delete_account()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM auth.users WHERE id = auth.uid();
END;
$$;

-- 7. Presence functions skip soft-deleted profiles
CREATE OR REPLACE FUNCTION public.update_last_seen()
RETURNS void AS $$
BEGIN
  UPDATE public.profiles
  SET last_seen_at = now(), status = 'online'
  WHERE id = auth.uid() AND is_deleted = false;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.set_offline()
RETURNS void AS $$
BEGIN
  UPDATE public.profiles
  SET status = 'offline'
  WHERE id = auth.uid() AND is_deleted = false;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 8. Index for phone lookups
CREATE INDEX IF NOT EXISTS idx_profiles_phone ON profiles(phone) WHERE is_deleted = false;

REVOKE EXECUTE ON FUNCTION public.recover_account(text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.soft_delete_account() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.permanently_delete_account() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.recover_account(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.soft_delete_account() TO authenticated;
GRANT EXECUTE ON FUNCTION public.permanently_delete_account() TO authenticated;