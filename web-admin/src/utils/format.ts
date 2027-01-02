/**
 * Shared display formatters for the web admin.
 *
 * Display only: raw API enum values, distances and periods are never
 * mutated — these helpers only decide how a value is rendered, so every
 * screen humanises the same value the same way (M2/M4, 2027-01-01).
 */

const ACRONYMS = new Set([
  'HR',
  'ID',
  'SSO',
  'WPS',
  'GOSI',
  'EOSB',
  'GPS',
  'API',
  'URL',
  'IBAN',
  'KSA',
  'UAE',
  'SAR',
  'AED',
  'AI',
  'IT',
]);

const ENUM_LABELS: Record<string, string> = {
  HR_ADMIN: 'HR Admin',
  SUPER_ADMIN: 'Super Admin',
  NATIONAL_ID_IQAMA: 'National ID / Iqama',
  ENTRA_SSO: 'Entra SSO',
  PENDING_HR: 'Pending HR',
  PENDING_MANAGER: 'Pending Manager',
  STAGE_1_MANAGER: 'Stage 1 · Manager',
  STAGE_2_HR: 'Stage 2 · HR',
  ACTIVE_ANCHOR: 'Active anchor',
};

const ENUM_LABELS_AR: Record<string, string> = {
  OWNER: 'مالك',
  HR_ADMIN: 'مدير موارد بشرية',
  SUPER_ADMIN: 'مشرف عام',
  MANAGER: 'مدير',
  EMPLOYEE: 'موظف',
  ACTIVE: 'نشط',
  INACTIVE: 'غير نشط',
  SUSPENDED: 'موقوف',
  BUSINESS: 'أعمال',
  PERSONAL: 'شخصي',
  OFFICE: 'حضوري',
  REMOTE: 'عن بُعد',
  REMOTE_WORK: 'عمل عن بُعد',
  ANNUAL: 'سنوية',
  ANNUAL_VACATION: 'إجازة سنوية',
  VACATION: 'إجازة سنوية',
  SICK: 'مرضية',
  SICK_LEAVE: 'إجازة مرضية',
  SICK_ON_FILE: 'مرضية موثقة',
  HAJJ: 'حج',
  HAJJ_LEAVE: 'إجازة حج',
  MATERNITY: 'أمومة',
  MATERNITY_LEAVE: 'إجازة أمومة',
  PATERNITY: 'أبوة',
  PATERNITY_LEAVE: 'إجازة أبوة',
  MARRIAGE: 'زواج',
  MARRIAGE_LEAVE: 'إجازة زواج',
  BEREAVEMENT: 'وفاة',
  BEREAVEMENT_LEAVE: 'إجازة وفاة',
  CASUAL: 'عارضة',
  CASUAL_LEAVE: 'إجازة عارضة',
  UNPAID: 'بدون راتب',
  UNPAID_LEAVE: 'إجازة بدون راتب',
  EMERGENCY: 'طارئة',
  EMERGENCY_LEAVE: 'إجازة طارئة',
  NOT_PREPARED: 'غير مُعد',
  PREPARED: 'مُعد',
  REVIEWED: 'تمت المراجعة',
  LOCKED: 'مُقفل',
  PENDING: 'قيد الانتظار',
  PENDING_HR: 'بانتظار الموارد البشرية',
  PENDING_MANAGER: 'بانتظار المدير',
  STAGE_1_MANAGER: 'المرحلة 1 · المدير',
  STAGE_2_HR: 'المرحلة 2 · الموارد البشرية',
  APPROVED: 'معتمد',
  REJECTED: 'مرفوض',
  VERIFIED: 'موثق',
  FLAGGED: 'مُبلّغ عنه',
  PENDING_VERIFICATION: 'بانتظار التحقق',
  NATIONAL_ID_IQAMA: 'الهوية الوطنية / الإقامة',
  NATIONAL_ID: 'الهوية الوطنية',
  IQAMA: 'الإقامة',
  PASSPORT: 'جواز السفر',
  MEDICAL_INSURANCE: 'التأمين الطبي',
  CONTRACT: 'عقد العمل',
  CERTIFICATE: 'شهادة',
  OTHER: 'أخرى',
  DRAFT: 'مسودة',
  COMPLETED: 'مكتمل',
  CANCELLED: 'ملغي',
  EXPIRED: 'منتهي',
};

