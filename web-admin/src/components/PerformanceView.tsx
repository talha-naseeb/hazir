import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { ChevronRight, ClipboardList, Plus, Target } from 'lucide-react';
import type { UserSession } from '../api/client';
import { fetchEmployees, type EmployeeApiRecord } from '../api/employeesApi';
import {
  advancePerformanceCycle,
  calibrateEvaluation,
  createPerformanceCycle,
  createPerformanceGoal,
  fetchCycleEvaluations,
  fetchPerformanceCycles,
  fetchPerformanceGoals,
  NEXT_CYCLE_STATUS,
  type PerformanceCycle,
  type PerformanceCycleStatus,
  type PerformanceEvaluation,
  type PerformanceGoal,
  type PerformanceGoalLevel,
} from '../api/performanceApi';
import { Avatar } from './ui/Avatar';
import { Badge } from './ui/Badge';
import { Button } from './ui/Button';
import { Card, CardContent, CardHeader } from './ui/Card';
import { cn } from './ui/cn';
import { DataTable, DataTableColumnHeader, compactTableClassName } from './ui/DataTable';
import { DetailDrawer, DetailField, DetailFieldGrid } from './ui/DetailDrawer';
import {
  inputClassName,
  labelClassName,
  Select,
  textareaClassName,
} from './ui/FormControls';
import { formatCompactDate, formatCompactDateRange } from '../utils/compactDate';
import {
  currentQuarterPeriod,
  formatEnumLabel,
  formatPeriodLabel,
} from '../utils/format';
import { DateRangePicker } from './ui/DatePickers';
import { PageHeader } from './ui/PageHeader';
import { EmptyState, StateNotice } from './ui/StateNotice';
import { useToast } from './ui/ToastProvider';

interface PerformanceViewProps {
  isArabic: boolean;
  session: UserSession;
}

// Design A+C: one distinct soft colour per cycle status / goal level /
// goal status (light + dark), shared by tables, mobile rows and drawers.
const STATUS_PILL_CLASSES: Record<PerformanceCycleStatus, string> = {
  DRAFT: 'bg-slate-500/15 text-slate-700 dark:text-slate-300',
  SELF_REVIEW: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  MANAGER_REVIEW: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  CALIBRATION: 'bg-violet-500/15 text-violet-700 dark:text-violet-300',
  RELEASED: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300',
  CLOSED: 'bg-stone-500/15 text-stone-700 dark:text-stone-300',
};

const GOAL_LEVEL_PILL_CLASSES: Record<PerformanceGoalLevel, string> = {
  COMPANY: 'bg-violet-500/15 text-violet-700 dark:text-violet-300',
  TEAM: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  INDIVIDUAL: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
};

const GOAL_STATUS_PILL_CLASSES: Record<PerformanceGoal['status'], string> = {
  ACTIVE: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300',
  COMPLETED: 'bg-teal-500/15 text-teal-800 dark:text-teal-300',
  CANCELLED: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
};

const NEXT_STAGE_LABEL: Record<PerformanceCycleStatus, { en: string; ar: string } | null> = {
  DRAFT: { en: 'Open self-review', ar: 'فتح التقييم الذاتي' },
  SELF_REVIEW: { en: 'Start manager review', ar: 'بدء تقييم المدير' },
  MANAGER_REVIEW: { en: 'Open calibration', ar: 'فتح المعايرة' },
  CALIBRATION: { en: 'Release results', ar: 'نشر النتائج' },
  RELEASED: { en: 'Close cycle', ar: 'إغلاق الدورة' },
  CLOSED: null,
};

function ratingText(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : `${value} / 5`;
}

