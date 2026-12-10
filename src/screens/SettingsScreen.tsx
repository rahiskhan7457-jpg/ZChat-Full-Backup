import { useState } from 'react';
import { Moon, Bell, Lock, User, LogOut, ChevronRight, Info, Volume2, Globe, Shield, Trash2, AlertTriangle, UserX } from 'lucide-react';
import ScreenHeader from '@/components/ScreenHeader';
import Button from '@/components/Button';
import { useAuth } from '@/context/AuthContext';
import { useNav } from '@/context/NavContext';
import { cn } from '@/lib/utils';

type DeleteMode = 'none' | 'soft-confirm' | 'permanent-confirm' | 'permanent-warning';

export default function SettingsScreen() {
  const { signOut, softDeleteAccount, permanentlyDeleteAccount } = useAuth();
  const { navigate } = useNav();
  const [notifications, setNotifications] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [readReceipts, setReadReceipts] = useState(true);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [deleteMode, setDeleteMode] = useState<DeleteMode>('none');
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleLogout = async () => {
    if (!confirmLogout) { setConfirmLogout(true); setTimeout(() => setConfirmLogout(false), 3000); return; }
    await signOut();
    navigate({ name: 'login' });
  };

  const handleSoftDelete = async () => {
    setDeleteLoading(true);
    setDeleteError(null);
    const { error } = await softDeleteAccount();
    setDeleteLoading(false);
    if (error) {
      setDeleteError(error);
      setDeleteMode('none');
      return;
    }
    navigate({ name: 'login' });
  };

  const handlePermanentDelete = async () => {
    setDeleteLoading(true);
    setDeleteError(null);
    const { error } = await permanentlyDeleteAccount();
    setDeleteLoading(false);
    if (error) {
      setDeleteError(error);
      setDeleteMode('none');
      return;
    }
    navigate({ name: 'login' });
  };

  return (
    <div className="flex flex-col h-screen bg-dark-950">
      <ScreenHeader title="Settings" onBack={() => navigate({ name: 'profile' })} />
      <div className="flex-1 overflow-y-auto no-scrollbar">
        <div className="px-4 py-4 max-w-md mx-auto w-full flex flex-col gap-6">
          <Section title="Appearance">
            <Row icon={<Moon size={18} />} label="Dark Mode" description="Always on"><Toggle checked onChange={() => {}} disabled /></Row>
          </Section>
          <Section title="Notifications">
            <Row icon={<Bell size={18} />} label="Push Notifications" description="New messages & requests"><Toggle checked={notifications} onChange={setNotifications} /></Row>
            <Row icon={<Volume2 size={18} />} label="Sound" description="Message notification sounds"><Toggle checked={soundEnabled} onChange={setSoundEnabled} /></Row>
          </Section>
          <Section title="Privacy">
            <Row icon={<Shield size={18} />} label="Read Receipts" description="Show when you've read messages"><Toggle checked={readReceipts} onChange={setReadReceipts} /></Row>
            <LinkRow icon={<Lock size={18} />} label="Blocked Users" description="Manage blocked accounts" />
          </Section>
          <Section title="Account">
            <LinkRow icon={<User size={18} />} label="Account Information" description="View your account details" />
            <LinkRow icon={<Globe size={18} />} label="Language" description="English" />
            <LinkRow icon={<Info size={18} />} label="About ZChat" description="Version 1.0.0" />
          </Section>

          {/* Account deletion section */}
          <Section title="Account Management">
            <LinkRow
              icon={<UserX size={18} />}
              label="Deactivate Account"
              description="Temporarily disable. Recoverable for 30 days."
              onClick={() => { setDeleteMode('soft-confirm'); setDeleteError(null); }}
            />
            <LinkRow
              icon={<Trash2 size={18} />}
              label="Permanently Delete Account"
              description="Irreversibly remove all data. Cannot be recovered."
              danger
              onClick={() => { setDeleteMode('permanent-confirm'); setDeleteError(null); }}
            />
          </Section>

          {deleteError && (
            <div className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm animate-fade-in">
              <AlertTriangle size={18} className="shrink-0" /><span>{deleteError}</span>
            </div>
          )}

          {/* Soft delete confirmation */}
          {deleteMode === 'soft-confirm' && (
            <div className="bg-dark-800/50 rounded-2xl border border-amber-500/30 p-5 animate-fade-in">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-10 h-10 rounded-full bg-amber-500/10 flex items-center justify-center text-amber-400">
                  <UserX size={20} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Deactivate Account?</h3>
                  <p className="text-xs text-dark-400">Your profile, friends, and chats will be hidden.</p>
                </div>
              </div>
              <p className="text-sm text-dark-300 leading-relaxed mb-4">
                Your account will be deactivated for <span className="text-amber-400 font-semibold">30 days</span>. During this period, you can restore it by logging in with the same phone number. After 30 days, it may be permanently removed.
              </p>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" fullWidth onClick={() => setDeleteMode('none')}>Cancel</Button>
                <Button variant="primary" size="sm" fullWidth loading={deleteLoading} onClick={handleSoftDelete} className="bg-amber-500 hover:bg-amber-600">Deactivate</Button>
              </div>
            </div>
          )}

          {/* Permanent delete confirmation - step 1 */}
          {deleteMode === 'permanent-confirm' && (
            <div className="bg-dark-800/50 rounded-2xl border border-red-500/30 p-5 animate-fade-in">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-10 h-10 rounded-full bg-red-500/10 flex items-center justify-center text-red-400">
                  <AlertTriangle size={20} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Permanently Delete?</h3>
                  <p className="text-xs text-dark-400">This action cannot be undone.</p>
                </div>
              </div>
              <p className="text-sm text-dark-300 leading-relaxed mb-4">
                <span className="text-red-400 font-semibold">Warning:</span> Permanent deletion will erase your profile, friends, messages, and account history forever. You will not be able to recover this data, even by logging in with the same phone number.
              </p>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" fullWidth onClick={() => setDeleteMode('none')}>Cancel</Button>
                <Button variant="danger" size="sm" fullWidth onClick={() => setDeleteMode('permanent-warning')}>Continue</Button>
              </div>
            </div>
          )}

          {/* Permanent delete - final warning */}
          {deleteMode === 'permanent-warning' && (
            <div className="bg-dark-800/50 rounded-2xl border border-red-500/50 p-5 animate-fade-in">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-10 h-10 rounded-full bg-red-500/20 flex items-center justify-center text-red-400">
                  <Trash2 size={20} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Final Warning</h3>
                  <p className="text-xs text-dark-400">Are you absolutely sure?</p>
                </div>
              </div>
              <p className="text-sm text-dark-300 leading-relaxed mb-4">
                This is your last chance to cancel. Once you confirm, <span className="text-red-400 font-semibold">all your data will be permanently erased</span> and cannot be recovered by anyone, including ZChat support.
              </p>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" fullWidth onClick={() => setDeleteMode('none')}>Cancel</Button>
                <Button variant="danger" size="sm" fullWidth loading={deleteLoading} onClick={handlePermanentDelete}>Delete Forever</Button>
              </div>
            </div>
          )}

          <div className="pt-2">
            <button onClick={handleLogout}
              className={cn('w-full flex items-center justify-center gap-2 py-3.5 rounded-xl font-semibold text-sm transition-all active:scale-[0.97]',
                confirmLogout ? 'bg-red-500 text-white' : 'bg-red-500/10 text-red-400 hover:bg-red-500/20 border border-red-500/20')}>
              <LogOut size={18} />{confirmLogout ? 'Tap again to confirm' : 'Log Out'}
            </button>
          </div>
          <p className="text-center text-xs text-dark-500 pb-4">ZChat v1.0.0 — Connect. Chat. Stay Close.</p>
        </div>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (<div><h3 className="text-xs font-bold text-dark-400 uppercase tracking-wider px-2 pb-2">{title}</h3><div className="bg-dark-800/50 rounded-2xl border border-dark-700/50 overflow-hidden">{children}</div></div>);
}
function Row({ icon, label, description, children }: { icon: React.ReactNode; label: string; description: string; children: React.ReactNode }) {
  return (<div className="flex items-center gap-3 px-4 py-3.5"><div className="text-dark-400">{icon}</div><div className="flex-1 min-w-0"><p className="text-sm font-medium text-white">{label}</p><p className="text-xs text-dark-400">{description}</p></div>{children}</div>);
}
function LinkRow({ icon, label, description, onClick, danger }: { icon: React.ReactNode; label: string; description: string; onClick?: () => void; danger?: boolean }) {
  return (<button onClick={onClick} className="flex items-center gap-3 px-4 py-3.5 w-full hover:bg-dark-700/30 transition-colors text-left"><div className={danger ? 'text-red-400' : 'text-dark-400'}>{icon}</div><div className="flex-1 min-w-0"><p className={`text-sm font-medium ${danger ? 'text-red-400' : 'text-white'}`}>{label}</p><p className="text-xs text-dark-400">{description}</p></div><ChevronRight size={18} className="text-dark-500" /></button>);
}
function Toggle({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (<button onClick={() => !disabled && onChange(!checked)} disabled={disabled}
    className={cn('relative w-11 h-6 rounded-full transition-colors shrink-0', checked ? 'gradient-brand' : 'bg-dark-700', disabled && 'opacity-50 cursor-not-allowed')}>
    <span className={cn('absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-md transition-transform', checked && 'translate-x-5')} />
  </button>);
}
