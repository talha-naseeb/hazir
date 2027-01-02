export interface LocaleOption {
  value: string;
  labelEn: string;
  labelAr: string;
}

export const COUNTRY_OPTIONS: readonly LocaleOption[] = [
  { value: 'SA', labelEn: 'Saudi Arabia (SA)', labelAr: 'المملكة العربية السعودية (SA)' },
  { value: 'AE', labelEn: 'United Arab Emirates (AE)', labelAr: 'الإمارات العربية المتحدة (AE)' },
  { value: 'KW', labelEn: 'Kuwait (KW)', labelAr: 'الكويت (KW)' },
  { value: 'BH', labelEn: 'Bahrain (BH)', labelAr: 'البحرين (BH)' },
  { value: 'QA', labelEn: 'Qatar (QA)', labelAr: 'قطر (QA)' },
  { value: 'OM', labelEn: 'Oman (OM)', labelAr: 'عُمان (OM)' },
  { value: 'JO', labelEn: 'Jordan (JO)', labelAr: 'الأردن (JO)' },
  { value: 'EG', labelEn: 'Egypt (EG)', labelAr: 'مصر (EG)' },
  { value: 'PK', labelEn: 'Pakistan (PK)', labelAr: 'باكستان (PK)' },
  { value: 'GB', labelEn: 'United Kingdom (GB)', labelAr: 'المملكة المتحدة (GB)' },
  { value: 'US', labelEn: 'United States (US)', labelAr: 'الولايات المتحدة (US)' },
];

export const TIMEZONE_OPTIONS: readonly LocaleOption[] = [
  { value: 'Asia/Riyadh', labelEn: 'Asia/Riyadh (UTC+03:00 · Saudi Arabia)', labelAr: 'الرياض (UTC+03:00 · Asia/Riyadh)' },
  { value: 'Asia/Dubai', labelEn: 'Asia/Dubai (UTC+04:00 · UAE)', labelAr: 'دبي (UTC+04:00 · Asia/Dubai)' },
  { value: 'Asia/Kuwait', labelEn: 'Asia/Kuwait (UTC+03:00 · Kuwait)', labelAr: 'الكويت (UTC+03:00 · Asia/Kuwait)' },
  { value: 'Asia/Bahrain', labelEn: 'Asia/Bahrain (UTC+03:00 · Bahrain)', labelAr: 'البحرين (UTC+03:00 · Asia/Bahrain)' },
  { value: 'Asia/Qatar', labelEn: 'Asia/Qatar (UTC+03:00 · Qatar)', labelAr: 'قطر (UTC+03:00 · Asia/Qatar)' },
  { value: 'Asia/Muscat', labelEn: 'Asia/Muscat (UTC+04:00 · Oman)', labelAr: 'مسقط (UTC+04:00 · Asia/Muscat)' },
  { value: 'Asia/Amman', labelEn: 'Asia/Amman (UTC+03:00 · Jordan)', labelAr: 'عمّان (UTC+03:00 · Asia/Amman)' },
  { value: 'Africa/Cairo', labelEn: 'Africa/Cairo (UTC+02:00 · Egypt)', labelAr: 'القاهرة (UTC+02:00 · Africa/Cairo)' },
  { value: 'Asia/Karachi', labelEn: 'Asia/Karachi (UTC+05:00 · Pakistan)', labelAr: 'كراتشي (UTC+05:00 · Asia/Karachi)' },
  { value: 'Europe/London', labelEn: 'Europe/London (UTC+00:00 · UK)', labelAr: 'لندن (UTC+00:00 · Europe/London)' },
  { value: 'UTC', labelEn: 'UTC (UTC+00:00)', labelAr: 'التوقيت العالمي (UTC)' },
];

export const CURRENCY_OPTIONS: readonly LocaleOption[] = [
  { value: 'SAR', labelEn: 'SAR — Saudi Riyal', labelAr: 'SAR — الريال السعودي (ر.س)' },
  { value: 'AED', labelEn: 'AED — UAE Dirham', labelAr: 'AED — الدرهم الإماراتي (د.إ)' },
  { value: 'KWD', labelEn: 'KWD — Kuwaiti Dinar', labelAr: 'KWD — الدينار الكويتي (د.ك)' },
  { value: 'BHD', labelEn: 'BHD — Bahraini Dinar', labelAr: 'BHD — الدينار البحريني (د.ب)' },
  { value: 'QAR', labelEn: 'QAR — Qatari Riyal', labelAr: 'QAR — الريال القطري (ر.ق)' },
  { value: 'OMR', labelEn: 'OMR — Omani Rial', labelAr: 'OMR — الريال العماني (ر.ع)' },
  { value: 'JOD', labelEn: 'JOD — Jordanian Dinar', labelAr: 'JOD — الدينار الأردني' },
  { value: 'EGP', labelEn: 'EGP — Egyptian Pound', labelAr: 'EGP — الجنيه المصري' },
  { value: 'USD', labelEn: 'USD — US Dollar', labelAr: 'USD — الدولار الأمريكي' },
  { value: 'GBP', labelEn: 'GBP — British Pound', labelAr: 'GBP — الجنيه الإسترليني' },
  { value: 'EUR', labelEn: 'EUR — Euro', labelAr: 'EUR — اليورو' },
];

export function withCurrentOption(
  options: readonly LocaleOption[],
  currentValue: string,
): readonly LocaleOption[] {
  const trimmed = currentValue.trim();
  if (!trimmed || options.some((opt) => opt.value === trimmed)) {
    return options;
  }
  return [{ value: trimmed, labelEn: trimmed, labelAr: trimmed }, ...options];
}
