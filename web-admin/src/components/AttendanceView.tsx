import React, { useState, useEffect, useMemo, useRef } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import {
  Check,
  ShieldCheck,
  ShieldAlert,
  CheckCircle2,
  XCircle,
  Search,
  Radio,
  MapPin,
  Fingerprint,
  Cpu,
  Clock,
  AlertTriangle,
  Laptop,
  RefreshCw,
  ChevronRight,
  X,
} from 'lucide-react';
import { AdminBranch, LivePunchLog } from '../data/mockAdminData';
import {
  fetchAdminBranches,
  fetchAttendanceExceptions,
  reviewAttendanceException,
  fetchPendingRemoteRequests,
  decideRemoteRequest,
  AttendanceExceptionItem,
  RemoteWorkRequestItem,
} from '../api/client';
import { assignShift, createShift, listShifts, ShiftItem } from '../api/copilotApi';
import { fetchEmployees, type EmployeeApiRecord } from '../api/employeesApi';
import { PageHeader } from './ui/PageHeader';
import { Card } from './ui/Card';
import { Button } from './ui/Button';
import { Badge } from './ui/Badge';
import { EmptyState } from './ui/StateNotice';
import { useToast } from './ui/ToastProvider';
import { DataTable, DataTableColumnHeader, compactTableClassName } from './ui/DataTable';
import { Avatar } from './ui/Avatar';
import { DetailDrawer, DetailField, DetailFieldGrid } from './ui/DetailDrawer';
import { formatCompactDate, formatCompactDateRange } from '../utils/compactDate';
import { FormField, inputClassName, Select } from './ui/FormControls';
import { cn } from './ui/cn';

interface AttendanceViewProps {
  selectedPunch: LivePunchLog | null;
  onCloseInspection: () => void;
  onSelectPunch: (punch: LivePunchLog) => void;
  isArabic: boolean;
  attendance: LivePunchLog[];
}

type StatusFilter = 'ALL' | 'VERIFIED' | 'FLAGGED' | 'REJECTED';

