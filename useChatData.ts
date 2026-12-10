import { supabase } from '@/lib/supabase';
import type { Profile, Message } from '@/types';

type RecentChat = {
  friend: Profile;
  lastMessage: Message | null;
  unreadCount: number;
};

export function useChatData(userId?: string) {
  // This hook is not currently used — logic lives in HomeScreen via lib/api.
  // Kept for compatibility.
  return { chats: [] as RecentChat[], loading: false, refresh: async () => {} };
}
