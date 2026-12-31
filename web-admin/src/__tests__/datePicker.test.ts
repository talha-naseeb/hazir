import { describe, it, expect } from 'vitest';
import {
  addDaysISO,
  addMonthsISO,
  formatDisplayDate,
  formatMonthDisplay,
  hijriLabel,
  isDateDisabled,
  isValidISODate,
  joinDateTime,
  monthGrid,
  normalizeTime,
  parseISODate,
  parseMonthValue,
  rangeDayCount,
  rangePreset,
  shiftTime,
  splitDateTime,
  toISODate,
  toMonthValue,
} from '../utils/datePicker';

describe('date picker logic (Designs A/B/C)', () => {
  it('emits the exact ISO string native date inputs emitted', () => {
    expect(toISODate(2027, 0, 5)).toBe('2027-01-05');
    expect(parseISODate('2027-01-05')).toEqual({ year: 2027, month: 0, day: 5 });
    expect(isValidISODate('2027-02-29')).toBe(false); // 2027 not a leap year
    expect(isValidISODate('2028-02-29')).toBe(true);
    expect(isValidISODate('')).toBe(false);
    expect(isValidISODate('05/01/2027')).toBe(false);
  });

  it('builds a Monday-first 6x7 month grid with spill-over days', () => {
    const cells = monthGrid(2027, 0); // January 2027, 1st is a Friday
    expect(cells).toHaveLength(42);
    expect(cells[0].iso).toBe('2026-12-28'); // Monday
    expect(cells[0].inMonth).toBe(false);
    expect(cells[4].iso).toBe('2027-01-01');
    expect(cells[4].inMonth).toBe(true);
    expect(cells[41].iso).toBe('2027-02-07');
  });

  it('marks Friday and Saturday as the muted weekend', () => {
    const cells = monthGrid(2027, 0);
    const byIso = new Map(cells.map((cell) => [cell.iso, cell]));
    expect(byIso.get('2027-01-01')?.isWeekend).toBe(true); // Friday
    expect(byIso.get('2027-01-02')?.isWeekend).toBe(true); // Saturday
    expect(byIso.get('2027-01-03')?.isWeekend).toBe(false); // Sunday
    expect(byIso.get('2027-01-05')?.isWeekend).toBe(false); // Tuesday
  });

  it('adds days and clamps month addition', () => {
    expect(addDaysISO('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysISO('2027-01-01', -7)).toBe('2026-12-25');
    expect(addMonthsISO('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonthsISO('2026-12-31', 1)).toBe('2027-01-31');
    expect(addMonthsISO('2027-03-31', -1)).toBe('2027-02-28');
  });

  it('enforces min, max and disabled dates', () => {
    expect(isDateDisabled('2026-12-30', { min: '2026-12-31' })).toBe(true);
    expect(isDateDisabled('2026-12-31', { min: '2026-12-31' })).toBe(false);
    expect(isDateDisabled('2027-01-02', { max: '2027-01-01' })).toBe(true);
    expect(isDateDisabled('2027-01-01', { max: '2027-01-01' })).toBe(false);
    expect(
      isDateDisabled('2027-01-01', { disabledDates: ['2027-01-01'] }),
    ).toBe(true);
    expect(isDateDisabled('2027-01-01')).toBe(false);
  });

  it('computes range presets and inclusive day counts', () => {
    expect(rangePreset('last7', '2027-01-05')).toEqual({
      start: '2026-12-30',
      end: '2027-01-05',
    });
    expect(rangePreset('last30', '2027-01-05')).toEqual({
      start: '2026-12-07',
      end: '2027-01-05',
    });
    expect(rangePreset('thisMonth', '2027-01-05')).toEqual({
      start: '2027-01-01',
      end: '2027-01-31',
    });
    expect(rangePreset('lastMonth', '2027-01-05')).toEqual({
      start: '2026-12-01',
      end: '2026-12-31',
    });
    expect(rangeDayCount('2026-12-28', '2027-01-05')).toBe(9);
    expect(rangeDayCount('2027-01-05', '2027-01-05')).toBe(1);
    expect(rangeDayCount('', '2027-01-05')).toBe(0);
  });

  it('formats display dates in English and Arabic', () => {
    expect(formatDisplayDate('2027-01-05')).toBe('Tue, 5 Jan 2027');
    expect(formatDisplayDate('2027-01-05', true)).toContain('يناير');
    expect(formatDisplayDate('n/a')).toBe('n/a');
  });

  it('round-trips month values in native yyyy-mm format', () => {
    expect(toMonthValue(2026, 11)).toBe('2026-12');
    expect(parseMonthValue('2026-12')).toEqual({ year: 2026, month: 11 });
    expect(parseMonthValue('2026-13')).toBeNull();
    expect(formatMonthDisplay('2026-12')).toBe('December 2026');
    expect(formatMonthDisplay('2026-12', true)).toContain('ديسمبر');
  });

  it('normalizes and shifts HH:mm shift times', () => {
    expect(normalizeTime('9:05')).toBe('09:05');
    expect(normalizeTime('17:00:00')).toBe('17:00');
    expect(normalizeTime('24:00')).toBeNull();
    expect(normalizeTime('noon')).toBeNull();
    expect(shiftTime('09:00', 15)).toBe('09:15');
    expect(shiftTime('23:50', 15)).toBe('00:05');
    expect(shiftTime('00:05', -15)).toBe('23:50');
  });

  it('round-trips datetime-local values', () => {
    expect(splitDateTime('2027-01-05T09:00')).toEqual({
      date: '2027-01-05',
      time: '09:00',
    });
    expect(joinDateTime('2027-01-05', '9:00')).toBe('2027-01-05T09:00');
    expect(joinDateTime('', '09:00')).toBe('');
    expect(splitDateTime('')).toEqual({ date: '', time: '09:00' });
  });

  it('produces a Hijri secondary line without a dependency', () => {
    const label = hijriLabel('2027-01-05');
    expect(label).toContain('Hijri');
    expect(label).toMatch(/1448/);
    expect(hijriLabel('')).toBe('');
  });
});
