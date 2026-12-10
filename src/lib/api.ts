import { supabase, supabaseUrl, supabaseAnonKey } from '@/lib/supabase';
import type { Profile, Friendship, Message, ProfileWithFriendship, ConversationPreview, ContactMatch } from '@/types';

// ============ PRESENCE ============

export async function updateLastSeen(): Promise<void> {
  try { await supabase.rpc('update_last_seen'); } catch { /* best-effort */ }
}

export async function setOffline(): Promise<void> {
  try { await supabase.rpc('set_offline'); } catch { /* best-effort */ }
}

// ============ PROFILE ============

export async function getProfile(userId: string): Promise<Profile | null> {
  const { data } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
  return data as Profile | null;
}

export async function updateProfile(
  userId: string,
  updates: Partial<Pick<Profile, 'username' | 'full_name' | 'bio' | 'avatar_url'>>
): Promise<{ error: string | null }> {
  const { error } = await supabase.from('profiles').update(updates).eq('id', userId);
  return { error: error?.message ?? null };
}

export async function isUsernameTaken(username: string, excludeId?: string): Promise<boolean> {
  let q = supabase.from('profiles').select('id').ilike('username', username).limit(1);
  if (excludeId) q = q.neq('id', excludeId);
  const { data } = await q.maybeSingle();
  return !!data;
}

export async function searchUsers(query: string, currentUserId: string): Promise<Profile[]> {
  if (!query.trim()) return [];
  const { data } = await supabase
    .from('profiles')
    .select('*')
    .ilike('username', `%${query.trim()}%`)
    .neq('id', currentUserId)
    .limit(20);
  return (data as Profile[]) ?? [];
}

export async function searchUsersWithStatus(query: string, currentUserId: string): Promise<ProfileWithFriendship[]> {
  const users = await searchUsers(query, currentUserId);
  if (users.length === 0) return [];

  const userIds = users.map((u) => u.id);
  const { data: friendships } = await supabase
    .from('friendships')
    .select('*')
    .or(`requester_id.in.(${userIds.join(',')}),addressee_id.in.(${userIds.join(',')})`);

  const fMap = new Map<string, { incoming?: Friendship; outgoing?: Friendship; accepted?: Friendship }>();
  for (const f of (friendships as Friendship[]) ?? []) {
    const otherId = f.requester_id === currentUserId ? f.addressee_id : f.requester_id;
    const entry = fMap.get(otherId) ?? {};
    if (f.requester_id === currentUserId && f.status === 'pending') entry.outgoing = f;
    if (f.addressee_id === currentUserId && f.status === 'pending') entry.incoming = f;
    if (f.status === 'accepted') entry.accepted = f;
    fMap.set(otherId, entry);
  }

  return users.map((u) => {
    const f = fMap.get(u.id);
    return { ...u, friendship: f?.accepted ?? null, incoming_request: f?.incoming ?? null, outgoing_request: f?.outgoing ?? null };
  });
}

// ============ FRIENDSHIPS ============

