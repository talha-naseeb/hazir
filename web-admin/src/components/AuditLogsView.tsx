import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  RefreshCw,
  Search,
  ShieldAlert,
} from 'lucide-react';
import {
  ApiError,
  AuditLogItem,
  fetchAuditLogs,
  fetchHttpRequestLogs,
  HttpRequestLogItem,
  PaginatedAuditLogs,
} from '../api/client';
import { Badge } from './ui/Badge';
import { Button } from './ui/Button';
import { Card, CardContent, CardHeader } from './ui/Card';
import { DataTable, DataTableColumnHeader, compactTableClassName } from './ui/DataTable';
import { Avatar } from './ui/Avatar';
import { DetailDrawer, DetailField, DetailFieldGrid } from './ui/DetailDrawer';
import { formatCompactDate } from '../utils/compactDate';
import { formatEnumLabel } from '../utils/format';
import { inputClassName, Select } from './ui/FormControls';
import { PageHeader } from './ui/PageHeader';
import { EmptyState, StateNotice } from './ui/StateNotice';
import { cn } from './ui/cn';

interface AuditLogsViewProps {
  isArabic: boolean;
}

const RESOURCE_OPTIONS = [
  { value: 'ALL', labelEn: 'All Resources', labelAr: 'كل الموارد' },
  { value: 'User', labelEn: 'Employees (User)', labelAr: 'الموظفون' },
  { value: 'AuthSession', labelEn: 'Auth & Sessions', labelAr: 'الجلسات والدخول' },
  { value: 'EmploymentChange', labelEn: 'Employment Changes', labelAr: 'التغييرات الوظيفية' },
  { value: 'AttendanceRecord', labelEn: 'Attendance', labelAr: 'الحضور والانصراف' },
  { value: 'LeaveRequest', labelEn: 'Leave Requests', labelAr: 'طلبات الإجازات' },
  { value: 'Branch', labelEn: 'Branches', labelAr: 'الفروع' },
  { value: 'Payroll', labelEn: 'Payroll & WPS', labelAr: 'الرواتب ومدد' },
];

const ACTION_OPTIONS = [
  { value: 'ALL', labelEn: 'All Actions', labelAr: 'كل العمليات' },
  { value: 'AUTH_', labelEn: 'Authentication (AUTH_*)', labelAr: 'عمليات المصادقة' },
  { value: 'EMPLOYEE_', labelEn: 'Employee Lifecycle (EMPLOYEE_*)', labelAr: 'إدارة الموظفين' },
  { value: 'EMPLOYMENT_', labelEn: 'Career & Salary (EMPLOYMENT_*)', labelAr: 'الترقيات والرواتب' },
  { value: 'ATTENDANCE_', labelEn: 'Attendance (ATTENDANCE_*)', labelAr: 'سجلات الحضور' },
  { value: 'LEAVE_', labelEn: 'Leaves (LEAVE_*)', labelAr: 'الإجازات' },
  { value: 'BRANCH_', labelEn: 'Branches (BRANCH_*)', labelAr: 'الفروع' },
  { value: 'PAYROLL_', labelEn: 'Payroll (PAYROLL_*)', labelAr: 'الرواتب' },
];

// --- Design A+C compact pills: one distinct colour per value ---
function compactPill(label: string, colorClassName: string, title?: string) {
  return (
    <span
      title={title ?? label}
      className={cn(
        'inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold',
        colorClassName,
      )}
    >
      <span className="truncate">{label}</span>
    </span>
  );
}

/**
 * Action pill colour: danger/success outcomes keep their semantic colour,
 * everything else is coloured by action family so families scan apart.
 */
