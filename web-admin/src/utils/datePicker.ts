/**
 * Pure date logic for the Hazir date-picker family (Designs A/B/C,
 * approved 2026-12-31). All values are plain ISO strings exactly as the
 * native inputs emitted them: `yyyy-mm-dd` dates, `yyyy-mm` months,
 * `HH:mm` times and `yyyy-mm-ddTHH:mm` datetimes. No Date objects cross
 * the component boundary, so existing handlers keep working unchanged.
 * Calendar math is done on UTC-noon anchors so timezones never shift a day.
 */

export interface DateParts {
  year: number;
  month: number; // 0-based
  day: number;
}

export interface MonthCell {
  iso: string;
  day: number;
  inMonth: boolean;
  /** Friday (5) or Saturday (6) — the Gulf weekend, rendered muted. */
  isWeekend: boolean;
  weekday: number; // 0=Sun … 6=Sat
}

export type RangePresetName = 'last7' | 'last30' | 'thisMonth' | 'lastMonth';

const MONTHS_EN = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;
const MONTHS_EN_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const;
const MONTHS_AR = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
] as const;
// Monday-first headers (design sheet order).
const WEEKDAYS_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const WEEKDAYS_AR = ['الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت', 'الأحد'] as const;
const WEEKDAYS_EN_FULL = [
  'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday',
] as const;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toISODate(year: number, month: number, day: number): string {
  return `${year}-${pad2(month + 1)}-${pad2(day)}`;
}

export function parseISODate(value: string): DateParts | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (month < 0 || month > 11 || day < 1 || day > daysInMonth(year, month)) {
    return null;
  }
  return { year, month, day };
}

