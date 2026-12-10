/*
# Update last_seen_at on auth activity

1. New Functions
- `update_last_seen()` — marks the calling user online and updates last_seen_at.
- `set_offline()` — marks the calling user offline.
*/

CREATE OR REPLACE FUNCTION public.update_last_seen()
RETURNS void AS $$
BEGIN
  UPDATE public.profiles
  SET last_seen_at = now(), status = 'online'
  WHERE id = auth.uid();
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.set_offline()
RETURNS void AS $$
BEGIN
  UPDATE public.profiles
  SET status = 'offline'
  WHERE id = auth.uid();
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

REVOKE EXECUTE ON FUNCTION public.update_last_seen() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.set_offline() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_last_seen() TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_offline() TO authenticated;