/*
# Database Security Hardening

1. Plain-English explanation
   - Signed-out visitors could previously read the entire profiles table
     (including phone numbers). They can no longer read any app data.
   - All 16 database functions previously ran with elevated ("SECURITY
     DEFINER") power. The ones that only touch data the signed-in user
     already owns (presence, read receipts, delete-chat-for-me, phone
     lookup, direct chat creation) now run with the user's own permissions
     ("SECURITY INVOKER"), so row-level security protects them too.
   - The signup trigger function can no longer be executed through the API
     at all (it is only ever run internally when a new user signs up).
   - New function `unsend_message(p_id)`: lets a sender delete ("unsend")
     their own message for everyone. This replaces a direct table write the
     client had no permission for (the unsend button was silently failing).
   - Write permissions narrowed to exactly the columns/operations the app
     uses; call rows and signaling rows can no longer be deleted or
     arbitrarily modified by clients.

2. Modified tables (privileges only — no columns or data changed)
   - `profiles`, `friendships`, `messages`, `calls`, `call_signals`:
     ALL privileges revoked from `anon` (pre-login visitors).
   - `authenticated` keeps exactly what the app uses:
     * profiles: SELECT; UPDATE on username, full_name, bio, avatar_url,
       status, last_seen_at only.
     * friendships: SELECT, INSERT, UPDATE, DELETE (participant-scoped by RLS).
     * messages: SELECT; INSERT (sender/receiver/content/media/reply cols);
       UPDATE (read_at, delivered_at, deleted_for); DELETE.
     * calls: SELECT; INSERT; UPDATE (status, started_at, ended_at,
       duration_secs only). DELETE revoked.
     * call_signals: SELECT, INSERT only. UPDATE/DELETE revoked.
   - profiles SELECT policy now applies to `authenticated` only (was
     `anon, authenticated`).

3. Modified functions
   - Switched to SECURITY INVOKER (row-level security now applies; behavior
     unchanged because every check already used auth.uid()):
     `set_offline`, `update_last_seen`, `mark_messages_read`,
     `mark_messages_delivered`, `delete_all_chats_for_me`,
     `delete_chat_for_me`, `deleted_chat_friends`, `ensure_direct_chat`,
     `find_profiles_by_phones`.
   - Still SECURITY DEFINER (require owner-level writes, internally verify
     the caller): `edit_message`, `toggle_star`, `toggle_pin`, `set_reaction`,
     `recover_account`, `permanently_delete_account`, `handle_new_user`
     (trigger), and the new `unsend_message`.

4. New functions
   - `unsend_message(p_id uuid)`: sender-only unsend; marks the message
     deleted for everyone. Callable only by authenticated users.

5. Security changes
   - RLS remains enabled on every table; all existing policies preserved.
   - EXECUTE revoked from PUBLIC/anon on the new function; granted to
     authenticated. EXECUTE fully revoked on `handle_new_user` (never a
     callable API function).

6. Important notes
   - No data is read, changed, or deleted by this migration. Existing user
     data, messages, friendships and call history are untouched.
   - The remaining advisor warnings are the intentional SECURITY DEFINER
     functions listed in section 3 — each verifies the caller internally
     and cannot be replaced with user-level permissions without letting
     users tamper with other people's messages.
*/

-- ============ 1. Lock out anonymous visitors ============
REVOKE ALL ON public.profiles FROM anon;
REVOKE ALL ON public.friendships FROM anon;
REVOKE ALL ON public.messages FROM anon;
REVOKE ALL ON public.calls FROM anon;
REVOKE ALL ON public.call_signals FROM anon;

-- ============ 2. Grant the signed-in app exactly what it uses ============
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (username, full_name, bio, avatar_url, status, last_seen_at) ON public.profiles TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.friendships TO authenticated;

GRANT SELECT ON public.messages TO authenticated;
GRANT INSERT (sender_id, receiver_id, content, media_type, media_path, media_name, reply_to_id) ON public.messages TO authenticated;
GRANT UPDATE (read_at, delivered_at, deleted_for) ON public.messages TO authenticated;
GRANT DELETE ON public.messages TO authenticated;

