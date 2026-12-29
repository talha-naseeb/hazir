import { AsYouType, CountryCode, parsePhoneNumberFromString } from 'libphonenumber-js';
import { SHIFTLY_PALETTE } from '../theme/colors';

export type AvatarPresetId = 'navy' | 'orange' | 'indigo' | 'bdazzled' | 'dark';

export interface AvatarPreset {
  id: AvatarPresetId;
  labelEn: string;
  labelAr: string;
  backgroundColor: string;
  ringColor: string;
}

export const AVATAR_PRESETS: readonly AvatarPreset[] = [
  {
    id: 'navy',
    labelEn: 'Hazir Teal',
    labelAr: 'تيل حاضر',
    backgroundColor: SHIFTLY_PALETTE.brand600,
    ringColor: SHIFTLY_PALETTE.brandTeal,
  },
  {
    id: 'orange',
    labelEn: 'Emerald Teal',
    labelAr: 'زمردي تيل',
    backgroundColor: SHIFTLY_PALETTE.brand500,
    ringColor: SHIFTLY_PALETTE.white,
  },
  {
    id: 'indigo',
    labelEn: 'Deep Pine',
    labelAr: 'أخضر داكن',
    backgroundColor: SHIFTLY_PALETTE.brand700,
    ringColor: SHIFTLY_PALETTE.brand400,
  },
  {
    id: 'bdazzled',
    labelEn: 'Executive Slate',
    labelAr: 'رمادي تنفيذي',
    backgroundColor: '#1E293B',
    ringColor: SHIFTLY_PALETTE.white,
  },
  {
    id: 'dark',
    labelEn: 'Hazir Navy',
    labelAr: 'كحلي حاضر',
    backgroundColor: SHIFTLY_PALETTE.brandNavy,
    ringColor: SHIFTLY_PALETTE.brandTeal,
  },
] as const;

export interface DetectedPhoneState {
  iso2: CountryCode;
  dialCode: string;
  flag: string;
  controlledValue: string;
}

/**
 * Converts any ISO 3166-1 alpha-2 code (e.g. 'SA', 'PK', 'AE', 'US') into its Unicode flag emoji.
 */
export function iso2ToFlagEmoji(iso2?: string): string {
  if (!iso2 || iso2.length !== 2) return '🇸🇦';
  return iso2
    .toUpperCase()
    .replace(/./g, (char) =>
      String.fromCodePoint(127397 + char.charCodeAt(0))
    );
}

// Primary country for shared calling codes (e.g. +1 -> US, +44 -> GB, +7 -> RU)
const CALLING_CODE_PRIMARY_ISO2: Record<string, CountryCode> = {
  '1': 'US',
  '7': 'RU',
  '20': 'EG',
  '27': 'ZA',
  '33': 'FR',
  '34': 'ES',
  '39': 'IT',
  '44': 'GB',
  '49': 'DE',
  '60': 'MY',
  '61': 'AU',
  '62': 'ID',
  '63': 'PH',
  '81': 'JP',
  '82': 'KR',
  '86': 'CN',
  '90': 'TR',
  '91': 'IN',
  '92': 'PK',
  '961': 'LB',
  '962': 'JO',
  '963': 'SY',
  '964': 'IQ',
  '965': 'KW',
  '966': 'SA',
  '967': 'YE',
  '968': 'OM',
  '971': 'AE',
  '973': 'BH',
  '974': 'QA',
};

/**
 * Uses `libphonenumber-js` (`AsYouType` & `parsePhoneNumberFromString`) to automatically
 * detect the country code, render the country flag, and format the phone number as the user types.
 */
export function detectCountryFromPhoneInput(
  rawInput: string,
  defaultCountry: CountryCode = 'SA'
): DetectedPhoneState {
  const cleaned = rawInput.replace(/[^\d+]/g, '');

  if (!cleaned) {
    return {
      iso2: defaultCountry,
      dialCode: '+966',
      flag: iso2ToFlagEmoji(defaultCountry),
      controlledValue: '',
    };
  }

  // Ensure leading '+' so libphonenumber-js AsYouType automatically detects international calling codes
  const normalizedInput = cleaned.startsWith('+')
    ? cleaned
    : cleaned.startsWith('00')
    ? '+' + cleaned.slice(2)
    : '+' + cleaned;

  const typer = new AsYouType(defaultCountry);
  const formatted = typer.input(normalizedInput);
  const callingCode = typer.getCallingCode();
  const parsed = parsePhoneNumberFromString(normalizedInput, defaultCountry);

  const detectedIso2: CountryCode =
    typer.getCountry() ??
    parsed?.country ??
    (callingCode ? CALLING_CODE_PRIMARY_ISO2[callingCode] : undefined) ??
    defaultCountry;

  const dialCode = callingCode ? `+${callingCode}` : '+966';

  return {
    iso2: detectedIso2,
    dialCode,
    flag: iso2ToFlagEmoji(detectedIso2),
    controlledValue: formatted || normalizedInput,
  };
}