export async function getFriends(userId: string): Promise<Profile[]> {
  const { data } = await supabase
    .from('friendships')
    .select('requester_id, addressee_id')
    .eq('status', 'accepted')
    .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`);
  if (!data) return [];

  const friendIds = data.map((f) => (f.requester_id === userId ? f.addressee_id : f.requester_id));
  if (friendIds.length === 0) return [];

  const { data: profiles } = await supabase.from('profiles').select('*').in('id', friendIds);
  return (profiles as Profile[]) ?? [];
}

export async function getPendingRequests(userId: string): Promise<{ incoming: (Friendship & { requester: Profile })[]; outgoing: Friendship[] }> {
  const [incomingRes, outgoingRes] = await Promise.all([
    supabase
      .from('friendships')
      .select('*, requester:profiles!friendships_requester_id_profiles_fkey(*)')
      .eq('addressee_id', userId)
      .eq('status', 'pending')
      .order('created_at', { ascending: false }),
    supabase
      .from('friendships')
      .select('*')
      .eq('requester_id', userId)
      .eq('status', 'pending')
      .order('created_at', { ascending: false }),
  ]);
  return {
    incoming: (incomingRes.data as any) ?? [],
    outgoing: (outgoingRes.data as Friendship[]) ?? [],
  };
}

export async function sendFriendRequest(requesterId: string, addresseeId: string): Promise<{ error: string | null }> {
  const { error } = await supabase
    .from('friendships')
    .insert({ requester_id: requesterId, addressee_id: addresseeId, status: 'pending' });
  return { error: error?.message ?? null };
}

export async function acceptFriendRequest(friendshipId: string): Promise<{ error: string | null }> {
  const { error } = await supabase
    .from('friendships')
    .update({ status: 'accepted', accepted_at: new Date().toISOString() })
    .eq('id', friendshipId);
  return { error: error?.message ?? null };
}

export async function rejectFriendRequest(friendshipId: string): Promise<{ error: string | null }> {
  const { error } = await supabase.from('friendships').update({ status: 'declined' }).eq('id', friendshipId);
  return { error: error?.message ?? null };
}

export async function removeFriendship(friendshipId: string): Promise<{ error: string | null }> {
  const { error } = await supabase.from('friendships').delete().eq('id', friendshipId);
  return { error: error?.message ?? null };
}

export async function getFriendshipBetween(userA: string, userB: string): Promise<Friendship | null> {
  const { data } = await supabase
    .from('friendships')
    .select('*')
    .or(`and(requester_id.eq.${userA},addressee_id.eq.${userB}),and(requester_id.eq.${userB},addressee_id.eq.${userA})`)
    .maybeSingle();
  return data as Friendship | null;
}

// ============ FRIENDS: CONTACT SYNC / DIRECT CHAT / INVITE ============

// Find ZChat users by phone contacts; numbers are normalized server-side and never returned
export async function findFriendsByPhones(phones: string[]): Promise<ContactMatch[]> {
  if (phones.length === 0) return [];
  const { data, error } = await supabase.rpc('find_profiles_by_phones', { p_phones: phones });
  if (error) return [];
  return (data as ContactMatch[]) ?? [];
}

// Direct messaging: create (or reuse) an accepted friendship, no request needed
export async function startDirectChat(otherId: string): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('ensure_direct_chat', { p_other_id: otherId });
  return { error: error?.message ?? null };
}

export function getInviteLink(): string {
  return `${window.location.origin}`;
}

// ============ MESSAGES ============

export async function getConversations(userId: string): Promise<ConversationPreview[]> {
  const { data: friendships } = await supabase
    .from('friendships')
    .select('*')
    .eq('status', 'accepted')
    .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`);

  if (!friendships || friendships.length === 0) return [];

  const friendIds = friendships.map((f) => (f.requester_id === userId ? f.addressee_id : f.requester_id));

  const { data: profiles } = await supabase.from('profiles').select('*').in('id', friendIds);
  const profileMap = new Map<string, Profile>();
  for (const p of (profiles as Profile[]) ?? []) profileMap.set(p.id, p);

  const conversations: ConversationPreview[] = [];

  for (const friendId of friendIds) {
    const otherUser = profileMap.get(friendId);
    if (!otherUser) continue;

    const { data: lastMsg } = await supabase
      .from('messages')
      .select('*')
      .or(`and(sender_id.eq.${userId},receiver_id.eq.${friendId}),and(sender_id.eq.${friendId},receiver_id.eq.${userId})`)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    const { count } = await supabase
      .from('messages')
      .select('*', { count: 'exact', head: true })
      .eq('sender_id', friendId)
      .eq('receiver_id', userId)
      .is('read_at', null);

    conversations.push({
      otherUser,
      lastMessage: lastMsg as Message | null,
      unreadCount: count ?? 0,
    });
  }

  conversations.sort((a, b) => {
    const aT = a.lastMessage?.created_at ?? '1970-01-01';
    const bT = b.lastMessage?.created_at ?? '1970-01-01';
    return new Date(bT).getTime() - new Date(aT).getTime();
  });

  return conversations;
}

export async function getMessages(otherUserId: string, currentUserId: string): Promise<Message[]> {
  const { data } = await supabase
    .from('messages')
    .select('*')
    .or(`and(sender_id.eq.${currentUserId},receiver_id.eq.${otherUserId}),and(sender_id.eq.${otherUserId},receiver_id.eq.${currentUserId})`)
    .order('created_at', { ascending: true })
    .limit(200);
  return (data as Message[]) ?? [];
}

export async function sendMessage(senderId: string, receiverId: string, content: string): Promise<{ error: string | null }> {
  const { error } = await supabase
    .from('messages')
    .insert({ sender_id: senderId, receiver_id: receiverId, content: content.trim() });
  return { error: error?.message ?? null };
}

export async function markMessagesRead(senderId: string): Promise<void> {
  try { await supabase.rpc('mark_messages_read', { p_sender_id: senderId }); } catch { /* best-effort */ }
}