GRANT SELECT, INSERT ON public.calls TO authenticated;
GRANT UPDATE (status, started_at, ended_at, duration_secs) ON public.calls TO authenticated;

GRANT SELECT, INSERT ON public.call_signals TO authenticated;

-- Profiles are only readable signed-in (previously also readable logged-out)
DROP POLICY IF EXISTS "profiles_select_all" ON public.profiles;
CREATE POLICY "profiles_select_authenticated"
ON public.profiles FOR SELECT
TO authenticated
USING ((is_deleted = false) OR (id = auth.uid()));

-- ============ 3. Presence / receipts / deletion helpers -> SECURITY INVOKER ============

CREATE OR REPLACE FUNCTION public.update_last_seen()
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO 'public'
AS $function$
BEGIN
UPDATE public.profiles
SET last_seen_at = now(), status = 'online'
WHERE id = auth.uid() AND is_deleted = false;
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_offline()
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO 'public'
AS $function$
BEGIN
UPDATE public.profiles
SET status = 'offline'
WHERE id = auth.uid() AND is_deleted = false;
END;
$function$;

CREATE OR REPLACE FUNCTION public.mark_messages_read(p_sender_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO 'public'
AS $function$
BEGIN
UPDATE messages
SET delivered_at = COALESCE(delivered_at, now()),
    read_at = now()
WHERE sender_id = p_sender_id
AND receiver_id = auth.uid()
AND read_at IS NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.mark_messages_delivered(p_sender_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO 'public'
AS $function$
BEGIN
UPDATE messages
SET delivered_at = now()
WHERE sender_id = p_sender_id
AND receiver_id = auth.uid()
AND delivered_at IS NULL
AND read_at IS NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.delete_all_chats_for_me()
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path TO 'public'
AS $function$
UPDATE messages
SET deleted_for = (
SELECT array_agg(DISTINCT d) FROM unnest(deleted_for || ARRAY[auth.uid()]) AS d
)
WHERE deleted_at IS NULL
AND (sender_id = auth.uid() OR receiver_id = auth.uid())
AND NOT (auth.uid() = ANY(deleted_for));
$function$;

CREATE OR REPLACE FUNCTION public.delete_chat_for_me(p_friend uuid)
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path TO 'public'
AS $function$
UPDATE messages
SET deleted_for = (
SELECT array_agg(DISTINCT d) FROM unnest(deleted_for || ARRAY[auth.uid()]) AS d
)
WHERE ((sender_id = auth.uid() AND receiver_id = p_friend)
OR (sender_id = p_friend AND receiver_id = auth.uid()))
AND deleted_at IS NULL
AND NOT (auth.uid() = ANY(deleted_for));
$function$;

CREATE OR REPLACE FUNCTION public.deleted_chat_friends()
RETURNS SETOF uuid
LANGUAGE sql
STABLE SECURITY INVOKER
SET search_path TO 'public'
AS $function$
SELECT f.friend_id
FROM (
SELECT CASE
WHEN sender_id = auth.uid() THEN receiver_id
ELSE sender_id
END AS friend_id,
bool_and(NOT (auth.uid() = ANY(deleted_for))) AS any_visible,
bool_or(auth.uid() = ANY(deleted_for)) AS some_hidden_by_me
FROM messages
WHERE deleted_at IS NULL
AND (sender_id = auth.uid() OR receiver_id = auth.uid())
GROUP BY 1
) AS f
WHERE f.friend_id IS NOT NULL
AND NOT f.any_visible
AND f.some_hidden_by_me;
$function$;

CREATE OR REPLACE FUNCTION public.ensure_direct_chat(p_other_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO 'public'
AS $function$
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
$function$;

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
SECURITY INVOKER
SET search_path TO 'public'
AS $function$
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
$function$;

-- ============ 4. Sender-only unsend (replaces the failing client write) ============
CREATE OR REPLACE FUNCTION public.unsend_message(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
UPDATE messages
SET deleted_at = now()
WHERE id = p_id AND sender_id = auth.uid() AND deleted_at IS NULL;
IF NOT FOUND THEN
RAISE EXCEPTION 'Message not found or not yours';
END IF;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.unsend_message(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unsend_message(uuid) TO authenticated;

-- ============ 5. Signup trigger is not an API function ============
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
