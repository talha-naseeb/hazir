import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  ClipboardCheck,
  FileText,
  KeyRound,
  Loader2,
  MoreHorizontal,
  Pencil,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import type { AdminEmployee } from '../data/mockAdminData';
import {
  fetchAdminDocuments,
  fetchAuditLogs,
  type AdminDocumentRecord,
  type AuditLogItem,
} from '../api/client';
import { getEmployeeChecklist, type ChecklistTask } from '../api/copilotApi';
import { employeeStatusLabel } from '../services/employeeForm';
import { formatEnumLabel } from '../utils/format';
import {
  checklistProgress,
  documentStatusPillClass,
  formatSar,
  grossSalarySar,
  salarySegments,
} from '../utils/employeeDrawer';
import { Avatar } from './ui/Avatar';
import { Badge } from './ui/Badge';
import { Button } from './ui/Button';
import { DetailField, DetailFieldGrid } from './ui/DetailDrawer';
import { DrawerShell } from './ui/DrawerShell';
import { cn } from './ui/cn';

/**
 * Employee Drawer A — premium header + tabs (Talha's pick, 2026-12-31).
 *
 * Navy gradient cover with avatar / status + nationality pills and a
 * quick-stats row, then Profile · Salary · Documents · Activity tabs.
 * Documents/checklist and Activity load lazily from the real APIs
 * (documents/admin filtered to this employee, employee checklist,
 * audit logs filtered to this actor) — honest empty/error states,
 * never fabricated progress. Footer: primary Edit profile, icon
 * actions, and a ⋯ menu holding Deactivate/Reactivate. Every handler
 * is the exact one the previous drawer used; only presentation moved.
 */

type ProfileTab = 'profile' | 'salary' | 'documents' | 'activity';

const TABS: ProfileTab[] = ['profile', 'salary', 'documents', 'activity'];

export interface EmployeeProfileDrawerProps {
  employee: AdminEmployee;
  isArabic: boolean;
  interactionSuspended?: boolean;
  /** Reset-password request in flight for this employee. */
  resettingPassword: boolean;
  /** Any row mutation in flight (disables reset, as before). */
  mutationPending: boolean;
  onClose: () => void;
  onEdit: () => void;
  onEmploymentChange: () => void;
  onChecklist: () => void;
  onResetPassword: () => void;
  onStatusDialog: () => void;
}

type LoadState<T> =
  | { state: 'idle' | 'loading' | 'restricted' }
  | { state: 'error'; message: string }
  | { state: 'ready'; data: T };

