import React, { useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { ChevronRight, Users } from 'lucide-react';
import {
  WorkspaceMemberRecord,
  WorkspaceMemberRole,
  WorkspaceMemberStatus,
} from '../../api/workspacesApi';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card, CardContent, CardHeader } from '../ui/Card';
import { Select } from '../ui/FormControls';
import { EmptyState } from '../ui/StateNotice';
import { Avatar } from '../ui/Avatar';
import { DataTable, DataTableColumnHeader, compactTableClassName } from '../ui/DataTable';
import { DetailDrawer, DetailField, DetailFieldGrid } from '../ui/DetailDrawer';
import { cn } from '../ui/cn';
import { isFormDirty } from '../../utils/dirtyForm';
import { formatEnumLabel } from '../../utils/format';

export type MemberDraftMap = Record<
  string,
  { role: WorkspaceMemberRole; status: WorkspaceMemberStatus; reportsToMembershipId: string }
>;

/** Distinct-color role pill: OWNER violet, HR_ADMIN sky, MANAGER amber, EMPLOYEE teal. */
function RolePill({ role }: { role: WorkspaceMemberRole }) {
  const tone =
    role === 'OWNER'
      ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300'
      : role === 'HR_ADMIN'
        ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
        : role === 'MANAGER'
          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
          : 'bg-teal-500/15 text-teal-700 dark:text-teal-300';
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap',
        tone,
      )}
    >
      {formatEnumLabel(role)}
    </span>
  );
}

/** Distinct-color status pill: ACTIVE emerald, SUSPENDED rose, INVITED amber. */
function MemberStatusPill({ status }: { status: WorkspaceMemberStatus }) {
  return (
    <Badge
      tone={status === 'ACTIVE' ? 'success' : status === 'SUSPENDED' ? 'danger' : 'warning'}
      className="rounded-full"
    >
      {formatEnumLabel(status)}
    </Badge>
  );
}

function memberDisplayName(m: WorkspaceMemberRecord): string {
  return m.user.fullName || `${m.user.firstName} ${m.user.lastName}`;
}

interface WorkspaceMembersPanelProps {
  isArabic: boolean;
  workspaceName: string;
  members: WorkspaceMemberRecord[];
  memberDrafts: MemberDraftMap;
  setMemberDrafts: React.Dispatch<React.SetStateAction<MemberDraftMap>>;
  isOwner: boolean;
  busy: boolean;
  onSaveMember: (membershipId: string) => Promise<void>;
}

