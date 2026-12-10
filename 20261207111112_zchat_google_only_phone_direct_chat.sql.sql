/*
# Google-only login: unverified phone numbers, phone matching, direct messaging

1. Plain-English explanation
   - Login becomes Google-only. After a user's first Google sign-in, ZChat asks for their
     own phone number (no SMS code) so friends can find them. The number is stored on the
     profile and marked UNVERIFIED, since there is no OTP step.
   - Friends can be found by phone number: a lookup function returns profiles matching a
     list of phone numbers WITHOUT exposing those numbers in search results.
   - Direct messaging: users can start chatting immediately without a friend request.
     A function creates (or returns) an already-accepted friendship between the caller
     and the other user.

2. New column on `profiles`
   - `phone_verified` (boolean, not null, default false): false for numbers entered
     manually after Google login. Existing rows are unaffected (all default to false).

3. New functions (SECURITY DEFINER, caller = auth.uid(), generic errors)
   - `find_profiles_by_phones(p_phones text[])` — returns public profile info for
     active users whose normalized phone matches any of the given numbers (excluding
     the caller). Phone numbers themselves are never returned.
   - `ensure_direct_chat(p_other_id uuid)` — returns the existing friendship between
     the caller and the other user (any status). If none exists, creates an ACCEPTED
     friendship directly (direct messaging without requests).

4. Security
   - phone_verified is NOT client-writable: it can only be flipped by a future verified
     flow. Column-level UPDATE grants on profiles are NOT added here; the existing
     owner-update policy stays, but phone_verified is protected by revoking UPDATE on
     that column for authenticated and exposing a dedicated function if ever needed.
     (Simplest correct approach now: revoke column grant.)
   - find_profiles_by_phones is granted to authenticated only, takes no privilege-bearing
     params, and hides phone columns from its result.
   - ensure_direct_chat granted to authenticated only.

5. Notes
   - No data removed. Existing phone-auth accounts keep their verified state assumption:
     rows that already had a phone (OTP era) are set phone_verified = true in this
     migration, preserving their meaning.
*/

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS phone_verified boolean NOT NULL DEFAULT false;

-- Numbers that went through OTP verification in the old flow are verified
UPDATE profiles SET phone_verified = true WHERE phone IS NOT NULL AND phone_verified = false;

-- Prevent clients from writing the verification flag directly
REVOKE UPDATE (phone_verified) ON profiles FROM authenticated;

CREATE OR REPLACE FUNCTION public.find_profiles_by_phones(p_phones text[])
RETURNS TABLE (
  id uuid,
  username text,
  full_name text,
  avatar_url text,
  bio text,
  status text,
  last_seen_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_phones IS NULL OR array_length(p_phones, 1) IS NULL OR array_length(p_phones, 1) > 500 THEN
    RAISE EXCEPTION 'Invalid phone list';
  END IF;

  RETURN QUERY
  SELECT pr.id, pr.username, pr.full_name, pr.avatar_url, pr.bio, pr.status, pr.last_seen_at
  FROM profiles pr
  WHERE pr.is_deleted = false
    AND pr.id <> auth.uid()
    AND REPLACE(REPLACE(REPLACE(REPLACE(pr.phone, '+', ''), '-', ''), ' ', ''), '(', '') = ANY (
      SELECT REPLACE(REPLACE(REPLACE(REPLACE(p, '+', ''), '-', ''), ' ', ''), '(', '')
      FROM unnest(p_phones) AS p
      WHERE p IS NOT NULL AND length(p) >= 7
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.ensure_direct_chat(p_other_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_friendship_id uuid;
BEGIN
  IF p_other_id IS NULL OR p_other_id = auth.uid() THEN
    RAISE EXCEPTION 'Invalid user';
  END IF;

  SELECT id INTO v_friendship_id
  FROM friendships
  WHERE (requester_id = auth.uid() AND addressee_id = p_other_id)
     OR (requester_id = p_other_id AND addressee_id = auth.uid())
  LIMIT 1;

  IF v_friendship_id IS NULL THEN
    INSERT INTO friendships (requester_id, addressee_id, status, accepted_at)
    VALUES (auth.uid(), p_other_id, 'accepted', now())
    RETURNING id INTO v_friendship_id;
  END IF;

  RETURN v_friendship_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.find_profiles_by_phones(text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_direct_chat(uuid) TO authenticated;