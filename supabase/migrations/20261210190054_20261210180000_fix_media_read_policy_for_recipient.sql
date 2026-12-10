/*
# Fix media downloads for the message recipient

1. Root cause
   Objects upload to `<senderId>/<friendId>/<file>`. The storage SELECT policy
   `zchat_media_read_participants` required `(foldername(name))[2] <> auth.uid()`.
   The second path component IS the recipient's id, so the recipient could
   never create signed URLs for media sent to them: photos, videos and
   documents uploaded fine and were delivered, but the other participant
   always got a denied/broken link.

2. Changes
   - Recreate `zchat_media_read_participants` WITHOUT the `<> auth.uid()`
     condition. Access now requires the caller to be one of the two path
     components AND to have an accepted friendship covering the pair —
     a third user still cannot read anyone's media.

3. Notes
   - Upload and delete policies unchanged.
   - No data touched; existing objects become readable by their recipients.
*/

DROP POLICY IF EXISTS "zchat_media_read_participants" ON storage.objects;
CREATE POLICY "zchat_media_read_participants"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'zchat-media'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR (storage.foldername(name))[2] = auth.uid()::text
    )
    AND EXISTS (
      SELECT 1 FROM friendships f
      WHERE f.status = 'accepted'
        AND auth.uid() = ANY (ARRAY[f.requester_id, f.addressee_id])
        AND (storage.foldername(name))[2] IN (f.requester_id::text, f.addressee_id::text)
    )
  );