export const PerformanceView: React.FC<PerformanceViewProps> = ({ isArabic, session }) => {
  const toast = useToast();
  const t = useCallback((en: string, ar: string) => (isArabic ? ar : en), [isArabic]);

  const [cycles, setCycles] = useState<PerformanceCycle[]>([]);
  const [goals, setGoals] = useState<PerformanceGoal[]>([]);
  const [employees, setEmployees] = useState<EmployeeApiRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [cycleName, setCycleName] = useState('');
  const [periodStart, setPeriodStart] = useState('');
  const [periodEnd, setPeriodEnd] = useState('');
  const [creatingCycle, setCreatingCycle] = useState(false);

  const [selectedCycle, setSelectedCycle] = useState<PerformanceCycle | null>(null);
  // Design A+C: row click opens a detail drawer; actions live inside it.
  const [detailCycleId, setDetailCycleId] = useState<string | null>(null);
  const [selectedEvalUserId, setSelectedEvalUserId] = useState<string | null>(null);
  const [selectedGoalId, setSelectedGoalId] = useState<string | null>(null);
  const [evaluations, setEvaluations] = useState<PerformanceEvaluation[]>([]);
  const [evalLoading, setEvalLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const creatingCycleRef = useRef(false);
  const busyKeyRef = useRef<string | null>(null);
  const creatingGoalRef = useRef(false);
  const [calibrationDrafts, setCalibrationDrafts] = useState<
    Record<string, { rating: string; comments: string }>
  >({});

  const statusPill = (status: PerformanceCycleStatus) => (
    <Badge className={`rounded-full font-semibold ${STATUS_PILL_CLASSES[status]}`}>
      {formatEnumLabel(status)}
    </Badge>
  );

  const chevronColumn = <T,>(): ColumnDef<T> => ({
    id: 'open',
    enableSorting: false,
    enableHiding: false,
    header: () => (
      <span className="sr-only">{t('Open details', 'فتح التفاصيل')}</span>
    ),
    meta: {
      headerClassName: 'w-8',
      cellClassName: 'w-8 text-end',
      label: t('Open details', 'فتح التفاصيل'),
    },
    cell: () => (
      <ChevronRight
        size={16}
        aria-hidden="true"
        className="inline-block text-ink-muted rtl:rotate-180"
      />
    ),
  });

  // Compact dense table, no row buttons: Evaluations / advance-stage
  // actions live in the cycle detail drawer footer.
  const cycleColumns = useMemo<ColumnDef<PerformanceCycle>[]>(
    () => [
      {
        accessorKey: 'name',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('Cycle', 'الدورة')} />
        ),
        meta: { label: t('Cycle', 'الدورة') },
        cell: ({ row }) => (
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-navy/10 text-brand-navy dark:bg-sky-400/15 dark:text-sky-300">
              <ClipboardList size={17} aria-hidden="true" />
            </span>
            <span
              className="font-semibold text-ink-primary truncate"
              title={row.original.name}
            >
              {row.original.name}
            </span>
          </div>
        ),
      },
      {
        accessorKey: 'periodStart',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('Period', 'الفترة')} />
        ),
        meta: {
          label: t('Period', 'الفترة'),
          cellClassName:
            'whitespace-nowrap font-medium text-ink-primary tabular-nums',
        },
        cell: ({ row }) =>
          formatCompactDateRange(row.original.periodStart, row.original.periodEnd, {
            isArabic,
          }),
      },
      {
        accessorKey: 'status',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('Status', 'الحالة')} />
        ),
        meta: { label: t('Status', 'الحالة') },
        cell: ({ row }) => statusPill(row.original.status),
      },
      {
        accessorKey: 'participantCount',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('Participants', 'المشاركون')}
          />
        ),
        meta: {
          label: t('Participants', 'المشاركون'),
          cellClassName: 'text-ink-secondary tabular-nums',
        },
        cell: ({ row }) => row.original.participantCount ?? '—',
      },
      chevronColumn<PerformanceCycle>(),
    ],
    // statusPill/chevronColumn are recreated per render; t/isArabic drive copy.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, isArabic],
  );

  const [goalLevel, setGoalLevel] = useState<PerformanceGoalLevel>('COMPANY');
  const [goalTitle, setGoalTitle] = useState('');
  // M3: prefill the current quarter so the field never looks filled
  // while empty; the hint under the form names anything still missing.
  const [goalPeriod, setGoalPeriod] = useState(() => currentQuarterPeriod());
  const [goalDepartment, setGoalDepartment] = useState('');
  const [goalOwnerId, setGoalOwnerId] = useState('');
  const [creatingGoal, setCreatingGoal] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cycleRows, goalRows, employeePage] = await Promise.all([
        fetchPerformanceCycles(),
        fetchPerformanceGoals(),
        fetchEmployees({ pageSize: 100, status: 'ACTIVE' }).catch(() => null),
      ]);
      setCycles(cycleRows);
      setGoals(goalRows);
      if (employeePage) setEmployees(employeePage.items);
    } catch (err: any) {
      setError(err?.message || 'Failed to load performance data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const loadEvaluations = useCallback(async (cycle: PerformanceCycle) => {
    setSelectedCycle(cycle);
    setEvalLoading(true);
    try {
      const rows = await fetchCycleEvaluations(cycle.id);
      setEvaluations(rows);
      const drafts: Record<string, { rating: string; comments: string }> = {};
      for (const row of rows) {
        drafts[row.userId] = {
          rating: String(row.finalRating ?? row.managerRating ?? ''),
          comments: row.finalComments ?? '',
        };
      }
      setCalibrationDrafts(drafts);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load evaluations.');
    } finally {
      setEvalLoading(false);
    }
  }, [toast]);

  const handleCreateCycle = async () => {
    if (creatingCycleRef.current) return;
    if (!cycleName.trim() || !periodStart || !periodEnd) {
      toast.error(t('Name and both period dates are required.', 'الاسم وتاريخا الفترة مطلوبان.'));
      return;
    }
    creatingCycleRef.current = true;
    setCreatingCycle(true);
    try {
      const created = await createPerformanceCycle({
        name: cycleName.trim(),
        periodStart: `${periodStart}T00:00:00.000Z`,
        periodEnd: `${periodEnd}T00:00:00.000Z`,
      });
      toast.success(t(`Cycle "${created.name}" created as a draft.`, `تم إنشاء الدورة "${created.name}" كمسودة.`));
      setCycleName('');
      setPeriodStart('');
      setPeriodEnd('');
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to create the cycle.');
    } finally {
      creatingCycleRef.current = false;
      setCreatingCycle(false);
    }
  };

  const handleAdvance = async (cycle: PerformanceCycle) => {
    const next = NEXT_CYCLE_STATUS[cycle.status];
    if (!next || busyKeyRef.current) return;
    const key = `advance-${cycle.id}`;
    busyKeyRef.current = key;
    setBusyKey(key);
    try {
      const updated = await advancePerformanceCycle(cycle.id, next);
      toast.success(
        t(`Cycle moved to ${formatEnumLabel(updated.status)}.`, `انتقلت الدورة إلى ${formatEnumLabel(updated.status)}.`),
      );
      await load();
      if (selectedCycle?.id === cycle.id) {
        await loadEvaluations(updated);
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to advance the cycle.');
    } finally {
      busyKeyRef.current = null;
      setBusyKey(null);
    }
  };

  const handleCalibrate = async (row: PerformanceEvaluation) => {
    if (!selectedCycle || busyKeyRef.current) return;
    const draft = calibrationDrafts[row.userId];
    const rating = Number(draft?.rating);
    if (!rating || rating < 1 || rating > 5) {
      toast.error(t('Enter a final rating between 1 and 5.', 'أدخل تقييمًا نهائيًا بين 1 و 5.'));
      return;
    }
    const key = `calibrate-${row.userId}`;
    busyKeyRef.current = key;
    setBusyKey(key);
    try {
      await calibrateEvaluation(selectedCycle.id, row.userId, {
        finalRating: rating,
        finalComments: draft.comments || undefined,
      });
      toast.success(
        t(`Final rating saved for ${row.employee?.fullName ?? 'employee'}.`, 'تم حفظ التقييم النهائي.'),
      );
      await loadEvaluations(selectedCycle);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save the calibration.');
    } finally {
      busyKeyRef.current = null;
      setBusyKey(null);
    }
  };

  const handleCreateGoal = async () => {
    if (creatingGoalRef.current) return;
    if (!goalTitle.trim() || !goalPeriod.trim()) {
      toast.error(t('Goal title and period are required.', 'عنوان الهدف والفترة مطلوبان.'));
      return;
    }
    if (goalLevel === 'TEAM' && !goalDepartment.trim()) {
      toast.error(t('Team goals need a department.', 'أهداف الفريق تحتاج إلى قسم.'));
      return;
    }
    if (goalLevel === 'INDIVIDUAL' && !goalOwnerId) {
      toast.error(t('Pick the employee who owns this goal.', 'اختر الموظف صاحب الهدف.'));
      return;
    }
    creatingGoalRef.current = true;
    setCreatingGoal(true);
    try {
      await createPerformanceGoal({
        level: goalLevel,
        title: goalTitle.trim(),
        period: goalPeriod.trim(),
        ...(goalLevel === 'TEAM' ? { department: goalDepartment.trim() } : {}),
        ...(goalLevel === 'INDIVIDUAL' ? { ownerUserId: goalOwnerId } : {}),
      });
      toast.success(t('Goal created.', 'تم إنشاء الهدف.'));
      setGoalTitle('');
      setGoalPeriod(currentQuarterPeriod());
      setGoalDepartment('');
      setGoalOwnerId('');
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to create the goal.');
    } finally {
      creatingGoalRef.current = false;
      setCreatingGoal(false);
    }
  };

  const detailCycle = detailCycleId
    ? (cycles.find((cycle) => cycle.id === detailCycleId) ?? null)
    : null;
  const selectedEval = selectedEvalUserId
    ? (evaluations.find((row) => row.userId === selectedEvalUserId) ?? null)
    : null;
  const selectedGoal = selectedGoalId
    ? (goals.find((goal) => goal.id === selectedGoalId) ?? null)
    : null;

  const ratingPill = (value: number | null | undefined) =>
    value === null || value === undefined ? (
      <span className="text-ink-muted">—</span>
    ) : (
      <Badge className="rounded-full font-semibold tabular-nums bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-400">
        {value} / 5
      </Badge>
    );

  const evalColumns = useMemo<ColumnDef<PerformanceEvaluation>[]>(
    () => [
      {
        id: 'employee',
        enableSorting: false,
        header: () => t('Employee', 'الموظف'),
        meta: { label: t('Employee', 'الموظف') },
        cell: ({ row }) => {
          const name = row.original.employee?.fullName ?? row.original.userId;
          const sub = [row.original.employee?.employeeId, row.original.employee?.department]
            .filter(Boolean)
            .join(' · ');
          return (
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar name={name} size="md" />
              <div className="flex flex-col min-w-0">
                <span className="font-semibold text-ink-primary truncate" title={name}>
                  {name}
                </span>
                {sub && (
                  <span className="text-[11px] text-ink-muted tabular-nums truncate">
                    {sub}
                  </span>
                )}
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'selfRating',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('Self', 'الذاتي')} />
        ),
        meta: { label: t('Self', 'الذاتي'), cellClassName: 'tabular-nums' },
        cell: ({ row }) => ratingText(row.original.selfRating),
      },
      {
        accessorKey: 'managerRating',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('Manager', 'المدير')} />
        ),
        meta: { label: t('Manager', 'المدير'), cellClassName: 'tabular-nums' },
        cell: ({ row }) => ratingText(row.original.managerRating),
      },
      {
        accessorKey: 'finalRating',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('Final', 'النهائي')} />
        ),
        meta: { label: t('Final', 'النهائي') },
        cell: ({ row }) => ratingPill(row.original.finalRating),
      },
      chevronColumn<PerformanceEvaluation>(),
    ],
    // ratingPill/chevronColumn are recreated per render; t drives copy.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t],
  );

  const goalProgress = (goal: PerformanceGoal) =>
    goal.targetValue !== null
      ? `${goal.currentValue ?? 0}/${goal.targetValue}${goal.unit ?? ''}`
      : (goal.target ?? '—');

  const goalColumns = useMemo<ColumnDef<PerformanceGoal>[]>(
    () => [
      {
        accessorKey: 'title',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('Goal', 'الهدف')} />
        ),
        meta: { label: t('Goal', 'الهدف') },
        cell: ({ row }) => (
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 text-violet-700 dark:text-violet-300">
              <Target size={17} aria-hidden="true" />
            </span>
            <div className="flex flex-col min-w-0">
              <span
                className="font-semibold text-ink-primary truncate"
                title={row.original.title}
              >
                {row.original.title}
              </span>
              <span className="text-[11px] text-ink-muted tabular-nums truncate">
                {formatPeriodLabel(row.original.period)}
              </span>
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'level',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('Level', 'المستوى')} />
        ),
        meta: { label: t('Level', 'المستوى') },
        cell: ({ row }) => (
          <Badge
            className={`rounded-full font-semibold ${GOAL_LEVEL_PILL_CLASSES[row.original.level]}`}
          >
            {formatEnumLabel(row.original.level)}
          </Badge>
        ),
      },
      {
        id: 'owner',
        enableSorting: false,
        header: () => t('Owner / team', 'المالك / الفريق'),
        meta: {
          label: t('Owner / team', 'المالك / الفريق'),
          cellClassName: 'max-w-[200px] text-ink-secondary',
        },
        cell: ({ row }) => {
          const label =
            row.original.owner?.fullName ?? row.original.department ?? '—';
          return (
            <span className="block truncate" title={label}>
              {label}
            </span>
          );
        },
      },
      {
        id: 'progress',
        enableSorting: false,
        header: () => t('Progress', 'التقدم'),
        meta: {
          label: t('Progress', 'التقدم'),
          cellClassName: 'whitespace-nowrap tabular-nums text-ink-secondary',
        },
        cell: ({ row }) => goalProgress(row.original),
      },
      {
        accessorKey: 'status',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('Status', 'الحالة')} />
        ),
        meta: { label: t('Status', 'الحالة') },
        cell: ({ row }) => (
          <Badge
            className={`rounded-full font-semibold ${GOAL_STATUS_PILL_CLASSES[row.original.status]}`}
          >
            {formatEnumLabel(row.original.status)}
          </Badge>
        ),
      },
      chevronColumn<PerformanceGoal>(),
    ],
    // goalProgress/chevronColumn are recreated per render; t drives copy.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t],
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title={t('Performance', 'الأداء')}
        subtitle={t(
          `Review cycles, goals and calibration for ${session.workspace?.name ?? 'this workspace'}. Results reach employees only when a cycle is released.`,
          'دورات التقييم والأهداف والمعايرة. تصل النتائج إلى الموظفين فقط عند نشر الدورة.',
        )}
      />

      {error && (
        <StateNotice tone="error" title={t('Could not load performance data', 'تعذر تحميل بيانات الأداء')}>
          {error}
        </StateNotice>
      )}

      <Card>
        <CardHeader
          title={t('Review cycles', 'دورات التقييم')}
          subtitle={t('Draft → Self Review → Manager Review → Calibration → Released → Closed', 'مسودة ← تقييم ذاتي ← تقييم المدير ← معايرة ← نشر ← إغلاق')}
        />
        <CardContent className="space-y-4">
          {/* Config/form exception: cycle creation stays compact inline —
              it is a create form, not a row action. */}
          <div className="grid max-w-[980px] items-end gap-3 grid-cols-1 md:grid-cols-2 xl:grid-cols-[minmax(220px,1fr)_190px_190px_auto]">
            <label className="block">
              <span className={labelClassName}>
                {t('Cycle name', 'اسم الدورة')}
              </span>
              <input
                className={inputClassName}
                value={cycleName}
                autoComplete="off"
                onChange={(e) => setCycleName(e.target.value)}
                placeholder={t('FY2026 Annual Review', 'التقييم السنوي 2026')}
              />
            </label>
            <div className="block xl:col-span-2">
              <span className={labelClassName}>
                {t('Period', 'الفترة')}
              </span>
              <DateRangePicker
                start={periodStart}
                end={periodEnd}
                isArabic={isArabic}
                clearable
                ariaLabel={t('Review cycle period', 'فترة دورة التقييم')}
                onChange={(start, end) => {
                  setPeriodStart(start);
                  setPeriodEnd(end);
                }}
              />
            </div>
            <Button
              onClick={handleCreateCycle}
              loading={creatingCycle}
              disabled={!cycleName.trim() || !periodStart || !periodEnd || periodEnd < periodStart}
              className="justify-self-start xl:justify-self-auto"
            >
              <Plus size={14} aria-hidden="true" />
              {t('Create cycle', 'إنشاء دورة')}
            </Button>
          </div>

          {loading ? (
            <p className="text-sm text-ink-secondary">{t('Loading…', 'جارٍ التحميل…')}</p>
          ) : cycles.length === 0 ? (
            <EmptyState
              icon={<ClipboardList size={20} aria-hidden="true" />}
              title={t('No review cycles yet', 'لا توجد دورات تقييم بعد')}
              description={t('Create the first cycle above; it starts as a draft.', 'أنشئ أول دورة أعلاه؛ تبدأ كمسودة.')}
            />
          ) : (
            <>
              <div className="md:hidden divide-y divide-line/80">
                {cycles.map((cycle) => (
                  <button
                    key={`mobile-cycle-${cycle.id}`}
                    type="button"
                    onClick={() => setDetailCycleId(cycle.id)}
                    aria-label={t(
                      `Open cycle details for ${cycle.name}`,
                      `فتح تفاصيل دورة ${cycle.name}`,
                    )}
                    className={cn(
                      'flex w-full items-center gap-2.5 px-1 py-2.5 text-start transition-colors hover:bg-surface-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400',
                      detailCycleId === cycle.id &&
                        'bg-brand-50/70 dark:bg-brand-400/10',
                    )}
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-navy/10 text-brand-navy dark:bg-sky-400/15 dark:text-sky-300">
                      <ClipboardList size={17} aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-ink-primary">
                          {cycle.name}
                        </span>
                        <span className="shrink-0">{statusPill(cycle.status)}</span>
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] text-ink-muted tabular-nums">
                        {formatCompactDateRange(cycle.periodStart, cycle.periodEnd, {
                          isArabic,
                        })}
                        {' · '}
                        {cycle.participantCount ?? '—'}{' '}
                        {t('participants', 'مشارك')}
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
              <DataTable
                columns={cycleColumns}
                data={cycles}
                getRowId={(cycle) => cycle.id}
                enableColumnVisibility
                pageSize={15}
                isArabic={isArabic}
                containerClassName="hidden md:block"
                tableClassName={cn(compactTableClassName, 'min-w-[640px]')}
                onRowClick={(cycle) => setDetailCycleId(cycle.id)}
                rowClassName={(cycle) =>
                  detailCycleId === cycle.id
                    ? 'bg-brand-50/70 dark:bg-brand-400/10'
                    : ''
                }
              />
            </>
          )}
        </CardContent>
      </Card>

      {selectedCycle && (
        <Card>
          <CardHeader
            title={t(`Evaluations — ${selectedCycle.name}`, `التقييمات — ${selectedCycle.name}`)}
            subtitle={
              selectedCycle.status === 'CALIBRATION'
                ? t('Calibration is open: set the final rating per employee, then release the cycle.', 'المعايرة مفتوحة: حدد التقييم النهائي لكل موظف ثم انشر الدورة.')
                : t('Self and manager ratings for this cycle. Employees see these only after release.', 'التقييمات الذاتية وتقييمات المدير لهذه الدورة. لا يراها الموظفون إلا بعد النشر.')
            }
          />
          <CardContent>
            {evalLoading ? (
              <p className="text-sm text-ink-secondary">{t('Loading…', 'جارٍ التحميل…')}</p>
            ) : evaluations.length === 0 ? (
              <EmptyState
                title={t('No participants yet', 'لا مشاركون بعد')}
                description={t('Participants are added when the cycle opens for self-review.', 'يُضاف المشاركون عند فتح الدورة للتقييم الذاتي.')}
              />
            ) : (
              <>
                <div className="md:hidden divide-y divide-line/80">
                  {evaluations.map((row) => {
                    const name = row.employee?.fullName ?? row.userId;
                    return (
                      <button
                        key={`mobile-eval-${row.id}`}
                        type="button"
                        onClick={() => setSelectedEvalUserId(row.userId)}
                        aria-label={t(
                          `Open evaluation details for ${name}`,
                          `فتح تفاصيل تقييم ${name}`,
                        )}
                        className={cn(
                          'flex w-full items-center gap-2.5 px-1 py-2.5 text-start transition-colors hover:bg-surface-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400',
                          selectedEvalUserId === row.userId &&
                            'bg-brand-50/70 dark:bg-brand-400/10',
                        )}
                      >
                        <Avatar name={name} size="md" />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-semibold text-ink-primary">
                              {name}
                            </span>
                            <span className="shrink-0">
                              {ratingPill(row.finalRating)}
                            </span>
                          </span>
                          <span className="mt-0.5 block truncate text-[11px] text-ink-muted tabular-nums">
                            {row.employee?.department ?? ''} · {t('Self', 'الذاتي')}{' '}
                            {ratingText(row.selfRating)} · {t('Manager', 'المدير')}{' '}
                            {ratingText(row.managerRating)}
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
                <DataTable
                  columns={evalColumns}
                  data={evaluations}
                  getRowId={(row) => row.id}
                  enableColumnVisibility
                  pageSize={15}
                  isArabic={isArabic}
                  containerClassName="hidden md:block"
                  tableClassName={cn(compactTableClassName, 'min-w-[560px]')}
                  onRowClick={(row) => setSelectedEvalUserId(row.userId)}
                  rowClassName={(row) =>
                    selectedEvalUserId === row.userId
                      ? 'bg-brand-50/70 dark:bg-brand-400/10'
                      : ''
                  }
                />
              </>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader
          title={t('Goals', 'الأهداف')}
          subtitle={t('Company → team → individual. Employees see company goals, their team’s, and their own.', 'الشركة ← الفريق ← الفرد. يرى الموظفون أهداف الشركة وفريقهم وأهدافهم.')}
        />
        <CardContent className="space-y-4">
          {/* Config/form exception: goal creation stays compact inline —
              it is a create form, not a row action. */}
          <div
            className={`grid items-end gap-3 sm:grid-cols-2 ${
              goalLevel === 'COMPANY'
                ? 'max-w-[920px] lg:grid-cols-[170px_minmax(240px,1fr)_160px_auto]'
                : 'max-w-[1080px] lg:grid-cols-[160px_minmax(220px,1fr)_200px_150px_auto]'
            }`}
          >
            <label className="block">
              <span className={labelClassName}>
                {t('Level', 'المستوى')}
              </span>
              <Select
                className="w-full"
                value={goalLevel}
                onChange={(e) => setGoalLevel(e.target.value as PerformanceGoalLevel)}
              >
                <option value="COMPANY">{t('Company', 'الشركة')}</option>
                <option value="TEAM">{t('Team', 'الفريق')}</option>
                <option value="INDIVIDUAL">{t('Individual', 'فردي')}</option>
              </Select>
            </label>
            <label className="block">
              <span className={labelClassName}>
                {t('Title', 'العنوان')}
              </span>
              <input
                className={inputClassName}
                value={goalTitle}
                onChange={(e) => setGoalTitle(e.target.value)}
              />
            </label>
            {goalLevel === 'TEAM' && (
              <label className="block">
                <span className={labelClassName}>
                  {t('Department', 'القسم')}
                </span>
                <input
                  className={inputClassName}
                  value={goalDepartment}
                  onChange={(e) => setGoalDepartment(e.target.value)}
                />
              </label>
            )}
            {goalLevel === 'INDIVIDUAL' && (
              <label className="block">
                <span className={labelClassName}>
                  {t('Owner', 'المالك')}
                </span>
                <Select
                  className="w-full"
                  value={goalOwnerId}
                  onChange={(e) => setGoalOwnerId(e.target.value)}
                >
                  <option value="">{t('Select employee…', 'اختر موظفًا…')}</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.firstName} {emp.lastName} ({emp.employeeId})
                    </option>
                  ))}
                </Select>
              </label>
            )}
            <label className="block">
              <span className={labelClassName}>
                {t('Period', 'الفترة')}
              </span>
              <input
                className={inputClassName}
                value={goalPeriod}
                onChange={(e) => setGoalPeriod(e.target.value)}
                placeholder={currentQuarterPeriod()}
              />
            </label>
            <Button
              onClick={handleCreateGoal}
              loading={creatingGoal}
              disabled={
                !goalTitle.trim() ||
                !goalPeriod.trim() ||
                (goalLevel === 'TEAM' && !goalDepartment.trim()) ||
                (goalLevel === 'INDIVIDUAL' && !goalOwnerId)
              }
              className="justify-self-start lg:justify-self-auto"
            >
              <Target size={14} aria-hidden="true" />
              {t('Add goal', 'إضافة هدف')}
            </Button>
          </div>
          {(!goalTitle.trim() ||
            !goalPeriod.trim() ||
            (goalLevel === 'TEAM' && !goalDepartment.trim()) ||
            (goalLevel === 'INDIVIDUAL' && !goalOwnerId)) && (
            <p className="text-xs text-ink-muted" role="note">
              {t('To add a goal, fill in: ', 'لإضافة هدف، أكمل: ')}
              {[
                !goalTitle.trim() ? t('Title', 'العنوان') : null,
                goalLevel === 'TEAM' && !goalDepartment.trim()
                  ? t('Department', 'القسم')
                  : null,
                goalLevel === 'INDIVIDUAL' && !goalOwnerId
                  ? t('Owner', 'المالك')
                  : null,
                !goalPeriod.trim() ? t('Period', 'الفترة') : null,
              ]
                .filter(Boolean)
                .join(isArabic ? '، ' : ', ')}
              .
            </p>
          )}

          {goals.length === 0 ? (
            <EmptyState
              icon={<Target size={20} aria-hidden="true" />}
              title={t('No goals yet', 'لا أهداف بعد')}
            />
          ) : (
            <>
              <div className="md:hidden divide-y divide-line/80">
                {goals.map((goal) => (
                  <button
                    key={`mobile-goal-${goal.id}`}
                    type="button"
                    onClick={() => setSelectedGoalId(goal.id)}
                    aria-label={t(
                      `Open goal details for ${goal.title}`,
                      `فتح تفاصيل هدف ${goal.title}`,
                    )}
                    className={cn(
                      'flex w-full items-center gap-2.5 px-1 py-2.5 text-start transition-colors hover:bg-surface-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400',
                      selectedGoalId === goal.id &&
                        'bg-brand-50/70 dark:bg-brand-400/10',
                    )}
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 text-violet-700 dark:text-violet-300">
                      <Target size={17} aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-ink-primary">
                          {goal.title}
                        </span>
                        <Badge
                          className={`shrink-0 rounded-full font-semibold ${GOAL_LEVEL_PILL_CLASSES[goal.level]}`}
                        >
                          {formatEnumLabel(goal.level)}
                        </Badge>
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] text-ink-muted tabular-nums">
                        {formatPeriodLabel(goal.period)}
                        {goal.owner ? ` · ${goal.owner.fullName}` : ''}
                        {goal.department ? ` · ${goal.department}` : ''}
                        {` · ${goalProgress(goal)}`}
                      </span>
                      <span className="mt-1 block">
                        <Badge
                          className={`rounded-full font-semibold ${GOAL_STATUS_PILL_CLASSES[goal.status]}`}
                        >
                          {formatEnumLabel(goal.status)}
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
              <DataTable
                columns={goalColumns}
                data={goals}
                getRowId={(goal) => goal.id}
                enableColumnVisibility
                pageSize={15}
                isArabic={isArabic}
                containerClassName="hidden md:block"
                tableClassName={cn(compactTableClassName, 'min-w-[640px]')}
                onRowClick={(goal) => setSelectedGoalId(goal.id)}
                rowClassName={(goal) =>
                  selectedGoalId === goal.id
                    ? 'bg-brand-50/70 dark:bg-brand-400/10'
                    : ''
                }
              />
            </>
          )}
        </CardContent>
      </Card>

      {/* Cycle detail drawer: Evaluations + advance-stage actions,
          exactly the handlers the row buttons used. */}
      {detailCycle && (
        <DetailDrawer
          open={true}
          onClose={() => setDetailCycleId(null)}
          closeLabel={t('Close details', 'إغلاق التفاصيل')}
          title={
            <span className="flex items-center gap-3">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-navy/10 text-brand-navy dark:bg-sky-400/15 dark:text-sky-300">
                <ClipboardList size={22} aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block truncate">{detailCycle.name}</span>
                <span className="block text-xs font-medium text-ink-muted tabular-nums">
                  {formatCompactDateRange(detailCycle.periodStart, detailCycle.periodEnd, {
                    isArabic,
                  })}
                </span>
              </span>
            </span>
          }
          footer={
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="navy"
                size="md"
                className="flex-1 min-w-[140px] font-semibold"
                loading={evalLoading && selectedCycle?.id === detailCycle.id}
                onClick={() => {
                  setDetailCycleId(null);
                  setSelectedEvalUserId(null);
                  void loadEvaluations(detailCycle);
                }}
              >
                {t('Evaluations', 'التقييمات')}
              </Button>
              {NEXT_STAGE_LABEL[detailCycle.status] && (
                <Button
                  variant="success"
                  size="md"
                  className="flex-1 min-w-[150px] font-semibold"
                  onClick={() => void handleAdvance(detailCycle)}
                  loading={busyKey === `advance-${detailCycle.id}`}
                  disabled={busyKey !== null}
                >
                  {t(
                    NEXT_STAGE_LABEL[detailCycle.status]!.en,
                    NEXT_STAGE_LABEL[detailCycle.status]!.ar,
                  )}
                </Button>
              )}
            </div>
          }
        >
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              {statusPill(detailCycle.status)}
              {NEXT_STAGE_LABEL[detailCycle.status] && (
                <span className="text-xs text-ink-muted">
                  {t('Next:', 'التالي:')}{' '}
                  {t(
                    NEXT_STAGE_LABEL[detailCycle.status]!.en,
                    NEXT_STAGE_LABEL[detailCycle.status]!.ar,
                  )}
                </span>
              )}
            </div>
            <DetailFieldGrid>
              <DetailField label={t('Period', 'الفترة')}>
                <span className="font-semibold tabular-nums">
                  {formatCompactDateRange(detailCycle.periodStart, detailCycle.periodEnd, {
                    isArabic,
                  })}
                </span>
              </DetailField>
              <DetailField label={t('Participants', 'المشاركون')}>
                <span className="tabular-nums">
                  {detailCycle.participantCount ?? '—'}
                </span>
              </DetailField>
              <DetailField label={t('Created', 'أُنشئت')}>
                <span className="tabular-nums">
                  {formatCompactDate(detailCycle.createdAt, isArabic)}
                </span>
              </DetailField>
              {detailCycle.releasedAt && (
                <DetailField label={t('Released', 'نُشرت')}>
                  <span className="tabular-nums">
                    {formatCompactDate(detailCycle.releasedAt, isArabic)}
                  </span>
                </DetailField>
              )}
              {detailCycle.closedAt && (
                <DetailField label={t('Closed', 'أُغلقت')}>
                  <span className="tabular-nums">
                    {formatCompactDate(detailCycle.closedAt, isArabic)}
                  </span>
                </DetailField>
              )}
            </DetailFieldGrid>
          </div>
        </DetailDrawer>
      )}

      {/* Evaluation detail drawer: ratings/comments + calibration form
          (the former inline row select/save, handler unchanged). */}
      {selectedEval && selectedCycle && (
        <DetailDrawer
          open={true}
          onClose={() => setSelectedEvalUserId(null)}
          closeLabel={t('Close details', 'إغلاق التفاصيل')}
          title={
            <span className="flex items-center gap-3">
              <Avatar
                name={selectedEval.employee?.fullName ?? selectedEval.userId}
                size="lg"
              />
              <span className="min-w-0">
                <span className="block truncate">
                  {selectedEval.employee?.fullName ?? selectedEval.userId}
                </span>
                <span className="block truncate text-xs font-medium text-ink-muted tabular-nums">
                  {[
                    selectedEval.employee?.employeeId,
                    selectedEval.employee?.jobTitle,
                    selectedEval.employee?.department,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
            </span>
          }
          footer={
            selectedCycle.status === 'CALIBRATION' ? (
              <Button
                variant="success"
                size="md"
                className="w-full font-semibold"
                onClick={() => void handleCalibrate(selectedEval)}
                loading={busyKey === `calibrate-${selectedEval.userId}`}
                disabled={
                  busyKey !== null ||
                  !calibrationDrafts[selectedEval.userId]?.rating ||
                  (selectedEval.finalRating !== null &&
                    selectedEval.finalRating !== undefined &&
                    Number(calibrationDrafts[selectedEval.userId]?.rating) ===
                      selectedEval.finalRating &&
                    (calibrationDrafts[selectedEval.userId]?.comments ?? '') ===
                      (selectedEval.finalComments ?? ''))
                }
              >
                {t('Save final rating', 'حفظ التقييم النهائي')}
              </Button>
            ) : undefined
          }
        >
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              {statusPill(selectedCycle.status)}
              <Badge
                className={`rounded-full font-semibold ${
                  selectedEval.resultsReleased
                    ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                    : 'bg-slate-500/15 text-slate-700 dark:text-slate-300'
                }`}
              >
                {selectedEval.resultsReleased
                  ? t('Results released', 'النتائج منشورة')
                  : t('Results not released', 'النتائج غير منشورة')}
              </Badge>
            </div>

            <DetailFieldGrid>
              <DetailField label={t('Self rating', 'التقييم الذاتي')}>
                <span className="tabular-nums">{ratingText(selectedEval.selfRating)}</span>
                {selectedEval.selfSubmittedAt && (
                  <span className="block text-xs text-ink-muted tabular-nums">
                    {formatCompactDate(selectedEval.selfSubmittedAt, isArabic)}
                  </span>
                )}
              </DetailField>
              <DetailField label={t('Manager rating', 'تقييم المدير')}>
                <span className="tabular-nums">
                  {ratingText(selectedEval.managerRating)}
                </span>
                {selectedEval.managerSubmittedAt && (
                  <span className="block text-xs text-ink-muted tabular-nums">
                    {formatCompactDate(selectedEval.managerSubmittedAt, isArabic)}
                  </span>
                )}
              </DetailField>
              <DetailField label={t('Final rating', 'التقييم النهائي')}>
                {ratingPill(selectedEval.finalRating)}
              </DetailField>
              <DetailField label={t('Cycle', 'الدورة')}>
                <span className="block truncate" title={selectedCycle.name}>
                  {selectedCycle.name}
                </span>
              </DetailField>
            </DetailFieldGrid>

            {selectedEval.selfComments?.trim() && (
              <DetailField label={t('Self comments', 'تعليقات الموظف')}>
                <p className="whitespace-pre-wrap text-ink-secondary">
                  {selectedEval.selfComments}
                </p>
              </DetailField>
            )}
            {selectedEval.managerComments?.trim() && (
              <DetailField label={t('Manager comments', 'تعليقات المدير')}>
                <p className="whitespace-pre-wrap text-ink-secondary">
                  {selectedEval.managerComments}
                </p>
              </DetailField>
            )}
            {selectedEval.finalComments?.trim() &&
              selectedCycle.status !== 'CALIBRATION' && (
                <DetailField label={t('Final comments', 'التعليقات النهائية')}>
                  <p className="whitespace-pre-wrap text-ink-secondary">
                    {selectedEval.finalComments}
                  </p>
                </DetailField>
              )}

            {selectedCycle.status === 'CALIBRATION' &&
              (() => {
                const draft = calibrationDrafts[selectedEval.userId] ?? {
                  rating: '',
                  comments: '',
                };
                return (
                  <div className="space-y-3 border-t border-line pt-4">
                    <DetailField label={t('Calibrate — final rating', 'المعايرة — التقييم النهائي')}>
                      <Select
                        className="w-full"
                        value={draft.rating}
                        onChange={(e) =>
                          setCalibrationDrafts((prev) => ({
                            ...prev,
                            [selectedEval.userId]: {
                              ...draft,
                              rating: e.target.value,
                            },
                          }))
                        }
                        aria-label={t('Final rating', 'التقييم النهائي')}
                      >
                        <option value="">—</option>
                        {[1, 2, 3, 4, 5].map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </Select>
                    </DetailField>
                    <DetailField label={t('Final comments', 'التعليقات النهائية')}>
                      <textarea
                        rows={3}
                        value={draft.comments}
                        onChange={(e) =>
                          setCalibrationDrafts((prev) => ({
                            ...prev,
                            [selectedEval.userId]: {
                              ...draft,
                              comments: e.target.value,
                            },
                          }))
                        }
                        aria-label={t('Final comments', 'التعليقات النهائية')}
                        className={textareaClassName}
                      />
                    </DetailField>
                  </div>
                );
              })()}
          </div>
        </DetailDrawer>
      )}

      {/* Goal detail drawer (no row actions exist for goals). */}
      {selectedGoal && (
        <DetailDrawer
          open={true}
          onClose={() => setSelectedGoalId(null)}
          closeLabel={t('Close details', 'إغلاق التفاصيل')}
          title={
            <span className="flex items-center gap-3">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-violet-500/15 text-violet-700 dark:text-violet-300">
                <Target size={22} aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block truncate">{selectedGoal.title}</span>
                <span className="block text-xs font-medium text-ink-muted tabular-nums">
                  {formatPeriodLabel(selectedGoal.period)}
                </span>
              </span>
            </span>
          }
        >
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                className={`rounded-full font-semibold ${GOAL_LEVEL_PILL_CLASSES[selectedGoal.level]}`}
              >
                {formatEnumLabel(selectedGoal.level)}
              </Badge>
              <Badge
                className={`rounded-full font-semibold ${GOAL_STATUS_PILL_CLASSES[selectedGoal.status]}`}
              >
                {formatEnumLabel(selectedGoal.status)}
              </Badge>
            </div>

            {selectedGoal.description?.trim() && (
              <DetailField label={t('Description', 'الوصف')}>
                <p className="whitespace-pre-wrap text-ink-secondary">
                  {selectedGoal.description}
                </p>
              </DetailField>
            )}

            <DetailFieldGrid>
              <DetailField label={t('Period', 'الفترة')}>
                <span className="tabular-nums">{formatPeriodLabel(selectedGoal.period)}</span>
              </DetailField>
              <DetailField label={t('Progress', 'التقدم')}>
                <span className="tabular-nums">{goalProgress(selectedGoal)}</span>
              </DetailField>
              {selectedGoal.target && (
                <DetailField label={t('Target', 'الهدف')}>
                  {selectedGoal.target}
                </DetailField>
              )}
              <DetailField label={t('Weight', 'الوزن')}>
                <span className="tabular-nums">{selectedGoal.weight}</span>
              </DetailField>
              {selectedGoal.owner && (
                <DetailField label={t('Owner', 'المالك')}>
                  <span className="inline-flex items-center gap-2">
                    <Avatar name={selectedGoal.owner.fullName} size="sm" />
                    <span className="min-w-0 truncate">
                      {selectedGoal.owner.fullName}
                      <span className="text-ink-muted tabular-nums">
                        {' · '}
                        {selectedGoal.owner.employeeId}
                      </span>
                    </span>
                  </span>
                </DetailField>
              )}
              {selectedGoal.department && (
                <DetailField label={t('Department', 'القسم')}>
                  {selectedGoal.department}
                </DetailField>
              )}
              {selectedGoal.branch && (
                <DetailField label={t('Branch', 'الفرع')}>
                  {selectedGoal.branch.name}
                </DetailField>
              )}
            </DetailFieldGrid>
          </div>
        </DetailDrawer>
      )}
    </div>
  );
};
