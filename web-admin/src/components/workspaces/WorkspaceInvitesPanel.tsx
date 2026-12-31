import React, { useId, useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { Check, ChevronRight, Copy, MailPlus, RefreshCw } from 'lucide-react';
import {
  WorkspaceDepartmentRecord,
  WorkspaceInviteRecord,
  WorkspaceInviteStatus,
  WorkspaceMemberRecord,
  WorkspaceMemberRole,
} from '../../api/workspacesApi';
import type { AdminBranch } from '../../data/mockAdminData';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { FormField, inputClassName, Select } from '../ui/FormControls';
import { PhoneNumberInput } from '../ui/PhoneNumberInput';
import { EmptyState } from '../ui/StateNotice';
import { Avatar } from '../ui/Avatar';
import { DataTable, DataTableColumnHeader, compactTableClassName } from '../ui/DataTable';
import { DetailDrawer, DetailField, DetailFieldGrid } from '../ui/DetailDrawer';
import { formatCompactDate } from '../../utils/compactDate';
import { formatEnumLabel } from '../../utils/format';
import { cn } from '../ui/cn';
import { PillTabs } from '../ui/PillTabs';

export function computeClientInviteStatus(inv: WorkspaceInviteRecord): WorkspaceInviteStatus {
  if (inv.acceptedAt) return 'ACCEPTED';
  if (inv.revokedAt) return 'REVOKED';
  if (new Date(inv.expiresAt).getTime() <= Date.now()) return 'EXPIRED';
  return 'PENDING';
}

function inviteDisplayName(inv: WorkspaceInviteRecord): string {
  const full = [inv.firstName, inv.lastName].filter(Boolean).join(' ').trim();
  return full || inv.email;
}

/** Distinct-color status pill: PENDING amber, ACCEPTED emerald, REVOKED rose, EXPIRED neutral. */
function InviteStatusPill({ status }: { status: WorkspaceInviteStatus }) {
  const tone =
    status === 'ACCEPTED'
      ? 'success'
      : status === 'REVOKED'
        ? 'danger'
        : status === 'EXPIRED'
          ? 'neutral'
          : 'warning';
  return (
    <Badge tone={tone} className="rounded-full">
      {formatEnumLabel(status)}
    </Badge>
  );
}

/** Distinct-color role pill: OWNER violet, HR_ADMIN sky, MANAGER amber, EMPLOYEE teal. */
function InviteRolePill({ role }: { role: WorkspaceMemberRole }) {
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

export interface IssuedInviteInfo {
  inviteId: string;
  email: string;
  token: string;
  emailQueued: boolean;
  temporaryPassword?: string;
}

interface WorkspaceInvitesPanelProps {
  isArabic: boolean;
  isOwner: boolean;
  busy: boolean;
  inviteFirstName: string;
  setInviteFirstName: (v: string) => void;
  inviteLastName: string;
  setInviteLastName: (v: string) => void;
  inviteEmail: string;
  setInviteEmail: (v: string) => void;
  invitePhone: string;
  setInvitePhone: (v: string) => void;
  inviteEmployeeId: string;
  setInviteEmployeeId: (v: string) => void;
  inviteRole: WorkspaceMemberRole;
  setInviteRole: (v: WorkspaceMemberRole) => void;
  inviteTitle: string;
  setInviteTitle: (v: string) => void;
  inviteDept: string;
  setInviteDept: (v: string) => void;
  inviteBranchId: string;
  setInviteBranchId: (v: string) => void;
  inviteManagerId: string;
  setInviteManagerId: (v: string) => void;
  inviteSendEmail: boolean;
  setInviteSendEmail: (v: boolean) => void;
  branches: AdminBranch[];
  departments?: WorkspaceDepartmentRecord[];
  members: WorkspaceMemberRecord[];
  issuedInvite: IssuedInviteInfo | null;
  invites: WorkspaceInviteRecord[];
  onSendInvite: (e: React.FormEvent) => Promise<void>;
  onResendInvite: (inviteId: string) => Promise<void>;
  onRevokeInvite: (inviteId: string) => Promise<void>;
}

export const WorkspaceInvitesPanel: React.FC<WorkspaceInvitesPanelProps> = ({
  isArabic,
  isOwner,
  busy,
  inviteFirstName,
  setInviteFirstName,
  inviteLastName,
  setInviteLastName,
  inviteEmail,
  setInviteEmail,
  invitePhone,
  setInvitePhone,
  inviteEmployeeId,
  setInviteEmployeeId,
  inviteRole,
  setInviteRole,
  inviteTitle,
  setInviteTitle,
  inviteDept,
  setInviteDept,
  inviteBranchId,
  setInviteBranchId,
  inviteManagerId,
  setInviteManagerId,
  inviteSendEmail,
  setInviteSendEmail,
  branches,
  departments = [],
  members,
  issuedInvite,
  invites,
  onSendInvite,
  onResendInvite,
  onRevokeInvite,
}) => {
  const firstNameId = useId();
  const lastNameId = useId();
  const emailId = useId();
  const phoneId = useId();
  const employeeIdInput = useId();
  const roleId = useId();
  const titleId = useId();
  const deptId = useId();
  const branchSelectId = useId();
  const managerSelectId = useId();

  const [copiedUrl, setCopiedUrl] = useState(false);
  const [inviteStep, setInviteStep] = useState<'send' | 'list'>('send');
  const [selectedInviteId, setSelectedInviteId] = useState<string | null>(null);
  const selectedInvite = selectedInviteId
    ? (invites.find((inv) => inv.id === selectedInviteId) ?? null)
    : null;

  const activeManagers = useMemo(
    () => members.filter((m) => m.status === 'ACTIVE'),
    [members],
  );

  const inviteColumns = useMemo<ColumnDef<WorkspaceInviteRecord>[]>(
    () => [
      {
        accessorKey: 'email',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'الموظف / البريد الإلكتروني' : 'Invitee'}
          />
        ),
        meta: { label: isArabic ? 'الموظف' : 'Invitee' },
        cell: ({ row }) => {
          const inv = row.original;
          const display = inviteDisplayName(inv);
          const hasName = display !== inv.email;
          const subParts = [
            hasName ? inv.email : null,
            inv.jobTitle,
            inv.department,
          ].filter(Boolean);
          return (
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar name={display} size="md" />
              <div className="flex flex-col min-w-0">
                <span className="font-semibold text-ink-primary truncate">{display}</span>
                {subParts.length > 0 && (
                  <span className="text-[11px] text-ink-muted truncate">
                    {subParts.join(' · ')}
                  </span>
                )}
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
        cell: ({ row }) => <InviteRolePill role={row.original.role} />,
      },
      {
        id: 'status',
        accessorFn: (inv) => computeClientInviteStatus(inv),
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'الحالة' : 'Status'} />
        ),
        meta: { label: isArabic ? 'الحالة' : 'Status' },
        cell: ({ row }) => <InviteStatusPill status={computeClientInviteStatus(row.original)} />,
      },
      {
        accessorKey: 'expiresAt',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'تنتهي في' : 'Expires'} />
        ),
        meta: {
          label: isArabic ? 'تنتهي في' : 'Expires',
          cellClassName: 'text-ink-secondary whitespace-nowrap tabular-nums',
        },
        cell: ({ row }) => formatCompactDate(row.original.expiresAt, isArabic),
      },
      {
        accessorKey: 'createdAt',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'أُنشئت' : 'Created'} />
        ),
        meta: {
          label: isArabic ? 'أُنشئت' : 'Created',
          cellClassName: 'text-ink-secondary whitespace-nowrap tabular-nums',
        },
        cell: ({ row }) => formatCompactDate(row.original.createdAt, isArabic),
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

  const buildShareUrl = (token: string) =>
    typeof window !== 'undefined'
      ? `${window.location.origin}/?invite=${encodeURIComponent(token)}`
      : `/?invite=${encodeURIComponent(token)}`;

  const copyShareUrl = (token: string) => {
    const url = buildShareUrl(token);
    void navigator.clipboard
      ?.writeText(url)
      ?.then(() => {
        setCopiedUrl(true);
        window.setTimeout(() => setCopiedUrl(false), 2000);
      })
      ?.catch(() => {});
  };

  const selectedStatus = selectedInvite ? computeClientInviteStatus(selectedInvite) : null;
  const issuedMatchesSelected = Boolean(
    selectedInvite && issuedInvite && issuedInvite.inviteId === selectedInvite.id,
  );

  return (
    <div className="space-y-4">
      <PillTabs
        size="sm"
        controlsPanels={false}
        idPrefix="invites-filter"
        ariaLabel={isArabic ? 'أقسام الدعوات' : 'Invitation sections'}
        isRtl={isArabic}
        value={inviteStep}
        onChange={(tab) => {
          setInviteStep(tab);
          setSelectedInviteId(null);
        }}
        tabs={[
          {
            id: 'send',
            label: isArabic ? 'إرسال دعوة' : 'Send Invitation',
          },
          {
            id: 'list',
            label: isArabic ? 'سجل الدعوات' : 'Workspace Invitations',
            badge: invites.length,
          },
        ]}
      />

      <Card padding="md" className={cn('max-w-3xl space-y-4', inviteStep !== 'send' && 'hidden')}>
        <div>
          <h2 className="text-sm sm:text-base font-semibold text-ink-primary">
            {isArabic ? 'دعوة موظف جديد' : 'Invite Teammate'}
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            {isArabic
              ? 'سيتلقى الموظف بريداً إلكترونياً يحتوي على كلمة مرور مؤقتة ورابط لتعيين كلمة مروره الجديدة وتفعيل حسابه.'
              : 'The employee will receive an invitation email with a temporary password and activation link to set their own password.'}
          </p>
        </div>

        <form onSubmit={(e) => void onSendInvite(e)} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField label={isArabic ? 'الاسم الأول' : 'First Name'} htmlFor={firstNameId} required>
              <input
                id={firstNameId}
                type="text"
                value={inviteFirstName}
                onChange={(e) => setInviteFirstName(e.target.value)}
                placeholder={isArabic ? 'الاسم الأول' : 'First name'}
                className={inputClassName}
              />
            </FormField>

            <FormField label={isArabic ? 'اسم العائلة' : 'Last Name'} htmlFor={lastNameId} required>
              <input
                id={lastNameId}
                type="text"
                value={inviteLastName}
                onChange={(e) => setInviteLastName(e.target.value)}
                placeholder={isArabic ? 'اسم العائلة' : 'Last name'}
                className={inputClassName}
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField
              label={isArabic ? 'البريد الإلكتروني للعمل' : 'Work Email'}
              htmlFor={emailId}
              required
            >
              <input
                id={emailId}
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="teammate@company.com"
                className={inputClassName}
              />
            </FormField>

            <FormField label={isArabic ? 'رقم الجوال (اختياري)' : 'Phone (Optional)'} htmlFor={phoneId}>
              <PhoneNumberInput
                id={phoneId}
                value={invitePhone}
                onChange={setInvitePhone}
                defaultCountry="SA"
                disabled={busy}
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <FormField
              label={isArabic ? 'الرقم الوظيفي (اختياري)' : 'Employee ID (Optional)'}
              htmlFor={employeeIdInput}
            >
              <input
                id={employeeIdInput}
                type="text"
                value={inviteEmployeeId}
                onChange={(e) => setInviteEmployeeId(e.target.value)}
                placeholder="EMP-1042"
                className={inputClassName}
              />
            </FormField>

            <FormField label={isArabic ? 'الدور' : 'Role'} htmlFor={roleId} required>
              <Select
                id={roleId}
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as WorkspaceMemberRole)}
                className="w-full"
              >
                <option value="EMPLOYEE">Employee</option>
                <option value="MANAGER">Manager</option>
                {isOwner && <option value="HR_ADMIN">HR Admin</option>}
                {isOwner && <option value="OWNER">Owner</option>}
              </Select>
            </FormField>

            <FormField label={isArabic ? 'المسمى الوظيفي' : 'Job Title'} htmlFor={titleId}>
              <input
                id={titleId}
                type="text"
                value={inviteTitle}
                onChange={(e) => setInviteTitle(e.target.value)}
                placeholder={isArabic ? 'مثال: مسؤول مبيعات' : 'e.g. Sales Associate'}
                className={inputClassName}
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <FormField label={isArabic ? 'القسم' : 'Department'} htmlFor={deptId}>
              {departments.length > 0 ? (
                <Select
                  id={deptId}
                  value={inviteDept}
                  onChange={(e) => setInviteDept(e.target.value)}
                  className="w-full"
                >
                  <option value="">{isArabic ? 'اختر القسم' : 'Select department'}</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.name}>
                      {isArabic ? d.nameAr || d.name : d.name}
                    </option>
                  ))}
                </Select>
              ) : (
                <input
                  id={deptId}
                  type="text"
                  value={inviteDept}
                  onChange={(e) => setInviteDept(e.target.value)}
                  placeholder={isArabic ? 'مثال: المبيعات' : 'e.g. Sales'}
                  className={inputClassName}
                />
              )}
            </FormField>

            <FormField label={isArabic ? 'الفرع' : 'Branch'} htmlFor={branchSelectId}>
              <Select
                id={branchSelectId}
                value={inviteBranchId}
                onChange={(e) => setInviteBranchId(e.target.value)}
                className="w-full"
              >
                <option value="">{isArabic ? 'بدون فرع محدد' : 'No specific branch'}</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {isArabic ? b.nameAr || b.name : b.name}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField label={isArabic ? 'المدير المباشر' : 'Reports To'} htmlFor={managerSelectId}>
              <Select
                id={managerSelectId}
                value={inviteManagerId}
                onChange={(e) => setInviteManagerId(e.target.value)}
                className="w-full"
              >
                <option value="">{isArabic ? 'بدون مدير محدد' : 'No manager assigned'}</option>
                {activeManagers.map((m) => {
                  const fullName =
                    m.user.fullName || `${m.user.firstName} ${m.user.lastName}`.trim() || m.user.email;
                  return (
                    <option key={m.id} value={m.id}>
                      {fullName} ({formatEnumLabel(m.role)})
                    </option>
                  );
                })}
              </Select>
            </FormField>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={inviteSendEmail}
                onChange={(e) => setInviteSendEmail(e.target.checked)}
                className="rounded border-line accent-brand-600"
              />
              <span>
                {isArabic
                  ? 'إرسال بريد الدعوة تلقائياً للموظف'
                  : 'Automatically send invitation email to employee'}
              </span>
            </label>

            <Button
              type="submit"
              variant="primary"
              size="md"
              loading={busy}
              disabled={!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inviteEmail.trim())}
            >
              {isArabic ? 'إرسال الدعوة' : 'Send Invitation'}
            </Button>
          </div>
        </form>

        {issuedInvite && (
          <div className="rounded-xl border border-emerald-300/80 bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-500/10 p-3.5 space-y-2">
            <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
              {issuedInvite.emailQueued
                ? isArabic
                  ? `تم إرسال دعوة التفعيل إلى ${issuedInvite.email}. يمكنك أيضاً نسخ الرابط كخيار احتياطي:`
                  : `Activation email queued for ${issuedInvite.email}. Need to share manually via WhatsApp/chat?`
                : isArabic
                  ? `تم إنشاء دعوة لـ ${issuedInvite.email}. انسخ رابط التفعيل وأرسله للموظف:`
                  : `Invitation created for ${issuedInvite.email}. Copy the onboarding link to share:`}
            </p>
            <div className="flex items-center justify-between gap-2">
              <code className="text-xs font-mono break-all text-ink-primary">
                {buildShareUrl(issuedInvite.token)}
              </code>
              <Button
                variant="outline"
                size="sm"
                className="flex-shrink-0"
                onClick={() => copyShareUrl(issuedInvite.token)}
                title={isArabic ? 'نسخ رابط الدعوة' : 'Copy invite link'}
              >
                {copiedUrl ? (
                  <>
                    <Check
                      size={13}
                      className="text-emerald-600 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                    <span>{isArabic ? 'تم النسخ' : 'Copied'}</span>
                  </>
                ) : (
                  <>
                    <Copy size={13} aria-hidden="true" />
                    <span>{isArabic ? 'نسخ الرابط' : 'Copy Link'}</span>
                  </>
                )}
              </Button>
            </div>
            {issuedInvite.temporaryPassword && (
              <p className="text-xs text-emerald-900/90 dark:text-emerald-200/90">
                {isArabic ? 'كلمة المرور المؤقتة (وضع التطوير): ' : 'Dev Temporary Password: '}
                <code className="font-mono font-semibold px-1.5 py-0.5 rounded bg-white/70 dark:bg-black/20">
                  {issuedInvite.temporaryPassword}
                </code>
              </p>
            )}
          </div>
        )}
      </Card>

      <Card padding="md" className={cn('space-y-3', inviteStep !== 'list' && 'hidden')}>
        <h2 className="text-sm sm:text-base font-semibold text-ink-primary">
          {isArabic ? 'سجل الدعوات' : 'Workspace Invitations'}
        </h2>
        {invites.length === 0 ? (
          <EmptyState
            icon={<MailPlus size={20} />}
            title={isArabic ? 'لا توجد دعوات بعد.' : 'No invitations found for this workspace.'}
          />
        ) : (
          <>
            {/* Mobile compact rows (< md) */}
            <div className="md:hidden divide-y divide-line/80">
              {invites.map((inv) => {
                const display = inviteDisplayName(inv);
                return (
                  <button
                    key={inv.id}
                    type="button"
                    onClick={() => setSelectedInviteId(inv.id)}
                    aria-label={
                      isArabic
                        ? `فتح تفاصيل دعوة ${display}`
                        : `Open invitation details for ${display}`
                    }
                    className={cn(
                      'flex w-full items-center gap-2.5 px-1 py-2.5 text-start transition-colors hover:bg-surface-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400',
                      selectedInviteId === inv.id && 'bg-brand-50/70 dark:bg-brand-400/10',
                    )}
                  >
                    <Avatar name={display} size="md" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-ink-primary">
                        {display}
                      </span>
                      {display !== inv.email && (
                        <span className="block truncate text-[11px] text-ink-secondary">
                          {inv.email}
                        </span>
                      )}
                      <span className="mt-0.5 block truncate text-[11px] text-ink-muted tabular-nums">
                        {isArabic ? 'تنتهي في' : 'Expires'}{' '}
                        {formatCompactDate(inv.expiresAt, isArabic)}
                      </span>
                      <span className="mt-1 flex flex-wrap items-center gap-1.5">
                        <InviteRolePill role={inv.role} />
                        <InviteStatusPill status={computeClientInviteStatus(inv)} />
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
              columns={inviteColumns}
              data={invites}
              getRowId={(inv) => inv.id}
              enableColumnVisibility
              pageSize={15}
              isArabic={isArabic}
              containerClassName="hidden md:block"
              tableClassName={cn(compactTableClassName, 'min-w-[560px]')}
              onRowClick={(inv) => setSelectedInviteId(inv.id)}
              rowClassName={(inv) =>
                selectedInviteId === inv.id ? 'bg-brand-50/70 dark:bg-brand-400/10' : ''
              }
            />
          </>
        )}
      </Card>

      {/* Detail drawer: full invite details + Resend / Copy Link / Revoke actions */}
      {selectedInvite && selectedStatus && (
        <DetailDrawer
          open={true}
          onClose={() => setSelectedInviteId(null)}
          closeLabel={isArabic ? 'إغلاق التفاصيل' : 'Close details'}
          title={
            <span className="flex items-center gap-3">
              <Avatar name={inviteDisplayName(selectedInvite)} size="lg" />
              <span className="min-w-0">
                <span className="block truncate">{inviteDisplayName(selectedInvite)}</span>
                <span className="block text-xs font-medium text-ink-muted truncate">
                  {selectedInvite.email}
                </span>
              </span>
            </span>
          }
          footer={
            selectedStatus === 'PENDING' || selectedStatus === 'EXPIRED' ? (
              <div className="flex flex-wrap items-center gap-2 w-full">
                <Button
                  variant="primary"
                  size="sm"
                  className="flex-1 min-w-[120px]"
                  loading={busy}
                  onClick={() => void onResendInvite(selectedInvite.id)}
                >
                  <RefreshCw size={13} aria-hidden="true" />
                  <span>
                    {selectedStatus === 'EXPIRED'
                      ? isArabic
                        ? 'تجديد وإرسال'
                        : 'Renew & Resend'
                      : isArabic
                        ? 'إعادة إرسال'
                        : 'Resend'}
                  </span>
                </Button>
                {issuedMatchesSelected && issuedInvite && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => copyShareUrl(issuedInvite.token)}
                    title={isArabic ? 'نسخ رابط الدعوة' : 'Copy invite link'}
                  >
                    {copiedUrl ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                    <span>{copiedUrl ? (isArabic ? 'نُسخ' : 'Copied') : (isArabic ? 'نسخ' : 'Copy')}</span>
                  </Button>
                )}
                {selectedStatus === 'PENDING' && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-rose-600 hover:bg-rose-500/10 dark:text-rose-400"
                    disabled={busy}
                    onClick={() => void onRevokeInvite(selectedInvite.id)}
                  >
                    {isArabic ? 'إلغاء' : 'Revoke'}
                  </Button>
                )}
              </div>
            ) : undefined
          }
        >
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <InviteRolePill role={selectedInvite.role} />
              <InviteStatusPill status={selectedStatus} />
            </div>

            {issuedMatchesSelected && issuedInvite?.temporaryPassword && (
              <div className="rounded-xl border border-emerald-300/80 bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-500/10 p-3 text-xs space-y-1 text-emerald-900 dark:text-emerald-200">
                <p className="font-semibold">
                  {isArabic ? 'تم تحديث وإرسال الدعوة' : 'Fresh invite email queued'}
                </p>
                <p>
                  {isArabic ? 'كلمة المرور المؤقتة (للتطوير): ' : 'Dev Temporary Password: '}
                  <code className="font-mono font-semibold">{issuedInvite.temporaryPassword}</code>
                </p>
              </div>
            )}

            <DetailFieldGrid>
              <DetailField label={isArabic ? 'البريد الإلكتروني' : 'Email'}>
                <span className="break-all">{selectedInvite.email}</span>
              </DetailField>
              {selectedInvite.phone && (
                <DetailField label={isArabic ? 'الجوال' : 'Phone'}>
                  <span className="tabular-nums">{selectedInvite.phone}</span>
                </DetailField>
              )}
              {selectedInvite.employeeId && (
                <DetailField label={isArabic ? 'الرقم الوظيفي' : 'Employee ID'}>
                  <span className="font-mono">{selectedInvite.employeeId}</span>
                </DetailField>
              )}
              {selectedInvite.jobTitle && (
                <DetailField label={isArabic ? 'المسمى الوظيفي' : 'Job Title'}>
                  <span className="break-words">{selectedInvite.jobTitle}</span>
                </DetailField>
              )}
              {selectedInvite.department && (
                <DetailField label={isArabic ? 'القسم' : 'Department'}>
                  <span className="break-words">{selectedInvite.department}</span>
                </DetailField>
              )}
              {selectedInvite.branch && (
                <DetailField label={isArabic ? 'الفرع' : 'Branch'}>
                  <span className="break-words">
                    {isArabic
                      ? selectedInvite.branch.nameAr || selectedInvite.branch.name
                      : selectedInvite.branch.name}
                  </span>
                </DetailField>
              )}
              <DetailField label={isArabic ? 'أُنشئت' : 'Created'}>
                <span className="tabular-nums">
                  {formatCompactDate(selectedInvite.createdAt, isArabic)}
                </span>
              </DetailField>
              <DetailField label={isArabic ? 'تنتهي في' : 'Expires'}>
                <span className="tabular-nums">
                  {formatCompactDate(selectedInvite.expiresAt, isArabic)}
                </span>
              </DetailField>
              {selectedInvite.acceptedAt && (
                <DetailField label={isArabic ? 'قُبلت في' : 'Accepted'}>
                  <span className="tabular-nums">
                    {formatCompactDate(selectedInvite.acceptedAt, isArabic)}
                  </span>
                </DetailField>
              )}
              {selectedInvite.revokedAt && (
                <DetailField label={isArabic ? 'أُلغيت في' : 'Revoked'}>
                  <span className="tabular-nums">
                    {formatCompactDate(selectedInvite.revokedAt, isArabic)}
                  </span>
                </DetailField>
              )}
            </DetailFieldGrid>
          </div>
        </DetailDrawer>
      )}
    </div>
  );
};
