/**
 * Compensation sanity bounds (QA H5/H7, 2027-01-01).
 *
 * These are typo/absurdity guards, not pay policy: the caps sit far above
 * any plausible Saudi monthly package (demo/seed maximum basic is
 * 40,000 SAR/month) while rejecting the negative, zero and
 * 999,999,999,999-style values the QA hunt got accepted with 201s.
 */
export const MAX_BASIC_SALARY_SAR = 1_000_000;
export const MAX_ALLOWANCE_SAR = 500_000;

/** Hard ceiling for a single payroll adjustment, whatever the salary. */
export const MAX_PAYROLL_ADJUSTMENT_SAR = 1_000_000;
/**
 * A single adjustment may not exceed three months of the employee's gross
 * pay (a generous bonus/deduction envelope), with a 50,000 SAR floor so
 * low-paid staff can still receive a meaningful one-off adjustment.
 */
export const MIN_PAYROLL_ADJUSTMENT_CAP_SAR = 50_000;
export const PAYROLL_ADJUSTMENT_GROSS_MULTIPLE = 3;

export function payrollAdjustmentCapSar(monthlyGrossSar: number): number {
  const relative =
    Math.max(0, monthlyGrossSar) * PAYROLL_ADJUSTMENT_GROSS_MULTIPLE;
  return Math.min(
    MAX_PAYROLL_ADJUSTMENT_SAR,
    Math.max(MIN_PAYROLL_ADJUSTMENT_CAP_SAR, relative),
  );
}
