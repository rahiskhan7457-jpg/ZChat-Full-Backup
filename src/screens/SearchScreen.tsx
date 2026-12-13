import { useState, useCallback, useRef, useEffect, FormEvent, lazy, Suspense } from 'react';
import { Search, MessageCircle, Users, Share2, UserPlus, Loader2, QrCode, Copy, Check, Smartphone, Phone, Keyboard, ScanLine } from 'lucide-react';
import Avatar from '@/components/Avatar';
import EmptyState from '@/components/EmptyState';
import { useAuth } from '@/context/AuthContext';
import { useNav } from '@/context/NavContext';
import { searchUsers, startDirectChat, findFriendsByPhones, getInviteLink } from '@/lib/api';
const QrScanner = lazy(() => import('@/components/QrScanner'));
import { formatLastSeen } from '@/lib/utils';
import {
  isContactPickerAvailable, pickDeviceContacts,
  collectPhones, saveContactsLocally, loadLocalContacts, normalizePhone,
} from '@/lib/contacts';
import type { Profile, ContactMatch } from '@/types';
import type { DeviceContact } from '@/lib/contacts';

type Tab = 'contacts' | 'username';

export default function SearchScreen() {
  const { user, profile } = useAuth();
  const { navigate } = useNav();
  const [tab, setTab] = useState<Tab>('contacts');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Profile[]>([]);
  const [contactMatches, setContactMatches] = useState<ContactMatch[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncNote, setSyncNote] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);
  const [startingId, setStartingId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [showMyQr, setShowMyQr] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const [showPhoneInput, setShowPhoneInput] = useState(false);
  const [phoneInput, setPhoneInput] = useState('');

  const handleSearch = useCallback(async (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (!user || !query.trim()) return;
    setLoading(true); setSearched(true);
    setResults(await searchUsers(query, user.id));
    setLoading(false);
  }, [user, query]);

  const syncWithContacts = async (contacts: DeviceContact[]) => {
    if (contacts.length === 0) {
      setSyncNote('No contacts with phone numbers were found.');
      setSyncing(false);
      return;
    }
    saveContactsLocally(contacts);
    const phones = collectPhones(contacts);
    const matches = await findFriendsByPhones(phones);
    setContactMatches(matches);
    setSyncNote(`Synced ${contacts.length} ${contacts.length === 1 ? 'contact' : 'contacts'} — ${matches.length} ${matches.length === 1 ? 'is' : 'are'} on ZChat.`);
    setSyncing(false);
  };

  const handleSyncDeviceContacts = async () => {
    setSyncing(true); setSyncNote(null);
    try {
      const contacts = await pickDeviceContacts();
      await syncWithContacts(contacts);
    } catch {
      setSyncNote('Contact access was denied or cancelled.');
      setSyncing(false);
    }
  };

  // Compact phone-number lookup: works on every platform, no permissions needed
  const handlePhoneLookup = async () => {
    const trimmed = phoneInput.trim();
    if (!trimmed) return;
    setSyncing(true); setSyncNote(null);
    const numbers = trimmed.split(/[;,\s]+/).map(s => normalizePhone(s)).filter(s => s.length >= 8);
    if (numbers.length === 0) { setSyncNote('Enter a valid phone number.'); setSyncing(false); return; }
    const matches = await findFriendsByPhones(numbers);
    setContactMatches(matches);
    setShowPhoneInput(false);
    setPhoneInput('');
    setSyncNote(matches.length > 0
      ? `${matches.length} ${matches.length === 1 ? 'match' : 'matches'} found.`
      : 'No ZChat users found with that number.');
    setSyncing(false);
  };

  const handleMessage = async (userId: string) => {
    setStartingId(userId);
    const { error } = await startDirectChat(userId);
    setStartingId(null);
    if (!error) navigate({ name: 'chat', friendId: userId });
  };

  const handleCopyInvite = async () => {
    await navigator.clipboard.writeText(`Chat with me on ZChat! ${getInviteLink()}`).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShareInvite = async () => {
    const text = `Chat with me on ZChat! ${getInviteLink()}`;
    if (navigator.share) {
      try { await navigator.share({ title: 'ZChat', text }); return; } catch { /* cancelled */ }
    }
    handleCopyInvite();
  };

  // Search matches ZChat usernames AND locally saved contact names (e.g. "Shiv")
  const matchesQuery = (name: string | null, username: string) => {
    if (!query.trim()) return true;
    const q = query.trim().toLowerCase();
    return username.toLowerCase().includes(q) || (name ?? '').toLowerCase().includes(q);
  };

  const contactNameFor = (u: ContactMatch): string | null => u.full_name;

  const filteredContactMatches = (contactMatches ?? []).filter(u => matchesQuery(u.full_name ?? contactNameFor(u), u.username));

  return (
    <div className="flex flex-col h-screen bg-dark-950">
      <header className="glass-strong sticky top-0 z-20 border-b border-dark-700/50 safe-top">
        <div className="px-4 py-3">
          <div className="flex items-center justify-between mb-3">
            <h1 className="text-xl font-bold text-white">Find Friends</h1>
            <button onClick={() => setShowMyQr(true)} className="flex items-center gap-1.5 text-xs font-semibold text-brand-400 bg-brand-500/10 hover:bg-brand-500/20 px-3 py-2 rounded-xl active:scale-95 transition-all">
              <QrCode size={14} /> My QR
            </button>
            <button onClick={() => setShowScanner(true)} className="flex items-center gap-1.5 text-xs font-semibold text-white bg-dark-700 hover:bg-dark-600 px-3 py-2 rounded-xl active:scale-95 transition-all">
              <ScanLine size={14} /> Scan
            </button>
          </div>
          <div className="flex gap-2">
            <button onClick={() => setTab('contacts')} className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold transition-all ${tab === 'contacts' ? 'bg-dark-700 text-white' : 'text-dark-400 hover:bg-dark-800'}`}>
              <Users size={16} /> Contacts
            </button>
            <button onClick={() => setTab('username')} className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold transition-all ${tab === 'username' ? 'bg-dark-700 text-white' : 'text-dark-400 hover:bg-dark-800'}`}>
              <Search size={16} /> Username
            </button>
          </div>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto no-scrollbar">
        {tab === 'contacts' ? (
          contactMatches === null ? (
            <div className="px-6 pt-8">
              <EmptyState
                icon={<Smartphone size={32} />}
                title="Find friends by phone"
                description="Sync your device contacts or type a phone number. Your numbers are only used for matching and never shown to anyone."
                action={
                  <>
                    {isContactPickerAvailable() && (
                      <button onClick={handleSyncDeviceContacts} disabled={syncing}
                        className="glossy-bubble-emerald text-white font-semibold text-sm px-5 py-2.5 rounded-2xl active:scale-95 transition-all flex items-center gap-2">
                        {syncing ? <Loader2 size={16} className="animate-spin" /> : <Phone size={16} />} Sync Contacts
                      </button>
                    )}
                    <button onClick={() => setShowPhoneInput(true)} disabled={syncing}
                      className="glossy-bubble-idle text-white font-semibold text-sm px-5 py-2.5 rounded-2xl active:scale-95 transition-all flex items-center gap-2">
                      <Keyboard size={16} /> Enter Number
                    </button>
                    <button onClick={handleShareInvite}
                      className="glossy-bubble-idle text-white font-semibold text-sm px-5 py-2.5 rounded-2xl active:scale-95 transition-all flex items-center gap-2">
                      <Share2 size={16} /> Invite Friends
                    </button>
                  </>
                }
              />
              {syncNote && <p className="text-xs text-amber-300 text-center mt-3 px-4">{syncNote}</p>}
              {showPhoneInput && (
                <div className="mt-4 flex items-center gap-2 animate-slide-up">
                  <input
                    value={phoneInput}
                    onChange={e => setPhoneInput(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') void handlePhoneLookup(); }}
                    placeholder="+1 555 000 1234"
                    type="tel"
                    autoFocus
                    className="flex-1 bg-dark-800 border border-dark-700 focus:border-brand-500 rounded-xl px-3 py-2.5 text-sm text-white placeholder-dark-500 outline-none transition-colors"
                  />
                  <button onClick={() => void handlePhoneLookup()} disabled={syncing}
                    className="glossy-bubble-emerald text-white text-xs font-semibold px-4 py-2.5 rounded-xl active:scale-95 transition-all flex items-center gap-1.5">
                    {syncing ? <Loader2 size={13} className="animate-spin" /> : <Search size={13} />} Find
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col px-2 pt-2 pb-4">
              <div className="px-3 py-2">
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-dark-400" />
                  <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search contacts by name or username..."
                    className="w-full bg-dark-800 border border-dark-700 focus:border-brand-500 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-dark-500 outline-none transition-colors" />
                </div>
              </div>
              <div className="flex items-center justify-between px-3 py-2">
                <p className="text-xs text-dark-400">{filteredContactMatches.length} {filteredContactMatches.length === 1 ? 'contact' : 'contacts'} on ZChat</p>
                <div className="flex items-center gap-3">
                  {isContactPickerAvailable() && (
                    <button onClick={handleSyncDeviceContacts} className="text-xs text-brand-400 font-semibold flex items-center gap-1">
                      <Phone size={12} /> Re-sync
                    </button>
                  )}
                  <div className="flex items-center justify-end gap-3">
                    <button onClick={() => setShowScanner(true)} className="text-xs text-brand-400 font-semibold flex items-center gap-1">
                      <ScanLine size={12} /> Scan QR
                    </button>
                    <button onClick={() => setShowPhoneInput(true)} className="text-xs text-dark-400 font-semibold flex items-center gap-1">
                      <Keyboard size={12} /> Number
                    </button>
                  </div>
                </div>
              </div>
              {syncNote && <p className="text-xs text-amber-300 px-3 pb-1">{syncNote}</p>}
              {showPhoneInput && (
                <div className="px-3 pb-2 flex items-center gap-2 animate-slide-up">
                  <input
                    value={phoneInput}
                    onChange={e => setPhoneInput(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') void handlePhoneLookup(); }}
                    placeholder="+1 555 000 1234"
                    type="tel"
                    className="flex-1 bg-dark-800 border border-dark-700 focus:border-brand-500 rounded-xl px-3 py-2 text-xs text-white placeholder-dark-500 outline-none transition-colors"
                  />
                  <button onClick={() => void handlePhoneLookup()} disabled={syncing}
                    className="glossy-bubble-emerald text-white text-xs font-semibold px-3.5 py-2 rounded-lg active:scale-95 transition-all">
                    Find
                  </button>
                </div>
              )}
              {filteredContactMatches.length === 0 ? (
                <EmptyState icon={<Users size={32} />} title={query ? 'No matching contacts' : 'No contacts found'} description={query ? `Nothing matches "${query}".` : 'None of your contacts are on ZChat yet. Invite them!'} />
              ) : filteredContactMatches.map((u) => (
                <button key={u.id} onClick={() => handleMessage(u.id)} disabled={startingId === u.id}
                  className="w-full flex items-center gap-3 px-3 py-3 rounded-2xl hover:bg-dark-800/60 active:bg-dark-800 transition-colors text-left animate-slide-up">
                  <Avatar id={u.id} name={u.username} src={u.avatar_url} size="lg" showStatus online={u.status === 'online'} />
                  <div className="flex-1 min-w-0">
                    <h3 className="font-semibold text-white truncate">{u.full_name || u.username}</h3>
                    <p className="text-xs text-dark-400 truncate">@{u.username} · {formatLastSeen(u.last_seen_at, u.status)}</p>
                  </div>
                  {startingId === u.id && <Loader2 size={16} className="animate-spin text-brand-400" />}
                  <MessageCircle size={16} className="text-brand-400" />
                </button>
              ))}
            </div>
          )
        ) : (
          <>
            <div className="px-4 py-3">
              <form onSubmit={handleSearch}>
                <div className="relative">
                  <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-dark-400" />
                  <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search by username or contact name..." autoCapitalize="none"
                    className="w-full bg-dark-800 border border-dark-700 focus:border-brand-500 rounded-xl pl-11 pr-4 py-3 text-sm text-white placeholder-dark-500 outline-none transition-colors" />
                </div>
              </form>
            </div>
            {loading ? (
              <div className="flex flex-col gap-3 px-4 py-4">
                {[1,2,3,4].map(i => <div key={i} className="flex items-center gap-3 animate-pulse"><div className="w-12 h-12 rounded-full shimmer-bg" /><div className="flex-1 space-y-2"><div className="h-4 w-32 rounded shimmer-bg" /><div className="h-3 w-20 rounded shimmer-bg" /></div></div>)}
              </div>
            ) : !searched ? (
              <EmptyState icon={<Search size={32} />} title="Search for friends" description="Enter a username above. ZChat opens a chat instantly — no friend request needed." />
            ) : results.length === 0 ? (
              <EmptyState icon={<Search size={32} />} title="No users found" description={`We couldn't find anyone matching "${query}". Try a different username.`} />
            ) : (
              <div className="flex flex-col px-2 pt-2 pb-4">
                <p className="text-xs text-dark-400 px-3 py-2">{results.length} {results.length === 1 ? 'result' : 'results'}</p>
                {results.map((u) => (
                  <button key={u.id} onClick={() => handleMessage(u.id)} disabled={startingId === u.id}
                    className="w-full flex items-center gap-3 px-3 py-3 rounded-2xl hover:bg-dark-800/60 active:bg-dark-800 transition-colors text-left animate-slide-up">
                    <Avatar id={u.id} name={u.username} src={u.avatar_url} size="lg" showStatus online={u.status === 'online'} />
                    <div className="flex-1 min-w-0">
                      <h3 className="font-semibold text-white truncate">{u.full_name || u.username}</h3>
                      <p className="text-xs text-dark-400 truncate">@{u.username} · {formatLastSeen(u.last_seen_at, u.status)}</p>
                    </div>
                    {startingId === u.id && <Loader2 size={16} className="animate-spin text-brand-400" />}
                    <UserPlus size={16} className="text-brand-400" />
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* My QR profile modal */}
      {showMyQr && profile && <QrModal onClose={() => setShowMyQr(false)} username={profile.username} fullName={profile.full_name || profile.username} avatarUrl={profile.avatar_url} />}

      {/* Live camera QR scanner */}
      {showScanner && (
        <Suspense fallback={null}>
          <QrScanner onClose={() => setShowScanner(false)} />
        </Suspense>
      )}
    </div>
  );
}

function QrModal({ onClose, username, fullName, avatarUrl }: { onClose: () => void; username: string; fullName: string; avatarUrl: string | null }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [copied, setCopied] = useState(false);

  // Premium card look: brand-tinted modules on deep navy, rounded finder
  // eyes via qrcode's shape hints are not supported, so the frame gradient
  // + glow + wordmark carry the premium feel while the code stays scannable
  useEffect(() => {
    (async () => {
      const QR = await import('qrcode');
      QR.toCanvas(canvasRef.current, `${window.location.origin}?add=${username}`, {
        width: 440,
        margin: 2,
        color: { dark: '#5a8cff', light: '#101425' },
        errorCorrectionLevel: 'H',
      }).catch(() => {});
    })();
  }, [username]);

  return (
    <div className="fixed inset-0 z-40 bg-black/80 backdrop-blur-sm flex items-center justify-center p-6" onClick={onClose}>
      <div className="relative max-w-xs w-full animate-scale-in text-center" onClick={e => e.stopPropagation()}>
        {/* Card */}
        <div className="relative rounded-[2rem] p-[1.5px] gradient-brand shadow-2xl shadow-brand-600/30">
          <div className="rounded-[calc(2rem-1.5px)] bg-dark-950 p-6">
            <p className="text-[10px] font-bold uppercase tracking-[0.3em] gradient-brand-text">ZChat</p>
            <div className="relative mx-auto mt-4 w-fit rounded-3xl p-2.5 bg-gradient-to-b from-brand-500/25 to-accent-500/15 ring-1 ring-white/10">
              <div className="absolute inset-0 rounded-3xl bg-brand-500/10 blur-md" />
              <canvas ref={canvasRef} className="relative mx-auto rounded-2xl" />
            </div>
            <div className="mt-5 flex items-center justify-center gap-3">
              <Avatar id={username} name={fullName} src={avatarUrl} size="md" />
              <div className="text-left min-w-0">
                <h3 className="text-sm font-bold text-white truncate">{fullName}</h3>
                <p className="text-xs text-dark-400 truncate">@{username}</p>
              </div>
            </div>
            <p className="text-[11px] text-dark-400 mt-4">Scan to chat with me on ZChat</p>
          </div>
        </div>
        <button
          onClick={async () => {
            await navigator.clipboard.writeText(`${window.location.origin}?add=${username}`).catch(() => {});
            setCopied(true); setTimeout(() => setCopied(false), 2000);
          }}
          className="mt-4 w-full flex items-center justify-center gap-2 bg-dark-800 border border-dark-700 text-dark-200 text-xs font-semibold py-2.5 rounded-xl active:scale-95 transition-all"
        >
          {copied ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />} {copied ? 'Link copied!' : 'Copy profile link'}
        </button>
        <button onClick={onClose} className="mt-2 w-full text-xs text-dark-400 py-2.5 hover:text-white transition-colors">Close</button>
      </div>
    </div>
  );
}
