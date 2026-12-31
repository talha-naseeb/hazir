import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import {
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  KeyRound,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  UserCheck,
  Users,
  UserX,
} from 'lucide-react';
import type { AdminBranch, AdminEmployee } from '../data/mockAdminData';
import { fetchEmployees, getEmployeePendingApprovals, resetEmployeePassword } from '../api/employeesApi';
import type { EmployeeListQuery } from '../api/employeesApi';
import { mapEmployee } from '../api/client';
import { employeeStatusLabel } from '../services/employeeForm';
import { EmployeeFormDrawer } from './EmployeeFormDrawer';
import { EmploymentChangeDrawer } from './EmploymentChangeDrawer';
import { DeactivateEmployeeDialog } from './DeactivateEmployeeDialog';
import { useToast } from './ui/ToastProvider';
import { TemporaryPasswordModal } from './TemporaryPasswordModal';
import {
  addChecklistTask,
  ChecklistTask,
  getEmployeeChecklist,
  toggleChecklistTask,
} from '../api/copilotApi';
import { PageHeader } from './ui/PageHeader';
import { Card } from './ui/Card';
import { Button } from './ui/Button';
import { Badge } from './ui/Badge';
import { ModalShell } from './ui/ModalShell';
import { EmptyState, StateNotice } from './ui/StateNotice';
import { DataTable, compactTableClassName } from './ui/DataTable';
import { Avatar } from './ui/Avatar';
import { DetailDrawer } from './ui/DetailDrawer';
import { inputClassName, Select } from './ui/FormControls';
import { cn } from './ui/cn';

interface EmployeesViewProps {
  isArabic: boolean;
  branches: AdminBranch[];
  managers: AdminEmployee[];
  onChanged: () => Promise<void>;
}

interface QueryState {
  search: string;
  department: string;
  branchId: string;
  status: 'ACTIVE' | 'INACTIVE' | 'ALL';
  sort: 'employeeId' | 'name' | 'department' | 'status';
  direction: 'asc' | 'desc';
  page: number;
  pageSize: number;
}

type DrawerKind = 'create' | 'edit' | 'change' | 'deactivate' | 'profile' | null;

type TemporaryCredential = { name: string; password: string } | null;

const PAGE_SIZES = [10, 25, 50, 100];

