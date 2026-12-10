import { useEffect, useState, useCallback } from 'react';
import { Search, MessageCircle, CheckCircle, Trash2, MoreVertical, X, Loader2 } from 'lucide-react';
import Logo from '@/components/Logo';
import Avatar from '@/components/Avatar';
import EmptyState from '@/components/EmptyState';
import { useAuth } from '@/context/AuthContext';
import { useNav } from '@/context/NavContext';
import { getConversations, getDeletedChatFriendIds, deleteChatForMe, deleteAllChatsForMe } from '@/lib/api';
import type { ConversationPreview } from '@/types';
import { formatTime } from '@/lib/utils';

type ConfirmDialog = { kind: 'selected' | 'all' } | null;

export default function HomeScreen() {
  const { profile } = useAuth();
  const { navigate } = useNav();
  const [conversations, setConversations] = useState<ConversationPreview[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [showMenu, setShowMenu] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmDialog>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    if (!profile) return;
    const [convs, deletedIds] = await Promise.all([
      getConversations(profile.id),
      getDeletedChatFriendIds(),
    ]);
    const deleted = new Set(deletedIds);
    setConversations(convs.filter(c => !deleted.has(c.otherUser.id)));
    setLoading(false);
  }, [profile]);

  useEffect(() => { loadData(); }, [loadData]);

  const exitSelectMode = () => { setSelectMode(false); setSelected(new Set()); };

  const toggleSelected = (id: string) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const handleConfirmDelete = async () => {
    if (!profile || !confirm) return;
    setDeleting(true);
    if (confirm.kind === 'all') {
      await deleteAllChatsForMe();
    } else {
      for (const friendId of selected) await deleteChatForMe(friendId);
    }
    setDeleting(false);
    setConfirm(null);
    exitSelectMode();
    await loadData();
  };

  const openChat = (friendId: string) => {
    if (selectMode) toggleSelected(friendId);
    else navigate({ name: 'chat', friendId });
  };

  const filtered = searchQuery
    ? conversations.filter(c => c.otherUser.username.toLowerCase().includes(searchQuery.toLowerCase()) || (c.otherUser.full_name ?? '').toLowerCase().includes(searchQuery.toLowerCase()))
    : conversations;

  const unreadTotal = conversations.reduce((s, c) => s + c.unreadCount, 0);

  return (
    <div className="flex flex-col h-screen bg-dark-950">
      <header className="glass-strong sticky top-0 z-20 border-b border-dark-700/50 safe-top">
        <div className="flex items-center justify-between px-4 py-3">
          {selectMode ? (
            <>
              <button onClick={exitSelectMode} className="flex items-center gap-1 text-dark-200 text-sm font-semibold active:scale-95 transition-transform">
                <X size={20} /> Cancel
              </button>
              <span className="text-sm font-semibold text-white">{selected.size} selected</span>
              <button
                onClick={() => selected.size > 0 && setConfirm({ kind: 'selected' })}
                disabled={selected.size === 0}
                className="flex items-center gap-1 text-red-400 text-sm font-semibold disabled:opacity-40 active:scale-95 transition-all"
              >
                <Trash2 size={17} /> Delete
              </button>
            </>
          ) : (
            <>
              <Logo size="sm" />
              <div className="flex items-center gap-2">
                <button onClick={() => setShowSearch(s => !s)} className="flex items-center justify-center w-9 h-9 rounded-full hover:bg-dark-800 active:scale-90 transition-all text-dark-200">
                  <Search size={20} />
                </button>
                <div className="relative">
                  <button onClick={() => setShowMenu(m => !m)} className="flex items-center justify-center w-9 h-9 rounded-full hover:bg-dark-800 active:scale-90 transition-all text-dark-200">
                    <MoreVertical size={20} />
                  </button>
                  {showMenu && (
                    <>
                      <div className="fixed inset-0 z-10" onClick={() => setShowMenu(false)} />
                      <div className="absolute right-0 top-11 z-20 w-52 bg-dark-900 border border-dark-700 rounded-xl shadow-xl overflow-hidden animate-scale-in">
                        <button
                          onClick={() => { setShowMenu(false); setSelectMode(true); }}
                          className="w-full flex items-center gap-2.5 px-4 py-3 text-sm text-white hover:bg-dark-800 transition-colors"
                        >
                          <CheckCircle size={16} className="text-brand-400" /> Select chats
                        </button>
                        <button
                          onClick={() => { setShowMenu(false); setConfirm({ kind: 'all' }); }}
                          disabled={conversations.length === 0}
                          className="w-full flex items-center gap-2.5 px-4 py-3 text-sm text-red-400 hover:bg-dark-800 transition-colors disabled:opacity-40"
                        >
                          <Trash2 size={16} /> Delete all chats
                        </button>
                      </div>
                    </>
                  )}
                </div>
                <button onClick={() => navigate({ name: 'profile' })} className="active:scale-90 transition-transform">
                  <Avatar id={profile?.id ?? ''} name={profile?.username ?? ''} src={profile?.avatar_url} size="sm" showStatus online={profile?.status === 'online'} />
                </button>
              </div>
            </>
          )}
        </div>
        {showSearch && !selectMode && (
          <div className="px-4 pb-3 animate-slide-up">
            <div className="relative">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-dark-400" />
              <input autoFocus value={searchQuery} onChange={e => setSearchQuery(e.target.value)} placeholder="Search conversations..."
                className="w-full bg-dark-800 border border-dark-700 focus:border-brand-500 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder-dark-500 outline-none transition-colors" />
            </div>
          </div>
        )}
      </header>
      <div className="flex-1 overflow-y-auto no-scrollbar">
        <div className="px-4 pt-5 pb-2">
          <h2 className="text-xl font-bold text-white">{selectMode ? 'Select chats to delete' : 'Recent Chats'}</h2>
          <p className="text-dark-400 text-sm mt-0.5">{selectMode ? 'Long-press or tap to choose' : `${conversations.length} ${conversations.length === 1 ? 'conversation' : 'conversations'}`}</p>
        </div>
        {loading ? (
          <div className="flex flex-col gap-3 px-4 py-4">
            {[1,2,3,4].map(i => (
              <div key={i} className="flex items-center gap-3 animate-pulse">
                <div className="w-14 h-14 rounded-full shimmer-bg" />
                <div className="flex-1 space-y-2"><div className="h-4 w-32 rounded shimmer-bg" /><div className="h-3 w-48 rounded shimmer-bg" /></div>
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState icon={<MessageCircle size={32} />} title={searchQuery ? 'No matching conversations' : 'No chats yet'}
            description={searchQuery ? "We couldn't find any conversations matching your search." : 'Add friends and start chatting to see your conversations here.'}
            action={!searchQuery && !selectMode && <button onClick={() => navigate({ name: 'search' })} className="gradient-brand text-white font-semibold text-sm px-5 py-2.5 rounded-xl shadow-lg shadow-brand-600/20 active:scale-95 transition-all">Find Friends</button>} />
        ) : (
          <div className="flex flex-col px-2 pb-4">
            {filtered.map((conv, idx) => {
              const isSelected = selected.has(conv.otherUser.id);
              return (
                <button
                  key={conv.otherUser.id}
                  onClick={() => openChat(conv.otherUser.id)}
                  onContextMenu={(e) => { if (!selectMode) { e.preventDefault(); setSelectMode(true); setSelected(new Set([conv.otherUser.id])); } }}
                  className={`flex items-center gap-3 px-3 py-3 rounded-2xl transition-colors text-left animate-slide-up ${isSelected ? 'bg-brand-500/10 border border-brand-500/40' : 'hover:bg-dark-800/60 active:bg-dark-800'}`}
                  style={{ animationDelay: `${Math.min(idx * 0.03, 0.3)}s` }}
                >
                  {selectMode ? (
                    <span className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition-all ${isSelected ? 'gradient-brand border-transparent' : 'border-dark-500'}`}>
                      {isSelected && <CheckCircle size={14} className="text-white" />}
                    </span>
                  ) : null}
                  <Avatar id={conv.otherUser.id} name={conv.otherUser.username} src={conv.otherUser.avatar_url} size="lg" showStatus online={conv.otherUser.status === 'online'} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-semibold text-white truncate">{conv.otherUser.full_name || conv.otherUser.username}</h3>
                      <span className="text-xs text-dark-400 shrink-0">{formatTime(conv.lastMessage?.created_at ?? null)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <p className="text-sm text-dark-400 truncate">{conv.lastMessage ? (conv.lastMessage.sender_id === profile?.id ? 'You: ' : '') + conv.lastMessage.content : 'No messages yet — say hello!'}</p>
                      {conv.unreadCount > 0 && <span className="min-w-[20px] h-5 px-1.5 gradient-brand text-white text-[11px] font-bold rounded-full flex items-center justify-center shrink-0">{conv.unreadCount > 99 ? '99+' : conv.unreadCount}</span>}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Delete confirmation (selected or all) — my side only */}
      {confirm && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-6" onClick={() => !deleting && setConfirm(null)}>
          <div className="bg-dark-900 border border-dark-700 rounded-2xl p-5 max-w-xs w-full animate-scale-in" onClick={e => e.stopPropagation()}>
            <h3 className="text-base font-bold text-white">{confirm.kind === 'all' ? 'Delete all chats?' : `Delete ${selected.size} ${selected.size === 1 ? 'chat' : 'chats'}?`}</h3>
            <p className="text-xs text-dark-400 mt-1.5 leading-relaxed">
              These conversations will be removed from your side only. Your friends will still see their own copies, and your account data stays intact.
            </p>
            <div className="flex gap-2 mt-4">
              <button onClick={() => setConfirm(null)} disabled={deleting} className="flex-1 bg-dark-800 border border-dark-700 text-dark-200 text-sm font-semibold py-2.5 rounded-xl active:scale-95 transition-all disabled:opacity-50">Cancel</button>
              <button onClick={handleConfirmDelete} disabled={deleting} className="flex-1 bg-red-500/90 text-white text-sm font-semibold py-2.5 rounded-xl active:scale-95 transition-all disabled:opacity-50 flex items-center justify-center gap-2">
                {deleting ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />} Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
