/*
# Lock down function execution to signed-in users only

- New Postgres functions grant EXECUTE to PUBLIC by default. Several SECURITY
  DEFINER functions were therefore still callable by the anonymous role.
- Revokes EXECUTE from PUBLIC and anon on all caller-facing functions; they
  remain granted to authenticated only (per the original migrations).
- handle_new_user is a trigger function and should never be called directly.
*/

REVOKE EXECUTE ON FUNCTION public.edit_message(uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.toggle_star(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.toggle_pin(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.set_reaction(uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.mark_messages_delivered(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.mark_messages_read(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.ensure_direct_chat(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.find_profiles_by_phones(text[]) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon;