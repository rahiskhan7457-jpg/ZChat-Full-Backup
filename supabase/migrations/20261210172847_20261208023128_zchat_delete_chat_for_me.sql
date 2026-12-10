/*
# Delete Chat (my side only) — server functions

- Adds delete_chat_for_me, delete_all_chats_for_me, deleted_chat_friends.
- Reuses the messages.deleted_for column and its SELECT policy.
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