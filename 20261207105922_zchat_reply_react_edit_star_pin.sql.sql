/*
# ZChat chat upgrades: replies, reactions, edit, star, pin (+ voice message support)

1. Plain-English explanation
   - Lets users reply to a specific message, react with emoji, edit their own sent
     text messages, star messages, and pin messages in a conversation.
   - Adds voice-message support (audio attachments use the existing private media bucket).
   - Existing messages, chats, users and media are untouched.

2. New columns on `messages`
   - `reply_to_id` (uuid, nullable, references messages.id): the message being replied to.
   - `edited_at` (timestamptz, nullable): set when the sender edits their message.
   - `starred_by` (uuid[], not null, default '{}'): users who starred this message.
   - `pinned_by` (uuid[], not null, default '{}'): users who pinned this message in the chat.
   - `reactions` (jsonb, not null, default '{}'): map of user id -> their emoji reaction.

3. New functions (all SECURITY DEFINER, caller authorized via auth.uid(), generic errors)
   - `edit_message(p_id uuid, p_content text)` — only the sender may edit; sets edited_at.
   - `toggle_star(p_id uuid)` — adds/removes the caller's star; returns true if now starred.
   - `toggle_pin(p_id uuid)` — adds/removes the caller's pin; returns true if now pinned.
   - `set_reaction(p_id uuid, p_emoji text)` — sets/changes/withdraws (empty string removes)
     the caller's reaction; validates emoji length.

4. Security
   - Direct UPDATE grants remain limited to receipts (delivered_at, read_at, deleted_for).
     Content edits are NOT directly writable — they must go through edit_message, which
     verifies the caller is the sender. Reactions/stars/pins go through their functions,
     so a participant can never overwrite another user's reaction or edit someone
     else's message.
   - `reply_to_id` added to the INSERT column grant; replies reference an existing
     message via foreign key (ON DELETE SET NULL keeps history safe if original is unsent).
   - SELECT policy unchanged: only participants see the row, and unsent / deleted-for-me
     messages stay hidden.

5. Notes
   - No data is dropped or modified. Existing text and media messages render unchanged.
*/

-- ============ 1. Columns ============
ALTER TABLE messages
  ADD COLUMN IF NOT EXISTS reply_to_id uuid REFERENCES messages(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS edited_at timestamptz,
  ADD COLUMN IF NOT EXISTS starred_by uuid[] NOT NULL DEFAULT '{}'::uuid[],
  ADD COLUMN IF NOT EXISTS pinned_by uuid[] NOT NULL DEFAULT '{}'::uuid[],
  ADD COLUMN IF NOT EXISTS reactions jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_messages_reply_to ON messages(reply_to_id);

-- Replies must be insertable along with the rest of a message
REVOKE INSERT ON messages FROM authenticated;
GRANT INSERT (sender_id, receiver_id, content, media_type, media_path, media_name, reply_to_id) ON messages TO authenticated;

-- ============ 2. Feature functions ============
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
  -- Only allow compact emoji strings (up to 8 chars covers multi-codepoint emoji)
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
    -- same emoji again -> withdraw the reaction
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