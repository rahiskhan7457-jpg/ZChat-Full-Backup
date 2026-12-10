/*
# ZChat chat upgrades: replies, reactions, edit, star, pin

- Adds reply_to_id, edited_at, starred_by, pinned_by, reactions to messages.
- Adds edit_message, toggle_star, toggle_pin, set_reaction functions.
- Extends the INSERT column grant with reply_to_id.
*/

-- 1. Columns
ALTER TABLE messages
  ADD COLUMN IF NOT EXISTS reply_to_id uuid REFERENCES messages(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS edited_at timestamptz,
  ADD COLUMN IF NOT EXISTS starred_by uuid[] NOT NULL DEFAULT '{}'::uuid[],
  ADD COLUMN IF NOT EXISTS pinned_by uuid[] NOT NULL DEFAULT '{}'::uuid[],
  ADD COLUMN IF NOT EXISTS reactions jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_messages_reply_to ON messages(reply_to_id);

REVOKE INSERT ON messages FROM authenticated;
GRANT INSERT (sender_id, receiver_id, content, media_type, media_path, media_name, reply_to_id) ON messages TO authenticated;

-- 2. Feature functions
CREATE OR REPLACE FUNCTION public.edit_message(p_id uuid, p_content text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_content IS NULL OR length(trim(p_content)) = 0 OR length(p_content) > 5000 THEN
    RAISE EXCEPTION 'Invalid message content';
  END IF;
  UPDATE messages
  SET content = trim(p_content), edited_at = now()
  WHERE id = p_id AND sender_id = auth.uid() AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Message not found or not yours';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.toggle_star(p_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_starred boolean;
BEGIN
  UPDATE messages
  SET starred_by = CASE
        WHEN auth.uid() = ANY (starred_by) THEN array_remove(starred_by, auth.uid())
        ELSE array_append(starred_by, auth.uid())
      END
  WHERE id = p_id
    AND (sender_id = auth.uid() OR receiver_id = auth.uid())
    AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Message not found';
  END IF;

  SELECT auth.uid() = ANY (starred_by) INTO v_starred FROM messages WHERE id = p_id;
  RETURN v_starred;
END;
$$;

CREATE OR REPLACE FUNCTION public.toggle_pin(p_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pinned boolean;
BEGIN
  UPDATE messages
  SET pinned_by = CASE
        WHEN auth.uid() = ANY (pinned_by) THEN array_remove(pinned_by, auth.uid())
        ELSE array_append(pinned_by, auth.uid())
      END
  WHERE id = p_id
    AND (sender_id = auth.uid() OR receiver_id = auth.uid())
    AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Message not found';
  END IF;

  SELECT auth.uid() = ANY (pinned_by) INTO v_pinned FROM messages WHERE id = p_id;
  RETURN v_pinned;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_reaction(p_id uuid, p_emoji text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reactions jsonb;
  v_current text;
BEGIN
  IF p_emoji IS NULL OR length(p_emoji) = 0 OR length(p_emoji) > 8 THEN
    RAISE EXCEPTION 'Invalid reaction';
  END IF;

  SELECT reactions INTO v_reactions
  FROM messages
  WHERE id = p_id
    AND (sender_id = auth.uid() OR receiver_id = auth.uid())
    AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Message not found';
  END IF;

  v_current := v_reactions ->> auth.uid()::text;

  IF v_current = p_emoji THEN
    UPDATE messages
    SET reactions = reactions - auth.uid()::text
    WHERE id = p_id;
    RETURN '';
  ELSE
    UPDATE messages
    SET reactions = jsonb_set(reactions, ARRAY[auth.uid()::text], to_jsonb(p_emoji))
    WHERE id = p_id;
    RETURN p_emoji;
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.edit_message(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.toggle_star(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.toggle_pin(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_reaction(uuid, text) TO authenticated;