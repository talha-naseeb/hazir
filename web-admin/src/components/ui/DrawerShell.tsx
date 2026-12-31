import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { cn } from './cn';

export interface DrawerShellProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /**
   * Custom header block (e.g. Employee Drawer A cover + tabs) replacing
   * the default title row. `title` still names the dialog for AT.
   */
  header?: React.ReactNode;
  widthClass?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
  closeLabel?: string;
  zIndexClass?: string;
  /**
   * While a modal sits on top of the drawer (e.g. a rejection-reason
   * dialog), suspend Esc-to-close and the focus trap so the modal owns
   * keyboard interaction.
   */
  interactionSuspended?: boolean;
}

export const DrawerShell: React.FC<DrawerShellProps> = ({
  open,
  onClose,
  title,
  subtitle,
  header,
  widthClass = 'max-w-xl',
  footer,
  children,
  closeLabel = 'Close',
  zIndexClass = 'z-50',
  interactionSuspended = false,
}) => {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);
  const suspendedRef = useRef(interactionSuspended);
  suspendedRef.current = interactionSuspended;

  // Focus the drawer on open, return focus to the opener (e.g. the table
  // row) on close, and lock body scroll while open.
  useEffect(() => {
    if (!open) return;
    previouslyFocusedRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    panelRef.current?.focus({ preventScroll: true });
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
      previouslyFocusedRef.current?.focus({ preventScroll: true });
      previouslyFocusedRef.current = null;
    };
  }, [open ]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (suspendedRef.current) return;
      if (event.key === 'Escape') {
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) return;
      // Lightweight focus trap: keep Tab cycling inside the drawer.
      const focusables = panelRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (focusables.length === 0) {
        event.preventDefault();
        panelRef.current.focus({ preventScroll: true });
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === panelRef.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  // Layer scale: sticky header z-30 / sticky pill tabs z-20 < drawer
  // z-50 < modal z-[60] < toast z-[70] < select dropdown z-[80] <
  // date-picker z-[90]. Ancestors must not trap the drawer in a
  // stacking context (see PillTabPanel's no-fill fade).
  return (
    <div
      className={cn(
        'fixed inset-0 flex justify-end bg-slate-950/60 backdrop-blur-sm motion-safe:animate-fadeIn',
        zIndexClass,
      )}
      onClick={onClose}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        className={cn(
          'drawer-slide-in relative w-full h-full flex flex-col bg-surface-card border-s border-line shadow-2xl outline-none',
          widthClass,
        )}
      >
        {header ? (
          <>
            <h3 id={titleId} className="sr-only">
              {title}
            </h3>
            {header}
          </>
        ) : (
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-line">
          <div className="min-w-0">
            <h3
              id={titleId}
              className="text-base font-bold text-ink-primary"
            >
              {title}
            </h3>
            {subtitle && (
              <p className="mt-0.5 text-xs text-ink-muted">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl text-ink-muted hover:text-ink-primary hover:bg-surface-subtle transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        )}

        <div className="flex-1 overflow-y-auto px-5 py-5">{children}</div>

        {footer && (
          <div className="px-5 py-4 border-t border-line bg-surface-subtle/70">
            {footer}
          </div>
        )}
      </div>
    </div>
  );

};

