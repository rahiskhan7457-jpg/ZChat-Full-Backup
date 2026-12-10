import { cn } from '@/lib/utils';
import { Loader2 } from 'lucide-react';
import { ButtonHTMLAttributes } from 'react';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  fullWidth?: boolean;
}

export default function Button({ variant = 'primary', size = 'md', loading = false, fullWidth = false, className, children, disabled, ...props }: ButtonProps) {
  const base = 'relative inline-flex items-center justify-center font-semibold rounded-xl transition-all duration-200 active:scale-[0.97] disabled:opacity-50 disabled:cursor-not-allowed';
  const variants = {
    primary: 'gradient-brand text-white shadow-lg shadow-brand-600/20 hover:brightness-110',
    secondary: 'bg-dark-800 text-dark-100 hover:bg-dark-700 border border-dark-700',
    ghost: 'text-dark-200 hover:bg-dark-800',
    danger: 'bg-red-500/10 text-red-400 hover:bg-red-500/20 border border-red-500/20',
  };
  const sizes = { sm: 'text-sm px-3 py-2 gap-1.5', md: 'text-sm px-4 py-2.5 gap-2', lg: 'text-base px-5 py-3.5 gap-2' };

  return (
    <button className={cn(base, variants[variant], sizes[size], fullWidth && 'w-full', className)} disabled={disabled || loading} {...props}>
      {loading && <Loader2 size={18} className="animate-spin" />}
      {children}
    </button>
  );
}
