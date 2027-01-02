import React from 'react';
import { cn } from './cn';
import { formatEnumLabel } from '../../utils/format';

/**
 * LeaveTypePill — one distinct soft colour per leave type, shared by the
 * approvals table, mobile rows and the detail drawer so a type always
 * looks the same everywhere.
 *
 * Covers every backend LeaveType enum value plus the short display forms
 * the API returns (ANNUAL, SICK, …). Unknown types fall back to neutral.
 * Soft tints with dark text in light mode, translucent tint + light text
 * in dark mode, matching the Badge tone system.
 */
const TYPE_CLASSES: Record<string, string> = {
  // Annual vacation — sky blue
  ANNUAL: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  ANNUAL_VACATION: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  VACATION: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  // Sick leave — amber
  SICK: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  SICK_LEAVE: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  // Sick on file — orange
  SICK_ON_FILE: 'bg-orange-500/15 text-orange-800 dark:text-orange-300',
  // Hajj — teal
  HAJJ: 'bg-teal-500/15 text-teal-800 dark:text-teal-300',
  HAJJ_LEAVE: 'bg-teal-500/15 text-teal-800 dark:text-teal-300',
  // Paternity — indigo
  PATERNITY: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300',
  PATERNITY_LEAVE: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300',
  // Maternity — pink
  MATERNITY: 'bg-pink-500/15 text-pink-700 dark:text-pink-300',
  MATERNITY_LEAVE: 'bg-pink-500/15 text-pink-700 dark:text-pink-300',
  // Marriage — fuchsia
  MARRIAGE: 'bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300',
  MARRIAGE_LEAVE: 'bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300',
  // Bereavement — slate
  BEREAVEMENT: 'bg-slate-500/15 text-slate-700 dark:text-slate-300',
  BEREAVEMENT_LEAVE: 'bg-slate-500/15 text-slate-700 dark:text-slate-300',
  // Remote work — cyan
  REMOTE: 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-300',
  REMOTE_WORK: 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-300',
  // Casual — emerald
  CASUAL: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300',
  CASUAL_LEAVE: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300',
  // Unpaid — stone
  UNPAID: 'bg-stone-500/15 text-stone-700 dark:text-stone-300',
  UNPAID_LEAVE: 'bg-stone-500/15 text-stone-700 dark:text-stone-300',
  // Emergency — red
  EMERGENCY: 'bg-red-500/15 text-red-700 dark:text-red-300',
  EMERGENCY_LEAVE: 'bg-red-500/15 text-red-700 dark:text-red-300',
};

const NEUTRAL_CLASSES = 'bg-surface-subtle text-ink-secondary';

export function leaveTypePillClassName(type: string): string {
  const key = type.trim().toUpperCase().replace(/[\s-]+/g, '_');
  return TYPE_CLASSES[key] ?? NEUTRAL_CLASSES;
}

export const LeaveTypePill: React.FC<{
  type: string;
  isArabic?: boolean;
  className?: string;
}> = ({ type, isArabic = false, className }) => (
  <span
    className={cn(
      'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold',
      leaveTypePillClassName(type),
      className,
    )}
  >
    {formatEnumLabel(type, isArabic)}
  </span>
);
