import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import {
  Check,
  CheckCircle2,
  ShieldCheck,
  X,
  XCircle,
  Clock,
  Send,
  Paperclip,
  ShieldAlert,
  Calendar,
  ChevronRight,
  UserCheck,
} from 'lucide-react';
import { AdminLeaveItem } from '../data/mockAdminData';
import { PageHeader } from './ui/PageHeader';
import { Card } from './ui/Card';
import { Button } from './ui/Button';
import { Badge } from './ui/Badge';
import { ModalShell } from './ui/ModalShell';
import { EmptyState, StateNotice } from './ui/StateNotice';
import { fetchCurrentWorkspace } from '../api/workspacesApi';
import { safeExternalHref } from '../utils/safeUrl';
import { useToast } from './ui/ToastProvider';
import { DataTable, DataTableColumnHeader, compactTableClassName } from './ui/DataTable';
import { Avatar } from './ui/Avatar';
import { LeaveTypePill } from './ui/LeaveTypePill';
import { DetailDrawer, DetailField, DetailFieldGrid } from './ui/DetailDrawer';
import { formatCompactDate, formatCompactDateRange } from '../utils/compactDate';
import { formatEnumLabel } from '../utils/format';
import { FormField, textareaClassName } from './ui/FormControls';
import { cn } from './ui/cn';

interface LeavesViewProps {
  isArabic: boolean;
  requests: AdminLeaveItem[];
  onDecision: (
    id: string,
    decision: 'APPROVED' | 'REJECTED',
    comments?: string,
    isHrOverride?: boolean,
  ) => Promise<void>;
}