export function isValidISODate(value: string): boolean {
  return parseISODate(value) !== null;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

export function todayISO(now: Date = new Date()): string {
  return toISODate(now.getFullYear(), now.getMonth(), now.getDate());
}

function anchor(parts: DateParts): Date {
  return new Date(Date.UTC(parts.year, parts.month, parts.day, 12));
}

function fromAnchor(date: Date): string {
  return toISODate(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

export function addDaysISO(iso: string, days: number): string {
  const parts = parseISODate(iso);
  if (!parts) return iso;
  const date = anchor(parts);
  date.setUTCDate(date.getUTCDate() + days);
  return fromAnchor(date);
}

/** Adds calendar months, clamping the day (31 Jan + 1 month → 28 Feb). */
export function addMonthsISO(iso: string, months: number): string {
  const parts = parseISODate(iso);
  if (!parts) return iso;
  const total = parts.year * 12 + parts.month + months;
  const year = Math.floor(total / 12);
  const month = total - year * 12;
  const day = Math.min(parts.day, daysInMonth(year, month));
  return toISODate(year, month, day);
}

export function weekdayOf(iso: string): number {
  const parts = parseISODate(iso);
  if (!parts) return 0;
  return anchor(parts).getUTCDay();
}

/**
 * Monday-first 6×7 grid for a month, including the spill-over days from
 * the neighbouring months (rendered faint in the design).
 */
export function monthGrid(year: number, month: number): MonthCell[] {
  const first = toISODate(year, month, 1);
  // Days to step back from the 1st to reach Monday.
  const lead = (weekdayOf(first) + 6) % 7;
  const start = addDaysISO(first, -lead);
  const cells: MonthCell[] = [];
  for (let i = 0; i < 42; i += 1) {
    const iso = addDaysISO(start, i);
    const parts = parseISODate(iso) as DateParts;
    const weekday = weekdayOf(iso);
    cells.push({
      iso,
      day: parts.day,
      inMonth: parts.year === year && parts.month === month,
      isWeekend: weekday === 5 || weekday === 6,
      weekday,
    });
  }
  return cells;
}

export function isDateDisabled(
  iso: string,
  options: { min?: string; max?: string; disabledDates?: readonly string[] } = {},
): boolean {
  if (options.min && iso < options.min) return true;
  if (options.max && iso > options.max) return true;
  if (options.disabledDates?.includes(iso)) return true;
  return false;
}

/** Inclusive day count; 0 when either end is missing/invalid. */
export function rangeDayCount(start: string, end: string): number {
  const a = parseISODate(start);
  const b = parseISODate(end);
  if (!a || !b) return 0;
  const diff = Math.round((anchor(b).getTime() - anchor(a).getTime()) / 86_400_000);
  return Math.abs(diff) + 1;
}

export function rangePreset(
  name: RangePresetName,
  today: string,
): { start: string; end: string } {
  const parts = parseISODate(today) ?? { year: 2026, month: 0, day: 1 };
  switch (name) {
    case 'last7':
      return { start: addDaysISO(today, -6), end: today };
    case 'last30':
      return { start: addDaysISO(today, -29), end: today };
    case 'thisMonth':
      return {
        start: toISODate(parts.year, parts.month, 1),
        end: toISODate(parts.year, parts.month, daysInMonth(parts.year, parts.month)),
      };
    case 'lastMonth': {
      const prev = addMonthsISO(toISODate(parts.year, parts.month, 1), -1);
      const prevParts = parseISODate(prev) as DateParts;
      return {
        start: prev,
        end: toISODate(
          prevParts.year,
          prevParts.month,
          daysInMonth(prevParts.year, prevParts.month),
        ),
      };
    }
    default:
      return { start: today, end: today };
  }
}

export function monthLabel(year: number, month: number, isArabic = false): string {
  return `${isArabic ? MONTHS_AR[month] : MONTHS_EN[month]} ${year}`;
}

export function weekdayHeaders(isArabic = false): readonly string[] {
  return isArabic ? WEEKDAYS_AR : WEEKDAYS_EN;
}

/** "Tue, 5 Jan 2027" / Arabic equivalent. Falls back to the raw value. */
export function formatDisplayDate(iso: string, isArabic = false): string {
  const parts = parseISODate(iso);
  if (!parts) return iso;
  if (isArabic) {
    const weekday = WEEKDAYS_AR[(weekdayOf(iso) + 6) % 7];
    return `${weekday}، ${parts.day} ${MONTHS_AR[parts.month]} ${parts.year}`;
  }
  const weekday = WEEKDAYS_EN_FULL[weekdayOf(iso)].slice(0, 3);
  return `${weekday}, ${parts.day} ${MONTHS_EN_SHORT[parts.month]} ${parts.year}`;
}

/** "5 Jan" quick-chip hint. */
export function formatChipHint(iso: string, isArabic = false): string {
  const parts = parseISODate(iso);
  if (!parts) return iso;
  return isArabic
    ? `${parts.day} ${MONTHS_AR[parts.month]}`
    : `${parts.day} ${MONTHS_EN_SHORT[parts.month]}`;
}

/**
 * Hijri secondary line via the platform Intl islamic calendar — no
 * dependency. Returns '' when the runtime cannot format it.
 */
export function hijriLabel(iso: string, isArabic = false): string {
  const parts = parseISODate(iso);
  if (!parts) return '';
  try {
    const formatted = new Intl.DateTimeFormat(
      isArabic ? 'ar-SA-u-ca-islamic-umalqura' : 'en-u-ca-islamic-umalqura',
      { day: 'numeric', month: 'long', year: 'numeric' },
    ).format(anchor(parts));
    return isArabic ? formatted : `${formatted} · Hijri`;
  } catch {
    return '';
  }
}

// ── Month values (yyyy-mm, the native type="month" format) ──────────────

export function parseMonthValue(value: string): { year: number; month: number } | null {
  const match = /^(\d{4})-(\d{2})$/.exec((value || '').trim());
  if (!match) return null;
  const month = Number(match[2]) - 1;
  if (month < 0 || month > 11) return null;
  return { year: Number(match[1]), month };
}

export function toMonthValue(year: number, month: number): string {
  return `${year}-${pad2(month + 1)}`;
}

export function formatMonthDisplay(value: string, isArabic = false): string {
  const parts = parseMonthValue(value);
  if (!parts) return value;
  return monthLabel(parts.year, parts.month, isArabic);
}

// ── Time values (HH:mm, the native type="time" format) ──────────────────

export const QUICK_TIME_CHIPS = ['08:00', '09:00', '10:00', '12:00', '17:00'] as const;

/** Normalizes "9:5" / "09:05:00" to "09:05"; null when unparseable. */
export function normalizeTime(value: string): string | null {
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec((value || '').trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return `${pad2(hour)}:${pad2(minute)}`;
}

export function shiftTime(value: string, minutes: number): string {
  const normalized = normalizeTime(value) ?? '09:00';
  const [hour, minute] = normalized.split(':').map(Number);
  const total = (((hour * 60 + minute + minutes) % 1440) + 1440) % 1440;
  return `${pad2(Math.floor(total / 60))}:${pad2(total % 60)}`;
}

// ── Datetime values (yyyy-mm-ddTHH:mm, native datetime-local format) ────

export function splitDateTime(value: string): { date: string; time: string } {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec((value || '').trim());
  if (!match) return { date: '', time: '09:00' };
  return { date: match[1], time: match[2] };
}

export function joinDateTime(date: string, time: string): string {
  if (!isValidISODate(date)) return '';
  return `${date}T${normalizeTime(time) ?? '09:00'}`;
}
