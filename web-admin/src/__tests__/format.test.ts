import { describe, it, expect } from 'vitest';
import {
  currentQuarterPeriod,
  formatAccuracyMeters,
  formatDistanceMeters,
  formatEnumLabel,
  formatPeriodLabel,
} from '../utils/format';
import {
  countOnApprovedLeaveToday,
  summariseTodayAttendance,
} from '../utils/dashboardMetrics';

describe('formatEnumLabel (M4)', () => {
  it('humanises raw enums, keeping acronyms', () => {
    expect(formatEnumLabel('HR_ADMIN')).toBe('HR Admin');
    expect(formatEnumLabel('SUPER_ADMIN')).toBe('Super Admin');
    expect(formatEnumLabel('PENDING_HR')).toBe('Pending HR');
    expect(formatEnumLabel('PENDING_MANAGER')).toBe('Pending Manager');
    expect(formatEnumLabel('SELF_REVIEW')).toBe('Self Review');
    expect(formatEnumLabel('NATIONAL_ID_IQAMA')).toBe('National ID / Iqama');
    expect(formatEnumLabel('MEDICAL_INSURANCE')).toBe('Medical Insurance');
    expect(formatEnumLabel('PENDING_VERIFICATION')).toBe(
      'Pending Verification',
    );
    expect(formatEnumLabel('ENTRA_SSO')).toBe('Entra SSO');
    expect(formatEnumLabel('EMPLOYEE_PASSWORD_RESET_EMAIL')).toBe(
      'Employee Password Reset Email',
    );
    expect(formatEnumLabel('EMPLOYEE')).toBe('Employee');
    expect(formatEnumLabel('ACTIVE ANCHOR')).toBe('Active anchor');
  });

  it('passes human values through and dashes empties', () => {
    expect(formatEnumLabel('Annual leave')).toBe('Annual leave');
    expect(formatEnumLabel('')).toBe('—');
    expect(formatEnumLabel(null)).toBe('—');
    expect(formatEnumLabel(undefined)).toBe('—');
  });

  it('localizes core HR enums to Arabic when isArabic is true', () => {
    expect(formatEnumLabel('ANNUAL', true)).toBe('سنوية');
    expect(formatEnumLabel('SICK', true)).toBe('مرضية');
    expect(formatEnumLabel('PREPARED', true)).toBe('مُعد');
    expect(formatEnumLabel('LOCKED', true)).toBe('مُقفل');
    expect(formatEnumLabel('HR_ADMIN', true)).toBe('مدير موارد بشرية');
    expect(formatEnumLabel('OFFICE', true)).toBe('حضوري');
    expect(formatEnumLabel('REMOTE', true)).toBe('عن بُعد');
  });
});

describe('formatPeriodLabel (M4)', () => {
  it('humanises month and quarter periods', () => {
    expect(formatPeriodLabel('2026-12')).toBe('Dec 2026');
    expect(formatPeriodLabel('2027-Q1')).toBe('Q1 2027');
    expect(formatPeriodLabel('custom')).toBe('custom');
  });
});

describe('formatDistanceMeters / formatAccuracyMeters (M2)', () => {
  it('humanises metres to km with separators', () => {
    expect(formatDistanceMeters(150)).toBe('150 m');
    expect(formatDistanceMeters(2840)).toBe('2.8 km');
    expect(formatDistanceMeters(13006594)).toBe('13,007 km');
    expect(formatDistanceMeters(1000)).toBe('1 km');
    expect(formatDistanceMeters(null)).toBe('—');
  });

  it('formats GPS accuracy with one decimal and no stray space', () => {
    expect(formatAccuracyMeters(5)).toBe('±5.0 m');
    expect(formatAccuracyMeters(14.04)).toBe('±14.0 m');
  });
});

describe('currentQuarterPeriod (M3)', () => {
  it('returns the calendar quarter', () => {
    expect(currentQuarterPeriod(new Date(2027, 0, 1))).toBe('2027-Q1');
    expect(currentQuarterPeriod(new Date(2026, 11, 31))).toBe('2026-Q4');
  });
});

describe('dashboard metrics (M1)', () => {
  const punches = [
    { employeeId: 'E1', type: 'CHECK_IN', status: 'VERIFIED', dateIso: '2026-12-30' },
    { employeeId: 'E2', type: 'CHECK_IN', status: 'VERIFIED', dateIso: '2026-12-30' },
    { employeeId: 'E1', type: 'CHECK_IN', status: 'FLAGGED', dateIso: '2027-01-01' },
    { employeeId: 'E1', type: 'CHECK_OUT', status: 'VERIFIED', dateIso: '2027-01-01' },
  ];

  it('scopes attendance figures to today only', () => {
    expect(summariseTodayAttendance(punches, '2027-01-01')).toEqual({
      checkedIn: 1,
      verifiedPunchesCount: 1,
      flaggedPunchesCount: 1,
    });
    expect(summariseTodayAttendance(punches, '2027-01-02')).toEqual({
      checkedIn: 0,
      verifiedPunchesCount: 0,
      flaggedPunchesCount: 0,
    });
  });

  it('counts only approved leave covering today, once per employee', () => {
    const leaves = [
      { employeeId: 'E1', status: 'APPROVED', startDate: '2026-12-01', endDate: '2026-12-05' },
      { employeeId: 'E2', status: 'APPROVED', startDate: '2026-12-31', endDate: '2027-01-02' },
      { employeeId: 'E2', status: 'APPROVED', startDate: '2027-01-01', endDate: '2027-01-01' },
      { employeeId: 'E3', status: 'PENDING_HR', startDate: '2027-01-01', endDate: '2027-01-03' },
      { employeeId: 'E9', status: 'APPROVED', startDate: '2027-01-01', endDate: '2027-01-03' },
    ];
    expect(countOnApprovedLeaveToday(leaves, '2027-01-01')).toBe(2);
    expect(
      countOnApprovedLeaveToday(leaves, '2027-01-01', new Set(['E1', 'E2', 'E3'])),
    ).toBe(1);
  });
});
