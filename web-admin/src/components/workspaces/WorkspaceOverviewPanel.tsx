import React, { useId, useState } from 'react';
import { ChevronRight, Plus } from 'lucide-react';
import { AdminWorkspaceSummary, UserSession } from '../../api/adminSession';
import {
  formatWorkspaceRoleLabel,
  WorkspaceListItem,
} from '../../api/workspacesApi';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { FormField, inputClassName, Select } from '../ui/FormControls';
import { Avatar } from '../ui/Avatar';
import { DetailDrawer, DetailField, DetailFieldGrid } from '../ui/DetailDrawer';
import { cn } from '../ui/cn';
import { isFormDirty } from '../../utils/dirtyForm';
import { formatEnumLabel } from '../../utils/format';
import { PillTabs, PillTabPanel } from '../ui/PillTabs';
import { seatUsagePercent } from '../../utils/pillTabs';
import {
  APPROVAL_POLICIES,
  PLAN_LABELS,
  PLANS,
  POLICY_LABELS,
} from './planLabels';

export type OverviewPartition = 'switcher' | 'settings' | 'create';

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

interface WorkspaceOverviewPanelProps {
  isArabic: boolean;
  isPlatformAdmin: boolean;
  isOwner: boolean;
  canManageAdmin: boolean;
  busy: boolean;
  overviewPartition: OverviewPartition;
  setOverviewPartition: (part: OverviewPartition) => void;
  current: WorkspaceListItem | null;
  activeSession: UserSession;
  workspaces: WorkspaceListItem[];
  onSwitch: (workspaceId: string) => Promise<void>;
  onConvertBusiness: () => Promise<void>;
  onSaveSettings: (e: React.FormEvent) => Promise<void>;
  onCreateWorkspace: (e: React.FormEvent) => Promise<void>;
  wsName: string;
  setWsName: (v: string) => void;
  wsNameAr: string;
  setWsNameAr: (v: string) => void;
  wsCountry: string;
  setWsCountry: (v: string) => void;
  wsTimezone: string;
  setWsTimezone: (v: string) => void;
  wsCurrency: string;
  setWsCurrency: (v: string) => void;
  wsPolicy: NonNullable<AdminWorkspaceSummary['leaveApprovalPolicy']>;
  setWsPolicy: (v: NonNullable<AdminWorkspaceSummary['leaveApprovalPolicy']>) => void;
  wsPlan: AdminWorkspaceSummary['planCode'];
  setWsPlan: (v: AdminWorkspaceSummary['planCode']) => void;
  wsSeats: string;
  setWsSeats: (v: string) => void;
  newWsType: 'BUSINESS' | 'PERSONAL';
  setNewWsType: (v: 'BUSINESS' | 'PERSONAL') => void;
  newWsName: string;
  setNewWsName: (v: string) => void;
  newWsPlan: AdminWorkspaceSummary['planCode'];
  setNewWsPlan: (v: AdminWorkspaceSummary['planCode']) => void;
}