export async function markMessagesDelivered(senderId: string): Promise<void> {
  try { await supabase.rpc('mark_messages_delivered', { p_sender_id: senderId }); } catch { /* best-effort */ }
}

// ============ MESSAGE DELETION ============

export async function deleteMessageForMe(messageId: string, userId: string): Promise<{ error: string | null }> {
  const { data: msg } = await supabase.from('messages').select('deleted_for').eq('id', messageId).maybeSingle();
  if (!msg) return { error: 'Message not found' };
  const deletedFor = new Set<string>(((msg as any).deleted_for as string[]) ?? []);
  deletedFor.add(userId);
  const { error } = await supabase.from('messages').update({ deleted_for: Array.from(deletedFor) }).eq('id', messageId);
  return { error: error?.message ?? null };
}

export async function unsendMessage(messageId: string, userId: string): Promise<{ error: string | null }> {
  const { error } = await supabase
    .from('messages')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', messageId)
    .eq('sender_id', userId);
  return { error: error?.message ?? null };
}

// ============ REPLY / EDIT / STAR / PIN / REACTIONS ============

export async function editMessage(messageId: string, content: string): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('edit_message', { p_id: messageId, p_content: content });
  return { error: error?.message ?? null };
}

export async function toggleStar(messageId: string): Promise<{ starred: boolean; error: string | null }> {
  const { data, error } = await supabase.rpc('toggle_star', { p_id: messageId });
  return { starred: !!data, error: error?.message ?? null };
}

export async function togglePin(messageId: string): Promise<{ pinned: boolean; error: string | null }> {
  const { data, error } = await supabase.rpc('toggle_pin', { p_id: messageId });
  return { pinned: !!data, error: error?.message ?? null };
}

export async function setReaction(messageId: string, emoji: string): Promise<{ reaction: string; error: string | null }> {
  const { data, error } = await supabase.rpc('set_reaction', { p_id: messageId, p_emoji: emoji });
  return { reaction: (data as string) ?? '', error: error?.message ?? null };
}

export async function sendMessageWithOptions(
  senderId: string,
  receiverId: string,
  opts: { content: string; replyToId?: string | null }
): Promise<{ error: string | null }> {
  const { error } = await supabase.from('messages').insert({
    sender_id: senderId,
    receiver_id: receiverId,
    content: opts.content,
    reply_to_id: opts.replyToId ?? null,
  });
  return { error: error?.message ?? null };
}

// ============ VOICE MESSAGES ============

const MAX_FILE_SIZE = 100 * 1024 * 1024; // 100 MB, matches bucket limit

// Some browsers report an empty or exotic MIME for .mov / .mp4; derive a safe one
function normalizeUploadType(file: File): string {
  const { type, name } = file;
  if (type && type !== 'application/octet-stream') return type;
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : '';
  if (ext === 'mov') return 'video/quicktime';
  if (ext === 'mp4' || ext === 'm4v') return 'video/mp4';
  if (ext === 'webm') return 'video/webm';
  if (['jpg', 'jpeg'].includes(ext)) return 'image/jpeg';
  if (ext === 'png') return 'image/png';
  return 'application/octet-stream';
}

export interface UploadResult {
  error: string | null;
  path?: string;
  mediaType?: 'image' | 'video' | 'file' | 'audio';
  fileName?: string;
}

