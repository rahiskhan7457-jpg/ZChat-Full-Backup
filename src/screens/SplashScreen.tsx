import { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useNav } from '@/context/NavContext';
import Logo from '@/components/Logo';

export default function SplashScreen() {
  const { loading, user } = useAuth();
  const { navigate } = useNav();
  const [minElapsed, setMinElapsed] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setMinElapsed(true), 1800);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (minElapsed && !loading) {
      navigate({ name: user ? 'home' : 'login' });
    }
  }, [minElapsed, loading, user, navigate]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-dark-950 overflow-hidden">
      <div className="absolute inset-0 overflow-hidden">
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-72 h-72 bg-brand-600/20 rounded-full blur-3xl animate-pulse-soft" />
        <div className="absolute bottom-1/4 left-1/2 -translate-x-1/2 w-72 h-72 bg-accent-500/15 rounded-full blur-3xl animate-pulse-soft" style={{ animationDelay: '0.5s' }} />
      </div>
      <div className="relative flex flex-col items-center gap-6 animate-scale-in">
        <div className="flex flex-col items-center gap-4">
          <div className="w-24 h-24 rounded-[28px] gradient-brand flex items-center justify-center shadow-2xl shadow-brand-600/30">
            <svg viewBox="0 0 24 24" fill="none" className="w-12 h-12 text-white" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
            </svg>
          </div>
          <div className="text-center">
            <h1 className="text-4xl font-extrabold tracking-tight">
              <span className="gradient-brand-text">Z</span><span className="text-white">Chat</span>
            </h1>
            <p className="text-dark-400 text-sm mt-2 font-medium">Connect. Chat. Stay Close.</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 mt-4">
          <span className="w-2 h-2 rounded-full bg-brand-500 animate-bounce-dot" />
          <span className="w-2 h-2 rounded-full bg-brand-500 animate-bounce-dot" style={{ animationDelay: '0.16s' }} />
          <span className="w-2 h-2 rounded-full bg-brand-500 animate-bounce-dot" style={{ animationDelay: '0.32s' }} />
        </div>
      </div>
    </div>
  );
}
