import React, { useId, useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { Calculator, ChevronRight, PlugZap, RefreshCw, ShieldAlert } from 'lucide-react';
import { IntegrationConfigItem, OutboxJobRecord, OutboxQueueStats } from '../../api/client';
import { EosbResult, PayrollAnomalyReport } from '../../api/copilotApi';
import { PayrollRunRecord } from '../../api/client';
import { formatCompactDate } from '../../utils/compactDate';
import { formatEnumLabel, formatPeriodLabel } from '../../utils/format';
import { Avatar } from '../ui/Avatar';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card, CardContent, CardHeader } from '../ui/Card';
import { DataTable, DataTableColumnHeader, compactTableClassName } from '../ui/DataTable';
import { DetailDrawer, DetailField, DetailFieldGrid } from '../ui/DetailDrawer';
import { FormField, inputClassName, Select } from '../ui/FormControls';
import { EmptyState } from '../ui/StateNotice';
import { cn } from '../ui/cn';

/**
 * The stored outbox `lastError` is an operator-grade string: it can name
 * environment variables and internal transport detail (e.g. "Email transport
 * not configured (set EMAIL_WEBHOOK_URL); message not sent."). This panel is
 * client-facing, so raw errors are never rendered — they are mapped to a
 * customer-safe label. Platform-facing views keep the full detail.
 */
function customerSafeJobError(job: OutboxJobRecord, isArabic: boolean): string {
  const raw = (job.lastError ?? '').toLowerCase();
  if (!raw) {
    return isArabic ? 'لا يوجد سبب مسجّل.' : 'No error recorded.';
  }
  if (raw.includes('not configured') || raw.includes('webhook')) {
    return isArabic
      ? 'فشل التسليم — خدمة البريد غير متاحة.'
      : 'Delivery failed — email service unavailable.';
  }
  return isArabic ? 'فشل التسليم.' : 'Delivery failed.';
}

/**
 * Design A+C for the tools lists (integrations, failed delivery jobs,
 * anomaly flags): compact dense tables, distinct-colour provider/status/
 * severity pills, compact dates, 1-line truncation, chevron, no action
 * buttons in rows; row click / Enter / Space opens a DetailDrawer with
 * the full record and the prominent solid actions in its footer.
 * Handlers and their busy/disabled rules are unchanged.
 *
 * Exception (kept inline, compact): the EOSB calculator is a form —
 * its inputs and result must stay together for editing — and the queue
 * summary / retry / drain / audit controls are section-level actions,
 * not per-row actions, so they stay in their card headers.
 */
const PROVIDER_PILL_CLASSES: Record<string, string> = {
  TEAMS: 'bg-violet-500/15 text-violet-700 dark:text-violet-300',
  OUTLOOK: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  ENTRA_SSO: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300',
  EMAIL: 'bg-teal-500/15 text-teal-800 dark:text-teal-300',
  PUSH: 'bg-orange-500/15 text-orange-800 dark:text-orange-300',
};

const JOB_STATUS_PILL_CLASSES: Record<string, string> = {
  DEAD: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
  FAILED: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  PENDING: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  RUNNING: 'bg-violet-500/15 text-violet-700 dark:text-violet-300',
  DELIVERED: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300',
  CANCELLED: 'bg-slate-500/15 text-slate-700 dark:text-slate-300',
};

