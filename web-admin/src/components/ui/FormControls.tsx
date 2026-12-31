import React from 'react';
import { cn } from './cn';
export { Select, type SelectProps } from './Select';

// Shared form tokens: every inline control (input, select trigger,
// Button size="md") is exactly 38px tall so label+input+button rows
// share one baseline. Keep input/select/button heights in sync here.
export const labelClassName =
  'block text-xs font-medium leading-4 text-ink-secondary mb-1.5';

export const inputClassName =
  'w-full h-[38px] rounded-lg border border-line bg-surface-card px-3 py-0 text-xs sm:text-[13px] text-ink-primary placeholder:text-ink-muted transition-colors focus-visible:outline-none focus-visible:border-brand-600 focus-visible:ring-2 focus-visible:ring-brand-600/20 dark:focus-visible:border-brand-400 dark:focus-visible:ring-brand-400/25 disabled:opacity-60 disabled:cursor-not-allowed';

export const selectClassName =
  'h-[38px] appearance-none rounded-xl border border-line bg-surface-card ps-3 pe-9 py-0 text-xs sm:text-[13px] font-medium text-ink-primary shadow-card transition-colors hover:border-brand-500/50 dark:hover:border-brand-400/50 focus-visible:outline-none focus-visible:border-brand-600 focus-visible:ring-2 focus-visible:ring-brand-600/20 dark:focus-visible:border-brand-400 dark:focus-visible:ring-brand-400/25 disabled:opacity-60 disabled:cursor-not-allowed';

export const textareaClassName =
  'w-full rounded-lg border border-line bg-surface-card px-3 py-2 text-xs sm:text-[13px] text-ink-primary placeholder:text-ink-muted transition-colors focus-visible:outline-none focus-visible:border-brand-600 focus-visible:ring-2 focus-visible:ring-brand-600/20 dark:focus-visible:border-brand-400 dark:focus-visible:ring-brand-400/25 disabled:opacity-60 disabled:cursor-not-allowed';

export interface FormFieldProps {
  label: string;
  htmlFor?: string;
  error?: string | null;
  hint?: string;
  required?: boolean;
  className?: string;
  children: React.ReactNode;
}

export const FormField: React.FC<FormFieldProps> = ({
  label,
  htmlFor,
  error,
  hint,
  required,
  className,
  children,
}) => {
  return (
    <div className={cn('block', className)}>
      <label htmlFor={htmlFor} className={labelClassName}>
        {label}
        {required && (
          <span className="text-rose-600 dark:text-rose-400 ms-0.5" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {children}
      {hint && !error && (
        <p className="mt-1 text-[11px] text-ink-muted">{hint}</p>
      )}
      {error && (
        <p role="alert" className="mt-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
          {error}
        </p>
      )}
    </div>
  );
};
