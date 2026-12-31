import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import {
  Building2,
  Check,
  ChevronRight,
  Copy,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { AdminWorkspaceSummary, UserSession } from '../api/adminSession';
import { ApiError } from '../api/client';
import {
  createPlatformWorkspace,
  fetchPlatformWorkspaces,
  PlatformCreateWorkspaceResult,
  PlatformWorkspaceRecord,
  PlatformWorkspaceStatus,
  updatePlatformWorkspace,
} from '../api/workspacesApi';
import { Badge, BadgeTone } from './ui/Badge';
import { Button } from './ui/Button';
import { Card, CardContent } from './ui/Card';
import { FormField, inputClassName, Select } from './ui/FormControls';
import { PageHeader } from './ui/PageHeader';
import { EmptyState, StateNotice } from './ui/StateNotice';
import { Avatar } from './ui/Avatar';
import { DataTable, DataTableColumnHeader, compactTableClassName } from './ui/DataTable';
import { DetailDrawer, DetailField, DetailFieldGrid } from './ui/DetailDrawer';
import { isFormDirty } from '../utils/dirtyForm';
import { formatCompactDate } from '../utils/compactDate';
import { formatEnumLabel } from '../utils/format';
import { cn } from './ui/cn';
import { useToast } from './ui/ToastProvider';
import { PLAN_LABELS, PLANS } from './workspaces/planLabels';

interface PlatformWorkspacesViewProps {
  isArabic: boolean;
  session: UserSession;
}

const STATUSES: PlatformWorkspaceStatus[] = ['ACTIVE', 'SUSPENDED', 'ARCHIVED'];

const BUSINESS_PLANS = PLANS.filter((p) => p.startsWith('BUSINESS') || p === 'ENTERPRISE');
const WIZARD_STEPS = [
  { en: 'Business', ar: 'الشركة' },
  { en: 'Owner account', ar: 'حساب المالك' },
  { en: 'Plan & seats', ar: 'الخطة والمقاعد' },
  { en: 'Review', ar: 'المراجعة' },
] as const;

/** Plan facts mirror the backend entitlements (getEntitlementsForPlan). */
const PLAN_META: Record<
  string,
  { defaultSeats: number; featuresEn: string[]; featuresAr: string[] }
> = {
  BUSINESS_STARTER: {
    defaultSeats: 10,
    featuresEn: ['Team approvals'],
    featuresAr: ['اعتمادات الفريق'],
  },
  BUSINESS_GROWTH: {
    defaultSeats: 50,
    featuresEn: ['Payroll & WPS', 'SSO sign-in', 'Audit log', 'API access'],
    featuresAr: ['الرواتب وWPS', 'الدخول الموحد SSO', 'سجل التدقيق', 'وصول API'],
  },
  ENTERPRISE: {
    defaultSeats: 10000,
    featuresEn: ['Everything in Growth', 'Directory sync', 'Custom branding'],
    featuresAr: ['كل مزايا النمو', 'مزامنة الدليل', 'هوية بصرية مخصصة'],
  },
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function tenantStatusTone(status: PlatformWorkspaceStatus): BadgeTone {
  if (status === 'ACTIVE') return 'success';
  if (status === 'SUSPENDED') return 'danger';
  return 'neutral';
}

/** Distinct-color status pill: ACTIVE emerald, SUSPENDED rose, ARCHIVED violet. */
function TenantStatusPill({ status }: { status: PlatformWorkspaceStatus }) {
  if (status === 'ARCHIVED') {
    return (
      <span className="inline-flex items-center rounded-full bg-violet-500/15 px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-violet-700 dark:text-violet-300">
        {formatEnumLabel(status)}
      </span>
    );
  }
  return (
    <Badge tone={tenantStatusTone(status)} className="rounded-full">
      {formatEnumLabel(status)}
    </Badge>
  );
}

/** Distinct-color plan pill per tier (light + dark). */
function PlanPill({ planCode }: { planCode: AdminWorkspaceSummary['planCode'] }) {
  const tone =
    planCode === 'ENTERPRISE'
      ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300'
      : planCode === 'BUSINESS_GROWTH'
        ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
        : planCode === 'BUSINESS_STARTER'
          ? 'bg-teal-500/15 text-teal-700 dark:text-teal-300'
          : planCode === 'INDIVIDUAL_PRO'
            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
            : 'bg-surface-subtle text-ink-secondary';
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap',
        tone,
      )}
    >
      {PLAN_LABELS[planCode] || planCode}
    </span>
  );
}

/**
 * Hazir operator control plane for managing client tenants, plans, seat limits, and status.
 */
