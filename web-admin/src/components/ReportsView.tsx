import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import {
  Download,
  FileSpreadsheet,
  Printer,
  RefreshCw,
} from 'lucide-react';
import {
  AttendanceMonthlyReport,
  AttendanceMonthlyRow,
  DocumentExpiryReport,
  DocumentExpiryRow,
  fetchAttendanceMonthlyReport,
  fetchDocumentExpiryReport,
  fetchLeaveBalancesReport,
  fetchPayrollRegisterReport,
  LeaveBalanceRow,
  LeaveBalancesReport,
  PayrollRegisterReport,
  PayrollRegisterRow,
} from '../api/reportsApi';
import { PageHeader } from './ui/PageHeader';
import { Card, CardContent, CardHeader } from './ui/Card';
import { Button } from './ui/Button';
import { Badge } from './ui/Badge';
import { PillTabs, PillTabPanel } from './ui/PillTabs';
import { DataTable, DataTableColumnHeader, compactTableClassName } from './ui/DataTable';
import { MonthPicker } from './ui/DatePickers';
import { Select } from './ui/FormControls';
import { EmptyState, StateNotice } from './ui/StateNotice';
import { useToast } from './ui/ToastProvider';
import { buildTabSearch, parseTabParam } from '../utils/pillTabs';
import { downloadCsvFile } from '../utils/csvExport';
import { formatEnumLabel } from '../utils/format';
import { cn } from './ui/cn';

type ReportTab = 'attendance' | 'leaves' | 'payroll' | 'documents';
const REPORT_TABS: readonly ReportTab[] = ['attendance', 'leaves', 'payroll', 'documents'];

interface ReportsViewProps {
  isArabic: boolean;
  companyName?: string | null;
  companyNameAr?: string | null;
  companyLogoUrl?: string | null;
}

