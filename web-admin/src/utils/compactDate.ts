/**
 * Compact date-range formatting for dense admin tables (Design A).
 *
 * "2027-01-03" → "2027-01-04"  => "3–4 Jan 2027"
 * "2026-12-30" → "2027-01-02"  => "30 Dec 2026 – 2 Jan 2027"
 * Same day                      => "3 Jan 2027"
 * With a day count              => "3–4 Jan 2027 · 2d"
 *
 * Unparseable input falls back to the raw strings so a bad API value is
 * shown as-is instead of rendering "Invalid Date".
 */

const MONTHS_EN = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const;

const MONTHS_AR = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
] as const;

interface DateParts {
  day: number;
  month: number; // 0-based
  year: number;
}

function parseDateParts(value: string): DateParts | null {
  if (!value) return null;
  // Prefer the ISO calendar date prefix so timezones never shift the day.
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (iso) {
    const year = Number(iso[1]);
    const month = Number(iso[2]) - 1;
    const day = Number(iso[3]);
    if (month >= 0 && month <= 11 && day >= 1 && day <= 31) {
      return { day, month, year };
    }
    return null;
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return {
    day: parsed.getDate(),
    month: parsed.getMonth(),
    year: parsed.getFullYear(),
  };
}

function monthName(month: number, isArabic: boolean): string {
  return isArabic ? MONTHS_AR[month] : MONTHS_EN[month];
}

export function formatCompactDate(value: string, isArabic = false): string {
  const parts = parseDateParts(value);
  if (!parts) return value;
  return `${parts.day} ${monthName(parts.month, isArabic)} ${parts.year}`;
}

export function formatCompactDateRange(
  startDate: string,
  endDate: string,
  options: { daysCount?: number; isArabic?: boolean } = {},
): string {
  const { daysCount, isArabic = false } = options;
  const start = parseDateParts(startDate);
  const end = parseDateParts(endDate);

  let range: string;
  if (!start || !end) {
    range = startDate === endDate ? startDate : `${startDate} → ${endDate}`;
  } else if (
    start.day === end.day &&
    start.month === end.month &&
    start.year === end.year
  ) {
    range = `${start.day} ${monthName(start.month, isArabic)} ${start.year}`;
  } else if (start.month === end.month && start.year === end.year) {
    range = `${start.day}–${end.day} ${monthName(start.month, isArabic)} ${start.year}`;
  } else if (start.year === end.year) {
    range =
      `${start.day} ${monthName(start.month, isArabic)} – ` +
      `${end.day} ${monthName(end.month, isArabic)} ${end.year}`;
  } else {
    range =
      `${start.day} ${monthName(start.month, isArabic)} ${start.year} – ` +
      `${end.day} ${monthName(end.month, isArabic)} ${end.year}`;
  }

  if (daysCount === undefined || daysCount === null) return range;
  const daysLabel = isArabic ? `${daysCount} يوم` : `${daysCount}d`;
  return `${range} · ${daysLabel}`;
}
