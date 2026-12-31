import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import {
  CheckCircle2,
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
import { Badge, BadgeTone } from './ui/Badge';
import { Button } from './ui/Button';
import { Card, CardContent, CardHeader } from './ui/Card';
import { DataTable, DataTableColumnHeader } from './ui/DataTable';
import { inputClassName } from './ui/FormControls';
import { PageHeader } from './ui/PageHeader';
import { EmptyState, NoticeTone } from './ui/StateNotice';
import { useToast } from './ui/ToastProvider';
import { cn } from './ui/cn';
import { ClaimsAndVaultSection } from './payroll/ClaimsAndVaultSection';
import { PayrollToolsSection } from './payroll/PayrollToolsSection';

interface PayrollViewProps {
  onExportWps: (month?: string) => void;
  exportingWps?: boolean;
  isArabic: boolean;
  employees: AdminEmployee[];
  payroll: PayrollSummary;
}

type PayrollSectionFilter = 'ALL' | 'PAYROLL' | 'CLAIMS_VAULT' | 'TOOLS';

function runStatusTone(status: string): BadgeTone {
  if (status === 'LOCKED') return 'success';
  if (status === 'REVIEWED') return 'warning';
  return 'info';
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
  const [activeSection, setActiveSection] = useState<PayrollSectionFilter>('ALL');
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

  const ledgerColumns = useMemo<ColumnDef<WpsLedgerRow>[]>(
    () => [
      {
        id: 'record',
        enableSorting: false,
        header: () => (isArabic ? 'النوع' : 'Record'),
        meta: {
          label: isArabic ? 'النوع' : 'Record',
          cellClassName: 'font-mono text-xs font-bold text-brand-600 dark:text-brand-400',
        },
        cell: () => 'WPS',
      },
      {
        accessorKey: 'employeeId',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'الرقم الوظيفي' : 'Employee ID'}
          />
        ),
        meta: {
          label: isArabic ? 'الرقم الوظيفي' : 'Employee ID',
          cellClassName: 'font-mono text-xs font-semibold text-ink-primary tabular-nums',
        },
        cell: ({ row }) => row.original.employeeId,
      },
      {
        accessorKey: 'nationalOrIqamaId',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'الهوية / الإقامة' : 'National ID / Iqama'}
          />
        ),
        meta: {
          label: isArabic ? 'الهوية / الإقامة' : 'National ID / Iqama',
          cellClassName: 'font-mono text-xs text-ink-secondary tabular-nums',
        },
        cell: ({ row }) => row.original.nationalOrIqamaId,
      },
      {
        accessorKey: 'name',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'الاسم' : 'Name'} />
        ),
        meta: {
          label: isArabic ? 'الاسم' : 'Name',
          cellClassName: 'font-sans font-semibold text-ink-primary',
        },
        cell: ({ row }) => row.original.name,
      },
      {
        accessorKey: 'basicSalarySar',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'الأساسي' : 'Basic Salary'}
          />
        ),
        meta: {
          label: isArabic ? 'الأساسي' : 'Basic Salary',
          cellClassName: 'font-mono text-xs text-ink-secondary tabular-nums',
        },
        cell: ({ row }) => row.original.basicSalarySar.toFixed(2),
      },
      {
        accessorKey: 'housingAllowanceSar',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'السكن' : 'Housing'}
          />
        ),
        meta: {
          label: isArabic ? 'السكن' : 'Housing',
          cellClassName: 'font-mono text-xs text-ink-secondary tabular-nums',
        },
        cell: ({ row }) => row.original.housingAllowanceSar.toFixed(2),
      },
      {
        accessorKey: 'gosiEmployeeDeductionSar',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'التأمينات' : 'GOSI Deduction'}
          />
        ),
        meta: {
          label: isArabic ? 'التأمينات' : 'GOSI Deduction',
          cellClassName:
            'font-mono text-xs text-rose-700 dark:text-rose-400 tabular-nums',
        },
        cell: ({ row }) => `-${row.original.gosiEmployeeDeductionSar.toFixed(2)}`,
      },
      {
        accessorKey: 'netSalarySar',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            align="end"
            title={isArabic ? 'الصافي المودع' : 'Net Disbursed'}
          />
        ),
        meta: {
          headerClassName: 'text-end',
          cellClassName:
            'font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400 text-end tabular-nums',
          label: isArabic ? 'الصافي المودع' : 'Net Disbursed',
        },
        cell: ({ row }) => `${row.original.netSalarySar.toFixed(2)} SAR`,
      },
    ],
    [isArabic],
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

  const handleDecideClaim = async (claimId: string, decision: 'APPROVED' | 'REJECTED') => {
    if (busyKeyRef.current) return;
    const key = `claim:${claimId}:${decision}`;
    busyKeyRef.current = key;
    setBusyKey(key);
    try {
      await decideAdminClaim(
        claimId,
        decision,
        decision === 'APPROVED' ? 'Approved in HR Admin Console' : 'Rejected in HR Admin Console',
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

  const showPayroll = activeSection === 'ALL' || activeSection === 'PAYROLL';
  const showClaimsVault = activeSection === 'ALL' || activeSection === 'CLAIMS_VAULT';
  const showTools = activeSection === 'ALL' || activeSection === 'TOOLS';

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
            <Badge tone={runStatusTone(activeRun.status)}>{activeRun.status}</Badge>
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

      {/* Mudad WPS Hero Banner */}
      <div className="p-5 sm:p-6 rounded-xl bg-brand-navy text-white border border-white/10 shadow-card flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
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

        <div className="flex flex-wrap items-center gap-1.5 bg-white/10 p-1 rounded-xl">
          {(
            [
              { id: 'ALL', en: 'All Sections', ar: 'الكل' },
              { id: 'PAYROLL', en: 'Payroll & WPS', ar: 'الرواتب ومدد' },
              { id: 'CLAIMS_VAULT', en: 'Claims & Vault', ar: 'المطالبات والخزنة' },
              { id: 'TOOLS', en: 'EOSB & Integrations', ar: 'الخدمات والتكامل' },
            ] as const
          ).map((sec) => {
            const active = activeSection === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => setActiveSection(sec.id)}
                className={cn(
                  'min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white',
                  active
                    ? 'bg-sky-400 text-[#041122] shadow-sm'
                    : 'text-sky-100/80 hover:bg-white/10 hover:text-white',
                )}
              >
                {isArabic ? sec.ar : sec.en}
              </button>
            );
          })}
        </div>
      </div>

      {showPayroll && (
        <div className="space-y-6">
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
                    <Badge tone={runStatusTone(activeRun.status)}>{activeRun.status}</Badge>
                  )}
                </div>
                <p className="text-xs text-ink-secondary">
                  {isArabic
                    ? 'إعداد اللقطة الشهرية (الأساسي، البدلات، التأمينات، الإجازات غير المدفوعة) ثم المراجعة والقفل النهائي غير القابل للتعديل.'
                    : 'Snapshots salaries, GOSI caps, and approved unpaid leaves. Locked periods are immutable.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
                <input
                  type="month"
                  aria-label="Payroll Period"
                  value={selectedPeriod}
                  onChange={(e) => {
                    auditSeqRef.current += 1;
                    // Abandon the in-flight audit for the old period so a new
                    // audit can start right away.
                    auditingAnomalyRef.current = false;
                    setAuditingAnomaly(false);
                    setSelectedPeriod(e.target.value);
                    setAnomalyReport(null);
                  }}
                  className={cn(inputClassName, 'w-full sm:w-auto font-mono tabular-nums')}
                />
                <Button
                  variant="navy"
                  size="sm"
                  loading={busyKey === 'prepare'}
                  disabled={busyAction || !selectedPeriod || activeRun?.status === 'LOCKED'}
                  onClick={handlePrepare}
                >
                  {isArabic ? '1. إعداد المسير' : '1. Prepare Run'}
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  loading={busyKey === 'review'}
                  disabled={busyAction || !activeRun || activeRun.status === 'LOCKED'}
                  onClick={handleReview}
                >
                  {busyKey !== 'review' && <CheckCircle2 size={14} aria-hidden="true" />}
                  <span>{isArabic ? '2. مراجعة' : '2. Review'}</span>
                </Button>
                <Button
                  size="sm"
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

          {/* Summary KPI Cards */}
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
                {isArabic ? 'صافي مسير الرواتب المودع' : 'Net Disbursed via Bank'}
              </span>
              <span className="text-xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                {displayTotals.totalNetDisbursedSar.toLocaleString()}{' '}
                <span className="text-xs font-semibold text-ink-muted">SAR</span>
              </span>
            </Card>
          </div>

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
                  {/* Mobile Responsive Payroll Cards (< md) */}
                  <div className="md:hidden space-y-3">
                    {ledgerRows.map((emp) => (
                      <div
                        key={`mobile-pay-${emp.id}`}
                        className="p-4 rounded-xl bg-surface-subtle border border-line space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-ink-primary truncate">{emp.name}</p>
                            <p className="text-xs font-mono text-ink-secondary tabular-nums">
                              {emp.employeeId} • {isArabic ? 'الهوية:' : 'ID:'} {emp.nationalOrIqamaId}
                            </p>
                          </div>
                          <span className="text-xs font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                            {emp.netSalarySar.toLocaleString()} SAR
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-line text-xs font-mono tabular-nums">
                          <div>
                            <span className="text-ink-muted font-sans block text-[11px]">
                              {isArabic ? 'الأساسي' : 'Basic'}
                            </span>
                            <span className="text-ink-primary">
                              {emp.basicSalarySar.toLocaleString()}
                            </span>
                          </div>
                          <div>
                            <span className="text-ink-muted font-sans block text-[11px]">
                              {isArabic ? 'السكن' : 'Housing'}
                            </span>
                            <span className="text-ink-primary">
                              {emp.housingAllowanceSar.toLocaleString()}
                            </span>
                          </div>
                          <div>
                            <span className="text-ink-muted font-sans block text-[11px]">
                              {isArabic ? 'التأمينات' : 'GOSI'}
                            </span>
                            <span className="text-rose-700 dark:text-rose-400">
                              -{emp.gosiEmployeeDeductionSar.toLocaleString()}
                            </span>
                          </div>
                        </div>
                      </div>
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
                    tableClassName="min-w-[700px] text-xs"
                  />
                </>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {showClaimsVault && (
        <ClaimsAndVaultSection
          isArabic={isArabic}
          claims={claims}
          documents={documents}
          busyKey={busyKey}
          onDecideClaim={handleDecideClaim}
          onSendExpiryReminders={handleSendExpiryReminders}
          onVerifyDocument={handleVerifyDocument}
        />
      )}

      {showTools && (
        <PayrollToolsSection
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
      )}
    </div>
  );
};