export const LeavesView: React.FC<LeavesViewProps> = ({ isArabic, requests, onDecision }) => {
  // The approval-pipeline copy must reflect the workspace's ACTUAL
  // leaveApprovalPolicy — the same value the Company settings page edits.
  // This banner previously hardcoded "2-Stage", contradicting workspaces
  // set to Manager Approval Only (1-Step).
  const [leavePolicy, setLeavePolicy] = useState<
    'MANAGER_ONLY' | 'MANAGER_THEN_HR' | 'HR_ONLY' | null
  >(null);
  useEffect(() => {
    let cancelled = false;
    fetchCurrentWorkspace()
      .then((current) => {
        if (!cancelled) {
          setLeavePolicy(current.workspace.leaveApprovalPolicy ?? 'MANAGER_ONLY');
        }
      })
      .catch(() => {
        // Policy unknown: the badge falls back to a neutral label rather
        // than claiming a pipeline the workspace may not use.
        if (!cancelled) setLeavePolicy(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  const [activeTab, setActiveTab] = useState<'PENDING' | 'HISTORY'>('PENDING');
  const toast = useToast();
  const [pendingId, setPendingId] = useState<string | null>(null);
  // Design A+C: row click opens the detail drawer; actions live inside it.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const pendingRef = useRef(false);

  // Rejection Dialog State
  const [rejectingItem, setRejectingItem] = useState<AdminLeaveItem | null>(null);
  const [rejectionComments, setRejectionComments] = useState<string>('');

  const handleDecision = async (
    id: string,
    decision: 'APPROVED' | 'REJECTED',
    comments?: string,
    isHrOverride?: boolean,
  ) => {
    if (pendingRef.current) return;
    pendingRef.current = true;
    setPendingId(id);
    try {
      await onDecision(id, decision, comments, isHrOverride);
      setSelectedId(null);
      if (rejectingItem) {
        setRejectingItem(null);
        setRejectionComments('');
      }
      toast.success(
        decision === 'APPROVED'
          ? isArabic
            ? 'تمت الموافقة على طلب الإجازة.'
            : 'Leave request approved.'
          : isArabic
            ? 'تم رفض طلب الإجازة.'
            : 'Leave request rejected.',
      );
    } catch (requestError) {
      toast.error(
        requestError instanceof Error
          ? requestError.message
          : isArabic
            ? 'تعذر حفظ قرار الإجازة.'
            : 'Unable to save this leave decision.',
      );
    } finally {
      pendingRef.current = false;
      setPendingId(null);
    }
  };

  const isPendingStatus = (status: string) =>
    status === 'PENDING' || status === 'PENDING_MANAGER' || status === 'PENDING_HR';

  const pendingRequests = requests.filter((r) => isPendingStatus(r.status));
  const historyRequests = requests.filter((r) => !isPendingStatus(r.status));
  const displayedRequests = activeTab === 'PENDING' ? pendingRequests : historyRequests;
  const selectedItem = selectedId
    ? (requests.find((r) => r.id === selectedId) ?? null)
    : null;

  const renderStatusBadge = (req: AdminLeaveItem, variant: 'full' | 'compact' = 'full') => {
    if (req.status === 'PENDING_MANAGER' || (req.status === 'PENDING' && req.stage === 'STAGE_1_MANAGER')) {
      return (
        <Badge tone="warning" className="gap-1.5 rounded-full">
          <Clock size={11} aria-hidden="true" />
          <span>
            {variant === 'compact'
              ? isArabic
                ? 'المرحلة 1 · المدير'
                : 'Stage 1 · Manager'
              : isArabic
                ? 'المرحلة 1: مراجعة المدير المباشر'
                : 'Stage 1: Line Manager Review'}
          </span>
        </Badge>
      );
    }

    if (req.status === 'PENDING_HR' || (req.status === 'PENDING' && req.stage === 'STAGE_2_HR')) {
      return (
        <div className="flex flex-col items-start gap-1">
          <Badge tone="info" className="gap-1.5 rounded-full">
            <UserCheck size={11} aria-hidden="true" />
            <span>
              {variant === 'compact'
                ? isArabic
                  ? 'المرحلة 2 · الموارد البشرية'
                  : 'Stage 2 · HR Final'
                : isArabic
                  ? 'المرحلة 2: اعتماد الموارد البشرية'
                  : 'Stage 2: HR Final Approval'}
            </span>
          </Badge>
          {variant === 'full' && req.managerReviewedByName && (
            <span className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold px-1">
              {isArabic ? `✓ تم التأييد من ${req.managerReviewedByName}` : `✓ Endorsed by ${req.managerReviewedByName}`}
            </span>
          )}
          {variant === 'full' && req.routedDirectlyToHr && (
            <span className="text-xs text-purple-700 dark:text-purple-300 font-semibold px-1">
              {isArabic ? 'تحويل مباشر (بدون مدير مباشر)' : 'Direct to HR (Manager / Executive)'}
            </span>
          )}
        </div>
      );
    }

    if (req.status === 'APPROVED') {
      return (
        <Badge tone="success" className="gap-1.5 rounded-full">
          <CheckCircle2 size={11} aria-hidden="true" />
          <span>{isArabic ? 'معتمد نهائياً' : 'Approved'}</span>
        </Badge>
      );
    }

    if (req.status === 'REJECTED') {
      return (
        <Badge tone="danger" className="gap-1.5 rounded-full">
          <XCircle size={11} aria-hidden="true" />
          <span>{isArabic ? 'مرفوض' : 'Rejected'}</span>
        </Badge>
      );
    }

    if (req.status === 'CANCELLED') {
      return (
        <Badge tone="neutral" className="gap-1.5 rounded-full">
          <XCircle size={11} aria-hidden="true" />
          <span>{isArabic ? 'ملغي من الموظف' : 'Cancelled'}</span>
        </Badge>
      );
    }

    return null;
  };

  const closeRejectionModal = () => {
    if (rejectingItem && pendingId === rejectingItem.id) return;
    setRejectingItem(null);
    setRejectionComments('');
  };

  const leaveColumns = useMemo<ColumnDef<AdminLeaveItem>[]>(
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
          const req = row.original;
          return (
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar name={req.employeeName} size="md" />
              <div className="flex flex-col min-w-0">
                <span className="font-semibold text-ink-primary truncate">
                  {req.employeeName}
                </span>
                <span className="text-[11px] text-ink-muted tabular-nums truncate">
                  {req.employeeId} · {req.department}
                </span>
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'type',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'النوع' : 'Type'}
          />
        ),
        meta: { label: isArabic ? 'نوع الإجازة' : 'Leave Type' },
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5 flex-nowrap">
            <LeaveTypePill type={row.original.type} />
            {row.original.isHalfDay && (
              <Badge tone="info" className="rounded-full">0.5</Badge>
            )}
          </div>
        ),
      },
      {
        accessorKey: 'startDate',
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
          formatCompactDateRange(row.original.startDate, row.original.endDate, {
            daysCount: row.original.daysCount,
            isArabic,
          }),
      },
      {
        accessorKey: 'status',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'المرحلة' : 'Stage'}
          />
        ),
        meta: { label: isArabic ? 'مرحلة الاعتماد' : 'Approval Stage' },
        cell: ({ row }) => renderStatusBadge(row.original, 'compact'),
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
          <p className="truncate text-ink-secondary" title={row.original.reason}>
            {row.original.reason}
          </p>
        ),
      },
      {
        id: 'open',
        enableSorting: false,
        enableHiding: false,
        header: () => <span className="sr-only">{isArabic ? 'فتح التفاصيل' : 'Open details'}</span>,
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
    // renderStatusBadge is recreated per render; isArabic drives its copy.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isArabic],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={isArabic ? 'اعتمادات الإجازات' : 'Leave Approvals'}
        subtitle={
          leavePolicy === 'MANAGER_ONLY'
            ? isArabic
              ? 'مراجعة طلبات الإجازات — الاعتماد على المدير المباشر فقط (خطوة واحدة)'
              : 'Review employee leave requests — manager approval only (1-step)'
            : leavePolicy === 'HR_ONLY'
              ? isArabic
                ? 'مراجعة طلبات الإجازات — الاعتماد على الموارد البشرية فقط (خطوة واحدة)'
                : 'Review employee leave requests — HR approval only (1-step)'
              : isArabic
                ? 'مراجعة طلبات الإجازات عبر خط الموافقات الثنائي (المدير المباشر ثم الموارد البشرية)'
                : 'Review employee leave requests across the 2-stage line manager and HR approval pipeline'
        }
        badge={
          <Badge tone="brand" className="gap-1.5">
            <Send size={11} aria-hidden="true" />
            <span>
              {leavePolicy === 'MANAGER_ONLY'
                ? isArabic
                  ? 'اعتماد المدير فقط (خطوة واحدة) مفعّل'
                  : 'Manager Approval Only (1-Step)'
                : leavePolicy === 'HR_ONLY'
                  ? isArabic
                    ? 'اعتماد الموارد البشرية فقط (خطوة واحدة) مفعّل'
                    : 'HR Approval Only (1-Step)'
                  : leavePolicy === 'MANAGER_THEN_HR'
                    ? isArabic
                      ? 'خط موافقات ثنائي المراحل مفعّل'
                      : '2-Stage Approval Pipeline Active'
                    : isArabic
                      ? 'خط موافقات الإجازات'
                      : 'Leave Approval Pipeline'}
            </span>
          </Badge>
        }
      />

      <StateNotice tone="info">
        {isArabic
          ? 'يطلب الموظفون الإجازات من تطبيق Hazir للجوال — هذه الصفحة لمراجعة الطلبات واعتمادها فقط.'
          : 'Employees request leave from the Hazir mobile app — this page is only for reviewing and approving requests.'}
      </StateNotice>

      {/* Tab Filter Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => { setActiveTab('PENDING'); setSelectedId(null); }}
            className={cn(
              'min-h-[38px] px-4 py-2 rounded-xl text-xs font-semibold transition-all tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400',
              activeTab === 'PENDING'
                ? 'bg-brand-600 text-white shadow-sm dark:bg-brand-400 dark:text-[#041122]'
                : 'bg-surface-card text-ink-secondary border border-line hover:bg-surface-subtle hover:text-ink-primary',
            )}
          >
            {isArabic ? 'الطلبات المعلقة للاعتماد' : 'Pending Approvals Queue'} ({pendingRequests.length})
          </button>
          <button
            type="button"
            onClick={() => { setActiveTab('HISTORY'); setSelectedId(null); }}
            className={cn(
              'min-h-[38px] px-4 py-2 rounded-xl text-xs font-semibold transition-all tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400',
              activeTab === 'HISTORY'
                ? 'bg-brand-600 text-white shadow-sm dark:bg-brand-400 dark:text-[#041122]'
                : 'bg-surface-card text-ink-secondary border border-line hover:bg-surface-subtle hover:text-ink-primary',
            )}
          >
            {isArabic ? 'سجل القرارات السابقة' : 'Reviewed History'} ({historyRequests.length})
          </button>
        </div>
      </div>

      {/* Requests Container */}
      <Card className="p-4 sm:p-6">
        {displayedRequests.length === 0 ? (
          <EmptyState
            icon={<Calendar size={20} aria-hidden="true" />}
            title={isArabic ? 'لا توجد طلبات في هذه القائمة.' : 'No leave requests in this queue.'}
            description={
              activeTab === 'PENDING'
                ? isArabic
                  ? 'تمت مراجعة جميع طلبات الإجازات المعلقة.'
                  : 'All pending leave requests have been reviewed.'
                : isArabic
                  ? 'سيظهر سجل الطلبات المعتمدة أو المرفوضة هنا.'
                  : 'Approved, rejected, or cancelled leave decisions will appear here.'
            }
          />
        ) : (
          <>
            {/* Mobile compact rows (< md): tap opens the detail drawer */}
            <div className="md:hidden divide-y divide-line/80">
              {displayedRequests.map((req) => (
                <button
                  key={`mobile-leave-${req.id}`}
                  type="button"
                  onClick={() => setSelectedId(req.id)}
                  aria-label={
                    isArabic
                      ? `فتح تفاصيل طلب إجازة ${req.employeeName}`
                      : `Open leave request details for ${req.employeeName}`
                  }
                  className={cn(
                    'flex w-full items-center gap-2.5 px-1 py-2.5 text-start transition-colors hover:bg-surface-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400',
                    selectedId === req.id && 'bg-brand-50/70 dark:bg-brand-400/10',
                  )}
                >
                  <Avatar name={req.employeeName} size="md" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-semibold text-ink-primary">
                        {req.employeeName}
                      </span>
                      <LeaveTypePill type={req.type} className="shrink-0" />
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-ink-muted tabular-nums">
                      {req.employeeId} · {req.department} ·{' '}
                      {formatCompactDateRange(req.startDate, req.endDate, {
                        daysCount: req.daysCount,
                        isArabic,
                      })}
                    </span>
                    <span className="mt-1 block">
                      {renderStatusBadge(req, 'compact')}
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
              columns={leaveColumns}
              data={displayedRequests}
              getRowId={(req) => req.id}
              enableColumnVisibility
              pageSize={15}
              isArabic={isArabic}
              containerClassName="hidden md:block"
              tableClassName={cn(compactTableClassName, 'min-w-[680px]')}
              onRowClick={(req) => setSelectedId(req.id)}
              rowClassName={(req) =>
                selectedId === req.id
                  ? 'bg-brand-50/70 dark:bg-brand-400/10'
                  : ''
              }
            />
          </>
        )}
      </Card>

      {/* Detail drawer (Design C): full details + Design B actions */}
      {selectedItem && (
        <DetailDrawer
          open={true}
          onClose={() => {
            if (pendingId === selectedItem.id) return;
            setSelectedId(null);
          }}
          interactionSuspended={rejectingItem !== null}
          closeLabel={isArabic ? 'إغلاق التفاصيل' : 'Close details'}
          title={
            <span className="flex items-center gap-3">
              <Avatar name={selectedItem.employeeName} size="lg" />
              <span className="min-w-0">
                <span className="block truncate">{selectedItem.employeeName}</span>
                <span className="block text-xs font-medium text-ink-muted tabular-nums">
                  {selectedItem.employeeId} · {selectedItem.department}
                </span>
              </span>
            </span>
          }
          footer={
            isPendingStatus(selectedItem.status) ? (
              <div className="flex flex-wrap items-center gap-2">
                {selectedItem.status === 'PENDING_MANAGER' ? (
                  <Button
                    variant="warning"
                    size="md"
                    className="flex-1 min-w-[140px] font-semibold"
                    loading={pendingId === selectedItem.id}
                    disabled={pendingId !== null}
                    onClick={() =>
                      void handleDecision(selectedItem.id, 'APPROVED', undefined, true)
                    }
                    title={
                      isArabic
                        ? 'تجاوز مدير الخط والاعتماد كمسؤول موارد بشرية'
                        : 'Approve directly as HR Admin'
                    }
                  >
                    <ShieldCheck size={15} aria-hidden="true" />
                    {isArabic ? 'تجاوز واعتماد' : 'HR Override'}
                  </Button>
                ) : (
                  <Button
                    variant="success"
                    size="md"
                    className="flex-1 min-w-[120px] font-semibold"
                    loading={pendingId === selectedItem.id}
                    disabled={pendingId !== null}
                    onClick={() => void handleDecision(selectedItem.id, 'APPROVED')}
                  >
                    <Check size={15} strokeWidth={3} aria-hidden="true" />
                    {isArabic ? 'اعتماد' : 'Approve'}
                  </Button>
                )}
                <Button
                  variant="danger"
                  size="md"
                  className="flex-1 min-w-[110px] font-semibold"
                  disabled={pendingId !== null}
                  onClick={() => setRejectingItem(selectedItem)}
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
              <LeaveTypePill type={selectedItem.type} />
              {selectedItem.isHalfDay && (
                <Badge tone="info" className="rounded-full">
                  {isArabic
                    ? 'نصف يوم'
                    : `0.5 Day (${selectedItem.halfDayPeriod || 'Day'})`}
                </Badge>
              )}
              {renderStatusBadge(selectedItem)}
            </div>

            <DetailFieldGrid>
              <DetailField label={isArabic ? 'الفترة' : 'Date range'}>
                <span className="font-semibold tabular-nums">
                  {formatCompactDateRange(selectedItem.startDate, selectedItem.endDate, { isArabic })}
                </span>
                <span className="text-ink-secondary tabular-nums">
                  {' · '}
                  {selectedItem.daysCount} {isArabic ? 'أيام' : 'days'}
                </span>
              </DetailField>
              <DetailField label={isArabic ? 'تاريخ التقديم' : 'Applied on'}>
                <span className="tabular-nums">
                  {formatCompactDate(selectedItem.appliedOn, isArabic)}
                </span>
              </DetailField>
            </DetailFieldGrid>

            {selectedItem.reason && (
              <DetailField label={isArabic ? 'السبب' : 'Reason'}>
                <p className="whitespace-pre-wrap text-ink-secondary">
                  {selectedItem.reason}
                </p>
              </DetailField>
            )}

            {(() => {
              const href = safeExternalHref(selectedItem.attachmentUrl);
              return href ? (
                <DetailField label={isArabic ? 'المرفق الداعم' : 'Supporting proof'}>
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-semibold text-brand-600 dark:text-brand-400 hover:underline"
                  >
                    <Paperclip size={14} aria-hidden="true" />
                    <span>{isArabic ? 'عرض المرفق' : 'View attachment'}</span>
                  </a>
                </DetailField>
              ) : null;
            })()}

            {selectedItem.managerReviewedByName && (
              <DetailField label={isArabic ? 'تم التأييد من' : 'Endorsed by'}>
                {selectedItem.managerReviewedByName}
              </DetailField>
            )}

            {selectedItem.managerComments?.trim() && (
              <DetailField label={isArabic ? 'ملاحظات المدير' : 'Manager note'}>
                <p className="whitespace-pre-wrap text-ink-secondary">
                  {selectedItem.managerComments}
                </p>
              </DetailField>
            )}

            {selectedItem.hrComments?.trim() &&
              selectedItem.hrComments !== selectedItem.rejectionReason && (
                <DetailField label={isArabic ? 'ملاحظات الموارد البشرية' : 'HR note'}>
                  <p className="whitespace-pre-wrap text-ink-secondary">
                    {selectedItem.hrComments}
                  </p>
                </DetailField>
              )}

            {selectedItem.rejectionReason?.trim() && (
              <DetailField label={isArabic ? 'سبب الرفض' : 'Rejection reason'}>
                <p className="whitespace-pre-wrap font-medium text-rose-700 dark:text-rose-300">
                  {selectedItem.rejectionReason}
                </p>
              </DetailField>
            )}
          </div>
        </DetailDrawer>
      )}

      {/* Rejection Reason Modal */}
      {rejectingItem && (
        <ModalShell
          open={true}
          onClose={closeRejectionModal}
          maxWidthClass="max-w-md"
          closeLabel={isArabic ? 'إغلاق نافذة الرفض' : 'Close rejection modal'}
          title={
            <span className="flex items-center gap-2 text-rose-700 dark:text-rose-400">
              <ShieldAlert size={18} aria-hidden="true" />
              <span>{isArabic ? 'رفض طلب الإجازة' : 'Reject Leave Request'}</span>
            </span>
          }
          subtitle={
            <span className="tabular-nums">
              {isArabic
                ? `أنت على وشك رفض طلب إجازة ${rejectingItem.employeeName} (${formatEnumLabel(rejectingItem.type)} - ${rejectingItem.daysCount} أيام).`
                : `You are rejecting ${rejectingItem.employeeName}'s ${formatEnumLabel(rejectingItem.type)} request (${rejectingItem.daysCount} days).`}
            </span>
          }
          footer={
            <div className="flex items-center justify-end gap-2">
              <Button
                variant="outline"
                size="md"
                disabled={pendingId === rejectingItem.id}
                onClick={closeRejectionModal}
              >
                {isArabic ? 'إلغاء' : 'Cancel'}
              </Button>
              <Button
                variant="danger-soft"
                size="md"
                disabled={!rejectionComments.trim() || pendingId === rejectingItem.id}
                loading={pendingId === rejectingItem.id}
                onClick={() =>
                  void handleDecision(rejectingItem.id, 'REJECTED', rejectionComments.trim())
                }
              >
                {isArabic ? 'تأكيد الرفض' : 'Confirm Rejection'}
              </Button>
            </div>
          }
        >
          <FormField
            label={isArabic ? 'سبب الرفض' : 'Rejection Reason'}
            htmlFor="leave-rejection-reason"
            required
          >
            <textarea
              id="leave-rejection-reason"
              required
              rows={3}
              value={rejectionComments}
              onChange={(e) => setRejectionComments(e.target.value)}
              placeholder={
                isArabic
                  ? 'سبب الرفض (مثال: ضغط عمل خلال فترة الإصدار، يرجى التنسيق مجدداً)...'
                  : 'Rejection reason (e.g. Schedule conflict with release sprint)...'
              }
              className={textareaClassName}
            />
          </FormField>
        </ModalShell>
      )}
    </div>
  );
};
