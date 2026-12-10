import { useState, FormEvent, useEffect } from 'react';
import { Camera, AlertCircle, Check } from 'lucide-react';
import Avatar from '@/components/Avatar';
import Button from '@/components/Button';
import ScreenHeader from '@/components/ScreenHeader';
import { useAuth } from '@/context/AuthContext';
import { useNav } from '@/context/NavContext';
import { updateProfile, isUsernameTaken } from '@/lib/api';

export default function EditProfileScreen() {
  const { profile, user, refreshProfile } = useAuth();
  const { goBack } = useNav();
  const [username, setUsername] = useState(profile?.username ?? '');
  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatar_url ?? '');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);
  const [usernameTaken, setUsernameTaken] = useState(false);
  const [usernameChecking, setUsernameChecking] = useState(false);

  const usernameChanged = username !== profile?.username;
  const usernameValid = username.length >= 3 && /^[a-zA-Z0-9_]+$/.test(username);
  const formValid = usernameValid && (!usernameChanged || !usernameTaken);

  useEffect(() => {
    if (!usernameChanged || !usernameValid) { setUsernameTaken(false); return; }
    let cancelled = false;
    setUsernameChecking(true);
    (async () => {
      const taken = await isUsernameTaken(username, user?.id);
      if (!cancelled) { setUsernameTaken(taken); setUsernameChecking(false); }
    })();
    return () => { cancelled = true; };
  }, [username, usernameChanged, usernameValid, user?.id]);

  const handleAvatarChange = () => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*';
    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => setAvatarUrl(reader.result as string);
      reader.readAsDataURL(file);
    };
    input.click();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !formValid) return;
    setError(null); setSuccess(false); setLoading(true);
    const { error: err } = await updateProfile(user.id, { username, full_name: fullName, bio, avatar_url: avatarUrl || null });
    setLoading(false);
    if (err) { setError(err); } else { setSuccess(true); await refreshProfile(); setTimeout(() => goBack(), 800); }
  };

  return (
    <div className="flex flex-col h-screen bg-dark-950">
      <ScreenHeader title="Edit Profile" onBack={goBack} />
      <div className="flex-1 overflow-y-auto no-scrollbar">
        <form onSubmit={handleSubmit} className="flex flex-col gap-5 px-4 py-6 max-w-md mx-auto w-full">
          <div className="flex flex-col items-center gap-3 mb-2">
            <button onClick={handleAvatarChange} className="relative group">
              <Avatar id={profile?.id ?? ''} name={profile?.username ?? ''} src={avatarUrl || undefined} size="xl" />
              <span className="absolute inset-0 rounded-full bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity"><Camera size={24} className="text-white" /></span>
              <span className="absolute bottom-0 right-0 w-7 h-7 rounded-full gradient-brand flex items-center justify-center border-2 border-dark-950"><Camera size={14} className="text-white" /></span>
            </button>
            <button type="button" onClick={handleAvatarChange} className="text-xs text-brand-400 font-semibold hover:text-brand-300 transition-colors">Change Profile Photo</button>
          </div>
          {error && (
            <div className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm animate-fade-in">
              <AlertCircle size={18} className="shrink-0" /><span>{error}</span>
            </div>
          )}
          {success && (
            <div className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-sm animate-fade-in">
              <Check size={18} className="shrink-0" /><span>Profile updated successfully!</span>
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-dark-300 ml-1">Username</label>
            <input type="text" value={username} onChange={e => setUsername(e.target.value)} autoCapitalize="none"
              className={`w-full bg-dark-800 border rounded-xl px-4 py-3 text-sm text-white outline-none transition-colors ${!usernameValid ? 'border-red-500/50' : usernameTaken ? 'border-red-500/50' : 'border-dark-700 focus:border-brand-500'}`} />
            {!usernameValid && <span className="text-xs text-red-400 ml-1">At least 3 characters, letters/numbers/underscore only</span>}
            {usernameValid && usernameTaken && !usernameChecking && <span className="text-xs text-red-400 ml-1">This username is already taken</span>}
            {usernameValid && usernameChanged && !usernameTaken && !usernameChecking && <span className="text-xs text-emerald-400 ml-1">Username is available</span>}
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-dark-300 ml-1">Full Name</label>
            <input type="text" value={fullName} onChange={e => setFullName(e.target.value)} placeholder="Your display name"
              className="w-full bg-dark-800 border border-dark-700 focus:border-brand-500 rounded-xl px-4 py-3 text-sm text-white placeholder-dark-500 outline-none transition-colors" />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-dark-300 ml-1">Bio</label>
            <textarea value={bio} onChange={e => setBio(e.target.value)} placeholder="Tell people about yourself..." rows={4} maxLength={150}
              className="w-full bg-dark-800 border border-dark-700 focus:border-brand-500 rounded-xl px-4 py-3 text-sm text-white placeholder-dark-500 outline-none transition-colors resize-none" />
            <span className="text-xs text-dark-500 ml-1">{bio.length}/150</span>
          </div>
          <Button type="submit" size="lg" fullWidth loading={loading} disabled={!formValid || usernameChecking} className="mt-2">
            {loading ? 'Saving...' : 'Save Changes'}
          </Button>
        </form>
      </div>
    </div>
  );
}
