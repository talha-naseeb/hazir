import type { AdminEmployee } from '../data/mockAdminData';

/**
 * Pure helpers for the Employee Drawer A (premium header + tabs) redesign.
 * Kept separate from the component so salary maths and progress figures
 * are unit-tested and never fabricated in the UI.
 */

export interface SalarySegment {
  key: 'basic' | 'housing' | 'transport';
  amount: number;
  /** Share of gross pay, 0–100. Segments always sum to 100 when gross > 0. */
  percent: number;
}

export function salarySegments(
  employee: Pick<
    AdminEmployee,
    'basicSalarySar' | 'housingAllowanceSar' | 'transportAllowanceSar'
  >,
): SalarySegment[] {
  const parts: { key: SalarySegment['key']; amount: number }[] = [
    { key: 'basic', amount: Math.max(0, employee.basicSalarySar || 0) },
    { key: 'housing', amount: Math.max(0, employee.housingAllowanceSar || 0) },
    { key: 'transport', amount: Math.max(0, employee.transportAllowanceSar || 0) },
  ];
  const gross = parts.reduce((sum, part) => sum + part.amount, 0);
  if (gross <= 0) {
    return parts.map((part) => ({ ...part, percent: 0 }));
  }
  return parts.map((part) => ({
    ...part,
    percent: (part.amount / gross) * 100,
  }));
}

export function grossSalarySar(
  employee: Pick<
    AdminEmployee,
    'basicSalarySar' | 'housingAllowanceSar' | 'transportAllowanceSar'
  >,
): number {
  return (
    (employee.basicSalarySar || 0) +
    (employee.housingAllowanceSar || 0) +
    (employee.transportAllowanceSar || 0)
  );
}

/** Real checklist progress — null when there are no tasks (no fake %). */
export function checklistProgress(
  tasks: { status: string }[],
): { done: number; total: number; percent: number } | null {
  if (tasks.length === 0) return null;
  const done = tasks.filter((task) => task.status === 'DONE').length;
  return {
    done,
    total: tasks.length,
    percent: Math.round((done / tasks.length) * 100),
  };
}

export type DocumentStatus =
  | 'PENDING_VERIFICATION'
  | 'VERIFIED'
  | 'REJECTED'
  | 'EXPIRED';

/** Distinct soft colour per document status (light + dark). */
export function documentStatusPillClass(status: DocumentStatus): string {
  switch (status) {
    case 'VERIFIED':
      return 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300';
    case 'PENDING_VERIFICATION':
      return 'bg-amber-500/15 text-amber-800 dark:text-amber-300';
    case 'REJECTED':
      return 'bg-rose-500/15 text-rose-700 dark:text-rose-300';
    case 'EXPIRED':
      return 'bg-orange-500/15 text-orange-800 dark:text-orange-300';
    default:
      return 'bg-slate-500/15 text-slate-700 dark:text-slate-300';
  }
}

export function formatSar(amount: number, isArabic: boolean): string {
  return amount.toLocaleString(isArabic ? 'ar-SA' : 'en-US', {
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  });
}