export const EmployeesView: React.FC<EmployeesViewProps> = ({
  isArabic,
  branches,
  managers,
  onChanged,
}) => {
  const [query, setQuery] = useState<QueryState>({
    search: '',
    department: '',
    branchId: '',
    status: 'ACTIVE',
    sort: 'employeeId',
    direction: 'asc',
    page: 1,
    pageSize: 25,
  });
  const [searchInput, setSearchInput] = useState('');
  const [rows, setRows] = useState<AdminEmployee[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [selected, setSelected] = useState<AdminEmployee | null>(null);
  const [drawer, setDrawer] = useState<DrawerKind>(null);
  const [pendingRowId, setPendingRowId] = useState<string | null>(null);
  const pendingRowRef = useRef(false);
  const toast = useToast();
  const [togglingTaskId, setTogglingTaskId] = useState<string | null>(null);
  const togglingTaskRef = useRef<string | null>(null);
  const [temporaryPassword, setTemporaryPassword] = useState<TemporaryCredential>(null);
  const [pendingApprovals, setPendingApprovals] = useState<number | null>(null);
  const [checklistTarget, setChecklistTarget] = useState<AdminEmployee | null>(null);
  const [checklistTasks, setChecklistTasks] = useState<ChecklistTask[]>([]);
  const [checklistError, setChecklistError] = useState<string | null>(null);
  const [checklistLoading, setChecklistLoading] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskFlow, setNewTaskFlow] = useState<'ONBOARDING' | 'OFFBOARDING'>('ONBOARDING');
  const [addingChecklistTask, setAddingChecklistTask] = useState(false);
  // Guards against a slow count landing after the dialog closed or moved on.
  const pendingApprovalsRequest = useRef(0);
  const checklistRequestSeqRef = useRef(0);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = searchInput.trim();
      setQuery((current) =>
        current.search === next ? current : { ...current, search: next, page: 1 },
      );
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    let active = true;
    const params: EmployeeListQuery = {
      status: query.status,
      sort: query.sort,
      direction: query.direction,
      page: query.page,
      pageSize: query.pageSize,
    };
    if (query.search) params.search = query.search;
    if (query.department) params.department = query.department;
    if (query.branchId) params.branchId = query.branchId;

    setLoading(true);
    setError(null);
    fetchEmployees(params)
      .then((page) => {
        if (!active) return;
        setRows(page.items.map(mapEmployee));
        setTotal(page.total);
        const pages = Math.max(1, Math.ceil(page.total / page.pageSize));
        if (query.page > pages) {
          setQuery((current) => ({ ...current, page: pages }));
        }
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setRows([]);
        setTotal(0);
        setError(
          cause instanceof Error
            ? cause.message
            : isArabic
              ? 'تعذر تحميل قائمة الموظفين.'
              : 'Unable to load the employee list.',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [query, reloadToken, isArabic]);

  const refresh = useCallback(async () => {
    setReloadToken((token) => token + 1);
    try {
      await onChanged();
    } catch {
      // The shell surfaces portal load failures through its own banner.
    }
  }, [onChanged]);

  const updateQuery = (patch: Partial<QueryState>) => {
    setQuery((current) => ({ ...current, ...patch, page: 1 }));
  };

  const closeOverlay = () => {
    pendingApprovalsRequest.current += 1;
    setPendingApprovals(null);
    setDrawer(null);
    setSelected(null);
  };

  /**
   * Deactivation warns when the manager still owns approvals. The count is
   * advisory: a failed lookup leaves it unknown and never blocks the dialog.
   */
  const openStatusDialog = async (employee: AdminEmployee) => {
    const request = pendingApprovalsRequest.current + 1;
    pendingApprovalsRequest.current = request;
    setSelected(employee);
    setPendingApprovals(null);
    setDrawer('deactivate');
    if (employee.status === 'INACTIVE') return;

    try {
      const result = await getEmployeePendingApprovals(employee.id);
      if (request === pendingApprovalsRequest.current) {
        setPendingApprovals(result.pendingApprovals);
      }
    } catch {
      // The dialog still opens; the operator simply sees no count.
    }
  };

  const afterMutation = async () => {
    closeOverlay();
    await refresh();
  };

  const openChecklist = async (employee: AdminEmployee) => {
    const seq = ++checklistRequestSeqRef.current;
    setChecklistTarget(employee);
    setChecklistTasks([]);
    setNewTaskTitle('');
    setNewTaskFlow('ONBOARDING');
    setChecklistError(null);
    setChecklistLoading(true);
    setAddingChecklistTask(false);
    try {
      const tasks = await getEmployeeChecklist(employee.id);
      if (checklistRequestSeqRef.current !== seq) return;
      setChecklistTasks((prev) => {
        if (prev.length === 0) return tasks;
        const prevById = new Map(prev.map((t) => [t.id, t]));
        const serverIds = new Set(tasks.map((t) => t.id));
        return [
          ...tasks.map((t) => prevById.get(t.id) ?? t),
          ...prev.filter((t) => !serverIds.has(t.id)),
        ];
      });
    } catch (err: any) {
      if (checklistRequestSeqRef.current !== seq) return;
      setChecklistError(err?.message || 'Failed to load checklist.');
    } finally {
      if (checklistRequestSeqRef.current === seq) {
        setChecklistLoading(false);
      }
    }
  };

  const handleResetPassword = async (employee: AdminEmployee) => {
    if (pendingRowRef.current) return;
    pendingRowRef.current = true;
    setPendingRowId(employee.id);
    try {
      const result = await resetEmployeePassword(employee.id);
      setTemporaryPassword({ name: employee.name, password: result.temporaryPassword });
      toast.success(
        isArabic
          ? `تمت إعادة تعيين كلمة مرور ${employee.name}.`
          : `Password reset for ${employee.name}.`,
      );
      await refresh();
    } catch (cause) {
      toast.error(
        cause instanceof Error
          ? cause.message
          : isArabic
            ? 'تعذر إعادة تعيين كلمة المرور.'
            : 'Unable to reset the password.',
      );
    } finally {
      pendingRowRef.current = false;
      setPendingRowId(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / query.pageSize));
  const departments: string[] = [];
  rows.forEach((row) => {
    if (!departments.includes(row.department)) departments.push(row.department);
  });
  if (query.department && !departments.includes(query.department)) {
    departments.push(query.department);
  }
  departments.sort((left, right) => left.localeCompare(right));

  const isMutating = (employee: AdminEmployee) => pendingRowId === employee.id;

  const closeChecklist = useCallback(() => {
    checklistRequestSeqRef.current += 1;
    setChecklistTarget(null);
    setChecklistTasks([]);
    setNewTaskTitle('');
    setNewTaskFlow('ONBOARDING');
    setChecklistError(null);
    setChecklistLoading(false);
    setAddingChecklistTask(false);
  }, []);

  // Design A+C: one distinct soft colour per role/status (light + dark),
  // shared by the compact table, mobile rows and the detail drawer.
  const rolePillClass = (role: AdminEmployee['role']): string =>
    role === 'SUPER_ADMIN'
      ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300'
      : role === 'HR_ADMIN'
        ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
        : role === 'MANAGER'
          ? 'bg-teal-500/15 text-teal-800 dark:text-teal-300'
          : 'bg-slate-500/15 text-slate-700 dark:text-slate-300';

  const statusPillClass = (employee: AdminEmployee): string =>
    employee.status === 'ACTIVE'
      ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
      : employee.status === 'REMOTE'
        ? 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-300'
        : 'bg-rose-500/15 text-rose-700 dark:text-rose-300';

  const remotePillClass = (employee: AdminEmployee): string =>
    employee.isRemoteAllowed
      ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
      : 'bg-stone-500/15 text-stone-700 dark:text-stone-300';

  const renderServerSortHeader = useCallback(
    (field: QueryState['sort'], label: string) => {
      const active = query.sort === field;
      return (
        <button
          type="button"
          onClick={() =>
            setQuery((current) => ({
              ...current,
              sort: field,
              direction:
                current.sort === field && current.direction === 'asc' ? 'desc' : 'asc',
              page: 1,
            }))
          }
          className={cn(
            'inline-flex items-center gap-1.5 -ms-2 px-2 py-1 rounded-md text-[11px] font-semibold uppercase tracking-wider text-ink-muted hover:bg-surface-card/70 hover:text-ink-primary transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 dark:focus-visible:ring-brand-400',
            active && 'text-ink-primary',
          )}
        >
          <span>{label}</span>
          {active ? (
            query.direction === 'asc' ? (
              <ArrowUp
                size={13}
                className="shrink-0 text-brand-600 dark:text-brand-400"
                aria-hidden="true"
              />
            ) : (
              <ArrowDown
                size={13}
                className="shrink-0 text-brand-600 dark:text-brand-400"
                aria-hidden="true"
              />
            )
          ) : (
            <ArrowUpDown size={13} className="shrink-0 opacity-60" aria-hidden="true" />
          )}
        </button>
      );
    },
    [query.sort, query.direction],
  );

  // Design A+C: compact dense table, no row action buttons — row
  // click / Enter / Space opens the detail drawer, where every action
  // (edit, employment change, checklist, reset, deactivate) lives.
  const employeeColumns = useMemo<ColumnDef<AdminEmployee>[]>(
    () => [
      {
        id: 'employee',
        enableSorting: false,
        header: () => renderServerSortHeader('name', isArabic ? 'الموظف' : 'Employee'),
        meta: { label: isArabic ? 'الموظف' : 'Employee' },
        cell: ({ row }) => {
          const employee = row.original;
          return (
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar name={employee.name} size="md" />
              <div className="flex flex-col min-w-0">
                <span className="font-semibold text-ink-primary truncate">
                  {employee.name}
                </span>
                <span
                  className="text-[11px] text-ink-muted tabular-nums truncate"
                  title={`${employee.employeeId} · ${employee.email}`}
                >
                  {employee.employeeId} · {employee.email}
                </span>
              </div>
            </div>
          );
        },
      },
      {
        id: 'department',
        enableSorting: false,
        header: () => renderServerSortHeader('department', isArabic ? 'القسم' : 'Department'),
        meta: {
          label: isArabic ? 'القسم' : 'Department',
          cellClassName: 'max-w-[180px] font-medium text-ink-secondary',
        },
        cell: ({ row }) => (
          <span className="block truncate" title={row.original.department}>
            {row.original.department}
          </span>
        ),
      },
      {
        id: 'branchName',
        enableSorting: false,
        header: () => (isArabic ? 'الفرع' : 'Branch'),
        meta: {
          label: isArabic ? 'الفرع' : 'Branch',
          cellClassName: 'max-w-[180px] text-ink-secondary',
        },
        cell: ({ row }) => (
          <span className="block truncate" title={row.original.branchName}>
            {row.original.branchName}
          </span>
        ),
      },
      {
        id: 'role',
        enableSorting: false,
        header: () => (isArabic ? 'الصلاحية' : 'Role'),
        meta: { label: isArabic ? 'الصلاحية' : 'Role' },
        cell: ({ row }) => (
          <Badge className={`rounded-full font-semibold ${rolePillClass(row.original.role)}`}>
            {row.original.role}
          </Badge>
        ),
      },
      {
        id: 'status',
        enableSorting: false,
        header: () => renderServerSortHeader('status', isArabic ? 'الحالة' : 'Status'),
        meta: { label: isArabic ? 'الحالة' : 'Status' },
        cell: ({ row }) => (
          <Badge className={`rounded-full font-semibold ${statusPillClass(row.original)}`}>
            {employeeStatusLabel(row.original, isArabic)}
          </Badge>
        ),
      },
      {
        id: 'isRemoteAllowed',
        enableSorting: false,
        header: () => (isArabic ? 'عن بُعد' : 'Remote'),
        meta: { label: isArabic ? 'عن بُعد' : 'Remote' },
        cell: ({ row }) => (
          <Badge className={`rounded-full font-semibold ${remotePillClass(row.original)}`}>
            {row.original.isRemoteAllowed
              ? isArabic
                ? 'مسموح'
                : 'Allowed'
              : isArabic
                ? 'غير مسموح'
                : 'Not allowed'}
          </Badge>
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
    // rolePillClass/statusPillClass/remotePillClass are pure per-render helpers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isArabic, renderServerSortHeader],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={isArabic ? 'إدارة الموظفين ودورة الحياة' : 'Employee management'}
        subtitle={
          isArabic
            ? 'بيانات حقيقية من الخادم مع ترقيم صفحات، تعديل الملف، وتغييرات التوظيف المسجلة.'
            : 'Server-paginated records with profile editing and audited lifecycle changes.'
        }
        actions={
          <Button
            variant="primary"
            size="md"
            onClick={() => {
              setSelected(null);
              setDrawer('create');
            }}
          >
            <Plus size={16} aria-hidden="true" />
            <span>{isArabic ? 'إضافة موظف' : 'Onboard employee'}</span>
          </Button>
        }
      />

      <Card padding="sm">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
          <div className="relative w-full xl:w-72 shrink-0">
            <Search
              size={16}
              aria-hidden="true"
              className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-ink-muted"
            />
            <input
              type="text"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder={
                isArabic ? 'ابحث بالاسم أو الرقم أو المسمى…' : 'Search name, ID, email or title…'
              }
              aria-label={isArabic ? 'البحث في الموظفين' : 'Search employees'}
              className={cn(inputClassName, 'ps-9')}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2 flex-1">
            <Select
              value={query.department}
              onChange={(event) => updateQuery({ department: event.target.value })}
              aria-label={isArabic ? 'تصفية حسب القسم' : 'Filter by department'}
              className="w-full"
            >
              <option value="">{isArabic ? 'جميع الأقسام' : 'All departments'}</option>
              {departments.map((department) => (
                <option key={department} value={department}>
                  {department}
                </option>
              ))}
            </Select>

            <Select
              value={query.branchId}
              onChange={(event) => updateQuery({ branchId: event.target.value })}
              aria-label={isArabic ? 'تصفية حسب الفرع' : 'Filter by branch'}
              className="w-full"
            >
              <option value="">{isArabic ? 'جميع الفروع' : 'All branches'}</option>
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {isArabic ? branch.nameAr : branch.name}
                </option>
              ))}
            </Select>

            <Select
              value={query.status}
              onChange={(event) =>
                updateQuery({ status: event.target.value as QueryState['status'] })
              }
              aria-label={isArabic ? 'تصفية حسب الحالة' : 'Filter by status'}
              className="w-full"
            >
              <option value="ACTIVE">{isArabic ? 'النشطون' : 'Active'}</option>
              <option value="INACTIVE">{isArabic ? 'غير النشطين' : 'Inactive'}</option>
              <option value="ALL">{isArabic ? 'جميع الحالات' : 'All statuses'}</option>
            </Select>

            <Select
              value={query.sort}
              onChange={(event) =>
                updateQuery({ sort: event.target.value as QueryState['sort'] })
              }
              aria-label={isArabic ? 'ترتيب حسب' : 'Sort by'}
              className="w-full"
            >
              <option value="employeeId">{isArabic ? 'الرقم الوظيفي' : 'Employee ID'}</option>
              <option value="name">{isArabic ? 'الاسم' : 'Name'}</option>
              <option value="department">{isArabic ? 'القسم' : 'Department'}</option>
              <option value="status">{isArabic ? 'الحالة' : 'Status'}</option>
            </Select>

            <Select
              value={query.direction}
              onChange={(event) =>
                updateQuery({ direction: event.target.value as QueryState['direction'] })
              }
              aria-label={isArabic ? 'اتجاه الترتيب' : 'Sort direction'}
              className="w-full"
            >
              <option value="asc">{isArabic ? 'تصاعدي' : 'Ascending'}</option>
              <option value="desc">{isArabic ? 'تنازلي' : 'Descending'}</option>
            </Select>

            <Select
              value={query.pageSize}
              onChange={(event) => updateQuery({ pageSize: Number(event.target.value) })}
              aria-label={isArabic ? 'عدد الصفوف لكل صفحة' : 'Rows per page'}
              className="w-full"
              triggerClassName="tabular-nums"
            >
              {PAGE_SIZES.map((size) => (
                <option key={size} value={size}>
                  {size} / {isArabic ? 'صفحة' : 'page'}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </Card>

      {error && (
        <StateNotice
          tone="error"
          action={
            <Button
              variant="outline"
              size="sm"
              loading={loading}
              onClick={() => setReloadToken((token) => token + 1)}
            >
              {!loading && <RefreshCw size={12} aria-hidden="true" />}
              <span>{isArabic ? 'إعادة المحاولة' : 'Retry'}</span>
            </Button>
          }
        >
          {error}
        </StateNotice>
      )}

      <Card className="p-4 sm:p-6">
        {/* Mobile compact rows (< md): tap opens the detail drawer */}
        <div
          className={cn(
            'md:hidden divide-y divide-line/80 transition-opacity',
            loading && rows.length > 0 && 'opacity-60',
          )}
        >
          {loading &&
            rows.length === 0 &&
            Array.from({ length: 3 }).map((_, index) => (
              <div
                key={`mobile-emp-skel-${index}`}
                className="h-14 rounded-xl bg-surface-subtle motion-safe:animate-pulse"
              />
            ))}

          {!loading && !error && rows.length === 0 && (
            <EmptyState
              icon={<Users size={20} aria-hidden="true" />}
              title={isArabic ? 'لا يوجد موظفون مطابقون' : 'No employees match these filters'}
              description={
                isArabic
                  ? 'جرّب مسح البحث أو تغيير الحالة.'
                  : 'Try clearing the search or changing the status filter.'
              }
            />
          )}

          {rows.map((employee) => (
            <button
              key={`mobile-emp-${employee.id}`}
              type="button"
              onClick={() => {
                setSelected(employee);
                setDrawer('profile');
              }}
              aria-label={
                isArabic
                  ? `فتح تفاصيل الموظف ${employee.name}`
                  : `Open employee details for ${employee.name}`
              }
              className={cn(
                'flex w-full items-center gap-2.5 px-1 py-2.5 text-start transition-colors hover:bg-surface-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400',
                drawer === 'profile' &&
                  selected?.id === employee.id &&
                  'bg-brand-50/70 dark:bg-brand-400/10',
              )}
            >
              <Avatar name={employee.name} size="md" />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span className="truncate text-sm font-semibold text-ink-primary">
                    {employee.name}
                  </span>
                  <Badge
                    className={`shrink-0 rounded-full font-semibold ${statusPillClass(employee)}`}
                  >
                    {employeeStatusLabel(employee, isArabic)}
                  </Badge>
                </span>
                <span className="mt-0.5 block truncate text-[11px] text-ink-muted tabular-nums">
                  {employee.employeeId} · {employee.department} · {employee.branchName}
                </span>
                <span className="mt-1 block">
                  <Badge className={`rounded-full font-semibold ${rolePillClass(employee.role)}`}>
                    {employee.role}
                  </Badge>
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
          columns={employeeColumns}
          data={rows}
          getRowId={(employee) => employee.id}
          loading={loading}
          skeletonRows={5}
          enableColumnVisibility
          isArabic={isArabic}
          containerClassName="hidden md:block"
          tableClassName={cn(compactTableClassName, 'min-w-[760px]')}
          onRowClick={(employee) => {
            setSelected(employee);
            setDrawer('profile');
          }}
          rowClassName={(employee) =>
            drawer === 'profile' && selected?.id === employee.id
              ? 'bg-brand-50/70 dark:bg-brand-400/10'
              : ''
          }
          emptyState={
            !error ? (
              <EmptyState
                icon={<Users size={20} aria-hidden="true" />}
                title={isArabic ? 'لا يوجد موظفون مطابقون' : 'No employees match these filters'}
                description={
                  isArabic
                    ? 'جرّب مسح البحث أو تغيير الحالة.'
                    : 'Try clearing the search or changing the status filter.'
                }
              />
            ) : undefined
          }
        />

        <div className="mt-4 flex flex-col items-center justify-between gap-3 border-t border-line pt-4 text-xs text-ink-secondary sm:flex-row">
          <span className="tabular-nums">
            {isArabic
              ? `${total} موظف • الصفحة ${query.page} من ${totalPages}`
              : `${total} employees • Page ${query.page} of ${totalPages}`}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setQuery((current) => ({ ...current, page: current.page - 1 }))}
              disabled={loading || query.page <= 1}
            >
              <ChevronLeft size={14} aria-hidden="true" className="rtl:rotate-180" />
              <span>{isArabic ? 'السابق' : 'Previous'}</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setQuery((current) => ({ ...current, page: current.page + 1 }))}
              disabled={loading || query.page >= totalPages}
            >
              <span>{isArabic ? 'التالي' : 'Next'}</span>
              <ChevronRight size={14} aria-hidden="true" className="rtl:rotate-180" />
            </Button>
          </div>
        </div>
      </Card>

      {drawer === 'create' && (
        <EmployeeFormDrawer
          mode="create"
          branches={branches}
          managers={managers}
          isArabic={isArabic}
          onClose={closeOverlay}
          onSaved={async (password, name) => {
            closeOverlay();
            if (password) {
              setTemporaryPassword({ name: name ?? 'New employee', password });
            }
            await refresh();
          }}
        />
      )}

      {drawer === 'profile' && selected && (
        <DetailDrawer
          open={true}
          onClose={closeOverlay}
          interactionSuspended={checklistTarget !== null || temporaryPassword !== null}
          closeLabel={isArabic ? 'إغلاق الملف' : 'Close profile'}
          title={
            <span className="flex items-center gap-3">
              <Avatar name={selected.name} size="lg" />
              <span className="min-w-0">
                <span className="block truncate">{selected.name}</span>
                <span className="block truncate text-xs font-medium text-ink-muted tabular-nums">
                  {selected.jobTitle} · {selected.employeeId}
                </span>
              </span>
            </span>
          }
          footer={
            /* Design C: every former row/menu action, solid + prominent.
               Handlers are exactly the ones the row menu / mobile card used. */
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                size="md"
                className="flex-1 min-w-[130px] font-semibold"
                onClick={() => setDrawer('edit')}
              >
                <Pencil size={14} aria-hidden="true" />
                {isArabic ? 'تعديل الملف' : 'Edit profile'}
              </Button>
              <Button
                variant="navy"
                size="md"
                className="flex-1 min-w-[150px] font-semibold"
                onClick={() => setDrawer('change')}
              >
                <ArrowRightLeft size={14} aria-hidden="true" />
                {isArabic ? 'تغيير التوظيف' : 'Employment change'}
              </Button>
              <Button
                variant="warning"
                size="md"
                className="flex-1 min-w-[130px] font-semibold"
                title={isArabic ? 'قائمة المهام' : 'Onboarding / Offboarding Checklist'}
                onClick={() => void openChecklist(selected)}
              >
                <ClipboardCheck size={14} aria-hidden="true" />
                {isArabic ? 'قائمة المهام' : 'Checklist'}
              </Button>
              <Button
                variant="warning"
                size="md"
                className="flex-1 min-w-[140px] font-semibold"
                title={isArabic ? 'إعادة تعيين كلمة المرور' : 'Reset password'}
                loading={isMutating(selected)}
                disabled={pendingRowId !== null}
                onClick={() => void handleResetPassword(selected)}
              >
                {!isMutating(selected) && <KeyRound size={14} aria-hidden="true" />}
                {isArabic ? 'إعادة تعيين كلمة المرور' : 'Reset password'}
              </Button>
              <Button
                variant={selected.status === 'INACTIVE' ? 'success' : 'danger'}
                size="md"
                className="flex-1 min-w-[130px] font-semibold"
                aria-label={
                  selected.status === 'INACTIVE'
                    ? isArabic
                      ? `إعادة تنشيط ${selected.name}`
                      : `Reactivate ${selected.name}`
                    : isArabic
                      ? `إلغاء تنشيط ${selected.name}`
                      : `Deactivate ${selected.name}`
                }
                onClick={() => void openStatusDialog(selected)}
              >
                {selected.status === 'INACTIVE' ? (
                  <UserCheck size={14} aria-hidden="true" />
                ) : (
                  <UserX size={14} aria-hidden="true" />
                )}
                {selected.status === 'INACTIVE'
                  ? isArabic
                    ? 'إعادة التنشيط'
                    : 'Reactivate'
                  : isArabic
                    ? 'إلغاء التنشيط'
                    : 'Deactivate'}
              </Button>
            </div>
          }
        >
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge className={`rounded-full font-semibold ${rolePillClass(selected.role)}`}>
                {selected.role}
              </Badge>
              <Badge className={`rounded-full font-semibold ${statusPillClass(selected)}`}>
                {employeeStatusLabel(selected, isArabic)}
              </Badge>
              <Badge className={`rounded-full font-semibold ${remotePillClass(selected)}`}>
                {selected.isRemoteAllowed
                  ? isArabic
                    ? 'العمل عن بُعد مسموح'
                    : 'Remote allowed'
                  : isArabic
                    ? 'العمل عن بُعد غير مسموح'
                    : 'Remote not allowed'}
              </Badge>
            </div>

            {(
              [
                {
                  title: isArabic ? 'بيانات العمل' : 'Work details',
                  rows: [
                    [isArabic ? 'الرقم الوظيفي' : 'Employee ID', selected.employeeId],
                    [isArabic ? 'البريد الإلكتروني' : 'Email', selected.email],
                    [isArabic ? 'الهاتف' : 'Phone', selected.phone],
                    [isArabic ? 'المسمى الوظيفي' : 'Job title', selected.jobTitle],
                    [isArabic ? 'القسم' : 'Department', selected.department],
                    [isArabic ? 'الفرع' : 'Branch', selected.branchName],
                    [
                      isArabic ? 'المدير المباشر' : 'Reporting manager',
                      selected.managerName ?? '—',
                    ],
                  ],
                },
                {
                  title: isArabic ? 'الهوية' : 'Identity',
                  rows: [
                    [
                      isArabic ? 'الجنسية' : 'Nationality',
                      selected.isSaudi
                        ? isArabic
                          ? 'سعودي'
                          : 'Saudi citizen'
                        : isArabic
                          ? 'غير سعودي'
                          : 'Non-Saudi',
                    ],
                    [
                      selected.isSaudi
                        ? isArabic
                          ? 'رقم الهوية الوطنية'
                          : 'National ID'
                        : isArabic
                          ? 'رقم الإقامة'
                          : 'Iqama number',
                      selected.nationalOrIqamaId,
                    ],
                  ],
                },
                {
                  title: isArabic ? 'الراتب (ر.س)' : 'Salary (SAR)',
                  rows: [
                    [
                      isArabic ? 'الراتب الأساسي' : 'Basic salary',
                      selected.basicSalarySar.toLocaleString(),
                    ],
                    [
                      isArabic ? 'بدل السكن' : 'Housing allowance',
                      selected.housingAllowanceSar.toLocaleString(),
                    ],
                    [
                      isArabic ? 'بدل النقل' : 'Transport allowance',
                      selected.transportAllowanceSar.toLocaleString(),
                    ],
                    [
                      isArabic ? 'خصم التأمينات (الموظف)' : 'GOSI deduction (employee)',
                      selected.gosiEmployeeDeductionSar.toLocaleString(),
                    ],
                    [
                      isArabic ? 'مساهمة التأمينات (صاحب العمل)' : 'GOSI contribution (employer)',
                      selected.gosiEmployerContributionSar.toLocaleString(),
                    ],
                    [
                      isArabic ? 'صافي الراتب' : 'Net salary',
                      selected.netSalarySar.toLocaleString(),
                    ],
                  ],
                },
              ] as { title: string; rows: [string, string][] }[]
            ).map((section) => (
              <section key={section.title}>
                <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-ink-muted">
                  {section.title}
                </h4>
                <dl className="divide-y divide-line rounded-xl border border-line">
                  {section.rows.map(([label, value]) => (
                    <div
                      key={label}
                      className="flex items-center justify-between gap-4 px-4 py-2.5"
                    >
                      <dt className="text-xs font-medium text-ink-secondary">{label}</dt>
                      <dd className="text-[13px] font-semibold text-ink-primary text-end tabular-nums">
                        {value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        </DetailDrawer>
      )}

      {drawer === 'edit' && selected && (
        <EmployeeFormDrawer
          mode="edit"
          employee={selected}
          branches={branches}
          managers={managers}
          isArabic={isArabic}
          onClose={closeOverlay}
          onSaved={afterMutation}
          onOpenEmploymentChange={() => setDrawer('change')}
        />
      )}

      {drawer === 'change' && selected && (
        <EmploymentChangeDrawer
          employee={selected}
          branches={branches}
          managers={managers}
          isArabic={isArabic}
          onClose={closeOverlay}
          onApplied={afterMutation}
        />
      )}

      {drawer === 'deactivate' && selected && (
        <DeactivateEmployeeDialog
          employee={selected}
          pendingApprovals={pendingApprovals}
          isArabic={isArabic}
          onClose={closeOverlay}
          onDone={afterMutation}
        />
      )}

      {temporaryPassword && (
        <TemporaryPasswordModal
          password={temporaryPassword.password}
          employeeName={temporaryPassword.name}
          isArabic={isArabic}
          onClose={() => setTemporaryPassword(null)}
        />
      )}

      {checklistTarget && (
        <ModalShell
          open={true}
          usePortal={false}
          onClose={closeChecklist}
          maxWidthClass="max-w-md"
          closeLabel={isArabic ? 'إغلاق' : 'Close'}
          title={`${checklistTarget.name} — ${isArabic ? 'قائمة المهام' : 'Checklist'}`}
          footer={
            <div className="flex justify-end">
              <Button variant="outline" size="sm" onClick={closeChecklist}>
                {isArabic ? 'إغلاق' : 'Close'}
              </Button>
            </div>
          }
        >
          <div className="space-y-3">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (addingChecklistTask || newTaskTitle.trim().length < 2) return;
                const seq = checklistRequestSeqRef.current;
                const targetId = checklistTarget.id;
                setAddingChecklistTask(true);
                setChecklistError(null);
                try {
                  const created = await addChecklistTask(targetId, {
                    title: newTaskTitle.trim(),
                    flow: newTaskFlow,
                    category: 'HR',
                  });
                  if (checklistRequestSeqRef.current !== seq) return;
                  setChecklistTasks((prev) => [...prev.filter((t) => t.id !== created.id), created]);
                  setNewTaskTitle('');
                  toast.success(isArabic ? 'تمت إضافة المهمة.' : 'Checklist task added.');
                } catch (err: any) {
                  if (checklistRequestSeqRef.current !== seq) return;
                  const msg = err?.message || 'Failed to add checklist task.';
                  setChecklistError(msg);
                  toast.error(msg);
                } finally {
                  if (checklistRequestSeqRef.current === seq) {
                    setAddingChecklistTask(false);
                  }
                }
              }}
              className="flex flex-wrap items-center gap-2"
            >
              <input
                type="text"
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                placeholder={isArabic ? 'إضافة مهمة جديدة...' : 'New task title...'}
                aria-label={isArabic ? 'عنوان المهمة الجديدة' : 'New task title'}
                className={cn(inputClassName, 'flex-1 min-w-[140px]')}
              />
              <Select
                value={newTaskFlow}
                onChange={(e) => setNewTaskFlow(e.target.value as 'ONBOARDING' | 'OFFBOARDING')}
                aria-label={isArabic ? 'نوع المسار' : 'Checklist flow'}
              >
                <option value="ONBOARDING">ONBOARDING</option>
                <option value="OFFBOARDING">OFFBOARDING</option>
              </Select>
              <Button
                type="submit"
                variant="primary"
                size="md"
                loading={addingChecklistTask}
                disabled={addingChecklistTask || newTaskTitle.trim().length < 2}
              >
                + {isArabic ? 'إضافة' : 'Add Task'}
              </Button>
            </form>

            {checklistError && <StateNotice tone="error">{checklistError}</StateNotice>}

            {checklistLoading && (
              <p className="text-xs text-ink-muted">
                {isArabic ? 'جاري تحميل المهام...' : 'Loading checklist...'}
              </p>
            )}

            {!checklistLoading && checklistTasks.length === 0 && !checklistError && (
              <p className="text-xs text-ink-muted">
                {isArabic ? 'لا توجد مهام مسجلة.' : 'No checklist tasks found.'}
              </p>
            )}

            <div className="space-y-2 max-h-72 overflow-y-auto">
              {checklistTasks.map((task) => (
                <label
                  key={task.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-subtle/40 p-2.5 text-xs hover:bg-surface-subtle/70 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={task.status === 'DONE'}
                      disabled={togglingTaskId === task.id}
                      className="h-4 w-4 rounded border-line accent-brand-600 dark:accent-brand-400 disabled:opacity-50"
                      onChange={async () => {
                        if (togglingTaskRef.current === task.id) return;
                        togglingTaskRef.current = task.id;
                        setTogglingTaskId(task.id);
                        const seq = checklistRequestSeqRef.current;
                        const targetId = checklistTarget.id;
                        const next = task.status === 'DONE' ? 'PENDING' : 'DONE';
                        try {
                          const updated = await toggleChecklistTask(targetId, task.id, next);
                          if (checklistRequestSeqRef.current !== seq) return;
                          setChecklistTasks((prev) =>
                            prev.map((t) => (t.id === updated.id ? updated : t)),
                          );
                          toast.success(
                            next === 'DONE'
                              ? isArabic
                                ? 'تم إكمال المهمة.'
                                : 'Checklist task completed.'
                              : isArabic
                                ? 'تمت إعادة فتح المهمة.'
                                : 'Checklist task reopened.',
                          );
                        } catch (err: any) {
                          if (checklistRequestSeqRef.current !== seq) return;
                          const msg = err?.message || 'Failed to update task.';
                          setChecklistError(msg);
                          toast.error(msg);
                        } finally {
                          togglingTaskRef.current = null;
                          setTogglingTaskId(null);
                        }
                      }}
                    />
                    <span
                      className={
                        task.status === 'DONE'
                          ? 'line-through text-ink-muted'
                          : 'text-ink-primary font-medium'
                      }
                    >
                      {task.title}
                    </span>
                  </div>
                  <Badge tone={task.flow === 'OFFBOARDING' ? 'warning' : 'info'}>
                    {task.flow}
                  </Badge>
                </label>
              ))}
            </div>
          </div>
        </ModalShell>
      )}
    </div>
  );
};