export async function uploadChatMedia(
  file: File,
  senderId: string,
  friendId: string,
  onProgress?: (pct: number) => void
): Promise<UploadResult> {
  const sizeMb = (file.size / 1024 / 1024).toFixed(0);
  if (file.size > MAX_FILE_SIZE) return { error: `"${file.name}" is ${sizeMb} MB — over the 100 MB limit.` };

  const ext = file.name.includes('.') ? file.name.split('.').pop()!.toLowerCase() : 'bin';
  // Random object name; never trust the client-provided filename for the path
  const rand = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const path = `${senderId}/${friendId}/${rand}.${ext}`;

  // Raw upload request so we get byte-level progress (the storage client hides it)
  onProgress?.(1);
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return { error: 'Please sign in again.' };

  const ok = await new Promise<boolean>((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${supabaseUrl}/storage/v1/object/zchat-media/${path}`);
    xhr.setRequestHeader('Authorization', `Bearer ${session.access_token}`);
    xhr.setRequestHeader('apikey', supabaseAnonKey);
    xhr.setRequestHeader('Content-Type', normalizeUploadType(file));
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(Math.max(1, Math.round((e.loaded / e.total) * 100))); };
    xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300);
    xhr.onerror = () => resolve(false);
    xhr.ontimeout = () => resolve(false);
    xhr.send(file);
  });
  if (!ok) return { error: 'Upload failed. Please try again.' };
  onProgress?.(100);

  const mediaType: 'image' | 'video' | 'file' | 'audio' = normalizeUploadType(file).startsWith('image/')
    ? 'image'
    : normalizeUploadType(file).startsWith('video/')
      ? 'video'
      : normalizeUploadType(file).startsWith('audio/')
        ? 'audio'
        : 'file';

  return { error: null, path, mediaType, fileName: file.name };
}

export async function sendMediaMessage(
  senderId: string,
  receiverId: string,
  opts: { path: string; mediaType: 'image' | 'video' | 'file' | 'location' | 'audio'; fileName?: string; caption?: string }
): Promise<{ error: string | null }> {
  const { error } = await supabase.from('messages').insert({
    sender_id: senderId,
    receiver_id: receiverId,
    content: (opts.caption ?? '').trim(),
    media_type: opts.mediaType,
    media_path: opts.path,
    media_name: opts.fileName ?? null,
  });
  return { error: error?.message ?? null };
}

export async function sendLocationMessage(
  senderId: string,
  receiverId: string,
  lat: number,
  lng: number
): Promise<{ error: string | null }> {
  const content = `📍 Location: ${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  const { error } = await supabase.from('messages').insert({
    sender_id: senderId,
    receiver_id: receiverId,
    content,
    media_type: 'location',
    media_path: `${lat},${lng}`,
  });
  return { error: error?.message ?? null };
}

// Signed URLs expire; private bucket, only participants can read
export async function getMediaUrl(path: string): Promise<string | null> {
  if (!path) return null;
  if (/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(path)) return null; // location payload, not a storage path
  const { data } = await supabase.storage.from('zchat-media').createSignedUrl(path, 600);
  return data?.signedUrl ?? null;
}

// ============ BATCH MEDIA UPLOAD WITH LIVE PROGRESS ============

export interface BatchItemState {
  status: 'queued' | 'uploading' | 'sending' | 'sent' | 'failed';
  /** 0-100, only meaningful while uploading */
  progress: number;
  error?: string;
}

/**
 * Upload many files with per-item and overall progress. Several uploads run in
 * parallel (bounded) so large selections stay fast without freezing the UI;
 * each file that finishes is sent as its own message immediately. Failed items
 * stay marked so the caller can offer retry; nothing is silently dropped.
 */
export async function sendBatchMedia(
  senderId: string,
  receiverId: string,
  files: File[],
  onItemUpdate: (index: number, state: BatchItemState) => void,
  concurrency = 3
): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < files.length) {
      const i = next++;
      const file = files[i];
      onItemUpdate(i, { status: 'uploading', progress: 0 });
      const up = await uploadChatMedia(file, senderId, receiverId, (pct) => onItemUpdate(i, { status: 'uploading', progress: pct }));
      if (up.error || !up.path || !up.mediaType) {
        onItemUpdate(i, { status: 'failed', progress: 0, error: up.error ?? 'Upload failed' });
        continue;
      }
      onItemUpdate(i, { status: 'sending', progress: 100 });
      const { error } = await sendMediaMessage(senderId, receiverId, {
        path: up.path, mediaType: up.mediaType, fileName: up.fileName,
      });
      if (error) {
        await removeMediaObject(up.path);
        onItemUpdate(i, { status: 'failed', progress: 0, error: 'Could not send' });
      } else {
        onItemUpdate(i, { status: 'sent', progress: 100 });
      }
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(concurrency, files.length) }, worker)
  );
}

// ============ CHAT DELETION (MY SIDE ONLY) ============

// Hides the whole conversation with one friend from me only; the friend's
// history is untouched. Messages already hidden for me are skipped.
export async function deleteChatForMe(friendId: string): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('delete_chat_for_me', { p_friend: friendId });
  return { error: error?.message ?? null };
}

// Hides every conversation I am part of, from my side only.
export async function deleteAllChatsForMe(): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('delete_all_chats_for_me');
  return { error: error?.message ?? null };
}

// Friends whose conversation I have fully deleted (all their messages hidden from me)
export async function getDeletedChatFriendIds(): Promise<string[]> {
  const { data, error } = await supabase.rpc('deleted_chat_friends');
  if (error) return [];
  return (data as string[]) ?? [];
}

export async function removeMediaObject(path: string): Promise<void> {
  if (!path) return;
  if (/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(path)) return;
  try { await supabase.storage.from('zchat-media').remove([path]); } catch { /* best-effort */ }
}