function actionPillClassName(action: string): string {
  if (
    action.includes('FAILED') ||
    action.includes('LOCKED') ||
    action.includes('REJECTED') ||
    action.includes('DEACTIVATED') ||
    action.includes('FORBIDDEN') ||
    action.includes('REUSE')
  ) {
    return 'bg-rose-500/15 text-rose-700 dark:text-rose-300';
  }
  if (
    action.includes('CREATED') ||
    action.includes('APPROVED') ||
    action.includes('ACCEPTED') ||
    action.includes('REACTIVATED') ||
    action.includes('SUCCESS')
  ) {
    return 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300';
  }
  if (action.startsWith('AUTH_')) return 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300';
  if (action.startsWith('EMPLOYEE_')) return 'bg-sky-500/15 text-sky-700 dark:text-sky-300';
  if (action.startsWith('EMPLOYMENT_')) return 'bg-violet-500/15 text-violet-700 dark:text-violet-300';
  if (action.startsWith('ATTENDANCE_')) return 'bg-teal-500/15 text-teal-800 dark:text-teal-300';
  if (action.startsWith('LEAVE_')) return 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-300';
  if (action.startsWith('BRANCH_')) return 'bg-orange-500/15 text-orange-800 dark:text-orange-300';
  if (action.startsWith('PAYROLL_')) return 'bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300';
  return 'bg-amber-500/15 text-amber-800 dark:text-amber-300';
}

const RESOURCE_PRESENTATION: Record<
  string,
  { label: string; labelAr: string; colorClassName: string }
> = {
  User: {
    label: 'Employees',
    labelAr: 'الموظفون',
    colorClassName: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  },
  AuthSession: {
    label: 'Auth',
    labelAr: 'المصادقة',
    colorClassName: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300',
  },
  EmploymentChange: {
    label: 'Employment',
    labelAr: 'التغييرات الوظيفية',
    colorClassName: 'bg-violet-500/15 text-violet-700 dark:text-violet-300',
  },
  AttendanceRecord: {
    label: 'Attendance',
    labelAr: 'الحضور',
    colorClassName: 'bg-teal-500/15 text-teal-800 dark:text-teal-300',
  },
  LeaveRequest: {
    label: 'Leave',
    labelAr: 'الإجازات',
    colorClassName: 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-300',
  },
  Branch: {
    label: 'Branch',
    labelAr: 'الفروع',
    colorClassName: 'bg-orange-500/15 text-orange-800 dark:text-orange-300',
  },
  Payroll: {
    label: 'Payroll',
    labelAr: 'الرواتب',
    colorClassName: 'bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300',
  },
};

function resourcePill(resource: string, isArabic: boolean) {
  const presentation = RESOURCE_PRESENTATION[resource];
  if (!presentation) {
    return compactPill(formatEnumLabel(resource), 'bg-surface-subtle text-ink-secondary', resource);
  }
  return compactPill(
    isArabic ? presentation.labelAr : presentation.label,
    presentation.colorClassName,
    resource,
  );
}

function methodPillClassName(method: string): string {
  if (method === 'GET') return 'bg-sky-500/15 text-sky-700 dark:text-sky-300';
  if (method === 'POST') return 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300';
  if (method === 'PUT') return 'bg-amber-500/15 text-amber-800 dark:text-amber-300';
  if (method === 'PATCH') return 'bg-violet-500/15 text-violet-700 dark:text-violet-300';
  if (method === 'DELETE') return 'bg-rose-500/15 text-rose-700 dark:text-rose-300';
  return 'bg-slate-500/15 text-slate-700 dark:text-slate-300';
}

function statusCodePillClassName(statusCode: number): string {
  if (statusCode >= 500) return 'bg-rose-500/15 text-rose-700 dark:text-rose-300';
  if (statusCode >= 400) return 'bg-amber-500/15 text-amber-800 dark:text-amber-300';
  if (statusCode >= 300) return 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-300';
  return 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300';
}

/** Compact local date + time for dense rows; drawers show the full value. */
function formatCompactDateTime(value: string, isArabic: boolean): string {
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
}

type PageToken = number | 'ellipsis-start' | 'ellipsis-end';

function getVisiblePages(current: number, total: number): PageToken[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: PageToken[] = [1];
  const windowStart = Math.max(2, current - 1);
  const windowEnd = Math.min(total - 1, current + 1);

  if (windowStart > 3) {
    pages.push('ellipsis-start');
  } else if (windowStart === 3) {
    pages.push(2);
  }

  for (let p = windowStart; p <= windowEnd; p += 1) {
    pages.push(p);
  }

  if (windowEnd < total - 2) {
    pages.push('ellipsis-end');
  } else if (windowEnd === total - 2) {
    pages.push(total - 1);
  }

  pages.push(total);
  return pages;
}

