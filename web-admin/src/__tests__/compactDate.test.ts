import { describe, it, expect } from 'vitest';
import {
  formatCompactDate,
  formatCompactDateRange,
} from '../utils/compactDate';
import { initialsForName } from '../components/ui/Avatar';

describe('compact date range (Design A table)', () => {
  it('formats a same-month range with day count', () => {
    expect(
      formatCompactDateRange('2027-01-03', '2027-01-04', { daysCount: 2 }),
    ).toBe('3–4 Jan 2027 · 2d');
  });

  it('formats a cross-month range', () => {
    expect(formatCompactDateRange('2027-01-30', '2027-02-02')).toBe(
      '30 Jan – 2 Feb 2027',
    );
  });

  it('formats a cross-year range', () => {
    expect(
      formatCompactDateRange('2026-12-30', '2027-01-02', { daysCount: 4 }),
    ).toBe('30 Dec 2026 – 2 Jan 2027 · 4d');
  });

  it('formats a single day', () => {
    expect(
      formatCompactDateRange('2027-01-03', '2027-01-03', { daysCount: 1 }),
    ).toBe('3 Jan 2027 · 1d');
  });

  it('ignores time components without timezone day shift', () => {
    expect(
      formatCompactDateRange('2027-01-03T00:00:00.000Z', '2027-01-04T23:59:59.000Z'),
    ).toBe('3–4 Jan 2027');
  });

  it('falls back to raw values for unparseable input', () => {
    expect(formatCompactDateRange('n/a', 'n/a')).toBe('n/a');
    expect(formatCompactDate('not-a-date')).toBe('not-a-date');
  });

  it('formats Arabic month names', () => {
    expect(
      formatCompactDateRange('2027-01-03', '2027-01-04', {
        daysCount: 2,
        isArabic: true,
      }),
    ).toBe('3–4 يناير 2027 · 2 يوم');
  });
});

describe('avatar initials', () => {
  it('uses first + last initials', () => {
    expect(initialsForName('Hassan Alibrahim')).toBe('HA');
    expect(initialsForName('Fatima Zahra Alnuaimi')).toBe('FA');
  });

  it('handles single names and blanks', () => {
    expect(initialsForName('Hassan')).toBe('HA');
    expect(initialsForName('   ')).toBe('?');
  });
});

import { leaveTypePillClassName } from '../components/ui/LeaveTypePill';

describe('leave type pill colours', () => {
  it('gives every backend leave type a distinct colour', () => {
    const types = [
      'ANNUAL_VACATION', 'SICK_LEAVE', 'SICK_ON_FILE', 'HAJJ_LEAVE',
      'PATERNITY_LEAVE', 'MATERNITY_LEAVE', 'MARRIAGE_LEAVE',
      'BEREAVEMENT_LEAVE', 'REMOTE_WORK', 'CASUAL_LEAVE',
      'UNPAID_LEAVE', 'EMERGENCY_LEAVE',
    ];
    const classes = types.map(leaveTypePillClassName);
    expect(new Set(classes).size).toBe(types.length);
  });

  it('matches short display forms to their enum colour', () => {
    expect(leaveTypePillClassName('ANNUAL')).toBe(
      leaveTypePillClassName('ANNUAL_VACATION'),
    );
    expect(leaveTypePillClassName('sick')).toBe(
      leaveTypePillClassName('SICK_LEAVE'),
    );
    expect(leaveTypePillClassName('ANNUAL')).not.toBe(
      leaveTypePillClassName('SICK'),
    );
  });

  it('falls back to neutral for unknown types', () => {
    expect(leaveTypePillClassName('SABBATICAL')).toContain('bg-surface-subtle');
  });
});
