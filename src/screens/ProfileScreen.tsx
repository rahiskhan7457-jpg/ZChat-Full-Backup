import { Settings, Edit3, Phone, User, Calendar, Info } from 'lucide-react';
import Avatar from '@/components/Avatar';
import Button from '@/components/Button';
import { useAuth } from '@/context/AuthContext';
import { useNav } from '@/context/NavContext';
import { formatLastSeen } from '@/lib/utils';

export default function ProfileScreen() {
  const { profile, user } = useAuth();
  const { navigate } = useNav();

  const joinDate = profile?.created_at ? new Date(profile.created_at).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : '';

  return (
    <div className="flex flex-col h-screen bg-dark-950">
      <header className="glass-strong sticky top-0 z-20 border-b border-dark-700/50 safe-top">
        <div className="flex items-center justify-between px-4 py-3">
          <h1 className="text-lg font-bold text-white">Profile</h1>
          <button onClick={() => navigate({ name: 'settings' })} className="flex items-center justify-center w-9 h-9 rounded-full hover:bg-dark-800 active:scale-90 transition-all text-dark-200">
            <Settings size={20} />
          </button>
        </div>
      </header>
      <div className="flex-1 overflow-y-auto no-scrollbar">
        <div className="relative flex flex-col items-center pt-8 pb-6 px-6">
          <div className="absolute top-0 left-0 right-0 h-48 overflow-hidden">
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-80 h-80 bg-brand-600/10 rounded-full blur-3xl" />
            <div className="absolute top-1/3 right-1/4 w-40 h-40 bg-accent-500/10 rounded-full blur-3xl" />
          </div>
          <div className="relative animate-scale-in">
            <div className="absolute -inset-2 rounded-full bg-gradient-to-tr from-brand-600/40 via-accent-500/30 to-transparent blur-md animate-glow" />
            <div className="relative">
              <Avatar id={profile?.id ?? ''} name={profile?.username ?? ''} src={profile?.avatar_url} size="2xl" showStatus online={profile?.status === 'online'} />
            </div>
          </div>
          <h2 className="text-2xl font-bold text-white mt-4 animate-fade-in-up">{profile?.full_name || profile?.username}</h2>
          <p className="text-dark-400 text-sm mt-1 animate-fade-in-up" style={{ animationDelay: '0.05s' }}>@{profile?.username}</p>
          {profile?.bio && <p className="text-dark-200 text-sm text-center mt-3 max-w-xs leading-relaxed">{profile.bio}</p>}
          <div className="flex items-center gap-3 mt-5">
            <Button onClick={() => navigate({ name: 'edit-profile' })} variant="primary" size="sm"><Edit3 size={16} /> Edit Profile</Button>
            <Button onClick={() => navigate({ name: 'settings' })} variant="secondary" size="sm"><Settings size={16} /> Settings</Button>
          </div>
        </div>
        <div className="px-4 pb-6">
          <h3 className="text-xs font-bold text-dark-400 uppercase tracking-wider px-2 py-3">Account Information</h3>
          <div className="bg-dark-800/50 rounded-2xl border border-dark-700/50 overflow-hidden animate-slide-up" style={{ animationDelay: '0.1s' }}>
            <InfoRow icon={<Phone size={18} />} label="Phone" value={profile?.phone ?? '—'} />
            <div className="h-px bg-dark-700/50 mx-4" />
            <InfoRow icon={<User size={18} />} label="Username" value={`@${profile?.username}`} />
            <div className="h-px bg-dark-700/50 mx-4" />
            <InfoRow icon={<Info size={18} />} label="Status" value={formatLastSeen(profile?.last_seen_at ?? null, profile?.status ?? null)} />
            {joinDate && (<><div className="h-px bg-dark-700/50 mx-4" /><InfoRow icon={<Calendar size={18} />} label="Member Since" value={joinDate} /></>)}
          </div>
        </div>
      </div>
    </div>
  );
}

function InfoRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 px-4 py-3.5">
      <div className="text-dark-400">{icon}</div>
      <div className="flex-1 min-w-0"><p className="text-xs text-dark-400">{label}</p><p className="text-sm text-white font-medium truncate">{value}</p></div>
    </div>
  );
}