export interface EditableEmployeeProfile {
  id: string;
  firstName: string;
  firstNameAr: string;
  fullName: string;
  fullNameAr: string;
  title: string;
  titleAr: string;
  department: string;
  departmentAr: string;
  branch: string;
  email: string;
  phone: string;
  manager: string;
  joinDate: string;
  gosiNumber: string;
  iban: string;
  avatarInitials: string;
  avatarPresetId: AvatarPresetId;
  avatarColor: string;
  avatarUrl?: string | null;
}

export interface ProfileUpdateDraft {
  fullName?: string;
  fullNameAr?: string;
  phone?: string;
  avatarPresetId?: AvatarPresetId;
  avatarUrl?: string | null;
}

export type ProfileFieldError =
  | 'EMPTY_NAME'
  | 'NAME_TOO_SHORT'
  | 'NAME_INVALID_CHARS'
  | 'EMPTY_PHONE'
  | 'INVALID_PHONE';

export interface ProfileUpdateResult {
  valid: boolean;
  error?: ProfileFieldError;
  fieldErrors: { fullName?: ProfileFieldError; phone?: ProfileFieldError };
  updatedProfile: EditableEmployeeProfile;
  detectedPhone: DetectedPhoneState;
}

const NAME_PATTERN = /^[\p{L}][\p{L}\s.'-]*$/u;

/** Full name: required, at least 3 chars, letters/spaces only. */
export function validateProfileName(raw: string): ProfileFieldError | null {
  const name = raw.trim().replace(/\s+/g, ' ');
  if (!name) return 'EMPTY_NAME';
  if (name.length < 3) return 'NAME_TOO_SHORT';
  if (!NAME_PATTERN.test(name)) return 'NAME_INVALID_CHARS';
  return null;
}

/** Phone: required and a valid international number (libphonenumber). */
export function validateProfilePhone(raw: string): ProfileFieldError | null {
  const cleaned = raw.replace(/[^\d+]/g, '');
  if (!cleaned) return 'EMPTY_PHONE';
  const normalized = cleaned.startsWith('+')
    ? cleaned
    : cleaned.startsWith('00')
      ? '+' + cleaned.slice(2)
      : '+' + cleaned;
  const parsed = parsePhoneNumberFromString(normalized, 'SA');
  if (!parsed || !parsed.isValid()) return 'INVALID_PHONE';
  return null;
}

export function deriveAvatarInitials(fullName: string): string {
  const parts = fullName
    .trim()
    .split(/\s+/)
    .filter((p) => p.length > 0);
  if (parts.length === 0) return 'MQ';
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  const first = parts[0][0] ?? 'M';
  const last = parts[parts.length - 1][0] ?? 'Q';
  return `${first}${last}`.toUpperCase();
}

export function deriveFirstName(fullName: string): string {
  const parts = fullName
    .trim()
    .split(/\s+/)
    .filter((p) => p.length > 0);
  return parts[0] ?? fullName.trim();
}

export function getAvatarPresetById(id: AvatarPresetId): AvatarPreset {
  return AVATAR_PRESETS.find((p) => p.id === id) ?? AVATAR_PRESETS[0];
}

export function validateAndApplyProfileChanges(
  current: EditableEmployeeProfile,
  draft: ProfileUpdateDraft
): ProfileUpdateResult {
  const nextFullName =
    draft.fullName !== undefined ? draft.fullName.trim() : current.fullName;
  const detectedPhone = detectCountryFromPhoneInput(
    draft.phone !== undefined ? draft.phone : current.phone
  );

  const nameError = validateProfileName(nextFullName);
  const phoneError = validateProfilePhone(
    draft.phone !== undefined ? draft.phone : current.phone
  );
  if (nameError || phoneError) {
    return {
      valid: false,
      error: nameError ?? phoneError ?? undefined,
      fieldErrors: {
        fullName: nameError ?? undefined,
        phone: phoneError ?? undefined,
      },
      updatedProfile: current,
      detectedPhone,
    };
  }

  const nextPhone = detectedPhone.controlledValue.trim() || current.phone;

  const nextFullNameAr =
    draft.fullNameAr !== undefined && draft.fullNameAr.trim().length > 0
      ? draft.fullNameAr.trim()
      : current.fullNameAr;

  const nextPresetId = draft.avatarPresetId ?? current.avatarPresetId;
  const preset = getAvatarPresetById(nextPresetId);

  const updatedProfile: EditableEmployeeProfile = {
    ...current,
    fullName: nextFullName,
    firstName: deriveFirstName(nextFullName),
    fullNameAr: nextFullNameAr,
    firstNameAr: deriveFirstName(nextFullNameAr),
    phone: nextPhone,
    avatarInitials: deriveAvatarInitials(nextFullName),
    avatarPresetId: preset.id,
    avatarColor: preset.backgroundColor,
    avatarUrl:
      draft.avatarUrl !== undefined ? draft.avatarUrl : current.avatarUrl,
  };

  return {
    valid: true,
    fieldErrors: {},
    updatedProfile,
    detectedPhone,
  };
}
