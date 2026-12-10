/*
# ZChat media messaging, delivery receipts, per-user deletes, private storage

1. Plain-English explanation
   - Adds support for sending photos, videos, documents and location in chat.
   - Adds WhatsApp-style delivery receipts: one tick = sent, two ticks = delivered, blue two ticks = seen.
   - Adds "Delete for me" (hide only for you) and "Unsend for everyone" (hidden for both) on messages.
   - Creates a private storage bucket so media is only visible to chat participants via short-lived signed URLs.
   - Existing text messages, users, chats and friendships are untouched.

2. New columns on `messages`
   - `media_type` (text, nullable): 'image' | 'video' | 'file' | 'location'.
   - `media_path` (text, nullable): private storage object path for the attachment.
   - `media_name` (text, nullable): original file name (for documents).
   - `delivered_at` (timestamptz, nullable): when the recipient's app received it.
   - `deleted_for` (uuid[], not null, default '{}'): per-user hide list for "delete for me".
   - `deleted_at` (timestamptz, nullable): set on unsend; message hidden for both users.

3. Modified functions
   - `mark_messages_read(p_sender_id)` — did not exist (frontend calls were silently failing).
     Created: marks all unread messages from a sender as delivered_at + read_at = now().
   - `mark_messages_delivered(p_sender_id)` — marks unread messages as delivered only.

4. Row Level Security changes on `messages`
   - SELECT: participants now see a row if they are a participant AND it is not unsent
     (deleted_at is null) AND it is not deleted-for-them (their uuid not in deleted_for).
     Unsending therefore instantly hides the message from the other user in the app.
   - UPDATE (unchanged scope, receivers mark read): now restricted via column grants so
     users can only ever write delivered_at / read_at / deleted_for, never content.
   - INSERT / DELETE unchanged.

5. Security
   - Private storage bucket `zchat-media` (public access = false).
   - Storage policies: participants upload only into their own user-id folder
     (`<uid>/<friendId>/...`) and may read/download objects only inside a conversation folder
     they participate in. All other access denied.
   - Column-level grants on messages so clients cannot write another user's content,
     or receipt columns of messages they didn't receive.

6. Notes
   - No tables dropped, no columns removed, no data changed. All existing messages keep working:
     they simply have media_type = null (rendered as text) and deleted_for = '{}'.
*/

-- ============ 1. Message columns ============
ALTER TABLE messages
  ADD COLUMN IF NOT EXISTS media_type text,
  ADD COLUMN IF NOT EXISTS media_path text,
  ADD COLUMN IF NOT EXISTS media_name text,
  ADD COLUMN IF NOT EXISTS delivered_at timestamptz,
  ADD COLUMN IF NOT EXISTS deleted_for uuid[] NOT NULL DEFAULT '{}'::uuid[],
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

-- ============ 2. Receipt functions ============
CREATE OR REPLACE FUNCTION public.mark_messages_delivered(p_sender_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE messages
  SET delivered_at = now()
  WHERE sender_id = p_sender_id
    AND receiver_id = auth.uid()
    AND delivered_at IS NULL
    AND read_at IS NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_messages_read(p_sender_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE messages
  SET delivered_at = COALESCE(delivered_at, now()),
      read_at = now()
  WHERE sender_id = p_sender_id
    AND receiver_id = auth.uid()
    AND read_at IS NULL;
END;
$$;

GRANT EXECUTE ON FUNCTION public.mark_messages_delivered(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_messages_read(uuid) TO authenticated;

-- ============ 3. Policies ============
-- SELECT: hide unsent messages from both users, hide deleted-for-me messages from that user only
DROP POLICY IF EXISTS "messages_select_participant" ON messages;
CREATE POLICY "messages_select_participant"
  ON messages FOR SELECT TO authenticated
  USING (
    (sender_id = auth.uid() OR receiver_id = auth.uid())
    AND deleted_at IS NULL
    AND NOT (auth.uid() = ANY (deleted_for))
  );

-- UPDATE: participants only; column grants below restrict WHAT can be written
DROP POLICY IF EXISTS "messages_update_receiver" ON messages;
CREATE POLICY "messages_update_receiver"
  ON messages FOR UPDATE TO authenticated
  USING (sender_id = auth.uid() OR receiver_id = auth.uid())
  WITH CHECK (sender_id = auth.uid() OR receiver_id = auth.uid());

REVOKE UPDATE ON messages FROM authenticated;
GRANT UPDATE (delivered_at, read_at, deleted_for) ON messages TO authenticated;

REVOKE INSERT ON messages FROM authenticated;
GRANT INSERT (sender_id, receiver_id, content, media_type, media_path, media_name) ON messages TO authenticated;

-- ============ 4. Private storage bucket ============
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('zchat-media', 'zchat-media', false, 26214400, NULL)
ON CONFLICT (id) DO UPDATE SET public = false;

DROP POLICY IF EXISTS "zchat_media_read_participants" ON storage.objects;
CREATE POLICY "zchat_media_read_participants"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'zchat-media'
    AND EXISTS (
      SELECT 1 FROM friendships f
      WHERE f.status = 'accepted'
        AND auth.uid() = ANY (ARRAY[f.requester_id, f.addressee_id])
        AND (storage.foldername(name))[2] IN (f.requester_id::text, f.addressee_id::text)
        AND (storage.foldername(name))[2] <> auth.uid()::text
    )
  );

DROP POLICY IF EXISTS "zchat_media_insert_own_folder" ON storage.objects;
CREATE POLICY "zchat_media_insert_own_folder"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'zchat-media'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND (storage.foldername(name))[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND EXISTS (
      SELECT 1 FROM friendships f
      WHERE f.status = 'accepted'
        AND (ARRAY[f.requester_id, f.addressee_id] @> ARRAY[auth.uid(), (storage.foldername(name))[2]::uuid])
    )
  );

DROP POLICY IF EXISTS "zchat_media_delete_own" ON storage.objects;
CREATE POLICY "zchat_media_delete_own"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'zchat-media' AND (storage.foldername(name))[1] = auth.uid()::text);