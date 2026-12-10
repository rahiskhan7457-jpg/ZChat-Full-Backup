/*
# Google-only login: unverified phone numbers, phone matching, direct messaging

- Adds `phone_verified` (default false) to profiles and blocks direct client
  writes to it.
- Existing rows with a phone (OTP era) are marked verified.
- Adds find_profiles_by_phones and ensure_direct_chat functions.
*/

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS phone_verified boolean NOT NULL DEFAULT false;

UPDATE profiles SET phone_verified = true WHERE phone IS NOT NULL AND phone_verified = false;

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