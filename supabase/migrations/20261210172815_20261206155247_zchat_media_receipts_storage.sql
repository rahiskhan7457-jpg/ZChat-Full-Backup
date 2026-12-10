/*
# ZChat media messaging, delivery receipts, per-user deletes, private storage

- Adds media_type, media_path, media_name, delivered_at, deleted_for,
  deleted_at to messages.
- Creates mark_messages_delivered and mark_messages_read functions.
- Updates the messages SELECT policy to hide unsent and deleted-for-me rows.
- Column-level INSERT/UPDATE grants on messages.
- Creates the private `zchat-media` storage bucket with participant-scoped
  read/insert/delete policies.
*/

-- 1. Message columns
ALTER TABLE messages
  ADD COLUMN IF NOT EXISTS media_type text,
  ADD COLUMN IF NOT EXISTS media_path text,
  ADD COLUMN IF NOT EXISTS media_name text,
  ADD COLUMN IF NOT EXISTS delivered_at timestamptz,
  ADD COLUMN IF NOT EXISTS deleted_for uuid[] NOT NULL DEFAULT '{}'::uuid[],
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

-- 2. Receipt functions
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

-- 3. Policies
DROP POLICY IF EXISTS "messages_select_participant" ON messages;
CREATE POLICY "messages_select_participant"
  ON messages FOR SELECT TO authenticated
  USING (
    (sender_id = auth.uid() OR receiver_id = auth.uid())
    AND deleted_at IS NULL
    AND NOT (auth.uid() = ANY (deleted_for))
  );

DROP POLICY IF EXISTS "messages_update_receiver" ON messages;
CREATE POLICY "messages_update_receiver"
  ON messages FOR UPDATE TO authenticated
  USING (sender_id = auth.uid() OR receiver_id = auth.uid())
  WITH CHECK (sender_id = auth.uid() OR receiver_id = auth.uid());

REVOKE UPDATE ON messages FROM authenticated;
GRANT UPDATE (delivered_at, read_at, deleted_for) ON messages TO authenticated;

REVOKE INSERT ON messages FROM authenticated;
GRANT INSERT (sender_id, receiver_id, content, media_type, media_path, media_name) ON messages TO authenticated;

-- 4. Private storage bucket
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