export const AttendanceView: React.FC<AttendanceViewProps> = ({
  selectedPunch,
  onCloseInspection,
  onSelectPunch,
  isArabic,
  attendance,
}) => {
  const [activeTab, setActiveTab] = useState<'PUNCHES' | 'EXCEPTIONS' | 'REMOTE_REQUESTS' | 'SHIFTS'>('PUNCHES');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [branches, setBranches] = useState<AdminBranch[]>([]);
  const [shifts, setShifts] = useState<ShiftItem[]>([]);
  const [shiftName, setShiftName] = useState('');
  const [shiftStart, setShiftStart] = useState('09:00');
  const [shiftEnd, setShiftEnd] = useState('17:00');
  const [shiftEmployees, setShiftEmployees] = useState<EmployeeApiRecord[]>([]);
  const [assignUserId, setAssignUserId] = useState('');
  const [assignShiftId, setAssignShiftId] = useState('');

  // Exceptions & Remote Requests State
  const [exceptions, setExceptions] = useState<AttendanceExceptionItem[]>([]);
  const [remoteRequests, setRemoteRequests] = useState<RemoteWorkRequestItem[]>([]);
  const [loadingExtras, setLoadingExtras] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  // Design A+C: row click opens the detail drawer; actions live inside it.
  const [selectedExceptionId, setSelectedExceptionId] = useState<string | null>(null);
  const [selectedRemoteId, setSelectedRemoteId] = useState<string | null>(null);
  const busyKeyRef = useRef<string | null>(null);
  // Phase D (finding F2): action outcomes float as toasts, matching the rest
  // of the panel, instead of a single inline banner. The setter keeps its old
  // shape so every call site below is unchanged.
  const toast = useToast();
  const setFeedbackMsg = (next: { text: string; type: 'success' | 'error' } | null) => {
    if (next) toast.notify(next.text, next.type);
  };
  const extrasSeqRef = useRef(0);
  const shiftsSeqRef = useRef(0);
  const employeesSeqRef = useRef(0);
  const branchesSeqRef = useRef(0);

  const loadExtras = async () => {
    const extrasSeq = ++extrasSeqRef.current;
    const shiftsSeq = ++shiftsSeqRef.current;
    const employeesSeq = ++employeesSeqRef.current;
    const branchesSeq = ++branchesSeqRef.current;
    try {
      setLoadingExtras(true);
      const [exList, reqList, shiftList, empPage, branchList] = await Promise.all([
        Promise.resolve(fetchAttendanceExceptions())
          .then((rows) => (Array.isArray(rows) ? rows : []))
          .catch(() => [] as AttendanceExceptionItem[]),
        Promise.resolve(fetchPendingRemoteRequests())
          .then((rows) => (Array.isArray(rows) ? rows : []))
          .catch(() => [] as RemoteWorkRequestItem[]),
        Promise.resolve(listShifts())
          .then((rows) => (Array.isArray(rows) ? rows : []))
          .catch(() => [] as ShiftItem[]),
        Promise.resolve(fetchEmployees({ status: 'ACTIVE', pageSize: 100 }))
          .then((page) => page ?? { items: [] as EmployeeApiRecord[], total: 0, page: 1, pageSize: 100 })
          .catch(() => ({
            items: [] as EmployeeApiRecord[],
            total: 0,
            page: 1,
            pageSize: 100,
          })),
        Promise.resolve(fetchAdminBranches())
          .then((rows) => (Array.isArray(rows) ? rows : []))
          .catch(() => [] as AdminBranch[]),
      ]);
      if (extrasSeqRef.current === extrasSeq) {
        setExceptions(exList);
        setRemoteRequests(reqList);
      }
      if (shiftsSeqRef.current === shiftsSeq) {
        setShifts(shiftList);
        if (shiftList.length > 0) {
          setAssignShiftId((prev) => (prev ? prev : shiftList[0].id));
        }
      }
      if (employeesSeqRef.current === employeesSeq) {
        const empItems = empPage.items || [];
        setShiftEmployees(empItems);
        if (empItems.length > 0) {
          setAssignUserId((prev) => (prev ? prev : empItems[0].id));
        }
      }
      if (branchesSeqRef.current === branchesSeq) {
        setBranches(branchList);
      }
    } catch {
      // Non-blocking fallback
    } finally {
      if (extrasSeqRef.current === extrasSeq) {
        setLoadingExtras(false);
      }
    }
  };

  useEffect(() => {
    void loadExtras();
  }, []);

  const handleReviewException = async (id: string, decision: 'ACCEPTED' | 'ESCALATED') => {
    if (busyKeyRef.current) return;
    const key = `ex:${id}:${decision}`;
    busyKeyRef.current = key;
    setBusyKey(key);
    try {
      await reviewAttendanceException(id, decision, 'Reviewed via Web Admin Console');
      setFeedbackMsg({
        text: isArabic
          ? `تم تحديث الاستثناء بنجاح (${decision === 'ACCEPTED' ? 'مقبول' : 'تم التصعيد'})`
          : `Exception marked as ${decision.toLowerCase()} successfully.`,
        type: 'success',
      });
      void loadExtras();
    } catch (err: any) {
      setFeedbackMsg({
        text: err?.message || 'Failed to review exception',
        type: 'error',
      });
    } finally {
      busyKeyRef.current = null;
      setBusyKey(null);
    }
  };

  const handleDecideRemote = async (id: string, decision: 'APPROVED' | 'REJECTED') => {
    if (busyKeyRef.current) return;
    const key = `rem:${id}:${decision}`;
    busyKeyRef.current = key;
    setBusyKey(key);
    try {
      await decideRemoteRequest(id, decision);
      setFeedbackMsg({
        text: isArabic
          ? `تم تحديث طلب العمل عن بعد (${decision === 'APPROVED' ? 'مقبول' : 'مرفوض'})`
          : `Remote request ${decision.toLowerCase()} successfully.`,
        type: 'success',
      });
      void loadExtras();
    } catch (err: any) {
      setFeedbackMsg({
        text: err?.message || 'Failed to decide remote request',
        type: 'error',
      });
    } finally {
      busyKeyRef.current = null;
      setBusyKey(null);
    }
  };

  const filteredLogs = attendance.filter((log) => {
    if (statusFilter !== 'ALL' && log.status !== statusFilter) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return (
        log.employeeName.toLowerCase().includes(q) ||
        log.employeeId.toLowerCase().includes(q) ||
        log.branchName.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const openExceptionsCount = exceptions.filter((e) => e.status === 'OPEN').length;
  const pendingRemoteCount = remoteRequests.filter((r) => r.status === 'PENDING').length;

  // Join only non-empty parts so an empty jobTitle/department never leaves
  // a dangling separator (e.g. "DLG-010 ·").
  const joinMeta = (...parts: Array<string | null | undefined>) =>
    parts
      .map((part) => part?.trim())
      .filter(Boolean)
      .join(' · ');

  // Humanize a raw SCREAMING_SNAKE enum for display; the raw value stays
  // available via the pill title where one is set.
  const humanizeEnum = (value: string) => {
    const words = value.trim().toLowerCase().replace(/_/g, ' ');
    return words ? words.charAt(0).toUpperCase() + words.slice(1) : value;
  };

  const renderPunchStatusBadge = (log: LivePunchLog) => {
    const label = isArabic
      ? log.status === 'VERIFIED'
        ? 'موثقة'
        : log.status === 'REJECTED'
          ? 'مرفوضة'
          : 'مُبلغة'
      : humanizeEnum(log.status);
    if (log.status === 'VERIFIED') {
      return (
        <Badge tone="success" className="gap-1 rounded-full">
          <ShieldCheck size={12} aria-hidden="true" />
          <span>{label}</span>
        </Badge>
      );
    }
    if (log.status === 'REJECTED') {
      return (
        <Badge tone="danger" className="gap-1 rounded-full">
          <XCircle size={12} aria-hidden="true" />
          <span>{label}</span>
        </Badge>
      );
    }
    return (
      <Badge tone="warning" className="gap-1 rounded-full">
        <ShieldAlert size={12} aria-hidden="true" />
        <span>{label}</span>
      </Badge>
    );
  };

  const ATTESTATION_PRESENTATION: Record<
    NonNullable<LivePunchLog['attestationStatus']>,
    { tone: 'success' | 'neutral' | 'danger' | 'warning'; label: string; labelAr: string }
  > = {
    VERIFIED: { tone: 'success', label: 'Device signed', labelAr: 'موقعة بجهاز' },
    UNATTESTED: { tone: 'neutral', label: 'Unattested', labelAr: 'غير موثقة' },
    FAILED: { tone: 'danger', label: 'Bad signature', labelAr: 'توقيع غير صالح' },
    REPLAYED: { tone: 'warning', label: 'Replayed', labelAr: 'بصمة مكررة' },
  };

  const renderAttestationBadge = (log: LivePunchLog) => {
    const status = log.attestationStatus;
    if (!status) return null;
    const presentation = ATTESTATION_PRESENTATION[status];
    return (
      <Badge
        tone={presentation.tone}
        className="gap-1 rounded-full"
        title={log.attestationReason ?? presentation.label}
      >
        <Fingerprint size={12} aria-hidden="true" />
        <span>{isArabic ? presentation.labelAr : presentation.label}</span>
      </Badge>
    );
  };

  // --- Design A+C compact pills: one distinct colour per value ---
  const compactPill = (label: string, colorClassName: string, title?: string) => (
    <span
      title={title}
      className={cn(
        'inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold',
        colorClassName,
      )}
    >
      <span className="truncate">{label}</span>
    </span>
  );

  const renderPunchTypePill = (log: LivePunchLog) =>
    log.type === 'CHECK_IN'
      ? compactPill(
          isArabic ? 'تسجيل دخول' : 'Check in',
          'bg-sky-500/15 text-sky-700 dark:text-sky-300',
          log.type,
        )
      : compactPill(
          isArabic ? 'تسجيل خروج' : 'Check out',
          'bg-violet-500/15 text-violet-700 dark:text-violet-300',
          log.type,
        );

  const EXCEPTION_TYPE_PRESENTATION: Record<
    string,
    { label: string; labelAr: string; colorClassName: string }
  > = {
    OUTSIDE_OFFICE_GEOFENCE: {
      label: 'Outside geofence',
      labelAr: 'خارج النطاق الجغرافي',
      colorClassName: 'bg-orange-500/15 text-orange-800 dark:text-orange-300',
    },
    UNATTESTED_PUNCH: {
      label: 'Unattested punch',
      labelAr: 'بصمة غير موثقة',
      colorClassName: 'bg-slate-500/15 text-slate-700 dark:text-slate-300',
    },
    ATTESTATION_FAILED: {
      label: 'Attestation failed',
      labelAr: 'فشل التصديق',
      colorClassName: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
    },
    CLIENT_TRUST_SIGNAL: {
      label: 'Client trust signal',
      labelAr: 'إشارة ثقة العميل',
      colorClassName: 'bg-violet-500/15 text-violet-700 dark:text-violet-300',
    },
  };

  const renderExceptionTypePill = (type: string) => {
    const presentation = EXCEPTION_TYPE_PRESENTATION[type];
    if (!presentation) {
      return compactPill(humanizeEnum(type), 'bg-surface-subtle text-ink-secondary', type);
    }
    return compactPill(
      isArabic ? presentation.labelAr : presentation.label,
      presentation.colorClassName,
      type,
    );
  };

  const renderSeverityPill = (severity: AttendanceExceptionItem['severity']) =>
    compactPill(
      isArabic
        ? severity === 'HIGH'
          ? 'عالية'
          : severity === 'MEDIUM'
            ? 'متوسطة'
            : 'منخفضة'
        : humanizeEnum(severity),
      severity === 'HIGH'
        ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
        : severity === 'MEDIUM'
          ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
          : 'bg-teal-500/15 text-teal-800 dark:text-teal-300',
      severity,
    );

  const renderExceptionStatusPill = (status: AttendanceExceptionItem['status']) =>
    compactPill(
      isArabic
        ? status === 'OPEN'
          ? 'مفتوح'
          : status === 'ACCEPTED'
            ? 'مقبول'
            : 'مُصعّد'
        : humanizeEnum(status),
      status === 'OPEN'
        ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
        : status === 'ACCEPTED'
          ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
          : 'bg-violet-500/15 text-violet-700 dark:text-violet-300',
      status,
    );

  const renderRemoteStatusPill = (status: RemoteWorkRequestItem['status']) =>
    compactPill(
      isArabic
        ? status === 'PENDING'
          ? 'معلق'
          : status === 'APPROVED'
            ? 'مقبول'
            : status === 'REJECTED'
              ? 'مرفوض'
              : 'ملغي'
        : humanizeEnum(status),
      status === 'PENDING'
        ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
        : status === 'APPROVED'
          ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
          : status === 'REJECTED'
            ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
            : 'bg-slate-500/15 text-slate-700 dark:text-slate-300',
      status,
    );

  const exceptionDetailText = (ex: AttendanceExceptionItem) =>
    ex.detailsJson?.distanceMeters
      ? `${ex.detailsJson.distanceMeters}m away from ${ex.detailsJson.branchName || 'branch'}`
      : 'Non-standard punch telemetry';

  // Compact local date + time for dense rows; the drawer shows the full value.
  const formatCompactDateTime = (value: string) => {
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return value;
    const localIso = `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(
      parsed.getDate(),
    ).padStart(2, '0')}`;
    const time = parsed.toLocaleTimeString(isArabic ? 'ar-SA' : 'en-SA', {
      hour: 'numeric',
      minute: '2-digit',
    });
    return `${formatCompactDate(localIso, isArabic)} · ${time}`;
  };

  const formatPunchTime = (log: LivePunchLog) => {
    if (!log.dateIso) return log.timestamp;
    const timeMatch = /\d{1,2}:\d{2}\s*(?:AM|PM)?/i.exec(log.timestamp);
    return timeMatch
      ? `${formatCompactDate(log.dateIso, isArabic)} · ${timeMatch[0].trim()}`
      : formatCompactDate(log.dateIso, isArabic);
  };

  const selectedException = selectedExceptionId
    ? (exceptions.find((ex) => ex.id === selectedExceptionId) ?? null)
    : null;
  const selectedRemote = selectedRemoteId
    ? (remoteRequests.find((req) => req.id === selectedRemoteId) ?? null)
    : null;

  // Dynamic audit derivations for selectedPunch
  const matchedBranch = selectedPunch
    ? branches.find(
        (b) => b.name === selectedPunch.branchName || b.nameAr === selectedPunch.branchName,
      )
    : undefined;
  const outsideFlagMatch = selectedPunch?.securityFlags
    .map((f) => f.match(/OUTSIDE_GEOFENCE_(\d+)M/i))
    .find(Boolean);
  const parsedFlagRadius = outsideFlagMatch ? Number(outsideFlagMatch[1]) : NaN;
  const branchRadiusMeters =
    matchedBranch?.geofenceRadiusMeters ??
    (Number.isFinite(parsedFlagRadius) && parsedFlagRadius > 0 ? parsedFlagRadius : 150);
  const hasOutsideGeofenceFlag = Boolean(
    selectedPunch?.securityFlags.some((f) => /OUTSIDE_GEOFENCE/i.test(f)),
  );
  const isGeofencePassed = selectedPunch
    ? selectedPunch.securityFlags.includes('AUTHORIZED_REMOTE_HUB') ||
      (!hasOutsideGeofenceFlag && selectedPunch.distanceMeters <= branchRadiusMeters)
    : false;

  const getNtpLayerState = (punch: LivePunchLog) => {
    const hasDrift = punch.securityFlags.some((f) => /NTP|CLOCK|DRIFT|TIME/i.test(f));
    if (hasDrift) {
      return {
        tone: 'danger' as const,
        label: isArabic ? 'انحراف التوقيت' : 'DRIFT',
        detail: isArabic
          ? 'تم رصد اختلاف في توقيت الجهاز مقارنة بالخادم'
          : 'Device clock drift exceeded server NTP tolerance',
      };
    }
    if (punch.wasOfflineSynced) {
      return {
        tone: 'warning' as const,
        label: isArabic ? 'مزامنة لاحقة' : 'OFFLINE SYNCED',
        detail: isArabic
          ? 'تم تسجيل البصمة دون اتصال ومزامنتها لاحقاً'
          : 'Recorded offline and synced against server NTP later',
      };
    }
    if (punch.status === 'REJECTED') {
      return {
        tone: 'danger' as const,
        label: isArabic ? 'غير موثق' : 'UNVERIFIED',
        detail: isArabic
          ? 'تعذر اعتماد التوقيت لأن البصمة مرفوضة أمنياً'
          : 'Timestamp not trusted due to rejected security check',
      };
    }
    if (punch.status === 'FLAGGED') {
      return {
        tone: 'warning' as const,
        label: isArabic ? 'مُبلغ' : 'FLAGGED',
        detail: isArabic
          ? 'التوقيت ضمن النطاق مع وجود تنبيهات في طبقات أخرى'
          : 'Clock check logged; other security layers raised flags',
      };
    }
    return {
      tone: 'success' as const,
      label: isArabic ? 'متزامن' : 'PASS',
      detail: isArabic
        ? 'مقارنة توقيت الجهاز مع توقيت الخادم (≤ 5 دقائق)'
        : 'Client-server drift check (≤ 5 min)',
    };
  };

  const tabButtonClass = (active: boolean) =>
    cn(
      'min-h-[38px] px-4 py-2 rounded-xl text-xs font-semibold transition-all inline-flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400',
      active
        ? 'bg-brand-600 text-white shadow-sm dark:bg-brand-400 dark:text-[#041122]'
        : 'bg-surface-card border border-line text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary',
    );

  const attendanceColumns = useMemo<ColumnDef<LivePunchLog>[]>(
    () => [
      {
        accessorKey: 'employeeName',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'الموظف' : 'Employee'}
          />
        ),
        meta: {
          label: isArabic ? 'الموظف' : 'Employee',
          cellClassName: 'pe-4',
        },
        cell: ({ row }) => {
          const log = row.original;
          return (
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar name={log.employeeName} size="md" />
              <div className="flex flex-col min-w-0">
                <span className="font-semibold text-ink-primary truncate">
                  {log.employeeName}
                </span>
                <span className="text-[11px] text-ink-muted tabular-nums truncate">
                  {joinMeta(log.employeeId, log.jobTitle)}
                </span>
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'type',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'النوع' : 'Type'} />
        ),
        meta: { label: isArabic ? 'النوع' : 'Type' },
        cell: ({ row }) => renderPunchTypePill(row.original),
      },
      {
        accessorKey: 'timestamp',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'الوقت والتاريخ' : 'Time'}
          />
        ),
        meta: {
          label: isArabic ? 'الوقت والتاريخ' : 'Time',
          cellClassName: 'text-ink-secondary tabular-nums whitespace-nowrap',
        },
        cell: ({ row }) => (
          <span title={row.original.timestamp}>{formatPunchTime(row.original)}</span>
        ),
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
        accessorKey: 'distanceMeters',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'المسافة' : 'Distance'}
          />
        ),
        meta: {
          label: isArabic ? 'المسافة' : 'Distance',
          cellClassName: 'font-mono font-semibold text-ink-primary tabular-nums',
        },
        cell: ({ row }) => `${row.original.distanceMeters}m`,
      },
      {
        accessorKey: 'accuracyMeters',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'دقة GPS' : 'Accuracy'}
          />
        ),
        meta: {
          label: isArabic ? 'دقة GPS' : 'Accuracy',
          cellClassName: 'font-mono text-ink-secondary tabular-nums',
        },
        cell: ({ row }) => `±${row.original.accuracyMeters.toFixed(1)}m`,
      },
      {
        accessorKey: 'status',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'الحالة' : 'Status'}
          />
        ),
        meta: { label: isArabic ? 'الحالة' : 'Status' },
        cell: ({ row }) => (
          <div className="flex flex-wrap items-center gap-1">
            {renderPunchStatusBadge(row.original)}
            {renderAttestationBadge(row.original)}
          </div>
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

  const exceptionColumns = useMemo<ColumnDef<AttendanceExceptionItem>[]>(
    () => [
      {
        id: 'employee',
        accessorFn: (row) => row.day.user.fullName,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'الموظف' : 'Employee'}
          />
        ),
        meta: { label: isArabic ? 'الموظف' : 'Employee' },
        cell: ({ row }) => {
          const ex = row.original;
          return (
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar name={ex.day.user.fullName} size="md" />
              <div className="flex flex-col min-w-0">
                <span className="font-semibold text-ink-primary truncate">
                  {ex.day.user.fullName}
                </span>
                <span className="text-[11px] text-ink-muted tabular-nums truncate">
                  {joinMeta(ex.day.user.employeeId, ex.day.user.department)}
                </span>
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'type',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'النوع' : 'Type'} />
        ),
        meta: { label: isArabic ? 'النوع' : 'Type' },
        cell: ({ row }) => renderExceptionTypePill(row.original.type),
      },
      {
        accessorKey: 'severity',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'الخطورة' : 'Severity'}
          />
        ),
        meta: { label: isArabic ? 'الخطورة' : 'Severity' },
        cell: ({ row }) => renderSeverityPill(row.original.severity),
      },
      {
        id: 'date',
        accessorFn: (row) => row.day.dateIso,
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'التاريخ' : 'Date'} />
        ),
        meta: {
          label: isArabic ? 'التاريخ' : 'Date',
          cellClassName: 'text-ink-secondary tabular-nums whitespace-nowrap',
        },
        cell: ({ row }) => formatCompactDate(row.original.day.dateIso, isArabic),
      },
      {
        id: 'details',
        enableSorting: false,
        header: () => (isArabic ? 'التفاصيل' : 'Details'),
        meta: {
          label: isArabic ? 'التفاصيل' : 'Details',
          cellClassName: 'max-w-[240px]',
        },
        cell: ({ row }) => (
          <p className="truncate text-ink-secondary" title={exceptionDetailText(row.original)}>
            {exceptionDetailText(row.original)}
          </p>
        ),
      },
      {
        accessorKey: 'status',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'الحالة' : 'Status'}
          />
        ),
        meta: { label: isArabic ? 'الحالة' : 'Status' },
        cell: ({ row }) => renderExceptionStatusPill(row.original.status),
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

  const remoteColumns = useMemo<ColumnDef<RemoteWorkRequestItem>[]>(
    () => [
      {
        id: 'employee',
        accessorFn: (row) => row.user.fullName,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'الموظف' : 'Employee'}
          />
        ),
        meta: { label: isArabic ? 'الموظف' : 'Employee' },
        cell: ({ row }) => {
          const req = row.original;
          return (
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar name={req.user.fullName} size="md" />
              <div className="flex flex-col min-w-0">
                <span className="font-semibold text-ink-primary truncate">
                  {req.user.fullName}
                </span>
                <span className="text-[11px] text-ink-muted tabular-nums truncate">
                  {joinMeta(req.user.employeeId, req.user.department)}
                </span>
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'startDateIso',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'التواريخ' : 'Dates'}
          />
        ),
        meta: {
          label: isArabic ? 'التواريخ' : 'Dates',
          cellClassName: 'font-medium text-ink-primary whitespace-nowrap tabular-nums',
        },
        cell: ({ row }) =>
          formatCompactDateRange(row.original.startDateIso, row.original.endDateIso, {
            isArabic,
          }),
      },
      {
        id: 'reason',
        enableSorting: false,
        header: () => (isArabic ? 'السبب' : 'Reason'),
        meta: {
          label: isArabic ? 'السبب' : 'Reason',
          cellClassName: 'max-w-[280px]',
        },
        cell: ({ row }) => (
          <p className="truncate text-ink-secondary" title={row.original.reason}>
            {row.original.reason}
          </p>
        ),
      },
      {
        accessorKey: 'createdAt',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'تاريخ التقديم' : 'Applied'}
          />
        ),
        meta: {
          label: isArabic ? 'تاريخ التقديم' : 'Applied',
          cellClassName: 'text-ink-secondary tabular-nums whitespace-nowrap',
        },
        cell: ({ row }) => formatCompactDateTime(row.original.createdAt),
      },
      {
        accessorKey: 'status',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'الحالة' : 'Status'}
          />
        ),
        meta: { label: isArabic ? 'الحالة' : 'Status' },
        cell: ({ row }) => renderRemoteStatusPill(row.original.status),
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
      <PageHeader
        title={isArabic ? 'رادار الحضور وسجلات البصمة' : 'Live Attendance Radar'}
        subtitle={
          isArabic
            ? 'مراقبة التحقق الجغرافي ذي الـ 6 طبقات والاستثناءات وطلبات العمل عن بُعد والورديات'
            : '6-layer anti-spoofing telemetry, exceptions review, remote requests, and shifts'
        }
        badge={<Badge tone="success">LIVE</Badge>}
        actions={
          <Button variant="outline" size="sm" onClick={() => void loadExtras()}>
            <RefreshCw size={14} aria-hidden="true" />
            <span>{isArabic ? 'تحديث' : 'Refresh'}</span>
          </Button>
        }
      />

      {/* Top Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-line pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('PUNCHES')}
          className={tabButtonClass(activeTab === 'PUNCHES')}
        >
          <Radio size={14} aria-hidden="true" />
          <span>{isArabic ? 'رادار الحضور وسجلات البصمة' : 'Live Radar & Punches'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('EXCEPTIONS')}
          className={tabButtonClass(activeTab === 'EXCEPTIONS')}
        >
          <AlertTriangle size={14} aria-hidden="true" />
          <span>{isArabic ? 'مراجعة الاستثناءات' : 'Exceptions Review'}</span>
          {openExceptionsCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[11px] font-bold tabular-nums bg-amber-700 text-white">
              {openExceptionsCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('REMOTE_REQUESTS')}
          className={tabButtonClass(activeTab === 'REMOTE_REQUESTS')}
        >
          <Laptop size={14} aria-hidden="true" />
          <span>{isArabic ? 'طلبات العمل عن بعد' : 'Remote Requests'}</span>
          {pendingRemoteCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[11px] font-bold tabular-nums bg-sky-700 text-white">
              {pendingRemoteCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('SHIFTS');
            const shiftsSeq = ++shiftsSeqRef.current;
            void Promise.resolve(listShifts())
              .then((rows) => (Array.isArray(rows) ? rows : []))
              .then((safeRows) => {
                if (shiftsSeqRef.current !== shiftsSeq) return;
                setShifts(safeRows);
                if (safeRows.length > 0) {
                  setAssignShiftId((prev) => (prev ? prev : safeRows[0].id));
                }
              })
              .catch((err: any) => {
                if (shiftsSeqRef.current !== shiftsSeq) return;
                setFeedbackMsg({ text: err?.message || 'Failed to load shifts.', type: 'error' });
              });
            if (shiftEmployees.length === 0) {
              const employeesSeq = ++employeesSeqRef.current;
              void Promise.resolve(fetchEmployees({ status: 'ACTIVE', pageSize: 100 }))
                .then((empPage) => {
                  if (employeesSeqRef.current !== employeesSeq) return;
                  const items = empPage?.items || [];
                  setShiftEmployees(items);
                  if (items.length > 0) {
                    setAssignUserId((prev) => (prev ? prev : items[0].id));
                  }
                })
                .catch(() => {});
            }
          }}
          className={tabButtonClass(activeTab === 'SHIFTS')}
        >
          <Clock size={14} aria-hidden="true" />
          <span>{isArabic ? 'الورديات' : 'Shifts'}</span>
        </button>
      </div>

      {/* Tab 1: Live Punches Radar */}
      {activeTab === 'PUNCHES' && (
        <div className="space-y-6">
          {/* Filter and Search Bar */}
          <Card padding="sm" className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <Search
                size={16}
                aria-hidden="true"
                className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-ink-muted"
              />
              <input
                type="text"
                placeholder={
                  isArabic ? 'البحث بالاسم أو الرقم الوظيفي...' : 'Search employee, ID, or branch...'
                }
                aria-label={isArabic ? 'البحث في سجلات البصمة' : 'Search attendance punches'}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className={cn(inputClassName, 'ps-9')}
              />
            </div>

            {/* Status Filter Buttons */}
            <div className="flex flex-wrap items-center gap-2">
              {(['ALL', 'VERIFIED', 'FLAGGED', 'REJECTED'] as const).map((filter) => (
                <button
                  key={filter}
                  type="button"
                  onClick={() => setStatusFilter(filter)}
                  className={cn(
                    'min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400',
                    statusFilter === filter
                      ? 'bg-brand-600 text-white shadow-sm dark:bg-brand-400 dark:text-[#041122]'
                      : 'bg-surface-subtle hover:bg-line/60 text-ink-secondary hover:text-ink-primary',
                  )}
                >
                  {filter === 'ALL'
                    ? isArabic
                      ? 'الكل'
                      : 'All Punches'
                    : filter === 'VERIFIED'
                      ? isArabic
                        ? 'مُعتمد (6 طبقات)'
                        : 'Verified (6-Layers)'
                      : filter === 'FLAGGED'
                        ? isArabic
                          ? 'مُشبوه أو مخالف'
                          : 'Flagged Anomalies'
                        : isArabic
                          ? 'مرفوض'
                          : 'Rejected'}
                </button>
              ))}
            </div>
          </Card>

          {/* Attendance Logs Container */}
          <Card className="p-4 sm:p-6">
            {filteredLogs.length === 0 ? (
              <EmptyState
                icon={<Radio size={20} aria-hidden="true" />}
                title={isArabic ? 'لا توجد سجلات بصمة مطابقة' : 'No matching attendance punches'}
                description={
                  isArabic
                    ? 'جرّب تغيير مرشح الحالة أو مسح نص البحث لعرض جميع السجلات.'
                    : 'Adjust your status filter or search query to view attendance telemetry.'
                }
                action={
                  (statusFilter !== 'ALL' || searchQuery) ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setStatusFilter('ALL');
                        setSearchQuery('');
                      }}
                    >
                      {isArabic ? 'إعادة ضبط البحث' : 'Reset filters'}
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <>
                {/* Mobile compact rows (< md): tap opens the detail drawer */}
                <div className="md:hidden divide-y divide-line/80">
                  {filteredLogs.map((log) => (
                    <button
                      key={log.id}
                      type="button"
                      onClick={() => onSelectPunch(log)}
                      aria-label={
                        isArabic
                          ? `فتح تفاصيل بصمة ${log.employeeName}`
                          : `Open punch details for ${log.employeeName}`
                      }
                      className={cn(
                        'flex w-full items-center gap-2.5 px-1 py-2.5 text-start transition-colors hover:bg-surface-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400',
                        selectedPunch?.id === log.id && 'bg-brand-50/70 dark:bg-brand-400/10',
                      )}
                    >
                      <Avatar name={log.employeeName} size="md" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-ink-primary">
                            {log.employeeName}
                          </span>
                          <span className="shrink-0">{renderPunchTypePill(log)}</span>
                        </span>
                        <span className="mt-0.5 block truncate text-[11px] text-ink-muted tabular-nums">
                          {joinMeta(
                            log.employeeId,
                            log.branchName,
                            formatPunchTime(log),
                            `${log.distanceMeters}m`,
                          )}
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-1">
                          {renderPunchStatusBadge(log)}
                          {renderAttestationBadge(log)}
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

                {/* Desktop Structured Table (hidden on mobile) */}
                <DataTable
                  columns={attendanceColumns}
                  data={filteredLogs}
                  getRowId={(log) => log.id}
                  onRowClick={onSelectPunch}
                  enableColumnVisibility
                  pageSize={15}
                  isArabic={isArabic}
                  containerClassName="hidden md:block"
                  tableClassName={cn(compactTableClassName, 'min-w-[760px]')}
                  rowClassName={(log) =>
                    selectedPunch?.id === log.id
                      ? 'bg-brand-50/70 dark:bg-brand-400/10'
                      : ''
                  }
                />
              </>
            )}
          </Card>
        </div>
      )}

      {/* Tab 2: Attendance Exceptions Review */}
      {activeTab === 'EXCEPTIONS' && (
        <Card className="p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-ink-primary">
                {isArabic ? 'سجل استثناءات الحضور والانصراف' : 'Attendance Exceptions Queue'}
              </h2>
              <p className="text-xs text-ink-secondary">
                {isArabic
                  ? 'بصمات الخروج خارج النطاق الجغرافي أو الحالات المشبوهة التي تتطلب مراجعة الموارد البشرية'
                  : 'Check-outs outside geofence or telemetry anomalies requiring HR audit'}
              </p>
            </div>
            <Button variant="outline" size="sm" loading={loadingExtras} onClick={() => void loadExtras()}>
              {!loadingExtras && <RefreshCw size={14} aria-hidden="true" />}
              <span>{isArabic ? 'تحديث' : 'Refresh'}</span>
            </Button>
          </div>

          {loadingExtras ? (
            <div className="py-8 text-center text-xs text-ink-muted">Loading exceptions...</div>
          ) : exceptions.length === 0 ? (
            <EmptyState
              icon={<AlertTriangle size={20} aria-hidden="true" />}
              title={isArabic ? 'لا توجد استثناءات معلقة للمراجعة' : 'No attendance exceptions recorded'}
              description={
                isArabic
                  ? 'جميع البصمات المسجلة مطابقة للسياسات الأمنية والنطاقات الجغرافية.'
                  : 'All recent check-ins and check-outs passed telemetry and geofence thresholds.'
              }
            />
          ) : (
            <>
              {/* Mobile compact rows (< md): tap opens the detail drawer */}
              <div className="md:hidden divide-y divide-line/80">
                {exceptions.map((ex) => (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => setSelectedExceptionId(ex.id)}
                    aria-label={
                      isArabic
                        ? `فتح تفاصيل استثناء ${ex.day.user.fullName}`
                        : `Open exception details for ${ex.day.user.fullName}`
                    }
                    className={cn(
                      'flex w-full items-center gap-2.5 px-1 py-2.5 text-start transition-colors hover:bg-surface-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400',
                      selectedExceptionId === ex.id && 'bg-brand-50/70 dark:bg-brand-400/10',
                    )}
                  >
                    <Avatar name={ex.day.user.fullName} size="md" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-ink-primary">
                          {ex.day.user.fullName}
                        </span>
                        <span className="shrink-0">{renderExceptionStatusPill(ex.status)}</span>
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] text-ink-muted tabular-nums">
                        {joinMeta(
                          ex.day.user.employeeId,
                          formatCompactDate(ex.day.dateIso, isArabic),
                          exceptionDetailText(ex),
                        )}
                      </span>
                      <span className="mt-1 flex flex-wrap items-center gap-1">
                        {renderExceptionTypePill(ex.type)}
                        {renderSeverityPill(ex.severity)}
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

              {/* Desktop compact table (md+): row click opens the drawer */}
              <DataTable
                columns={exceptionColumns}
                data={exceptions}
                getRowId={(ex) => ex.id}
                enableColumnVisibility
                pageSize={15}
                isArabic={isArabic}
                containerClassName="hidden md:block"
                tableClassName={cn(compactTableClassName, 'min-w-[720px]')}
                onRowClick={(ex) => setSelectedExceptionId(ex.id)}
                rowClassName={(ex) =>
                  selectedExceptionId === ex.id
                    ? 'bg-brand-50/70 dark:bg-brand-400/10'
                    : ''
                }
              />
            </>
          )}
        </Card>
      )}

      {/* Tab 3: Remote Work Requests */}
      {activeTab === 'REMOTE_REQUESTS' && (
        <Card className="p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-ink-primary">
                {isArabic ? 'طلبات العمل عن بعد المعلقة' : 'Pending Remote Work Requests'}
              </h2>
              <p className="text-xs text-ink-secondary">
                {isArabic
                  ? 'طلبات موظفي المكاتب للعمل من المنزل أو خارج المكتب'
                  : 'Daily work-from-home requests submitted by office employees'}
              </p>
            </div>
            <Button variant="outline" size="sm" loading={loadingExtras} onClick={() => void loadExtras()}>
              {!loadingExtras && <RefreshCw size={14} aria-hidden="true" />}
              <span>{isArabic ? 'تحديث' : 'Refresh'}</span>
            </Button>
          </div>

          {loadingExtras ? (
            <div className="py-8 text-center text-xs text-ink-muted">
              {isArabic ? 'جارٍ تحميل طلبات العمل عن بُعد...' : 'Loading remote requests...'}
            </div>
          ) : remoteRequests.length === 0 ? (
            <EmptyState
              icon={<Laptop size={20} aria-hidden="true" />}
              title={isArabic ? 'لا توجد طلبات عمل عن بعد معلقة' : 'No pending remote work requests'}
              description={
                isArabic
                  ? 'ستظهر هنا أي طلبات جديدة للعمل عن بُعد بانتظار المراجعة.'
                  : 'New work-from-home requests from office staff will appear here for review.'
              }
            />
          ) : (
            <>
              {/* Mobile compact rows (< md): tap opens the detail drawer */}
              <div className="md:hidden divide-y divide-line/80">
                {remoteRequests.map((req) => (
                  <button
                    key={req.id}
                    type="button"
                    onClick={() => setSelectedRemoteId(req.id)}
                    aria-label={
                      isArabic
                        ? `فتح تفاصيل طلب العمل عن بعد لـ ${req.user.fullName}`
                        : `Open remote request details for ${req.user.fullName}`
                    }
                    className={cn(
                      'flex w-full items-center gap-2.5 px-1 py-2.5 text-start transition-colors hover:bg-surface-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400',
                      selectedRemoteId === req.id && 'bg-brand-50/70 dark:bg-brand-400/10',
                    )}
                  >
                    <Avatar name={req.user.fullName} size="md" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-ink-primary">
                          {req.user.fullName}
                        </span>
                        <span className="shrink-0">{renderRemoteStatusPill(req.status)}</span>
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] text-ink-muted tabular-nums">
                        {joinMeta(
                          req.user.employeeId,
                          formatCompactDateRange(req.startDateIso, req.endDateIso, { isArabic }),
                        )}
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-ink-secondary">
                        {req.reason}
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

              {/* Desktop compact table (md+): row click opens the drawer */}
              <DataTable
                columns={remoteColumns}
                data={remoteRequests}
                getRowId={(req) => req.id}
                enableColumnVisibility
                pageSize={15}
                isArabic={isArabic}
                containerClassName="hidden md:block"
                tableClassName={cn(compactTableClassName, 'min-w-[680px]')}
                onRowClick={(req) => setSelectedRemoteId(req.id)}
                rowClassName={(req) =>
                  selectedRemoteId === req.id
                    ? 'bg-brand-50/70 dark:bg-brand-400/10'
                    : ''
                }
              />
            </>
          )}
        </Card>
      )}

      {/* Punch detail drawer (Design C): full detail + 6-layer audit */}
      {selectedPunch && (
        <DetailDrawer
          open={true}
          onClose={onCloseInspection}
          closeLabel={isArabic ? 'إغلاق التقرير' : 'Close audit report'}
          title={
            <span className="flex items-center gap-3">
              <Avatar name={selectedPunch.employeeName} size="lg" />
              <span className="min-w-0">
                <span className="block truncate">{selectedPunch.employeeName}</span>
                <span className="block text-xs font-medium text-ink-muted tabular-nums">
                  {joinMeta(selectedPunch.employeeId, selectedPunch.jobTitle)}
                </span>
              </span>
            </span>
          }
          subtitle={
            isArabic ? 'فحص تدقيق مكافحة التزييف (6 طبقات)' : '6-Layer Anti-Spoofing Audit'
          }
          footer={
            <Button
              variant="navy"
              size="md"
              className="w-full font-semibold"
              onClick={onCloseInspection}
            >
              {isArabic ? 'إغلاق التقرير' : 'Close Audit Record'}
            </Button>
          }
        >
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              {renderPunchTypePill(selectedPunch)}
              {renderPunchStatusBadge(selectedPunch)}
              {renderAttestationBadge(selectedPunch)}
              {selectedPunch.workMode &&
                compactPill(
                  isArabic
                    ? selectedPunch.workMode === 'REMOTE'
                      ? 'عن بعد'
                      : 'مكتب'
                    : humanizeEnum(selectedPunch.workMode),
                  selectedPunch.workMode === 'REMOTE'
                    ? 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-300'
                    : 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300',
                  selectedPunch.workMode,
                )}
            </div>

            <DetailFieldGrid>
              <DetailField label={isArabic ? 'الوقت والتاريخ' : 'Timestamp'}>
                <span className="tabular-nums">{selectedPunch.timestamp}</span>
              </DetailField>
              <DetailField label={isArabic ? 'الفرع' : 'Branch'}>
                {selectedPunch.branchName}
              </DetailField>
              <DetailField label={isArabic ? 'المسافة' : 'Distance'}>
                <span className="tabular-nums">{selectedPunch.distanceMeters}m</span>
              </DetailField>
              <DetailField label={isArabic ? 'دقة GPS' : 'GPS accuracy'}>
                <span className="tabular-nums">
                  ±{selectedPunch.accuracyMeters.toFixed(1)}m
                </span>
              </DetailField>
            </DetailFieldGrid>

            {selectedPunch.securityFlags.length > 0 && (
              <DetailField label={isArabic ? 'تنبيهات أمنية' : 'Security flags'}>
                <div className="flex flex-wrap items-center gap-1.5">
                  {selectedPunch.securityFlags.map((flag) => (
                    <span key={flag}>
                      {compactPill(
                        humanizeEnum(flag),
                        'bg-rose-500/15 text-rose-700 dark:text-rose-300',
                        flag,
                      )}
                    </span>
                  ))}
                </div>
              </DetailField>
            )}

            <div className="space-y-2.5">
            {/* Layer 1: Mock Location */}
            <div className="p-3 rounded-xl bg-surface-subtle/60 border border-line flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <MapPin size={16} className="text-ink-muted shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <span className="text-xs font-semibold text-ink-primary block truncate">
                    {isArabic
                      ? 'الطبقة 1: كشف الموقع الوهمي'
                      : 'Layer 1: Mock Location Provider'}
                  </span>
                  <span className="text-xs text-ink-secondary block">
                    {isArabic
                      ? 'فحص تطبيقات تزييف الموقع (Fake GPS)'
                      : 'OS-level isFromMockProvider flag'}
                  </span>
                </div>
              </div>
              {!selectedPunch.isMockLocation ? (
                <Badge tone="success" className="gap-1 shrink-0">
                  <CheckCircle2 size={13} aria-hidden="true" />
                  <span>{isArabic ? 'سليم' : 'PASS'}</span>
                </Badge>
              ) : (
                <Badge tone="danger" className="gap-1 shrink-0">
                  <XCircle size={13} aria-hidden="true" />
                  <span>{isArabic ? 'تزييف' : 'MOCK'}</span>
                </Badge>
              )}
            </div>

            {/* Layer 2: GPS Accuracy */}
            <div className="p-3 rounded-xl bg-surface-subtle/60 border border-line flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <Radio size={16} className="text-ink-muted shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <span className="text-xs font-semibold text-ink-primary block truncate">
                    {isArabic
                      ? 'الطبقة 2: دقة إشارة الـ GPS (≤ 50م)'
                      : 'Layer 2: GPS Accuracy Radius (≤ 50m)'}
                  </span>
                  <span className="text-xs text-ink-secondary block tabular-nums">
                    {isArabic ? 'نصف القطر المسجل:' : 'Recorded radius:'} ±
                    {selectedPunch.accuracyMeters.toFixed(1)}m
                  </span>
                </div>
              </div>
              {selectedPunch.accuracyMeters <= 50 ? (
                <Badge tone="success" className="gap-1 shrink-0">
                  <CheckCircle2 size={13} aria-hidden="true" />
                  <span>{isArabic ? 'سليم' : 'PASS'}</span>
                </Badge>
              ) : (
                <Badge tone="danger" className="gap-1 shrink-0">
                  <XCircle size={13} aria-hidden="true" />
                  <span>{isArabic ? 'ضعيف' : 'WEAK'}</span>
                </Badge>
              )}
            </div>

            {/* Layer 3: NTP Synchronization (Honest state derived from flags/sync/status) */}
            {(() => {
              const ntp = getNtpLayerState(selectedPunch);
              return (
                <div className="p-3 rounded-xl bg-surface-subtle/60 border border-line flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <Clock size={16} className="text-ink-muted shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <span className="text-xs font-semibold text-ink-primary block truncate">
                        {isArabic
                          ? 'الطبقة 3: تزامن ساعة الخادم (NTP)'
                          : 'Layer 3: Server NTP Synchronization'}
                      </span>
                      <span className="text-xs text-ink-secondary block">
                        {ntp.detail}
                      </span>
                    </div>
                  </div>
                  <Badge tone={ntp.tone} className="gap-1 shrink-0">
                    {ntp.tone === 'success' ? (
                      <CheckCircle2 size={13} aria-hidden="true" />
                    ) : ntp.tone === 'warning' ? (
                      <AlertTriangle size={13} aria-hidden="true" />
                    ) : (
                      <XCircle size={13} aria-hidden="true" />
                    )}
                    <span>{ntp.label}</span>
                  </Badge>
                </div>
              );
            })()}

            {/* Layer 4: Root / Jailbreak Detection */}
            <div className="p-3 rounded-xl bg-surface-subtle/60 border border-line flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <Cpu size={16} className="text-ink-muted shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <span className="text-xs font-semibold text-ink-primary block truncate">
                    {isArabic
                      ? 'الطبقة 4: سلامة نظام التشغيل'
                      : 'Layer 4: Operating System Integrity'}
                  </span>
                  <span className="text-xs text-ink-secondary block">
                    {isArabic
                      ? 'فحص كسر الحماية (Root / Jailbreak)'
                      : 'Root / Magisk / Jailbreak detection'}
                  </span>
                </div>
              </div>
              {!selectedPunch.isDeviceRooted ? (
                <Badge tone="success" className="gap-1 shrink-0">
                  <CheckCircle2 size={13} aria-hidden="true" />
                  <span>{isArabic ? 'سليم' : 'PASS'}</span>
                </Badge>
              ) : (
                <Badge tone="danger" className="gap-1 shrink-0">
                  <XCircle size={13} aria-hidden="true" />
                  <span>{isArabic ? 'مخترق' : 'ROOTED'}</span>
                </Badge>
              )}
            </div>

            {/* Layer 5: Office Geofence (Dynamic branch radius) */}
            <div className="p-3 rounded-xl bg-surface-subtle/60 border border-line flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <Radio size={16} className="text-ink-muted shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <span className="text-xs font-semibold text-ink-primary block truncate tabular-nums">
                    {isArabic
                      ? `الطبقة 5: النطاق الجغرافي للفرع (≤ ${branchRadiusMeters}م)`
                      : `Layer 5: Office Geofence Radius (≤ ${branchRadiusMeters}m)`}
                  </span>
                  <span className="text-xs text-ink-secondary block tabular-nums">
                    {isArabic ? 'المسافة عن المركز:' : 'Distance from branch center:'}{' '}
                    {selectedPunch.distanceMeters}m
                  </span>
                </div>
              </div>
              {isGeofencePassed ? (
                <Badge tone="success" className="gap-1 shrink-0">
                  <CheckCircle2 size={13} aria-hidden="true" />
                  <span>{isArabic ? 'سليم' : 'PASS'}</span>
                </Badge>
              ) : (
                <Badge tone="danger" className="gap-1 shrink-0">
                  <XCircle size={13} aria-hidden="true" />
                  <span>{isArabic ? 'خارج النطاق' : 'OUTSIDE'}</span>
                </Badge>
              )}
            </div>

            {/* Layer 6: Biometric Verification */}
            <div className="p-3 rounded-xl bg-surface-subtle/60 border border-line flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <Fingerprint size={16} className="text-ink-muted shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <span className="text-xs font-semibold text-ink-primary block truncate">
                    {isArabic
                      ? 'الطبقة 6: التحقق الحيوي (Face ID / البصمة)'
                      : 'Layer 6: Biometric Liveness Confirmation'}
                  </span>
                  <span className="text-xs text-ink-secondary block">
                    {isArabic
                      ? 'تأكيد الهوية البيومترية للموظف'
                      : 'Face ID / Fingerprint prompt passed'}
                  </span>
                </div>
              </div>
              {selectedPunch.biometricVerified ? (
                <Badge tone="success" className="gap-1 shrink-0">
                  <CheckCircle2 size={13} aria-hidden="true" />
                  <span>{isArabic ? 'سليم' : 'PASS'}</span>
                </Badge>
              ) : (
                <Badge tone="danger" className="gap-1 shrink-0">
                  <XCircle size={13} aria-hidden="true" />
                  <span>{isArabic ? 'فشل' : 'FAILED'}</span>
                </Badge>
              )}
            </div>

            {/* Layer 7: Device Attestation (Phase B) */}
            {selectedPunch.attestationStatus && (
              <div className="p-3 rounded-xl bg-surface-subtle/60 border border-line flex items-center justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <Cpu size={16} className="text-ink-muted shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <span className="text-xs font-semibold text-ink-primary block truncate">
                      {isArabic
                        ? 'الطبقة 7: تصديق الجهاز (مفتاح HMAC)'
                        : 'Layer 7: Device Attestation (HMAC device key)'}
                    </span>
                    <span className="text-xs text-ink-secondary block">
                      {selectedPunch.attestationReason ||
                        (isArabic
                          ? 'الخادم أعاد حساب توقيع البصمة بمفتاح هذا الجهاز'
                          : 'Server recomputed the punch signature with the enrolled device key')}
                    </span>
                  </div>
                </div>
                {renderAttestationBadge(selectedPunch)}
              </div>
            )}
            </div>
          </div>
        </DetailDrawer>
      )}

      {/* Exception detail drawer (Design C): Accept / Escalate in the footer */}
      {selectedException && (
        <DetailDrawer
          open={true}
          onClose={() => {
            if (busyKey?.startsWith(`ex:${selectedException.id}:`)) return;
            setSelectedExceptionId(null);
          }}
          closeLabel={isArabic ? 'إغلاق التفاصيل' : 'Close details'}
          title={
            <span className="flex items-center gap-3">
              <Avatar name={selectedException.day.user.fullName} size="lg" />
              <span className="min-w-0">
                <span className="block truncate">{selectedException.day.user.fullName}</span>
                <span className="block text-xs font-medium text-ink-muted tabular-nums">
                  {joinMeta(
                    selectedException.day.user.employeeId,
                    selectedException.day.user.department,
                  )}
                </span>
              </span>
            </span>
          }
          footer={
            selectedException.status === 'OPEN' ? (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="success"
                  size="md"
                  className="flex-1 min-w-[140px] font-semibold"
                  loading={busyKey === `ex:${selectedException.id}:ACCEPTED`}
                  disabled={busyKey !== null}
                  onClick={() =>
                    void handleReviewException(selectedException.id, 'ACCEPTED')
                  }
                >
                  <Check size={15} strokeWidth={3} aria-hidden="true" />
                  {isArabic ? 'قبول (مبرر)' : 'Accept (Justified)'}
                </Button>
                <Button
                  variant="warning"
                  size="md"
                  className="flex-1 min-w-[120px] font-semibold"
                  loading={busyKey === `ex:${selectedException.id}:ESCALATED`}
                  disabled={busyKey !== null}
                  onClick={() =>
                    void handleReviewException(selectedException.id, 'ESCALATED')
                  }
                >
                  <ShieldAlert size={15} aria-hidden="true" />
                  {isArabic ? 'تصعيد' : 'Escalate'}
                </Button>
              </div>
            ) : undefined
          }
        >
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              {renderExceptionTypePill(selectedException.type)}
              {renderSeverityPill(selectedException.severity)}
              {renderExceptionStatusPill(selectedException.status)}
            </div>

            <DetailFieldGrid>
              <DetailField label={isArabic ? 'التاريخ' : 'Date'}>
                <span className="tabular-nums">
                  {formatCompactDate(selectedException.day.dateIso, isArabic)}
                </span>
              </DetailField>
              <DetailField label={isArabic ? 'وقت الإنشاء' : 'Created'}>
                <span className="tabular-nums">
                  {formatCompactDateTime(selectedException.createdAt)}
                </span>
              </DetailField>
              <DetailField label={isArabic ? 'وضع العمل' : 'Work mode'}>
                {humanizeEnum(selectedException.day.mode)}
              </DetailField>
              <DetailField label={isArabic ? 'التفاصيل' : 'Details'}>
                {exceptionDetailText(selectedException)}
              </DetailField>
              {selectedException.detailsJson?.geofenceRadiusMeters != null && (
                <DetailField label={isArabic ? 'نصف قطر النطاق' : 'Geofence radius'}>
                  <span className="tabular-nums">
                    {selectedException.detailsJson.geofenceRadiusMeters}m
                  </span>
                </DetailField>
              )}
              {selectedException.reviewedAt && (
                <DetailField label={isArabic ? 'وقت المراجعة' : 'Reviewed'}>
                  <span className="tabular-nums">
                    {formatCompactDateTime(selectedException.reviewedAt)}
                  </span>
                </DetailField>
              )}
            </DetailFieldGrid>

            {selectedException.reviewNote?.trim() && (
              <DetailField label={isArabic ? 'ملاحظة المراجعة' : 'Review note'}>
                <p className="whitespace-pre-wrap text-ink-secondary">
                  {selectedException.reviewNote}
                </p>
              </DetailField>
            )}

            {selectedException.detailsJson &&
              Object.keys(selectedException.detailsJson).length > 0 && (
                <DetailField label={isArabic ? 'بيانات الاستثناء' : 'Exception metadata'}>
                  <pre className="max-h-64 min-w-0 max-w-full overflow-auto whitespace-pre-wrap break-all rounded-xl border border-line bg-brand-navyDark p-3.5 font-mono text-[11px] leading-relaxed text-emerald-300">
                    {JSON.stringify(selectedException.detailsJson, null, 2)}
                  </pre>
                </DetailField>
              )}
          </div>
        </DetailDrawer>
      )}

      {/* Remote request detail drawer (Design C): Approve / Reject in the footer */}
      {selectedRemote && (
        <DetailDrawer
          open={true}
          onClose={() => {
            if (busyKey?.startsWith(`rem:${selectedRemote.id}:`)) return;
            setSelectedRemoteId(null);
          }}
          closeLabel={isArabic ? 'إغلاق التفاصيل' : 'Close details'}
          title={
            <span className="flex items-center gap-3">
              <Avatar name={selectedRemote.user.fullName} size="lg" />
              <span className="min-w-0">
                <span className="block truncate">{selectedRemote.user.fullName}</span>
                <span className="block text-xs font-medium text-ink-muted tabular-nums">
                  {joinMeta(selectedRemote.user.employeeId, selectedRemote.user.department)}
                </span>
              </span>
            </span>
          }
          footer={
            selectedRemote.status === 'PENDING' ? (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="success"
                  size="md"
                  className="flex-1 min-w-[120px] font-semibold"
                  loading={busyKey === `rem:${selectedRemote.id}:APPROVED`}
                  disabled={busyKey !== null}
                  onClick={() => void handleDecideRemote(selectedRemote.id, 'APPROVED')}
                >
                  <Check size={15} strokeWidth={3} aria-hidden="true" />
                  {isArabic ? 'موافقة' : 'Approve'}
                </Button>
                <Button
                  variant="danger"
                  size="md"
                  className="flex-1 min-w-[110px] font-semibold"
                  loading={busyKey === `rem:${selectedRemote.id}:REJECTED`}
                  disabled={busyKey !== null}
                  onClick={() => void handleDecideRemote(selectedRemote.id, 'REJECTED')}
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
              {renderRemoteStatusPill(selectedRemote.status)}
            </div>

            <DetailFieldGrid>
              <DetailField label={isArabic ? 'الفترة' : 'Date range'}>
                <span className="font-semibold tabular-nums">
                  {formatCompactDateRange(
                    selectedRemote.startDateIso,
                    selectedRemote.endDateIso,
                    { isArabic },
                  )}
                </span>
              </DetailField>
              <DetailField label={isArabic ? 'تاريخ التقديم' : 'Applied on'}>
                <span className="tabular-nums">
                  {formatCompactDateTime(selectedRemote.createdAt)}
                </span>
              </DetailField>
            </DetailFieldGrid>

            {selectedRemote.reason && (
              <DetailField label={isArabic ? 'السبب' : 'Reason'}>
                <p className="whitespace-pre-wrap text-ink-secondary">
                  {selectedRemote.reason}
                </p>
              </DetailField>
            )}
          </div>
        </DetailDrawer>
      )}

      {/* Tab 4: Shifts — config/form sub-list, so create/assign controls stay
          inline (compact); there is no per-shift action or extra detail a
          drawer would hold. */}
      {activeTab === 'SHIFTS' && (
        <Card padding="md" className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 items-end gap-3">
            <FormField
              label={isArabic ? 'اسم الوردية' : 'Shift Name'}
              htmlFor="shift-name-input"
              className="lg:col-span-1"
            >
              <input
                id="shift-name-input"
                type="text"
                value={shiftName}
                onChange={(e) => setShiftName(e.target.value)}
                placeholder={isArabic ? 'اسم الوردية' : 'Shift name (e.g. Morning Core)'}
                aria-label={isArabic ? 'اسم الوردية' : 'Shift name'}
                className={inputClassName}
              />
            </FormField>

            <FormField
              label={isArabic ? 'وقت البدء' : 'Start Time'}
              htmlFor="shift-start-input"
            >
              <input
                id="shift-start-input"
                type="time"
                value={shiftStart}
                onChange={(e) => setShiftStart(e.target.value)}
                aria-label={isArabic ? 'وقت بدء الوردية' : 'Shift start time'}
                className={cn(inputClassName, 'tabular-nums')}
              />
            </FormField>

            <FormField
              label={isArabic ? 'وقت الانتهاء' : 'End Time'}
              htmlFor="shift-end-input"
            >
              <input
                id="shift-end-input"
                type="time"
                value={shiftEnd}
                onChange={(e) => setShiftEnd(e.target.value)}
                aria-label={isArabic ? 'وقت انتهاء الوردية' : 'Shift end time'}
                className={cn(inputClassName, 'tabular-nums')}
              />
            </FormField>

            <Button
              type="button"
              variant="primary"
              size="md"
              loading={busyKey === 'create-shift'}
              disabled={!shiftName.trim() || busyKey !== null}
              onClick={async () => {
                if (!shiftName.trim() || busyKeyRef.current) return;
                busyKeyRef.current = 'create-shift';
                setBusyKey('create-shift');
                try {
                  const created = await createShift({
                    name: shiftName.trim(),
                    startTime: shiftStart,
                    endTime: shiftEnd,
                    graceMinutes: 15,
                    overtimeThresholdMinutes: 30,
                  });
                  setShiftName('');
                  const shiftsSeq = ++shiftsSeqRef.current;
                  const updatedShifts = await Promise.resolve(listShifts()).then((rows) =>
                    Array.isArray(rows) ? rows : [],
                  );
                  if (shiftsSeqRef.current === shiftsSeq) {
                    setShifts(updatedShifts);
                  }
                  if (created?.id) {
                    setAssignShiftId((prev) => (prev ? prev : created.id));
                  }
                  setFeedbackMsg({ text: isArabic ? 'تم إنشاء الوردية.' : 'Shift created.', type: 'success' });
                } catch (err: any) {
                  setFeedbackMsg({ text: err?.message || 'Failed to create shift.', type: 'error' });
                } finally {
                  busyKeyRef.current = null;
                  setBusyKey(null);
                }
              }}
            >
              {isArabic ? 'إضافة وردية' : 'Create Shift'}
            </Button>
          </div>

          {/* Assign Shift to Employee */}
          <div className="pt-4 border-t border-line space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
              {isArabic ? 'تعيين وردية لموظف' : 'Assign Shift to Employee'}
            </h3>
            <div className="flex flex-wrap items-center gap-2.5">
              <Select
                value={assignUserId}
                onChange={(e) => setAssignUserId(e.target.value)}
                aria-label={isArabic ? 'اختر الموظف' : 'Select employee'}
                className="min-w-[200px]"
              >
                <option value="">{isArabic ? 'اختر الموظف...' : 'Select employee...'}</option>
                {shiftEmployees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.firstName} {emp.lastName} ({emp.employeeId})
                  </option>
                ))}
              </Select>
              <Select
                value={assignShiftId}
                onChange={(e) => setAssignShiftId(e.target.value)}
                aria-label={isArabic ? 'اختر الوردية' : 'Select shift'}
                className="min-w-[180px]"
              >
                <option value="">{isArabic ? 'اختر الوردية...' : 'Select shift...'}</option>
                {shifts.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.startTime}–{s.endTime})
                  </option>
                ))}
              </Select>
              <Button
                type="button"
                variant="navy"
                size="md"
                loading={busyKey === 'assign-shift'}
                disabled={!assignUserId || !assignShiftId || busyKey !== null}
                onClick={async () => {
                  if (!assignUserId || !assignShiftId || busyKeyRef.current) return;
                  busyKeyRef.current = 'assign-shift';
                  setBusyKey('assign-shift');
                  try {
                    await assignShift(assignUserId, assignShiftId);
                    const shiftsSeq = ++shiftsSeqRef.current;
                    const updatedShifts = await Promise.resolve(listShifts()).then((rows) =>
                      Array.isArray(rows) ? rows : [],
                    );
                    if (shiftsSeqRef.current === shiftsSeq) {
                      setShifts(updatedShifts);
                    }
                    setFeedbackMsg({
                      text: isArabic
                        ? 'تم تعيين الوردية للموظف بنجاح.'
                        : 'Shift assigned to employee.',
                      type: 'success',
                    });
                  } catch (err: any) {
                    setFeedbackMsg({
                      text: err?.message || 'Failed to assign shift.',
                      type: 'error',
                    });
                  } finally {
                    busyKeyRef.current = null;
                    setBusyKey(null);
                  }
                }}
              >
                {isArabic ? 'تعيين الوردية' : 'Assign Shift'}
              </Button>
            </div>
          </div>

          {shifts.length === 0 ? (
            <EmptyState
              icon={<Clock size={20} aria-hidden="true" />}
              title={isArabic ? 'لا توجد ورديات مسجلة' : 'No shifts configured yet'}
              description={
                isArabic
                  ? 'أنشئ وردية جديدة أعلاه لتعيينها للموظفين.'
                  : 'Create a shift schedule above to begin assigning working hours to staff.'
              }
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {shifts.map((s) => (
                <div key={s.id} className="rounded-xl border border-line bg-surface-subtle/40 px-3 py-2.5 text-xs space-y-0.5">
                  <div className="font-semibold text-ink-primary flex items-center justify-between gap-2">
                    <span className="truncate">{s.name}</span>
                    {s.isDefault && (
                      <Badge tone="brand" className="rounded-full shrink-0">
                        {isArabic ? 'افتراضي' : 'Default'}
                      </Badge>
                    )}
                  </div>
                  <div className="text-ink-secondary font-mono tabular-nums">
                    {s.startTime} – {s.endTime}
                  </div>
                  <div className="text-ink-muted tabular-nums">
                    {isArabic
                      ? `فترة السماح: ${s.graceMinutes}د · الإضافي: ${s.overtimeThresholdMinutes}د`
                      : `Grace: ${s.graceMinutes}m · OT: ${s.overtimeThresholdMinutes}m`}
                    {typeof s._count?.assignments === 'number'
                      ? isArabic
                        ? ` · ${s._count.assignments} معيّن`
                        : ` · ${s._count.assignments} assigned`
                      : ''}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  );
};
