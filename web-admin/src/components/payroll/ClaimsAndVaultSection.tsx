import React, { useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { Check, ChevronRight, FileCheck2, Lock, Paperclip, Receipt, Upload, X } from 'lucide-react';
import {
  AdminClaimRecord,
  AdminDocumentRecord,
  createAdminDocument,
  fetchClaimReceiptUrl,
  fetchDocumentDownloadUrl,
  requestDocumentUploadUrl,
  uploadFileToPresignedUrl,
} from '../../api/client';
import type { AdminEmployee } from '../../data/mockAdminData';
import { ModalShell } from '../ui/ModalShell';
import { Select } from '../ui/Select';
import { useToast } from '../ui/ToastProvider';
import { Badge } from '../ui/Badge';
import { safeExternalHref } from '../../utils/safeUrl';
import { formatCompactDate } from '../../utils/compactDate';
import { formatEnumLabel, formatPeriodLabel } from '../../utils/format';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Card, CardContent, CardHeader } from '../ui/Card';
import { DataTable, DataTableColumnHeader, compactTableClassName } from '../ui/DataTable';
import { DetailDrawer, DetailField, DetailFieldGrid } from '../ui/DetailDrawer';
import { EmptyState } from '../ui/StateNotice';
import { cn } from '../ui/cn';

interface ClaimsAndVaultSectionProps {
  /** Which card(s) to render — Payroll P-B puts Claims and Document
   * Vault on separate pill tabs. Defaults to both (legacy stacking). */
  part?: 'both' | 'claims' | 'vault';
  isArabic: boolean;
  claims: AdminClaimRecord[];
  documents: AdminDocumentRecord[];
  employees?: AdminEmployee[];
  busyKey?: string | null;
  onDecideClaim: (
    claimId: string,
    decision: 'APPROVED' | 'REJECTED',
    isHrOverride?: boolean,
  ) => Promise<void>;
  onSendExpiryReminders: () => Promise<void>;
  onVerifyDocument: (docId: string, status: 'VERIFIED' | 'REJECTED') => Promise<void>;
  onDocumentUploaded?: (doc: AdminDocumentRecord) => void;
}

/**
 * Design A+C: compact dense tables (inline identity, distinct-colour
 * category/type/status pills, compact money/dates, 1-line truncation,
 * chevron, no action buttons in rows). Row click / Enter / Space opens
 * a DetailDrawer with the full record and the prominent solid actions
 * in its footer. Handlers and their busy/disabled rules are unchanged.
 */
const CATEGORY_PILL_CLASSES: Record<string, string> = {
  MEDICAL: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
  INSURANCE: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  PETROL: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  WIFI: 'bg-violet-500/15 text-violet-700 dark:text-violet-300',
};

const DOCUMENT_TYPE_PILL_CLASSES: Record<string, string> = {
  NATIONAL_ID_IQAMA: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  PASSPORT: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300',
  MEDICAL_INSURANCE: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
  EMPLOYMENT_CONTRACT: 'bg-teal-500/15 text-teal-800 dark:text-teal-300',
};

const STATUS_PILL_CLASSES: Record<string, string> = {
  PENDING_MANAGER: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  PENDING_HR: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  PENDING_VERIFICATION: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  APPROVED: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300',
  VERIFIED: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300',
  REJECTED: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
  CANCELLED: 'bg-slate-500/15 text-slate-700 dark:text-slate-300',
  EXPIRED: 'bg-red-500/15 text-red-700 dark:text-red-300',
};

const NEUTRAL_PILL_CLASSES = 'bg-surface-subtle text-ink-secondary';

const Pill: React.FC<{ className?: string; children: React.ReactNode }> = ({
  className,
  children,
}) => (
  <span
    className={cn(
      'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold',
      className ?? NEUTRAL_PILL_CLASSES,
    )}
  >
    {children}
  </span>
);

function formatMoneySar(value: number): string {
  return `${value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} SAR`;
}

function employeeName(record: AdminClaimRecord | AdminDocumentRecord): string {
  return record.employee?.fullName || record.userId;
}

function employeeSubline(
  record: AdminClaimRecord | AdminDocumentRecord,
): string {
  const parts = [record.employee?.employeeId, record.employee?.department].filter(
    Boolean,
  );
  return parts.length > 0 ? parts.join(' · ') : record.userId;
}