export const WorkspaceOverviewPanel: React.FC<WorkspaceOverviewPanelProps> = ({
  isArabic,
  isPlatformAdmin,
  isOwner,
  canManageAdmin,
  busy,
  overviewPartition,
  setOverviewPartition,
  current,
  activeSession,
  workspaces,
  onSwitch,
  onConvertBusiness,
  onSaveSettings,
  onCreateWorkspace,
  wsName,
  setWsName,
  wsNameAr,
  setWsNameAr,
  wsCountry,
  setWsCountry,
  wsTimezone,
  setWsTimezone,
  wsCurrency,
  setWsCurrency,
  wsPolicy,
  setWsPolicy,
  wsPlan,
  setWsPlan,
  wsSeats,
  setWsSeats,
  newWsType,
  setNewWsType,
  newWsName,
  setNewWsName,
  newWsPlan,
  setNewWsPlan,
}) => {
  const wsNameId = useId();
  const wsNameArId = useId();
  const wsCountryId = useId();
  const wsTimezoneId = useId();
  const wsCurrencyId = useId();
  const wsPolicyId = useId();
  const wsPlanId = useId();
  const wsSeatsId = useId();
  const newWsTypeId = useId();
  const newWsNameId = useId();
  const newWsPlanId = useId();
  // Design A+C: workspace row click opens the detail drawer; the solid
  // Switch action lives in its footer. Settings/create partitions are
  // forms and stay inline (form-like exception). The current-workspace
  // summary card is a pure stat/detail card and stays unchanged.
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState<string | null>(null);
  // Settings S-C inner tabs: Profile / Leave Policy / Plan & Seats.
  // One form + one save handler underneath — switching tabs never loses
  // edits, and Save stays disabled-until-dirty across all three.
  const [settingsTab, setSettingsTab] = useState<'profile' | 'policy' | 'plan'>(
    'profile',
  );
  const selectedWorkspace = selectedWorkspaceId
    ? (workspaces.find((item) => item.workspace.id === selectedWorkspaceId) ?? null)
    : null;
  // Disabled-until-action: settings Save enables only on change vs the
  // current workspace; create enables only once a name is entered.
  const settingsDirty = current
    ? isFormDirty(
        {
          name: current.workspace.name || '',
          nameAr: current.workspace.nameAr || '',
          country: current.workspace.country || 'SA',
          timezone: current.workspace.timezone || 'Asia/Riyadh',
          currency: current.workspace.currency || 'SAR',
          policy: current.workspace.leaveApprovalPolicy || 'MANAGER_THEN_HR',
          ...(isPlatformAdmin
            ? {
                plan: current.workspace.planCode,
                seats: current.seats?.seatsPurchased ?? current.entitlements.maxSeats,
              }
            : {}),
        },
        {
          name: wsName,
          nameAr: wsNameAr,
          country: wsCountry,
          timezone: wsTimezone,
          currency: wsCurrency,
          policy: wsPolicy,
          ...(isPlatformAdmin ? { plan: wsPlan, seats: wsSeats } : {}),
        },
      )
    : false;
  const planSeatPercent = current
    ? seatUsagePercent(current.seats.usedSeats, current.seats.seatsPurchased)
    : null;
  const selectedIsActive =
    selectedWorkspace !== null && selectedWorkspace.workspace.id === current?.workspace.id;

  return (
    <div className="space-y-4">
      {/* Inner Partition Tabs (Platform Owner only) */}
      {isPlatformAdmin && (
        <PillTabs
          size="sm"
          controlsPanels={false}
          idPrefix="workspaces-filter"
          ariaLabel={isArabic ? 'أقسام مساحات العمل' : 'Workspace sections'}
          isRtl={isArabic}
          value={overviewPartition}
          onChange={(part) => { setOverviewPartition(part); setSelectedWorkspaceId(null); }}
          tabs={[
            {
              id: 'switcher',
              label: isArabic ? 'مساحة العمل النشطة والتبديل' : 'Active & Your Workspaces',
              badge: workspaces.length,
            },
            {
              id: 'settings',
              label: isArabic ? 'إعدادات مساحة العمل والخطة' : 'Workspace Settings & Plan',
            },
            {
              id: 'create',
              label: isArabic ? 'إنشاء مساحة عمل جديدة' : 'Create New Workspace',
            },
          ]}
        />
      )}

      {/* Partition 1: Active Workspace + Switcher (Platform Owner only) */}
      {isPlatformAdmin && overviewPartition === 'switcher' && (
        <Card padding="md" className="space-y-5">
          {current && (
            <div className="rounded-xl bg-surface-subtle p-4 border border-line space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  {isArabic ? 'مساحة العمل النشطة حالياً' : 'Current Active Workspace'}
                </span>
                <Badge tone="brand">
                  {formatEnumLabel(current.workspace.type)} ·{' '}
                  {PLAN_LABELS[current.workspace.planCode] || current.workspace.planCode}
                </Badge>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-ink-primary">{current.workspace.name}</h2>
                <span className="text-xs font-semibold text-ink-secondary">
                  {formatWorkspaceRoleLabel(
                    current.membership.role,
                    current.workspace.type,
                    isArabic,
                  )}
                </span>
              </div>
              <div className="text-xs text-ink-secondary tabular-nums">
                {isArabic
                  ? `المقاعد: ${current.seats.usedSeats} / ${current.seats.seatsPurchased} (نشط ${current.seats.activeMembers}، دعوات معلّقة ${current.seats.pendingInvites})`
                  : `Seats: ${current.seats.usedSeats} / ${current.seats.seatsPurchased} (${current.seats.activeMembers} active, ${current.seats.pendingInvites} pending invites)`}
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {[
                  ['Payroll', current.entitlements.payroll],
                  ['SSO', current.entitlements.sso],
                  ['Audit', current.entitlements.audit],
                  ['Multi-Branch', current.entitlements.multiBranch],
                  ['Claims & Vault', current.entitlements.claimsVault],
                ].map(([label, enabled]) => (
                  <Badge key={String(label)} tone={enabled ? 'success' : 'neutral'}>
                    {String(label)}
                  </Badge>
                ))}
              </div>
              {current.workspace.type === 'PERSONAL' && isOwner && (
                <div className="pt-2">
                  <Button
                    variant="primary"
                    size="sm"
                    className="w-full"
                    onClick={() => void onConvertBusiness()}
                    disabled={busy}
                  >
                    {isArabic ? 'ترقية إلى مساحة عمل للأعمال' : 'Upgrade Personal → Business'}
                  </Button>
                </div>
              )}
            </div>
          )}

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                {isArabic ? 'جميع مساحات العمل الخاصة بك' : 'Switch Between Your Workspaces'}
              </h3>
              <button
                type="button"
                onClick={() => setOverviewPartition('create')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 rounded"
              >
                <Plus size={13} aria-hidden="true" />
                <span>{isArabic ? 'إنشاء مساحة جديدة' : 'New Workspace'}</span>
              </button>
            </div>
            <div className="divide-y divide-line/80">
              {workspaces.map((item) => {
                const isActive = item.workspace.id === current?.workspace.id;
                return (
                  <button
                    key={item.workspace.id}
                    type="button"
                    onClick={() => setSelectedWorkspaceId(item.workspace.id)}
                    aria-label={
                      isArabic
                        ? `فتح تفاصيل مساحة عمل ${item.workspace.name}`
                        : `Open workspace details for ${item.workspace.name}`
                    }
                    className={cn(
                      'flex w-full items-center gap-2.5 px-1 py-2.5 text-start transition-colors hover:bg-surface-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400',
                      selectedWorkspaceId === item.workspace.id &&
                        'bg-brand-50/70 dark:bg-brand-400/10',
                      isActive && 'bg-emerald-50/50 dark:bg-emerald-500/10',
                    )}
                  >
                    <Avatar name={item.workspace.name} size="md" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-ink-primary">
                          {item.workspace.name}
                        </span>
                        {isActive && (
                          <Badge tone="success" className="shrink-0 rounded-full">
                            {isArabic ? 'نشط' : 'Active'}
                          </Badge>
                        )}
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] text-ink-muted tabular-nums">
                        {formatWorkspaceRoleLabel(
                          item.membership.role,
                          item.workspace.type,
                          isArabic,
                        )}{' '}
                        · {item.workspace.type === 'BUSINESS' ? 'Business' : 'Personal'} ·{' '}
                        {item.seats.usedSeats}/{item.seats.seatsPurchased}{' '}
                        {isArabic ? 'مقاعد' : 'seats'}
                      </span>
                      <span className="mt-1 block">
                        <PlanPill planCode={item.workspace.planCode} />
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
          </div>
        </Card>
      )}

      {/* Partition 2: Workspace / Company Settings */}
      {(!isPlatformAdmin || overviewPartition === 'settings') && (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
        <Card padding="md" className="lg:col-span-2">
          <form onSubmit={(e) => void onSaveSettings(e)} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
              <div>
                <h2 className="text-sm sm:text-base font-semibold text-ink-primary">
                  {isPlatformAdmin
                    ? isArabic
                      ? 'إعدادات مساحة العمل والخطة'
                      : 'Workspace Settings & Plan'
                    : isArabic
                      ? 'إعدادات الشركة'
                      : 'Company Settings'}
                </h2>
                <p className="text-xs text-ink-secondary">
                  {current?.workspace.name ?? activeSession.workspace?.name}
                </p>
              </div>
              {current && (
                <Badge tone="brand" className="tabular-nums">
                  {PLAN_LABELS[current.workspace.planCode] || current.workspace.planCode} ·{' '}
                  {current.seats.usedSeats}/{current.seats.seatsPurchased}{' '}
                  {isArabic ? 'مقاعد' : 'seats'}
                </Badge>
              )}
            </div>

            <PillTabs
              size="sm"
              idPrefix="company-settings"
              ariaLabel={isArabic ? 'أقسام إعدادات الشركة' : 'Company settings sections'}
              isRtl={isArabic}
              value={settingsTab}
              onChange={setSettingsTab}
              tabs={[
                { id: 'profile', label: isArabic ? 'الملف' : 'Profile' },
                { id: 'policy', label: isArabic ? 'سياسة الإجازات' : 'Leave Policy' },
                { id: 'plan', label: isArabic ? 'الخطة والمقاعد' : 'Plan & Seats' },
              ]}
            />

            {settingsTab === 'profile' && (
            <PillTabPanel idPrefix="company-settings" tabId="profile">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField
                label={isArabic ? 'اسم الشركة (EN)' : 'Company Name (EN)'}
                htmlFor={wsNameId}
              >
                <input
                  id={wsNameId}
                  type="text"
                  value={wsName}
                  onChange={(e) => setWsName(e.target.value)}
                  className={inputClassName}
                />
              </FormField>

              <FormField
                label={isArabic ? 'اسم الشركة (AR)' : 'Company Name (AR)'}
                htmlFor={wsNameArId}
              >
                <input
                  id={wsNameArId}
                  type="text"
                  value={wsNameAr}
                  onChange={(e) => setWsNameAr(e.target.value)}
                  className={inputClassName}
                />
              </FormField>

              <FormField label={isArabic ? 'الدولة' : 'Country'} htmlFor={wsCountryId}>
                <input
                  id={wsCountryId}
                  type="text"
                  value={wsCountry}
                  onChange={(e) => setWsCountry(e.target.value)}
                  className={inputClassName}
                />
              </FormField>

              <FormField label={isArabic ? 'المنطقة الزمنية' : 'Timezone'} htmlFor={wsTimezoneId}>
                <input
                  id={wsTimezoneId}
                  type="text"
                  value={wsTimezone}
                  onChange={(e) => setWsTimezone(e.target.value)}
                  className={inputClassName}
                />
              </FormField>

              <FormField label={isArabic ? 'العملة' : 'Currency'} htmlFor={wsCurrencyId}>
                <input
                  id={wsCurrencyId}
                  type="text"
                  value={wsCurrency}
                  onChange={(e) => setWsCurrency(e.target.value)}
                  className={inputClassName}
                />
              </FormField>

            </div>
            </PillTabPanel>
            )}

            {settingsTab === 'policy' && (
            <PillTabPanel idPrefix="company-settings" tabId="policy" className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField
                label={isArabic ? 'سياسة اعتماد الإجازات' : 'Leave Approval Policy'}
                htmlFor={wsPolicyId}
              >
                <Select
                  id={wsPolicyId}
                  value={wsPolicy}
                  onChange={(e) =>
                    setWsPolicy(
                      e.target.value as NonNullable<AdminWorkspaceSummary['leaveApprovalPolicy']>,
                    )
                  }
                  className="w-full"
                >
                  {APPROVAL_POLICIES.map((p) => (
                    <option key={p} value={p}>
                      {isArabic ? POLICY_LABELS[p]?.ar || p : POLICY_LABELS[p]?.en || p}
                    </option>
                  ))}
                </Select>
              </FormField>

            </div>
            <p className="text-xs leading-relaxed text-ink-secondary">
              {isArabic
                ? 'تحدد هذه السياسة من يعتمد طلبات الإجازة: المدير فقط، أو المدير أولاً ثم الموارد البشرية للاعتماد النهائي.'
                : 'This policy decides who approves leave requests: the manager only, or the manager first with HR giving final approval.'}
            </p>
            </PillTabPanel>
            )}

            {settingsTab === 'plan' && (
            <PillTabPanel idPrefix="company-settings" tabId="plan" className="space-y-3">
            {isPlatformAdmin ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <>
                  <FormField
                    label={isArabic ? 'الخطة (تُدار من المنصة)' : 'Plan Tier (Platform Managed)'}
                    htmlFor={wsPlanId}
                  >
                    <Select
                      id={wsPlanId}
                      value={wsPlan}
                      disabled={!isOwner}
                      onChange={(e) =>
                        setWsPlan(e.target.value as AdminWorkspaceSummary['planCode'])
                      }
                      className="w-full"
                    >
                      {PLANS.map((plan) => (
                        <option key={plan} value={plan}>
                          {PLAN_LABELS[plan] || plan}
                        </option>
                      ))}
                    </Select>
                  </FormField>

                  <FormField
                    label={isArabic ? 'المقاعد المشتراة' : 'Seats Purchased'}
                    htmlFor={wsSeatsId}
                  >
                    <input
                      id={wsSeatsId}
                      type="number"
                      min={1}
                      disabled={!isOwner}
                      value={wsSeats}
                      onChange={(e) => setWsSeats(e.target.value)}
                      className={cn(inputClassName, 'tabular-nums')}
                    />
                  </FormField>
                </>
            </div>
            ) : (
              <div className="space-y-2 text-sm text-ink-secondary">
                {current ? (
                  <>
                    <p className="tabular-nums">
                      <span className="font-semibold text-ink-primary">
                        {PLAN_LABELS[current.workspace.planCode] ||
                          current.workspace.planCode}
                      </span>
                      {' · '}
                      {current.seats.usedSeats} / {current.seats.seatsPurchased}{' '}
                      {isArabic ? 'مقاعد مستخدمة' : 'seats used'}
                    </p>
                    <p className="text-xs leading-relaxed">
                      {isArabic
                        ? 'تُدار الخطة والمقاعد من مشغّل المنصة. تواصل معه لتغيير خطتك أو عدد المقاعد.'
                        : 'Plan and seats are managed by the platform operator. Contact them to change your plan or seat count.'}
                    </p>
                  </>
                ) : (
                  <p className="text-xs">
                    {isArabic
                      ? 'تفاصيل الخطة غير متاحة بعد.'
                      : 'Plan details are not available yet.'}
                  </p>
                )}
              </div>
            )}
            </PillTabPanel>
            )}

            {canManageAdmin && (
              <div className="pt-1">
                <Button type="submit" variant="primary" size="md" loading={busy} disabled={!settingsDirty || !wsName.trim()}>
                  {isArabic ? 'حفظ الإعدادات' : 'Save Company Settings'}
                </Button>
              </div>
            )}
          </form>
        </Card>

        {/* Plan & Seats summary (S-C side card) — real loaded figures
            only; honest empty state until the workspace loads. */}
        <Card padding="md" className="space-y-3">
          <h3 className="text-sm font-semibold text-ink-primary">
            {isArabic ? 'الخطة والمقاعد' : 'Plan & Seats'}
          </h3>
          {current ? (
            <>
              <p className="text-sm text-ink-secondary tabular-nums">
                <span className="font-semibold text-ink-primary">
                  {PLAN_LABELS[current.workspace.planCode] || current.workspace.planCode}
                </span>
                {' · '}
                {isArabic
                  ? `${current.seats.usedSeats} من ${current.seats.seatsPurchased} مقاعد مستخدمة`
                  : `${current.seats.usedSeats} of ${current.seats.seatsPurchased} seats used`}
              </p>
              {planSeatPercent !== null && (
                <div
                  className="h-2 overflow-hidden rounded-full bg-surface-subtle"
                  role="progressbar"
                  aria-valuenow={Math.round(planSeatPercent)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={isArabic ? 'استخدام المقاعد' : 'Seat usage'}
                >
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-sky-400 to-brand-500 transition-[width] duration-500 motion-reduce:transition-none"
                    style={{ width: `${planSeatPercent}%` }}
                  />
                </div>
              )}
              <div className="flex flex-wrap gap-1.5">
                <Badge tone="info" className="rounded-full tabular-nums">
                  {current.seats.remainingSeats}{' '}
                  {isArabic ? 'مقاعد متبقية' : 'seats available'}
                </Badge>
                <Badge tone="success" className="rounded-full tabular-nums">
                  {current.seats.activeMembers} {isArabic ? 'نشط' : 'active'}
                </Badge>
                <Badge tone="neutral" className="rounded-full tabular-nums">
                  {current.seats.pendingInvites}{' '}
                  {isArabic ? 'دعوات معلّقة' : 'pending invites'}
                </Badge>
              </div>
              <div className="border-t border-line pt-3">
                <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  {isArabic ? 'المزايا' : 'Entitlements'}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ['Payroll', current.entitlements.payroll],
                      ['SSO', current.entitlements.sso],
                      ['Audit', current.entitlements.audit],
                      ['Multi-Branch', current.entitlements.multiBranch],
                      ['Claims & Vault', current.entitlements.claimsVault],
                    ] as Array<[string, boolean]>
                  ).map(([label, enabled]) => (
                    <Badge
                      key={label}
                      tone={enabled ? 'success' : 'neutral'}
                      className="rounded-full"
                    >
                      {label}
                    </Badge>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <p className="text-xs text-ink-secondary">
              {isArabic
                ? 'جارٍ تحميل تفاصيل الخطة والمقاعد…'
                : 'Loading plan and seat details…'}
            </p>
          )}
        </Card>
        </div>
      )}

      {/* Partition 3: Create New Workspace (Platform Owner only) */}
      {isPlatformAdmin && overviewPartition === 'create' && (
        <Card padding="md" className="max-w-2xl">
          <form onSubmit={(e) => void onCreateWorkspace(e)} className="space-y-4">
            <div className="border-b border-line pb-3">
              <h3 className="text-sm sm:text-base font-semibold text-ink-primary flex items-center gap-1.5">
                <Plus size={16} className="text-brand-600 dark:text-brand-400" aria-hidden="true" />
                <span>{isArabic ? 'إنشاء مساحة عمل جديدة' : 'Create New Workspace'}</span>
              </h3>
              <p className="text-xs text-ink-secondary mt-0.5">
                {isArabic
                  ? 'أنشئ مساحة عمل مستقلة لشركة أو فرع جديد وقم بالتبديل إليها مباشرة.'
                  : 'Provision an isolated tenant workspace for a new company or personal sandbox.'}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField label={isArabic ? 'نوع مساحة العمل' : 'Workspace Type'} htmlFor={newWsTypeId}>
                <Select
                  id={newWsTypeId}
                  value={newWsType}
                  onChange={(e) => setNewWsType(e.target.value as 'BUSINESS' | 'PERSONAL')}
                  className="w-full"
                >
                  <option value="BUSINESS">
                    {isArabic ? 'أعمال / شركة (Business)' : 'Business / Company'}
                  </option>
                  <option value="PERSONAL">
                    {isArabic ? 'شخصي (Personal)' : 'Personal Workspace'}
                  </option>
                </Select>
              </FormField>

              <FormField label={isArabic ? 'اسم مساحة العمل' : 'Workspace Name'} htmlFor={newWsNameId}>
                <input
                  id={newWsNameId}
                  type="text"
                  value={newWsName}
                  onChange={(e) => setNewWsName(e.target.value)}
                  placeholder={isArabic ? 'مثال: شركة أكمي' : 'e.g. Acme Gulf Corp'}
                  className={inputClassName}
                />
              </FormField>
            </div>

            {newWsType === 'BUSINESS' && (
              <FormField label={isArabic ? 'خطة الاشتراك' : 'Subscription Plan'} htmlFor={newWsPlanId}>
                <Select
                  id={newWsPlanId}
                  value={newWsPlan}
                  onChange={(e) =>
                    setNewWsPlan(e.target.value as AdminWorkspaceSummary['planCode'])
                  }
                  className="w-full"
                >
                  <option value="BUSINESS_STARTER">Business Starter</option>
                  <option value="BUSINESS_GROWTH">Business Growth</option>
                  <option value="ENTERPRISE">Enterprise</option>
                </Select>
              </FormField>
            )}

            <Button type="submit" variant="navy" size="md" loading={busy} disabled={newWsName.trim().length < 2}>
              {isArabic ? 'إنشاء والتبديل' : 'Create & Switch Workspace'}
            </Button>
          </form>
        </Card>
      )}

      {/* Detail drawer (Design C): full workspace detail + prominent solid
          Switch footer for non-active workspaces. onSwitch is unchanged. */}
      {selectedWorkspace && (
        <DetailDrawer
          open={true}
          onClose={() => setSelectedWorkspaceId(null)}
          closeLabel={isArabic ? 'إغلاق التفاصيل' : 'Close details'}
          title={
            <span className="flex items-center gap-3">
              <Avatar name={selectedWorkspace.workspace.name} size="lg" />
              <span className="min-w-0">
                <span className="block truncate">{selectedWorkspace.workspace.name}</span>
                <span className="block text-xs font-medium text-ink-muted truncate">
                  {formatWorkspaceRoleLabel(
                    selectedWorkspace.membership.role,
                    selectedWorkspace.workspace.type,
                    isArabic,
                  )}{' '}
                  ·{' '}
                  {selectedWorkspace.workspace.type === 'BUSINESS' ? 'Business' : 'Personal'}
                </span>
              </span>
            </span>
          }
          footer={
            !selectedIsActive ? (
              <Button
                variant="primary"
                size="md"
                className="w-full font-semibold"
                disabled={busy}
                onClick={() => void onSwitch(selectedWorkspace.workspace.id)}
              >
                {isArabic ? 'تبديل' : 'Switch'}
              </Button>
            ) : undefined
          }
        >
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <PlanPill planCode={selectedWorkspace.workspace.planCode} />
              {selectedIsActive && (
                <Badge tone="success" className="rounded-full">
                  {isArabic ? 'نشط' : 'Active'}
                </Badge>
              )}
            </div>
            <DetailFieldGrid>
              <DetailField label={isArabic ? 'المقاعد' : 'Seats'}>
                <span className="tabular-nums">
                  {selectedWorkspace.seats.usedSeats} /{' '}
                  {selectedWorkspace.seats.seatsPurchased} (
                  {selectedWorkspace.seats.activeMembers}{' '}
                  {isArabic ? 'نشط' : 'active'},{' '}
                  {selectedWorkspace.seats.pendingInvites}{' '}
                  {isArabic ? 'دعوات معلّقة' : 'pending invites'})
                </span>
              </DetailField>
              <DetailField label={isArabic ? 'النوع' : 'Type'}>
                {formatEnumLabel(selectedWorkspace.workspace.type)}
              </DetailField>
              {selectedWorkspace.membership.jobTitle && (
                <DetailField label={isArabic ? 'المسمى الوظيفي' : 'Job title'}>
                  <span className="break-words">
                    {selectedWorkspace.membership.jobTitle}
                  </span>
                </DetailField>
              )}
              {selectedWorkspace.membership.department && (
                <DetailField label={isArabic ? 'القسم' : 'Department'}>
                  <span className="break-words">
                    {selectedWorkspace.membership.department}
                  </span>
                </DetailField>
              )}
            </DetailFieldGrid>
            <DetailField label={isArabic ? 'المزايا' : 'Entitlements'}>
              <span className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['Payroll', selectedWorkspace.entitlements.payroll],
                    ['SSO', selectedWorkspace.entitlements.sso],
                    ['Audit', selectedWorkspace.entitlements.audit],
                    ['Multi-Branch', selectedWorkspace.entitlements.multiBranch],
                    ['Claims & Vault', selectedWorkspace.entitlements.claimsVault],
                  ] as Array<[string, boolean]>
                ).map(([label, enabled]) => (
                  <Badge
                    key={label}
                    tone={enabled ? 'success' : 'neutral'}
                    className="rounded-full"
                  >
                    {label}
                  </Badge>
                ))}
              </span>
            </DetailField>
          </div>
        </DetailDrawer>
      )}
    </div>
  );
};
