import { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

export default function EmptyState({ icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center justify-center text-center px-6 py-16 animate-fade-in', className)}>
      <div className="w-20 h-20 rounded-3xl bg-dark-800 flex items-center justify-center mb-5 text-dark-400">{icon}</div>
      <h3 className="text-lg font-semibold text-dark-100 mb-1.5">{title}</h3>
      {description && <p className="text-sm text-dark-400 max-w-xs leading-relaxed mb-6">{description}</p>}
      {action}
    </div>
  );
}