export const ClaimsAndVaultSection: React.FC<ClaimsAndVaultSectionProps> = ({
  part = 'both',
  isArabic,
  claims,
  documents,
  employees = [],
  busyKey = null,
  onDecideClaim,
  onSendExpiryReminders,
  onVerifyDocument,
  onDocumentUploaded,
}) => {
  const toast = useToast();
  const [selectedClaimId, setSelectedClaimId] = useState<string | null>(null);
  const [selectedDocumentId, setSelectedDocumentId] = useState<string | null>(null);
  const [openingFileKey, setOpeningFileKey] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadUserId, setUploadUserId] = useState('');
  const [uploadDocType, setUploadDocType] =
    useState<AdminDocumentRecord['documentType']>('NATIONAL_ID_IQAMA');
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadDocNumber, setUploadDocNumber] = useState('');
  const [uploadIssuedIso, setUploadIssuedIso] = useState('');
  const [uploadExpiryIso, setUploadExpiryIso] = useState('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const ALLOWED_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
  const MAX_BYTES = 10 * 1024 * 1024;

  const openSignedFile = async (
    kind: 'doc' | 'claim',
    id: string,
  ) => {
    const key = `${kind}:${id}`;
    setOpeningFileKey(key);
    try {
      const res =
        kind === 'doc'
          ? await fetchDocumentDownloadUrl(id, false)
          : await fetchClaimReceiptUrl(id, false);
      const href = safeExternalHref(res.downloadUrl);
      if (!href) {
        throw new Error(isArabic ? 'رابط الملف غير صالح.' : 'Invalid file URL.');
      }
      window.open(href, '_blank', 'noopener,noreferrer');
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : isArabic
            ? 'تعذر فتح الملف الخاص.'
            : 'Could not open private file.',
      );
    } finally {
      setOpeningFileKey(null);
    }
  };

  const resetUploadForm = () => {
    setUploadUserId(employees[0]?.id ?? '');
    setUploadDocType('NATIONAL_ID_IQAMA');
    setUploadTitle('');
    setUploadDocNumber('');
    setUploadIssuedIso('');
    setUploadExpiryIso('');
    setUploadFile(null);
    setUploadError(null);
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploadError(null);
    if (!uploadUserId) {
      setUploadError(isArabic ? 'يرجى اختيار الموظف.' : 'Please select an employee.');
      return;
    }
    if (!uploadTitle.trim()) {
      setUploadError(isArabic ? 'عنوان المستند مطلوب.' : 'Document title is required.');
      return;
    }
    if (!uploadFile) {
      setUploadError(isArabic ? 'يرجى اختيار ملف (PDF أو صورة).' : 'Please select a PDF or image file.');
      return;
    }
    if (!ALLOWED_TYPES.includes(uploadFile.type)) {
      setUploadError(
        isArabic
          ? 'نوع الملف غير مدعوم. المسموح: PDF, JPG, PNG, WEBP.'
          : 'Unsupported file type. Allowed: PDF, JPG, PNG, WEBP.',
      );
      return;
    }
    if (uploadFile.size <= 0 || uploadFile.size > MAX_BYTES) {
      setUploadError(
        isArabic
          ? 'يجب أن يكون حجم الملف أقل من 10 ميجابايت.'
          : 'File size must be 10 MB or smaller.',
      );
      return;
    }
    if (uploadIssuedIso && uploadExpiryIso && uploadExpiryIso < uploadIssuedIso) {
      setUploadError(
        isArabic
          ? 'تاريخ الانتهاء لا يمكن أن يسبق تاريخ الإصدار.'
          : 'Expiry date cannot precede issued date.',
      );
      return;
    }

    setUploading(true);
    try {
      const presigned = await requestDocumentUploadUrl({
        userId: uploadUserId,
        fileName: uploadFile.name,
        mimeType: uploadFile.type,
        sizeBytes: uploadFile.size,
      });
      await uploadFileToPresignedUrl(
        presigned.uploadUrl,
        uploadFile,
        presigned.requiredHeaders,
      );
      const created = await createAdminDocument({
        userId: uploadUserId,
        documentType: uploadDocType,
        title: uploadTitle.trim(),
        documentNumber: uploadDocNumber.trim() || undefined,
        storageKey: presigned.storageKey,
        fileName: uploadFile.name,
        mimeType: uploadFile.type,
        fileSizeBytes: uploadFile.size,
        issuedDateIso: uploadIssuedIso || undefined,
        expiryDateIso: uploadExpiryIso || undefined,
      });
      onDocumentUploaded?.(created);
      setUploadOpen(false);
      toast.success(
        isArabic
          ? 'تم رفع المستند بأمان إلى الخزنة الخاصة.'
          : 'Document uploaded securely to the private vault.',
      );
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? err.message
          : isArabic
            ? 'فشل رفع المستند.'
            : 'Document upload failed.',
      );
    } finally {
      setUploading(false);
    }
  };
  const selectedClaim = selectedClaimId
    ? (claims.find((claim) => claim.id === selectedClaimId) ?? null)
    : null;
  const selectedDocument = selectedDocumentId
    ? (documents.find((doc) => doc.id === selectedDocumentId) ?? null)
    : null;

  const claimColumns = useMemo<ColumnDef<AdminClaimRecord>[]>(
    () => [
      {
        id: 'employee',
        accessorFn: (row) => row.employee?.fullName || row.userId,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'الموظف' : 'Employee'}
          />
        ),
        meta: { label: isArabic ? 'الموظف' : 'Employee' },
        cell: ({ row }) => (
          <div className="flex items-center gap-2.5 min-w-0">
            <Avatar name={employeeName(row.original)} size="md" />
            <div className="flex flex-col min-w-0">
              <span className="font-semibold text-ink-primary truncate">
                {employeeName(row.original)}
              </span>
              <span className="text-[11px] text-ink-muted tabular-nums truncate">
                {employeeSubline(row.original)}
              </span>
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'category',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'الفئة' : 'Category'}
          />
        ),
        meta: { label: isArabic ? 'الفئة' : 'Category' },
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5 flex-nowrap">
            <Pill className={CATEGORY_PILL_CLASSES[row.original.category]}>
              {formatEnumLabel(row.original.category)}
            </Pill>
            {row.original.isPrivateMedical && (
              <Badge tone="brand" className="rounded-full">
                {isArabic ? 'خاص بالموارد البشرية' : 'DIRECT-TO-HR PRIVATE'}
              </Badge>
            )}
          </div>
        ),
      },
      {
        accessorKey: 'period',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'الفترة' : 'Period'} />
        ),
        meta: {
          label: isArabic ? 'الفترة' : 'Period',
          cellClassName: 'font-mono tabular-nums text-ink-secondary whitespace-nowrap',
        },
        cell: ({ row }) => formatPeriodLabel(row.original.period),
      },
      {
        accessorKey: 'amountSar',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            align="end"
            title={isArabic ? 'المبلغ' : 'Amount'}
          />
        ),
        meta: {
          label: isArabic ? 'المبلغ' : 'Amount',
          headerClassName: 'text-end',
          cellClassName:
            'font-mono font-bold tabular-nums text-ink-primary text-end whitespace-nowrap',
        },
        cell: ({ row }) => formatMoneySar(row.original.amountSar),
      },
      {
        accessorKey: 'status',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'الحالة' : 'Status'} />
        ),
        meta: { label: isArabic ? 'الحالة' : 'Status' },
        cell: ({ row }) => (
          <Pill className={STATUS_PILL_CLASSES[row.original.status]}>
            {formatEnumLabel(row.original.status)}
          </Pill>
        ),
      },
      {
        id: 'details',
        enableSorting: false,
        header: () => (isArabic ? 'التفاصيل' : 'Details'),
        meta: {
          label: isArabic ? 'التفاصيل' : 'Details',
          headerClassName: 'hidden min-[1440px]:table-cell',
          cellClassName: 'hidden min-[1440px]:table-cell max-w-[240px]',
        },
        cell: ({ row }) => (
          <p className="truncate text-ink-secondary" title={row.original.description}>
            {row.original.description}
          </p>
        ),
      },
      {
        id: 'open',
        enableSorting: false,
        enableHiding: false,
        header: () => (
          <span className="sr-only">{isArabic ? 'فتح التفاصيل' : 'Open details'}</span>
        ),
        meta: {
          headerClassName: 'w-8',
          cellClassName: 'w-8 text-end',
          label: isArabic ? 'فتح التفاصيل' : 'Open details',
        },
        cell: () => (
          <ChevronRight
            size={16}
            aria-hidden="true"
            className="inline-block text-ink-muted rtl:rotate-180"
          />
        ),
      },
    ],
    [isArabic],
  );

  const documentColumns = useMemo<ColumnDef<AdminDocumentRecord>[]>(
    () => [
      {
        id: 'employee',
        accessorFn: (row) => row.employee?.fullName || row.userId,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'الموظف' : 'Employee'}
          />
        ),
        meta: { label: isArabic ? 'الموظف' : 'Employee' },
        cell: ({ row }) => (
          <div className="flex items-center gap-2.5 min-w-0">
            <Avatar name={employeeName(row.original)} size="md" />
            <div className="flex flex-col min-w-0">
              <span className="font-semibold text-ink-primary truncate">
                {employeeName(row.original)}
              </span>
              <span className="text-[11px] text-ink-muted tabular-nums truncate">
                {employeeSubline(row.original)}
              </span>
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'documentType',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'نوع المستند' : 'Document Type'}
          />
        ),
        meta: { label: isArabic ? 'نوع المستند' : 'Document Type' },
        cell: ({ row }) => (
          <Pill className={DOCUMENT_TYPE_PILL_CLASSES[row.original.documentType]}>
            {formatEnumLabel(row.original.documentType)}
          </Pill>
        ),
      },
      {
        accessorKey: 'title',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'العنوان / الرقم' : 'Title / Number'}
          />
        ),
        meta: {
          label: isArabic ? 'العنوان / الرقم' : 'Title / Number',
          cellClassName: 'max-w-[260px]',
        },
        cell: ({ row }) => (
          <p
            className="truncate font-semibold text-ink-primary"
            title={
              row.original.documentNumber
                ? `${row.original.title} (${row.original.documentNumber})`
                : row.original.title
            }
          >
            {row.original.title}
            {row.original.documentNumber ? (
              <span className="font-normal text-ink-muted tabular-nums">
                {' '}
                ({row.original.documentNumber})
              </span>
            ) : null}
          </p>
        ),
      },
      {
        accessorKey: 'expiryDateIso',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'تاريخ الانتهاء' : 'Expiry Date'}
          />
        ),
        meta: {
          label: isArabic ? 'تاريخ الانتهاء' : 'Expiry Date',
          headerClassName: 'hidden min-[1440px]:table-cell',
          cellClassName: 'hidden min-[1440px]:table-cell tabular-nums text-ink-secondary whitespace-nowrap',
        },
        cell: ({ row }) => {
          const doc = row.original;
          return (
            <span className="inline-flex items-center gap-1.5">
              <span>
                {doc.expiryDateIso ? formatCompactDate(doc.expiryDateIso, isArabic) : '—'}
              </span>
              {doc.isExpiringSoon && (
                <Badge tone="warning" className="rounded-full">
                  {isArabic
                    ? `متبقي ${doc.daysUntilExpiry} يوم`
                    : `${doc.daysUntilExpiry}d left`}
                </Badge>
              )}
              {doc.isExpired && (
                <Pill className={STATUS_PILL_CLASSES.EXPIRED}>
                  {isArabic ? 'منتهي' : 'EXPIRED'}
                </Pill>
              )}
            </span>
          );
        },
      },
      {
        accessorKey: 'status',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'الحالة' : 'Status'} />
        ),
        meta: { label: isArabic ? 'الحالة' : 'Status' },
        cell: ({ row }) => (
          <Pill className={STATUS_PILL_CLASSES[row.original.status]}>
            {formatEnumLabel(row.original.status)}
          </Pill>
        ),
      },
      {
        id: 'open',
        enableSorting: false,
        enableHiding: false,
        header: () => (
          <span className="sr-only">{isArabic ? 'فتح التفاصيل' : 'Open details'}</span>
        ),
        meta: {
          headerClassName: 'w-8',
          cellClassName: 'w-8 text-end',
          label: isArabic ? 'فتح التفاصيل' : 'Open details',
        },
        cell: () => (
          <ChevronRight
            size={16}
            aria-hidden="true"
            className="inline-block text-ink-muted rtl:rotate-180"
          />
        ),
      },
    ],
    [isArabic],
  );

  return (
    <div className="space-y-6">
      {/* Reimbursement Claims & Allowances Approval Queue */}
      {(part === 'both' || part === 'claims') && (
      <Card>
        <CardHeader
          title={
            isArabic
              ? 'مطالبات التعويضات والبدلات (M11)'
              : 'Reimbursement Claims & Allowances (Medical, Insurance, Petrol, Wi-Fi)'
          }
          subtitle={
            isArabic
              ? 'تتم إضافة المطالبات المعتمدة تلقائياً إلى مسير الرواتب الشهري كبدلات غير خاضعة للضريبة.'
              : 'Approved claims are automatically added to the employee’s period payroll run and payslip.'
          }
          action={
            <Badge tone="info" className="tabular-nums">
              {claims.length} {isArabic ? 'مطالبة' : 'Claims'}
            </Badge>
          }
        />

        <CardContent>
          {claims.length === 0 ? (
            <EmptyState
              icon={<Receipt size={20} />}
              title={
                isArabic
                  ? 'لا توجد مطالبات تعويض مسجلة حالياً.'
                  : 'No reimbursement claims submitted yet.'
              }
            />
          ) : (
            <>
              {/* Mobile compact rows (< md): tap opens the detail drawer */}
              <div className="md:hidden divide-y divide-line/80">
                {claims.map((claim) => (
                  <button
                    key={`mobile-claim-${claim.id}`}
                    type="button"
                    onClick={() => setSelectedClaimId(claim.id)}
                    aria-label={
                      isArabic
                        ? `فتح تفاصيل مطالبة ${employeeName(claim)}`
                        : `Open claim details for ${employeeName(claim)}`
                    }
                    className={cn(
                      'flex w-full items-center gap-2.5 px-1 py-2.5 text-start transition-colors hover:bg-surface-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400',
                      selectedClaimId === claim.id && 'bg-brand-50/70 dark:bg-brand-400/10',
                    )}
                  >
                    <Avatar name={employeeName(claim)} size="md" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-ink-primary">
                          {employeeName(claim)}
                        </span>
                        <Pill className={cn('shrink-0', CATEGORY_PILL_CLASSES[claim.category])}>
                          {formatEnumLabel(claim.category)}
                        </Pill>
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] text-ink-muted tabular-nums">
                        {employeeSubline(claim)} · {formatPeriodLabel(claim.period)} ·{' '}
                        {formatMoneySar(claim.amountSar)}
                      </span>
                      <span className="mt-1 flex flex-wrap items-center gap-1.5">
                        <Pill className={STATUS_PILL_CLASSES[claim.status]}>
                          {formatEnumLabel(claim.status)}
                        </Pill>
                        {claim.isPrivateMedical && (
                          <Badge tone="brand" className="rounded-full">
                            {isArabic ? 'خاص بالموارد البشرية' : 'DIRECT-TO-HR PRIVATE'}
                          </Badge>
                        )}
                      </span>
                    </span>
                    <ChevronRight
                      size={16}
                      aria-hidden="true"
                      className="shrink-0 text-ink-muted rtl:rotate-180"
                    />
                  </button>
                ))}
              </div>

              {/* Desktop Structured Table (md+) */}
              <DataTable
                columns={claimColumns}
                data={claims}
                getRowId={(claim) => claim.id}
                enableColumnVisibility
                pageSize={15}
                isArabic={isArabic}
                containerClassName="hidden md:block"
                tableClassName={cn(compactTableClassName, 'min-w-[680px]')}
                onRowClick={(claim) => setSelectedClaimId(claim.id)}
                rowClassName={(claim) =>
                  selectedClaimId === claim.id ? 'bg-brand-50/70 dark:bg-brand-400/10' : ''
                }
              />
            </>
          )}
        </CardContent>
      </Card>
      )}

      {/* Personal Document Vault & Expiry Verification */}
      {(part === 'both' || part === 'vault') && (
      <Card>
        <CardHeader
          title={
            isArabic
              ? 'خزنة المستندات الشخصية وتتبع انتهاء الصلاحية (M11.5)'
              : 'Personal Document Vault & Expiry Compliance (Iqama, Passport, Insurance)'
          }
          subtitle={
            isArabic
              ? 'تحقق من مستندات الهوية والتأمين الطبي وأرسل تذكيرات انتهاء الصلاحية.'
              : 'Verify employee compliance documents and dispatch automated expiry alerts.'
          }
          action={
            <div className="flex flex-wrap items-center gap-2">
              {employees.length > 0 && (
                <Button
                  variant="primary"
                  size="sm"
                  disabled={busyKey !== null || uploading}
                  onClick={() => {
                    resetUploadForm();
                    setUploadOpen(true);
                  }}
                >
                  <Upload size={14} aria-hidden="true" />
                  <span>{isArabic ? 'رفع مستند' : 'Upload Document'}</span>
                </Button>
              )}
              <Button
                variant="navy"
                size="sm"
                loading={busyKey === 'expiry-reminders'}
                disabled={busyKey !== null || documents.length === 0}
                onClick={() => void onSendExpiryReminders()}
              >
                {isArabic ? 'إرسال تذكيرات الانتهاء (60 يوماً)' : 'Send Expiry Reminders (60d)'}
              </Button>
            </div>
          }
        />

        <CardContent>
          {documents.length === 0 ? (
            <EmptyState
              icon={<FileCheck2 size={20} />}
              title={
                isArabic
                  ? 'لا توجد مستندات مرفوعة في الخزنة بعد.'
                  : 'No personal compliance documents uploaded yet.'
              }
            />
          ) : (
            <>
              {/* Mobile compact rows (< md): tap opens the detail drawer */}
              <div className="md:hidden divide-y divide-line/80">
                {documents.map((doc) => (
                  <button
                    key={`mobile-doc-${doc.id}`}
                    type="button"
                    onClick={() => setSelectedDocumentId(doc.id)}
                    aria-label={
                      isArabic
                        ? `فتح تفاصيل مستند ${employeeName(doc)}`
                        : `Open document details for ${employeeName(doc)}`
                    }
                    className={cn(
                      'flex w-full items-center gap-2.5 px-1 py-2.5 text-start transition-colors hover:bg-surface-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400',
                      selectedDocumentId === doc.id && 'bg-brand-50/70 dark:bg-brand-400/10',
                    )}
                  >
                    <Avatar name={employeeName(doc)} size="md" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-ink-primary">
                          {employeeName(doc)}
                        </span>
                        <Pill
                          className={cn(
                            'shrink-0',
                            DOCUMENT_TYPE_PILL_CLASSES[doc.documentType],
                          )}
                        >
                          {formatEnumLabel(doc.documentType)}
                        </Pill>
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] text-ink-muted tabular-nums">
                        {doc.title}
                        {doc.expiryDateIso
                          ? ` · ${formatCompactDate(doc.expiryDateIso, isArabic)}`
                          : ''}
                      </span>
                      <span className="mt-1 flex flex-wrap items-center gap-1.5">
                        <Pill className={STATUS_PILL_CLASSES[doc.status]}>{formatEnumLabel(doc.status)}</Pill>
                        {doc.isExpiringSoon && (
                          <Badge tone="warning" className="rounded-full">
                            {isArabic
                              ? `متبقي ${doc.daysUntilExpiry} يوم`
                              : `${doc.daysUntilExpiry}d left`}
                          </Badge>
                        )}
                      </span>
                    </span>
                    <ChevronRight
                      size={16}
                      aria-hidden="true"
                      className="shrink-0 text-ink-muted rtl:rotate-180"
                    />
                  </button>
                ))}
              </div>

              {/* Desktop Structured Table (md+) */}
              <DataTable
                columns={documentColumns}
                data={documents}
                getRowId={(doc) => doc.id}
                enableColumnVisibility
                pageSize={15}
                isArabic={isArabic}
                containerClassName="hidden md:block"
                tableClassName={cn(compactTableClassName, 'min-w-[680px]')}
                onRowClick={(doc) => setSelectedDocumentId(doc.id)}
                rowClassName={(doc) =>
                  selectedDocumentId === doc.id ? 'bg-brand-50/70 dark:bg-brand-400/10' : ''
                }
              />
            </>
          )}
        </CardContent>
      </Card>
      )}

      {/* Claim detail drawer (Design C): full details + solid actions */}
      {selectedClaim && (
        <DetailDrawer
          open={true}
          onClose={() => setSelectedClaimId(null)}
          closeLabel={isArabic ? 'إغلاق التفاصيل' : 'Close details'}
          title={
            <span className="flex items-center gap-3">
              <Avatar name={employeeName(selectedClaim)} size="lg" />
              <span className="min-w-0">
                <span className="block truncate">{employeeName(selectedClaim)}</span>
                <span className="block text-xs font-medium text-ink-muted tabular-nums">
                  {employeeSubline(selectedClaim)}
                  {selectedClaim.employee?.jobTitle
                    ? ` · ${selectedClaim.employee.jobTitle}`
                    : ''}
                </span>
              </span>
            </span>
          }
          footer={
            selectedClaim.status === 'PENDING_MANAGER' ||
            selectedClaim.status === 'PENDING_HR' ? (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="success"
                  size="md"
                  className="flex-1 min-w-[120px] font-semibold"
                  loading={busyKey === `claim:${selectedClaim.id}:APPROVED`}
                  disabled={busyKey !== null}
                  onClick={() =>
                    void onDecideClaim(
                      selectedClaim.id,
                      'APPROVED',
                      // H3: Stage 1 approval from the HR console is an
                      // explicit HR override, mirroring leave.
                      selectedClaim.stage === 'STAGE_1_MANAGER'
                        ? true
                        : undefined,
                    )
                  }
                >
                  <Check size={15} strokeWidth={3} aria-hidden="true" />
                  {selectedClaim.stage === 'STAGE_1_MANAGER'
                    ? isArabic
                      ? 'تجاوز واعتماد'
                      : 'HR Override'
                    : isArabic
                      ? 'اعتماد'
                      : 'Approve'}
                </Button>
                <Button
                  variant="danger"
                  size="md"
                  className="flex-1 min-w-[110px] font-semibold"
                  loading={busyKey === `claim:${selectedClaim.id}:REJECTED`}
                  disabled={busyKey !== null}
                  onClick={() => void onDecideClaim(selectedClaim.id, 'REJECTED')}
                >
                  <X size={15} strokeWidth={3} aria-hidden="true" />
                  {isArabic ? 'رفض' : 'Reject'}
                </Button>
              </div>
            ) : undefined
          }
        >
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <Pill className={CATEGORY_PILL_CLASSES[selectedClaim.category]}>
                {formatEnumLabel(selectedClaim.category)}
              </Pill>
              <Pill className={STATUS_PILL_CLASSES[selectedClaim.status]}>
                {formatEnumLabel(selectedClaim.status)}
              </Pill>
              {selectedClaim.isPrivateMedical && (
                <Badge tone="brand" className="rounded-full">
                  {isArabic ? 'خاص بالموارد البشرية' : 'DIRECT-TO-HR PRIVATE'}
                </Badge>
              )}
              {selectedClaim.exceedsCap && (
                <Badge tone="warning" className="rounded-full">
                  {isArabic ? 'يتجاوز الحد' : 'Exceeds cap'}
                </Badge>
              )}
            </div>

            <DetailFieldGrid>
              <DetailField label={isArabic ? 'المبلغ' : 'Amount'}>
                <span className="font-bold tabular-nums">
                  {formatMoneySar(selectedClaim.amountSar)}
                </span>
                {selectedClaim.currency && selectedClaim.currency !== 'SAR' ? (
                  <span className="text-ink-secondary"> · {selectedClaim.currency}</span>
                ) : null}
              </DetailField>
              <DetailField label={isArabic ? 'الفترة' : 'Period'}>
                <span className="tabular-nums">{formatPeriodLabel(selectedClaim.period)}</span>
              </DetailField>
              <DetailField label={isArabic ? 'المرحلة' : 'Stage'}>
                {formatEnumLabel(selectedClaim.stage)}
                {selectedClaim.routedDirectlyToHr
                  ? isArabic
                    ? ' · تحويل مباشر للموارد البشرية'
                    : ' · Direct to HR'
                  : ''}
              </DetailField>
              <DetailField label={isArabic ? 'تاريخ التقديم' : 'Submitted'}>
                <span className="tabular-nums">
                  {formatCompactDate(selectedClaim.createdAt, isArabic)}
                </span>
              </DetailField>
            </DetailFieldGrid>

            {selectedClaim.description && (
              <DetailField label={isArabic ? 'الوصف' : 'Description'}>
                <p className="whitespace-pre-wrap text-ink-secondary">
                  {selectedClaim.description}
                </p>
              </DetailField>
            )}

            <DetailField label={isArabic ? 'الإيصال' : 'Receipt'}>
              {(() => {
                const label =
                  selectedClaim.receiptFileName ||
                  (isArabic ? 'عرض الإيصال' : 'View Receipt');
                if (selectedClaim.isPrivateReceiptStored) {
                  return (
                    <button
                      type="button"
                      disabled={openingFileKey === `claim:${selectedClaim.id}`}
                      onClick={() => void openSignedFile('claim', selectedClaim.id)}
                      className="inline-flex items-center gap-1.5 font-semibold text-brand-600 dark:text-brand-400 hover:underline disabled:opacity-60 cursor-pointer"
                    >
                      <Lock size={14} aria-hidden="true" />
                      <span className="break-all">
                        {openingFileKey === `claim:${selectedClaim.id}`
                          ? isArabic
                            ? 'جاري تجهيز الرابط الآمن...'
                            : 'Preparing secure link...'
                          : label}
                      </span>
                      <span className="text-[11px] font-normal text-ink-muted">
                        ({isArabic ? 'رابط مؤقت 5 د' : '5m signed URL'})
                      </span>
                    </button>
                  );
                }
                const href = safeExternalHref(selectedClaim.receiptUrl);
                return href ? (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-semibold text-brand-600 dark:text-brand-400 hover:underline"
                  >
                    <Paperclip size={14} aria-hidden="true" />
                    <span className="break-all">{label}</span>
                  </a>
                ) : (
                  <span className="text-ink-muted">{label}</span>
                );
              })()}
            </DetailField>

            {selectedClaim.managerComments?.trim() && (
              <DetailField label={isArabic ? 'ملاحظات المدير' : 'Manager note'}>
                <p className="whitespace-pre-wrap text-ink-secondary">
                  {selectedClaim.managerComments}
                </p>
              </DetailField>
            )}
            {selectedClaim.hrComments?.trim() && (
              <DetailField label={isArabic ? 'ملاحظات الموارد البشرية' : 'HR note'}>
                <p className="whitespace-pre-wrap text-ink-secondary">
                  {selectedClaim.hrComments}
                </p>
              </DetailField>
            )}
          </div>
        </DetailDrawer>
      )}

      {/* Document detail drawer (Design C): full details + solid actions */}
      {selectedDocument && (
        <DetailDrawer
          open={true}
          onClose={() => setSelectedDocumentId(null)}
          closeLabel={isArabic ? 'إغلاق التفاصيل' : 'Close details'}
          title={
            <span className="flex items-center gap-3">
              <Avatar name={employeeName(selectedDocument)} size="lg" />
              <span className="min-w-0">
                <span className="block truncate">{employeeName(selectedDocument)}</span>
                <span className="block text-xs font-medium text-ink-muted tabular-nums">
                  {employeeSubline(selectedDocument)}
                  {selectedDocument.employee?.jobTitle
                    ? ` · ${selectedDocument.employee.jobTitle}`
                    : ''}
                </span>
              </span>
            </span>
          }
          footer={
            selectedDocument.status === 'PENDING_VERIFICATION' ? (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="success"
                  size="md"
                  className="flex-1 min-w-[120px] font-semibold"
                  loading={busyKey === `doc:${selectedDocument.id}:VERIFIED`}
                  disabled={busyKey !== null}
                  onClick={() => void onVerifyDocument(selectedDocument.id, 'VERIFIED')}
                >
                  <Check size={15} strokeWidth={3} aria-hidden="true" />
                  {isArabic ? 'توثيق' : 'Verify'}
                </Button>
                <Button
                  variant="danger"
                  size="md"
                  className="flex-1 min-w-[110px] font-semibold"
                  loading={busyKey === `doc:${selectedDocument.id}:REJECTED`}
                  disabled={busyKey !== null}
                  onClick={() => void onVerifyDocument(selectedDocument.id, 'REJECTED')}
                >
                  <X size={15} strokeWidth={3} aria-hidden="true" />
                  {isArabic ? 'رفض' : 'Reject'}
                </Button>
              </div>
            ) : undefined
          }
        >
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <Pill className={DOCUMENT_TYPE_PILL_CLASSES[selectedDocument.documentType]}>
                {formatEnumLabel(selectedDocument.documentType)}
              </Pill>
              <Pill className={STATUS_PILL_CLASSES[selectedDocument.status]}>
                {formatEnumLabel(selectedDocument.status)}
              </Pill>
              {selectedDocument.isExpiringSoon && (
                <Badge tone="warning" className="rounded-full">
                  {isArabic
                    ? `متبقي ${selectedDocument.daysUntilExpiry} يوم`
                    : `${selectedDocument.daysUntilExpiry}d left`}
                </Badge>
              )}
              {selectedDocument.isExpired && (
                <Pill className={STATUS_PILL_CLASSES.EXPIRED}>
                  {isArabic ? 'منتهي' : 'EXPIRED'}
                </Pill>
              )}
            </div>

            <DetailField label={isArabic ? 'العنوان' : 'Title'}>
              <p className="font-semibold">{selectedDocument.title}</p>
            </DetailField>

            <DetailFieldGrid>
              {selectedDocument.documentNumber && (
                <DetailField label={isArabic ? 'رقم المستند' : 'Document number'}>
                  <span className="tabular-nums">{selectedDocument.documentNumber}</span>
                </DetailField>
              )}
              <DetailField label={isArabic ? 'تاريخ الانتهاء' : 'Expiry date'}>
                <span className="tabular-nums">
                  {selectedDocument.expiryDateIso
                    ? formatCompactDate(selectedDocument.expiryDateIso, isArabic)
                    : '—'}
                </span>
                {selectedDocument.daysUntilExpiry !== null &&
                selectedDocument.daysUntilExpiry !== undefined ? (
                  <span className="text-ink-secondary tabular-nums">
                    {' · '}
                    {isArabic
                      ? `متبقي ${selectedDocument.daysUntilExpiry} يوم`
                      : `${selectedDocument.daysUntilExpiry}d left`}
                  </span>
                ) : null}
              </DetailField>
              {selectedDocument.issuedDateIso && (
                <DetailField label={isArabic ? 'تاريخ الإصدار' : 'Issued'}>
                  <span className="tabular-nums">
                    {formatCompactDate(selectedDocument.issuedDateIso, isArabic)}
                  </span>
                </DetailField>
              )}
              <DetailField label={isArabic ? 'تاريخ الرفع' : 'Uploaded'}>
                <span className="tabular-nums">
                  {formatCompactDate(selectedDocument.createdAt, isArabic)}
                </span>
              </DetailField>
            </DetailFieldGrid>

            <DetailField label={isArabic ? 'الملف' : 'File'}>
              {(() => {
                const label =
                  selectedDocument.fileName ||
                  selectedDocument.title ||
                  (isArabic ? 'عرض المستند' : 'View document');
                if (selectedDocument.isPrivateStored) {
                  return (
                    <button
                      type="button"
                      disabled={openingFileKey === `doc:${selectedDocument.id}`}
                      onClick={() => void openSignedFile('doc', selectedDocument.id)}
                      className="inline-flex items-center gap-1.5 font-semibold text-brand-600 dark:text-brand-400 hover:underline disabled:opacity-60 cursor-pointer"
                    >
                      <Lock size={14} aria-hidden="true" />
                      <span className="break-all">
                        {openingFileKey === `doc:${selectedDocument.id}`
                          ? isArabic
                            ? 'جاري تجهيز الرابط الآمن...'
                            : 'Preparing secure link...'
                          : label}
                      </span>
                      <span className="text-[11px] font-normal text-ink-muted">
                        ({isArabic ? 'رابط مؤقت 5 د' : '5m signed URL'})
                      </span>
                    </button>
                  );
                }
                const href = safeExternalHref(selectedDocument.fileUrl);
                return href ? (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-semibold text-brand-600 dark:text-brand-400 hover:underline"
                  >
                    <Paperclip size={14} aria-hidden="true" />
                    <span className="break-all">{label}</span>
                  </a>
                ) : (
                  <span className="text-ink-muted">{label}</span>
                );
              })()}
            </DetailField>

            {selectedDocument.verificationNote?.trim() && (
              <DetailField label={isArabic ? 'ملاحظة التوثيق' : 'Verification note'}>
                <p className="whitespace-pre-wrap text-ink-secondary">
                  {selectedDocument.verificationNote}
                </p>
              </DetailField>
            )}
          </div>
        </DetailDrawer>
      )}

      {/* Upload private document modal (direct presigned PUT to Cloudflare R2 / S3) */}
      <ModalShell
        open={uploadOpen}
        onClose={() => {
          if (!uploading) setUploadOpen(false);
        }}
        title={isArabic ? 'رفع مستند خاص إلى الخزنة' : 'Upload Private Vault Document'}
        subtitle={
          isArabic
            ? 'يُرفع الملف مباشرة إلى تخزين خاص مشفّر (PDF/JPG/PNG/WEBP، حتى 10 ميجابايت).'
            : 'Uploaded directly to private encrypted storage (PDF/JPG/PNG/WEBP, max 10 MB).'
        }
        closeLabel={isArabic ? 'إغلاق' : 'Close'}
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={uploading}
              onClick={() => setUploadOpen(false)}
            >
              {isArabic ? 'إلغاء' : 'Cancel'}
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={uploading}
              disabled={uploading}
              onClick={(e) => void handleUploadSubmit(e)}
            >
              <Upload size={14} aria-hidden="true" />
              <span>{isArabic ? 'رفع وحفظ' : 'Upload & Save'}</span>
            </Button>
          </div>
        }
      >
        <form onSubmit={(e) => void handleUploadSubmit(e)} className="space-y-4">
          {uploadError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300"
            >
              {uploadError}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-ink-secondary mb-1">
              {isArabic ? 'الموظف' : 'Employee'}
            </label>
            <Select
              className="w-full"
              value={uploadUserId}
              onChange={(e) => setUploadUserId(e.target.value)}
              aria-label={isArabic ? 'الموظف' : 'Employee'}
            >
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name} ({emp.employeeId})
                </option>
              ))}
            </Select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">
                {isArabic ? 'نوع المستند' : 'Document Type'}
              </label>
              <Select
                className="w-full"
                value={uploadDocType}
                onChange={(e) =>
                  setUploadDocType(
                    e.target.value as AdminDocumentRecord['documentType'],
                  )
                }
                aria-label={isArabic ? 'نوع المستند' : 'Document Type'}
              >
                <option value="NATIONAL_ID_IQAMA">
                  {isArabic ? 'الهوية الوطنية / الإقامة' : 'National ID / Iqama'}
                </option>
                <option value="PASSPORT">
                  {isArabic ? 'جواز السفر' : 'Passport'}
                </option>
                <option value="MEDICAL_INSURANCE">
                  {isArabic ? 'التأمين الطبي' : 'Medical Insurance'}
                </option>
                <option value="EMPLOYMENT_CONTRACT">
                  {isArabic ? 'عقد العمل' : 'Employment Contract'}
                </option>
              </Select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">
                {isArabic ? 'رقم المستند (اختياري)' : 'Document # (optional)'}
              </label>
              <input
                type="text"
                value={uploadDocNumber}
                onChange={(e) => setUploadDocNumber(e.target.value)}
                placeholder="1033333333"
                className="w-full rounded-xl border border-line bg-surface-subtle px-3 py-2 text-sm text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink-secondary mb-1">
              {isArabic ? 'عنوان المستند' : 'Document Title'}
            </label>
            <input
              type="text"
              required
              value={uploadTitle}
              onChange={(e) => setUploadTitle(e.target.value)}
              placeholder={isArabic ? 'نسخة الإقامة المجددة' : 'Renewed Iqama Card'}
              className="w-full rounded-xl border border-line bg-surface-subtle px-3 py-2 text-sm text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">
                {isArabic ? 'تاريخ الإصدار (اختياري)' : 'Issued Date (optional)'}
              </label>
              <input
                type="date"
                value={uploadIssuedIso}
                onChange={(e) => setUploadIssuedIso(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface-subtle px-3 py-2 text-sm text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">
                {isArabic ? 'تاريخ الانتهاء (اختياري)' : 'Expiry Date (optional)'}
              </label>
              <input
                type="date"
                value={uploadExpiryIso}
                onChange={(e) => setUploadExpiryIso(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface-subtle px-3 py-2 text-sm text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink-secondary mb-1">
              {isArabic ? 'ملف المستند' : 'Document File'}
            </label>
            <input
              type="file"
              accept="application/pdf,image/jpeg,image/png,image/webp"
              onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
              className="w-full rounded-xl border border-dashed border-line bg-surface-subtle px-3 py-2.5 text-xs text-ink-primary file:me-3 file:rounded-lg file:border-0 file:bg-brand-600 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-brand-700"
            />
            {uploadFile && (
              <p className="mt-1 text-[11px] text-ink-muted tabular-nums">
                {uploadFile.name} · {(uploadFile.size / 1024).toFixed(1)} KB
              </p>
            )}
          </div>
        </form>
      </ModalShell>
    </div>
  );
};
