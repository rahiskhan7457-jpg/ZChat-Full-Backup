import { useState, useRef, useEffect } from 'react';
import { ArrowRight, ArrowLeft, AlertCircle, Phone, ShieldCheck, Loader2 } from 'lucide-react';
import Logo from '@/components/Logo';
import { useAuth } from '@/context/AuthContext';
import { useNav } from '@/context/NavContext';
import { COUNTRIES, normalizePhone, isValidPhone, type Country } from '@/lib/countries';
import { cn } from '@/lib/utils';

export default function PhoneSetupScreen() {
  const { savePhoneNumber } = useAuth();
  const { navigate } = useNav();
  const [selectedCountry, setSelectedCountry] = useState<Country>(COUNTRIES[0]);
  const [showCountryPicker, setShowCountryPicker] = useState(false);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const fullNumber = normalizePhone(selectedCountry.dialCode, phoneNumber);
  const phoneValid = isValidPhone(fullNumber);

  useEffect(() => { inputRef.current?.focus(); }, []);

  const handleSubmit = async () => {
    if (!phoneValid || loading) return;
    setError(null);
    setLoading(true);
    const { error: err } = await savePhoneNumber(fullNumber);
    setLoading(false);
    if (err) { setError(err); return; }
    navigate({ name: 'home' });
  };

  return (
    <div className="min-h-screen flex flex-col bg-dark-950 px-6 py-10 safe-top safe-bottom">
      <div className="flex-1 flex flex-col justify-center max-w-sm mx-auto w-full">
        <div className="flex flex-col items-center mb-8 animate-slide-up">
          <Logo size="md" />
          <div className="w-14 h-14 rounded-2xl bg-brand-500/15 text-brand-400 flex items-center justify-center mt-5">
            <Phone size={26} />
          </div>
        </div>

        <div className="flex flex-col gap-2 mb-8 animate-slide-up" style={{ animationDelay: '0.05s' }}>
          <h2 className="text-2xl font-bold text-white">Add your phone number</h2>
          <p className="text-dark-400 text-sm leading-relaxed">
            Add your phone number so your friends can find you and message you.
          </p>
          <p className="flex items-center gap-1.5 text-xs text-dark-500 mt-1">
            <ShieldCheck size={14} className="text-emerald-400 shrink-0" />
            Your number is never shown to other users.
          </p>
        </div>

        <div className="flex flex-col gap-4 animate-slide-up" style={{ animationDelay: '0.1s' }}>
          {error && (
            <div className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm animate-fade-in">
              <AlertCircle size={18} className="shrink-0" /><span>{error}</span>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-dark-300 ml-1">Phone Number</label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowCountryPicker(s => !s)}
                className="flex items-center gap-2 bg-dark-800 border border-dark-700 focus:border-brand-500 rounded-xl px-3 py-3.5 text-sm text-white outline-none transition-colors shrink-0"
              >
                <span className="text-xl">{selectedCountry.flag}</span>
                <span className="font-medium">{selectedCountry.dialCode}</span>
              </button>
              <div className="relative flex-1">
                <input
                  ref={inputRef}
                  type="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value.replace(/\D/g, ''))}
                  onKeyDown={(e) => { if (e.key === 'Enter') handleSubmit(); }}
                  placeholder="98765 43210"
                  inputMode="numeric"
                  className="w-full bg-dark-800 border border-dark-700 focus:border-brand-500 rounded-xl px-4 py-3.5 text-sm text-white placeholder-dark-500 outline-none transition-colors tracking-wider"
                />
              </div>
            </div>
          </div>

          <button
            onClick={handleSubmit}
            disabled={!phoneValid || loading}
            className="w-full flex items-center justify-center gap-2 gradient-brand text-white font-semibold py-3.5 rounded-xl text-sm shadow-lg shadow-brand-600/20 active:scale-[0.97] transition-all disabled:opacity-40 disabled:shadow-none"
          >
            {loading ? <Loader2 size={18} className="animate-spin" /> : <>Continue <ArrowRight size={18} /></>}
          </button>

          <button
            onClick={() => { sessionStorage.setItem('zchat-phone-skipped', '1'); navigate({ name: 'home' }); }}
            className="text-center text-xs text-dark-500 hover:text-dark-300 transition-colors py-2"
          >
            Skip for now
          </button>
        </div>

        {showCountryPicker && (
          <div className="mt-2 bg-dark-800 border border-dark-700 rounded-xl overflow-hidden max-h-64 overflow-y-auto no-scrollbar animate-fade-in z-30">
            {COUNTRIES.map(country => (
              <button
                key={country.code}
                type="button"
                onClick={() => { setSelectedCountry(country); setShowCountryPicker(false); }}
                className={cn(
                  'flex items-center gap-3 w-full px-4 py-3 text-left hover:bg-dark-700 transition-colors',
                  selectedCountry.code === country.code && 'bg-dark-700'
                )}
              >
                <span className="text-xl">{country.flag}</span>
                <span className="flex-1 text-sm text-white truncate">{country.name}</span>
                <span className="text-sm text-dark-400 font-medium">{country.dialCode}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
