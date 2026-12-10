import { useState } from 'react';
import { MessageCircle, Shield, Zap } from 'lucide-react';
import Logo from '@/components/Logo';
import { useAuth } from '@/context/AuthContext';

export default function WelcomeScreen() {
  const { signInWithGoogle } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogle = async () => {
    setError(null);
    setLoading(true);
    const { error: err } = await signInWithGoogle();
    if (err) {
      setError('Google sign-in failed. Please try again.');
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-dark-950 relative overflow-hidden flex flex-col">
      {/* Animated background */}
      <div className="absolute inset-0 overflow-hidden">
        <div className="absolute -top-32 -left-24 w-96 h-96 bg-brand-600/25 rounded-full blur-3xl animate-float-slow" />
        <div className="absolute top-1/3 -right-28 w-80 h-80 bg-accent-500/20 rounded-full blur-3xl animate-float-slower" />
        <div className="absolute bottom-0 left-1/4 w-72 h-72 bg-brand-500/15 rounded-full blur-3xl animate-float-slow" style={{ animationDelay: '2s' }} />
        <div className="absolute inset-0 opacity-[0.03]" style={{ backgroundImage: 'radial-gradient(circle at 1px 1px, white 1px, transparent 0)', backgroundSize: '32px 32px' }} />
      </div>

      <div className="relative flex-1 flex flex-col items-center justify-center px-6 safe-top safe-bottom">
        <div className="flex flex-col items-center animate-scale-in">
          <div className="w-28 h-28 rounded-[32px] gradient-brand flex items-center justify-center shadow-2xl shadow-brand-600/40 animate-glow">
            <Logo size="lg" />
          </div>
          <h1 className="text-5xl font-extrabold tracking-tight mt-6 text-white">
            <span className="gradient-brand-text">Z</span>Chat
          </h1>
          <p className="text-dark-300 text-lg mt-3 font-medium text-center">Connect. Chat. Stay Close.</p>
        </div>

        <div className="flex flex-col gap-3 mt-10 mb-12 w-full max-w-xs animate-slide-up" style={{ animationDelay: '0.15s' }}>
          {[
            { icon: <MessageCircle size={16} />, text: 'Private messages, voice notes & media' },
            { icon: <Zap size={16} />, text: 'Find friends instantly by phone contacts' },
            { icon: <Shield size={16} />, text: 'Your numbers and chats stay private' },
          ].map((f, i) => (
            <div key={i} className="flex items-center gap-3 bg-dark-800/60 backdrop-blur border border-dark-700/60 rounded-2xl px-4 py-3 animate-slide-up" style={{ animationDelay: `${0.25 + i * 0.1}s` }}>
              <span className="w-8 h-8 rounded-xl bg-brand-500/15 text-brand-400 flex items-center justify-center shrink-0">{f.icon}</span>
              <span className="text-sm text-dark-200">{f.text}</span>
            </div>
          ))}
        </div>

        <div className="w-full max-w-xs animate-slide-up" style={{ animationDelay: '0.55s' }}>
          {error && <p className="text-red-400 text-xs text-center mb-3">{error}</p>}
          <button
            onClick={handleGoogle}
            disabled={loading}
            className="w-full flex items-center justify-center gap-3 bg-white hover:bg-gray-100 disabled:opacity-60 text-gray-900 text-sm font-semibold rounded-2xl py-4 shadow-xl active:scale-[0.97] transition-all"
          >
            {loading ? (
              <span className="w-5 h-5 border-2 border-gray-300 border-t-gray-700 rounded-full animate-spin" />
            ) : (
              <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.57 5.57 0 0 1-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09A11.99 11.99 0 0 0 12 24z" />
                <path fill="#FBBC05" d="M5.27 14.29a7.2 7.2 0 0 1 0-4.58V6.62H1.29a11.99 11.99 0 0 0 0 10.76l3.98-3.09z" />
                <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.7 0 3.99 2.47 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75z" />
              </svg>
            )}
            Continue with Google
          </button>
          <p className="text-center text-xs text-dark-500 mt-6">
            By continuing, you agree to ZChat's Terms & Privacy Policy.
          </p>
        </div>
      </div>
    </div>
  );
}
