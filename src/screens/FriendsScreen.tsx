import { useEffect, useState, useCallback, useRef } from 'react';
import { Users, Check, X, Search, Trash2, UserPlus } from 'lucide-react';
import Avatar from '@/components/Avatar';
import EmptyState from '@/components/EmptyState';
import ScreenHeader from '@/components/ScreenHeader';
import { useAuth } from '@/context/AuthContext';
import { useNav } from '@/context/NavContext';
import { getFriends, removeFriendship, getFriendshipBetween } from '@/lib/api';
import { loadLocalContacts } from '@/lib/contacts';
import { formatLastSeen } from '@/lib/utils';
import type { Profile } from '@/types';

export default function FriendsScreen() {
  const { user } = useAuth();
  const { navigate } = useNav();
  const [friends, setFriends] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [removeTarget, setRemoveTarget] = useState<Profile | null>(null);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setFriends(await getFriends(user.id));
    setLoading(false);
  }, [user]);

  useEffect(() => { loadData(); }, [loadData]);

  const handleRemove = async (friend: Profile) => {
    if (!user) return;
    const fs = await getFriendshipBetween(user.id, friend.id);
    if (fs) { await removeFriendship(fs.id); loadData(); }
    setRemoveTarget(null);
  };

  // Long-press (500ms) opens the remove dialog; tap opens chat
  const startPress = (friend: Profile) => {
    pressTimer.current = setTimeout(() => {
      pressTimer.current = null;
      setRemoveTarget(friend);
    }, 500);
  };
  const cancelPress = () => {
    if (pressTimer.current) { clearTimeout(pressTimer.current); pressTimer.current = null; }
  };

  // Search matches ZChat names AND locally saved contact names (e.g. "Shiv")
  const localDir = loadLocalContacts();
  const contactNameFor = (friend: Profile): string => {
    if (!friend.phone) return '';
    const target = friend.phone.replace(/[^\d+]/g, '');
    for (const c of localDir) {
      if (c.numbers.some(n => n.replace(/[^\d+]/g, '') === target)) return c.name;
    }
    return '';
  };

  const filteredFriends = searchQuery
    ? friends.filter(f =>
        f.username.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (f.full_name ?? '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        contactNameFor(f).toLowerCase().includes(searchQuery.toLowerCase()))
    : friends;

  return (
    <div className="flex flex-col h-screen bg-dark-950">
      <ScreenHeader title="Friends" subtitle={`${friends.length} ${friends.length === 1 ? 'friend' : 'friends'}`} />
      <div className="px-4 py-3 border-b border-dark-800 shrink-0">
        <div className="relative">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-dark-400" />
          <input value={searchQuery} onChange={e => setSearchQuery(e.target.value)} placeholder="Search friends..."
            className="w-full bg-dark-800 border border-dark-700 focus:border-brand-500 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder-dark-500 outline-none transition-colors" />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto no-scrollbar">
        {loading ? (
          <div className="flex flex-col gap-3 px-4 py-4">
            {[1,2,3,4].map(i => <div key={i} className="flex items-center gap-3 animate-pulse"><div className="w-12 h-12 rounded-full shimmer-bg" /><div className="flex-1 space-y-2"><div className="h-4 w-32 rounded shimmer-bg" /><div className="h-3 w-20 rounded shimmer-bg" /></div></div>)}
          </div>
        ) : filteredFriends.length === 0 ? (
          <EmptyState icon={<Users size={32} />} title={searchQuery ? 'No friends found' : 'No friends yet'}
            description={searchQuery ? "We couldn't find any friends matching your search." : 'Find people by username or phone number and start chatting instantly.'}
            action={!searchQuery && <button onClick={() => navigate({ name: 'search' })} className="glossy-bubble-emerald text-white font-semibold text-sm px-5 py-2.5 rounded-xl active:scale-95 transition-all flex items-center gap-2"><UserPlus size={16} /> Find Friends</button>} />
        ) : (
          <div className="flex flex-col px-2 pb-4">
            {filteredFriends.map((friend, idx) => (
              <div key={friend.id} className="group flex items-center gap-3 px-3 py-3 rounded-2xl hover:bg-dark-800/60 transition-colors animate-slide-up" style={{ animationDelay: `${Math.min(idx * 0.03, 0.3)}s` }}>
                <button
                  onClick={() => navigate({ name: 'chat', friendId: friend.id })}
                  onPointerDown={() => startPress(friend)}
                  onPointerUp={cancelPress}
                  onPointerLeave={cancelPress}
                  onContextMenu={(e) => e.preventDefault()}
                  className="flex items-center gap-3 flex-1 min-w-0 text-left select-none"
                >
                  <Avatar id={friend.id} name={friend.username} src={friend.avatar_url} size="lg" showStatus online={friend.status === 'online'} />
                  <div className="flex-1 min-w-0">
                    <h3 className="font-semibold text-white truncate">{friend.full_name || friend.username}</h3>
                    <p className="text-xs text-dark-400 truncate">{formatLastSeen(friend.last_seen_at, friend.status)}</p>
                  </div>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Long-press remove confirmation */}
      {removeTarget && (
        <div className="fixed inset-0 z-40 bg-black/60 flex items-end justify-center" onClick={() => setRemoveTarget(null)}>
          <div className="bg-dark-900 border border-dark-700 rounded-t-2xl w-full max-w-md p-2 pb-6 animate-slide-up" onClick={e => e.stopPropagation()}>
            <div className="px-4 py-3 flex items-center gap-3">
              <span className="w-10 h-10 rounded-full bg-red-500/10 text-red-400 flex items-center justify-center shrink-0"><Users size={18} /></span>
              <div>
                <h3 className="text-sm font-semibold text-white">Remove {removeTarget.full_name || removeTarget.username}?</h3>
                <p className="text-xs text-dark-400 mt-0.5">You will no longer be able to message each other. Your chat history stays.</p>
              </div>
            </div>
            <button onClick={() => handleRemove(removeTarget)} className="w-full flex items-center gap-3 px-4 py-3.5 rounded-xl text-sm text-red-400 hover:bg-red-500/10 active:bg-red-500/20 transition-colors">
              <Trash2 size={18} /> Remove Friend
            </button>
            <button onClick={() => setRemoveTarget(null)} className="w-full flex items-center gap-3 px-4 py-3.5 rounded-xl text-sm text-dark-300 hover:bg-dark-800 transition-colors">
              <X size={18} /> Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
