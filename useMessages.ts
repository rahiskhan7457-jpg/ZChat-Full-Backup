import { supabase } from '@/lib/supabase';
import type { Message } from '@/types';

export function useMessages(_currentUserId: string, _friendId: string) {
  // This hook is not currently used — logic lives in ChatScreen via lib/api.
  // Kept for compatibility.
  return { messages: [] as Message[], loading: false, sendMessage: async () => false, bottomRef: { current: null }, refresh: async () => {} };
}
