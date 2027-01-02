import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import {
  CheckCircle2,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { AdminEmployee } from '../data/mockAdminData';
import {
  AdminClaimRecord,
  AdminDocumentRecord,
  decideAdminClaim,
  fetchAdminClaims,
  fetchAdminDocuments,
  drainOutboxQueue,
  fetchFailedOutboxJobs,
  fetchIntegrationConfigs,
  fetchOutboxQueueStats,
  fetchPayrollRuns,
  IntegrationConfigItem,
  lockPayrollRunApi,
  PayrollRunRecord,
  OutboxJobRecord,
  OutboxQueueStats,
  PayrollSummary,
  preparePayrollRunApi,
  replayOutboxJob,
  retryFailedIntegrations,
  reviewPayrollRunApi,
  sendDocumentExpiryReminders,
  testIntegrationConnection,
  toggleIntegrationProvider,
  verifyAdminDocument,
} from '../api/client';
import {
  auditPayrollAnomalies,
  calculateEosb,
  EosbResult,
  PayrollAnomalyReport,
} from '../api/copilotApi';
import { Avatar } from './ui/Avatar';
import { MonthPicker } from './ui/DatePickers';
import { Badge } from './ui/Badge';
import { Button } from './ui/Button';
import { Card, CardContent, CardHeader } from './ui/Card';
import { DataTable, DataTableColumnHeader, compactTableClassName } from './ui/DataTable';
import { DetailDrawer, DetailField, DetailFieldGrid } from './ui/DetailDrawer';
import { PageHeader } from './ui/PageHeader';
import { PillTabs, PillTabPanel } from './ui/PillTabs';
import { buildTabSearch, parseTabParam } from '../utils/pillTabs';
import { EmptyState, NoticeTone } from './ui/StateNotice';
import { useToast } from './ui/ToastProvider';
import { cn } from './ui/cn';
import { formatEnumLabel } from '../utils/format';
import { ClaimsAndVaultSection } from './payroll/ClaimsAndVaultSection';
import { PayrollToolsSection } from './payroll/PayrollToolsSection';

interface PayrollViewProps {
  onExportWps: (month?: string) => void;
  exportingWps?: boolean;
  isArabic: boolean;
  employees: AdminEmployee[];
  payroll: PayrollSummary;
}

/**
 * Payroll P-B (Talha's pick): sticky top pill tabs, one section visible
 * at a time, deep-linkable via ?tab=. Mapping from the old stacked
 * sections — Overview: Mudad hero + KPI cards + real attention counts;
 * Payroll Run: period pipeline + KPI cards + anomaly guard;
 * WPS & Payslips: Mudad WPS ledger (row-click payslip drawer);
 * Claims / Document Vault: the two ClaimsAndVault cards split;
 * EOSB Calculator / Integrations & Outbox: the PayrollTools cards split.
 * Section components, handlers and A+C tables/drawers are unchanged.
 */
type PayrollTab =
  | 'overview'
  | 'run'
  | 'wps'
  | 'claims'
  | 'vault'
  | 'eosb'
  | 'integrations';

const PAYROLL_TABS: readonly PayrollTab[] = [
  'overview',
  'run',
  'wps',
  'claims',
  'vault',
  'eosb',
  'integrations',
];

/**
 * Design A+C: the WPS ledger / payslips list is a compact dense table
 * (inline identity, distinct-colour run-status pill, compact money,
 * 1-line truncation, chevron, no action buttons in rows); row click /
 * Enter / Space opens a DetailDrawer with the full payslip breakdown.
 * Exception (kept inline, compact): the period run pipeline
 * (prepare / review / lock) and KPI cards are form-like section
 * controls for the selected period, not a per-row list — there is no
 * separate payroll-runs list in this view — so they stay inline.
 * Handlers and their busy/disabled rules are unchanged.
 */
const RUN_STATUS_PILL_CLASSES: Record<string, string> = {
  PREPARED: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  REVIEWED: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  LOCKED: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300',
};

const RunStatusPill: React.FC<{ status: string; isArabic?: boolean }> = ({
  status,
  isArabic = false,
}) => (
  <span
    className={cn(
      'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold',
      RUN_STATUS_PILL_CLASSES[status] ?? 'bg-surface-subtle text-ink-secondary',
    )}
  >
    {formatEnumLabel(status, isArabic)}
  </span>
);

function formatMoneySar(value: number): string {
  return value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export const PayrollView: React.FC<PayrollViewProps> = ({
  onExportWps,
  exportingWps = false,
  isArabic,
  employees,
  payroll,
}) => {
  const { totals } = payroll;
  const defaultPeriod = `${new Date().getFullYear()}-${String(
    new Date().getMonth() + 1,
  ).padStart(2, '0')}`;
  const toast = useToast();
  const [selectedPeriod, setSelectedPeriod] = useState(defaultPeriod);
  const [activeTab, setActiveTab] = useState<PayrollTab>(() =>
    typeof window === 'undefined'
      ? 'run'
      : parseTabParam(window.location.search, PAYROLL_TABS, 'run'),
  );
  const selectTab = useCallback((tab: PayrollTab) => {
    setActiveTab(tab);
    if (typeof window !== 'undefined') {
      const next = `${window.location.pathname}${buildTabSearch(
        window.location.search,
        tab,
      )}`;
      if (`${window.location.pathname}${window.location.search}` !== next) {
        window.history.pushState({ tab: 'payroll', payrollTab: tab }, '', next);
      }
    }
  }, []);
  useEffect(() => {
    const onPopState = () =>
      setActiveTab(parseTabParam(window.location.search, PAYROLL_TABS, 'run'));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  const [runs, setRuns] = useState<PayrollRunRecord[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationConfigItem[]>([]);
  const [failedJobs, setFailedJobs] = useState<OutboxJobRecord[]>([]);
  const [queueStats, setQueueStats] = useState<OutboxQueueStats | null>(null);
  const [drainingQueue, setDrainingQueue] = useState(false);
  const [claims, setClaims] = useState<AdminClaimRecord[]>([]);
  const [documents, setDocuments] = useState<AdminDocumentRecord[]>([]);
  // Action outcomes float as toasts: the old inline banner rendered below the
  // period cards, far from the button that produced it.
  const notifyStatus = useCallback(
    (next: { tone: NoticeTone; message: string } | null) => {
      if (next) toast.notify(next.message, next.tone);
    },
    [toast],
  );
  const [busyAction, setBusyAction] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const busyActionRef = useRef(false);
  const busyKeyRef = useRef<string | null>(null);
  const drainingQueueRef = useRef(false);
  const auditingAnomalyRef = useRef(false);
  const [auditingAnomaly, setAuditingAnomaly] = useState(false);
  const [anomalyReport, setAnomalyReport] = useState<PayrollAnomalyReport | null>(null);
  const [eosbCountry, setEosbCountry] = useState<'SA' | 'AE'>('SA');
  const [eosbTermType, setEosbTermType] = useState<'TERMINATION' | 'RESIGNATION'>('TERMINATION');
  const [eosbBasic, setEosbBasic] = useState('8000');
  const [eosbTotal, setEosbTotal] = useState('10000');
  const [eosbYears, setEosbYears] = useState('5');
  const [eosbResult, setEosbResult] = useState<EosbResult | null>(null);
  const [selectedLedgerId, setSelectedLedgerId] = useState<string | null>(null);
  const runsSeqRef = useRef(0);
  const auditSeqRef = useRef(0);

  const upsertRunRecord = (record: PayrollRunRecord | null | undefined) => {
    if (!record || !record.id) return;
    setRuns((prev) => {
      const idx = prev.findIndex((r) => r.id === record.id || r.period === record.period);
      if (idx === -1) return [record, ...prev];
      const next = [...prev];
      next[idx] = record;
      return next;
    });
  };

  const loadPhase11Data = async () => {
    const seq = ++runsSeqRef.current;
    const [runList, intData, claimList, docList, failed, stats] = await Promise.all([
      fetchPayrollRuns().catch(() => null),
      fetchIntegrationConfigs().catch(() => ({
        configs: [] as IntegrationConfigItem[],
        outboxSummary: [],
      })),
      fetchAdminClaims().catch(() => [] as AdminClaimRecord[]),
      fetchAdminDocuments().catch(() => [] as AdminDocumentRecord[]),
      fetchFailedOutboxJobs().catch(() => [] as OutboxJobRecord[]),
      fetchOutboxQueueStats().catch(() => null),
    ]);
    if (runsSeqRef.current !== seq) return;
    if (Array.isArray(runList)) {
      setRuns(runList);
    }
    setIntegrations(intData.configs || []);
    setClaims(claimList);
    setDocuments(docList);
    setFailedJobs(failed);
    setQueueStats(stats);
  };

  useEffect(() => {
    void loadPhase11Data();
  }, []);

  const activeRun = runs.find((r) => r.period === selectedPeriod) || null;
  const isRunLocked = activeRun?.status === 'LOCKED';
  const netColumnLabel = isRunLocked
    ? isArabic
      ? 'الصافي المودع'
      : 'Net Disbursed'
    : isArabic
      ? 'الصافي المتوقع'
      : 'Projected Net';
  const displayTotals = activeRun?.totals ?? totals;
  const ledgerRows =
    activeRun?.payslips && activeRun.payslips.length > 0
      ? activeRun.payslips.map((slip) => ({
          id: slip.id,
          employeeId: slip.employee.employeeId,
          nationalOrIqamaId:
            slip.employee.nationalOrIqamaId ||
            employees.find((e) => e.employeeId === slip.employee.employeeId)?.nationalOrIqamaId ||
            '—',
          name: slip.employee.name,
          basicSalarySar: slip.earnings.basicSalarySar,
          housingAllowanceSar: slip.earnings.housingAllowanceSar,
          gosiEmployeeDeductionSar: slip.deductions.gosiEmployeeShareSar,
          netSalarySar: slip.netSalarySar,
        }))
      : employees.map((emp) => ({
          id: emp.id,
          employeeId: emp.employeeId,
          nationalOrIqamaId: emp.nationalOrIqamaId,
          name: emp.name,
          basicSalarySar: emp.basicSalarySar,
          housingAllowanceSar: emp.housingAllowanceSar,
          gosiEmployeeDeductionSar: emp.gosiEmployeeDeductionSar,
          netSalarySar: emp.netSalarySar,
        }));

  const handlePrepare = async () => {
    if (!selectedPeriod || busyActionRef.current) return;
    busyActionRef.current = true;
    runsSeqRef.current += 1;
    setBusyAction(true);
    setBusyKey('prepare');
    notifyStatus(null);
    try {
      const prepared = await preparePayrollRunApi(selectedPeriod);
      upsertRunRecord(prepared);
      await loadPhase11Data();
      upsertRunRecord(prepared);
      notifyStatus({
        tone: 'success',
        message: isArabic
          ? `تم إعداد مسير الرواتب للفترة ${selectedPeriod} بنجاح.`
          : `Payroll run for ${selectedPeriod} prepared with GOSI & unpaid leave snapshots.`,
      });
    } catch (err: any) {
      notifyStatus({
        tone: 'error',
        message: err?.message || 'Failed to prepare payroll run.',
      });
    } finally {
      busyActionRef.current = false;
      setBusyAction(false);
      setBusyKey(null);
    }
  };

  const handleReview = async () => {
    if (!activeRun || busyActionRef.current) return;
    busyActionRef.current = true;
    runsSeqRef.current += 1;
    setBusyAction(true);
    setBusyKey('review');
    notifyStatus(null);
    try {
      const reviewed = await reviewPayrollRunApi(activeRun.id);
      upsertRunRecord(reviewed);
      await loadPhase11Data();
      upsertRunRecord(reviewed);
      notifyStatus({
        tone: 'success',
        message: isArabic
          ? `تمت مراجعة مسير الرواتب للفترة ${selectedPeriod}.`
          : `Payroll run for ${selectedPeriod} marked as REVIEWED.`,
      });
    } catch (err: any) {
      notifyStatus({
        tone: 'error',
        message: err?.message || 'Failed to review payroll run.',
      });
    } finally {
      busyActionRef.current = false;
      setBusyAction(false);
      setBusyKey(null);
    }
  };

  const handleLock = async () => {
    if (!activeRun || busyActionRef.current) return;
    busyActionRef.current = true;
    runsSeqRef.current += 1;
    setBusyAction(true);
    setBusyKey('lock');
    notifyStatus(null);
    try {
      const locked = await lockPayrollRunApi(activeRun.id);
      upsertRunRecord(locked);
      await loadPhase11Data();
      upsertRunRecord(locked);
      notifyStatus({
        tone: 'success',
        message: isArabic
          ? `تم قفل واعتماد مسير الرواتب للفترة ${selectedPeriod} نهائياً.`
          : `Payroll run for ${selectedPeriod} is now LOCKED and immutable.`,
      });
    } catch (err: any) {
      notifyStatus({
        tone: 'error',
        message: err?.message || 'Failed to lock payroll run.',
      });
    } finally {
      busyActionRef.current = false;
      setBusyAction(false);
      setBusyKey(null);
    }
  };

  const handleToggleProvider = async (
    provider: 'TEAMS' | 'OUTLOOK' | 'ENTRA_SSO',
    enabled: boolean,
  ) => {
    if (busyKeyRef.current) return;
    const key = `toggle:${provider}`;
    busyKeyRef.current = key;
    setBusyKey(key);
    try {
      await toggleIntegrationProvider(provider, enabled);
      notifyStatus({
        tone: 'success',
        message: isArabic
          ? enabled
            ? `تم تفعيل ${provider}.`
            : `تم إيقاف ${provider}.`
          : `${provider} ${enabled ? 'enabled' : 'disabled'}.`,
      });
      await loadPhase11Data();
    } catch (err: any) {
      notifyStatus({
        tone: 'error',
        message: err?.message || 'Failed to update integration config.',
      });
    } finally {
      busyKeyRef.current = null;
      setBusyKey(null);
    }
  };

  const handleTestProvider = async (provider: 'TEAMS' | 'OUTLOOK' | 'ENTRA_SSO') => {
    if (busyKeyRef.current) return;
    const key = `test:${provider}`;
    busyKeyRef.current = key;
    setBusyKey(key);
    try {
      const res = await testIntegrationConnection(provider);
      notifyStatus({ tone: 'info', message: res.message });
      await loadPhase11Data();
    } catch (err: any) {
      notifyStatus({
        tone: 'error',
        message: err?.message || 'Connection test failed.',
      });
    } finally {
      busyKeyRef.current = null;
      setBusyKey(null);
    }
  };

  const handleRetryOutbox = async () => {
    if (busyKeyRef.current) return;
    busyKeyRef.current = 'retry-outbox';
    setBusyKey('retry-outbox');
    try {
      const res = await retryFailedIntegrations();
      notifyStatus({
        tone: 'info',
        message: isArabic
          ? `تمت إعادة محاولة ${res.retriedCount} حدث؛ تم تسليم ${res.deliveredCount}.`
          : `Retried ${res.retriedCount} queued event(s); ${res.deliveredCount} delivered.`,
      });
      await loadPhase11Data();
    } catch (err: any) {
      notifyStatus({
        tone: 'error',
        message: err?.message || 'Retry failed.',
      });
    } finally {
      busyKeyRef.current = null;
      setBusyKey(null);
    }
  };

  type WpsLedgerRow = (typeof ledgerRows)[number];

  const selectedLedgerRow = selectedLedgerId
    ? (ledgerRows.find((row) => row.id === selectedLedgerId) ?? null)
    : null;

  const ledgerColumns = useMemo<ColumnDef<WpsLedgerRow>[]>(
    () => [
      {
        accessorKey: 'name',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'الموظف' : 'Employee'}
          />
        ),
        meta: { label: isArabic ? 'الموظف' : 'Employee' },
        cell: ({ row }) => (
          <div className="flex items-center gap-2.5 min-w-0">
            <Avatar name={row.original.name} size="md" />
            <div className="flex flex-col min-w-0">
              <span className="font-semibold text-ink-primary truncate">
                {row.original.name}
              </span>
              <span className="text-[11px] text-ink-muted tabular-nums truncate">
                {row.original.employeeId} · {row.original.nationalOrIqamaId}
              </span>
            </div>
          </div>
        ),
      },
      {
        id: 'record',
        enableSorting: false,
        header: () => (isArabic ? 'النوع' : 'Record'),
        meta: { label: isArabic ? 'النوع' : 'Record' },
        cell: () => (
          <span className="inline-flex items-center whitespace-nowrap rounded-full bg-brand-500/15 px-2 py-0.5 text-[11px] font-semibold text-brand-700 dark:text-brand-400">
            WPS
          </span>
        ),
      },
      {
        accessorKey: 'basicSalarySar',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            align="end"
            title={isArabic ? 'الأساسي' : 'Basic Salary'}
          />
        ),
        meta: {
          label: isArabic ? 'الأساسي' : 'Basic Salary',
          headerClassName: 'text-end',
          cellClassName:
            'font-mono text-ink-secondary tabular-nums text-end whitespace-nowrap',
        },
        cell: ({ row }) => formatMoneySar(row.original.basicSalarySar),
      },
      {
        accessorKey: 'housingAllowanceSar',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            align="end"
            title={isArabic ? 'السكن' : 'Housing'}
          />
        ),
        meta: {
          label: isArabic ? 'السكن' : 'Housing',
          headerClassName: 'text-end',
          cellClassName:
            'font-mono text-ink-secondary tabular-nums text-end whitespace-nowrap',
        },
        cell: ({ row }) => formatMoneySar(row.original.housingAllowanceSar),
      },
      {
        accessorKey: 'gosiEmployeeDeductionSar',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            align="end"
            title={isArabic ? 'التأمينات' : 'GOSI Deduction'}
          />
        ),
        meta: {
          label: isArabic ? 'التأمينات' : 'GOSI Deduction',
          headerClassName: 'text-end',
          cellClassName:
            'font-mono text-rose-700 dark:text-rose-400 tabular-nums text-end whitespace-nowrap',
        },
        cell: ({ row }) => `-${formatMoneySar(row.original.gosiEmployeeDeductionSar)}`,
      },
      {
        accessorKey: 'netSalarySar',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            align="end"
            title={netColumnLabel}
          />
        ),
        meta: {
          headerClassName: 'text-end',
          cellClassName:
            'font-mono font-bold text-emerald-700 dark:text-emerald-400 text-end tabular-nums whitespace-nowrap',
          label: netColumnLabel,
        },
        cell: ({ row }) => `${formatMoneySar(row.original.netSalarySar)} SAR`,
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
    [isArabic, netColumnLabel],
  );

  const handleDrainQueue = async () => {
    if (drainingQueueRef.current) return;
    drainingQueueRef.current = true;
    setDrainingQueue(true);
    try {
      const res = await drainOutboxQueue();
      notifyStatus({
        tone: 'success',
        message: isArabic
          ? `تمت معالجة ${res.delivered} مهمة؛ ${res.failed} بانتظار إعادة المحاولة.`
          : `Delivered ${res.delivered} job(s); ${res.failed} remain for retry.`,
      });
      await loadPhase11Data();
    } catch (err: any) {
      notifyStatus({
        tone: 'error',
        message: err?.message || (isArabic ? 'تعذر تشغيل الطابور.' : 'Queue drain failed.'),
      });
    } finally {
      drainingQueueRef.current = false;
      setDrainingQueue(false);
    }
  };

  const handleReplayJob = async (jobId: string) => {
    if (busyKeyRef.current) return;
    const key = `replay:${jobId}`;
    busyKeyRef.current = key;
    setBusyKey(key);
    try {
      await replayOutboxJob(jobId);
      notifyStatus({
        tone: 'success',
        message: isArabic ? 'تمت إعادة المهمة إلى الطابور.' : 'Job requeued for delivery.',
      });
      await loadPhase11Data();
    } catch (err: any) {
      notifyStatus({
        tone: 'error',
        message: err?.message || (isArabic ? 'تعذرت إعادة المهمة.' : 'Job replay failed.'),
      });
    } finally {
      busyKeyRef.current = null;
      setBusyKey(null);
    }
  };

  const handleDecideClaim = async (
    claimId: string,
    decision: 'APPROVED' | 'REJECTED',
    isHrOverride?: boolean,
  ) => {
    if (busyKeyRef.current) return;
    const key = `claim:${claimId}:${decision}`;
    busyKeyRef.current = key;
    setBusyKey(key);
    try {
      await decideAdminClaim(
        claimId,
        decision,
        decision === 'APPROVED' ? 'Approved in HR Admin Console' : 'Rejected in HR Admin Console',
        isHrOverride,
      );
      notifyStatus({
        tone: 'success',
        message:
          decision === 'APPROVED'
            ? isArabic
              ? 'تمت الموافقة على المطالبة.'
              : 'Expense claim approved.'
            : isArabic
              ? 'تم رفض المطالبة.'
              : 'Expense claim rejected.',
      });
      await loadPhase11Data();
    } catch (err: any) {
      notifyStatus({
        tone: 'error',
        message:
          err?.message ||
          (decision === 'APPROVED' ? 'Failed to approve claim.' : 'Failed to reject claim.'),
      });
    } finally {
      busyKeyRef.current = null;
      setBusyKey(null);
    }
  };

  const handleSendExpiryReminders = async () => {
    if (busyKeyRef.current) return;
    busyKeyRef.current = 'expiry-reminders';
    setBusyKey('expiry-reminders');
    try {
      const res = await sendDocumentExpiryReminders(60);
      notifyStatus({
        tone: 'success',
        message: isArabic
          ? `تم إرسال ${res.remindersSent} تذكير(ات) للمستندات التي تنتهي خلال 60 يوماً.`
          : `Dispatched ${res.remindersSent} document expiry reminder(s) for documents expiring within 60 days.`,
      });
    } catch (err: any) {
      notifyStatus({
        tone: 'error',
        message: err?.message || 'Failed to send expiry reminders.',
      });
    } finally {
      busyKeyRef.current = null;
      setBusyKey(null);
    }
  };

  const handleVerifyDocument = async (docId: string, status: 'VERIFIED' | 'REJECTED') => {
    if (busyKeyRef.current) return;
    const key = `doc:${docId}:${status}`;
    busyKeyRef.current = key;
    setBusyKey(key);
    try {
      await verifyAdminDocument(
        docId,
        status,
        status === 'VERIFIED' ? 'Verified by HR Admin' : 'Please upload a clearer scan',
      );
      notifyStatus({
        tone: 'success',
        message:
          status === 'VERIFIED'
            ? isArabic
              ? 'تم اعتماد المستند.'
              : 'Document verified.'
            : isArabic
              ? 'تم رفض المستند.'
              : 'Document rejected.',
      });
      await loadPhase11Data();
    } catch (err: any) {
      notifyStatus({
        tone: 'error',
        message:
          err?.message ||
          (status === 'VERIFIED' ? 'Failed to verify document.' : 'Failed to reject document.'),
      });
    } finally {
      busyKeyRef.current = null;
      setBusyKey(null);
    }
  };

  const handleRunAnomalyAudit = async () => {
    if (!activeRun || auditingAnomalyRef.current) return;
    auditingAnomalyRef.current = true;
    const seq = ++auditSeqRef.current;
    setAuditingAnomaly(true);
    notifyStatus(null);
    try {
      const report = await auditPayrollAnomalies(activeRun.id);
      if (auditSeqRef.current === seq) {
        setAnomalyReport(report);
        notifyStatus({
          tone: 'success',
          message: isArabic
            ? 'اكتمل فحص شذوذ الرواتب.'
            : 'Payroll anomaly audit completed.',
        });
      }
    } catch (err: any) {
      if (auditSeqRef.current === seq) {
        notifyStatus({
          tone: 'error',
          message: err?.message || 'Failed to run payroll anomaly audit.',
        });
      }
    } finally {
      // Only the latest audit owns the guard; a stale (abandoned) audit must
      // not release the lock held by a newer one.
      if (auditSeqRef.current === seq) {
        auditingAnomalyRef.current = false;
        setAuditingAnomaly(false);
      }
    }
  };

  const handleCalculateEosb = async () => {
    if (busyKeyRef.current) return;
    busyKeyRef.current = 'eosb';
    setBusyKey('eosb');
    notifyStatus(null);
    try {
      setEosbResult(
        await calculateEosb({
          country: eosbCountry,
          terminationType: eosbTermType,
          basicSalary: Number(eosbBasic) || 0,
          totalMonthlyWage: Number(eosbTotal) || 0,
          yearsOfService: Number(eosbYears) || 0,
        }),
      );
    } catch (err: any) {
      notifyStatus({
        tone: 'error',
        message: err?.message || 'Failed to calculate EOSB.',
      });
    } finally {
      busyKeyRef.current = null;
      setBusyKey(null);
    }
  };

  const pendingClaimsCount = claims.filter((claim) =>
    claim.status.startsWith('PENDING'),
  ).length;
  // Badge counts expired AND expiring-soon documents (both need action);
  // isExpiringSoon alone hid already-expired documents from the badge.
  const expiringDocumentsCount = documents.filter(
    (doc) => doc.isExpired || doc.isExpiringSoon,
  ).length;
  const failedJobsCount = failedJobs.length;

  // Summary KPI cards — shown on Overview and Payroll Run (same real totals).
  const kpiCards = (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card padding="md">
              <span className="text-[11px] font-bold text-ink-muted uppercase tracking-wider block mb-1">
                {isArabic ? 'إجمالي الراتب الأساسي' : 'Total Basic Salaries'}
              </span>
              <span className="text-xl font-bold text-ink-primary tabular-nums">
                {displayTotals.totalBasicSar.toLocaleString()}{' '}
                <span className="text-xs font-semibold text-ink-muted">SAR</span>
              </span>
            </Card>

            <Card padding="md">
              <span className="text-[11px] font-bold text-ink-muted uppercase tracking-wider block mb-1">
                {isArabic ? 'بدلات السكن والنقل' : 'Housing & Transport'}
              </span>
              <span className="text-xl font-bold text-ink-primary tabular-nums">
                {(displayTotals.totalHousingSar + displayTotals.totalTransportSar).toLocaleString()}{' '}
                <span className="text-xs font-semibold text-ink-muted">SAR</span>
              </span>
            </Card>

            <Card padding="md">
              <span className="text-[11px] font-bold text-rose-700 dark:text-rose-400 uppercase tracking-wider block mb-1">
                {isArabic
                  ? 'استقطاعات التأمينات (الموظفون 9.75%)'
                  : 'GOSI Employee Share (9.75%)'}
              </span>
              <span className="text-xl font-bold text-rose-700 dark:text-rose-400 tabular-nums">
                {displayTotals.totalGosiEmployeeSar.toLocaleString()}{' '}
                <span className="text-xs font-semibold text-ink-muted">SAR</span>
              </span>
            </Card>

            <Card padding="md">
              <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider block mb-1">
                {activeRun?.status === 'LOCKED'
                  ? isArabic
                    ? 'صافي مسير الرواتب المودع'
                    : 'Net Disbursed via Bank'
                  : isArabic
                    ? 'الصافي المتوقع (غير مودع بعد)'
                    : 'Projected Net (not disbursed)'}
              </span>
              <span className="text-xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                {displayTotals.totalNetDisbursedSar.toLocaleString()}{' '}
                <span className="text-xs font-semibold text-ink-muted">SAR</span>
              </span>
              {activeRun?.status !== 'LOCKED' && (
                <span className="mt-0.5 block text-[11px] text-ink-muted">
                  {activeRun
                    ? isArabic
                      ? 'يُودع بعد قفل المسير'
                      : 'Disbursed after the run is locked'
                    : isArabic
                      ? 'المسير غير مُجهّز — تقدير من الرواتب'
                      : 'Run not prepared — projected from salaries'}
                </span>
              )}
            </Card>
          </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={isArabic ? 'الرواتب وحماية الأجور' : 'Payroll & Mudad WPS'}
        subtitle={
          isArabic
            ? 'إدارة مسير الرواتب، ملفات مدد، مطالبات البدلات، خزنة المستندات، وحاسبة نهاية الخدمة.'
            : 'Manage monthly payroll runs, Mudad WPS exports, claims, compliance documents, and EOSB.'
        }
        badge={
          activeRun ? (
            <RunStatusPill status={activeRun.status} isArabic={isArabic} />
          ) : (
            <Badge tone="neutral" className="font-mono tabular-nums">
              {selectedPeriod || '—'}
            </Badge>
          )
        }
        actions={
          <Button
            variant="primary"
            size="md"
            loading={exportingWps}
            onClick={() => onExportWps(selectedPeriod)}
          >
            {!exportingWps && <Download size={16} aria-hidden="true" />}
            <span>{isArabic ? 'تحميل ملف مدد (WPS CSV)' : 'Download Mudad WPS File'}</span>
          </Button>
        }
      />

      <PillTabs
        sticky
        idPrefix="payroll"
        ariaLabel={isArabic ? 'أقسام الرواتب' : 'Payroll sections'}
        isRtl={isArabic}
        value={activeTab}
        onChange={selectTab}
        tabs={[
          { id: 'overview', label: isArabic ? 'نظرة عامة' : 'Overview' },
          { id: 'run', label: isArabic ? 'مسير الرواتب' : 'Payroll Run' },
          { id: 'wps', label: isArabic ? 'مدد وكشوف الرواتب' : 'WPS & Payslips' },
          {
            id: 'claims',
            label: isArabic ? 'المطالبات' : 'Claims',
            badge: pendingClaimsCount > 0 ? pendingClaimsCount : undefined,
          },
          {
            id: 'vault',
            label: isArabic ? 'خزنة المستندات' : 'Document Vault',
            badge: expiringDocumentsCount > 0 ? expiringDocumentsCount : undefined,
          },
          { id: 'eosb', label: isArabic ? 'حاسبة نهاية الخدمة' : 'EOSB Calculator' },
          {
            id: 'integrations',
            label: isArabic ? 'التكاملات والصادر' : 'Integrations & Outbox',
            badge: failedJobsCount > 0 ? failedJobsCount : undefined,
          },
        ]}
      />

      {activeTab === 'overview' && (
        <PillTabPanel idPrefix="payroll" tabId="overview" className="space-y-6">
          {/* Mudad WPS Hero Banner */}
          <div className="p-5 sm:p-6 rounded-xl bg-brand-navy text-white border border-white/10 shadow-card">
            <div className="flex items-center gap-2 mb-1">
              <span
                className="w-2.5 h-2.5 rounded-full bg-emerald-400 motion-safe:animate-pulse flex-shrink-0"
                aria-hidden="true"
              />
              <h2 className="font-bold text-base sm:text-lg text-white">
                {isArabic
                  ? 'نظام حماية الأجور السعودي (منصة مدد)'
                  : 'Saudi Wage Protection System (Mudad WPS)'}
              </h2>
            </div>
            <p className="text-xs sm:text-[13px] text-slate-200 max-w-2xl leading-relaxed">
              {isArabic
                ? 'توليد وتصدير ملف مسير الرواتب المعتمد من وزارة الموارد البشرية والتنمية الاجتماعية والبنك المركزي السعودي (ساما)'
                : 'Direct integration file conforming to Saudi Ministry of Human Resources and SAMA banking standards.'}
            </p>
          </div>

          {kpiCards}

          {/* Real attention counts — each card jumps to its pill tab. */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {(
              [
                {
                  tab: 'run' as const,
                  label: isArabic ? 'حالة مسير الفترة' : 'Period run status',
                  value: activeRun
                    ? formatEnumLabel(activeRun.status, isArabic)
                    : isArabic
                      ? 'غير مُعد'
                      : 'Not prepared',
                  sub: selectedPeriod || '—',
                },
                {
                  tab: 'claims' as const,
                  label: isArabic ? 'مطالبات بانتظار القرار' : 'Claims awaiting decision',
                  value: String(pendingClaimsCount),
                  sub: isArabic ? `${claims.length} إجمالي` : `${claims.length} total`,
                },
                {
                  tab: 'vault' as const,
                  label: isArabic ? 'مستندات تنتهي قريباً' : 'Documents expiring soon',
                  value: String(expiringDocumentsCount),
                  sub: isArabic ? `${documents.length} في الخزنة` : `${documents.length} in vault`,
                },
                {
                  tab: 'integrations' as const,
                  label: isArabic ? 'مهام تسليم فاشلة' : 'Failed delivery jobs',
                  value: String(failedJobsCount),
                  sub: queueStats
                    ? isArabic
                      ? `${queueStats.pending} قيد الانتظار`
                      : `${queueStats.pending} pending`
                    : '—',
                },
              ]
            ).map((item) => (
              <button
                key={item.tab}
                type="button"
                onClick={() => selectTab(item.tab)}
                className="rounded-xl border border-line bg-surface-card p-5 text-start shadow-card transition-colors hover:bg-surface-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400 cursor-pointer"
              >
                <span className="text-[11px] font-bold text-ink-muted uppercase tracking-wider block mb-1">
                  {item.label}
                </span>
                <span className="text-xl font-bold text-ink-primary tabular-nums block">
                  {item.value}
                </span>
                <span className="text-xs text-ink-secondary tabular-nums">{item.sub}</span>
              </button>
            ))}
          </div>
        </PillTabPanel>
      )}

      {activeTab === 'run' && (
        <PillTabPanel idPrefix="payroll" tabId="run" className="space-y-6">
          {/* Period Payroll Run Approval & Lock Pipeline */}
          <Card padding="md">
            <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <ShieldCheck
                    size={18}
                    className="text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <h2 className="font-bold text-sm sm:text-base text-ink-primary">
                    {isArabic
                      ? 'دورة اعتماد وقفل مسير الرواتب الشهري (M8)'
                      : 'Period Payroll Run Approval & Lock Pipeline'}
                  </h2>
                  {activeRun && (
                    <RunStatusPill status={activeRun.status} isArabic={isArabic} />
                  )}
                </div>
                <p className="text-xs text-ink-secondary">
                  {isArabic
                    ? 'إعداد اللقطة الشهرية (الأساسي، البدلات، التأمينات، الإجازات غير المدفوعة) ثم المراجعة والقفل النهائي غير القابل للتعديل.'
                    : 'Snapshots salaries, GOSI caps, and approved unpaid leaves. Locked periods are immutable.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
                <MonthPicker
                  ariaLabel={isArabic ? 'فترة الرواتب' : 'Payroll Period'}
                  isArabic={isArabic}
                  clearable
                  value={selectedPeriod}
                  onChange={(period) => {
                    auditSeqRef.current += 1;
                    // Abandon the in-flight audit for the old period so a new
                    // audit can start right away.
                    auditingAnomalyRef.current = false;
                    setAuditingAnomaly(false);
                    setSelectedPeriod(period);
                    setSelectedLedgerId(null);
                    setAnomalyReport(null);
                  }}
                  className="w-full sm:w-[190px]"
                />
                <Button
                  variant="navy"
                  size="md"
                  loading={busyKey === 'prepare'}
                  disabled={busyAction || !selectedPeriod || activeRun?.status === 'LOCKED'}
                  onClick={handlePrepare}
                >
                  {isArabic ? '1. إعداد المسير' : '1. Prepare Run'}
                </Button>
                <Button
                  variant="primary"
                  size="md"
                  loading={busyKey === 'review'}
                  disabled={busyAction || !activeRun || activeRun.status !== 'PREPARED'}
                  onClick={handleReview}
                >
                  {busyKey !== 'review' && <CheckCircle2 size={14} aria-hidden="true" />}
                  <span>{isArabic ? '2. مراجعة' : '2. Review'}</span>
                </Button>
                <Button
                  size="md"
                  className="bg-emerald-700 hover:bg-emerald-800 text-white"
                  loading={busyKey === 'lock'}
                  disabled={busyAction || !activeRun || activeRun.status !== 'REVIEWED'}
                  onClick={handleLock}
                >
                  {busyKey !== 'lock' && <Lock size={14} aria-hidden="true" />}
                  <span>{isArabic ? '3. قفل نهائي' : '3. Lock Period'}</span>
                </Button>
              </div>
            </div>
          </Card>

          {kpiCards}

          <PayrollToolsSection part="anomaly"
          isArabic={isArabic}
          integrations={integrations}
          failedJobs={failedJobs}
          queueStats={queueStats}
          drainingQueue={drainingQueue}
          busyKey={busyKey}
          onDrainQueue={handleDrainQueue}
          onReplayJob={handleReplayJob}
          onRetryOutbox={handleRetryOutbox}
          onToggleProvider={handleToggleProvider}
          onTestProvider={handleTestProvider}
          activeRun={activeRun}
          busyAction={busyAction}
          auditingAnomaly={auditingAnomaly}
          anomalyReport={anomalyReport}
          onRunAnomalyAudit={handleRunAnomalyAudit}
          eosbCountry={eosbCountry}
          setEosbCountry={setEosbCountry}
          eosbTermType={eosbTermType}
          setEosbTermType={setEosbTermType}
          eosbBasic={eosbBasic}
          setEosbBasic={setEosbBasic}
          eosbTotal={eosbTotal}
          setEosbTotal={setEosbTotal}
          eosbYears={eosbYears}
          setEosbYears={setEosbYears}
          eosbResult={eosbResult}
          onCalculateEosb={handleCalculateEosb}
        />
        </PillTabPanel>
      )}

      {activeTab === 'wps' && (
        <PillTabPanel idPrefix="payroll" tabId="wps" className="space-y-6">
          {/* WPS File Preview Container */}
          <Card>
            <CardHeader
              title={
                <span className="inline-flex items-center gap-2">
                  <FileSpreadsheet
                    size={18}
                    className="text-brand-600 dark:text-brand-400"
                    aria-hidden="true"
                  />
                  <span>
                    {isArabic
                      ? 'معاينة سجلات مسير الرواتب المعتمدة'
                      : 'Mudad WPS Payroll Ledger Preview'}
                  </span>
                </span>
              }
              action={
                <Badge tone="neutral" className="font-mono tabular-nums">
                  {ledgerRows.length} {isArabic ? 'موظف' : 'Employees'} • SAMA WPS •{' '}
                  {selectedPeriod || '—'}
                </Badge>
              }
            />

            <CardContent>
              {ledgerRows.length === 0 ? (
                <EmptyState
                  icon={<FileSpreadsheet size={20} />}
                  title={
                    isArabic
                      ? 'لا توجد سجلات رواتب للعرض.'
                      : 'No payroll ledger rows available.'
                  }
                />
              ) : (
                <>
                  {/* Mobile compact rows (< md): tap opens the detail drawer */}
                  <div className="md:hidden divide-y divide-line/80">
                    {ledgerRows.map((emp) => (
                      <button
                        key={`mobile-pay-${emp.id}`}
                        type="button"
                        onClick={() => setSelectedLedgerId(emp.id)}
                        aria-label={
                          isArabic
                            ? `فتح تفاصيل راتب ${emp.name}`
                            : `Open payslip details for ${emp.name}`
                        }
                        className={cn(
                          'flex w-full items-center gap-2.5 px-1 py-2.5 text-start transition-colors hover:bg-surface-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400',
                          selectedLedgerId === emp.id &&
                            'bg-brand-50/70 dark:bg-brand-400/10',
                        )}
                      >
                        <Avatar name={emp.name} size="md" />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-semibold text-ink-primary">
                              {emp.name}
                            </span>
                            <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-brand-500/15 px-2 py-0.5 text-[11px] font-semibold text-brand-700 dark:text-brand-400">
                              WPS
                            </span>
                          </span>
                          <span className="mt-0.5 block truncate text-[11px] text-ink-muted tabular-nums">
                            {emp.employeeId} · {emp.nationalOrIqamaId} ·{' '}
                            {selectedPeriod || '—'}
                          </span>
                          <span className="mt-1 block text-xs font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                            {formatMoneySar(emp.netSalarySar)} SAR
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
                    columns={ledgerColumns}
                    data={ledgerRows}
                    getRowId={(emp) => emp.id}
                    enableColumnVisibility
                    pageSize={20}
                    isArabic={isArabic}
                    containerClassName="hidden md:block"
                    tableClassName={cn(compactTableClassName, 'min-w-[760px]')}
                    onRowClick={(emp) => setSelectedLedgerId(emp.id)}
                    rowClassName={(emp) =>
                      selectedLedgerId === emp.id
                        ? 'bg-brand-50/70 dark:bg-brand-400/10'
                        : ''
                    }
                  />
                </>
              )}
            </CardContent>
          </Card>
        </PillTabPanel>
      )}

      {activeTab === 'claims' && (
        <PillTabPanel idPrefix="payroll" tabId="claims">
          <ClaimsAndVaultSection part="claims"
          isArabic={isArabic}
          claims={claims}
          documents={documents}
          busyKey={busyKey}
          onDecideClaim={handleDecideClaim}
          onSendExpiryReminders={handleSendExpiryReminders}
          onVerifyDocument={handleVerifyDocument}
        />
        </PillTabPanel>
      )}

      {activeTab === 'vault' && (
        <PillTabPanel idPrefix="payroll" tabId="vault">
          <ClaimsAndVaultSection part="vault"
          isArabic={isArabic}
          claims={claims}
          documents={documents}
          employees={employees}
          busyKey={busyKey}
          onDecideClaim={handleDecideClaim}
          onSendExpiryReminders={handleSendExpiryReminders}
          onVerifyDocument={handleVerifyDocument}
          onDocumentUploaded={(doc) => setDocuments((prev) => [doc, ...prev])}
        />
        </PillTabPanel>
      )}

      {activeTab === 'eosb' && (
        <PillTabPanel idPrefix="payroll" tabId="eosb">
          <PayrollToolsSection part="eosb"
          isArabic={isArabic}
          integrations={integrations}
          failedJobs={failedJobs}
          queueStats={queueStats}
          drainingQueue={drainingQueue}
          busyKey={busyKey}
          onDrainQueue={handleDrainQueue}
          onReplayJob={handleReplayJob}
          onRetryOutbox={handleRetryOutbox}
          onToggleProvider={handleToggleProvider}
          onTestProvider={handleTestProvider}
          activeRun={activeRun}
          busyAction={busyAction}
          auditingAnomaly={auditingAnomaly}
          anomalyReport={anomalyReport}
          onRunAnomalyAudit={handleRunAnomalyAudit}
          eosbCountry={eosbCountry}
          setEosbCountry={setEosbCountry}
          eosbTermType={eosbTermType}
          setEosbTermType={setEosbTermType}
          eosbBasic={eosbBasic}
          setEosbBasic={setEosbBasic}
          eosbTotal={eosbTotal}
          setEosbTotal={setEosbTotal}
          eosbYears={eosbYears}
          setEosbYears={setEosbYears}
          eosbResult={eosbResult}
          onCalculateEosb={handleCalculateEosb}
        />
        </PillTabPanel>
      )}

      {activeTab === 'integrations' && (
        <PillTabPanel idPrefix="payroll" tabId="integrations">
          <PayrollToolsSection part="integrations"
          isArabic={isArabic}
          integrations={integrations}
          failedJobs={failedJobs}
          queueStats={queueStats}
          drainingQueue={drainingQueue}
          busyKey={busyKey}
          onDrainQueue={handleDrainQueue}
          onReplayJob={handleReplayJob}
          onRetryOutbox={handleRetryOutbox}
          onToggleProvider={handleToggleProvider}
          onTestProvider={handleTestProvider}
          activeRun={activeRun}
          busyAction={busyAction}
          auditingAnomaly={auditingAnomaly}
          anomalyReport={anomalyReport}
          onRunAnomalyAudit={handleRunAnomalyAudit}
          eosbCountry={eosbCountry}
          setEosbCountry={setEosbCountry}
          eosbTermType={eosbTermType}
          setEosbTermType={setEosbTermType}
          eosbBasic={eosbBasic}
          setEosbBasic={setEosbBasic}
          eosbTotal={eosbTotal}
          setEosbTotal={setEosbTotal}
          eosbYears={eosbYears}
          setEosbYears={setEosbYears}
          eosbResult={eosbResult}
          onCalculateEosb={handleCalculateEosb}
        />
        </PillTabPanel>
      )}

      {/* Payslip detail drawer (Design C): full breakdown, no row actions */}
      {selectedLedgerRow && (
        <DetailDrawer
          open={true}
          onClose={() => setSelectedLedgerId(null)}
          closeLabel={isArabic ? 'إغلاق التفاصيل' : 'Close details'}
          title={
            <span className="flex items-center gap-3">
              <Avatar name={selectedLedgerRow.name} size="lg" />
              <span className="min-w-0">
                <span className="block truncate">{selectedLedgerRow.name}</span>
                <span className="block text-xs font-medium text-ink-muted tabular-nums">
                  {selectedLedgerRow.employeeId} ·{' '}
                  {selectedLedgerRow.nationalOrIqamaId}
                </span>
              </span>
            </span>
          }
        >
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center whitespace-nowrap rounded-full bg-brand-500/15 px-2 py-0.5 text-[11px] font-semibold text-brand-700 dark:text-brand-400">
                WPS
              </span>
              {activeRun ? (
                <RunStatusPill status={activeRun.status} isArabic={isArabic} />
              ) : (
                <Badge tone="neutral" className="rounded-full">
                  {isArabic ? 'معاينة' : 'Preview'}
                </Badge>
              )}
              <Badge tone="neutral" className="rounded-full tabular-nums">
                {selectedPeriod || '—'}
              </Badge>
            </div>

            <DetailFieldGrid>
              <DetailField label={isArabic ? 'الرقم الوظيفي' : 'Employee ID'}>
                <span className="tabular-nums">{selectedLedgerRow.employeeId}</span>
              </DetailField>
              <DetailField label={isArabic ? 'الهوية / الإقامة' : 'National ID / Iqama'}>
                <span className="tabular-nums">
                  {selectedLedgerRow.nationalOrIqamaId}
                </span>
              </DetailField>
              <DetailField label={isArabic ? 'الفترة' : 'Period'}>
                <span className="tabular-nums">{selectedPeriod || '—'}</span>
              </DetailField>
              {activeRun && (
                <DetailField label={isArabic ? 'حالة المسير' : 'Run status'}>
                  <RunStatusPill status={activeRun.status} isArabic={isArabic} />
                </DetailField>
              )}
            </DetailFieldGrid>

            <DetailFieldGrid>
              <DetailField label={isArabic ? 'الأساسي' : 'Basic Salary'}>
                <span className="tabular-nums">
                  {formatMoneySar(selectedLedgerRow.basicSalarySar)} SAR
                </span>
              </DetailField>
              <DetailField label={isArabic ? 'السكن' : 'Housing'}>
                <span className="tabular-nums">
                  {formatMoneySar(selectedLedgerRow.housingAllowanceSar)} SAR
                </span>
              </DetailField>
              <DetailField label={isArabic ? 'التأمينات' : 'GOSI Deduction'}>
                <span className="tabular-nums text-rose-700 dark:text-rose-400">
                  -{formatMoneySar(selectedLedgerRow.gosiEmployeeDeductionSar)} SAR
                </span>
              </DetailField>
              <DetailField label={netColumnLabel}>
                <span className="font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatMoneySar(selectedLedgerRow.netSalarySar)} SAR
                </span>
              </DetailField>
            </DetailFieldGrid>
          </div>
        </DetailDrawer>
      )}
    </div>
  );
};