export const PlatformWorkspacesView: React.FC<PlatformWorkspacesViewProps> = ({
  isArabic,
  session,
}) => {
  const [tenants, setTenants] = useState<PlatformWorkspaceRecord[]>([]);
  const [drafts, setDrafts] = useState<
    Record<string, { planCode: AdminWorkspaceSummary['planCode']; seatsPurchased: string }>
  >({});
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<PlatformWorkspaceStatus | ''>('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<'save' | 'toggle' | null>(null);
  const busyRef = useRef(false);
  const creatingRef = useRef(false);
  const [loadError, setLoadError] = useState<{ text: string } | null>(null);
  const [createForm, setCreateForm] = useState({
    name: '',
    nameAr: '',
    ownerEmail: '',
    ownerName: '',
    planCode: 'BUSINESS_STARTER' as AdminWorkspaceSummary['planCode'],
    seatsPurchased: '',
  });
  const [creating, setCreating] = useState(false);
  const [wizardStep, setWizardStep] = useState(0);
  const [createdResult, setCreatedResult] = useState<PlatformCreateWorkspaceResult | null>(null);
  const [passwordCopied, setPasswordCopied] = useState(false);
  // Design A+C: tenant row click opens the detail drawer; plan/seats editing
  // and Save / Suspend-Activate live there, not in table rows. The onboarding
  // wizard above is a form and stays inline (form-like exception).
  const [selectedTenantId, setSelectedTenantId] = useState<string | null>(null);
  const [passwordCopyError, setPasswordCopyError] = useState(false);
  const nameFieldId = useId();
  const nameArFieldId = useId();
  const ownerEmailFieldId = useId();
  const ownerNameFieldId = useId();
  const seatsFieldId = useId();
  const toast = useToast();
  // Action outcomes float as toasts; only the loader failure stays inline in the
  // section it affects.
  const notifyAction = useCallback(
    (next: { type: 'ok' | 'err'; text: string } | null) => {
      if (next) toast.notify(next.text, next.type === 'ok' ? 'success' : 'error');
    },
    [toast],
  );
  const tenantsSeqRef = useRef(0);

  const loadTenants = useCallback(async () => {
    const seq = ++tenantsSeqRef.current;
    if (!session.user.isPlatformAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const list = await fetchPlatformWorkspaces(search, statusFilter);
      if (tenantsSeqRef.current !== seq) return;
      setTenants(list);
      const nextDrafts: Record<
        string,
        { planCode: AdminWorkspaceSummary['planCode']; seatsPurchased: string }
      > = {};
      for (const t of list) {
        nextDrafts[t.id] = {
          planCode: t.planCode,
          seatsPurchased: String(t.seats.seatsPurchased),
        };
      }
      setDrafts(nextDrafts);
    } catch (error) {
      if (tenantsSeqRef.current !== seq) return;
      setLoadError({
        text: error instanceof ApiError ? error.message : 'Unable to load platform tenants.',
      });
    } finally {
      if (tenantsSeqRef.current === seq) {
        setLoading(false);
      }
    }
  }, [search, statusFilter, session.user.isPlatformAdmin]);

  useEffect(() => {
    void loadTenants();
  }, [loadTenants]);

  if (!session.user.isPlatformAdmin) {
    return (
      <StateNotice tone="error">
        {isArabic
          ? 'صلاحيات مشغل المنصة مطلوبة للوصول إلى هذه الصفحة.'
          : 'Platform operator privileges are required to access tenant management.'}
      </StateNotice>
    );
  }

  const handleSave = async (tenant: PlatformWorkspaceRecord) => {
    const draft = drafts[tenant.id];
    if (!draft || busyRef.current) return;
    busyRef.current = true;
    setBusyId(tenant.id);
    setBusyAction('save');
    try {
      const parsedSeats = Number(draft.seatsPurchased);
      await updatePlatformWorkspace(tenant.id, {
        planCode: draft.planCode,
        ...(Number.isFinite(parsedSeats) && parsedSeats > 0 ? { seatsPurchased: parsedSeats } : {}),
      });
      notifyAction({
        type: 'ok',
        text: isArabic ? `تم تحديث ${tenant.name}.` : `Updated plan & seats for ${tenant.name}.`,
      });
      await loadTenants();
    } catch (error) {
      notifyAction({
        type: 'err',
        text: error instanceof ApiError ? error.message : 'Failed to update tenant.',
      });
    } finally {
      busyRef.current = false;
      setBusyId(null);
      setBusyAction(null);
    }
  };

  const handleTrialUpdate = async (
    tenant: PlatformWorkspaceRecord,
    action: 'extend15' | 'activate',
  ) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusyId(tenant.id);
    setBusyAction('save');
    try {
      await updatePlatformWorkspace(
        tenant.id,
        action === 'extend15'
          ? { extendTrialDays: 15 }
          : { subscriptionStatus: 'ACTIVE', status: 'ACTIVE' },
      );
      notifyAction({
        type: 'ok',
        text:
          action === 'extend15'
            ? isArabic
              ? `تم تمديد الفترة التجريبية لـ ${tenant.name} لمدة 15 يوماً.`
              : `Extended trial for ${tenant.name} by 15 days.`
            : isArabic
              ? `تم تفعيل الاشتراك المدفوع لـ ${tenant.name}.`
              : `Activated paid subscription for ${tenant.name}.`,
      });
      await loadTenants();
    } catch (error) {
      notifyAction({
        type: 'err',
        text: error instanceof ApiError ? error.message : 'Unable to update subscription.',
      });
    } finally {
      busyRef.current = false;
      setBusyId(null);
      setBusyAction(null);
    }
  };

  const handleToggleStatus = async (tenant: PlatformWorkspaceRecord) => {
    if (busyRef.current) return;
    const nextStatus: PlatformWorkspaceStatus =
      tenant.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    busyRef.current = true;
    setBusyId(tenant.id);
    setBusyAction('toggle');
    try {
      await updatePlatformWorkspace(tenant.id, { status: nextStatus });
      notifyAction({
        type: 'ok',
        text: isArabic
          ? `تم تغيير حالة ${tenant.name} إلى ${nextStatus}.`
          : `${tenant.name} is now ${nextStatus}.`,
      });
      await loadTenants();
    } catch (error) {
      notifyAction({
        type: 'err',
        text: error instanceof ApiError ? error.message : 'Unable to change workspace status.',
      });
    } finally {
      busyRef.current = false;
      setBusyId(null);
      setBusyAction(null);
    }
  };

  const handleCreate = async () => {
    if (creatingRef.current) return;
    if (!createForm.name.trim() || !createForm.ownerEmail.trim()) {
      notifyAction({
        type: 'err',
        text: isArabic
          ? 'اسم الشركة وبريد مسؤول العميل مطلوبان.'
          : 'Business name and client admin email are required.',
      });
      return;
    }
    creatingRef.current = true;
    setCreating(true);
    try {
      const parsedSeats = Number(createForm.seatsPurchased);
      const result = await createPlatformWorkspace({
        name: createForm.name.trim(),
        ...(createForm.nameAr.trim() ? { nameAr: createForm.nameAr.trim() } : {}),
        ownerEmail: createForm.ownerEmail.trim(),
        ...(createForm.ownerName.trim() ? { ownerName: createForm.ownerName.trim() } : {}),
        planCode: createForm.planCode,
        ...(Number.isFinite(parsedSeats) && parsedSeats > 0
          ? { seatsPurchased: parsedSeats }
          : {}),
      });
      notifyAction({
        type: 'ok',
        text: isArabic
          ? `تم إنشاء ${result.workspace.name} وتعيين ${result.owner.email} مالكاً.`
          : `Created ${result.workspace.name} — ${result.owner.email} is the owner.`,
      });
      setCreatedResult(result);
      setPasswordCopied(false);
      setPasswordCopyError(false);
      setWizardStep(WIZARD_STEPS.length);
      await loadTenants();
    } catch (error) {
      notifyAction({
        type: 'err',
        text: error instanceof ApiError ? error.message : 'Failed to create tenant.',
      });
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  };

  // Wizard step gating — presentation only; mirrors the API rules
  // (name/ownerName min length 2, ownerEmail a real email and never the
  // operator's own address, seats an integer in 1..100000 when provided).
  const trimmedName = createForm.name.trim();
  const trimmedOwnerEmail = createForm.ownerEmail.trim();
  const trimmedOwnerName = createForm.ownerName.trim();
  const trimmedSeats = createForm.seatsPurchased.trim();
  const businessStepValid = trimmedName.length >= 2;
  const ownerEmailFormatValid = EMAIL_PATTERN.test(trimmedOwnerEmail);
  const ownerIsOperator =
    trimmedOwnerEmail.length > 0 &&
    trimmedOwnerEmail.toLowerCase() === session.user.email.trim().toLowerCase();
  const ownerNameValid = trimmedOwnerName.length === 0 || trimmedOwnerName.length >= 2;
  const ownerStepValid = ownerEmailFormatValid && !ownerIsOperator && ownerNameValid;
  const seatsNumber = Number(trimmedSeats);
  const seatsStepValid =
    trimmedSeats.length === 0 ||
    (Number.isInteger(seatsNumber) && seatsNumber >= 1 && seatsNumber <= 100000);
  const stepValidity = [businessStepValid, ownerStepValid, seatsStepValid, true];
  const selectedPlanMeta = PLAN_META[createForm.planCode] ?? PLAN_META.BUSINESS_STARTER;

  const resetWizard = () => {
    setCreateForm({
      name: '',
      nameAr: '',
      ownerEmail: '',
      ownerName: '',
      planCode: 'BUSINESS_STARTER',
      seatsPurchased: '',
    });
    setCreatedResult(null);
    setPasswordCopied(false);
    setPasswordCopyError(false);
    setWizardStep(0);
  };

  const handleCopyPassword = async () => {
    if (!createdResult?.temporaryPassword) return;
    try {
      await navigator.clipboard.writeText(createdResult.temporaryPassword);
      setPasswordCopied(true);
      setPasswordCopyError(false);
    } catch {
      setPasswordCopied(false);
      setPasswordCopyError(true);
    }
  };

  const scrollToTenants = () => {
    document
      .getElementById('platform-tenants-list')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const selectedTenant = selectedTenantId
    ? (tenants.find((t) => t.id === selectedTenantId) ?? null)
    : null;
  const selectedDraft = selectedTenant
    ? (drafts[selectedTenant.id] ?? {
        planCode: selectedTenant.planCode,
        seatsPurchased: String(selectedTenant.seats.seatsPurchased),
      })
    : null;
  // Disabled-until-action: tenant Save enables only when plan/seats change.
  const selectedTenantDirty =
    selectedTenant !== null &&
    selectedDraft !== null &&
    isFormDirty(
      {
        planCode: selectedTenant.planCode,
        seatsPurchased: selectedTenant.seats.seatsPurchased,
      },
      selectedDraft,
    ) &&
    Number(selectedDraft.seatsPurchased) > 0;
  const selectedIsCurrentSessionWs =
    selectedTenant !== null && session.workspace?.id === selectedTenant.id;

  const tenantColumns = useMemo<ColumnDef<PlatformWorkspaceRecord>[]>(
    () => [
      {
        accessorKey: 'name',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'مساحة العمل' : 'Workspace'} />
        ),
        meta: { label: isArabic ? 'مساحة العمل' : 'Workspace' },
        cell: ({ row }) => {
          const tenant = row.original;
          const isCurrentSessionWs = session.workspace?.id === tenant.id;
          return (
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar name={tenant.name} size="md" />
              <div className="flex flex-col min-w-0">
                <span className="flex items-center gap-1.5 min-w-0">
                  <span className="font-semibold text-ink-primary truncate">{tenant.name}</span>
                  {isCurrentSessionWs && (
                    <Badge tone="brand" className="shrink-0 rounded-full">
                      {isArabic ? 'الحالي' : 'CURRENT'}
                    </Badge>
                  )}
                </span>
                <span className="text-[11px] text-ink-muted truncate">
                  {tenant.slug} · {formatEnumLabel(tenant.type)}
                </span>
              </div>
            </div>
          );
        },
      },
      {
        id: 'owner',
        accessorFn: (tenant) => tenant.owner?.fullName ?? '',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'المالك' : 'Owner'} />
        ),
        meta: { label: isArabic ? 'المالك' : 'Owner', cellClassName: 'max-w-[220px]' },
        cell: ({ row }) => {
          const tenant = row.original;
          return (
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar name={tenant.owner?.fullName || tenant.owner?.email || '?'} size="sm" />
              <div className="flex flex-col min-w-0">
                <span className="font-semibold text-ink-primary truncate">
                  {tenant.owner?.fullName ?? '—'}
                </span>
                <span className="text-[11px] text-ink-muted truncate">
                  {tenant.owner?.email ?? '—'}
                </span>
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'planCode',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'الخطة' : 'Plan'} />
        ),
        meta: { label: isArabic ? 'الخطة' : 'Plan' },
        cell: ({ row }) => <PlanPill planCode={row.original.planCode} />,
      },
      {
        id: 'seats',
        accessorFn: (tenant) => tenant.seats.usedSeats,
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'المقاعد' : 'Seats'} />
        ),
        meta: {
          label: isArabic ? 'المقاعد' : 'Seats',
          cellClassName: 'font-medium text-ink-primary whitespace-nowrap tabular-nums',
        },
        cell: ({ row }) =>
          `${row.original.seats.usedSeats} / ${row.original.seats.seatsPurchased}`,
      },
      {
        accessorKey: 'createdAt',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'أُنشئت' : 'Created'} />
        ),
        meta: {
          label: isArabic ? 'أُنشئت' : 'Created',
          cellClassName: 'text-ink-secondary whitespace-nowrap tabular-nums',
        },
        cell: ({ row }) => formatCompactDate(row.original.createdAt, isArabic),
      },
      {
        accessorKey: 'status',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'الحالة' : 'Status'} />
        ),
        meta: { label: isArabic ? 'الحالة' : 'Status' },
        cell: ({ row }) => <TenantStatusPill status={row.original.status} />,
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
    [isArabic, session.workspace?.id],
  );

  const activeCount = tenants.filter((t) => t.status === 'ACTIVE').length;
  const inactiveCount = tenants.filter((t) => t.status !== 'ACTIVE').length;
  const totalUsedSeats = tenants.reduce((sum, t) => sum + t.seats.usedSeats, 0);

  return (
    <div className="space-y-5">
      <PageHeader
        title={isArabic ? 'إدارة المنصة والعملاء' : 'Platform Tenants & Subscriptions'}
        subtitle={
          isArabic
            ? 'التحكم الحصري لمالك منصة Hazir في خطط الشركات، المقاعد، وحالة المستأجرين.'
            : 'Hazir platform owner control over client workspaces, subscription plans, seat allocation, and tenant status.'
        }
        badge={
          <Badge tone="brand">
            <ShieldCheck size={12} aria-hidden="true" />
            <span>{isArabic ? 'لوحة مشغل Hazir' : 'Hazir Operator Control Plane'}</span>
          </Badge>
        }
        actions={
          <Button variant="outline" size="sm" onClick={() => void loadTenants()} disabled={loading}>
            <RefreshCw
              size={14}
              className={loading ? 'motion-safe:animate-spin' : ''}
              aria-hidden="true"
            />
            <span>{isArabic ? 'تحديث' : 'Refresh'}</span>
          </Button>
        }
      />

      {loadError && <StateNotice tone="error">{loadError.text}</StateNotice>}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card padding="sm">
          <p className="text-[11px] font-bold text-ink-muted uppercase tracking-wider">
            {isArabic ? 'إجمالي مساحات العمل' : 'Total Tenants'}
          </p>
          <p className="mt-1 text-2xl font-bold text-ink-primary tabular-nums">{tenants.length}</p>
        </Card>
        <Card padding="sm">
          <p className="text-[11px] font-bold text-ink-muted uppercase tracking-wider">
            {isArabic ? 'نشط' : 'Active'}
          </p>
          <p className="mt-1 text-2xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
            {activeCount}
          </p>
        </Card>
        <Card padding="sm">
          <p className="text-[11px] font-bold text-ink-muted uppercase tracking-wider">
            {isArabic ? 'موقوف / مؤرشف' : 'Suspended / Archived'}
          </p>
          <p className="mt-1 text-2xl font-bold text-rose-700 dark:text-rose-400 tabular-nums">
            {inactiveCount}
          </p>
        </Card>
        <Card padding="sm">
          <p className="text-[11px] font-bold text-ink-muted uppercase tracking-wider">
            {isArabic ? 'المقاعد المستخدمة' : 'Seats In Use'}
          </p>
          <p className="mt-1 text-2xl font-bold text-ink-primary tabular-nums">
            {totalUsedSeats}
          </p>
        </Card>
      </div>

      <Card>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-2">
            <Building2 size={16} className="text-brand-600 dark:text-brand-400" aria-hidden="true" />
            <h3 className="text-sm font-bold text-ink-primary">
              {isArabic ? 'إضافة شركة جديدة' : 'Onboard a New Business'}
            </h3>
          </div>
          <p className="text-xs text-ink-muted">
            {isArabic
              ? 'ينشئ مساحة العمل وحساب مسؤول العميل فقط — لا تتم إضافتك عضواً في مساحة العميل ولا ترى بيانات موظفيه.'
              : 'Creates the workspace and the client admin account only — you are not added as a member and never see the client’s employee data.'}
          </p>
          {wizardStep < WIZARD_STEPS.length ? (
            <>
              <ol
                className="flex flex-wrap items-center gap-x-2 gap-y-2"
                aria-label={isArabic ? 'خطوات إضافة شركة' : 'Onboarding steps'}
              >
                {WIZARD_STEPS.map((step, idx) => {
                  const state =
                    idx < wizardStep ? 'done' : idx === wizardStep ? 'current' : 'upcoming';
                  return (
                    <li key={step.en} className="flex items-center gap-2">
                      <span
                        className={cn(
                          'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold',
                          state === 'done' && 'bg-emerald-600 text-white dark:bg-emerald-500',
                          state === 'current' && 'bg-brand-600 text-white dark:bg-brand-400 dark:text-[#041122]',
                          state === 'upcoming' &&
                            'border border-line bg-surface-subtle text-ink-muted',
                        )}
                        aria-hidden="true"
                      >
                        {state === 'done' ? <Check size={12} /> : idx + 1}
                      </span>
                      <span
                        className={cn(
                          'text-[11px] font-semibold whitespace-nowrap',
                          state === 'upcoming' ? 'text-ink-muted' : 'text-ink-primary',
                          idx !== wizardStep && 'hidden sm:inline',
                        )}
                      >
                        {isArabic ? step.ar : step.en}
                      </span>
                      {idx < WIZARD_STEPS.length - 1 && (
                        <span className="mx-1 h-px w-4 sm:w-8 bg-line" aria-hidden="true" />
                      )}
                    </li>
                  );
                })}
              </ol>

              {wizardStep === 0 && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <FormField
                      label={isArabic ? 'اسم الشركة' : 'Business name'}
                      htmlFor={nameFieldId}
                      required
                      error={
                        trimmedName.length === 1
                          ? isArabic
                            ? 'يجب أن يكون اسم الشركة حرفين على الأقل.'
                            : 'Business name must be at least 2 characters.'
                          : null
                      }
                    >
                      <input
                        id={nameFieldId}
                        type="text"
                        value={createForm.name}
                        onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))}
                        placeholder={isArabic ? 'مثال: شركة أكمي للتجارة' : 'e.g. Acme Trading Co.'}
                        className={inputClassName}
                      />
                    </FormField>
                    <FormField
                      label={isArabic ? 'اسم الشركة بالعربية' : 'Business name (Arabic)'}
                      htmlFor={nameArFieldId}
                      hint={
                        isArabic
                          ? 'اختياري — يظهر في الواجهة العربية.'
                          : 'Optional — shown in the Arabic interface.'
                      }
                    >
                      <input
                        id={nameArFieldId}
                        type="text"
                        value={createForm.nameAr}
                        onChange={(e) => setCreateForm((f) => ({ ...f, nameAr: e.target.value }))}
                        placeholder={isArabic ? 'اسم الشركة بالعربية' : 'Business name (Arabic)'}
                        className={inputClassName}
                      />
                    </FormField>
                  </div>
                  <p className="text-xs text-ink-muted">
                    {isArabic
                      ? 'تُنشأ مساحة العمل بإعدادات سعودية افتراضية (آسيا/الرياض، ريال سعودي) — ويمكن لمسؤول العميل تغيير الدولة والمنطقة الزمنية والعملة لاحقاً من إعدادات مساحة العمل.'
                      : 'The workspace starts with Saudi defaults (Asia/Riyadh, SAR) — the client admin can change country, timezone, and currency later in Workspace Settings.'}
                  </p>
                </div>
              )}

              {wizardStep === 1 && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <FormField
                      label={isArabic ? 'بريد مسؤول العميل' : 'Client admin email'}
                      htmlFor={ownerEmailFieldId}
                      required
                      error={
                        trimmedOwnerEmail.length > 0 && !ownerEmailFormatValid
                          ? isArabic
                            ? 'أدخل بريداً إلكترونياً صحيحاً.'
                            : 'Enter a valid email address.'
                          : ownerIsOperator
                            ? isArabic
                              ? 'هذا بريدك كمُشغّل للمنصة — يجب أن ينتمي بريد مسؤول العميل إلى العميل.'
                              : 'This is your own operator email — the client admin email must belong to the client.'
                            : null
                      }
                      hint={
                        isArabic
                          ? 'يسجل مسؤول العميل الدخول بهذا البريد.'
                          : 'The client admin signs in with this email.'
                      }
                    >
                      <input
                        id={ownerEmailFieldId}
                        type="email"
                        value={createForm.ownerEmail}
                        onChange={(e) =>
                          setCreateForm((f) => ({ ...f, ownerEmail: e.target.value }))
                        }
                        placeholder="owner@client-company.com"
                        className={inputClassName}
                      />
                    </FormField>
                    <FormField
                      label={isArabic ? 'اسم مسؤول العميل' : 'Client admin name'}
                      htmlFor={ownerNameFieldId}
                      error={
                        !ownerNameValid
                          ? isArabic
                            ? 'يجب أن يكون الاسم حرفين على الأقل عند إدخاله.'
                            : 'Name must be at least 2 characters when provided.'
                          : null
                      }
                      hint={
                        isArabic
                          ? 'اختياري — اسم العرض لحساب المسؤول.'
                          : 'Optional — display name for the admin account.'
                      }
                    >
                      <input
                        id={ownerNameFieldId}
                        type="text"
                        value={createForm.ownerName}
                        onChange={(e) =>
                          setCreateForm((f) => ({ ...f, ownerName: e.target.value }))
                        }
                        placeholder={isArabic ? 'مثال: سارة العتيبي' : 'e.g. Sara Alotaibi'}
                        className={inputClassName}
                      />
                    </FormField>
                  </div>
                  <StateNotice tone="info">
                    {isArabic
                      ? 'يصبح هذا الشخص مالك مساحة العمل — مسؤول العميل الذي يدير الشركة في Hazir. لا تتم إضافتك عضواً في مساحة العميل ولا ترى بيانات موظفيه.'
                      : 'This person becomes the workspace Owner — the client admin who runs the business in Hazir. You are not added as a member of their workspace and never see their employee data.'}
                  </StateNotice>
                </div>
              )}

              {wizardStep === 2 && (
                <div className="space-y-3">
                  <div
                    className="grid grid-cols-1 sm:grid-cols-3 gap-3"
                    role="radiogroup"
                    aria-label={isArabic ? 'الخطة' : 'Plan'}
                  >
                    {BUSINESS_PLANS.map((plan) => {
                      const meta = PLAN_META[plan] ?? PLAN_META.BUSINESS_STARTER;
                      const selected = createForm.planCode === plan;
                      return (
                        <button
                          key={plan}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => setCreateForm((f) => ({ ...f, planCode: plan }))}
                          className={cn(
                            'rounded-xl border p-3.5 text-start transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400',
                            selected
                              ? 'border-brand-600 bg-brand-50 ring-1 ring-brand-600/40 dark:bg-brand-500/10'
                              : 'border-line bg-surface-card hover:bg-surface-subtle',
                          )}
                        >
                          <span className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-ink-primary">
                              {PLAN_LABELS[plan] || plan}
                            </span>
                            {selected && (
                              <Check
                                size={14}
                                className="text-brand-600 dark:text-brand-400"
                                aria-hidden="true"
                              />
                            )}
                          </span>
                          <span className="mt-1 block text-[11px] text-ink-muted">
                            {isArabic
                              ? 'يشمل ' +
                                meta.defaultSeats.toLocaleString('ar-EG') +
                                ' مقعداً افتراضياً'
                              : 'Includes ' +
                                meta.defaultSeats.toLocaleString() +
                                ' seats by default'}
                          </span>
                          <span className="mt-2 block space-y-0.5">
                            {(isArabic ? meta.featuresAr : meta.featuresEn).map((feature) => (
                              <span key={feature} className="block text-[11px] text-ink-secondary">
                                • {feature}
                              </span>
                            ))}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <FormField
                    label={isArabic ? 'المقاعد المشتراة' : 'Seats purchased'}
                    htmlFor={seatsFieldId}
                    error={
                      !seatsStepValid
                        ? isArabic
                          ? 'أدخل عدداً صحيحاً بين 1 و100000 أو اترك الحقل فارغاً.'
                          : 'Enter a whole number between 1 and 100,000, or leave it empty.'
                        : null
                    }
                    hint={
                      isArabic
                        ? 'اختياري — اتركه فارغاً لاستخدام افتراضي الخطة. أي رقم هنا يتجاوز حد المقاعد.'
                        : 'Optional — leave empty to use the plan default. A number here overrides the seat cap.'
                    }
                  >
                    <input
                      id={seatsFieldId}
                      type="number"
                      min={1}
                      max={100000}
                      value={createForm.seatsPurchased}
                      onChange={(e) =>
                        setCreateForm((f) => ({ ...f, seatsPurchased: e.target.value }))
                      }
                      placeholder={isArabic ? 'افتراضي الخطة' : 'Plan default'}
                      className={cn(inputClassName, 'sm:max-w-xs')}
                    />
                  </FormField>
                </div>
              )}

              {wizardStep === 3 && (
                <div className="space-y-3">
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 rounded-xl border border-line bg-surface-subtle/60 p-4">
                    <div>
                      <dt className="text-[11px] font-semibold text-ink-muted">
                        {isArabic ? 'اسم الشركة' : 'Business name'}
                      </dt>
                      <dd className="text-xs font-semibold text-ink-primary">{trimmedName}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-semibold text-ink-muted">
                        {isArabic ? 'اسم الشركة بالعربية' : 'Business name (Arabic)'}
                      </dt>
                      <dd className="text-xs font-semibold text-ink-primary">
                        {createForm.nameAr.trim() || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-semibold text-ink-muted">
                        {isArabic ? 'مسؤول العميل (المالك)' : 'Client admin (Owner)'}
                      </dt>
                      <dd className="text-xs font-semibold text-ink-primary">
                        {trimmedOwnerName ? trimmedOwnerName + ' · ' : ''}
                        {trimmedOwnerEmail}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-semibold text-ink-muted">
                        {isArabic ? 'الخطة والمقاعد' : 'Plan & seats'}
                      </dt>
                      <dd className="text-xs font-semibold text-ink-primary">
                        {PLAN_LABELS[createForm.planCode] || createForm.planCode}
                        {' · '}
                        {trimmedSeats
                          ? isArabic
                            ? trimmedSeats + ' مقعداً'
                            : trimmedSeats + ' seats'
                          : isArabic
                            ? 'افتراضي الخطة (' +
                              selectedPlanMeta.defaultSeats.toLocaleString('ar-EG') +
                              ')'
                            : 'Plan default (' +
                              selectedPlanMeta.defaultSeats.toLocaleString() +
                              ')'}
                      </dd>
                    </div>
                  </dl>
                  <StateNotice tone="info">
                    {isArabic
                      ? 'عند الإنشاء تصبح مساحة العمل نشطة فوراً. إذا كان البريد جديداً، تُنشأ كلمة مرور مؤقتة لمرة واحدة وتظهر لك في الخطوة التالية — ويُلزم المسؤول بتغييرها عند أول تسجيل دخول.'
                      : 'On create, the workspace goes live immediately (status ACTIVE). If the email is new, a one-time temporary password is generated and shown to you on the next step — the owner must change it at first sign-in.'}
                  </StateNotice>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-1">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setWizardStep((s) => Math.max(0, s - 1))}
                  disabled={wizardStep === 0 || creating}
                >
                  <span>{isArabic ? 'رجوع' : 'Back'}</span>
                </Button>
                {wizardStep < WIZARD_STEPS.length - 1 ? (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() =>
                      setWizardStep((s) => Math.min(WIZARD_STEPS.length - 1, s + 1))
                    }
                    disabled={!stepValidity[wizardStep]}
                  >
                    <span>{isArabic ? 'متابعة' : 'Continue'}</span>
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    size="sm"
                    loading={creating}
                    onClick={() => void handleCreate()}
                    disabled={creating || !businessStepValid || !ownerStepValid || !seatsStepValid}
                  >
                    <span>
                      {creating
                        ? isArabic
                          ? 'جاري الإنشاء...'
                          : 'Creating...'
                        : isArabic
                          ? 'إنشاء الشركة'
                          : 'Create Business'}
                    </span>
                  </Button>
                )}
              </div>
            </>
          ) : createdResult ? (
            <div className="space-y-4">
              <StateNotice
                tone="success"
                title={
                  isArabic
                    ? createdResult.workspace.name + ' أصبحت نشطة الآن'
                    : createdResult.workspace.name + ' is live'
                }
              >
                {isArabic
                  ? 'مساحة العمل نشطة على خطة ' +
                    (PLAN_LABELS[createForm.planCode] || createForm.planCode) +
                    '، و' +
                    createdResult.owner.email +
                    ' هو المالك.'
                  : 'The workspace is ACTIVE on the ' +
                    (PLAN_LABELS[createForm.planCode] || createForm.planCode) +
                    ' plan, and ' +
                    createdResult.owner.email +
                    ' is the Owner.'}
              </StateNotice>

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 rounded-xl border border-line bg-surface-subtle/60 p-4">
                <div>
                  <dt className="text-[11px] font-semibold text-ink-muted">
                    {isArabic ? 'مساحة العمل' : 'Workspace'}
                  </dt>
                  <dd className="text-xs font-semibold text-ink-primary">
                    {createdResult.workspace.name}
                    {' · '}
                    {createdResult.workspace.slug}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-semibold text-ink-muted">
                    {isArabic ? 'المالك' : 'Owner'}
                  </dt>
                  <dd className="text-xs font-semibold text-ink-primary">
                    {createdResult.owner.fullName}
                    {' · '}
                    {createdResult.owner.email}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-semibold text-ink-muted">
                    {isArabic ? 'الخطة والمقاعد' : 'Plan & seats'}
                  </dt>
                  <dd className="text-xs font-semibold text-ink-primary">
                    {PLAN_LABELS[createForm.planCode] || createForm.planCode}
                    {' · '}
                    {trimmedSeats
                      ? isArabic
                        ? trimmedSeats + ' مقعداً'
                        : trimmedSeats + ' seats'
                      : isArabic
                        ? 'افتراضي الخطة (' +
                          selectedPlanMeta.defaultSeats.toLocaleString('ar-EG') +
                          ')'
                        : 'Plan default (' + selectedPlanMeta.defaultSeats.toLocaleString() + ')'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-semibold text-ink-muted">
                    {isArabic ? 'الحالة' : 'Status'}
                  </dt>
                  <dd className="text-xs font-semibold text-ink-primary">
                    <Badge tone="success">Active</Badge>
                  </dd>
                </div>
              </dl>

              {createdResult.accountCreated ? (
                <div className="space-y-3">
                  <StateNotice tone="success">
                    {isArabic
                      ? 'تم وضع رسالة ترحيب تلقائية تحتوي على بيانات الدخول في قائمة الإرسال لمسؤول العميل.'
                      : 'An automated welcome email with temporary credentials has been queued for the client admin.'}
                  </StateNotice>
                  {createdResult.temporaryPassword && (
                    <>
                      <p className="text-xs font-semibold text-ink-primary">
                        {isArabic
                          ? 'نسخة احتياطية للتجربة المحلية (في حال عدم تفعيل مزود البريد)'
                          : 'Local dev fallback credential (if email provider is not yet configured)'}
                      </p>
                      <div className="flex items-center gap-2 rounded-xl border border-line bg-surface-subtle px-3.5 py-3">
                        <code className="flex-1 select-all break-all font-mono text-sm font-bold tracking-wide text-ink-muted tabular-nums">
                          ••••••••••••••••
                        </code>
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          onClick={() => void handleCopyPassword()}
                          aria-label={isArabic ? 'نسخ كلمة المرور' : 'Copy password'}
                        >
                          {passwordCopied ? (
                            <Check size={14} aria-hidden="true" />
                          ) : (
                            <Copy size={14} aria-hidden="true" />
                          )}
                          <span>
                            {passwordCopied
                              ? isArabic
                                ? 'تم النسخ'
                                : 'Copied'
                              : isArabic
                                ? 'نسخ'
                                : 'Copy'}
                          </span>
                        </Button>
                      </div>
                      {passwordCopyError && (
                        <StateNotice tone="error">
                          {isArabic
                            ? 'تعذر النسخ التلقائي — انسخ كلمة المرور يدوياً.'
                            : 'Automatic copy failed — copy the password manually.'}
                        </StateNotice>
                      )}
                      <StateNotice tone="warning">
                        {isArabic
                          ? 'تظهر كلمة المرور مرة واحدة فقط هنا. تُرسل أيضاً رسالة ترحيب بالبريد إلى مسؤول العميل — شارك كلمة المرور معه بشكل آمن إذا لزم الأمر.'
                          : 'This password is shown once, here. A welcome email is also queued to the client admin — share the password with them securely if needed.'}
                      </StateNotice>
                    </>
                  )}
                  <ol className="list-decimal space-y-1 ps-5 text-xs leading-relaxed text-ink-secondary">
                    <li>
                      {isArabic
                        ? 'يتلقى مسؤول العميل رسالة الترحيب عبر البريد الإلكتروني مع بيانات الدخول المؤقتة.'
                        : 'The client admin receives the welcome email with their temporary login credentials.'}
                    </li>
                    <li>
                      {isArabic
                        ? 'يسجل المسؤول الدخول إلى Hazir ببريده وكلمة المرور المؤقتة.'
                        : 'They sign in to Hazir with their email and the temporary password.'}
                    </li>
                    <li>
                      {isArabic
                        ? 'يُلزم بتعيين كلمة مرور جديدة عند أول تسجيل دخول، ثم يصل إلى مساحة عمله كمالك ويمكنه دعوة فريقه وإضافة الموظفين.'
                        : 'They must set a new password at first sign-in, then land in their workspace as Owner and can invite their team and add employees.'}
                    </li>
                  </ol>
                </div>
              ) : (
                <StateNotice tone="info">
                  {isArabic
                    ? 'كان لدى ' +
                      createdResult.owner.email +
                      ' حساب Hazir مسبقاً، لذا لم تُنشأ كلمة مرور جديدة. أصبح الحساب مالكاً لمساحة العمل هذه ويسجل الدخول بكلمة مروره الحالية.'
                    : createdResult.owner.email +
                      ' already had a Hazir account, so no new password was created. The account is now Owner of this workspace and signs in with its existing password.'}
                </StateNotice>
              )}

              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="outline" size="sm" onClick={scrollToTenants}>
                  <span>{isArabic ? 'عرض قائمة العملاء' : 'View tenants list'}</span>
                </Button>
                <Button variant="primary" size="sm" onClick={resetWizard}>
                  <span>{isArabic ? 'إضافة شركة أخرى' : 'Onboard another business'}</span>
                </Button>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card id="platform-tenants-list">
        <CardContent className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search
                size={14}
                className="absolute start-3 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                aria-label={isArabic ? 'البحث عن مساحة عمل' : 'Search workspaces'}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  isArabic ? 'ابحث باسم الشركة أو المعرف...' : 'Search by company name or slug...'
                }
                className={cn(inputClassName, 'ps-9 pe-3')}
              />
            </div>
            <Select
              aria-label={isArabic ? 'تصفية حسب الحالة' : 'Filter by status'}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as PlatformWorkspaceStatus | '')}
              className="w-full sm:w-44"
            >
              <option value="">{isArabic ? 'كل الحالات' : 'All Statuses'}</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
          </div>

          {loading ? (
            <p className="text-xs text-ink-muted py-8 text-center font-semibold">
              {isArabic ? 'جاري تحميل العملاء...' : 'Loading tenants...'}
            </p>
          ) : tenants.length === 0 ? (
            <EmptyState
              icon={<Building2 size={20} />}
              title={isArabic ? 'لا توجد مساحات عمل مطابقة.' : 'No matching workspaces found.'}
            />
          ) : (
            <>
              {/* Mobile compact rows (< md): tap opens the detail drawer */}
              <div className="md:hidden divide-y divide-line/80">
                {tenants.map((tenant) => {
                  const isCurrentSessionWs = session.workspace?.id === tenant.id;
                  return (
                    <button
                      key={`mobile-tenant-${tenant.id}`}
                      type="button"
                      onClick={() => setSelectedTenantId(tenant.id)}
                      aria-label={
                        isArabic
                          ? `فتح تفاصيل مساحة عمل ${tenant.name}`
                          : `Open workspace details for ${tenant.name}`
                      }
                      className={cn(
                        'flex w-full items-center gap-2.5 px-1 py-2.5 text-start transition-colors hover:bg-surface-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400',
                        selectedTenantId === tenant.id && 'bg-brand-50/70 dark:bg-brand-400/10',
                      )}
                    >
                      <Avatar name={tenant.name} size="md" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-ink-primary">
                            {tenant.name}
                          </span>
                          {isCurrentSessionWs && (
                            <Badge tone="brand" className="shrink-0 rounded-full">
                              {isArabic ? 'الحالي' : 'CURRENT'}
                            </Badge>
                          )}
                        </span>
                        <span className="mt-0.5 block truncate text-[11px] text-ink-muted tabular-nums">
                          {tenant.slug} · {tenant.owner?.email ?? '—'} ·{' '}
                          {tenant.seats.usedSeats}/{tenant.seats.seatsPurchased}{' '}
                          {isArabic ? 'مقاعد' : 'seats'}
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-1.5">
                          <PlanPill planCode={tenant.planCode} />
                          <TenantStatusPill status={tenant.status} />
                        </span>
                      </span>
                      <ChevronRight
                        size={16}
                        aria-hidden="true"
                        className="shrink-0 text-ink-muted rtl:rotate-180"
                      />
                    </button>
                  );
                })}
              </div>

              {/* Desktop compact table (>= md) */}
              <DataTable
                columns={tenantColumns}
                data={tenants}
                getRowId={(tenant) => tenant.id}
                enableColumnVisibility
                pageSize={15}
                isArabic={isArabic}
                containerClassName="hidden md:block"
                tableClassName={cn(compactTableClassName, 'min-w-[820px]')}
                onRowClick={(tenant) => setSelectedTenantId(tenant.id)}
                rowClassName={(tenant) =>
                  selectedTenantId === tenant.id ? 'bg-brand-50/70 dark:bg-brand-400/10' : ''
                }
              />
            </>
          )}
        </CardContent>
      </Card>

      {/* Detail drawer (Design C): full tenant detail, plan/seats editing,
          and prominent solid Save / Suspend-Activate footer actions.
          handleSave / handleToggleStatus are unchanged. */}
      {selectedTenant && selectedDraft && (
        <DetailDrawer
          open={true}
          onClose={() => {
            if (busyId === selectedTenant.id) return;
            setSelectedTenantId(null);
          }}
          closeLabel={isArabic ? 'إغلاق التفاصيل' : 'Close details'}
          title={
            <span className="flex items-center gap-3">
              <Avatar name={selectedTenant.name} size="lg" />
              <span className="min-w-0">
                <span className="block truncate">{selectedTenant.name}</span>
                <span className="block text-xs font-medium text-ink-muted truncate">
                  {selectedTenant.slug} · {formatEnumLabel(selectedTenant.type)}
                </span>
              </span>
            </span>
          }
          footer={
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                size="md"
                className="flex-1 min-w-[120px] font-semibold"
                loading={busyId === selectedTenant.id && busyAction === 'save'}
                disabled={busyId !== null || !selectedTenantDirty}
                onClick={() => void handleSave(selectedTenant)}
              >
                {isArabic ? 'حفظ' : 'Save'}
              </Button>
              <Button
                variant={selectedTenant.status === 'ACTIVE' ? 'danger' : 'success'}
                size="md"
                className="flex-1 min-w-[120px] font-semibold"
                loading={busyId === selectedTenant.id && busyAction === 'toggle'}
                disabled={busyId !== null || selectedIsCurrentSessionWs}
                onClick={() => void handleToggleStatus(selectedTenant)}
                title={
                  selectedIsCurrentSessionWs
                    ? 'Switch workspaces before suspending your active workspace'
                    : undefined
                }
              >
                {selectedTenant.status === 'ACTIVE'
                  ? isArabic
                    ? 'إيقاف'
                    : 'Suspend'
                  : isArabic
                    ? 'تفعيل'
                    : 'Activate'}
              </Button>
            </div>
          }
        >
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <TenantStatusPill status={selectedTenant.status} />
              <PlanPill planCode={selectedTenant.planCode} />
              {selectedIsCurrentSessionWs && (
                <Badge tone="brand" className="rounded-full">
                  {isArabic ? 'الحالي' : 'CURRENT'}
                </Badge>
              )}
            </div>
            <DetailFieldGrid>
              <DetailField label={isArabic ? 'المالك' : 'Owner'}>
                <span className="flex items-center gap-2.5 min-w-0">
                  <Avatar
                    name={selectedTenant.owner?.fullName || selectedTenant.owner?.email || '?'}
                    size="sm"
                  />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">
                      {selectedTenant.owner?.fullName ?? '—'}
                    </span>
                    <span className="block truncate text-xs text-ink-muted">
                      {selectedTenant.owner?.email ?? '—'}
                    </span>
                  </span>
                </span>
              </DetailField>
              <DetailField label={isArabic ? 'أُنشئت' : 'Created'}>
                <span className="tabular-nums">
                  {formatCompactDate(selectedTenant.createdAt, isArabic)}
                </span>
              </DetailField>
              <DetailField label={isArabic ? 'الدولة والمنطقة الزمنية' : 'Country & timezone'}>
                <span className="break-words">
                  {selectedTenant.country} · {selectedTenant.timezone}
                </span>
              </DetailField>
              <DetailField label={isArabic ? 'العملة' : 'Currency'}>
                {selectedTenant.currency}
              </DetailField>
              {selectedTenant.nameAr && (
                <DetailField label={isArabic ? 'الاسم بالعربية' : 'Arabic name'}>
                  <span className="break-words">{selectedTenant.nameAr}</span>
                </DetailField>
              )}
              <DetailField label={isArabic ? 'المقاعد المستخدمة' : 'Seats in use'}>
                <span className="tabular-nums">
                  {selectedTenant.seats.usedSeats} / {selectedTenant.seats.seatsPurchased} (
                  {selectedTenant.seats.activeMembers}{' '}
                  {isArabic ? 'نشط' : 'active'},{' '}
                  {selectedTenant.seats.pendingInvites}{' '}
                  {isArabic ? 'دعوات معلّقة' : 'pending invites'})
                </span>
              </DetailField>
              <DetailField label={isArabic ? 'حالة الاشتراك' : 'Billing / Trial'}>
                <span className="tabular-nums">
                  {selectedTenant.trial?.isTrial
                    ? selectedTenant.trial.isExpired
                      ? isArabic
                        ? 'تجربة منتهية'
                        : 'Trial Expired'
                      : isArabic
                        ? `تجربة مجانية (${selectedTenant.trial.daysRemaining ?? 0} يوم متبقي)`
                        : `Free Trial (${selectedTenant.trial.daysRemaining ?? 0}d left)`
                    : isArabic
                      ? 'اشتراك نشط'
                      : 'Active Subscription'}
                </span>
              </DetailField>
            </DetailFieldGrid>

            <div className="flex flex-wrap gap-2 border-t border-line pt-4">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busyId === selectedTenant.id}
                onClick={() => void handleTrialUpdate(selectedTenant, 'extend15')}
              >
                {isArabic ? '+15 يوم تجربة' : '+15d Trial'}
              </Button>
              {selectedTenant.trial?.isTrial && (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={busyId === selectedTenant.id}
                  onClick={() => void handleTrialUpdate(selectedTenant, 'activate')}
                >
                  {isArabic ? 'تفعيل الاشتراك المدفوع' : 'Activate Paid Plan'}
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-4 border-t border-line pt-4">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted mb-1.5">
                  {isArabic ? 'الخطة' : 'Plan'}
                </label>
                <Select
                  aria-label={
                    isArabic
                      ? `خطة ${selectedTenant.name}`
                      : `Plan for ${selectedTenant.name}`
                  }
                  value={selectedDraft.planCode}
                  onChange={(e) =>
                    setDrafts((prev) => ({
                      ...prev,
                      [selectedTenant.id]: {
                        ...selectedDraft,
                        planCode: e.target.value as AdminWorkspaceSummary['planCode'],
                      },
                    }))
                  }
                  className="w-full"
                >
                  {PLANS.map((plan) => (
                    <option key={plan} value={plan}>
                      {PLAN_LABELS[plan] || plan}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted mb-1.5">
                  {isArabic ? 'المقاعد' : 'Seats'} ({selectedTenant.seats.usedSeats}/)
                </label>
                <input
                  type="number"
                  aria-label={
                    isArabic
                      ? `مقاعد ${selectedTenant.name}`
                      : `Seats for ${selectedTenant.name}`
                  }
                  min={Math.max(1, selectedTenant.seats.usedSeats)}
                  value={selectedDraft.seatsPurchased}
                  onChange={(e) =>
                    setDrafts((prev) => ({
                      ...prev,
                      [selectedTenant.id]: {
                        ...selectedDraft,
                        seatsPurchased: e.target.value,
                      },
                    }))
                  }
                  className={cn(inputClassName, 'tabular-nums')}
                />
              </div>
            </div>
          </div>
        </DetailDrawer>
      )}
    </div>
  );
};