export const EmployeeProfileDrawer: React.FC<EmployeeProfileDrawerProps> = ({
  employee,
  isArabic,
  interactionSuspended = false,
  resettingPassword,
  mutationPending,
  onClose,
  onEdit,
  onEmploymentChange,
  onChecklist,
  onResetPassword,
  onStatusDialog,
}) => {
  const [tab, setTab] = useState<ProfileTab>('profile');
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const [documents, setDocuments] = useState<
    LoadState<{ docs: AdminDocumentRecord[]; tasks: ChecklistTask[] }>
  >({ state: 'idle' });
  const [activity, setActivity] = useState<LoadState<AuditLogItem[]>>({
    state: 'idle',
  });
  const documentsRequest = useRef(0);
  const activityRequest = useRef(0);

  // Fresh employee → back to Profile, drop the previous person's data.
  useEffect(() => {
    setTab('profile');
    setMenuOpen(false);
    setDocuments({ state: 'idle' });
    setActivity({ state: 'idle' });
    documentsRequest.current += 1;
    activityRequest.current += 1;
  }, [employee.id]);

  const loadDocuments = useCallback(async () => {
    const request = documentsRequest.current + 1;
    documentsRequest.current = request;
    setDocuments({ state: 'loading' });
    try {
      const [allDocs, tasks] = await Promise.all([
        fetchAdminDocuments(),
        getEmployeeChecklist(employee.id),
      ]);
      if (documentsRequest.current !== request) return;
      setDocuments({
        state: 'ready',
        data: {
          docs: allDocs.filter(
            (doc) => doc.userId === employee.id || doc.employee?.id === employee.id,
          ),
          tasks,
        },
      });
    } catch (cause) {
      if (documentsRequest.current !== request) return;
      setDocuments({
        state: 'error',
        message:
          cause instanceof Error
            ? cause.message
            : isArabic
              ? 'تعذر تحميل المستندات.'
              : 'Unable to load documents.',
      });
    }
  }, [employee.id, isArabic]);

  const loadActivity = useCallback(async () => {
    const request = activityRequest.current + 1;
    activityRequest.current = request;
    setActivity({ state: 'loading' });
    try {
      // Audit search matches actor employeeId/name/email; then filter to
      // this exact actor so a shared name fragment never leaks rows in.
      const page = await fetchAuditLogs({
        page: 1,
        pageSize: 50,
        search: employee.employeeId,
      });
      if (activityRequest.current !== request) return;
      setActivity({
        state: 'ready',
        data: page.items.filter((item) => item.actor?.id === employee.id),
      });
    } catch (cause) {
      if (activityRequest.current !== request) return;
      // Audit logs are platform-owner-only by design; workspace HR
      // admins get a calm restricted notice, not a red error.
      if (
        cause instanceof Error &&
        /privilege|operator|forbidden|not authorized/i.test(cause.message)
      ) {
        setActivity({ state: 'restricted' });
        return;
      }
      setActivity({
        state: 'error',
        message:
          cause instanceof Error
            ? cause.message
            : isArabic
              ? 'تعذر تحميل النشاط.'
              : 'Unable to load activity.',
      });
    }
  }, [employee.id, employee.employeeId, isArabic]);

  useEffect(() => {
    if (tab === 'documents' && documents.state === 'idle') void loadDocuments();
    if (tab === 'activity' && activity.state === 'idle') void loadActivity();
  }, [tab, documents.state, activity.state, loadDocuments, loadActivity]);

  // ⋯ menu: outside click / Esc closes (Esc must not close the drawer).
  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [menuOpen]);

  const tabLabel = (value: ProfileTab): string =>
    value === 'profile'
      ? isArabic
        ? 'الملف'
        : 'Profile'
      : value === 'salary'
        ? isArabic
          ? 'الراتب'
          : 'Salary'
        : value === 'documents'
          ? isArabic
            ? 'المستندات'
            : 'Documents'
          : isArabic
            ? 'النشاط'
            : 'Activity';

  const onTabKeyDown = (event: React.KeyboardEvent, index: number) => {
    const forward = isArabic ? 'ArrowLeft' : 'ArrowRight';
    const backward = isArabic ? 'ArrowRight' : 'ArrowLeft';
    let next: number | null = null;
    if (event.key === forward) next = (index + 1) % TABS.length;
    else if (event.key === backward)
      next = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = TABS.length - 1;
    if (next === null) return;
    event.preventDefault();
    setTab(TABS[next]);
    tabRefs.current[next]?.focus();
  };

  const nationality = employee.isSaudi
    ? isArabic
      ? 'سعودي'
      : 'Saudi citizen'
    : isArabic
      ? 'غير سعودي'
      : 'Non-Saudi';

  const statusPill =
    employee.status === 'ACTIVE'
      ? 'bg-emerald-500 text-white'
      : 'bg-rose-500 text-white';

  const segments = salarySegments(employee);
  const segmentLabel = (key: string): string =>
    key === 'basic'
      ? isArabic
        ? 'الأساسي'
        : 'Basic'
      : key === 'housing'
        ? isArabic
          ? 'السكن'
          : 'Housing'
        : isArabic
          ? 'النقل'
          : 'Transport';
  const segmentBarClass = (key: string): string =>
    key === 'basic'
      ? 'bg-brand-600 dark:bg-sky-400'
      : key === 'housing'
        ? 'bg-sky-400 dark:bg-sky-300'
        : 'bg-sky-200 dark:bg-sky-200/70';

  const salaryBar = (
    <div>
      <div
        className="flex h-2.5 w-full overflow-hidden rounded-full bg-line/60"
        role="img"
        aria-label={
          isArabic
            ? 'توزيع الراتب: الأساسي والسكن والنقل'
            : 'Salary breakdown: basic, housing and transport'
        }
      >
        {segments.map((segment) => (
          <div
            key={segment.key}
            className={segmentBarClass(segment.key)}
            style={{ width: `${segment.percent}%` }}
          />
        ))}
      </div>
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-ink-secondary tabular-nums">
        {segments.map((segment) => (
          <span key={segment.key}>
            {segmentLabel(segment.key)}{' '}
            <span className="font-semibold text-ink-primary">
              {formatSar(segment.amount, isArabic)}
            </span>
          </span>
        ))}
      </div>
    </div>
  );

  const header = (
    <div className="shrink-0">
      <div className="relative overflow-hidden bg-gradient-to-br from-[#144272] via-[#0B2545] to-[#041122] px-5 pb-5 pt-5 text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -end-16 -top-20 h-56 w-56 rounded-full bg-sky-400/20"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 start-24 h-40 w-40 rounded-full bg-sky-300/10"
        />
        <button
          type="button"
          onClick={onClose}
          aria-label={isArabic ? 'إغلاق الملف' : 'Close profile'}
          className="absolute end-3 top-3 z-10 inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl text-white/80 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 cursor-pointer"
        >
          <X size={18} aria-hidden="true" />
        </button>

        <div className="relative flex items-start gap-4 pe-10">
          <Avatar
            name={employee.name}
            size="lg"
            className="h-16 w-16 rounded-2xl bg-gradient-to-br from-sky-100 to-sky-300 text-xl text-brand-800 dark:text-brand-800 ring-2 ring-white/40"
          />
          <div className="min-w-0 pt-0.5">
            <h3 className="truncate text-xl font-bold leading-tight">
              {employee.name}
            </h3>
            <p className="mt-0.5 truncate text-[13px] text-sky-200/90 tabular-nums">
              {employee.jobTitle} · {employee.employeeId}
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold',
                  statusPill,
                )}
              >
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-white" />
                {employeeStatusLabel(employee, isArabic)}
              </span>
              <span className="inline-flex items-center rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-sky-50 ring-1 ring-inset ring-white/25">
                {nationality}
              </span>
              <span className="inline-flex items-center rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-sky-50 ring-1 ring-inset ring-white/25">
                {formatEnumLabel(employee.role)}
              </span>
            </div>
          </div>
        </div>

        <div className="relative mt-5 grid grid-cols-3 gap-2.5">
          {(
            [
              [isArabic ? 'القسم' : 'Department', employee.department],
              [isArabic ? 'الفرع' : 'Branch', employee.branchName],
              [
                isArabic ? 'صافي الراتب' : 'Net salary',
                `${formatSar(Math.round(employee.netSalarySar), isArabic)} ${isArabic ? 'ر.س' : 'SAR'}`,
              ],
            ] as [string, string][]
          ).map(([label, value]) => (
            <div
              key={label}
              className="min-w-0 rounded-2xl bg-white/10 px-3.5 py-3 ring-1 ring-inset ring-white/20 backdrop-blur-sm"
            >
              <p className="truncate text-[10px] font-bold uppercase tracking-widest text-sky-200/80">
                {label}
              </p>
              <p className="mt-1 truncate text-sm font-bold tabular-nums" title={value}>
                {value}
              </p>
            </div>
          ))}
        </div>
      </div>

      <div
        role="tablist"
        aria-label={isArabic ? 'أقسام ملف الموظف' : 'Employee profile sections'}
        className="flex items-center gap-1 border-b border-line bg-surface-card px-3"
      >
        {TABS.map((value, index) => (
          <button
            key={value}
            ref={(node) => {
              tabRefs.current[index] = node;
            }}
            type="button"
            role="tab"
            id={`employee-tab-${value}`}
            aria-selected={tab === value}
            aria-controls={`employee-panel-${value}`}
            tabIndex={tab === value ? 0 : -1}
            onClick={() => setTab(value)}
            onKeyDown={(event) => onTabKeyDown(event, index)}
            className={cn(
              'relative px-3 py-3 text-[13px] font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400 rounded-t-lg',
              tab === value
                ? 'text-brand-700 dark:text-sky-300'
                : 'text-ink-muted hover:text-ink-primary',
            )}
          >
            {tabLabel(value)}
            {tab === value && (
              <span
                aria-hidden="true"
                className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-brand-600 dark:bg-sky-400"
              />
            )}
          </button>
        ))}
      </div>
    </div>
  );

  const profilePanel = (
    <div className="space-y-5">
      <DetailFieldGrid>
        <DetailField label={isArabic ? 'المدير المباشر' : 'Reporting manager'}>
          <span className="font-semibold">{employee.managerName ?? '—'}</span>
        </DetailField>
        <DetailField
          label={
            employee.isSaudi
              ? isArabic
                ? 'رقم الهوية الوطنية'
                : 'National ID'
              : isArabic
                ? 'رقم الإقامة'
                : 'Iqama number'
          }
        >
          <span className="font-semibold tabular-nums">
            {employee.nationalOrIqamaId}
          </span>
        </DetailField>
        <DetailField label={isArabic ? 'الجنسية' : 'Nationality'}>
          <span className="font-semibold">{nationality}</span>
        </DetailField>
        <DetailField label={isArabic ? 'الرقم الوظيفي' : 'Employee code'}>
          <span className="font-semibold tabular-nums">{employee.employeeId}</span>
        </DetailField>
        <DetailField label={isArabic ? 'البريد الإلكتروني' : 'Email'}>
          <span className="break-all font-semibold">{employee.email}</span>
        </DetailField>
        <DetailField label={isArabic ? 'الهاتف' : 'Phone'}>
          <span className="font-semibold tabular-nums">{employee.phone}</span>
        </DetailField>
        <DetailField label={isArabic ? 'المسمى الوظيفي' : 'Job title'}>
          <span className="font-semibold">{employee.jobTitle}</span>
        </DetailField>
        <DetailField label={isArabic ? 'العمل عن بُعد' : 'Remote work'}>
          <span className="font-semibold">
            {employee.isRemoteAllowed
              ? isArabic
                ? 'مسموح'
                : 'Allowed'
              : isArabic
                ? 'غير مسموح'
                : 'Not allowed'}
          </span>
        </DetailField>
      </DetailFieldGrid>

      <section className="rounded-2xl border border-line bg-surface-subtle/50 p-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h4 className="text-sm font-bold text-ink-primary">
            {isArabic ? 'ملخص الراتب' : 'Salary summary'}
          </h4>
          <span className="text-[11px] font-medium text-ink-muted">
            {isArabic ? 'ر.س / شهرياً' : 'SAR / month'}
          </span>
        </div>
        {salaryBar}
        <dl className="mt-4 space-y-2 border-t border-dashed border-line pt-3 text-[13px]">
          <div className="flex items-center justify-between gap-4">
            <dt className="text-ink-secondary">
              {isArabic ? 'خصم التأمينات (الموظف)' : 'GOSI (employee)'}
            </dt>
            <dd className="font-semibold tabular-nums text-rose-600 dark:text-rose-400">
              −{formatSar(employee.gosiEmployeeDeductionSar, isArabic)}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-4">
            <dt className="font-bold text-ink-primary">
              {isArabic ? 'صافي الراتب' : 'Net salary'}
            </dt>
            <dd className="text-base font-bold tabular-nums text-brand-700 dark:text-sky-300">
              {formatSar(employee.netSalarySar, isArabic)}
            </dd>
          </div>
        </dl>
      </section>

      <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
        <button
          type="button"
          onClick={() => setTab('documents')}
          className="rounded-2xl border border-line bg-surface-card p-4 text-start transition-colors hover:bg-surface-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400 cursor-pointer"
        >
          <span className="flex items-center gap-2 text-sm font-bold text-ink-primary">
            <FileText size={15} aria-hidden="true" className="text-brand-600 dark:text-sky-400" />
            {isArabic ? 'المستندات' : 'Documents'}
          </span>
          <span className="mt-1 block text-xs text-ink-muted">
            {isArabic
              ? 'العقد · الهوية/الإقامة · الشهادات'
              : 'Contract · Iqama · Certificates'}
          </span>
        </button>
        <button
          type="button"
          onClick={onChecklist}
          className="rounded-2xl border border-line bg-surface-card p-4 text-start transition-colors hover:bg-surface-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400 cursor-pointer"
        >
          <span className="flex items-center gap-2 text-sm font-bold text-ink-primary">
            <ClipboardCheck size={15} aria-hidden="true" className="text-emerald-600 dark:text-emerald-400" />
            {isArabic ? 'قائمة المهام' : 'Onboarding checklist'}
          </span>
          <span className="mt-1 block text-xs text-ink-muted">
            {isArabic ? 'مهام التأهيل والمغادرة' : 'Onboarding / offboarding tasks'}
          </span>
        </button>
      </div>
    </div>
  );

  const salaryPanel = (
    <div className="space-y-5">
      <section className="rounded-2xl border border-line bg-surface-subtle/50 p-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h4 className="text-sm font-bold text-ink-primary">
            {isArabic ? 'توزيع الراتب' : 'Salary breakdown'}
          </h4>
          <span className="text-[11px] font-medium text-ink-muted">
            {isArabic ? 'ر.س / شهرياً' : 'SAR / month'}
          </span>
        </div>
        {salaryBar}
      </section>

      <dl className="divide-y divide-line rounded-2xl border border-line">
        {(
          [
            [
              isArabic ? 'الراتب الأساسي' : 'Basic salary',
              formatSar(employee.basicSalarySar, isArabic),
              '',
            ],
            [
              isArabic ? 'بدل السكن' : 'Housing allowance',
              formatSar(employee.housingAllowanceSar, isArabic),
              '',
            ],
            [
              isArabic ? 'بدل النقل' : 'Transport allowance',
              formatSar(employee.transportAllowanceSar, isArabic),
              '',
            ],
            [
              isArabic ? 'الإجمالي' : 'Gross salary',
              formatSar(grossSalarySar(employee), isArabic),
              'font-bold',
            ],
            [
              isArabic ? 'خصم التأمينات (الموظف)' : 'GOSI deduction (employee)',
              `−${formatSar(employee.gosiEmployeeDeductionSar, isArabic)}`,
              'text-rose-600 dark:text-rose-400',
            ],
            [
              isArabic
                ? 'مساهمة التأمينات (صاحب العمل)'
                : 'GOSI contribution (employer)',
              formatSar(employee.gosiEmployerContributionSar, isArabic),
              'text-ink-secondary',
            ],
          ] as [string, string, string][]
        ).map(([label, value, valueClass]) => (
          <div
            key={label}
            className="flex items-center justify-between gap-4 px-4 py-3"
          >
            <dt className="text-[13px] font-medium text-ink-secondary">{label}</dt>
            <dd
              className={cn(
                'text-sm font-semibold tabular-nums text-ink-primary',
                valueClass,
              )}
            >
              {value}
            </dd>
          </div>
        ))}
      </dl>

      <div className="flex items-center justify-between gap-4 rounded-2xl bg-gradient-to-br from-[#144272] to-[#0B2545] px-4 py-4 text-white">
        <span className="text-sm font-bold">
          {isArabic ? 'صافي الراتب' : 'Net salary'}
        </span>
        <span className="text-lg font-bold tabular-nums">
          {formatSar(employee.netSalarySar, isArabic)}{' '}
          <span className="text-xs font-semibold text-sky-200">
            {isArabic ? 'ر.س' : 'SAR'}
          </span>
        </span>
      </div>
      <p className="text-[11px] leading-relaxed text-ink-muted">
        {isArabic
          ? 'مساهمة صاحب العمل في التأمينات لا تُخصم من راتب الموظف.'
          : 'The employer GOSI contribution is not deducted from the employee’s pay.'}
      </p>
    </div>
  );

  const documentTypeLabel = (doc: AdminDocumentRecord): string =>
    doc.documentType === 'NATIONAL_ID_IQAMA'
      ? isArabic
        ? 'الهوية / الإقامة'
        : 'National ID / Iqama'
      : doc.documentType === 'PASSPORT'
        ? isArabic
          ? 'جواز السفر'
          : 'Passport'
        : doc.documentType === 'MEDICAL_INSURANCE'
          ? isArabic
            ? 'التأمين الطبي'
            : 'Medical insurance'
          : isArabic
            ? 'عقد العمل'
            : 'Employment contract';

  const documentStatusLabel = (doc: AdminDocumentRecord): string =>
    doc.status === 'VERIFIED'
      ? isArabic
        ? 'موثّق'
        : 'Verified'
      : doc.status === 'PENDING_VERIFICATION'
        ? isArabic
          ? 'بانتظار التوثيق'
          : 'Pending verification'
        : doc.status === 'REJECTED'
          ? isArabic
            ? 'مرفوض'
            : 'Rejected'
          : isArabic
            ? 'منتهي'
            : 'Expired';

  const loadingRow = (label: string) => (
    <p className="flex items-center gap-2 py-6 text-[13px] text-ink-muted">
      <Loader2 size={15} aria-hidden="true" className="motion-safe:animate-spin" />
      {label}
    </p>
  );

  const errorRow = (message: string, retry: () => void) => (
    <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4">
      <p className="text-[13px] font-medium text-rose-700 dark:text-rose-300">
        {message}
      </p>
      <Button variant="outline" size="sm" className="mt-3" onClick={retry}>
        {isArabic ? 'إعادة المحاولة' : 'Retry'}
      </Button>
    </div>
  );

  const documentsPanel = () => {
    if (documents.state === 'idle' || documents.state === 'loading') {
      return loadingRow(isArabic ? 'جاري تحميل المستندات...' : 'Loading documents...');
    }
    if (documents.state === 'error') {
      return errorRow(documents.message, () => void loadDocuments());
    }
    if (documents.state !== 'ready') {
      return loadingRow(isArabic ? 'جاري تحميل المستندات...' : 'Loading documents...');
    }
    const { docs, tasks } = documents.data;
    const progress = checklistProgress(tasks);
    return (
      <div className="space-y-5">
        <section>
          <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-ink-muted">
            {isArabic ? 'المستندات' : 'Documents'}
          </h4>
          {docs.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-line px-4 py-6 text-center text-[13px] text-ink-muted">
              {isArabic
                ? 'لا توجد مستندات مسجلة لهذا الموظف بعد.'
                : 'No documents on file for this employee yet.'}
            </p>
          ) : (
            <ul className="divide-y divide-line rounded-2xl border border-line">
              {docs.map((doc) => (
                <li key={doc.id} className="flex items-start gap-3 px-4 py-3">
                  <FileText
                    size={16}
                    aria-hidden="true"
                    className="mt-0.5 shrink-0 text-brand-600 dark:text-sky-400"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-semibold text-ink-primary">
                      {doc.title || documentTypeLabel(doc)}
                    </p>
                    <p className="mt-0.5 text-xs text-ink-muted tabular-nums">
                      {documentTypeLabel(doc)}
                      {doc.documentNumber ? ` · ${doc.documentNumber}` : ''}
                      {doc.expiryDateIso
                        ? ` · ${isArabic ? 'ينتهي' : 'Expires'} ${doc.expiryDateIso.slice(0, 10)}`
                        : ''}
                    </p>
                  </div>
                  <Badge
                    className={`shrink-0 rounded-full font-semibold ${documentStatusPillClass(doc.status)}`}
                  >
                    {documentStatusLabel(doc)}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <div className="mb-2 flex items-center justify-between gap-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-ink-muted">
              {isArabic ? 'قائمة المهام' : 'Checklist'}
            </h4>
            <button
              type="button"
              onClick={onChecklist}
              className="text-xs font-semibold text-brand-700 hover:underline dark:text-sky-300 cursor-pointer"
            >
              {isArabic ? 'فتح القائمة' : 'Open checklist'}
            </button>
          </div>
          {progress === null ? (
            <p className="rounded-2xl border border-dashed border-line px-4 py-6 text-center text-[13px] text-ink-muted">
              {isArabic ? 'لا توجد مهام مسجلة.' : 'No checklist tasks found.'}
            </p>
          ) : (
            <div className="rounded-2xl border border-line p-4">
              <div className="flex items-center justify-between gap-3 text-[13px]">
                <span className="font-semibold text-ink-primary tabular-nums">
                  {progress.done}/{progress.total}{' '}
                  {isArabic ? 'مكتملة' : 'complete'}
                </span>
                <span className="font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                  {progress.percent}%
                </span>
              </div>
              <div
                className="mt-2.5 h-2 overflow-hidden rounded-full bg-line/60"
                role="progressbar"
                aria-valuenow={progress.percent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={isArabic ? 'تقدم قائمة المهام' : 'Checklist progress'}
              >
                <div
                  className="h-full rounded-full bg-emerald-500 transition-[width] duration-500"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
              <ul className="mt-3 space-y-1.5">
                {tasks.map((task) => (
                  <li
                    key={task.id}
                    className="flex items-center justify-between gap-3 text-[13px]"
                  >
                    <span
                      className={
                        task.status === 'DONE'
                          ? 'text-ink-muted line-through'
                          : 'font-medium text-ink-primary'
                      }
                    >
                      {task.title}
                    </span>
                    <Badge
                      tone={task.flow === 'OFFBOARDING' ? 'warning' : 'info'}
                      className="shrink-0"
                    >
                      {formatEnumLabel(task.flow)}
                    </Badge>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>
    );
  };

  const activityPanel = () => {
    if (activity.state === 'idle' || activity.state === 'loading') {
      return loadingRow(isArabic ? 'جاري تحميل النشاط...' : 'Loading activity...');
    }
    if (activity.state === 'error') {
      return errorRow(activity.message, () => void loadActivity());
    }
    if (activity.state === 'restricted') {
      return (
        <p className="rounded-2xl border border-dashed border-line px-4 py-6 text-center text-[13px] text-ink-muted">
          {isArabic
            ? 'سجل النشاط متاح لمشغّل المنصة فقط.'
            : 'Activity history is available to the platform operator only.'}
        </p>
      );
    }
    if (activity.state !== 'ready') {
      return loadingRow(isArabic ? 'جاري تحميل النشاط...' : 'Loading activity...');
    }
    if (activity.data.length === 0) {
      return (
        <p className="rounded-2xl border border-dashed border-line px-4 py-6 text-center text-[13px] text-ink-muted">
          {isArabic
            ? 'لا يوجد نشاط مسجل لهذا الموظف بعد.'
            : 'No recorded activity for this employee yet.'}
        </p>
      );
    }
    return (
      <div>
        <p className="mb-3 text-[11px] font-medium text-ink-muted">
          {isArabic
            ? 'إجراءات مسجلة في سجل التدقيق بواسطة هذا الموظف.'
            : 'Audit-logged actions performed by this employee.'}
        </p>
        <ul className="relative space-y-4 ps-5">
          <span
            aria-hidden="true"
            className="absolute bottom-1 start-[5px] top-1 w-px bg-line"
          />
          {activity.data.map((item) => (
            <li key={item.id} className="relative">
              <span
                aria-hidden="true"
                className="absolute -start-5 top-1.5 h-[11px] w-[11px] rounded-full border-2 border-surface-card bg-brand-500 dark:bg-sky-400"
              />
              <p className="text-[13px] font-semibold text-ink-primary">
                {formatEnumLabel(item.action)}
                <span className="ms-2 text-xs font-medium text-ink-muted">
                  {formatEnumLabel(item.resource)}
                </span>
              </p>
              <p className="mt-0.5 text-xs text-ink-muted tabular-nums">
                {new Date(item.createdAt).toLocaleString(
                  isArabic ? 'ar-SA' : 'en-GB',
                  { dateStyle: 'medium', timeStyle: 'short' },
                )}
              </p>
            </li>
          ))}
        </ul>
      </div>
    );
  };

  const inactive = employee.status === 'INACTIVE';

  const footer = (
    <div className="flex items-center gap-2">
      <Button
        variant="primary"
        size="lg"
        className="min-w-0 flex-1 font-semibold"
        onClick={onEdit}
      >
        <Pencil size={15} aria-hidden="true" />
        {isArabic ? 'تعديل الملف' : 'Edit profile'}
      </Button>
      <Button
        variant="outline"
        size="lg"
        className="w-[46px] px-0"
        title={isArabic ? 'تغيير التوظيف' : 'Employment change'}
        aria-label={isArabic ? 'تغيير التوظيف' : 'Employment change'}
        onClick={onEmploymentChange}
      >
        <ArrowRightLeft size={16} aria-hidden="true" />
      </Button>
      <Button
        variant="outline"
        size="lg"
        className="w-[46px] px-0"
        title={isArabic ? 'قائمة المهام' : 'Onboarding / Offboarding Checklist'}
        aria-label={isArabic ? 'قائمة المهام' : 'Checklist'}
        onClick={onChecklist}
      >
        <ClipboardCheck size={16} aria-hidden="true" />
      </Button>
      <Button
        variant="outline"
        size="lg"
        className="w-[46px] px-0"
        title={isArabic ? 'إعادة تعيين كلمة المرور' : 'Reset password'}
        aria-label={isArabic ? 'إعادة تعيين كلمة المرور' : 'Reset password'}
        loading={resettingPassword}
        disabled={mutationPending}
        onClick={onResetPassword}
      >
        {!resettingPassword && <KeyRound size={16} aria-hidden="true" />}
      </Button>
      <div ref={menuRef} className="relative shrink-0">
        <Button
          variant="outline"
          size="lg"
          className="w-[46px] px-0"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-label={isArabic ? 'إجراءات إضافية' : 'More actions'}
          title={isArabic ? 'إجراءات إضافية' : 'More actions'}
          onClick={() => setMenuOpen((open) => !open)}
        >
          <MoreHorizontal size={18} aria-hidden="true" />
        </Button>
        {menuOpen && (
          <div
            role="menu"
            className="absolute bottom-[calc(100%+8px)] end-0 z-10 w-56 overflow-hidden rounded-2xl border border-line bg-surface-card p-1.5 shadow-2xl motion-safe:animate-fadeIn"
          >
            <button
              type="button"
              role="menuitem"
              className={cn(
                'flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-start text-[13px] font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400',
                inactive
                  ? 'text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-300'
                  : 'text-rose-700 hover:bg-rose-500/10 dark:text-rose-300',
              )}
              aria-label={
                inactive
                  ? isArabic
                    ? `إعادة تنشيط ${employee.name}`
                    : `Reactivate ${employee.name}`
                  : isArabic
                    ? `إلغاء تنشيط ${employee.name}`
                    : `Deactivate ${employee.name}`
              }
              onClick={() => {
                setMenuOpen(false);
                onStatusDialog();
              }}
            >
              {inactive ? (
                <UserCheck size={15} aria-hidden="true" />
              ) : (
                <UserX size={15} aria-hidden="true" />
              )}
              {inactive
                ? isArabic
                  ? 'إعادة التنشيط'
                  : 'Reactivate'
                : isArabic
                  ? 'إلغاء التنشيط'
                  : 'Deactivate'}
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <DrawerShell
      open={true}
      onClose={onClose}
      title={employee.name}
      header={header}
      footer={footer}
      widthClass="max-w-xl"
      interactionSuspended={interactionSuspended}
      closeLabel={isArabic ? 'إغلاق الملف' : 'Close profile'}
    >
      <div
        role="tabpanel"
        id={`employee-panel-${tab}`}
        aria-labelledby={`employee-tab-${tab}`}
      >
        {tab === 'profile' && profilePanel}
        {tab === 'salary' && salaryPanel}
        {tab === 'documents' && documentsPanel()}
        {tab === 'activity' && activityPanel()}
      </div>
    </DrawerShell>
  );
};