function moneySar(value: number): string {
  return value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  isArabic,
  companyName,
  companyNameAr,
  companyLogoUrl,
}) => {
  const toast = useToast();
  const now = new Date();
  const defaultPeriod = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const defaultYear = now.getFullYear();

  const [activeTab, setActiveTab] = useState<ReportTab>(() =>
    typeof window === 'undefined'
      ? 'attendance'
      : parseTabParam(window.location.search, REPORT_TABS, 'attendance'),
  );
  const [period, setPeriod] = useState(defaultPeriod);
  const [year, setYear] = useState(defaultYear);
  const [withinDays, setWithinDays] = useState<number>(60);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [attendanceReport, setAttendanceReport] = useState<AttendanceMonthlyReport | null>(null);
  const [leaveReport, setLeaveReport] = useState<LeaveBalancesReport | null>(null);
  const [payrollReport, setPayrollReport] = useState<PayrollRegisterReport | null>(null);
  const [documentReport, setDocumentReport] = useState<DocumentExpiryReport | null>(null);

  const selectTab = useCallback((tab: ReportTab) => {
    setActiveTab(tab);
    if (typeof window !== 'undefined') {
      const next = `${window.location.pathname}${buildTabSearch(window.location.search, tab)}`;
      if (`${window.location.pathname}${window.location.search}` !== next) {
        window.history.pushState({ tab: 'reports', reportTab: tab }, '', next);
      }
    }
  }, []);

  useEffect(() => {
    const onPopState = () =>
      setActiveTab(parseTabParam(window.location.search, REPORT_TABS, 'attendance'));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const loadActiveReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (activeTab === 'attendance') {
        setAttendanceReport(await fetchAttendanceMonthlyReport({ period }));
      } else if (activeTab === 'leaves') {
        setLeaveReport(await fetchLeaveBalancesReport({ year }));
      } else if (activeTab === 'payroll') {
        setPayrollReport(await fetchPayrollRegisterReport({ period }));
      } else {
        setDocumentReport(await fetchDocumentExpiryReport({ withinDays }));
      }
    } catch (err: any) {
      setError(
        err?.message ||
          (isArabic ? 'تعذر تحميل بيانات التقرير.' : 'Unable to load report data.'),
      );
    } finally {
      setLoading(false);
    }
  }, [activeTab, period, year, withinDays, isArabic]);

  useEffect(() => {
    void loadActiveReport();
  }, [loadActiveReport]);

  const handleExportCsv = () => {
    if (activeTab === 'attendance' && attendanceReport) {
      downloadCsvFile(
        `hazir-attendance-${attendanceReport.period}.csv`,
        [
          'Employee ID',
          'Employee Name',
          'Department',
          'Branch',
          'Days Present',
          'Office Days',
          'Remote Days',
          'Verified Punches',
          'Flagged Punches',
          'Rejected Punches',
          'Working Hours',
          'Open Exceptions',
        ],
        attendanceReport.rows.map((r) => [
          r.employeeId,
          r.name,
          r.department,
          r.branchName,
          r.daysPresent,
          r.officeDays,
          r.remoteDays,
          r.verifiedPunches,
          r.flaggedPunches,
          r.rejectedPunches,
          (r.totalWorkingMinutes / 60).toFixed(1),
          r.openExceptions,
        ]),
      );
    } else if (activeTab === 'leaves' && leaveReport) {
      downloadCsvFile(
        `hazir-leave-balances-${leaveReport.year}.csv`,
        [
          'Employee ID',
          'Employee Name',
          'Department',
          'Annual Total',
          'Annual Used',
          'Annual Remaining',
          'Sick Total',
          'Sick Used',
          'Sick Remaining',
          'Other Used',
        ],
        leaveReport.rows.map((r) => [
          r.employeeId,
          r.name,
          r.department,
          r.annualTotal,
          r.annualUsed,
          r.annualRemaining,
          r.sickTotal,
          r.sickUsed,
          r.sickRemaining,
          r.otherUsed,
        ]),
      );
    } else if (activeTab === 'payroll' && payrollReport) {
      downloadCsvFile(
        `hazir-payroll-register-${payrollReport.period}.csv`,
        [
          'Employee ID',
          'Employee Name',
          'Department',
          'Nationality',
          'National / Iqama ID',
          'IBAN',
          'Basic (SAR)',
          'Housing (SAR)',
          'Transport (SAR)',
          'Other / OT (SAR)',
          'Gross (SAR)',
          'Unpaid Leave Deduction (SAR)',
          'GOSI Employee (SAR)',
          'GOSI Employer (SAR)',
          payrollReport.isProjected ? 'Projected Net (SAR)' : 'Net Disbursed (SAR)',
        ],
        payrollReport.rows.map((r) => [
          r.employeeId,
          r.name,
          r.department,
          r.isSaudi ? 'Saudi' : 'Non-Saudi',
          r.nationalOrIqamaId,
          r.iban,
          r.basicSalarySar.toFixed(2),
          r.housingAllowanceSar.toFixed(2),
          r.transportAllowanceSar.toFixed(2),
          r.otherAllowancesSar.toFixed(2),
          r.grossSalarySar.toFixed(2),
          r.unpaidLeaveDeductionSar.toFixed(2),
          r.gosiEmployeeSar.toFixed(2),
          r.gosiEmployerSar.toFixed(2),
          r.netSalarySar.toFixed(2),
        ]),
      );
    } else if (activeTab === 'documents' && documentReport) {
      downloadCsvFile(
        `hazir-document-expiry-${documentReport.withinDays}d.csv`,
        [
          'Employee ID',
          'Employee Name',
          'Department',
          'Document Type',
          'Title',
          'Document Number',
          'Expiry Date',
          'Days Remaining',
          'Urgency',
          'Verification Status',
        ],
        documentReport.rows.map((r) => [
          r.employeeId,
          r.employeeName,
          r.department,
          r.documentType,
          r.title,
          r.documentNumber,
          r.expiryDateIso,
          r.daysRemaining,
          r.urgency,
          r.verificationStatus,
        ]),
      );
    } else {
      return;
    }

    toast.success(
      isArabic
        ? 'تم تصدير التقرير بصيغة Excel CSV.'
        : 'Report exported as Excel-ready CSV.',
    );
  };

  const handlePrintPdf = () => {
    window.print();
  };

  const attendanceColumns = useMemo<ColumnDef<AttendanceMonthlyRow>[]>(
    () => [
      {
        accessorKey: 'name',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'الموظف' : 'Employee'} />
        ),
        cell: ({ row }) => (
          <div className="min-w-0">
            <div className="font-semibold text-ink-primary truncate">{row.original.name}</div>
            <div className="text-[11px] text-ink-muted tabular-nums">
              {row.original.employeeId} · {row.original.department}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'branchName',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'الفرع' : 'Branch'} />
        ),
      },
      {
        accessorKey: 'daysPresent',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} align="end" title={isArabic ? 'أيام الحضور' : 'Days Present'} />
        ),
        meta: { headerClassName: 'text-end', cellClassName: 'text-end font-semibold tabular-nums' },
      },
      {
        accessorKey: 'officeDays',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} align="end" title={isArabic ? 'حضوري' : 'Office'} />
        ),
        meta: { headerClassName: 'text-end', cellClassName: 'text-end tabular-nums' },
      },
      {
        accessorKey: 'remoteDays',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} align="end" title={isArabic ? 'عن بُعد' : 'Remote'} />
        ),
        meta: { headerClassName: 'text-end', cellClassName: 'text-end tabular-nums' },
      },
      {
        accessorKey: 'flaggedPunches',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} align="end" title={isArabic ? 'تنبيهات' : 'Flagged'} />
        ),
        meta: { headerClassName: 'text-end', cellClassName: 'text-end tabular-nums' },
        cell: ({ row }) => (
          <span className={row.original.flaggedPunches > 0 ? 'font-semibold text-amber-700 dark:text-amber-400' : 'text-ink-muted'}>
            {row.original.flaggedPunches}
          </span>
        ),
      },
      {
        accessorKey: 'totalWorkingMinutes',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} align="end" title={isArabic ? 'ساعات العمل' : 'Hours'} />
        ),
        meta: { headerClassName: 'text-end', cellClassName: 'text-end tabular-nums font-mono' },
        cell: ({ row }) => `${(row.original.totalWorkingMinutes / 60).toFixed(1)}h`,
      },
    ],
    [isArabic],
  );

  const leaveColumns = useMemo<ColumnDef<LeaveBalanceRow>[]>(
    () => [
      {
        accessorKey: 'name',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'الموظف' : 'Employee'} />
        ),
        cell: ({ row }) => (
          <div className="min-w-0">
            <div className="font-semibold text-ink-primary truncate">{row.original.name}</div>
            <div className="text-[11px] text-ink-muted tabular-nums">
              {row.original.employeeId} · {row.original.department}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'annualTotal',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} align="end" title={isArabic ? 'السنوية (الإجمالي)' : 'Annual Total'} />
        ),
        meta: { headerClassName: 'text-end', cellClassName: 'text-end tabular-nums' },
      },
      {
        accessorKey: 'annualUsed',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} align="end" title={isArabic ? 'السنوية (المستخدم)' : 'Annual Used'} />
        ),
        meta: { headerClassName: 'text-end', cellClassName: 'text-end tabular-nums' },
      },
      {
        accessorKey: 'annualRemaining',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} align="end" title={isArabic ? 'السنوية (المتبقي)' : 'Annual Left'} />
        ),
        meta: {
          headerClassName: 'text-end',
          cellClassName: 'text-end font-bold text-emerald-700 dark:text-emerald-400 tabular-nums',
        },
      },
      {
        accessorKey: 'sickUsed',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} align="end" title={isArabic ? 'المرضية (المستخدم)' : 'Sick Used'} />
        ),
        meta: { headerClassName: 'text-end', cellClassName: 'text-end tabular-nums' },
      },
      {
        accessorKey: 'sickRemaining',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} align="end" title={isArabic ? 'المرضية (المتبقي)' : 'Sick Left'} />
        ),
        meta: { headerClassName: 'text-end', cellClassName: 'text-end tabular-nums' },
      },
      {
        accessorKey: 'otherUsed',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} align="end" title={isArabic ? 'أخرى' : 'Other Used'} />
        ),
        meta: { headerClassName: 'text-end', cellClassName: 'text-end tabular-nums' },
      },
    ],
    [isArabic],
  );

  const payrollColumns = useMemo<ColumnDef<PayrollRegisterRow>[]>(
    () => [
      {
        accessorKey: 'name',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'الموظف' : 'Employee'} />
        ),
        cell: ({ row }) => (
          <div className="min-w-0">
            <div className="font-semibold text-ink-primary truncate">{row.original.name}</div>
            <div className="text-[11px] text-ink-muted tabular-nums">
              {row.original.employeeId} · {row.original.nationalOrIqamaId}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'basicSalarySar',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} align="end" title={isArabic ? 'الأساسي' : 'Basic'} />
        ),
        meta: { headerClassName: 'text-end', cellClassName: 'text-end font-mono tabular-nums whitespace-nowrap' },
        cell: ({ row }) => moneySar(row.original.basicSalarySar),
      },
      {
        accessorKey: 'housingAllowanceSar',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} align="end" title={isArabic ? 'السكن' : 'Housing'} />
        ),
        meta: { headerClassName: 'text-end', cellClassName: 'text-end font-mono tabular-nums whitespace-nowrap' },
        cell: ({ row }) => moneySar(row.original.housingAllowanceSar),
      },
      {
        accessorKey: 'grossSalarySar',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} align="end" title={isArabic ? 'الإجمالي' : 'Gross'} />
        ),
        meta: { headerClassName: 'text-end', cellClassName: 'text-end font-mono tabular-nums whitespace-nowrap' },
        cell: ({ row }) => moneySar(row.original.grossSalarySar),
      },
      {
        accessorKey: 'gosiEmployeeSar',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} align="end" title={isArabic ? 'التأمينات (موظف)' : 'GOSI Emp'} />
        ),
        meta: { headerClassName: 'text-end', cellClassName: 'text-end font-mono text-rose-700 dark:text-rose-400 tabular-nums whitespace-nowrap' },
        cell: ({ row }) => `-${moneySar(row.original.gosiEmployeeSar)}`,
      },
      {
        accessorKey: 'gosiEmployerSar',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} align="end" title={isArabic ? 'التأمينات (شركة)' : 'GOSI Employer'} />
        ),
        meta: { headerClassName: 'text-end', cellClassName: 'text-end font-mono tabular-nums whitespace-nowrap' },
        cell: ({ row }) => moneySar(row.original.gosiEmployerSar),
      },
      {
        accessorKey: 'netSalarySar',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            align="end"
            title={
              payrollReport?.isProjected
                ? isArabic
                  ? 'الصافي المتوقع'
                  : 'Projected Net'
                : isArabic
                  ? 'الصافي المودع'
                  : 'Net Disbursed'
            }
          />
        ),
        meta: {
          headerClassName: 'text-end',
          cellClassName: 'text-end font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap',
        },
        cell: ({ row }) => `${moneySar(row.original.netSalarySar)} SAR`,
      },
    ],
    [isArabic, payrollReport?.isProjected],
  );

  const documentColumns = useMemo<ColumnDef<DocumentExpiryRow>[]>(
    () => [
      {
        accessorKey: 'employeeName',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'الموظف' : 'Employee'} />
        ),
        cell: ({ row }) => (
          <div className="min-w-0">
            <div className="font-semibold text-ink-primary truncate">{row.original.employeeName}</div>
            <div className="text-[11px] text-ink-muted tabular-nums">
              {row.original.employeeId} · {row.original.department}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'documentType',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'نوع المستند' : 'Document'} />
        ),
        cell: ({ row }) => (
          <div className="min-w-0">
            <div className="font-medium text-ink-primary truncate">
              {formatEnumLabel(row.original.documentType, isArabic)}
            </div>
            <div className="text-[11px] text-ink-muted tabular-nums truncate">
              {row.original.documentNumber}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'expiryDateIso',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'تاريخ الانتهاء' : 'Expiry Date'} />
        ),
        meta: { cellClassName: 'font-mono tabular-nums whitespace-nowrap' },
      },
      {
        accessorKey: 'daysRemaining',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} align="end" title={isArabic ? 'الحالة' : 'Urgency'} />
        ),
        meta: { headerClassName: 'text-end', cellClassName: 'text-end whitespace-nowrap' },
        cell: ({ row }) =>
          row.original.urgency === 'EXPIRED' ? (
            <Badge tone="danger" className="rounded-full tabular-nums">
              {isArabic
                ? `منتهي منذ ${Math.abs(row.original.daysRemaining)} يوم`
                : `Expired ${Math.abs(row.original.daysRemaining)}d ago`}
            </Badge>
          ) : (
            <Badge tone="warning" className="rounded-full tabular-nums">
              {isArabic
                ? `خلال ${row.original.daysRemaining} يوم`
                : `${row.original.daysRemaining}d left`}
            </Badge>
          ),
      },
      {
        accessorKey: 'verificationStatus',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'التحقق' : 'Verification'} />
        ),
        cell: ({ row }) => (
          <Badge
            tone={
              row.original.verificationStatus === 'VERIFIED'
                ? 'success'
                : row.original.verificationStatus === 'REJECTED'
                  ? 'danger'
                  : 'neutral'
            }
            className="rounded-full"
          >
            {formatEnumLabel(row.original.verificationStatus, isArabic)}
          </Badge>
        ),
      },
    ],
    [isArabic],
  );

  const hasRows =
    (activeTab === 'attendance' && (attendanceReport?.rows.length ?? 0) > 0) ||
    (activeTab === 'leaves' && (leaveReport?.rows.length ?? 0) > 0) ||
    (activeTab === 'payroll' && (payrollReport?.rows.length ?? 0) > 0) ||
    (activeTab === 'documents' && (documentReport?.rows.length ?? 0) > 0);

  return (
    <div className="space-y-6">
      {/* Print-only letterhead so Save as PDF looks executive-ready */}
      <div className="hidden print:flex items-center justify-between border-b border-slate-300 pb-3 mb-4">
        <div className="flex items-center gap-3">
          {companyLogoUrl && (
            <img src={companyLogoUrl} alt="" className="h-10 w-10 rounded-lg object-cover" />
          )}
          <div>
            <div className="text-base font-bold text-slate-900">
              {isArabic ? companyNameAr || companyName || 'Hazir' : companyName || 'Hazir'}
            </div>
            <div className="text-xs text-slate-600">
              {isArabic ? 'مركز تقارير الموارد البشرية — حاضر' : 'Hazir HR Reports Center'}
            </div>
          </div>
        </div>
        <div className="text-end text-xs text-slate-600 tabular-nums">
          {new Date().toISOString().slice(0, 10)}
        </div>
      </div>

      <div className="print:hidden">
        <PageHeader
          title={isArabic ? 'التقارير والتصدير' : 'Reports & Exports'}
          subtitle={
            isArabic
              ? 'تقارير الحضور الشهرية، أرصدة الإجازات، سجل الرواتب، والمستندات القريبة من الانتهاء بصيغة Excel CSV أو PDF.'
              : 'Monthly attendance, leave balances, payroll register, and expiring documents — export to Excel CSV or print to PDF.'
          }
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                loading={loading}
                onClick={() => void loadActiveReport()}
              >
                {!loading && <RefreshCw size={14} aria-hidden="true" />}
                <span>{isArabic ? 'تحديث' : 'Refresh'}</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={!hasRows}
                onClick={handlePrintPdf}
              >
                <Printer size={14} aria-hidden="true" />
                <span>{isArabic ? 'طباعة / PDF' : 'Print / PDF'}</span>
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={!hasRows}
                onClick={handleExportCsv}
              >
                <Download size={14} aria-hidden="true" />
                <span>{isArabic ? 'تصدير Excel CSV' : 'Export Excel CSV'}</span>
              </Button>
            </div>
          }
        />
      </div>

      <div className="print:hidden">
        <PillTabs
          sticky
          idPrefix="reports"
          ariaLabel={isArabic ? 'أقسام التقارير' : 'Report categories'}
          isRtl={isArabic}
          value={activeTab}
          onChange={selectTab}
          tabs={[
            { id: 'attendance', label: isArabic ? 'الحضور الشهري' : 'Monthly Attendance' },
            { id: 'leaves', label: isArabic ? 'أرصدة الإجازات' : 'Leave Balances' },
            { id: 'payroll', label: isArabic ? 'سجل الرواتب' : 'Payroll Register' },
            {
              id: 'documents',
              label: isArabic ? 'انتهاء المستندات' : 'Document Expiry',
              badge:
                documentReport && documentReport.summary.totalFlagged > 0
                  ? documentReport.summary.totalFlagged
                  : undefined,
            },
          ]}
        />
      </div>

      {error && <StateNotice tone="error">{error}</StateNotice>}

      {/* Filter Toolbar */}
      <Card padding="sm" className="print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            {(activeTab === 'attendance' || activeTab === 'payroll') && (
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-ink-secondary">
                  {isArabic ? 'الفترة:' : 'Period:'}
                </span>
                <MonthPicker
                  ariaLabel={isArabic ? 'فترة التقرير' : 'Report period'}
                  isArabic={isArabic}
                  value={period}
                  onChange={(next) => next && setPeriod(next)}
                  className="w-[180px]"
                />
              </div>
            )}
            {activeTab === 'leaves' && (
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-ink-secondary">
                  {isArabic ? 'السنة:' : 'Year:'}
                </span>
                <Select
                  aria-label={isArabic ? 'سنة الأرصدة' : 'Balance year'}
                  value={String(year)}
                  onChange={(e) => setYear(Number(e.target.value))}
                  className="w-[120px]"
                >
                  {[defaultYear - 1, defaultYear, defaultYear + 1].map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </Select>
              </div>
            )}
            {activeTab === 'documents' && (
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-ink-secondary">
                  {isArabic ? 'تنتهي خلال:' : 'Expiring within:'}
                </span>
                <Select
                  aria-label={isArabic ? 'نطاق انتهاء المستندات' : 'Expiry lookahead'}
                  value={String(withinDays)}
                  onChange={(e) => setWithinDays(Number(e.target.value))}
                  className="w-[150px]"
                >
                  <option value="30">{isArabic ? '30 يوماً' : '30 days'}</option>
                  <option value="60">{isArabic ? '60 يوماً' : '60 days'}</option>
                  <option value="90">{isArabic ? '90 يوماً' : '90 days'}</option>
                  <option value="180">{isArabic ? '180 يوماً' : '180 days'}</option>
                </Select>
              </div>
            )}
          </div>
          {activeTab === 'payroll' && payrollReport && (
            <Badge
              tone={payrollReport.isProjected ? 'warning' : 'success'}
              className="rounded-full"
            >
              {payrollReport.isProjected
                ? isArabic
                  ? `تقديري · ${formatEnumLabel(payrollReport.runStatus, true)}`
                  : `Projected · ${formatEnumLabel(payrollReport.runStatus, false)}`
                : isArabic
                  ? 'مسير مُقفل ومُعتمد'
                  : 'Locked Payroll Run'}
            </Badge>
          )}
        </div>
      </Card>

      {activeTab === 'attendance' && (
        <PillTabPanel idPrefix="reports" tabId="attendance" className="space-y-4">
          {attendanceReport && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <Card padding="md">
                <span className="text-[11px] font-bold text-ink-muted uppercase">
                  {isArabic ? 'الموظفون' : 'Employees'}
                </span>
                <p className="text-xl font-bold text-ink-primary tabular-nums mt-1">
                  {attendanceReport.summary.totalEmployees}
                </p>
              </Card>
              <Card padding="md">
                <span className="text-[11px] font-bold text-ink-muted uppercase">
                  {isArabic ? 'إجمالي أيام الحضور' : 'Total Days Present'}
                </span>
                <p className="text-xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">
                  {attendanceReport.summary.totalDaysPresent}
                </p>
              </Card>
              <Card padding="md">
                <span className="text-[11px] font-bold text-ink-muted uppercase">
                  {isArabic ? 'ساعات العمل' : 'Working Hours'}
                </span>
                <p className="text-xl font-bold text-ink-primary tabular-nums mt-1">
                  {attendanceReport.summary.totalWorkingHours}h
                </p>
              </Card>
              <Card padding="md">
                <span className="text-[11px] font-bold text-ink-muted uppercase">
                  {isArabic ? 'بصمات مُبلّغ عنها' : 'Flagged Punches'}
                </span>
                <p className="text-xl font-bold text-amber-700 dark:text-amber-400 tabular-nums mt-1">
                  {attendanceReport.summary.totalFlaggedPunches}
                </p>
              </Card>
            </div>
          )}
          <Card>
            <CardHeader
              title={
                <span className="inline-flex items-center gap-2">
                  <FileSpreadsheet size={16} className="text-brand-600 dark:text-brand-400" />
                  <span>
                    {isArabic ? `تقرير الحضور الشهري (${period})` : `Monthly Attendance Report (${period})`}
                  </span>
                </span>
              }
            />
            <CardContent>
              {!attendanceReport || attendanceReport.rows.length === 0 ? (
                <EmptyState
                  icon={<FileSpreadsheet size={20} />}
                  title={isArabic ? 'لا توجد سجلات حضور لهذه الفترة.' : 'No attendance records for this period.'}
                />
              ) : (
                <DataTable
                  columns={attendanceColumns}
                  data={attendanceReport.rows}
                  getRowId={(r) => r.userId}
                  pageSize={25}
                  isArabic={isArabic}
                  tableClassName={cn(compactTableClassName, 'min-w-[680px]')}
                />
              )}
            </CardContent>
          </Card>
        </PillTabPanel>
      )}

      {activeTab === 'leaves' && (
        <PillTabPanel idPrefix="reports" tabId="leaves" className="space-y-4">
          {leaveReport && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <Card padding="md">
                <span className="text-[11px] font-bold text-ink-muted uppercase">
                  {isArabic ? 'الموظفون' : 'Employees'}
                </span>
                <p className="text-xl font-bold text-ink-primary tabular-nums mt-1">
                  {leaveReport.summary.totalEmployees}
                </p>
              </Card>
              <Card padding="md">
                <span className="text-[11px] font-bold text-ink-muted uppercase">
                  {isArabic ? 'الرصيد السنوي المتبقي' : 'Annual Days Left'}
                </span>
                <p className="text-xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">
                  {leaveReport.summary.totalAnnualRemaining}
                </p>
              </Card>
              <Card padding="md">
                <span className="text-[11px] font-bold text-ink-muted uppercase">
                  {isArabic ? 'أيام سنوية مستخدمة' : 'Annual Days Used'}
                </span>
                <p className="text-xl font-bold text-ink-primary tabular-nums mt-1">
                  {leaveReport.summary.totalAnnualUsed}
                </p>
              </Card>
              <Card padding="md">
                <span className="text-[11px] font-bold text-ink-muted uppercase">
                  {isArabic ? 'أيام مرضية مستخدمة' : 'Sick Days Used'}
                </span>
                <p className="text-xl font-bold text-amber-700 dark:text-amber-400 tabular-nums mt-1">
                  {leaveReport.summary.totalSickUsed}
                </p>
              </Card>
            </div>
          )}
          <Card>
            <CardHeader
              title={
                isArabic ? `تقرير أرصدة الإجازات (${year})` : `Leave Balances Report (${year})`
              }
            />
            <CardContent>
              {!leaveReport || leaveReport.rows.length === 0 ? (
                <EmptyState
                  icon={<FileSpreadsheet size={20} />}
                  title={isArabic ? 'لا توجد أرصدة إجازات لعرضها.' : 'No leave balances available.'}
                />
              ) : (
                <DataTable
                  columns={leaveColumns}
                  data={leaveReport.rows}
                  getRowId={(r) => r.userId}
                  pageSize={25}
                  isArabic={isArabic}
                  tableClassName={cn(compactTableClassName, 'min-w-[680px]')}
                />
              )}
            </CardContent>
          </Card>
        </PillTabPanel>
      )}

      {activeTab === 'payroll' && (
        <PillTabPanel idPrefix="reports" tabId="payroll" className="space-y-4">
          {payrollReport && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <Card padding="md">
                <span className="text-[11px] font-bold text-ink-muted uppercase">
                  {isArabic ? 'إجمالي الرواتب' : 'Total Gross'}
                </span>
                <p className="text-xl font-bold text-ink-primary tabular-nums mt-1">
                  {moneySar(payrollReport.totals.totalGrossSar)}{' '}
                  <span className="text-xs text-ink-muted">SAR</span>
                </p>
              </Card>
              <Card padding="md">
                <span className="text-[11px] font-bold text-rose-700 dark:text-rose-400 uppercase">
                  {isArabic ? 'التأمينات (الموظفون)' : 'GOSI Employee'}
                </span>
                <p className="text-xl font-bold text-rose-700 dark:text-rose-400 tabular-nums mt-1">
                  {moneySar(payrollReport.totals.totalGosiEmployeeSar)}{' '}
                  <span className="text-xs text-ink-muted">SAR</span>
                </p>
              </Card>
              <Card padding="md">
                <span className="text-[11px] font-bold text-ink-muted uppercase">
                  {isArabic ? 'التأمينات (الشركة)' : 'GOSI Employer'}
                </span>
                <p className="text-xl font-bold text-ink-primary tabular-nums mt-1">
                  {moneySar(payrollReport.totals.totalGosiEmployerSar)}{' '}
                  <span className="text-xs text-ink-muted">SAR</span>
                </p>
              </Card>
              <Card padding="md">
                <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 uppercase">
                  {payrollReport.isProjected
                    ? isArabic
                      ? 'الصافي المتوقع'
                      : 'Projected Net'
                    : isArabic
                      ? 'الصافي المودع'
                      : 'Net Disbursed'}
                </span>
                <p className="text-xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">
                  {moneySar(payrollReport.totals.totalNetSar)}{' '}
                  <span className="text-xs text-ink-muted">SAR</span>
                </p>
              </Card>
            </div>
          )}
          <Card>
            <CardHeader
              title={
                isArabic ? `سجل الرواتب (${period})` : `Payroll Register (${period})`
              }
            />
            <CardContent>
              {!payrollReport || payrollReport.rows.length === 0 ? (
                <EmptyState
                  icon={<FileSpreadsheet size={20} />}
                  title={isArabic ? 'لا توجد سجلات رواتب لهذه الفترة.' : 'No payroll register rows for this period.'}
                />
              ) : (
                <DataTable
                  columns={payrollColumns}
                  data={payrollReport.rows}
                  getRowId={(r) => r.employeeId}
                  pageSize={25}
                  isArabic={isArabic}
                  tableClassName={cn(compactTableClassName, 'min-w-[760px]')}
                />
              )}
            </CardContent>
          </Card>
        </PillTabPanel>
      )}

      {activeTab === 'documents' && (
        <PillTabPanel idPrefix="reports" tabId="documents" className="space-y-4">
          {documentReport && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Card padding="md">
                <span className="text-[11px] font-bold text-ink-muted uppercase">
                  {isArabic ? 'إجمالي المستندات المراقبة' : 'Total Flagged'}
                </span>
                <p className="text-xl font-bold text-ink-primary tabular-nums mt-1">
                  {documentReport.summary.totalFlagged}
                </p>
              </Card>
              <Card padding="md">
                <span className="text-[11px] font-bold text-rose-700 dark:text-rose-400 uppercase">
                  {isArabic ? 'منتهية الصلاحية' : 'Already Expired'}
                </span>
                <p className="text-xl font-bold text-rose-700 dark:text-rose-400 tabular-nums mt-1">
                  {documentReport.summary.expiredCount}
                </p>
              </Card>
              <Card padding="md">
                <span className="text-[11px] font-bold text-amber-700 dark:text-amber-400 uppercase">
                  {isArabic ? `تنتهي خلال ${withinDays} يوم` : `Expiring in ${withinDays}d`}
                </span>
                <p className="text-xl font-bold text-amber-700 dark:text-amber-400 tabular-nums mt-1">
                  {documentReport.summary.expiringSoonCount}
                </p>
              </Card>
            </div>
          )}
          <Card>
            <CardHeader
              title={
                isArabic
                  ? `قائمة انتهاء المستندات (خلال ${withinDays} يوماً)`
                  : `Document Expiry List (Within ${withinDays} Days)`
              }
            />
            <CardContent>
              {!documentReport || documentReport.rows.length === 0 ? (
                <EmptyState
                  icon={<FileSpreadsheet size={20} />}
                  title={
                    isArabic
                      ? `لا توجد مستندات منتهية أو تنتهي خلال ${withinDays} يوماً.`
                      : `No documents expired or expiring within ${withinDays} days.`
                  }
                />
              ) : (
                <DataTable
                  columns={documentColumns}
                  data={documentReport.rows}
                  getRowId={(r) => r.id}
                  pageSize={25}
                  isArabic={isArabic}
                  tableClassName={cn(compactTableClassName, 'min-w-[680px]')}
                />
              )}
            </CardContent>
          </Card>
        </PillTabPanel>
      )}
    </div>
  );
};
