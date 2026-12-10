/*
# Update last_seen_at on auth activity

1. New Functions
- `update_last_seen()` — SECURITY DEFINER function that updates the calling
  user's profile last_seen_at and status='online'. Called from the frontend
  to mark the user as active.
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