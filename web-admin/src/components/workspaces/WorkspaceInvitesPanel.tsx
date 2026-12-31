import React, { useId, useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { Check, ChevronRight, Copy, MailPlus } from 'lucide-react';
import { WorkspaceInviteRecord, WorkspaceMemberRole } from '../../api/workspacesApi';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { FormField, inputClassName, Select } from '../ui/FormControls';
import { EmptyState } from '../ui/StateNotice';
import { Avatar } from '../ui/Avatar';
import { DataTable, DataTableColumnHeader, compactTableClassName } from '../ui/DataTable';
import { DetailDrawer, DetailField, DetailFieldGrid } from '../ui/DetailDrawer';
import { formatCompactDate } from '../../utils/compactDate';
import { formatEnumLabel } from '../../utils/format';
import { cn } from '../ui/cn';

type InviteStatus = 'PENDING' | 'ACCEPTED' | 'REVOKED';

function inviteStatus(inv: WorkspaceInviteRecord): InviteStatus {
  return inv.acceptedAt ? 'ACCEPTED' : inv.revokedAt ? 'REVOKED' : 'PENDING';
}

/** Distinct-color status pill: PENDING amber, ACCEPTED emerald, REVOKED rose. */
function InviteStatusPill({ status }: { status: InviteStatus }) {
  return (
    <Badge
      tone={status === 'ACCEPTED' ? 'success' : status === 'REVOKED' ? 'danger' : 'warning'}
      className="rounded-full"
    >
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

interface WorkspaceInvitesPanelProps {
  isArabic: boolean;
  isOwner: boolean;
  busy: boolean;
  inviteEmail: string;
  setInviteEmail: (v: string) => void;
  inviteRole: WorkspaceMemberRole;
  setInviteRole: (v: WorkspaceMemberRole) => void;
  inviteTitle: string;
  setInviteTitle: (v: string) => void;
  inviteDept: string;
  setInviteDept: (v: string) => void;
  issuedToken: string | null;
  acceptTokenInput: string;
  setAcceptTokenInput: (v: string) => void;
  invites: WorkspaceInviteRecord[];
  onSendInvite: (e: React.FormEvent) => Promise<void>;
  onAcceptInvite: (e: React.FormEvent) => Promise<void>;
  onRevokeInvite: (inviteId: string) => Promise<void>;
}

export const WorkspaceInvitesPanel: React.FC<WorkspaceInvitesPanelProps> = ({
  isArabic,
  isOwner,
  busy,
  inviteEmail,
  setInviteEmail,
  inviteRole,
  setInviteRole,
  inviteTitle,
  setInviteTitle,
  inviteDept,
  setInviteDept,
  issuedToken,
  acceptTokenInput,
  setAcceptTokenInput,
  invites,
  onSendInvite,
  onAcceptInvite,
  onRevokeInvite,
}) => {
  const emailId = useId();
  const roleId = useId();
  const titleId = useId();
  const deptId = useId();
  const tokenId = useId();
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [inviteStep, setInviteStep] = useState<'send' | 'list' | 'accept'>(() =>
    acceptTokenInput.trim().length > 0 ? 'accept' : 'send',
  );
  // Design A+C: invite row click opens the detail drawer; the solid Revoke
  // action lives in its footer. Send/accept forms stay inline (form exception).
  const [selectedInviteId, setSelectedInviteId] = useState<string | null>(null);
  const selectedInvite = selectedInviteId
    ? (invites.find((inv) => inv.id === selectedInviteId) ?? null)
    : null;

  const inviteColumns = useMemo<ColumnDef<WorkspaceInviteRecord>[]>(
    () => [
      {
        accessorKey: 'email',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'البريد الإلكتروني' : 'Email'}
          />
        ),
        meta: { label: isArabic ? 'البريد الإلكتروني' : 'Email' },
        cell: ({ row }) => {
          const inv = row.original;
          return (
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar name={inv.email} size="md" />
              <div className="flex flex-col min-w-0">
                <span className="font-semibold text-ink-primary truncate">{inv.email}</span>
                {(inv.jobTitle || inv.department) && (
                  <span className="text-[11px] text-ink-muted truncate">
                    {[inv.jobTitle, inv.department].filter(Boolean).join(' · ')}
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
        accessorFn: (inv) => inviteStatus(inv),
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'الحالة' : 'Status'} />
        ),
        meta: { label: isArabic ? 'الحالة' : 'Status' },
        cell: ({ row }) => <InviteStatusPill status={inviteStatus(row.original)} />,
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

  return (
    <div className="space-y-4">
      <div className="inline-flex flex-wrap items-center gap-1.5 p-1.5 rounded-2xl bg-surface-subtle border border-line">
        {(
          [
            {
              id: 'send',
              en: '1. Send Invitation',
              ar: '1. إرسال دعوة',
            },
            {
              id: 'list',
              en: `2. Workspace Invitations (${invites.length})`,
              ar: `2. سجل الدعوات (${invites.length})`,
            },
            {
              id: 'accept',
              en: '3. Accept Invite Token',
              ar: '3. قبول دعوة برمز',
            },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => { setInviteStep(tab.id); setSelectedInviteId(null); }}
            className={cn(
              'px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer',
              inviteStep === tab.id
                ? 'bg-brand-600 text-white shadow-sm dark:bg-brand-400 dark:text-[#041122]'
                : 'text-ink-secondary hover:text-ink-primary hover:bg-surface-card',
            )}
          >
            {isArabic ? tab.ar : tab.en}
          </button>
        ))}
      </div>

      <Card padding="md" className={cn('max-w-2xl space-y-4', inviteStep !== 'send' && 'hidden')}>
          <h2 className="text-sm sm:text-base font-semibold text-ink-primary">
            {isArabic ? 'دعوة عضو جديد' : 'Invite Teammate'}
          </h2>
          <form onSubmit={(e) => void onSendInvite(e)} className="space-y-3">
            <FormField
              label={isArabic ? 'البريد الإلكتروني للعضو' : 'Teammate Email'}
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

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <FormField label={isArabic ? 'الدور' : 'Role'} htmlFor={roleId}>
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
                  placeholder={isArabic ? 'المسمى الوظيفي' : 'Job title'}
                  className={inputClassName}
                />
              </FormField>

              <FormField label={isArabic ? 'القسم' : 'Department'} htmlFor={deptId}>
                <input
                  id={deptId}
                  type="text"
                  value={inviteDept}
                  onChange={(e) => setInviteDept(e.target.value)}
                  placeholder={isArabic ? 'القسم' : 'Department'}
                  className={inputClassName}
                />
              </FormField>
            </div>

            <Button type="submit" variant="primary" size="md" loading={busy} disabled={!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inviteEmail.trim())} className="w-full">
              {isArabic ? 'إرسال الدعوة' : 'Send Invitation'}
            </Button>
          </form>

          {issuedToken &&
            (() => {
              const inviteUrl =
                typeof window !== 'undefined'
                  ? `${window.location.origin}/?invite=${issuedToken}`
                  : `/?invite=${issuedToken}`;
              return (
                <div className="rounded-xl border border-amber-300 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10 p-3 space-y-2">
                  <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                    {isArabic
                      ? 'رابط الدعوة القابل للمشاركة (انسخه وأرسله للعضو):'
                      : 'Shareable Invite Link (one-click copy):'}
                  </p>
                  <div className="flex items-center justify-between gap-2">
                    <code className="text-xs font-mono break-all text-ink-primary">{inviteUrl}</code>
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-shrink-0"
                      onClick={() => {
                        void navigator.clipboard
                          ?.writeText(inviteUrl)
                          ?.then(() => {
                            setCopiedUrl(true);
                            window.setTimeout(() => setCopiedUrl(false), 2000);
                          })
                          ?.catch(() => {});
                      }}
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
                </div>
              );
            })()}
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
              {/* Mobile compact rows (< md): tap opens the detail drawer */}
              <div className="md:hidden divide-y divide-line/80">
                {invites.map((inv) => (
                  <button
                    key={inv.id}
                    type="button"
                    onClick={() => setSelectedInviteId(inv.id)}
                    aria-label={
                      isArabic
                        ? `فتح تفاصيل دعوة ${inv.email}`
                        : `Open invitation details for ${inv.email}`
                    }
                    className={cn(
                      'flex w-full items-center gap-2.5 px-1 py-2.5 text-start transition-colors hover:bg-surface-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400',
                      selectedInviteId === inv.id && 'bg-brand-50/70 dark:bg-brand-400/10',
                    )}
                  >
                    <Avatar name={inv.email} size="md" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-ink-primary">
                        {inv.email}
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] text-ink-muted tabular-nums">
                        {isArabic ? 'تنتهي في' : 'Expires'}{' '}
                        {formatCompactDate(inv.expiresAt, isArabic)}
                      </span>
                      <span className="mt-1 flex flex-wrap items-center gap-1.5">
                        <InviteRolePill role={inv.role} />
                        <InviteStatusPill status={inviteStatus(inv)} />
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

              {/* Desktop compact table (>= md) */}
              <DataTable
                columns={inviteColumns}
                data={invites}
                getRowId={(inv) => inv.id}
                enableColumnVisibility
                pageSize={15}
                isArabic={isArabic}
                containerClassName="hidden md:block"
                tableClassName={cn(compactTableClassName, 'min-w-[640px]')}
                onRowClick={(inv) => setSelectedInviteId(inv.id)}
                rowClassName={(inv) =>
                  selectedInviteId === inv.id ? 'bg-brand-50/70 dark:bg-brand-400/10' : ''
                }
              />
            </>
          )}
        </Card>

      <Card padding="md" className={cn('max-w-2xl space-y-4', inviteStep !== 'accept' && 'hidden')}>
          <h2 className="text-sm sm:text-base font-semibold text-ink-primary">
            {isArabic ? 'قبول دعوة عبر الرابط أو الرمز' : 'Accept an Invite Link or Token'}
          </h2>
          <form onSubmit={(e) => void onAcceptInvite(e)} className="space-y-3">
            <FormField
              label={isArabic ? 'رابط الدعوة أو الرمز' : 'Invite Link or Token'}
              htmlFor={tokenId}
            >
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id={tokenId}
                  type="text"
                  value={acceptTokenInput}
                  onChange={(e) => setAcceptTokenInput(e.target.value)}
                  placeholder={isArabic ? 'الصق رابط الدعوة أو الرمز' : 'Paste invite link or token'}
                  className={cn(inputClassName, 'flex-1')}
                />
                <Button type="submit" variant="navy" size="md" loading={busy} disabled={!acceptTokenInput.trim()}>
                  {isArabic ? 'قبول' : 'Join'}
                </Button>
              </div>
            </FormField>
          </form>
        </Card>

      {/* Detail drawer (Design C): full invite detail + solid Revoke footer
          for pending invites. onRevokeInvite is unchanged. */}
      {selectedInvite && (
        <DetailDrawer
          open={true}
          onClose={() => setSelectedInviteId(null)}
          closeLabel={isArabic ? 'إغلاق التفاصيل' : 'Close details'}
          title={
            <span className="flex items-center gap-3">
              <Avatar name={selectedInvite.email} size="lg" />
              <span className="min-w-0">
                <span className="block truncate">{selectedInvite.email}</span>
                <span className="block text-xs font-medium text-ink-muted">
                  {isArabic ? 'دعوة مساحة عمل' : 'Workspace invitation'}
                </span>
              </span>
            </span>
          }
          footer={
            inviteStatus(selectedInvite) === 'PENDING' ? (
              <Button
                variant="danger"
                size="md"
                className="w-full font-semibold"
                disabled={busy}
                onClick={() => void onRevokeInvite(selectedInvite.id)}
              >
                {isArabic ? 'إلغاء' : 'Revoke'}
              </Button>
            ) : undefined
          }
        >
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <InviteRolePill role={selectedInvite.role} />
              <InviteStatusPill status={inviteStatus(selectedInvite)} />
            </div>
            <DetailFieldGrid>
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
