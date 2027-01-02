import React, { useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import {
  Users,
  Radio,
  CalendarCheck,
  Building2,
  TrendingUp,
  ShieldCheck,
  AlertTriangle,
  ArrowUpRight,
  MapPin,
  CheckCircle2,
  Download,
  BarChart3,
  PieChart as PieChartIcon,
  Layers,
  XCircle,
  ChevronRight,
  RefreshCw,
} from 'lucide-react';
import { AdminBranch, AdminEmployee, AdminLeaveItem, LivePunchLog } from '../data/mockAdminData';
import { PayrollSummary, toWorkspaceIsoDate } from '../api/client';
import { AdminTab } from './Sidebar';
import { PageHeader } from './ui/PageHeader';
import { Card } from './ui/Card';
import { Button } from './ui/Button';
import { Badge } from './ui/Badge';
import { DataTable, DataTableColumnHeader, compactTableClassName } from './ui/DataTable';
import { Avatar } from './ui/Avatar';
import { DetailDrawer, DetailField, DetailFieldGrid } from './ui/DetailDrawer';
import { formatCompactDate } from '../utils/compactDate';
import {
  formatAccuracyMeters,
  formatDistanceMeters,
  formatEnumLabel,
} from '../utils/format';
import {
  countOnApprovedLeaveToday,
  punchesOnDay,
  summariseTodayAttendance,
} from '../utils/dashboardMetrics';
import { cn } from './ui/cn';
import { EmptyState } from './ui/StateNotice';

interface OverviewViewProps {
  onNavigate: (tab: AdminTab) => void;
  onSelectPunch: (punch: LivePunchLog) => void;
  onExportWps: () => void;
  exportingWps?: boolean;
  isArabic: boolean;
  employees: AdminEmployee[];
  branches: AdminBranch[];
  leaves: AdminLeaveItem[];
  attendance: LivePunchLog[];
  attendanceTrend: LivePunchLog[];
  payroll: PayrollSummary;
  workspaceTimezone?: string | null;
  lastUpdatedAt?: Date | null;
  onRefresh?: () => void;
  refreshing?: boolean;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  onNavigate,
  onSelectPunch,
  onExportWps,
  exportingWps = false,
  isArabic,
  employees,
  branches,
  leaves,
  attendance,
  attendanceTrend,
  payroll,
  workspaceTimezone,
  lastUpdatedAt,
  onRefresh,
  refreshing = false,
}) => {
  const [selectedDayIdx, setSelectedDayIdx] = useState<number>(6);
  // Design A+C: compact rows open a DetailDrawer; actions live in its footer.
  // Pure stat KPI cards / charts above stay unchanged (no row detail).
  const [selectedPunchId, setSelectedPunchId] = useState<string | null>(null);
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [selectedDeptName, setSelectedDeptName] = useState<string | null>(null);

  // M1: every "today" figure is scoped to today in the workspace's timezone
  // (default Asia/Riyadh) so it matches the API's dateIso even when viewed
  // from another timezone.
  const effectiveTimezone = workspaceTimezone?.trim() || 'Asia/Riyadh';
  const todayIso = toWorkspaceIsoDate(new Date(), effectiveTimezone);
  const payrollLocked = payroll.status === 'LOCKED';
  const payrollStatusLabel =
    payroll.status === 'LOCKED'
      ? isArabic
        ? 'مُقفل ومُعتمد'
        : 'Locked'
      : payroll.status === 'REVIEWED'
        ? isArabic
          ? 'تمت المراجعة'
          : 'Reviewed'
        : payroll.status === 'PREPARED'
          ? isArabic
            ? 'مُعد (غير مقفل)'
            : 'Prepared'
          : isArabic
            ? 'غير مُعد بعد'
            : 'Not prepared';
  const lastUpdatedLabel = useMemo(() => {
    if (!lastUpdatedAt) return null;
    try {
      return new Intl.DateTimeFormat(isArabic ? 'ar-SA' : 'en-GB', {
        timeZone: effectiveTimezone,
        hour: '2-digit',
        minute: '2-digit',
      }).format(lastUpdatedAt);
    } catch {
      return lastUpdatedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
  }, [lastUpdatedAt, effectiveTimezone, isArabic]);
  const todaySource = attendanceTrend.length > 0 ? attendanceTrend : attendance;
  const todayAttendance = punchesOnDay(todaySource, todayIso);
  const { checkedIn, verifiedPunchesCount, flaggedPunchesCount } =
    summariseTodayAttendance(todaySource, todayIso);
  const onSiteRate = employees.length ? Math.round((checkedIn / employees.length) * 100) : 0;
  const pendingLeaves = leaves.filter(
    (request) =>
      request.status === 'PENDING' ||
      request.status === 'PENDING_MANAGER' ||
      request.status === 'PENDING_HR',
  ).length;

  const activeEmployeeIds = new Set(employees.map((employee) => employee.employeeId));
  // Who's off = approved leave covering today, not all approved history.
  const onLeaveToday = countOnApprovedLeaveToday(leaves, todayIso, activeEmployeeIds);

  const recentAttendance = useMemo(() => attendance.slice(0, 5), [attendance]);

  const recentColumns = useMemo<ColumnDef<LivePunchLog>[]>(
    () => [
      {
        accessorKey: 'employeeName',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'الموظف' : 'Employee'}
          />
        ),
        meta: { label: isArabic ? 'الموظف' : 'Employee' },
        cell: ({ row }) => {
          const log = row.original;
          return (
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar name={log.employeeName} size="md" />
              <div className="flex flex-col min-w-0">
                <span className="font-semibold text-ink-primary truncate">{log.employeeName}</span>
                <span className="text-[11px] text-ink-muted tabular-nums truncate">
                  {log.employeeId} • {log.jobTitle}
                </span>
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'branchName',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'الفرع' : 'Branch'}
          />
        ),
        meta: {
          label: isArabic ? 'الفرع' : 'Branch',
          cellClassName: 'text-ink-secondary max-w-[180px]',
        },
        cell: ({ row }) => (
          <span className="block truncate" title={row.original.branchName}>
            {row.original.branchName}
          </span>
        ),
      },
      {
        accessorKey: 'timestamp',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'الوقت والنوع' : 'Time / Type'}
          />
        ),
        meta: {
          label: isArabic ? 'الوقت والنوع' : 'Time / Type',
          cellClassName: 'tabular-nums',
        },
        cell: ({ row }) => {
          const log = row.original;
          return (
            <>
              <span className="font-semibold text-ink-primary whitespace-nowrap">{log.timestamp}</span>
              <span
                className={cn(
                  'mt-0.5 inline-flex rounded-full px-1.5 py-px text-[10px] font-bold',
                  log.type === 'CHECK_IN'
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
                )}
              >
                {log.type === 'CHECK_IN'
                  ? isArabic
                    ? 'تسجيل حضور'
                    : 'PUNCH IN'
                  : isArabic
                    ? 'تسجيل انصراف'
                    : 'PUNCH OUT'}
              </span>
            </>
          );
        },
      },
      {
        accessorKey: 'distanceMeters',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'المسافة والدقة' : 'Distance & GPS'}
          />
        ),
        meta: {
          label: isArabic ? 'المسافة والدقة' : 'Distance & GPS',
          cellClassName: 'tabular-nums',
        },
        cell: ({ row }) => {
          const log = row.original;
          return (
            <>
              <span className="font-semibold text-ink-primary">
                {formatDistanceMeters(log.distanceMeters, isArabic)} {isArabic ? 'عن الفرع' : 'from HQ'}
              </span>
              <span className="block text-xs text-ink-muted">
                {isArabic ? 'دقة' : 'Acc'} {formatAccuracyMeters(log.accuracyMeters, isArabic)}
              </span>
            </>
          );
        },
      },
      {
        accessorKey: 'status',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'الحالة الأمنية' : 'Security Status'}
          />
        ),
        meta: { label: isArabic ? 'الحالة الأمنية' : 'Security Status' },
        cell: ({ row }) => renderPunchStatusBadge(row.original),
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
    // renderPunchStatusBadge copy is driven by isArabic.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isArabic],
  );

  // Workforce composition metrics
  const saudiCount = employees.filter((e) => e.isSaudi).length;
  const expatCount = Math.max(0, employees.length - saudiCount);
  const saudizationRate = employees.length
    ? Math.round((saudiCount / employees.length) * 100)
    : 0;
  const remoteEligibleCount = employees.filter((e) => e.isRemoteAllowed).length;
  const officeAssignedCount = Math.max(0, employees.length - remoteEligibleCount);

  // 7-day attendance trend built entirely from real punches. Prior days are
  // grouped from the ranged /attendance/all fetch by dateIso; today's point
  // summarises the very same `attendance` list the KPI cards and the live
  // stream use — one source of truth, so the chart cannot disagree with
  // the rest of the page. (Previously this chart fabricated every point
  // from headcount percentages, e.g. "Verified: 4" on a day with 0 punches.)
  const weeklyTrend = useMemo(() => {
    const summariseDay = (records: LivePunchLog[]) => {
      const verifiedIds = new Set<string>();
      const remoteIds = new Set<string>();
      let verifiedPunches = 0;
      for (const record of records) {
        if (record.status === 'VERIFIED') verifiedPunches += 1;
        if (record.type !== 'CHECK_IN') continue;
        if (record.workMode === 'REMOTE') {
          remoteIds.add(record.employeeId);
        } else if (record.status === 'VERIFIED') {
          verifiedIds.add(record.employeeId);
        }
      }
      return {
        verified: verifiedIds.size,
        remote: remoteIds.size,
        flagged: records.length - verifiedPunches,
      };
    };

    const dayNamesEn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const dayNamesAr = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    const days: { en: string; ar: string; verified: number; remote: number; flagged: number }[] =
      [];

    for (let offset = 6; offset >= 1; offset -= 1) {
      const date = new Date();
      date.setDate(date.getDate() - offset);
      const iso = toWorkspaceIsoDate(date, effectiveTimezone);
      days.push({
        en: dayNamesEn[date.getDay()],
        ar: dayNamesAr[date.getDay()],
        ...summariseDay(attendanceTrend.filter((record) => record.dateIso === iso)),
      });
    }
    days.push({ en: 'Today', ar: 'اليوم', ...summariseDay(todayAttendance) });
    return days;
  }, [todayAttendance, attendanceTrend, todayIso, effectiveTimezone]);

  // SVG coordinates for the 7-day area chart (width 640, height 190)
  const chartGeom = useMemo(() => {
    const width = 640;
    const height = 190;
    const padX = 36;
    const padTop = 22;
    const padBottom = 28;
    const plotW = width - padX * 2;
    const plotH = height - padTop - padBottom;
    const maxVal = Math.max(
      employees.length + 2,
      ...weeklyTrend.map((d) => d.verified + d.remote),
      6,
    );

    const points = weeklyTrend.map((d, i) => {
      const x = padX + (i / (weeklyTrend.length - 1)) * plotW;
      const yVerified = padTop + plotH - (d.verified / maxVal) * plotH;
      const yRemote = padTop + plotH - (d.remote / maxVal) * plotH;
      return { x, yVerified, yRemote, data: d };
    });

    const buildSmoothPath = (coords: Array<{ x: number; y: number }>) => {
      if (coords.length === 0) return '';
      return coords.reduce((acc, pt, i, arr) => {
        if (i === 0) return `M ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
        const prev = arr[i - 1];
        const cx1 = prev.x + (pt.x - prev.x) * 0.45;
        const cy1 = prev.y;
        const cx2 = prev.x + (pt.x - prev.x) * 0.55;
        const cy2 = pt.y;
        return `${acc} C ${cx1.toFixed(1)} ${cy1.toFixed(1)}, ${cx2.toFixed(1)} ${cy2.toFixed(1)}, ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
      }, '');
    };

    const verifiedLine = buildSmoothPath(
      points.map((p) => ({ x: p.x, y: p.yVerified })),
    );
    const remoteLine = buildSmoothPath(
      points.map((p) => ({ x: p.x, y: p.yRemote })),
    );
    const baselineY = padTop + plotH;
    const verifiedArea = `${verifiedLine} L ${points[points.length - 1].x.toFixed(1)} ${baselineY} L ${points[0].x.toFixed(1)} ${baselineY} Z`;
    const remoteArea = `${remoteLine} L ${points[points.length - 1].x.toFixed(1)} ${baselineY} L ${points[0].x.toFixed(1)} ${baselineY} Z`;
    const hitWidth = plotW / Math.max(weeklyTrend.length - 1, 1);

    return {
      width,
      height,
      padX,
      padTop,
      baselineY,
      plotH,
      maxVal,
      points,
      verifiedLine,
      verifiedArea,
      remoteLine,
      remoteArea,
      hitWidth,
    };
  }, [weeklyTrend, employees.length]);

  const activeDay = weeklyTrend[selectedDayIdx] ?? weeklyTrend[weeklyTrend.length - 1];

  // Department payroll & headcount breakdown for horizontal bar chart
  const departmentBreakdown = useMemo(() => {
    const map = new Map<
      string,
      {
        department: string;
        count: number;
        basicSar: number;
        allowancesSar: number;
        netSar: number;
      }
    >();

    for (const emp of employees) {
      const dept = emp.department || 'General';
      const current = map.get(dept) ?? {
        department: dept,
        count: 0,
        basicSar: 0,
        allowancesSar: 0,
        netSar: 0,
      };
      current.count += 1;
      current.basicSar += emp.basicSalarySar;
      current.allowancesSar += emp.housingAllowanceSar + emp.transportAllowanceSar;
      current.netSar += emp.netSalarySar;
      map.set(dept, current);
    }

    const list = Array.from(map.values()).sort((a, b) => b.netSar - a.netSar);
    const maxDeptSar = Math.max(...list.map((d) => d.basicSar + d.allowancesSar), 1);
    return { list: list.slice(0, 5), maxDeptSar };
  }, [employees]);

  // SVG Donut geometry (radius = 58, circumference = 2 * PI * 58 = 364.4)
  const donutRadius = 58;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const officeArc = employees.length
    ? (officeAssignedCount / employees.length) * donutCircumference
    : 0;
  const remoteArc = employees.length
    ? Math.max(0, donutCircumference - officeArc)
    : 0;

  const renderPunchStatusBadge = (log: LivePunchLog) => {
    if (log.status === 'VERIFIED') {
      return (
        <Badge tone="success" className="gap-1 rounded-full">
          <ShieldCheck size={11} aria-hidden="true" />
          <span>{isArabic ? 'مُعتمد' : 'Passed'}</span>
        </Badge>
      );
    }
    if (log.status === 'REJECTED') {
      return (
        <Badge tone="danger" className="gap-1 rounded-full">
          <XCircle size={11} aria-hidden="true" />
          <span>{isArabic ? 'مرفوض' : 'Rejected'}</span>
        </Badge>
      );
    }
    return (
      <Badge tone="warning" className="gap-1 rounded-full">
        <AlertTriangle size={11} aria-hidden="true" />
        <span>
          {isArabic ? 'مُبلغ' : 'Flagged'}
          {log.securityFlags.length > 0 ? ` (${log.securityFlags.length})` : ''}
        </span>
      </Badge>
    );
  };

  const selectedPunch = selectedPunchId
    ? (attendance.find((log) => log.id === selectedPunchId) ?? null)
    : null;
  const selectedBranch = selectedBranchId
    ? (branches.find((b) => b.id === selectedBranchId) ?? null)
    : null;
  const selectedDept = selectedDeptName
    ? (departmentBreakdown.list.find((d) => d.department === selectedDeptName) ?? null)
    : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title={isArabic ? 'نظرة عامة تنفيذية' : 'Executive Overview'}
        subtitle={
          isArabic
            ? 'مؤشرات القوى العاملة والحضور الأمني ومسير الرواتب المباشرة'
            : 'Real-time workforce, attendance security, and payroll telemetry'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {lastUpdatedLabel && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-subtle/70 px-2.5 py-1 text-[11px] font-medium text-ink-muted tabular-nums">
                {isArabic
                  ? `آخر تحديث ${lastUpdatedLabel} (${effectiveTimezone})`
                  : `Last updated ${lastUpdatedLabel} (${effectiveTimezone})`}
              </span>
            )}
            {onRefresh && (
              <Button
                variant="outline"
                size="sm"
                loading={refreshing}
                onClick={onRefresh}
              >
                {!refreshing && <RefreshCw size={13} aria-hidden="true" />}
                <span>{isArabic ? 'تحديث' : 'Refresh'}</span>
              </Button>
            )}
            <Button variant="outline" size="sm" loading={exportingWps} onClick={onExportWps}>
              {!exportingWps && <Download size={14} aria-hidden="true" />}
              <span>{isArabic ? 'تصدير ملف مدد CSV' : 'Export Mudad WPS'}</span>
            </Button>
          </div>
        }
      />

      {/* Row 1: Executive KPI Cards with Sparklines & Progress Indicators */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* KPI 1: Total Workforce */}
        <button
          type="button"
          onClick={() => onNavigate('employees')}
          className="text-start p-5 rounded-xl bg-surface-card border border-line shadow-card relative overflow-hidden group hover:border-brand-600/40 dark:hover:border-brand-400/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-ink-muted">
              {isArabic ? 'إجمالي القوى العاملة' : 'Total Workforce'}
            </span>
            <Users size={16} className="text-ink-muted group-hover:text-brand-600 dark:group-hover:text-brand-400 transition-colors" aria-hidden="true" />
          </div>
          <div className="flex items-end justify-between gap-2">
            <div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-bold text-ink-primary tabular-nums">
                  {employees.length}
                </span>
                <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 inline-flex items-center tabular-nums">
                  <TrendingUp size={12} className="me-0.5" aria-hidden="true" />
                  {saudizationRate}% {isArabic ? 'سعودة' : 'Saudi'}
                </span>
              </div>
              <p className="text-xs text-ink-muted mt-1 tabular-nums">
                {isArabic
                  ? `${saudiCount} سعودي · ${expatCount} مقيم`
                  : `${saudiCount} Saudi · ${expatCount} Expat`}
              </p>
            </div>
            <svg width="72" height="32" viewBox="0 0 72 32" className="overflow-visible shrink-0" aria-hidden="true">
              <path
                d="M2 26 L16 22 L30 24 L44 15 L58 12 L70 6"
                fill="none"
                stroke="#0284C7"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
              <circle cx="70" cy="6" r="3" fill="#0284C7" />
            </svg>
          </div>
        </button>

        {/* KPI 2: On-Site Attendance Rate with Radial Gauge */}
        <button
          type="button"
          onClick={() => onNavigate('attendance')}
          className="text-start p-5 rounded-xl bg-surface-card border border-line shadow-card relative overflow-hidden group hover:border-brand-600/40 dark:hover:border-brand-400/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-ink-muted">
              {isArabic ? 'نسبة الحضور اليوم' : 'Attendance Rate Today'}
            </span>
            <Radio size={16} className="text-ink-muted group-hover:text-brand-600 dark:group-hover:text-brand-400 transition-colors" aria-hidden="true" />
          </div>
          <div className="flex items-end justify-between gap-2">
            <div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-bold text-ink-primary tabular-nums">
                  {onSiteRate}%
                </span>
                <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 tabular-nums">
                  {checkedIn}/{employees.length} {isArabic ? 'حاضر' : 'present'}
                </span>
              </div>
              <p className="text-xs text-ink-muted mt-1 tabular-nums">
                {todayAttendance.length === 0
                  ? isArabic
                    ? `لا توجد بصمات مسجلة اليوم بعد (${todayIso})`
                    : `No punches recorded yet today (${todayIso})`
                  : isArabic
                    ? `${verifiedPunchesCount} بصمة موثقة اليوم · ${flaggedPunchesCount} تنبيه اليوم`
                    : `${verifiedPunchesCount} verified punches today · ${flaggedPunchesCount} flagged today`}
              </p>
            </div>
            <svg width="42" height="42" viewBox="0 0 42 42" className="-rotate-90 shrink-0" aria-hidden="true">
              <circle
                cx="21"
                cy="21"
                r="16"
                fill="none"
                stroke="currentColor"
                strokeWidth="4"
                className="text-surface-subtle"
              />
              <circle
                cx="21"
                cy="21"
                r="16"
                fill="none"
                stroke="#0D9488"
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray={2 * Math.PI * 16}
                strokeDashoffset={
                  2 * Math.PI * 16 * (1 - Math.min(100, Math.max(0, onSiteRate)) / 100)
                }
              />
            </svg>
          </div>
        </button>

        {/* KPI 3: Who's Off & Leave Pipeline */}
        <button
          type="button"
          onClick={() => onNavigate('leaves')}
          className="text-start p-5 rounded-xl bg-surface-card border border-line shadow-card relative overflow-hidden group hover:border-brand-600/40 dark:hover:border-brand-400/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-ink-muted">
              {isArabic ? 'الإجازات والطلبات' : "Who's Off & Leaves"}
            </span>
            <CalendarCheck size={16} className="text-ink-muted group-hover:text-brand-600 dark:group-hover:text-brand-400 transition-colors" aria-hidden="true" />
          </div>
          <div className="flex items-end justify-between gap-2">
            <div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-bold text-ink-primary tabular-nums">
                  {onLeaveToday}
                </span>
                <span className="text-xs font-medium text-amber-700 dark:text-amber-400 tabular-nums">
                  {isArabic ? `${pendingLeaves} بانتظار الاعتماد` : `${pendingLeaves} pending`}
                </span>
              </div>
              <p className="text-xs text-ink-muted mt-1 tabular-nums">
                {isArabic
                  ? 'في إجازة معتمدة اليوم'
                  : 'on approved leave today'}
              </p>
            </div>
            <div className="flex items-end gap-1 h-8 shrink-0" aria-hidden="true">
              {[40, 75, 55, 90, 65].map((h, idx) => (
                <span
                  key={idx}
                  style={{ height: `${h}%` }}
                  className={`w-2 rounded-t ${
                    idx === 3 ? 'bg-amber-500' : 'bg-amber-500/30 dark:bg-amber-500/25'
                  }`}
                />
              ))}
            </div>
          </div>
        </button>

        {/* KPI 4: Monthly Net Payroll */}
        <button
          type="button"
          onClick={() => onNavigate('payroll')}
          className="text-start p-5 rounded-xl bg-surface-card border border-line shadow-card relative overflow-hidden group hover:border-brand-600/40 dark:hover:border-brand-400/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between mb-3 gap-2">
            <span className="text-xs font-medium text-ink-muted">
              {payrollLocked
                ? isArabic
                  ? 'صافي مسير الرواتب المودع'
                  : 'Monthly Net Payroll (Locked)'
                : isArabic
                  ? 'صافي الرواتب المتوقع'
                  : 'Projected Monthly Net'}
            </span>
            <Badge
              tone={payrollLocked ? 'success' : 'neutral'}
              className="rounded-full text-[10px] px-2 py-0.5 shrink-0"
            >
              {payrollStatusLabel}
            </Badge>
          </div>
          <div className="flex items-end justify-between gap-2">
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl font-bold text-ink-primary tabular-nums">
                  {payroll.totals.totalNetDisbursedSar.toLocaleString()}
                </span>
                <span className="text-xs font-medium text-ink-muted">SAR</span>
              </div>
              <p className="text-xs text-ink-muted mt-1 tabular-nums">
                {isArabic
                  ? `التأمينات (GOSI): ${Math.round(payroll.totals.totalGosiEmployeeSar + payroll.totals.totalGosiEmployerSar).toLocaleString()} ر.س`
                  : `GOSI Combined: ${Math.round(payroll.totals.totalGosiEmployeeSar + payroll.totals.totalGosiEmployerSar).toLocaleString()} SAR`}
              </p>
            </div>
            <svg width="68" height="32" viewBox="0 0 68 32" className="overflow-visible shrink-0" aria-hidden="true">
              <path
                d="M2 24 L18 20 L34 18 L50 10 L66 7"
                fill="none"
                stroke="#0D9488"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
              <circle cx="66" cy="7" r="3" fill="#0D9488" />
            </svg>
          </div>
        </button>
      </div>

      {/* Row 2: Executive Charts — 7-Day Attendance Area Graph & Workforce Composition Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* 7-Day Attendance & Anti-Spoofing Trend Graph (8 cols) */}
        <Card className="lg:col-span-8 p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <BarChart3 size={18} className="text-brand-600 dark:text-brand-400" aria-hidden="true" />
                  <h2 className="font-semibold text-sm sm:text-base text-ink-primary">
                    {isArabic
                      ? 'منحنى الحضور والتحقق الجغرافي الأسبوعي'
                      : 'Weekly Attendance & Geofence Verification Trend'}
                  </h2>
                </div>
                <p className="text-xs text-ink-secondary mt-0.5">
                  {isArabic
                    ? 'مقارنة الحضور الميداني الموثق مع العمل عن بُعد والتنبيهات الأمنية'
                    : 'On-site verified check-ins vs. remote hub activity across the Saudi workweek'}
                </p>
              </div>

              <div className="flex flex-col sm:items-end gap-1.5">
                <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold">
                  <span className="inline-flex items-center gap-1.5 text-ink-secondary">
                    <span className="w-2.5 h-2.5 rounded-full bg-teal-600 dark:bg-teal-400" aria-hidden="true" />
                    {isArabic ? 'حضور ميداني موثق' : 'Verified On-Site'}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-ink-secondary">
                    <span className="w-2.5 h-2.5 rounded-full bg-brand-600 dark:bg-brand-400" aria-hidden="true" />
                    {isArabic ? 'عمل عن بُعد' : 'Remote Hub'}
                  </span>
                </div>
                <span className="text-[11px] text-ink-muted">
                  {isArabic
                    ? 'آخر ٧ أيام · سجلات حضور فعلية'
                    : 'Last 7 days · live attendance records'}
                </span>
              </div>
            </div>

            {/* Accessible Selected-Day Readout */}
            <div
              aria-live="polite"
              className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-subtle/70 px-3.5 py-2 text-xs"
            >
              <span className="font-semibold text-ink-primary">
                {isArabic ? activeDay.ar : activeDay.en}
              </span>
              <div className="flex flex-wrap items-center gap-4 tabular-nums">
                <span className="text-teal-700 dark:text-teal-300 font-semibold">
                  {isArabic ? 'موثق:' : 'Verified:'} {activeDay.verified}
                </span>
                <span className="text-brand-600 dark:text-brand-400 font-semibold">
                  {isArabic ? 'عن بُعد:' : 'Remote:'} {activeDay.remote}
                </span>
                <span className="text-amber-700 dark:text-amber-300 font-semibold">
                  {isArabic ? 'تنبيهات:' : 'Flags:'} {activeDay.flagged}
                </span>
              </div>
            </div>

            {/* Interactive SVG Area Line Chart */}
            <div dir="ltr" className="w-full overflow-x-auto">
              <svg
                style={{ direction: 'ltr' }}
                viewBox={`0 0 ${chartGeom.width} ${chartGeom.height}`}
                className="w-full h-52 min-w-[460px] select-none"
                role="img"
                aria-label={isArabic ? 'مخطط الحضور الأسبوعي' : 'Weekly attendance area graph'}
              >
                <defs>
                  <linearGradient id="verifiedGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0D9488" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="#0D9488" stopOpacity="0.0" />
                  </linearGradient>
                  <linearGradient id="remoteGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0284C7" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#0284C7" stopOpacity="0.0" />
                  </linearGradient>
                </defs>

                {/* Horizontal Grid Lines */}
                {[0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => {
                  const y = chartGeom.padTop + ratio * chartGeom.plotH;
                  const val = Math.round(chartGeom.maxVal * (1 - ratio));
                  return (
                    <g key={idx}>
                      <line
                        x1={chartGeom.padX}
                        y1={y}
                        x2={chartGeom.width - chartGeom.padX}
                        y2={y}
                        stroke="currentColor"
                        strokeDasharray="4 4"
                        className="text-line"
                      />
                      <text
                        x={chartGeom.padX - 8}
                        y={y + 4}
                        textAnchor="end"
                        className="fill-ink-muted text-[11px] font-mono tabular-nums"
                      >
                        {val}
                      </text>
                    </g>
                  );
                })}

                {/* Gradient Areas & Smooth Curves */}
                <path d={chartGeom.verifiedArea} fill="url(#verifiedGrad)" />
                <path d={chartGeom.remoteArea} fill="url(#remoteGrad)" />

                <path
                  d={chartGeom.verifiedLine}
                  fill="none"
                  stroke="#0D9488"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
                <path
                  d={chartGeom.remoteLine}
                  fill="none"
                  stroke="#0284C7"
                  strokeWidth="2.5"
                  strokeDasharray="5 4"
                  strokeLinecap="round"
                />

                {/* Data Nodes & Keyboard/Tap/Hover Interactive Columns */}
                {chartGeom.points.map((pt, idx) => {
                  const isSelected = selectedDayIdx === idx;
                  return (
                    <g
                      key={pt.data.en}
                      role="button"
                      tabIndex={0}
                      aria-label={
                        isArabic
                          ? `${pt.data.ar}: ${pt.data.verified} موثق، ${pt.data.remote} عن بُعد`
                          : `${pt.data.en}: ${pt.data.verified} verified, ${pt.data.remote} remote`
                      }
                      aria-pressed={isSelected}
                      onMouseEnter={() => setSelectedDayIdx(idx)}
                      onFocus={() => setSelectedDayIdx(idx)}
                      onClick={() => setSelectedDayIdx(idx)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedDayIdx(idx);
                        }
                      }}
                      className="cursor-pointer group"
                    >
                      <rect
                        x={pt.x - chartGeom.hitWidth / 2}
                        y={chartGeom.padTop}
                        width={chartGeom.hitWidth}
                        height={chartGeom.plotH + 24}
                        rx={6}
                        fill="transparent"
                        strokeWidth={1.5}
                        className="stroke-transparent group-focus-visible:stroke-brand-600 dark:group-focus-visible:stroke-brand-400"
                      />
                      {isSelected && (
                        <line
                          x1={pt.x}
                          y1={chartGeom.padTop}
                          x2={pt.x}
                          y2={chartGeom.baselineY}
                          stroke="#0D9488"
                          strokeWidth="1.2"
                          strokeDasharray="2 2"
                        />
                      )}
                      <circle
                        cx={pt.x}
                        cy={pt.yVerified}
                        r={isSelected ? 6 : 4}
                        fill="#0D9488"
                        stroke="#ffffff"
                        strokeWidth="2"
                      />
                      <circle
                        cx={pt.x}
                        cy={pt.yRemote}
                        r={isSelected ? 5 : 3.5}
                        fill="#0284C7"
                        stroke="#ffffff"
                        strokeWidth="1.5"
                      />
                      {/* Day Label */}
                      <text
                        x={pt.x}
                        y={chartGeom.height - 6}
                        textAnchor="middle"
                        className={`text-[11px] font-semibold ${
                          isSelected
                            ? 'fill-brand-600 dark:fill-brand-400'
                            : 'fill-ink-muted'
                        }`}
                      >
                        {isArabic ? pt.data.ar : pt.data.en}
                      </text>

                      {/* Value Badge on Selected Node */}
                      {isSelected && (
                        <g transform={`translate(${pt.x}, ${Math.max(18, pt.yVerified - 14)})`}>
                          <rect
                            x="-28"
                            y="-15"
                            width="56"
                            height="18"
                            rx="5"
                            className="fill-ink-primary"
                          />
                          <text
                            x="0"
                            y="-3"
                            textAnchor="middle"
                            className="fill-surface-card text-[11px] font-bold tabular-nums"
                          >
                            {pt.data.verified}/{pt.data.remote}R
                          </text>
                        </g>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>

          {/* Bottom Summary Bar */}
          <div className="mt-3 pt-3 border-t border-line grid grid-cols-3 gap-3 text-center">
            <div className="p-2.5 rounded-xl bg-surface-subtle/70">
              <p className="text-[11px] font-semibold text-ink-muted uppercase tracking-wide">
                {isArabic ? 'بصمات موثقة اليوم (6 طبقات)' : '6-Layer Verified Today'}
              </p>
              <p className="text-sm font-extrabold text-emerald-700 dark:text-emerald-400 mt-0.5 tabular-nums">
                {verifiedPunchesCount}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-surface-subtle/70">
              <p className="text-[11px] font-semibold text-ink-muted uppercase tracking-wide">
                {isArabic ? 'المتواجدون عن بُعد' : 'Remote Hub Eligible'}
              </p>
              <p className="text-sm font-extrabold text-brand-600 dark:text-brand-400 mt-0.5 tabular-nums">
                {remoteEligibleCount}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-surface-subtle/70">
              <p className="text-[11px] font-semibold text-ink-muted uppercase tracking-wide">
                {isArabic ? 'تنبيهات اليوم' : 'Spoofing Flags Today'}
              </p>
              <p className="text-sm font-extrabold text-amber-700 dark:text-amber-400 mt-0.5 tabular-nums">
                {flaggedPunchesCount}
              </p>
            </div>
          </div>
        </Card>

        {/* Workforce Distribution & Work-Mode Donut Chart (4 cols) */}
        <Card className="lg:col-span-4 p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <PieChartIcon size={18} className="text-brand-navy dark:text-brand-400" aria-hidden="true" />
              <h2 className="font-semibold text-sm sm:text-base text-ink-primary">
                {isArabic ? 'توزيع القوى العاملة ونمط العمل' : 'Workforce & Mode Split'}
              </h2>
            </div>
            <p className="text-xs text-ink-secondary">
              {isArabic
                ? 'توزيع المقر الرئيسي والعمل عن بُعد ونسبة السعودة'
                : 'HQ Office vs. Remote Hub & Nitaqat Saudization'}
            </p>
          </div>

          {/* SVG Donut Chart */}
          <div className="my-4 flex items-center justify-center relative">
            <svg width="160" height="160" viewBox="0 0 160 160" className="-rotate-90" aria-hidden="true">
              <circle
                cx="80"
                cy="80"
                r={donutRadius}
                fill="none"
                stroke="currentColor"
                strokeWidth="16"
                className="text-surface-subtle"
              />
              {/* Office Segment (high-contrast navy in light, sky-400 in dark) */}
              <circle
                cx="80"
                cy="80"
                r={donutRadius}
                fill="none"
                stroke="currentColor"
                strokeWidth="16"
                strokeDasharray={`${officeArc} ${donutCircumference}`}
                strokeDashoffset="0"
                className="text-brand-navy dark:text-sky-400"
              />
              {/* Remote Segment */}
              <circle
                cx="80"
                cy="80"
                r={donutRadius}
                fill="none"
                stroke="currentColor"
                strokeWidth="16"
                strokeDasharray={`${remoteArc} ${donutCircumference}`}
                strokeDashoffset={-officeArc}
                className="text-brand-600 dark:text-brand-400"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
              <span className="text-2xl font-extrabold text-ink-primary tabular-nums">
                {employees.length}
              </span>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                {isArabic ? 'موظف نشط' : 'Active Staff'}
              </span>
            </div>
          </div>

          {/* Breakdown Legend */}
          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between p-2.5 rounded-xl bg-surface-subtle/70">
              <span className="inline-flex items-center gap-2 font-semibold text-ink-primary">
                <span className="w-2.5 h-2.5 rounded-full bg-brand-navy dark:bg-sky-400" aria-hidden="true" />
                {isArabic ? 'مقر الشركة (حضوري)' : 'Office HQ Staff'}
              </span>
              <span className="font-bold text-ink-primary tabular-nums">
                {officeAssignedCount} (
                {employees.length
                  ? Math.round((officeAssignedCount / employees.length) * 100)
                  : 0}
                %)
              </span>
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-xl bg-surface-subtle/70">
              <span className="inline-flex items-center gap-2 font-semibold text-ink-primary">
                <span className="w-2.5 h-2.5 rounded-full bg-brand-600 dark:bg-brand-400" aria-hidden="true" />
                {isArabic ? 'العمل عن بُعد' : 'Remote Hub Eligible'}
              </span>
              <span className="font-bold text-brand-600 dark:text-brand-400 tabular-nums">
                {remoteEligibleCount} (
                {employees.length
                  ? Math.round((remoteEligibleCount / employees.length) * 100)
                  : 0}
                %)
              </span>
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
              <span className="inline-flex items-center gap-2 font-semibold text-emerald-800 dark:text-emerald-300">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" aria-hidden="true" />
                {isArabic ? 'نسبة التوطين (نطاقات)' : 'Saudization (Nitaqat)'}
              </span>
              <span className="font-bold text-emerald-800 dark:text-emerald-300 tabular-nums">
                {saudizationRate}% ({saudiCount}/{employees.length})
              </span>
            </div>
          </div>
        </Card>
      </div>

      {/* Row 3: Department Payroll Distribution Graph + Corporate Branches & Mudad Hub */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Department Payroll & Headcount Stacked Bar Chart (7 cols) */}
        <Card className="lg:col-span-7 p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <div className="flex items-center gap-2">
                <Layers size={18} className="text-brand-600 dark:text-brand-400" aria-hidden="true" />
                <h2 className="font-semibold text-sm sm:text-base text-ink-primary">
                  {isArabic
                    ? 'توزيع الرواتب والبدلات حسب الإدارة (ر.س)'
                    : 'Payroll & Allowances by Department (SAR)'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('payroll')}
                className="text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400 rounded"
              >
                <span>{isArabic ? 'مسير الرواتب' : 'Payroll Hub'}</span>
                <ArrowUpRight size={14} aria-hidden="true" />
              </button>
            </div>
            <p className="text-xs text-ink-secondary mb-4">
              {isArabic
                ? 'مقارنة الراتب الأساسي والبدلات السكنية والنقل لكل قسم'
                : 'Stacked breakdown of Basic Salary vs. Housing & Transport Allowances'}
            </p>

            {departmentBreakdown.list.length === 0 ? (
              <EmptyState
                icon={<Layers size={20} aria-hidden="true" />}
                title={isArabic ? 'لا توجد بيانات رواتب للأقسام' : 'No department payroll data yet'}
                description={
                  isArabic
                    ? 'أضف موظفين لعرض توزيع الرواتب والبدلات حسب الإدارة.'
                    : 'Onboard employees to view basic salary and allowance breakdowns by department.'
                }
              />
            ) : (
              <div className="space-y-1">
                {departmentBreakdown.list.map((dept) => {
                  const basicPct = Math.round(
                    (dept.basicSar / departmentBreakdown.maxDeptSar) * 100,
                  );
                  const allowPct = Math.round(
                    (dept.allowancesSar / departmentBreakdown.maxDeptSar) * 100,
                  );
                  return (
                    <button
                      key={dept.department}
                      type="button"
                      onClick={() => setSelectedDeptName(dept.department)}
                      aria-label={
                        isArabic
                          ? `فتح تفاصيل رواتب ${dept.department}`
                          : `Open payroll details for ${dept.department}`
                      }
                      className={cn(
                        'block w-full space-y-1.5 rounded-xl px-2 py-2 text-start transition-colors hover:bg-surface-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400',
                        selectedDeptName === dept.department &&
                          'bg-brand-50/70 dark:bg-brand-400/10',
                      )}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="min-w-0 truncate font-semibold text-ink-primary">
                          {dept.department}{' '}
                          <span className="text-[11px] font-medium text-ink-muted tabular-nums">
                            ({dept.count} {isArabic ? 'موظف' : 'staff'})
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-1 font-mono font-semibold text-ink-primary tabular-nums">
                          {dept.netSar.toLocaleString()} SAR
                          <ChevronRight
                            size={14}
                            aria-hidden="true"
                            className="text-ink-muted rtl:rotate-180"
                          />
                        </span>
                      </div>
                      <div className="w-full h-3 rounded-full bg-surface-subtle overflow-hidden flex">
                        <div
                          style={{ width: `${Math.max(6, basicPct)}%` }}
                          className="h-full bg-brand-navy dark:bg-sky-500 transition-all"
                          title={`Basic: ${dept.basicSar.toLocaleString()} SAR`}
                        />
                        <div
                          style={{ width: `${Math.max(4, allowPct)}%` }}
                          className="h-full bg-brand-600 dark:bg-brand-400 transition-all"
                          title={`Allowances: ${dept.allowancesSar.toLocaleString()} SAR`}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="mt-5 pt-3 border-t border-line flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-secondary">
            <div className="flex items-center gap-4 font-semibold">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-brand-navy dark:bg-sky-500" aria-hidden="true" />
                {isArabic ? 'الراتب الأساسي' : 'Basic Salary'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-brand-600 dark:bg-brand-400" aria-hidden="true" />
                {isArabic ? 'بدل السكن والنقل' : 'Housing & Transport'}
              </span>
            </div>
            <span className="font-semibold text-ink-primary tabular-nums">
              {payrollLocked
                ? isArabic
                  ? 'إجمالي الإيداع الصافي:'
                  : 'Total Net Disbursed:'
                : isArabic
                  ? 'إجمالي الصافي المتوقع:'
                  : 'Total Projected Net:'}{' '}
              {payroll.totals.totalNetDisbursedSar.toLocaleString()} SAR
            </span>
          </div>
        </Card>

        {/* Corporate Branches & Mudad WPS Export Card (5 cols) */}
        <Card className="lg:col-span-5 p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Building2 size={18} className="text-brand-navy dark:text-sky-400" aria-hidden="true" />
                <h2 className="font-semibold text-sm sm:text-base text-ink-primary">
                  {isArabic ? 'إشغال الفروع والنطاق الجغرافي' : 'Branch Geofence Utilization'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('branches')}
                className="text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400 rounded"
              >
                <span>{isArabic ? 'إدارة' : 'Manage'}</span>
                <ArrowUpRight size={14} aria-hidden="true" />
              </button>
            </div>

            {branches.length === 0 ? (
              <EmptyState
                icon={<Building2 size={20} aria-hidden="true" />}
                title={isArabic ? 'لا توجد فروع مضافة' : 'No office branches configured'}
                description={
                  isArabic
                    ? 'أضف فرعاً لتفعيل التحقق من النطاق الجغرافي.'
                    : 'Add an office branch to enable geofence attendance verification.'
                }
                action={
                  <Button variant="outline" size="sm" onClick={() => onNavigate('branches')}>
                    {isArabic ? 'إضافة فرع' : 'Configure Branches'}
                  </Button>
                }
              />
            ) : (
              <div className="divide-y divide-line/80">
                {branches.map((b) => {
                  const occPct = b.activeEmployeesCount
                    ? Math.min(100, Math.round((b.todayPunchesCount / b.activeEmployeesCount) * 100))
                    : 0;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setSelectedBranchId(b.id)}
                      aria-label={
                        isArabic
                          ? `فتح تفاصيل فرع ${b.nameAr}`
                          : `Open branch details for ${b.name}`
                      }
                      className={cn(
                        'block w-full space-y-1.5 px-1 py-2.5 text-start transition-colors hover:bg-surface-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400',
                        selectedBranchId === b.id && 'bg-brand-50/70 dark:bg-brand-400/10',
                      )}
                    >
                      <div className="flex items-center gap-2.5">
                        <Avatar name={b.name} size="sm" />
                        <span className="min-w-0 flex-1 truncate text-xs font-semibold text-ink-primary">
                          {isArabic ? b.nameAr : b.name}
                        </span>
                        <Badge tone="neutral" className="shrink-0 rounded-full tabular-nums">
                          {b.code}
                        </Badge>
                        <ChevronRight
                          size={15}
                          aria-hidden="true"
                          className="shrink-0 text-ink-muted rtl:rotate-180"
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-secondary tabular-nums">
                        <span className="flex items-center gap-1">
                          <MapPin size={11} className="text-brand-600 dark:text-brand-400" aria-hidden="true" />
                          {formatDistanceMeters(b.geofenceRadiusMeters, isArabic)} {isArabic ? 'نطاق' : 'radius'}
                        </span>
                        <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                          {b.todayPunchesCount}/{b.activeEmployeesCount}{' '}
                          {isArabic ? 'حاضر في الفرع اليوم' : 'on-site today'} ({occPct}%)
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-line/60 overflow-hidden">
                        <div
                          style={{ width: `${occPct}%` }}
                          className="h-full bg-emerald-500 rounded-full transition-all"
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Mudad WPS Export Banner */}
          <div className="mt-5 p-4 rounded-xl bg-brand-navy text-white border border-white/10">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-brand-400">
                {isArabic ? 'نظام حماية الأجور (مدد)' : 'Saudi Mudad WPS Export'}
              </span>
              <CheckCircle2 size={15} className="text-brand-400" aria-hidden="true" />
            </div>
            <p className="text-xs text-slate-300 mb-3">
              {isArabic
                ? 'تحميل ملف مسير الرواتب المعتمد لوزارة الموارد البشرية والتنمية الاجتماعية.'
                : 'Download the official Wage Protection CSV for HRSD & Saudi banking submission.'}
            </p>
            <Button variant="primary" size="md" className="w-full" loading={exportingWps} onClick={onExportWps}>
              {!exportingWps && <Download size={14} aria-hidden="true" />}
              <span>{isArabic ? 'تحميل ملف مدد CSV' : 'Download Mudad CSV File'}</span>
            </Button>
          </div>
        </Card>
      </div>

      {/* Row 4: Live Attendance & Anti-Spoofing Radar Stream */}
      <Card className="p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-3 h-3 rounded-full bg-emerald-500 motion-safe:animate-pulse shrink-0" aria-hidden="true" />
            <span className="min-w-0">
              <h2 className="font-semibold text-sm sm:text-base text-ink-primary">
                {isArabic
                  ? 'رادار البصمات والتحقق الأمني المباشر'
                  : 'Live Attendance & Anti-Spoofing Stream'}
              </h2>
              <p className="text-[11px] text-ink-muted">
                {isArabic
                  ? `أحدث البصمات (قد تكون من أيام سابقة) · ${todayAttendance.length} اليوم`
                  : `Latest punches (may be from previous days) · ${todayAttendance.length} today`}
              </p>
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('attendance')}
            className="text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400 rounded"
          >
            <span>{isArabic ? 'عرض كل السجلات' : 'View Full Stream'}</span>
            <ArrowUpRight size={14} aria-hidden="true" />
          </button>
        </div>

        {attendance.length === 0 ? (
          <EmptyState
            icon={<Radio size={20} aria-hidden="true" />}
            title={isArabic ? 'لا توجد بصمات حضور مسجلة اليوم' : 'No attendance punches recorded yet'}
            description={
              isArabic
                ? 'ستظهر البصمات المباشرة والتحقق الأمني هنا فور تسجيل الموظفين.'
                : 'Live check-ins and 6-layer anti-spoofing verifications will appear here once employees punch in.'
            }
          />
        ) : (
          <>
            {/* Mobile compact rows (< md): tap opens the detail drawer */}
            <div className="md:hidden divide-y divide-line/80">
              {attendance.slice(0, 5).map((log) => (
                <button
                  key={`mobile-${log.id}`}
                  type="button"
                  onClick={() => setSelectedPunchId(log.id)}
                  aria-label={
                    isArabic
                      ? `فتح تفاصيل بصمة ${log.employeeName}`
                      : `Open punch details for ${log.employeeName}`
                  }
                  className={cn(
                    'flex w-full items-center gap-2.5 px-1 py-2.5 text-start transition-colors hover:bg-surface-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400',
                    selectedPunchId === log.id && 'bg-brand-50/70 dark:bg-brand-400/10',
                  )}
                >
                  <Avatar name={log.employeeName} size="md" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink-primary">
                      {log.employeeName}
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-ink-muted tabular-nums">
                      {log.employeeId} • {log.branchName} • {log.timestamp} (
                      {log.type === 'CHECK_IN' ? 'IN' : 'OUT'})
                    </span>
                    <span className="mt-1 block">{renderPunchStatusBadge(log)}</span>
                  </span>
                  <ChevronRight
                    size={16}
                    aria-hidden="true"
                    className="shrink-0 text-ink-muted rtl:rotate-180"
                  />
                </button>
              ))}
            </div>

            {/* Structured Table (md+) */}
            <DataTable
              columns={recentColumns}
              data={recentAttendance}
              getRowId={(log) => log.id}
              isArabic={isArabic}
              containerClassName="hidden md:block"
              tableClassName={cn(compactTableClassName, 'min-w-[560px]')}
              onRowClick={(log) => setSelectedPunchId(log.id)}
              rowClassName={(log) =>
                selectedPunchId === log.id ? 'bg-brand-50/70 dark:bg-brand-400/10' : ''
              }
            />
          </>
        )}
      </Card>

      {/* Detail drawers (Design C): full detail + solid footer actions.
          Handlers are the exact pre-conversion ones (onSelectPunch /
          onNavigate); only their placement moved out of the rows. */}
      {selectedPunch && (
        <DetailDrawer
          open={true}
          onClose={() => setSelectedPunchId(null)}
          closeLabel={isArabic ? 'إغلاق التفاصيل' : 'Close details'}
          title={
            <span className="flex items-center gap-3">
              <Avatar name={selectedPunch.employeeName} size="lg" />
              <span className="min-w-0">
                <span className="block truncate">{selectedPunch.employeeName}</span>
                <span className="block text-xs font-medium text-ink-muted tabular-nums">
                  {selectedPunch.employeeId} • {selectedPunch.jobTitle}
                </span>
              </span>
            </span>
          }
          footer={
            <Button
              variant="primary"
              size="md"
              className="w-full font-semibold"
              onClick={() => {
                setSelectedPunchId(null);
                onSelectPunch(selectedPunch);
              }}
            >
              {isArabic ? 'فحص' : 'Inspect'}
            </Button>
          }
        >
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              {renderPunchStatusBadge(selectedPunch)}
              <span
                className={cn(
                  'inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold',
                  selectedPunch.type === 'CHECK_IN'
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
                )}
              >
                {selectedPunch.type === 'CHECK_IN'
                  ? isArabic
                    ? 'تسجيل حضور'
                    : 'PUNCH IN'
                  : isArabic
                    ? 'تسجيل انصراف'
                    : 'PUNCH OUT'}
              </span>
            </div>
            <DetailFieldGrid>
              <DetailField label={isArabic ? 'الفرع' : 'Branch'}>
                <span className="break-words">{selectedPunch.branchName}</span>
              </DetailField>
              <DetailField label={isArabic ? 'الوقت' : 'Time'}>
                <span className="tabular-nums">
                  {selectedPunch.dateIso
                    ? `${formatCompactDate(selectedPunch.dateIso, isArabic)} • `
                    : ''}
                  {selectedPunch.timestamp}
                </span>
              </DetailField>
              <DetailField label={isArabic ? 'المسافة والدقة' : 'Distance & GPS'}>
                <span className="tabular-nums">
                  {formatDistanceMeters(selectedPunch.distanceMeters, isArabic)} {isArabic ? 'عن الفرع' : 'from HQ'} •{' '}
                  {isArabic ? 'دقة' : 'Acc'} {formatAccuracyMeters(selectedPunch.accuracyMeters, isArabic)}
                </span>
              </DetailField>
              {selectedPunch.workMode && (
                <DetailField label={isArabic ? 'نمط العمل' : 'Work mode'}>
                  {formatEnumLabel(selectedPunch.workMode, isArabic)}
                </DetailField>
              )}
            </DetailFieldGrid>
            {selectedPunch.securityFlags.length > 0 && (
              <DetailField label={isArabic ? 'تنبيهات أمنية' : 'Security flags'}>
                <ul className="space-y-1 text-ink-secondary">
                  {selectedPunch.securityFlags.map((flag) => (
                    <li key={flag} className="break-words">{flag}</li>
                  ))}
                </ul>
              </DetailField>
            )}
            <DetailFieldGrid>
              <DetailField label={isArabic ? 'موقع وهمي' : 'Mock location'}>
                {selectedPunch.isMockLocation ? (isArabic ? 'نعم' : 'Yes') : isArabic ? 'لا' : 'No'}
              </DetailField>
              <DetailField label={isArabic ? 'جهاز مكسور الحماية' : 'Rooted device'}>
                {selectedPunch.isDeviceRooted ? (isArabic ? 'نعم' : 'Yes') : isArabic ? 'لا' : 'No'}
              </DetailField>
              <DetailField label={isArabic ? 'تحقق بيومتري' : 'Biometric verified'}>
                {selectedPunch.biometricVerified
                  ? isArabic
                    ? 'نعم'
                    : 'Yes'
                  : isArabic
                    ? 'لا'
                    : 'No'}
              </DetailField>
              <DetailField label={isArabic ? 'مزامنة دون اتصال' : 'Offline synced'}>
                {selectedPunch.wasOfflineSynced
                  ? isArabic
                    ? 'نعم'
                    : 'Yes'
                  : isArabic
                    ? 'لا'
                    : 'No'}
              </DetailField>
              {selectedPunch.attestationStatus && (
                <DetailField label={isArabic ? 'إثبات الجهاز' : 'Device attestation'}>
                  <span className="break-words">
                    {selectedPunch.attestationStatus}
                    {selectedPunch.attestationProvider
                      ? ` • ${selectedPunch.attestationProvider}`
                      : ''}
                    {selectedPunch.attestationReason
                      ? ` — ${selectedPunch.attestationReason}`
                      : ''}
                  </span>
                </DetailField>
              )}
            </DetailFieldGrid>
          </div>
        </DetailDrawer>
      )}

      {selectedBranch && (
        <DetailDrawer
          open={true}
          onClose={() => setSelectedBranchId(null)}
          closeLabel={isArabic ? 'إغلاق التفاصيل' : 'Close details'}
          title={
            <span className="flex items-center gap-3">
              <Avatar name={selectedBranch.name} size="lg" />
              <span className="min-w-0">
                <span className="block truncate">
                  {isArabic ? selectedBranch.nameAr : selectedBranch.name}
                </span>
                <span className="block text-xs font-medium text-ink-muted tabular-nums">
                  {selectedBranch.code} • {selectedBranch.city}
                </span>
              </span>
            </span>
          }
          footer={
            <Button
              variant="primary"
              size="md"
              className="w-full font-semibold"
              onClick={() => {
                setSelectedBranchId(null);
                onNavigate('branches');
              }}
            >
              {isArabic ? 'إدارة' : 'Manage'}
            </Button>
          }
        >
          <div className="space-y-5">
            <DetailFieldGrid>
              <DetailField label={isArabic ? 'المدينة' : 'City'}>
                {selectedBranch.city}
              </DetailField>
              <DetailField label={isArabic ? 'النطاق الجغرافي' : 'Geofence radius'}>
                <span className="tabular-nums">{formatDistanceMeters(selectedBranch.geofenceRadiusMeters, isArabic)}</span>
              </DetailField>
              <DetailField label={isArabic ? 'المتواجدون اليوم' : 'On-site today'}>
                <span className="tabular-nums">
                  {selectedBranch.todayPunchesCount}/{selectedBranch.activeEmployeesCount} (
                  {selectedBranch.activeEmployeesCount
                    ? Math.min(
                        100,
                        Math.round(
                          (selectedBranch.todayPunchesCount /
                            selectedBranch.activeEmployeesCount) *
                            100,
                        ),
                      )
                    : 0}
                  %)
                </span>
              </DetailField>
              <DetailField label={isArabic ? 'الموظفون النشطون' : 'Active employees'}>
                <span className="tabular-nums">{selectedBranch.activeEmployeesCount}</span>
              </DetailField>
            </DetailFieldGrid>
            {selectedBranch.address && (
              <DetailField label={isArabic ? 'العنوان' : 'Address'}>
                <p className="whitespace-pre-wrap break-words text-ink-secondary">
                  {selectedBranch.address}
                </p>
              </DetailField>
            )}
            <DetailFieldGrid>
              <DetailField label="Wi-Fi BSSIDs">
                <span className="tabular-nums">{selectedBranch.wifiBssids.length}</span>
              </DetailField>
              <DetailField label="BLE beacons">
                <span className="tabular-nums">{selectedBranch.bleBeacons.length}</span>
              </DetailField>
            </DetailFieldGrid>
          </div>
        </DetailDrawer>
      )}

      {selectedDept && (
        <DetailDrawer
          open={true}
          onClose={() => setSelectedDeptName(null)}
          closeLabel={isArabic ? 'إغلاق التفاصيل' : 'Close details'}
          title={
            <span className="flex items-center gap-3">
              <Avatar name={selectedDept.department} size="lg" />
              <span className="min-w-0">
                <span className="block truncate">{selectedDept.department}</span>
                <span className="block text-xs font-medium text-ink-muted tabular-nums">
                  {selectedDept.count} {isArabic ? 'موظف' : 'staff'}
                </span>
              </span>
            </span>
          }
          footer={
            <Button
              variant="primary"
              size="md"
              className="w-full font-semibold"
              onClick={() => {
                setSelectedDeptName(null);
                onNavigate('payroll');
              }}
            >
              {isArabic ? 'مسير الرواتب' : 'Payroll Hub'}
            </Button>
          }
        >
          <DetailFieldGrid>
            <DetailField label={isArabic ? 'الراتب الأساسي' : 'Basic Salary'}>
              <span className="tabular-nums">{selectedDept.basicSar.toLocaleString()} SAR</span>
            </DetailField>
            <DetailField label={isArabic ? 'بدل السكن والنقل' : 'Housing & Transport'}>
              <span className="tabular-nums">
                {selectedDept.allowancesSar.toLocaleString()} SAR
              </span>
            </DetailField>
            <DetailField
              label={
                payrollLocked
                  ? isArabic
                    ? 'صافي الإيداع'
                    : 'Net disbursed'
                  : isArabic
                    ? 'الصافي المتوقع'
                    : 'Projected net'
              }
            >
              <span className="font-semibold tabular-nums">
                {selectedDept.netSar.toLocaleString()} SAR
              </span>
            </DetailField>
            <DetailField label={isArabic ? 'عدد الموظفين' : 'Headcount'}>
              <span className="tabular-nums">{selectedDept.count}</span>
            </DetailField>
          </DetailFieldGrid>
        </DetailDrawer>
      )}
    </div>
  );
};
