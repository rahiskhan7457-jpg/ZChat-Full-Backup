/*
# Fix friend search by phone number (country-code tolerant matching)

1. Plain-English explanation
   - Searching for friends by phone number previously required entering the
     number with its leading "+" country code exactly as stored (e.g.
     +916397980322). Entering 6397980322 or +91 63979 80322 failed. Now the
     server compares only the LAST 10 DIGITS of each number, so any of these
     forms match the same person.

2. Modified functions
   - `find_profiles_by_phones(p_phones text[])` — rewritten. Normalization now
     strips every non-digit and compares the trailing 10 digits (standard
     mobile number length; covers +91 India numbers where users omit the
     country code). Numbers shorter than 10 digits are still rejected as
     invalid. Result columns unchanged (no phone numbers are ever returned).

3. Security changes
   - Function stays SECURITY DEFINER with a fixed search_path, callable only
     by authenticated users (execute grant re-asserted; revoked from PUBLIC
     and anon). It excludes the caller and soft-deleted profiles, same as
     before.

4. Important notes
   - No tables or columns changed, no data touched. Existing stored phone
     numbers keep working; both sides of the comparison normalize the same
     way, so matching is consistent regardless of how either user typed the
     number.
*/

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
    AND RIGHT(REGEXP_REPLACE(COALESCE(pr.phone, ''), '[^0-9]', ''), 10) = ANY (
      SELECT RIGHT(REGEXP_REPLACE(p, '[^0-9]', ''), 10)
      FROM unnest(p_phones) AS p
      WHERE p IS NOT NULL AND length(REGEXP_REPLACE(p, '[^0-9]', '')) >= 10
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.find_profiles_by_phones(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.find_profiles_by_phones(text[]) TO authenticated;
