export interface Profile {
  id: string;
  username: string;
  full_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  status: string | null;
  last_seen_at: string | null;
  created_at: string;
  phone: string | null;
  phone_verified: boolean;
  is_deleted: boolean;
  deleted_at: string | null;
  deleted_until: string | null;
}

export interface Friendship {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: 'pending' | 'accepted' | 'declined';
  created_at: string;
  accepted_at: string | null;
}

export type MediaType = 'image' | 'video' | 'file' | 'location' | 'audio';

export interface Message {
  id: string;
  sender_id: string;
  receiver_id: string;
  content: string;
  read_at: string | null;
  delivered_at: string | null;
  media_type: MediaType | null;
  media_path: string | null;
  media_name: string | null;
  deleted_for: string[];
  deleted_at: string | null;
  reply_to_id: string | null;
  edited_at: string | null;
  starred_by: string[];
  pinned_by: string[];
  reactions: Record<string, string>;
  created_at: string;
}

export type FriendshipWithProfile = Friendship & {
  requester?: Profile;
  addressee?: Profile;
};

export type ProfileWithFriendship = Profile & {
  friendship?: Friendship | null;
  incoming_request?: Friendship | null;
  outgoing_request?: Friendship | null;
};

export interface ContactMatch {
  id: string;
  username: string;
  full_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  status: string | null;
  last_seen_at: string | null;
}

export interface ConversationPreview {
  otherUser: Profile;
  lastMessage: Message | null;
  unreadCount: number;
}
