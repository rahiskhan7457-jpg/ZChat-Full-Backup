/*
# Phone Auth + Soft-Delete Migration

## Purpose
Convert ZChat from email/password to phone-number/OTP authentication and add a safe
soft-delete/recovery system for account deletion.

## 1. profiles table changes
- `phone` (text, nullable, unique) — stores the normalized E.164 phone number.
  Nullable because existing rows created before this migration won't have one;
  new phone-auth signups will always populate it.
- `is_deleted` (boolean, default false) — soft-delete flag.
  When true the account is "deactivated": invisible in search/friends but
  data (friends, messages, profile) is preserved for recovery.
- `deleted_at` (timestamptz, nullable) — timestamp of soft-delete, used to
  enforce the recovery window.
- `deleted_until` (timestamptz, nullable) — the deadline after which the
  account can be permanently purged. Defaults to deleted_at + 30 days.
- Unique index on `phone` WHERE is_deleted = false — ensures one active
  account per phone number while allowing multiple soft-deleted rows with
  the same phone (so the phone can be recovered).

## 2. Trigger update
- `handle_new_user()` — updated to read `phone` from `raw_user_meta_data` (set
  by Supabase phone auth) and populate the `phone` column on the profile.
  Also handles username uniqueness for phone-based signups where no
  username is provided (generates one from the phone number).

## 3. Security / RLS
- profiles SELECT: already `TO anon, authenticated USING (true)` — updated
  to exclude soft-deleted profiles from the public view (deleted accounts
  should not appear in search or friend lists), but the owner can still see
  their own deleted profile.
- profiles UPDATE: unchanged (owner only).
- No new tables created. No data lost.

## 4. Recovery function
- `recover_account(p_phone text)` — SECURITY DEFINER function that un-deletes
  a soft-deleted account when the same phone number re-verifies via OTP.
  Clears is_deleted, deleted_at, deleted_until. Returns the user's profile id.

## 5. Permanent-delete function
- `permanently_delete_account()` — SECURITY DEFINER function that hard-deletes
  the calling user's auth.users row (cascades to profiles, friendships,
  messages). Irreversible.

## 6. Important notes
- The existing `on_auth_user_created` trigger is reused (dropped + recreated).
- `handle_new_user` now also checks if a soft-deleted profile exists for the
  same phone number; if so, it reactivates that profile instead of creating
  a new one (prevents duplicate accounts on recovery).
- All functions use `SECURITY DEFINER` with `SET search_path = public`.
*/

-- 1. Add columns to profiles
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS phone text;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS is_deleted boolean NOT NULL DEFAULT false;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS deleted_until timestamptz;

-- Unique index on phone for active (non-deleted) accounts only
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

  -- Check if a soft-deleted profile exists for this phone number (recovery case)
  IF v_phone IS NOT NULL THEN
    SELECT * INTO v_existing_profile
    FROM profiles
    WHERE phone = v_phone AND is_deleted = true
    LIMIT 1;

    IF FOUND THEN
      -- Reactivate the existing profile: update its id to match the new auth user
      -- This preserves all friends, messages, and profile data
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

  -- Generate username if not provided
  IF v_username = '' THEN
    IF v_phone IS NOT NULL THEN
      v_username := 'user_' || replace(replace(v_phone, '+', ''), ' ', '');
    ELSE
      v_username := 'user_' || substr(md5(random()::text), 1, 8);
    END IF;
  END IF;

  -- Generate full_name if not provided
  IF v_full_name = '' THEN
    v_full_name := v_username;
  END IF;

  -- Ensure username uniqueness
  v_suffix := '';
  WHILE EXISTS (SELECT 1 FROM profiles WHERE username = v_username || v_suffix) LOOP
    v_suffix := '_' || substr(md5(random()::text), 1, 6);
  END LOOP;

  INSERT INTO profiles (id, username, full_name, phone)
  VALUES (NEW.id, v_username || v_suffix, v_full_name, v_phone);

  RETURN NEW;
END;
$$;

-- Recreate the trigger
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 3. Update profiles_select_all to hide soft-deleted profiles from public view
-- but allow the owner to see their own deleted profile
DROP POLICY IF EXISTS "profiles_select_all" ON profiles;
CREATE POLICY "profiles_select_all"
  ON profiles FOR SELECT TO anon, authenticated
  USING (is_deleted = false OR id = auth.uid());

-- 4. Recovery function — called after OTP verification to reactivate account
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

-- 5. Soft-delete function — marks account as deleted (recoverable)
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

-- 6. Permanent-delete function — irreversibly removes the account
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

-- 7. Update presence functions to not update soft-deleted profiles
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

-- 8. Add index for phone lookups
CREATE INDEX IF NOT EXISTS idx_profiles_phone ON profiles(phone) WHERE is_deleted = false;