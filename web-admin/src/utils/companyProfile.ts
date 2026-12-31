import type { AdminWorkspaceSummary } from '../api/adminSession';

export interface MandatoryProfileField {
  key:
    | 'name'
    | 'nameAr'
    | 'industry'
    | 'crNumber'
    | 'vatNumber'
    | 'contactEmail'
    | 'website'
    | 'address';
  labelEn: string;
  labelAr: string;
}

export const MANDATORY_COMPANY_PROFILE_FIELDS: readonly MandatoryProfileField[] = [
  { key: 'name', labelEn: 'Company Name (EN)', labelAr: 'اسم الشركة (EN)' },
  { key: 'nameAr', labelEn: 'Company Name (AR)', labelAr: 'اسم الشركة (AR)' },
  { key: 'industry', labelEn: 'Industry', labelAr: 'القطاع' },
  { key: 'crNumber', labelEn: 'CR #', labelAr: 'السجل التجاري' },
  { key: 'vatNumber', labelEn: 'VAT / Tax ID', labelAr: 'الرقم الضريبي' },
  { key: 'contactEmail', labelEn: 'Contact Email', labelAr: 'البريد الرسمي' },
  { key: 'website', labelEn: 'Website', labelAr: 'الموقع الإلكتروني' },
  { key: 'address', labelEn: 'HQ Address', labelAr: 'عنوان المقر الرئيسي' },
] as const;

export interface CompanyProfileCompletion {
  total: number;
  completed: number;
  missing: MandatoryProfileField[];
  isComplete: boolean;
}

export function evaluateCompanyProfileCompletion(
  workspace?: AdminWorkspaceSummary | null,
): CompanyProfileCompletion {
  const total = MANDATORY_COMPANY_PROFILE_FIELDS.length;
  if (!workspace || workspace.type !== 'BUSINESS') {
    return { total, completed: total, missing: [], isComplete: true };
  }

  const missing = MANDATORY_COMPANY_PROFILE_FIELDS.filter((field) => {
    const raw = workspace[field.key];
    return typeof raw !== 'string' || raw.trim().length === 0;
  });

  return {
    total,
    completed: total - missing.length,
    missing,
    isComplete: missing.length === 0,
  };
}