export const WorkspaceMembersPanel: React.FC<WorkspaceMembersPanelProps> = ({
  isArabic,
  workspaceName,
  members,
  memberDrafts,
  setMemberDrafts,
  isOwner,
  busy,
  onSaveMember,
}) => {
  const [memberStep, setMemberStep] = useState<'all' | 'active' | 'suspended'>('all');
  // Design A+C: row click opens the detail drawer; role/status/reports-to
  // editing and the solid Save action live there, not in table rows.
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const activeCount = members.filter((m) => m.status === 'ACTIVE').length;
  const suspendedCount = members.filter((m) => m.status === 'SUSPENDED').length;
  const visibleMembers =
    memberStep === 'active'
      ? members.filter((m) => m.status === 'ACTIVE')
      : memberStep === 'suspended'
        ? members.filter((m) => m.status === 'SUSPENDED')
        : members;

  const selectedMember = selectedMemberId
    ? (members.find((m) => m.id === selectedMemberId) ?? null)
    : null;
  const selectedDraft = selectedMember
    ? (memberDrafts[selectedMember.id] ?? {
        role: selectedMember.role,
        status: selectedMember.status,
        reportsToMembershipId: selectedMember.reportsToMembershipId || '',
      })
    : null;
  const selectedMemberDirty = selectedMember
    ? isFormDirty(
        {
          role: selectedMember.role,
          status: selectedMember.status,
          reportsToMembershipId: selectedMember.reportsToMembershipId || '',
        },
        selectedDraft ?? {},
      )
    : false;
  const selectedLockedForNonOwner =
    selectedMember !== null &&
    !isOwner &&
    (selectedMember.role === 'OWNER' || selectedMember.role === 'HR_ADMIN');
  const selectedReportsTo = selectedMember?.reportsTo
    ? selectedMember.reportsTo.user.fullName ||
      `${selectedMember.reportsTo.user.firstName} ${selectedMember.reportsTo.user.lastName}`
    : null;

  const memberColumns = useMemo<ColumnDef<WorkspaceMemberRecord>[]>(
    () => [
      {
        id: 'member',
        accessorFn: (m) => memberDisplayName(m),
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'العضو' : 'Member'} />
        ),
        meta: { label: isArabic ? 'العضو' : 'Member' },
        cell: ({ row }) => {
          const m = row.original;
          const memberName = memberDisplayName(m);
          return (
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar name={memberName} size="md" />
              <div className="flex flex-col min-w-0">
                <span className="font-semibold text-ink-primary truncate">{memberName}</span>
                <span className="text-[11px] text-ink-muted truncate">{m.user.email}</span>
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'role',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'الدور' : 'Role'} />
        ),
        meta: { label: isArabic ? 'الدور' : 'Role' },
        cell: ({ row }) => <RolePill role={row.original.role} />,
      },
      {
        accessorKey: 'status',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'الحالة' : 'Status'} />
        ),
        meta: { label: isArabic ? 'الحالة' : 'Status' },
        cell: ({ row }) => <MemberStatusPill status={row.original.status} />,
      },
      {
        id: 'reportsTo',
        accessorFn: (m) =>
          m.reportsTo
            ? m.reportsTo.user.fullName ||
              `${m.reportsTo.user.firstName} ${m.reportsTo.user.lastName}`
            : '',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'يرفع تقاريره إلى' : 'Reports To'}
          />
        ),
        meta: {
          label: isArabic ? 'يرفع تقاريره إلى' : 'Reports To',
          cellClassName: 'text-ink-secondary max-w-[200px]',
        },
        cell: ({ row }) => {
          const reportsTo = row.original.reportsTo;
          const label = reportsTo
            ? reportsTo.user.fullName ||
              `${reportsTo.user.firstName} ${reportsTo.user.lastName}`
            : isArabic
              ? 'بدون مدير'
              : 'None';
          return (
            <span className="block truncate" title={label}>
              {label}
            </span>
          );
        },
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
    <div className="space-y-4">
      <div className="inline-flex flex-wrap items-center gap-1.5 p-1.5 rounded-2xl bg-surface-subtle border border-line">
        {(
          [
            {
              id: 'all',
              en: `1. All Members (${members.length})`,
              ar: `1. جميع الأعضاء (${members.length})`,
            },
            {
              id: 'active',
              en: `2. Active (${activeCount})`,
              ar: `2. النشطون (${activeCount})`,
            },
            {
              id: 'suspended',
              en: `3. Suspended (${suspendedCount})`,
              ar: `3. المعلّقون (${suspendedCount})`,
            },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => { setMemberStep(tab.id); setSelectedMemberId(null); }}
            className={cn(
              'px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer',
              memberStep === tab.id
                ? 'bg-brand-600 text-white shadow-sm dark:bg-brand-400 dark:text-[#041122]'
                : 'text-ink-secondary hover:text-ink-primary hover:bg-surface-card',
            )}
          >
            {isArabic ? tab.ar : tab.en}
          </button>
        ))}
      </div>

      <Card>
        <CardHeader
          title={`${workspaceName} — ${isArabic ? 'الأعضاء والأدوار' : 'Members & Roles'}`}
          subtitle={
            isArabic
              ? 'إدارة صلاحيات الأعضاء وهيكل التقارير في هذه الشركة.'
              : 'Manage member roles, status, and reporting hierarchy for this company.'
          }
          action={
            <Badge tone="neutral" className="tabular-nums">
              {visibleMembers.length} {isArabic ? 'عضو' : 'members'}
            </Badge>
          }
        />

        <CardContent>
          {visibleMembers.length === 0 ? (
            <EmptyState
              icon={<Users size={20} />}
              title={
                memberStep === 'suspended'
                  ? isArabic
                    ? 'لا يوجد أعضاء معلّقون في مساحة العمل هذه.'
                    : 'No suspended members in this workspace.'
                  : isArabic
                    ? 'لا يوجد أعضاء في مساحة العمل هذه بعد.'
                    : 'No members in this workspace yet.'
              }
            />
          ) : (
            <>
              {/* Mobile compact rows (< md): tap opens the detail drawer */}
              <div className="md:hidden divide-y divide-line/80">
                {visibleMembers.map((m) => {
                  const memberName = memberDisplayName(m);
                  return (
                    <button
                      key={`mobile-mem-${m.id}`}
                      type="button"
                      onClick={() => setSelectedMemberId(m.id)}
                      aria-label={
                        isArabic
                          ? `فتح تفاصيل العضو ${memberName}`
                          : `Open member details for ${memberName}`
                      }
                      className={cn(
                        'flex w-full items-center gap-2.5 px-1 py-2.5 text-start transition-colors hover:bg-surface-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400',
                        selectedMemberId === m.id && 'bg-brand-50/70 dark:bg-brand-400/10',
                      )}
                    >
                      <Avatar name={memberName} size="md" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-ink-primary">
                          {memberName}
                        </span>
                        <span className="mt-0.5 block truncate text-[11px] text-ink-muted">
                          {m.user.email}
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-1.5">
                          <RolePill role={m.role} />
                          <MemberStatusPill status={m.status} />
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

              {/* Desktop compact table (>= md) */}
              <DataTable
                columns={memberColumns}
                data={visibleMembers}
                getRowId={(m) => m.id}
                enableColumnVisibility
                pageSize={15}
                isArabic={isArabic}
                containerClassName="hidden md:block"
                tableClassName={cn(compactTableClassName, 'min-w-[680px]')}
                onRowClick={(m) => setSelectedMemberId(m.id)}
                rowClassName={(m) =>
                  selectedMemberId === m.id ? 'bg-brand-50/70 dark:bg-brand-400/10' : ''
                }
              />
          </>
        )}
      </CardContent>
    </Card>

      {/* Detail drawer (Design C): full member detail, role/status/reports-to
          editing, prominent solid Save footer. onSaveMember is unchanged. */}
      {selectedMember && selectedDraft && (
        <DetailDrawer
          open={true}
          onClose={() => setSelectedMemberId(null)}
          closeLabel={isArabic ? 'إغلاق التفاصيل' : 'Close details'}
          title={
            <span className="flex items-center gap-3">
              <Avatar name={memberDisplayName(selectedMember)} size="lg" />
              <span className="min-w-0">
                <span className="block truncate">{memberDisplayName(selectedMember)}</span>
                <span className="block text-xs font-medium text-ink-muted truncate">
                  {selectedMember.user.email}
                </span>
              </span>
            </span>
          }
          footer={
            <Button
              variant="primary"
              size="md"
              className="w-full font-semibold"
              disabled={busy || selectedLockedForNonOwner || !selectedMemberDirty}
              onClick={() => void onSaveMember(selectedMember.id)}
            >
              {isArabic ? 'حفظ' : 'Save'}
            </Button>
          }
        >
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <RolePill role={selectedMember.role} />
              <MemberStatusPill status={selectedMember.status} />
            </div>
            <DetailFieldGrid>
              {selectedMember.jobTitle && (
                <DetailField label={isArabic ? 'المسمى الوظيفي' : 'Job title'}>
                  <span className="break-words">{selectedMember.jobTitle}</span>
                </DetailField>
              )}
              {selectedMember.department && (
                <DetailField label={isArabic ? 'القسم' : 'Department'}>
                  <span className="break-words">{selectedMember.department}</span>
                </DetailField>
              )}
              {selectedMember.employeeId && (
                <DetailField label={isArabic ? 'رقم الموظف' : 'Employee ID'}>
                  <span className="tabular-nums">{selectedMember.employeeId}</span>
                </DetailField>
              )}
              <DetailField label={isArabic ? 'العمل عن بُعد' : 'Remote allowed'}>
                {selectedMember.isRemoteAllowed
                  ? isArabic
                    ? 'نعم'
                    : 'Yes'
                  : isArabic
                    ? 'لا'
                    : 'No'}
              </DetailField>
              <DetailField label={isArabic ? 'يرفع تقاريره إلى' : 'Reports To'}>
                <span className="break-words">
                  {selectedReportsTo ?? (isArabic ? 'بدون مدير' : 'None')}
                </span>
              </DetailField>
            </DetailFieldGrid>

            <div className="space-y-4 border-t border-line pt-4">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted mb-1.5">
                  {isArabic ? 'الدور' : 'Role'}
                </label>
                <Select
                  aria-label={
                    isArabic
                      ? `الدور لـ ${memberDisplayName(selectedMember)}`
                      : `Role for ${memberDisplayName(selectedMember)}`
                  }
                  disabled={selectedLockedForNonOwner}
                  value={selectedDraft.role}
                  onChange={(e) =>
                    setMemberDrafts((prev) => ({
                      ...prev,
                      [selectedMember.id]: {
                        ...selectedDraft,
                        role: e.target.value as WorkspaceMemberRole,
                      },
                    }))
                  }
                  className="w-full"
                >
                  {(isOwner || selectedMember.role === 'OWNER') && (
                    <option value="OWNER">Owner</option>
                  )}
                  {(isOwner || selectedMember.role === 'HR_ADMIN') && (
                    <option value="HR_ADMIN">HR Admin</option>
                  )}
                  <option value="MANAGER">Manager</option>
                  <option value="EMPLOYEE">Employee</option>
                </Select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted mb-1.5">
                  {isArabic ? 'الحالة' : 'Status'}
                </label>
                <Select
                  aria-label={
                    isArabic
                      ? `الحالة لـ ${memberDisplayName(selectedMember)}`
                      : `Status for ${memberDisplayName(selectedMember)}`
                  }
                  disabled={selectedLockedForNonOwner}
                  value={selectedDraft.status}
                  onChange={(e) =>
                    setMemberDrafts((prev) => ({
                      ...prev,
                      [selectedMember.id]: {
                        ...selectedDraft,
                        status: e.target.value as WorkspaceMemberStatus,
                      },
                    }))
                  }
                  className="w-full"
                >
                  <option value="ACTIVE">Active</option>
                  <option value="SUSPENDED">Suspended</option>
                </Select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted mb-1.5">
                  {isArabic ? 'يرفع تقاريره إلى' : 'Reports To'}
                </label>
                <Select
                  aria-label={
                    isArabic
                      ? `المدير المباشر لـ ${memberDisplayName(selectedMember)}`
                      : `Reports to for ${memberDisplayName(selectedMember)}`
                  }
                  disabled={selectedLockedForNonOwner}
                  value={selectedDraft.reportsToMembershipId}
                  onChange={(e) =>
                    setMemberDrafts((prev) => ({
                      ...prev,
                      [selectedMember.id]: {
                        ...selectedDraft,
                        reportsToMembershipId: e.target.value,
                      },
                    }))
                  }
                  className="w-full"
                >
                  <option value="">{isArabic ? 'بدون مدير' : 'None'}</option>
                  {members
                    .filter((other) => other.id !== selectedMember.id)
                    .map((other) => (
                      <option key={other.id} value={other.id}>
                        {other.user.firstName} {other.user.lastName} ({formatEnumLabel(other.role)})
                      </option>
                    ))}
                </Select>
              </div>
            </div>
          </div>
        </DetailDrawer>
      )}
    </div>
  );
};
