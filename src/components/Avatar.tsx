import { cn } from '@/lib/utils';
import { avatarGradient, getInitials } from '@/lib/utils';

interface AvatarProps {
  id: string;
  name: string;
  src?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  showStatus?: boolean;
  online?: boolean;
  className?: string;
}

const sizeClasses = {
  xs: 'w-8 h-8 text-xs', sm: 'w-10 h-10 text-sm', md: 'w-12 h-12 text-base',
  lg: 'w-14 h-14 text-lg', xl: 'w-20 h-20 text-2xl', '2xl': 'w-28 h-28 text-3xl',
};
const dotSizes = {
  xs: 'w-2 h-2', sm: 'w-2.5 h-2.5', md: 'w-3 h-3',
  lg: 'w-3.5 h-3.5', xl: 'w-4 h-4', '2xl': 'w-5 h-5',
};

export default function Avatar({ id, name, src, size = 'md', showStatus = false, online = false, className }: AvatarProps) {
  return (
    <div className={cn('relative shrink-0', className)}>
      <div className={cn('rounded-full overflow-hidden flex items-center justify-center font-semibold text-white', sizeClasses[size], !src && cn('bg-gradient-to-br', avatarGradient(id)))}>
        {src ? <img src={src} alt={name} className="w-full h-full object-cover" /> : getInitials(name)}
      </div>
      {showStatus && (
        <span className={cn('absolute bottom-0 right-0 rounded-full border-2 border-dark-950', dotSizes[size], online ? 'bg-emerald-500' : 'bg-dark-500')} />
      )}
    </div>
  );
}
