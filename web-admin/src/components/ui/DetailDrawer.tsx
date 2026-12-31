import React from 'react';
import { DrawerShell } from './DrawerShell';
import { cn } from './cn';

/**
 * DetailDrawer — reusable off-canvas detail panel (Design C).
 *
 * Row click in a compact table opens this drawer; full details and the
 * action buttons live here instead of inside table rows. Slides in from
 * the inline-end side (right in LTR, left in RTL), full-width on small
 * screens, Esc / overlay click close, focus moves in on open and returns
 * to the row on close (handled by DrawerShell).
 */
export interface DetailDrawerProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Action bar pinned to the drawer bottom (Design B soft-tinted buttons). */
  footer?: React.ReactNode;
  closeLabel?: string;
  /** Suspend Esc/focus-trap while a modal (e.g. rejection reason) is on top. */
  interactionSuspended?: boolean;
  children: React.ReactNode;
}

export const DetailDrawer: React.FC<DetailDrawerProps> = ({
  open,
  onClose,
  title,
  subtitle,
  footer,
  closeLabel,
  interactionSuspended = false,
  children,
}) => (
  <DrawerShell
    open={open}
    onClose={onClose}
    title={title}
    subtitle={subtitle}
    footer={footer}
    closeLabel={closeLabel}
    widthClass="max-w-md"
    interactionSuspended={interactionSuspended}
  >
    {children}
  </DrawerShell>
);

/** Label/value block used inside DetailDrawer bodies. */
export const DetailField: React.FC<{
  label: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}> = ({ label, children, className }) => (
  <div className={className}>
    <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
      {label}
    </p>
    <div className="mt-1 text-sm text-ink-primary">{children}</div>
  </div>
);

/** Two-column grid of DetailFields that collapses on narrow drawers. */
export const DetailFieldGrid: React.FC<{
  className?: string;
  children: React.ReactNode;
}> = ({ className, children }) => (
  <div className={cn('grid grid-cols-1 gap-4 min-[420px]:grid-cols-2', className)}>
    {children}
  </div>
);