export const AuditLogsView: React.FC<AuditLogsViewProps> = ({ isArabic }) => {
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [resource, setResource] = useState('ALL');
  const [action, setAction] = useState('ALL');
  const [data, setData] = useState<PaginatedAuditLogs | null>(null);
  const [httpLogs, setHttpLogs] = useState<HttpRequestLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedLog, setSelectedLog] = useState<AuditLogItem | null>(null);
  const [selectedHttp, setSelectedHttp] = useState<HttpRequestLogItem | null>(null);
  const [copiedJson, setCopiedJson] = useState(false);
  const loadSeqRef = useRef(0);

  const loadPage = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const [response, httpItems] = await Promise.all([
        fetchAuditLogs({
          page,
          pageSize: 50,
          search,
          resource,
          action,
        }),
        fetchHttpRequestLogs(50).catch(() => []),
      ]);
      if (loadSeqRef.current !== seq) return;
      setData(response);
      setHttpLogs(httpItems);
    } catch (err) {
      if (loadSeqRef.current !== seq) return;
      setError(
        err instanceof ApiError
          ? err.message
          : isArabic
            ? 'تعذر تحميل سجلات النظام.'
            : 'Unable to load system audit logs.',
      );
    } finally {
      if (loadSeqRef.current === seq) {
        setLoading(false);
      }
    }
  }, [page, search, resource, action, isArabic]);

  useEffect(() => {
    void loadPage();
  }, [loadPage]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  };

  const totalPages = Math.max(1, data?.totalPages ?? 1);
  const visiblePages = getVisiblePages(page, totalPages);

  const handleCopyJson = async () => {
    if (!selectedLog) return;
    const text = JSON.stringify(selectedLog.detailsJson ?? {}, null, 2);
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedJson(true);
      window.setTimeout(() => setCopiedJson(false), 2000);
    } catch {
      setCopiedJson(false);
    }
  };

  const systemActorLabel = isArabic ? 'النظام / غير مصادق' : 'System / Unauthenticated';

  // Design A+C: row click opens the read-only detail drawer.
  const openLog = (item: AuditLogItem) => {
    setCopiedJson(false);
    setSelectedLog(item);
  };

  const auditColumns = useMemo<ColumnDef<AuditLogItem>[]>(
    () => [
      {
        id: 'actor',
        accessorFn: (row) => row.actor?.name ?? systemActorLabel,
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'المنفذ' : 'Actor'} />
        ),
        meta: { label: isArabic ? 'المنفذ' : 'Actor' },
        cell: ({ row }) => {
          const item = row.original;
          const actorName = item.actor?.name ?? systemActorLabel;
          return (
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar name={actorName} size="md" />
              <div className="flex flex-col min-w-0">
                <span className="font-semibold text-ink-primary truncate">
                  {actorName}
                </span>
                <span className="text-[11px] text-ink-muted tabular-nums truncate">
                  {item.actor
                    ? `${item.actor.employeeId} · ${formatEnumLabel(item.actor.role)}`
                    : systemActorLabel}
                </span>
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'action',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'العملية' : 'Action'}
          />
        ),
        meta: {
          label: isArabic ? 'العملية' : 'Action',
          cellClassName: 'max-w-[220px]',
        },
        cell: ({ row }) =>
          compactPill(row.original.action, actionPillClassName(row.original.action)),
      },
      {
        accessorKey: 'resource',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'المورد' : 'Resource'}
          />
        ),
        meta: { label: isArabic ? 'المورد' : 'Resource' },
        cell: ({ row }) => resourcePill(row.original.resource, isArabic),
      },
      {
        accessorKey: 'createdAt',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'التوقيت' : 'Timestamp'}
          />
        ),
        meta: {
          label: isArabic ? 'التوقيت' : 'Timestamp',
          cellClassName: 'whitespace-nowrap text-ink-secondary tabular-nums',
        },
        cell: ({ row }) => (
          <span
            title={new Date(row.original.createdAt).toLocaleString(
              isArabic ? 'ar-SA' : 'en-SA',
            )}
          >
            {formatCompactDateTime(row.original.createdAt, isArabic)}
          </span>
        ),
      },
      {
        accessorKey: 'ipAddress',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'عنوان IP' : 'IP Address'}
          />
        ),
        meta: {
          label: isArabic ? 'عنوان IP' : 'IP Address',
          cellClassName: 'max-w-[140px] font-mono tabular-nums text-xs text-ink-secondary',
        },
        cell: ({ row }) => (
          <span className="block truncate" title={row.original.ipAddress || undefined}>
            {row.original.ipAddress || '—'}
          </span>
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
    [isArabic, systemActorLabel],
  );

  const httpColumns = useMemo<ColumnDef<HttpRequestLogItem>[]>(
    () => [
      {
        accessorKey: 'method',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'الطريقة' : 'Method'}
          />
        ),
        meta: { label: isArabic ? 'الطريقة' : 'Method' },
        cell: ({ row }) =>
          compactPill(row.original.method, methodPillClassName(row.original.method)),
      },
      {
        accessorKey: 'path',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'المسار' : 'Path'} />
        ),
        meta: {
          label: isArabic ? 'المسار' : 'Path',
          cellClassName: 'max-w-[320px] text-ink-primary font-mono text-xs',
        },
        cell: ({ row }) => (
          <span className="block truncate" title={row.original.path}>
            {row.original.path}
          </span>
        ),
      },
      {
        accessorKey: 'statusCode',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'الحالة' : 'Status'} />
        ),
        meta: { label: isArabic ? 'الحالة' : 'Status' },
        cell: ({ row }) =>
          compactPill(
            String(row.original.statusCode),
            statusCodePillClassName(row.original.statusCode),
          ),
      },
      {
        accessorKey: 'durationMs',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'الزمن' : 'Latency'}
          />
        ),
        meta: {
          label: isArabic ? 'الزمن' : 'Latency',
          cellClassName: 'text-ink-secondary tabular-nums whitespace-nowrap',
        },
        cell: ({ row }) => `${row.original.durationMs}ms`,
      },
      {
        accessorKey: 'timestamp',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'الوقت' : 'Time'} />
        ),
        meta: {
          label: isArabic ? 'الوقت' : 'Time',
          cellClassName: 'text-ink-secondary whitespace-nowrap tabular-nums',
        },
        cell: ({ row }) => formatCompactDateTime(row.original.timestamp, isArabic),
      },
      {
        accessorKey: 'requestId',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'معرف الطلب' : 'Request ID'}
          />
        ),
        meta: {
          label: isArabic ? 'معرف الطلب' : 'Request ID',
          cellClassName: 'text-ink-muted font-mono tabular-nums text-xs',
        },
        cell: ({ row }) => (
          <span title={row.original.requestId}>{row.original.requestId.slice(0, 8)}</span>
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
      <PageHeader
        title={isArabic ? 'سجل التدقيق والعمليات الأمنية' : 'System & Security Audit Trail'}
        subtitle={
          isArabic
            ? 'يتم إرسال 50 سجلاً لكل صفحة (بحد أقصى 20 صفحة نشطة) عند الطلب لكل صفحة'
            : 'Paginated on-demand delivery: 50 logs per page across up to 20 pages (1,000 recent events)'
        }
        badge={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="neutral" className="tabular-nums">
              {isArabic ? 'الإجمالي:' : 'Total:'} {data?.total ?? 0}
            </Badge>
            <Badge tone="brand" className="tabular-nums">
              {isArabic ? 'الصفحة:' : 'Page:'} {data?.page ?? page} / {totalPages}
            </Badge>
          </div>
        }
        actions={
          <Button
            variant="navy"
            size="sm"
            loading={loading}
            onClick={() => void loadPage()}
          >
            {!loading && <RefreshCw size={14} aria-hidden="true" />}
            <span>{isArabic ? 'تحديث الصفحة' : 'Refresh Page'}</span>
          </Button>
        }
      />

      {/* Filters Toolbar */}
      <Card padding="sm">
        <form onSubmit={handleSearchSubmit} className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="md:col-span-2 flex items-center gap-2">
            <div className="relative flex-1">
              <Search
                size={15}
                className="absolute top-1/2 -translate-y-1/2 start-3 text-ink-muted pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                aria-label={isArabic ? 'بحث في سجلات التدقيق' : 'Search audit logs'}
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={
                  isArabic
                    ? 'ابحث بالعملية، الموظف، البريد، أو عنوان IP...'
                    : 'Search by action, actor name/email/ID, resource, or IP...'
                }
                className={cn(inputClassName, 'ps-9 pe-3')}
              />
            </div>
            <Button type="submit" variant="primary" size="md" className="shrink-0">
              {isArabic ? 'بحث' : 'Search'}
            </Button>
          </div>

          <Select
            aria-label={isArabic ? 'تصفية حسب المورد' : 'Filter by resource'}
            value={resource}
            onChange={(e) => {
              setPage(1);
              setResource(e.target.value);
            }}
            className="w-full"
          >
            {RESOURCE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {isArabic ? opt.labelAr : opt.labelEn}
              </option>
            ))}
          </Select>

          <Select
            aria-label={isArabic ? 'تصفية حسب العملية' : 'Filter by action'}
            value={action}
            onChange={(e) => {
              setPage(1);
              setAction(e.target.value);
            }}
            className="w-full"
          >
            {ACTION_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {isArabic ? opt.labelAr : opt.labelEn}
              </option>
            ))}
          </Select>
        </form>
      </Card>

      {error && <StateNotice tone="error">{error}</StateNotice>}

      {/* Logs Container: Mobile Cards (< md) + Structured Desktop Table (>= md) */}
      <Card className="overflow-hidden">
        {/* Mobile Log Cards (< md) */}
        <div className="md:hidden divide-y divide-line">
          {loading ? (
            <div className="py-12 px-4 text-center text-xs text-ink-muted font-semibold">
              {isArabic
                ? `جاري تحميل الصفحة ${page} (50 سجلاً)...`
                : `Loading page ${page} (up to 50 audit logs)...`}
            </div>
          ) : !data || data.items.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon={<ShieldAlert size={20} />}
                title={
                  isArabic
                    ? 'لا توجد سجلات مطابقة لمعايير البحث.'
                    : 'No audit log entries match the current filters.'
                }
              />
            </div>
          ) : (
            data.items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => openLog(item)}
                aria-label={
                  isArabic
                    ? `فتح تفاصيل سجل ${formatEnumLabel(item.action)}`
                    : `Open audit details for ${formatEnumLabel(item.action)}`
                }
                className={cn(
                  'flex w-full items-center gap-2.5 px-4 py-2.5 text-start transition-colors hover:bg-surface-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400',
                  selectedLog?.id === item.id && 'bg-brand-50/70 dark:bg-brand-400/10',
                )}
              >
                <Avatar name={item.actor?.name ?? systemActorLabel} size="md" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-semibold text-ink-primary">
                      {item.actor?.name ?? systemActorLabel}
                    </span>
                    <span className="shrink-0">{resourcePill(item.resource, isArabic)}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-[11px] text-ink-muted tabular-nums">
                    {item.actor ? `${item.actor.employeeId} · ${formatEnumLabel(item.actor.role)} · ` : ''}
                    {formatCompactDateTime(item.createdAt, isArabic)}
                    {item.ipAddress ? ` · ${item.ipAddress}` : ''}
                  </span>
                  <span className="mt-1 block max-w-full">
                    {compactPill(formatEnumLabel(item.action), actionPillClassName(item.action), item.action)}
                  </span>
                </span>
                <ChevronRight
                  size={16}
                  aria-hidden="true"
                  className="shrink-0 text-ink-muted rtl:rotate-180"
                />
              </button>
            ))
          )}
        </div>

        {/* Structured Desktop Table (>= md) */}
        <DataTable
          columns={auditColumns}
          data={data?.items ?? []}
          getRowId={(item) => item.id}
          loading={loading}
          loadingMessage={
            isArabic
              ? `جاري تحميل الصفحة ${page} (50 سجلاً)...`
              : `Loading page ${page} (up to 50 audit logs)...`
          }
          emptyState={
            <EmptyState
              icon={<ShieldAlert size={20} />}
              title={
                isArabic
                  ? 'لا توجد سجلات مطابقة لمعايير البحث.'
                  : 'No audit log entries match the current filters.'
              }
            />
          }
          enableColumnVisibility
          isArabic={isArabic}
          containerClassName="hidden md:block p-3"
          tableClassName={cn(compactTableClassName, 'min-w-[780px] text-xs')}
          onRowClick={openLog}
          rowClassName={(item) =>
            selectedLog?.id === item.id ? 'bg-brand-50/70 dark:bg-brand-400/10' : ''
          }
        />

        {/* Windowed Ellipsis Paginator Footer */}
        <div className="px-4 py-3 border-t border-line bg-surface-subtle/60 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="text-xs text-ink-secondary font-medium text-center sm:text-start tabular-nums">
            {isArabic
              ? `عرض ${data?.items.length ?? 0} سجل في الصفحة ${page} من أصل ${totalPages} صفحات متاحة (50 سجل لكل طلب)`
              : `Showing ${data?.items.length ?? 0} logs on page ${page} of ${totalPages} (50 logs fetched per page request, max 20 pages)`}
          </div>

          <nav
            aria-label={isArabic ? 'ترقيم صفحات سجل التدقيق' : 'Audit logs pagination'}
            className="flex flex-wrap items-center justify-center gap-1"
          >
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              aria-label={isArabic ? 'الصفحة السابقة' : 'Previous page'}
              title={isArabic ? 'الصفحة السابقة' : 'Previous Page'}
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-line bg-surface-card text-ink-secondary disabled:opacity-40 hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400 cursor-pointer disabled:cursor-not-allowed"
            >
              <ChevronLeft size={15} className="rtl:rotate-180" aria-hidden="true" />
            </button>

            {visiblePages.map((token) =>
              typeof token === 'number' ? (
                <button
                  key={token}
                  type="button"
                  disabled={loading}
                  aria-current={token === page ? 'page' : undefined}
                  onClick={() => setPage(token)}
                  className={cn(
                    'min-h-[36px] min-w-[36px] px-2.5 rounded-lg text-xs font-semibold tabular-nums transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400 disabled:cursor-not-allowed',
                    token === page
                      ? 'bg-brand-600 text-white shadow-sm dark:bg-brand-400 dark:text-[#041122]'
                      : 'bg-surface-card border border-line text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary',
                  )}
                >
                  {token}
                </button>
              ) : (
                <span
                  key={token}
                  aria-hidden="true"
                  className="min-h-[36px] px-1.5 inline-flex items-center justify-center text-xs text-ink-muted"
                >
                  …
                </span>
              ),
            )}

            <button
              type="button"
              disabled={page >= totalPages || loading}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              aria-label={isArabic ? 'الصفحة التالية' : 'Next page'}
              title={isArabic ? 'الصفحة التالية' : 'Next Page'}
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-line bg-surface-card text-ink-secondary disabled:opacity-40 hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400 cursor-pointer disabled:cursor-not-allowed"
            >
              <ChevronRight size={15} className="rtl:rotate-180" aria-hidden="true" />
            </button>
          </nav>
        </div>
      </Card>

      {/* Live HTTP API Request Logs Section */}
      {httpLogs.length > 0 && (
        <Card>
          <CardHeader
            title={
              isArabic
                ? 'سجل طلبات واجهة البرمجة الحية (HTTP API Logs)'
                : 'Live HTTP API Request Stream (/api/v1/audit-logs/http)'
            }
            action={
              <Badge tone="neutral" className="font-mono tabular-nums">
                {Math.min(httpLogs.length, 20)} / {httpLogs.length}{' '}
                {isArabic ? 'طلب حديث' : 'recent requests'}
              </Badge>
            }
          />
          <CardContent>
            {/* Mobile HTTP Cards (< md) */}
            <div className="md:hidden divide-y divide-line/80">
              {httpLogs.slice(0, 20).map((item) => (
                <button
                  key={`mobile-http-${item.requestId}-${item.timestamp}`}
                  type="button"
                  onClick={() => setSelectedHttp(item)}
                  aria-label={
                    isArabic
                      ? `فتح تفاصيل طلب ${item.method} ${item.path}`
                      : `Open request details for ${item.method} ${item.path}`
                  }
                  className={cn(
                    'flex w-full items-center gap-2.5 px-1 py-2.5 text-start transition-colors hover:bg-surface-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400',
                    selectedHttp?.requestId === item.requestId &&
                      selectedHttp?.timestamp === item.timestamp &&
                      'bg-brand-50/70 dark:bg-brand-400/10',
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      {compactPill(item.method, methodPillClassName(item.method))}
                      {compactPill(
                        String(item.statusCode),
                        statusCodePillClassName(item.statusCode),
                      )}
                      <span className="truncate font-mono text-xs text-ink-primary">
                        {item.path}
                      </span>
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-ink-muted tabular-nums">
                      {formatCompactDateTime(item.timestamp, isArabic)} · {item.durationMs}ms ·{' '}
                      {item.requestId.slice(0, 8)}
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

            {/* Desktop HTTP Table (>= md) */}
            <DataTable
              columns={httpColumns}
              data={httpLogs}
              getRowId={(item, idx) => `${item.requestId}-${item.timestamp}-${idx}`}
              pageSize={20}
              isArabic={isArabic}
              containerClassName="hidden md:block"
              tableClassName={cn(compactTableClassName, 'min-w-[760px] text-xs tabular-nums')}
              onRowClick={(item) => setSelectedHttp(item)}
              rowClassName={(item) =>
                selectedHttp?.requestId === item.requestId &&
                selectedHttp?.timestamp === item.timestamp
                  ? 'bg-brand-50/70 dark:bg-brand-400/10'
                  : ''
              }
            />
          </CardContent>
        </Card>
      )}

      {/* Audit detail drawer (Design C): read-only actor/action/entity/metadata */}
      {selectedLog && (
        <DetailDrawer
          open={true}
          onClose={() => {
            setSelectedLog(null);
            setCopiedJson(false);
          }}
          closeLabel={isArabic ? 'إغلاق' : 'Close'}
          title={
            <span className="flex items-center gap-3">
              <Avatar name={selectedLog.actor?.name ?? systemActorLabel} size="lg" />
              <span className="min-w-0">
                <span className="block truncate">
                  {selectedLog.actor?.name ?? systemActorLabel}
                </span>
                <span className="block text-xs font-medium text-ink-muted tabular-nums">
                  {selectedLog.actor
                    ? `${selectedLog.actor.employeeId} · ${formatEnumLabel(selectedLog.actor.role)}`
                    : systemActorLabel}
                </span>
              </span>
            </span>
          }
          subtitle={isArabic ? 'تفاصيل سجل التدقيق' : 'Audit Event Payload'}
          footer={
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="md"
                className="flex-1 min-w-[120px] font-semibold"
                onClick={() => void handleCopyJson()}
              >
                {copiedJson ? (
                  <>
                    <Check size={14} className="text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    <span>{isArabic ? 'تم النسخ' : 'Copied'}</span>
                  </>
                ) : (
                  <>
                    <Copy size={14} aria-hidden="true" />
                    <span>{isArabic ? 'نسخ JSON' : 'Copy JSON'}</span>
                  </>
                )}
              </Button>
              <Button
                variant="navy"
                size="md"
                className="flex-1 min-w-[110px] font-semibold"
                onClick={() => {
                  setSelectedLog(null);
                  setCopiedJson(false);
                }}
              >
                {isArabic ? 'إغلاق' : 'Close'}
              </Button>
            </div>
          }
        >
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              {compactPill(formatEnumLabel(selectedLog.action), actionPillClassName(selectedLog.action), selectedLog.action)}
              {resourcePill(selectedLog.resource, isArabic)}
            </div>

            <DetailFieldGrid>
              <DetailField label={isArabic ? 'المورد' : 'Resource'}>
                <span className="font-semibold" title={selectedLog.resource}>{formatEnumLabel(selectedLog.resource)}</span>
              </DetailField>
              <DetailField label={isArabic ? 'التوقيت' : 'Timestamp'}>
                <span className="tabular-nums">
                  {new Date(selectedLog.createdAt).toLocaleString(
                    isArabic ? 'ar-SA' : 'en-SA',
                    { dateStyle: 'medium', timeStyle: 'medium' },
                  )}
                </span>
              </DetailField>
              <DetailField label={isArabic ? 'المنفذ' : 'Actor'}>
                {selectedLog.actor
                  ? `${selectedLog.actor.name} (${selectedLog.actor.employeeId})`
                  : systemActorLabel}
              </DetailField>
              <DetailField label={isArabic ? 'عنوان IP' : 'IP Address'}>
                <span className="font-mono tabular-nums">
                  {selectedLog.ipAddress || '—'}
                </span>
              </DetailField>
              {selectedLog.actor?.email && (
                <DetailField label={isArabic ? 'البريد الإلكتروني' : 'Email'}>
                  <span className="break-all">{selectedLog.actor.email}</span>
                </DetailField>
              )}
              {selectedLog.actor?.department && (
                <DetailField label={isArabic ? 'القسم' : 'Department'}>
                  {selectedLog.actor.department}
                </DetailField>
              )}
            </DetailFieldGrid>

            <DetailField label={isArabic ? 'معرف الحدث' : 'Event ID'}>
              <span className="break-all font-mono text-xs tabular-nums">
                {selectedLog.id}
              </span>
            </DetailField>

            <DetailField label={isArabic ? 'تفاصيل الحدث (JSON)' : 'Event Metadata (JSON)'}>
              <pre className="max-h-72 overflow-x-auto rounded-xl border border-line bg-brand-navyDark p-3.5 font-mono text-xs text-emerald-300">
                {JSON.stringify(selectedLog.detailsJson ?? {}, null, 2)}
              </pre>
            </DetailField>
          </div>
        </DetailDrawer>
      )}

      {/* HTTP request detail drawer (Design C): read-only */}
      {selectedHttp && (
        <DetailDrawer
          open={true}
          onClose={() => setSelectedHttp(null)}
          closeLabel={isArabic ? 'إغلاق' : 'Close'}
          title={
            <span className="flex flex-wrap items-center gap-2">
              {compactPill(selectedHttp.method, methodPillClassName(selectedHttp.method))}
              {compactPill(
                String(selectedHttp.statusCode),
                statusCodePillClassName(selectedHttp.statusCode),
              )}
              <span className="min-w-0 truncate font-mono text-sm">{selectedHttp.path}</span>
            </span>
          }
          subtitle={isArabic ? 'تفاصيل طلب واجهة البرمجة' : 'HTTP Request Details'}
          footer={
            <Button
              variant="navy"
              size="md"
              className="w-full font-semibold"
              onClick={() => setSelectedHttp(null)}
            >
              {isArabic ? 'إغلاق' : 'Close'}
            </Button>
          }
        >
          <div className="space-y-5">
            <DetailField label={isArabic ? 'المسار' : 'Path'}>
              <span className="break-all font-mono text-xs">{selectedHttp.path}</span>
            </DetailField>
            <DetailFieldGrid>
              <DetailField label={isArabic ? 'الطريقة' : 'Method'}>
                {selectedHttp.method}
              </DetailField>
              <DetailField label={isArabic ? 'الحالة' : 'Status'}>
                <span className="tabular-nums">{selectedHttp.statusCode}</span>
              </DetailField>
              <DetailField label={isArabic ? 'الزمن' : 'Latency'}>
                <span className="tabular-nums">{selectedHttp.durationMs}ms</span>
              </DetailField>
              <DetailField label={isArabic ? 'الوقت' : 'Time'}>
                <span className="tabular-nums">
                  {new Date(selectedHttp.timestamp).toLocaleString(
                    isArabic ? 'ar-SA' : 'en-SA',
                    { dateStyle: 'medium', timeStyle: 'medium' },
                  )}
                </span>
              </DetailField>
              <DetailField label={isArabic ? 'عنوان IP للعميل' : 'Client IP'}>
                <span className="font-mono tabular-nums">
                  {selectedHttp.clientIp || '—'}
                </span>
              </DetailField>
              <DetailField label={isArabic ? 'معرف الطلب' : 'Request ID'}>
                <span className="break-all font-mono text-xs tabular-nums">
                  {selectedHttp.requestId}
                </span>
              </DetailField>
            </DetailFieldGrid>
          </div>
        </DetailDrawer>
      )}
    </div>
  );
};
