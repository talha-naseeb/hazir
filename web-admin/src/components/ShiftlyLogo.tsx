import React from 'react';
import { cn } from './ui/cn';

export interface ShiftlyLogoProps {
  size?: 'sm' | 'md' | 'lg';
  surface?: 'auto' | 'dark' | 'light';
  isDark?: boolean;
  showWordmark?: boolean;
  badge?: string;
  subtitle?: string;
  className?: string;
}

export const ShiftlyLogo: React.FC<ShiftlyLogoProps> = ({
  size = 'md',
  surface,
  isDark,
  showWordmark = true,
  badge,
  subtitle,
  className,
}) => {
  const mode = surface ?? (isDark === undefined ? 'auto' : isDark ? 'dark' : 'light');

  const badgeSize =
    size === 'sm' ? 'w-7 h-7 rounded-lg' : size === 'lg' ? 'w-10 h-10 rounded-xl' : 'w-8 h-8 rounded-lg';
  const iconSize = size === 'sm' ? 18 : size === 'lg' ? 26 : 20;

  const wordmarkClass =
    mode === 'dark'
      ? 'text-white'
      : mode === 'light'
        ? 'text-slate-900'
        : 'text-ink-primary';

  const subtitleClass =
    mode === 'dark' ? 'text-slate-400' : 'text-ink-muted';

  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      {/* Hazir ribbon mark (Concept 2) */}
      <div
        className={cn(
          badgeSize,
          'flex items-center justify-center flex-shrink-0 ring-1 ring-inset ring-sky-300/20',
        )}
        style={{
          background:
            'radial-gradient(circle at 28% 22%, rgba(56, 189, 248, 0.22), transparent 56%), linear-gradient(145deg, #0E2B4E 0%, #07162B 65%, #040C18 100%)',
        }}
      >
        <img src="/hazir-mark.png" alt="" width={iconSize} height={iconSize} aria-hidden="true" />
      </div>

      {showWordmark && (
        <div className="flex flex-col min-w-0">
          <span
            className={cn(
              'font-bold text-[15px] tracking-tight flex items-center gap-1.5 leading-none',
              wordmarkClass,
            )}
          >
            <span>Hazir</span>
            {badge && (
              <span className="text-[11px] font-medium text-ink-muted">
                {badge}
              </span>
            )}
          </span>
          {subtitle && (
            <span className={cn('text-[11px] font-medium truncate mt-0.5', subtitleClass)}>
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
