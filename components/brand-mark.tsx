import { Camera } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface BrandMarkProps {
  badge?: string;
  size?: 'sm' | 'md';
  className?: string;
}

export function BrandMark({ badge, size = 'md', className }: BrandMarkProps) {
  const iconBoxSize = size === 'sm' ? 'h-7 w-7 rounded-md' : 'h-8 w-8 rounded-lg';
  const iconSize = size === 'sm' ? 'h-4 w-4' : 'h-5 w-5';
  const textSize = size === 'sm' ? 'text-lg' : 'text-xl';

  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <span
        className={cn(
          'flex shrink-0 items-center justify-center bg-primary text-primary-foreground shadow-xs',
          iconBoxSize
        )}
      >
        <Camera className={iconSize} aria-hidden="true" />
      </span>
      <span
        className={cn(
          'font-display font-bold tracking-tight text-foreground',
          textSize
        )}
      >
        Capme.ai
      </span>
      {badge && (
        <span className="rounded-md border border-border bg-muted px-1.5 py-0.5 text-[11px] font-medium leading-none text-muted-foreground">
          {badge}
        </span>
      )}
    </span>
  );
}
