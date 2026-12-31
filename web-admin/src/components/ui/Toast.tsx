import React, { useEffect, useRef } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X, type LucideIcon } from 'lucide-react';
import type { NoticeTone } from './StateNotice';
import { cn } from './cn';

export interface ToastProps {
  message: string;
  tone?: NoticeTone;
  durationMs?: number;
  onClose: () => void;
}

const TONE_ICON: Record<NoticeTone, { icon: LucideIcon; color: string; border: string }> = {
  success: {
    icon: CheckCircle2,
    color: 'text-emerald-600 dark:text-emerald-400',
    border: 'border-emerald-500/25',
  },
  error: {
    icon: AlertCircle,
    color: 'text-rose-600 dark:text-rose-400',
    border: 'border-rose-500/25',
  },
  warning: {
    icon: AlertTriangle,
    color: 'text-amber-600 dark:text-amber-400',
    border: 'border-amber-500/25',
  },
  info: {
    icon: Info,
    color: 'text-sky-600 dark:text-sky-400',
    border: 'border-sky-500/25',
  },
};

// Compact floating toast: single-line, content-sized notification that
// auto-dismisses. Prefer `useToast()` from ToastProvider so toasts stack cleanly.
export const ToastCard: React.FC<ToastProps> = ({
  message,
  tone = 'error',
  durationMs = 4000,
  onClose,
}) => {
  // onClose is normally an inline arrow, so its identity changes every render;
  // depending on it would restart the timer on each keystroke and the toast
  // would never auto-dismiss.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (durationMs <= 0) return;
    const timer = setTimeout(() => closeRef.current(), durationMs);
    return () => clearTimeout(timer);
  }, [durationMs]);

  const { icon: Icon, color, border } = TONE_ICON[tone];

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'inline-flex items-center gap-2.5 rounded-full border bg-surface-card/95 backdrop-blur-md px-4 py-2.5 shadow-lg',
        border,
      )}
    >
      <Icon size={16} className={cn('shrink-0', color)} aria-hidden="true" />
      <span className="text-[13px] font-medium text-ink-primary leading-snug max-w-[320px] truncate">
        {message}
      </span>
      <button
        type="button"
        onClick={onClose}
        aria-label="Dismiss"
        className="ms-1 inline-flex items-center justify-center rounded-full p-0.5 text-ink-muted hover:text-ink-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400 cursor-pointer"
      >
        <X size={13} aria-hidden="true" />
      </button>
    </div>
  );
};

export const Toast: React.FC<ToastProps> = (props) => (
  <div className="pointer-events-none fixed inset-x-0 top-4 z-[70] flex justify-center px-4">
    <div className="pointer-events-auto">
      <ToastCard {...props} />
    </div>
  </div>
);
