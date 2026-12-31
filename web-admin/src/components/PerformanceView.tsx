import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { ClipboardList, Plus, Target } from 'lucide-react';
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
import { Badge, type BadgeTone } from './ui/Badge';
import { Button } from './ui/Button';
import { Card, CardContent, CardHeader } from './ui/Card';
import { DataTable, DataTableColumnHeader } from './ui/DataTable';
import { inputClassName, Select } from './ui/FormControls';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './ui/Table';
import { PageHeader } from './ui/PageHeader';
import { EmptyState, StateNotice } from './ui/StateNotice';
import { useToast } from './ui/ToastProvider';

interface PerformanceViewProps {
  isArabic: boolean;
  session: UserSession;
}

const STATUS_TONES: Record<PerformanceCycleStatus, BadgeTone> = {
  DRAFT: 'info',
  SELF_REVIEW: 'brand',
  MANAGER_REVIEW: 'warning',
  CALIBRATION: 'warning',
  RELEASED: 'success',
  CLOSED: 'info',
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
  const [evaluations, setEvaluations] = useState<PerformanceEvaluation[]>([]);
  const [evalLoading, setEvalLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const creatingCycleRef = useRef(false);
  const busyKeyRef = useRef<string | null>(null);
  const creatingGoalRef = useRef(false);
  const [calibrationDrafts, setCalibrationDrafts] = useState<
    Record<string, { rating: string; comments: string }>
  >({});

  const cycleColumns = useMemo<ColumnDef<PerformanceCycle>[]>(
    () => [
      {
        accessorKey: 'name',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('Cycle', 'الدورة')} />
        ),
        meta: {
          label: t('Cycle', 'الدورة'),
          cellClassName: 'font-medium text-ink-primary',
        },
        cell: ({ row }) => row.original.name,
      },
      {
        accessorKey: 'periodStart',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('Period', 'الفترة')} />
        ),
        meta: {
          label: t('Period', 'الفترة'),
          cellClassName: 'text-ink-secondary tabular-nums',
        },
        cell: ({ row }) =>
          `${row.original.periodStart.slice(0, 10)} → ${row.original.periodEnd.slice(0, 10)}`,
      },
      {
        accessorKey: 'status',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('Status', 'الحالة')} />
        ),
        meta: { label: t('Status', 'الحالة') },
        cell: ({ row }) => (
          <Badge tone={STATUS_TONES[row.original.status]}>{row.original.status}</Badge>
        ),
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
      {
        id: 'actions',
        enableSorting: false,
        enableHiding: false,
        header: () => t('Actions', 'الإجراءات'),
        meta: { label: t('Actions', 'الإجراءات') },
        cell: ({ row }) => {
          const cycle = row.original;
          const nextLabel = NEXT_STAGE_LABEL[cycle.status];
          return (
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                loading={evalLoading && selectedCycle?.id === cycle.id}
                onClick={() => void loadEvaluations(cycle)}
              >
                {t('Evaluations', 'التقييمات')}
              </Button>
              {nextLabel && (
                <Button
                  size="sm"
                  onClick={() => void handleAdvance(cycle)}
                  loading={busyKey === `advance-${cycle.id}`}
                  disabled={busyKey !== null}
                >
                  {t(nextLabel.en, nextLabel.ar)}
                </Button>
              )}
            </div>
          );
        },
      },
    ],
    [busyKey, evalLoading, selectedCycle?.id, t],
  );

  const [goalLevel, setGoalLevel] = useState<PerformanceGoalLevel>('COMPANY');
  const [goalTitle, setGoalTitle] = useState('');
  const [goalPeriod, setGoalPeriod] = useState('');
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
      toast.success(t(`Cycle "${created.name}" created as DRAFT.`, `تم إنشاء الدورة "${created.name}" كمسودة.`));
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
        t(`Cycle moved to ${updated.status}.`, `انتقلت الدورة إلى ${updated.status}.`),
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
      setGoalPeriod('');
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

  return (
    <div className="space-y-5">
      <PageHeader
        title={t('Performance', 'الأداء')}
        subtitle={t(
          `Review cycles, goals and calibration for ${session.workspace?.name ?? 'this workspace'}. Results reach employees only when a cycle is RELEASED.`,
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
          subtitle={t('DRAFT → SELF_REVIEW → MANAGER_REVIEW → CALIBRATION → RELEASED → CLOSED', 'مسودة ← تقييم ذاتي ← تقييم المدير ← معايرة ← نشر ← إغلاق')}
        />
        <CardContent className="space-y-4">
          <div className="grid gap-3 grid-cols-1 md:grid-cols-2 xl:grid-cols-[minmax(220px,1fr)_auto_auto_auto] xl:items-end">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-ink-secondary">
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
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-ink-secondary">
                {t('Period start', 'بداية الفترة')}
              </span>
              <input
                type="date"
                className={inputClassName}
                autoComplete="off"
                value={periodStart}
                onChange={(e) => setPeriodStart(e.target.value)}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-ink-secondary">
                {t('Period end', 'نهاية الفترة')}
              </span>
              <input
                type="date"
                className={inputClassName}
                autoComplete="off"
                value={periodEnd}
                onChange={(e) => setPeriodEnd(e.target.value)}
              />
            </label>
            <Button onClick={handleCreateCycle} loading={creatingCycle}>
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
              description={t('Create the first cycle above; it starts as a DRAFT.', 'أنشئ أول دورة أعلاه؛ تبدأ كمسودة.')}
            />
          ) : (
            <DataTable
              columns={cycleColumns}
              data={cycles}
              getRowId={(cycle) => cycle.id}
              bordered
              isArabic={isArabic}
            />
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
                : t('Self and manager ratings for this cycle. Employees see these only after RELEASED.', 'التقييمات الذاتية وتقييمات المدير لهذه الدورة. لا يراها الموظفون إلا بعد النشر.')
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
              <div className="rounded-xl border border-line bg-surface-card overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent border-line">
                      <TableHead>{t('Employee', 'الموظف')}</TableHead>
                      <TableHead>{t('Self', 'الذاتي')}</TableHead>
                      <TableHead>{t('Manager', 'المدير')}</TableHead>
                      <TableHead>{t('Final', 'النهائي')}</TableHead>
                      {selectedCycle.status === 'CALIBRATION' && (
                        <TableHead>{t('Calibrate', 'معايرة')}</TableHead>
                      )}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {evaluations.map((row) => {
                      const draft = calibrationDrafts[row.userId] ?? { rating: '', comments: '' };
                      return (
                        <TableRow key={row.id} className="align-top">
                          <TableCell>
                            <div className="font-medium text-ink-primary">
                              {row.employee?.fullName ?? row.userId}
                            </div>
                            <div className="text-xs text-ink-muted">
                              {row.employee?.department ?? ''}
                            </div>
                          </TableCell>
                          <TableCell className="text-ink-secondary">
                            {ratingText(row.selfRating)}
                          </TableCell>
                          <TableCell className="text-ink-secondary">
                            {ratingText(row.managerRating)}
                          </TableCell>
                          <TableCell className="text-ink-secondary">
                            {ratingText(row.finalRating)}
                          </TableCell>
                          {selectedCycle.status === 'CALIBRATION' && (
                            <TableCell>
                              <div className="flex items-center gap-2">
                                <Select
                                  value={draft.rating}
                                  onChange={(e) =>
                                    setCalibrationDrafts((prev) => ({
                                      ...prev,
                                      [row.userId]: { ...draft, rating: e.target.value },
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
                                <Button
                                  size="sm"
                                  onClick={() => void handleCalibrate(row)}
                                  loading={busyKey === `calibrate-${row.userId}`}
                                >
                                  {t('Save', 'حفظ')}
                                </Button>
                              </div>
                            </TableCell>
                          )}
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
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
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[auto_1fr_auto_auto] lg:items-end">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-ink-secondary">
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
              <span className="mb-1 block text-xs font-medium text-ink-secondary">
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
                <span className="mb-1 block text-xs font-medium text-ink-secondary">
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
                <span className="mb-1 block text-xs font-medium text-ink-secondary">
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
              <span className="mb-1 block text-xs font-medium text-ink-secondary">
                {t('Period', 'الفترة')}
              </span>
              <input
                className={inputClassName}
                value={goalPeriod}
                onChange={(e) => setGoalPeriod(e.target.value)}
                placeholder="2026-Q1"
              />
            </label>
            <Button onClick={handleCreateGoal} loading={creatingGoal}>
              <Target size={14} aria-hidden="true" />
              {t('Add goal', 'إضافة هدف')}
            </Button>
          </div>

          {goals.length === 0 ? (
            <EmptyState
              icon={<Target size={20} aria-hidden="true" />}
              title={t('No goals yet', 'لا أهداف بعد')}
            />
          ) : (
            <ul className="divide-y divide-line/60">
              {goals.map((goal: PerformanceGoal) => (
                <li key={goal.id} className="flex flex-wrap items-center gap-2 py-2.5">
                  <Badge tone={goal.level === 'COMPANY' ? 'brand' : goal.level === 'TEAM' ? 'info' : 'warning'}>
                    {goal.level}
                  </Badge>
                  <span className="font-medium text-ink-primary">{goal.title}</span>
                  <span className="text-xs text-ink-muted">
                    {goal.period}
                    {goal.owner ? ` · ${goal.owner.fullName}` : ''}
                    {goal.department ? ` · ${goal.department}` : ''}
                    {goal.targetValue !== null
                      ? ` · ${goal.currentValue ?? 0}/${goal.targetValue}${goal.unit ?? ''}`
                      : ''}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
};
