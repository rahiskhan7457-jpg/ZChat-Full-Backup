import { useEffect, useState, useCallback, useRef } from 'react';
import { Users, UserMinus, Check, X, Search, Trash2 } from 'lucide-react';
import Avatar from '@/components/Avatar';
import EmptyState from '@/components/EmptyState';
import ScreenHeader from '@/components/ScreenHeader';
import { useAuth } from '@/context/AuthContext';
import { useNav } from '@/context/NavContext';
import { getFriends, getPendingRequests, acceptFriendRequest, rejectFriendRequest, removeFriendship, getFriendshipBetween } from '@/lib/api';
import { loadLocalContacts } from '@/lib/contacts';
import { formatLastSeen } from '@/lib/utils';
import type { Profile, Friendship } from '@/types';

interface IncomingRequest extends Friendship { requester: Profile; }

export default function FriendsScreen() {
  const { user } = useAuth();
  const { navigate } = useNav();
  const [friends, setFriends] = useState<Profile[]>([]);
  const [incoming, setIncoming] = useState<IncomingRequest[]>([]);
  const [outgoing, setOutgoing] = useState<Friendship[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [section, setSection] = useState<'friends' | 'requests'>('friends');
  const [removeTarget, setRemoveTarget] = useState<Profile | null>(null);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const [f, r] = await Promise.all([getFriends(user.id), getPendingRequests(user.id)]);
    setFriends(f); setIncoming(r.incoming as IncomingRequest[]); setOutgoing(r.outgoing);
    setLoading(false);
  }, [user]);

  useEffect(() => { loadData(); }, [loadData]);

  const handleAccept = async (id: string) => { await acceptFriendRequest(id); loadData(); };
  const handleReject = async (id: string) => { await rejectFriendRequest(id); loadData(); };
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
      <ScreenHeader title="Friends" subtitle={`${friends.length} friends${incoming.length > 0 ? ` · ${incoming.length} requests` : ''}`} />
      <div className="flex gap-2 px-4 py-3 border-b border-dark-800 shrink-0">
        <button onClick={() => setSection('friends')} className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold transition-all ${section === 'friends' ? 'bg-dark-700 text-white' : 'text-dark-400 hover:bg-dark-800'}`}>
          <Users size={16} /> All Friends {friends.length > 0 && <span className="text-xs text-dark-400">({friends.length})</span>}
        </button>
        <button onClick={() => setSection('requests')} className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold transition-all ${section === 'requests' ? 'bg-dark-700 text-white' : 'text-dark-400 hover:bg-dark-800'}`}>
          <Check size={16} /> Requests
          {incoming.length > 0 && <span className="min-w-[18px] h-[18px] px-1 gradient-brand text-white text-[10px] font-bold rounded-full flex items-center justify-center">{incoming.length}</span>}
        </button>
      </div>

      {section === 'friends' && (
        <>
          <div className="px-4 py-2 shrink-0">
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
                description={searchQuery ? "We couldn't find any friends matching your search." : 'Search for users and send friend requests to build your network.'}
                action={!searchQuery && <button onClick={() => navigate({ name: 'search' })} className="gradient-brand text-white font-semibold text-sm px-5 py-2.5 rounded-xl shadow-lg shadow-brand-600/20 active:scale-95 transition-all">Find Friends</button>} />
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
        </>
      )}

      {section === 'requests' && (
        <div className="flex-1 overflow-y-auto no-scrollbar">
          {incoming.length === 0 && outgoing.length === 0 ? (
            <EmptyState icon={<Check size={32} />} title="No friend requests" description="When someone sends you a friend request, it will appear here." />
          ) : (
            <div className="flex flex-col px-2 pb-4 pt-2">
              {incoming.length > 0 && (
                <>
                  <h3 className="text-xs font-bold text-dark-400 uppercase tracking-wider px-3 py-2">Incoming — {incoming.length}</h3>
                  {incoming.map(req => (
                    <div key={req.id} className="flex items-center gap-3 px-3 py-3 rounded-2xl hover:bg-dark-800/60 transition-colors animate-slide-up">
                      <Avatar id={req.requester.id} name={req.requester.username} src={req.requester.avatar_url} size="md" />
                      <div className="flex-1 min-w-0"><h3 className="font-semibold text-white truncate">{req.requester.username}</h3><p className="text-xs text-dark-400 truncate">Wants to be your friend</p></div>
                      <div className="flex items-center gap-2">
                        <button onClick={() => handleAccept(req.id)} className="flex items-center justify-center w-9 h-9 rounded-full bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 active:scale-90 transition-all"><Check size={18} /></button>
                        <button onClick={() => handleReject(req.id)} className="flex items-center justify-center w-9 h-9 rounded-full bg-red-500/10 text-red-400 hover:bg-red-500/20 active:scale-90 transition-all"><X size={18} /></button>
                      </div>
                    </div>
                  ))}
                </>
              )}
              {outgoing.length > 0 && (
                <>
                  <h3 className="text-xs font-bold text-dark-400 uppercase tracking-wider px-3 py-2 mt-4">Sent — {outgoing.length}</h3>
                  {outgoing.map(req => (
                    <div key={req.id} className="flex items-center gap-3 px-3 py-3 rounded-2xl hover:bg-dark-800/60 transition-colors animate-slide-up">
                      <div className="w-12 h-12 rounded-full bg-dark-700 flex items-center justify-center text-dark-400"><Users size={20} /></div>
                      <div className="flex-1 min-w-0"><h3 className="font-semibold text-dark-200 truncate">Pending request</h3><p className="text-xs text-dark-500 truncate">Waiting for response</p></div>
                      <span className="text-xs text-dark-400 font-medium px-3 py-1.5 rounded-lg bg-dark-800">Sent</span>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* Long-press remove confirmation */}
      {removeTarget && (
        <div className="fixed inset-0 z-40 bg-black/60 flex items-end justify-center" onClick={() => setRemoveTarget(null)}>
          <div className="bg-dark-900 border border-dark-700 rounded-t-2xl w-full max-w-md p-2 pb-6 animate-slide-up" onClick={e => e.stopPropagation()}>
            <div className="px-4 py-3 flex items-center gap-3">
              <span className="w-10 h-10 rounded-full bg-red-500/10 text-red-400 flex items-center justify-center shrink-0"><UserMinus size={18} /></span>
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
