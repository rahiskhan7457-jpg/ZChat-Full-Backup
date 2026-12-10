import { MessageCircle, Users, Search, User } from 'lucide-react';
import { cn } from '@/lib/utils';

export type Tab = 'home' | 'friends' | 'search' | 'profile';

interface BottomNavProps {
  active: Tab;
  onChange: (tab: Tab) => void;
  unreadCount?: number;
  pendingRequests?: number;
}

const tabs: { key: Tab; label: string; icon: typeof MessageCircle }[] = [
  { key: 'home', label: 'Chats', icon: MessageCircle },
  { key: 'friends', label: 'Friends', icon: Users },
  { key: 'search', label: 'Search', icon: Search },
  { key: 'profile', label: 'Profile', icon: User },
];

export default function BottomNav({ active, onChange, unreadCount = 0, pendingRequests = 0 }: BottomNavProps) {
  return (
    <nav className="glass-strong border-t border-dark-700/50 safe-bottom shrink-0">
      <div className="flex items-center justify-around px-2 py-2">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = active === tab.key;
          const badge = tab.key === 'home' ? unreadCount : tab.key === 'friends' ? pendingRequests : 0;
          return (
            <button key={tab.key} onClick={() => onChange(tab.key)}
              className={cn('relative flex flex-col items-center justify-center gap-1 px-4 py-1.5 rounded-xl transition-all duration-200',
                isActive ? 'text-brand-400' : 'text-dark-400 hover:text-dark-200')}>
              <div className="relative">
                <Icon size={24} strokeWidth={isActive ? 2.4 : 2} className={cn('transition-transform duration-200', isActive && 'scale-110')} />
                {badge > 0 && (
                  <span className="absolute -top-1.5 -right-2 min-w-[18px] h-[18px] px-1 rounded-full gradient-brand text-white text-[10px] font-bold flex items-center justify-center">
                    {badge > 99 ? '99+' : badge}
                  </span>
                )}
              </div>
              <span className={cn('text-[11px] font-medium', isActive && 'font-semibold')}>{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
