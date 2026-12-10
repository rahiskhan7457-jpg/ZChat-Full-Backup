import { MessageCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

interface LogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showText?: boolean;
  className?: string;
}

const iconSizes = { sm: 'w-8 h-8', md: 'w-10 h-10', lg: 'w-12 h-12', xl: 'w-16 h-16' };
const textSizes = { sm: 'text-lg', md: 'text-xl', lg: 'text-3xl', xl: 'text-5xl' };
const iconInner = { sm: 18, md: 22, lg: 28, xl: 36 };

export default function Logo({ size = 'md', showText = true, className }: LogoProps) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <div className={cn('rounded-2xl gradient-brand flex items-center justify-center shadow-lg shadow-brand-600/20', iconSizes[size])}>
        <MessageCircle size={iconInner[size]} className="text-white" />
      </div>
      {showText && (
        <span className={cn('font-extrabold tracking-tight', textSizes[size])}>
          <span className="gradient-brand-text">Z</span><span className="text-white">Chat</span>
        </span>
      )}
    </div>
  );
}
