import React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from './cn';

export type ButtonVariant = 'primary' | 'navy' | 'secondary' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-gradient-to-br from-[#144272] to-[#0B2545] text-white hover:from-[#0F3460] hover:to-[#071A33] active:from-[#092242] active:to-[#041122] dark:from-sky-400 dark:to-sky-500 dark:hover:from-sky-300 dark:hover:to-sky-400 dark:text-[#041122]',
  navy:
    'bg-brand-navy text-white hover:bg-brand-navyDark dark:bg-white/10 dark:hover:bg-white/15',
  secondary:
    'bg-surface-subtle text-ink-primary hover:bg-line/70',
  outline:
    'border border-line bg-surface-card text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary',
  ghost:
    'text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary',
  danger:
    'bg-rose-600 text-white hover:bg-rose-700 focus-visible:ring-rose-600',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-xs leading-none',
  md: 'h-[38px] px-3.5 text-xs leading-none sm:text-[13px]',
  lg: 'h-[42px] px-4 text-sm leading-none',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  type = 'button',
  className,
  children,
  ...rest
}) => {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2 focus-visible:ring-offset-surface-card dark:focus-visible:ring-brand-400',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className,
      )}
      {...rest}
    >
      {loading && (
        <Loader2
          size={14}
          className="motion-safe:animate-spin flex-shrink-0"
          aria-hidden="true"
        />
      )}
      {children}
    </button>
  );
};
