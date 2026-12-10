import { createContext, useContext, useEffect, useState, useCallback, ReactNode } from 'react';
import { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/types';
import { updateLastSeen, setOffline, getProfile } from '@/lib/api';

interface PhoneAuthResult {
  error: string | null;
  isNewUser?: boolean;
}

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  signInWithGoogle: () => Promise<{ error: string | null }>;
  savePhoneNumber: (phone: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  softDeleteAccount: () => Promise<{ error: string | null }>;
  permanentlyDeleteAccount: () => Promise<{ error: string | null }>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(async (uid: string) => {
    const p = await getProfile(uid);
    if (p) setProfile(p);
    return p;
  }, []);

  const refreshProfile = useCallback(async () => {
    if (user) await loadProfile(user.id);
  }, [user, loadProfile]);

  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      setUser(data.session?.user ?? null);
      if (data.session?.user) {
        loadProfile(data.session.user.id).finally(() => { if (mounted) setLoading(false); });
        updateLastSeen();
      } else {
        setLoading(false);
      }
    });

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
      setUser(newSession?.user ?? null);
      if (newSession?.user) {
        (async () => { await loadProfile(newSession.user.id); updateLastSeen(); })();
      } else {
        setProfile(null);
      }
    });

    return () => {
      mounted = false;
      authListener.subscription.unsubscribe();
    };
  }, [loadProfile]);

  // Presence
  useEffect(() => {
    if (!user) return;
    updateLastSeen();
    const interval = setInterval(() => updateLastSeen(), 60000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') updateLastSeen();
      else setOffline();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('beforeunload', () => setOffline());
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
      setOffline();
    };
  }, [user]);

  const savePhoneNumber = async (phone: string): Promise<{ error: string | null }> => {
    if (!user) return { error: 'Not signed in' };
    const { error } = await supabase
      .from('profiles')
      .update({ phone, phone_verified: false })
      .eq('id', user.id);
    if (error) return { error: 'Could not save your number. Please try again.' };
    await loadProfile(user.id);
    return { error: null };
  };

  const signInWithGoogle = async (): Promise<{ error: string | null }> => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    return { error: error?.message ?? null };
  };

  const signOut = async () => {
    await setOffline();
    await supabase.auth.signOut();
    setProfile(null); setUser(null); setSession(null);
  };

  const softDeleteAccount = async (): Promise<{ error: string | null }> => {
    try {
      const { error } = await supabase.rpc('soft_delete_account');
      if (error) return { error: error.message };
      await signOut();
      return { error: null };
    } catch (e: any) {
      return { error: e?.message ?? 'Failed to delete account' };
    }
  };

  const permanentlyDeleteAccount = async (): Promise<{ error: string | null }> => {
    try {
      const { error } = await supabase.rpc('permanently_delete_account');
      if (error) return { error: error.message };
      setProfile(null); setUser(null); setSession(null);
      return { error: null };
    } catch (e: any) {
      return { error: e?.message ?? 'Failed to permanently delete account' };
    }
  };

  return (
    <AuthContext.Provider value={{ user, session, profile, loading, signInWithGoogle, savePhoneNumber, signOut, refreshProfile, softDeleteAccount, permanentlyDeleteAccount }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
