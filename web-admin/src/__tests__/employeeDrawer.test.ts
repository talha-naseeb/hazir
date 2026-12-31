import { describe, it, expect } from 'vitest';
import {
  checklistProgress,
  documentStatusPillClass,
  formatSar,
  grossSalarySar,
  salarySegments,
} from '../utils/employeeDrawer';

const salary = {
  basicSalarySar: 26000,
  housingAllowanceSar: 6500,
  transportAllowanceSar: 1400,
};

describe('employee drawer A helpers', () => {
  it('salary segments share gross pay and sum to 100%', () => {
    const segments = salarySegments(salary);
    expect(segments.map((segment) => segment.key)).toEqual([
      'basic',
      'housing',
      'transport',
    ]);
    const total = segments.reduce((sum, segment) => sum + segment.percent, 0);
    expect(total).toBeCloseTo(100, 6);
    expect(segments[0].percent).toBeGreaterThan(segments[1].percent);
    expect(grossSalarySar(salary)).toBe(33900);
  });

  it('zero salary yields zero-width segments, never NaN', () => {
    const segments = salarySegments({
      basicSalarySar: 0,
      housingAllowanceSar: 0,
      transportAllowanceSar: 0,
    });
    expect(segments.every((segment) => segment.percent === 0)).toBe(true);
  });

  it('checklist progress is real counts, null when no tasks', () => {
    expect(checklistProgress([])).toBeNull();
    expect(
      checklistProgress([
        { status: 'DONE' },
        { status: 'DONE' },
        { status: 'PENDING' },
        { status: 'PENDING' },
      ]),
    ).toEqual({ done: 2, total: 4, percent: 50 });
  });

  it('document statuses get distinct pill colours', () => {
    const classes = (
      ['VERIFIED', 'PENDING_VERIFICATION', 'REJECTED', 'EXPIRED'] as const
    ).map(documentStatusPillClass);
    expect(new Set(classes).size).toBe(4);
  });

  it('formats SAR amounts with grouping and decimals only when needed', () => {
    expect(formatSar(26000, false)).toBe('26,000');
    expect(formatSar(30731.25, false)).toBe('30,731.25');
  });
});
