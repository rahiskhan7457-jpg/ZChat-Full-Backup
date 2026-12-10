/*
# Delete Chat (my side only) — server functions

1. Plain-English explanation
- WhatsApp-style "Delete Chat" hides an entire conversation from ME only.
- Messages are single shared rows (sender + receiver), so we must NOT delete rows.
- Instead we add MY user id to each message's existing `deleted_for uuid[]` list.
- The table's existing SELECT policy already hides any row whose `deleted_for`
  contains the caller, so the conversation disappears only for the caller.
- The other user's copy and history remain completely untouched.

2. New functions (both SECURITY DEFINER, caller derived from auth.uid())
- `delete_chat_for_me(p_friend uuid)` — hides every message between the caller
  and the given friend from the caller only.
- `delete_all_chats_for_me()` — hides every message the caller is part of,
  from the caller only.
- `deleted_chat_friends()` — returns the ids of friends whose conversation the
  caller has fully deleted (used to filter the chat list without showing
  empty "deleted" chats).

3. Modified tables
- None. Reuses the existing `messages.deleted_for` column (migration
  20261206155247) and its existing SELECT policy that hides rows listed for a user.

4. Security changes
- Both mutator functions verify participation via the WHERE clause on
  auth.uid(); a caller can never affect rows they are not part of.
- EXECUTE revoked from PUBLIC/anon, granted to authenticated only.
- No RLS changes, no grants changes on base tables.

5. Important notes
- Idempotent: rows already containing the caller in deleted_for are skipped.
- If the other user later sends a new message, that new row is visible again
  (WhatsApp-like behavior: the chat reappears with the new message).
*/

CREATE OR REPLACE FUNCTION delete_chat_for_me(p_friend uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE messages
  SET deleted_for = (
    SELECT array_agg(DISTINCT d) FROM unnest(deleted_for || ARRAY[auth.uid()]) AS d
  )
  WHERE ((sender_id = auth.uid() AND receiver_id = p_friend)
      OR (sender_id = p_friend AND receiver_id = auth.uid()))
    AND deleted_at IS NULL
    AND NOT (auth.uid() = ANY(deleted_for));
$$;

CREATE OR REPLACE FUNCTION delete_all_chats_for_me()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE messages
  SET deleted_for = (
    SELECT array_agg(DISTINCT d) FROM unnest(deleted_for || ARRAY[auth.uid()]) AS d
  )
  WHERE deleted_at IS NULL
    AND (sender_id = auth.uid() OR receiver_id = auth.uid())
    AND NOT (auth.uid() = ANY(deleted_for));
$$;

CREATE OR REPLACE FUNCTION deleted_chat_friends()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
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
$$;

REVOKE EXECUTE ON FUNCTION delete_chat_for_me(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION delete_all_chats_for_me() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION deleted_chat_friends() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION delete_chat_for_me(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION delete_all_chats_for_me() TO authenticated;
GRANT EXECUTE ON FUNCTION deleted_chat_friends() TO authenticated;