const SEVERITY_PILL_CLASSES: Record<string, string> = {
  HIGH: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
  MEDIUM: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  LOW: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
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

const OpenChevron: React.FC = () => (
  <ChevronRight
    size={16}
    aria-hidden="true"
    className="inline-block text-ink-muted rtl:rotate-180"
  />
);

function integrationActivity(cfg: IntegrationConfigItem, isArabic: boolean): string {
  if (cfg.lastErrorMessage) {
    return `${isArabic ? 'آخر خطأ:' : 'Last error:'} ${cfg.lastErrorMessage}`;
  }
  if (cfg.lastSuccessAt) {
    return `${isArabic ? 'آخر نجاح:' : 'Last OK:'} ${new Date(
      cfg.lastSuccessAt,
    ).toLocaleTimeString()}`;
  }
  return isArabic ? 'جاهز للإرسال' : 'Ready for dispatch';
}

type AnomalyItem = PayrollAnomalyReport['anomalies'][number];

interface PayrollToolsSectionProps {
  /** Which card to render — Payroll P-B puts Integrations & Outbox,
   * the anomaly guard (Payroll Run tab) and the EOSB calculator on
   * separate pill tabs. Defaults to all (legacy stacking). */
  part?: 'all' | 'integrations' | 'anomaly' | 'eosb';
  isArabic: boolean;
  integrations: IntegrationConfigItem[];
  failedJobs: OutboxJobRecord[];
  queueStats: OutboxQueueStats | null;
  drainingQueue: boolean;
  busyKey?: string | null;
  onDrainQueue: () => Promise<void>;
  onReplayJob: (jobId: string) => Promise<void>;
  onRetryOutbox: () => Promise<void>;
  onToggleProvider: (provider: 'TEAMS' | 'OUTLOOK' | 'ENTRA_SSO', enabled: boolean) => Promise<void>;
  onTestProvider: (provider: 'TEAMS' | 'OUTLOOK' | 'ENTRA_SSO') => Promise<void>;
  activeRun: PayrollRunRecord | null;
  busyAction: boolean;
  auditingAnomaly: boolean;
  anomalyReport: PayrollAnomalyReport | null;
  onRunAnomalyAudit: () => Promise<void>;
  eosbCountry: 'SA' | 'AE';
  setEosbCountry: (v: 'SA' | 'AE') => void;
  eosbTermType: 'TERMINATION' | 'RESIGNATION';
  setEosbTermType: (v: 'TERMINATION' | 'RESIGNATION') => void;
  eosbBasic: string;
  setEosbBasic: (v: string) => void;
  eosbTotal: string;
  setEosbTotal: (v: string) => void;
  eosbYears: string;
  setEosbYears: (v: string) => void;
  eosbResult: EosbResult | null;
  onCalculateEosb: () => Promise<void>;
}

export const PayrollToolsSection: React.FC<PayrollToolsSectionProps> = ({
  part = 'all',
  isArabic,
  integrations,
  failedJobs,
  queueStats,
  drainingQueue,
  busyKey = null,
  onDrainQueue,
  onReplayJob,
  onRetryOutbox,
  onToggleProvider,
  onTestProvider,
  activeRun,
  busyAction,
  auditingAnomaly,
  anomalyReport,
  onRunAnomalyAudit,
  eosbCountry,
  setEosbCountry,
  eosbTermType,
  setEosbTermType,
  eosbBasic,
  setEosbBasic,
  eosbTotal,
  setEosbTotal,
  eosbYears,
  setEosbYears,
  eosbResult,
  onCalculateEosb,
}) => {
  const countryId = useId();
  const termTypeId = useId();
  const basicId = useId();
  const totalId = useId();
  const yearsId = useId();

  const [selectedProvider, setSelectedProvider] = useState<string | null>(null);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [selectedAnomalyIndex, setSelectedAnomalyIndex] = useState<number | null>(null);

  const selectedIntegration = selectedProvider
    ? (integrations.find((cfg) => cfg.provider === selectedProvider) ?? null)
    : null;
  const selectedJob = selectedJobId
    ? (failedJobs.find((job) => job.id === selectedJobId) ?? null)
    : null;
  const selectedAnomaly: AnomalyItem | null =
    selectedAnomalyIndex !== null && anomalyReport
      ? (anomalyReport.anomalies[selectedAnomalyIndex] ?? null)
      : null;

  const integrationColumns = useMemo<ColumnDef<IntegrationConfigItem>[]>(
    () => [
      {
        accessorKey: 'provider',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'المزوّد' : 'Provider'}
          />
        ),
        meta: { label: isArabic ? 'المزوّد' : 'Provider' },
        cell: ({ row }) => (
          <Pill className={PROVIDER_PILL_CLASSES[row.original.provider]}>
            {formatEnumLabel(row.original.provider)}
          </Pill>
        ),
      },
      {
        accessorKey: 'enabled',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'الحالة' : 'Status'} />
        ),
        meta: { label: isArabic ? 'الحالة' : 'Status' },
        cell: ({ row }) =>
          row.original.enabled ? (
            <Pill className="bg-emerald-500/15 text-emerald-800 dark:text-emerald-300">
              {isArabic ? 'مفعّل' : 'Enabled'}
            </Pill>
          ) : (
            <Pill className="bg-slate-500/15 text-slate-700 dark:text-slate-300">
              {isArabic ? 'معطّل' : 'Disabled'}
            </Pill>
          ),
      },
      {
        id: 'activity',
        enableSorting: false,
        header: () => (isArabic ? 'آخر نشاط' : 'Last activity'),
        meta: {
          label: isArabic ? 'آخر نشاط' : 'Last activity',
          cellClassName: 'max-w-[360px]',
        },
        cell: ({ row }) => {
          const activity = integrationActivity(row.original, isArabic);
          return (
            <p className="truncate text-ink-secondary tabular-nums" title={activity}>
              {activity}
            </p>
          );
        },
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
        cell: () => <OpenChevron />,
      },
    ],
    [isArabic],
  );

  const jobColumns = useMemo<ColumnDef<OutboxJobRecord>[]>(
    () => [
      {
        accessorKey: 'provider',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'المزوّد' : 'Provider'}
          />
        ),
        meta: { label: isArabic ? 'المزوّد' : 'Provider' },
        cell: ({ row }) => (
          <Pill className={PROVIDER_PILL_CLASSES[row.original.provider]}>
            {formatEnumLabel(row.original.provider)}
          </Pill>
        ),
      },
      {
        accessorKey: 'eventType',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'الحدث' : 'Event'} />
        ),
        meta: {
          label: isArabic ? 'الحدث' : 'Event',
          cellClassName: 'max-w-[220px]',
        },
        cell: ({ row }) => (
          <p
            className="truncate font-semibold text-ink-primary"
            title={row.original.eventType}
          >
            {formatEnumLabel(row.original.eventType)}
          </p>
        ),
      },
      {
        accessorKey: 'status',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'الحالة' : 'Status'} />
        ),
        meta: { label: isArabic ? 'الحالة' : 'Status' },
        cell: ({ row }) => (
          <Pill className={JOB_STATUS_PILL_CLASSES[row.original.status]}>
            {row.original.status === 'DEAD'
              ? isArabic
                ? 'متوقفة'
                : 'Dead'
              : isArabic
                ? 'فاشلة'
                : 'Failed'}
          </Pill>
        ),
      },
      {
        accessorKey: 'attempts',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'المحاولات' : 'Attempts'}
          />
        ),
        meta: {
          label: isArabic ? 'المحاولات' : 'Attempts',
          cellClassName: 'tabular-nums text-ink-secondary whitespace-nowrap',
        },
        cell: ({ row }) => `${row.original.attempts}/${row.original.maxAttempts}`,
      },
      {
        id: 'error',
        enableSorting: false,
        header: () => (isArabic ? 'السبب' : 'Reason'),
        meta: {
          label: isArabic ? 'السبب' : 'Reason',
          cellClassName: 'max-w-[280px]',
        },
        cell: ({ row }) => {
          const reason = customerSafeJobError(row.original, isArabic);
          return (
            <p className="truncate text-ink-secondary" title={reason}>
              {reason}
            </p>
          );
        },
      },
      {
        accessorKey: 'runAt',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'المحاولة التالية' : 'Next retry'}
          />
        ),
        meta: {
          label: isArabic ? 'المحاولة التالية' : 'Next retry',
          cellClassName: 'tabular-nums text-ink-secondary whitespace-nowrap',
        },
        cell: ({ row }) =>
          row.original.status === 'DEAD'
            ? '—'
            : formatCompactDate(row.original.runAt, isArabic),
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
        cell: () => <OpenChevron />,
      },
    ],
    [isArabic],
  );

  const anomalyColumns = useMemo<ColumnDef<AnomalyItem>[]>(
    () => [
      {
        accessorKey: 'severity',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'الخطورة' : 'Severity'}
          />
        ),
        meta: { label: isArabic ? 'الخطورة' : 'Severity' },
        cell: ({ row }) => (
          <Pill className={SEVERITY_PILL_CLASSES[row.original.severity]}>
            {formatEnumLabel(row.original.severity)}
          </Pill>
        ),
      },
      {
        id: 'employee',
        accessorFn: (row) => row.employeeName || row.code,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'الموظف / الرمز' : 'Employee / Code'}
          />
        ),
        meta: { label: isArabic ? 'الموظف / الرمز' : 'Employee / Code' },
        cell: ({ row }) => {
          const name = row.original.employeeName || row.original.code;
          return (
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar name={name} size="md" />
              <div className="flex flex-col min-w-0">
                <span className="font-semibold text-ink-primary truncate">{name}</span>
                <span className="text-[11px] text-ink-muted truncate">
                  {formatEnumLabel(row.original.code)}
                </span>
              </div>
            </div>
          );
        },
      },
      {
        id: 'message',
        enableSorting: false,
        header: () => (isArabic ? 'التنبيه' : 'Flag'),
        meta: {
          label: isArabic ? 'التنبيه' : 'Flag',
          cellClassName: 'max-w-[320px]',
        },
        cell: ({ row }) => (
          <p className="truncate text-ink-secondary" title={row.original.message}>
            {row.original.message}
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
        cell: () => <OpenChevron />,
      },
    ],
    [isArabic],
  );

  return (
    <div className="space-y-6">
      {/* Microsoft 365 & Enterprise Integrations Panel */}
      {(part === 'all' || part === 'integrations') && integrations.length === 0 && (
        <Card padding="md">
          <EmptyState
            icon={<PlugZap size={20} />}
            title={
              isArabic
                ? 'لا توجد تكاملات مهيأة بعد.'
                : 'No integrations configured yet.'
            }
            description={
              isArabic
                ? 'ستظهر تكاملات Teams وOutlook وEntra ID وطابور التسليم هنا بعد تهيئتها.'
                : 'Teams, Outlook and Entra ID integrations and the delivery queue will appear here once configured.'
            }
          />
        </Card>
      )}
      {(part === 'all' || part === 'integrations') && integrations.length > 0 && (
        <Card>
          <CardHeader
            title={
              <span className="inline-flex items-center gap-2">
                <PlugZap size={18} className="text-brand-600 dark:text-brand-400" aria-hidden="true" />
                <span>
                  {isArabic
                    ? 'تكاملات مايكروسوفت 365 والمؤسسة (M7.3–M7.7)'
                    : 'Microsoft 365 & Enterprise Integrations (Teams, Outlook, Entra ID)'}
                </span>
              </span>
            }
            action={
              <Button
                variant="secondary"
                size="sm"
                loading={busyKey === 'retry-outbox'}
                disabled={busyKey !== null || !queueStats || queueStats.pending === 0}
                title={
                  queueStats && queueStats.pending === 0
                    ? isArabic
                      ? 'لا توجد مهام قيد الانتظار'
                      : 'Nothing pending in the queue'
                    : undefined
                }
                onClick={() => void onRetryOutbox()}
              >
                {busyKey !== 'retry-outbox' && <RefreshCw size={13} aria-hidden="true" />}
                <span>
                  {isArabic ? 'إعادة محاولة المهام الفاشلة' : 'Retry Queued Outbox'}
                </span>
              </Button>
            }
          />
          <CardContent>
            {/* Mobile compact rows (< md): tap opens the detail drawer */}
            <div className="md:hidden divide-y divide-line/80">
              {integrations.map((cfg) => (
                <button
                  key={`mobile-integration-${cfg.provider}`}
                  type="button"
                  onClick={() => setSelectedProvider(cfg.provider)}
                  aria-label={
                    isArabic
                      ? `فتح تفاصيل تكامل ${formatEnumLabel(cfg.provider)}`
                      : `Open ${formatEnumLabel(cfg.provider)} integration details`
                  }
                  className={cn(
                    'flex w-full items-center gap-2.5 px-1 py-2.5 text-start transition-colors hover:bg-surface-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400',
                    selectedProvider === cfg.provider &&
                      'bg-brand-50/70 dark:bg-brand-400/10',
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <Pill className={cn('shrink-0', PROVIDER_PILL_CLASSES[cfg.provider])}>
                        {formatEnumLabel(cfg.provider)}
                      </Pill>
                      {cfg.enabled ? (
                        <Pill className="shrink-0 bg-emerald-500/15 text-emerald-800 dark:text-emerald-300">
                          {isArabic ? 'مفعّل' : 'Enabled'}
                        </Pill>
                      ) : (
                        <Pill className="shrink-0 bg-slate-500/15 text-slate-700 dark:text-slate-300">
                          {isArabic ? 'معطّل' : 'Disabled'}
                        </Pill>
                      )}
                    </span>
                    <span className="mt-1 block truncate text-[11px] text-ink-muted tabular-nums">
                      {integrationActivity(cfg, isArabic)}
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
              columns={integrationColumns}
              data={integrations}
              getRowId={(cfg) => cfg.provider}
              isArabic={isArabic}
              containerClassName="hidden md:block"
              tableClassName={cn(compactTableClassName, 'min-w-[560px]')}
              onRowClick={(cfg) => setSelectedProvider(cfg.provider)}
              rowClassName={(cfg) =>
                selectedProvider === cfg.provider
                  ? 'bg-brand-50/70 dark:bg-brand-400/10'
                  : ''
              }
            />

            <div className="mt-6 border-t border-line pt-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-ink-primary">
                    {isArabic ? 'طابور التسليم والمهام الفاشلة' : 'Outbound Delivery Queue'}
                  </h3>
                  <p className="text-xs text-ink-secondary mt-1 tabular-nums">
                    {isArabic
                      ? `قيد الانتظار ${queueStats?.pending ?? 0} · قيد التنفيذ ${queueStats?.running ?? 0} · مسلّمة ${queueStats?.delivered ?? 0} · فاشلة ${queueStats?.failed ?? 0} · متوقفة ${queueStats?.dead ?? 0}`
                      : `Pending ${queueStats?.pending ?? 0} · Running ${queueStats?.running ?? 0} · Delivered ${queueStats?.delivered ?? 0} · Failed ${queueStats?.failed ?? 0} · Dead ${queueStats?.dead ?? 0}`}
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={drainingQueue}
                  disabled={!queueStats || queueStats.pending === 0}
                  title={
                    queueStats && queueStats.pending === 0
                      ? isArabic
                        ? 'لا توجد مهام قيد الانتظار'
                        : 'Nothing pending in the queue'
                      : undefined
                  }
                  onClick={() => void onDrainQueue()}
                >
                  <RefreshCw size={13} aria-hidden="true" />
                  {isArabic ? 'تشغيل الطابور الآن' : 'Run Queue Now'}
                </Button>
              </div>

              {failedJobs.length === 0 ? (
                <p className="rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200">
                  {isArabic
                    ? 'لا توجد مهام فاشلة أو متوقفة.'
                    : 'No failed or dead-lettered jobs.'}
                </p>
              ) : (
                <>
                  {/* Mobile compact rows (< md) */}
                  <div className="md:hidden divide-y divide-line/80">
                    {failedJobs.map((job) => (
                      <button
                        key={`mobile-job-${job.id}`}
                        type="button"
                        onClick={() => setSelectedJobId(job.id)}
                        aria-label={
                          isArabic
                            ? `فتح تفاصيل مهمة ${formatEnumLabel(job.provider)} ${formatEnumLabel(job.eventType)}`
                            : `Open ${formatEnumLabel(job.provider)} ${formatEnumLabel(job.eventType)} job details`
                        }
                        className={cn(
                          'flex w-full items-center gap-2.5 px-1 py-2.5 text-start transition-colors hover:bg-surface-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400',
                          selectedJobId === job.id && 'bg-brand-50/70 dark:bg-brand-400/10',
                        )}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5">
                            <Pill
                              className={cn('shrink-0', PROVIDER_PILL_CLASSES[job.provider])}
                            >
                              {formatEnumLabel(job.provider)}
                            </Pill>
                            <span className="truncate text-sm font-semibold text-ink-primary">
                              {formatEnumLabel(job.eventType)}
                            </span>
                          </span>
                          <span className="mt-0.5 block truncate text-[11px] text-ink-muted tabular-nums">
                            {job.attempts}/{job.maxAttempts} ·{' '}
                            {customerSafeJobError(job, isArabic)}
                          </span>
                          <span className="mt-1 block">
                            <Pill className={JOB_STATUS_PILL_CLASSES[job.status]}>
                              {job.status === 'DEAD'
                                ? isArabic
                                  ? 'متوقفة'
                                  : 'Dead'
                                : isArabic
                                  ? 'فاشلة'
                                  : 'Failed'}
                            </Pill>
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
                    columns={jobColumns}
                    data={failedJobs}
                    getRowId={(job) => job.id}
                    enableColumnVisibility
                    pageSize={15}
                    isArabic={isArabic}
                    containerClassName="hidden md:block"
                    tableClassName={cn(compactTableClassName, 'min-w-[760px]')}
                    onRowClick={(job) => setSelectedJobId(job.id)}
                    rowClassName={(job) =>
                      selectedJobId === job.id ? 'bg-brand-50/70 dark:bg-brand-400/10' : ''
                    }
                  />
                </>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Payroll Anomaly Guard & KSA/UAE EOSB Calculator */}
      <div className={part === 'all' ? 'grid grid-cols-1 lg:grid-cols-2 gap-4' : ''}>
        {(part === 'all' || part === 'anomaly') && (
        <Card>
          <CardHeader
            title={
              <span className="inline-flex items-center gap-2">
                <ShieldAlert size={17} className="text-brand-600 dark:text-brand-400" aria-hidden="true" />
                <span>{isArabic ? 'فحص شذوذ مسير الرواتب' : 'Payroll Anomaly Guard'}</span>
              </span>
            }
            action={
              <Button
                variant="primary"
                size="sm"
                loading={auditingAnomaly}
                disabled={!activeRun || busyAction || auditingAnomaly}
                onClick={() => void onRunAnomalyAudit()}
              >
                {isArabic ? 'تدقيق المسير' : 'Run Anomaly Audit'}
              </Button>
            }
          />
          <CardContent className="space-y-3">
            {!activeRun && (
              <p className="text-xs text-ink-secondary">
                {isArabic
                  ? 'قم بإعداد مسير رواتب أولاً لتشغيل التدقيق.'
                  : 'Prepare a payroll run for this period to audit anomalies.'}
              </p>
            )}
            {anomalyReport && (
              <div className="space-y-3 text-xs">
                <p className="font-semibold text-ink-primary tabular-nums">
                  {anomalyReport.anomalyCount === 0
                    ? isArabic
                      ? 'لا توجد مؤشرات شذوذ — آمن للقفل.'
                      : 'No anomalies detected — safe to lock.'
                    : isArabic
                      ? `تم العثور على ${anomalyReport.anomalyCount} تنبيهات للفترة ${formatPeriodLabel(anomalyReport.period)}:`
                      : `${anomalyReport.anomalyCount} flag(s) found for ${formatPeriodLabel(anomalyReport.period)}:`}
                </p>
                {anomalyReport.anomalies.length > 0 && (
                  <>
                    {/* Mobile compact rows (< md) */}
                    <div className="md:hidden divide-y divide-line/80">
                      {anomalyReport.anomalies.map((anomaly, idx) => {
                        const name = anomaly.employeeName || anomaly.code;
                        return (
                          <button
                            key={`mobile-anomaly-${idx}`}
                            type="button"
                            onClick={() => setSelectedAnomalyIndex(idx)}
                            aria-label={
                              isArabic
                                ? `فتح تفاصيل تنبيه ${name}`
                                : `Open anomaly details for ${name}`
                            }
                            className={cn(
                              'flex w-full items-center gap-2.5 px-1 py-2.5 text-start transition-colors hover:bg-surface-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400',
                              selectedAnomalyIndex === idx &&
                                'bg-brand-50/70 dark:bg-brand-400/10',
                            )}
                          >
                            <Avatar name={name} size="md" />
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center gap-1.5">
                                <span className="truncate text-sm font-semibold text-ink-primary">
                                  {name}
                                </span>
                                <Pill
                                  className={cn(
                                    'shrink-0',
                                    SEVERITY_PILL_CLASSES[anomaly.severity],
                                  )}
                                >
                                  {formatEnumLabel(anomaly.severity)}
                                </Pill>
                              </span>
                              <span className="mt-0.5 block truncate text-[11px] text-ink-muted">
                                {anomaly.message}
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

                    {/* Desktop Structured Table (md+) */}
                    <DataTable
                      columns={anomalyColumns}
                      data={anomalyReport.anomalies}
                      getRowId={(_anomaly, index) => String(index)}
                      isArabic={isArabic}
                      containerClassName="hidden md:block"
                      tableClassName={cn(compactTableClassName, 'min-w-[480px]')}
                      onRowClick={(anomaly) =>
                        setSelectedAnomalyIndex(
                          anomalyReport.anomalies.indexOf(anomaly),
                        )
                      }
                      rowClassName={(anomaly) =>
                        selectedAnomalyIndex ===
                        anomalyReport.anomalies.indexOf(anomaly)
                          ? 'bg-brand-50/70 dark:bg-brand-400/10'
                          : ''
                      }
                    />
                  </>
                )}
              </div>
            )}
          </CardContent>
        </Card>
        )}

        {/* EOSB calculator: form-like, kept inline compact (see header note) */}
        {(part === 'all' || part === 'eosb') && (
        <Card className={part === 'eosb' ? 'max-w-4xl' : undefined}>
          <CardHeader
            title={
              <span className="inline-flex items-center gap-2">
                <Calculator size={17} className="text-brand-600 dark:text-brand-400" aria-hidden="true" />
                <span>
                  {isArabic
                    ? 'حاسبة مكافأة نهاية الخدمة (السعودية / الإمارات)'
                    : 'KSA & UAE EOSB Calculator'}
                </span>
              </span>
            }
          />
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <FormField label={isArabic ? 'الدولة' : 'Country'} htmlFor={countryId}>
                <Select
                  id={countryId}
                  value={eosbCountry}
                  onChange={(e) => setEosbCountry(e.target.value as 'SA' | 'AE')}
                  className="w-full"
                >
                  <option value="SA">{isArabic ? 'السعودية (SAR)' : 'KSA (SAR)'}</option>
                  <option value="AE">{isArabic ? 'الإمارات (AED)' : 'UAE (AED)'}</option>
                </Select>
              </FormField>

              <FormField label={isArabic ? 'سبب الانتهاء' : 'Termination Type'} htmlFor={termTypeId}>
                <Select
                  id={termTypeId}
                  value={eosbTermType}
                  onChange={(e) => setEosbTermType(e.target.value as 'TERMINATION' | 'RESIGNATION')}
                  className="w-full"
                >
                  <option value="TERMINATION">{isArabic ? 'إنهاء خدمات' : 'Termination'}</option>
                  <option value="RESIGNATION">{isArabic ? 'استقالة' : 'Resignation'}</option>
                </Select>
              </FormField>

              <FormField label={isArabic ? 'الراتب الأساسي' : 'Basic Salary'} htmlFor={basicId}>
                <input
                  id={basicId}
                  type="number"
                  value={eosbBasic}
                  onChange={(e) => setEosbBasic(e.target.value)}
                  placeholder="8000"
                  className={cn(inputClassName, 'tabular-nums')}
                />
              </FormField>

              <FormField label={isArabic ? 'الأجر الإجمالي' : 'Total Wage'} htmlFor={totalId}>
                <input
                  id={totalId}
                  type="number"
                  value={eosbTotal}
                  onChange={(e) => setEosbTotal(e.target.value)}
                  placeholder="10000"
                  className={cn(inputClassName, 'tabular-nums')}
                />
              </FormField>

              <FormField label={isArabic ? 'سنوات الخدمة' : 'Years of Service'} htmlFor={yearsId}>
                <input
                  id={yearsId}
                  type="number"
                  value={eosbYears}
                  onChange={(e) => setEosbYears(e.target.value)}
                  placeholder="5"
                  className={cn(inputClassName, 'tabular-nums')}
                />
              </FormField>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <Button
                variant="navy"
                size="sm"
                loading={busyKey === 'eosb'}
                disabled={
                  busyKey !== null ||
                  !(Number(eosbBasic) > 0) ||
                  !(Number(eosbTotal) > 0) ||
                  !(Number(eosbYears) > 0)
                }
                onClick={() => void onCalculateEosb()}
              >
                {isArabic ? 'احسب المكافأة' : 'Calculate EOSB'}
              </Button>
              {eosbResult && (
                <div className="text-end tabular-nums">
                  <span className="text-xs text-ink-secondary me-2">
                    {isArabic ? 'المستحق:' : 'Payable:'}
                  </span>
                  <span className="text-sm font-bold text-emerald-700 dark:text-emerald-400">
                    {eosbResult.payableAward.toLocaleString()} {eosbResult.currency}
                  </span>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
        )}
      </div>

      {/* Integration detail drawer (Design C): full details + solid actions */}
      {selectedIntegration && (
        <DetailDrawer
          open={true}
          onClose={() => setSelectedProvider(null)}
          closeLabel={isArabic ? 'إغلاق التفاصيل' : 'Close details'}
          title={
            <span className="flex items-center gap-2">
              <Pill className={PROVIDER_PILL_CLASSES[selectedIntegration.provider]}>
                {formatEnumLabel(selectedIntegration.provider)}
              </Pill>
              <span className="truncate">
                {isArabic ? 'تكامل' : 'Integration'}
              </span>
            </span>
          }
          footer={
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant={selectedIntegration.enabled ? 'warning' : 'success'}
                size="md"
                className="flex-1 min-w-[120px] font-semibold"
                loading={busyKey === `toggle:${selectedIntegration.provider}`}
                disabled={busyKey !== null}
                onClick={() =>
                  void onToggleProvider(
                    selectedIntegration.provider,
                    !selectedIntegration.enabled,
                  )
                }
              >
                {selectedIntegration.enabled
                  ? isArabic
                    ? 'تعطيل'
                    : 'Disable'
                  : isArabic
                    ? 'تفعيل'
                    : 'Enable'}
              </Button>
              <Button
                variant="primary"
                size="md"
                className="flex-1 min-w-[140px] font-semibold"
                loading={busyKey === `test:${selectedIntegration.provider}`}
                disabled={busyKey !== null}
                onClick={() => void onTestProvider(selectedIntegration.provider)}
              >
                {isArabic ? 'اختبار الاتصال' : 'Test Connection'}
              </Button>
            </div>
          }
        >
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <Pill className={PROVIDER_PILL_CLASSES[selectedIntegration.provider]}>
                {formatEnumLabel(selectedIntegration.provider)}
              </Pill>
              {selectedIntegration.enabled ? (
                <Pill className="bg-emerald-500/15 text-emerald-800 dark:text-emerald-300">
                  {isArabic ? 'مفعّل' : 'Enabled'}
                </Pill>
              ) : (
                <Pill className="bg-slate-500/15 text-slate-700 dark:text-slate-300">
                  {isArabic ? 'معطّل' : 'Disabled'}
                </Pill>
              )}
            </div>
            <DetailField label={isArabic ? 'آخر نشاط' : 'Last activity'}>
              <p className="whitespace-pre-wrap break-words text-ink-secondary tabular-nums">
                {integrationActivity(selectedIntegration, isArabic)}
              </p>
            </DetailField>
            {selectedIntegration.lastSuccessAt && (
              <DetailField label={isArabic ? 'آخر نجاح' : 'Last success'}>
                <span className="tabular-nums">
                  {formatCompactDate(selectedIntegration.lastSuccessAt, isArabic)}
                  {' · '}
                  {new Date(selectedIntegration.lastSuccessAt).toLocaleTimeString()}
                </span>
              </DetailField>
            )}
          </div>
        </DetailDrawer>
      )}

      {/* Failed-job detail drawer (Design C): full details + solid action */}
      {selectedJob && (
        <DetailDrawer
          open={true}
          onClose={() => setSelectedJobId(null)}
          closeLabel={isArabic ? 'إغلاق التفاصيل' : 'Close details'}
          title={
            <span className="flex items-center gap-2">
              <Pill className={PROVIDER_PILL_CLASSES[selectedJob.provider]}>
                {formatEnumLabel(selectedJob.provider)}
              </Pill>
              <span className="truncate" title={selectedJob.eventType}>{formatEnumLabel(selectedJob.eventType)}</span>
            </span>
          }
          footer={
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                size="md"
                className="flex-1 min-w-[140px] font-semibold"
                loading={busyKey === `replay:${selectedJob.id}`}
                disabled={busyKey !== null}
                onClick={() => void onReplayJob(selectedJob.id)}
              >
                <RefreshCw size={15} aria-hidden="true" />
                {isArabic ? 'إعادة المهمة' : 'Replay Job'}
              </Button>
            </div>
          }
        >
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <Pill className={PROVIDER_PILL_CLASSES[selectedJob.provider]}>
                {formatEnumLabel(selectedJob.provider)}
              </Pill>
              <Pill className={JOB_STATUS_PILL_CLASSES[selectedJob.status]}>
                {selectedJob.status === 'DEAD'
                  ? isArabic
                    ? 'متوقفة'
                    : 'Dead'
                  : isArabic
                    ? 'فاشلة'
                    : 'Failed'}
              </Pill>
              <Badge tone="neutral" className="rounded-full tabular-nums">
                {selectedJob.attempts}/{selectedJob.maxAttempts}
              </Badge>
            </div>
            <DetailFieldGrid>
              <DetailField label={isArabic ? 'الحدث' : 'Event'}>
                <span className="break-words" title={selectedJob.eventType}>{formatEnumLabel(selectedJob.eventType)}</span>
              </DetailField>
              <DetailField label={isArabic ? 'المحاولات' : 'Attempts'}>
                <span className="tabular-nums">
                  {selectedJob.attempts}/{selectedJob.maxAttempts}
                </span>
              </DetailField>
              {selectedJob.status !== 'DEAD' && (
                <DetailField label={isArabic ? 'المحاولة التالية' : 'Next retry'}>
                  <span className="tabular-nums">
                    {new Date(selectedJob.runAt).toLocaleString(
                      isArabic ? 'ar-SA' : 'en-US',
                    )}
                  </span>
                </DetailField>
              )}
              <DetailField label={isArabic ? 'تاريخ الإنشاء' : 'Created'}>
                <span className="tabular-nums">
                  {formatCompactDate(selectedJob.createdAt, isArabic)}
                </span>
              </DetailField>
            </DetailFieldGrid>
            <DetailField label={isArabic ? 'السبب' : 'Reason'}>
              <p className="whitespace-pre-wrap text-ink-secondary">
                {customerSafeJobError(selectedJob, isArabic)}
              </p>
            </DetailField>
          </div>
        </DetailDrawer>
      )}

      {/* Anomaly detail drawer (Design C): full flag, no actions */}
      {selectedAnomaly && anomalyReport && (
        <DetailDrawer
          open={true}
          onClose={() => setSelectedAnomalyIndex(null)}
          closeLabel={isArabic ? 'إغلاق التفاصيل' : 'Close details'}
          title={
            <span className="flex items-center gap-3">
              <Avatar
                name={selectedAnomaly.employeeName || selectedAnomaly.code}
                size="lg"
              />
              <span className="min-w-0">
                <span className="block truncate">
                  {selectedAnomaly.employeeName || formatEnumLabel(selectedAnomaly.code)}
                </span>
                <span className="block text-xs font-medium text-ink-muted">
                  {formatEnumLabel(selectedAnomaly.code)} · {formatPeriodLabel(anomalyReport.period)}
                </span>
              </span>
            </span>
          }
        >
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <Pill className={SEVERITY_PILL_CLASSES[selectedAnomaly.severity]}>
                {formatEnumLabel(selectedAnomaly.severity)}
              </Pill>
              <Badge tone="neutral" className="rounded-full tabular-nums">
                {formatPeriodLabel(anomalyReport.period)}
              </Badge>
            </div>
            <DetailField label={isArabic ? 'التنبيه' : 'Flag'}>
              <p className="whitespace-pre-wrap text-ink-secondary">
                {selectedAnomaly.message}
              </p>
            </DetailField>
            <DetailFieldGrid>
              <DetailField label={isArabic ? 'الرمز' : 'Code'}>
                {formatEnumLabel(selectedAnomaly.code)}
              </DetailField>
              <DetailField label={isArabic ? 'الفترة' : 'Period'}>
                <span className="tabular-nums">{formatPeriodLabel(anomalyReport.period)}</span>
              </DetailField>
            </DetailFieldGrid>
          </div>
        </DetailDrawer>
      )}
    </div>
  );
};