/**
 * Humanise a raw enum / event value for display:
 * `HR_ADMIN` → `HR Admin` (or `مدير موارد بشرية` when `isArabic` is true),
 * `PENDING_VERIFICATION` → `Pending Verification`.
 * Values that are already human (mixed case, no underscores) pass through.
 */
export function formatEnumLabel(
  value: string | null | undefined,
  isArabic = false,
): string {
  if (value === null || value === undefined) return '—';
  const raw = String(value).trim();
  if (!raw) return '—';
  const key = raw.toUpperCase().replace(/[\s-]+/g, '_');
  if (isArabic && ENUM_LABELS_AR[key]) return ENUM_LABELS_AR[key];
  if (ENUM_LABELS[key]) return ENUM_LABELS[key];
  // Already human-readable (e.g. a name or sentence): leave untouched.
  if (!raw.includes('_') && /[a-z]/.test(raw)) return raw;
  return raw
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((word) => {
      const upper = word.toUpperCase();
      if (ACRONYMS.has(upper)) return upper;
      if (/^\d+$/.test(word)) return word;
      return upper.charAt(0) + upper.slice(1).toLowerCase();
    })
    .join(' ');
}

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/**
 * Humanise a period value: `2026-12` → `Dec 2026`, `2026-Q1` → `Q1 2026`.
 * Anything else passes through unchanged.
 */
export function formatPeriodLabel(value: string | null | undefined): string {
  if (value === null || value === undefined) return '—';
  const raw = String(value).trim();
  const month = /^(\d{4})-(\d{2})$/.exec(raw);
  if (month) {
    const monthIndex = Number(month[2]) - 1;
    if (monthIndex >= 0 && monthIndex < 12) {
      return `${MONTHS[monthIndex]} ${month[1]}`;
    }
  }
  const quarter = /^(\d{4})-Q([1-4])$/i.exec(raw);
  if (quarter) return `Q${quarter[2]} ${quarter[1]}`;
  return raw || '—';
}

/**
 * Humanise a distance in metres: `2840` → `2.8 km`,
 * `13006594` → `13,007 km`, `150` → `150 m`.
 */
export function formatDistanceMeters(
  meters: number | null | undefined,
  isArabic = false,
): string {
  if (meters === null || meters === undefined || !Number.isFinite(meters)) {
    return '—';
  }
  const abs = Math.abs(meters);
  if (abs < 1000) {
    return `${Math.round(meters).toLocaleString('en-US')} ${isArabic ? 'م' : 'm'}`;
  }
  const km = meters / 1000;
  const formatted = km.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: abs < 100_000 ? 1 : 0,
  });
  return `${formatted} ${isArabic ? 'كم' : 'km'}`;
}

/** GPS accuracy: `5` → `±5.0 m` (always one decimal, no stray spaces). */
export function formatAccuracyMeters(
  meters: number | null | undefined,
  isArabic = false,
): string {
  if (meters === null || meters === undefined || !Number.isFinite(meters)) {
    return '—';
  }
  const formatted = Math.abs(meters).toLocaleString('en-US', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return `±${formatted} ${isArabic ? 'م' : 'm'}`;
}

/** Current calendar quarter as a goal period, e.g. `2027-Q1`. */
export function currentQuarterPeriod(date: Date = new Date()): string {
  const quarter = Math.floor(date.getMonth() / 3) + 1;
  return `${date.getFullYear()}-Q${quarter}`;
}
