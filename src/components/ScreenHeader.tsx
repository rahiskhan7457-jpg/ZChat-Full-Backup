import { ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import { cn } from '@/lib/utils';

interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  right?: ReactNode;
  className?: string;
}

export default function ScreenHeader({ title, subtitle, onBack, right, className }: ScreenHeaderProps) {
  return (
    <header className={cn('glass-strong sticky top-0 z-20 border-b border-dark-700/50 safe-top', className)}>
      <div className="flex items-center gap-3 px-4 py-3">
        {onBack && (
          <button onClick={onBack} className="flex items-center justify-center w-9 h-9 -ml-1 rounded-full hover:bg-dark-800 active:scale-90 transition-all text-dark-200">
            <ChevronLeft size={22} />
          </button>
        )}
        <div className="flex-1 min-w-0">
          <h1 className="text-lg font-bold text-white truncate">{title}</h1>
          {subtitle && <p className="text-xs text-dark-400 truncate">{subtitle}</p>}
        </div>
        {right && <div className="flex items-center gap-2">{right}</div>}
      </div>
    </header>
  );
}
