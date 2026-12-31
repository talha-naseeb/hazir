import React, { useMemo } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { Check, FileCheck2, Receipt, X } from 'lucide-react';
import { AdminClaimRecord, AdminDocumentRecord } from '../../api/client';
import { Badge, BadgeTone } from '../ui/Badge';
import { safeExternalHref } from '../../utils/safeUrl';
import { Button } from '../ui/Button';
import { Card, CardContent, CardHeader } from '../ui/Card';
import { DataTable, DataTableColumnHeader } from '../ui/DataTable';
import { EmptyState } from '../ui/StateNotice';

interface ClaimsAndVaultSectionProps {
  isArabic: boolean;
  claims: AdminClaimRecord[];
  documents: AdminDocumentRecord[];
  busyKey?: string | null;
  onDecideClaim: (claimId: string, decision: 'APPROVED' | 'REJECTED') => Promise<void>;
  onSendExpiryReminders: () => Promise<void>;
  onVerifyDocument: (docId: string, status: 'VERIFIED' | 'REJECTED') => Promise<void>;
}

function statusBadgeTone(status: string): BadgeTone {
  if (status === 'APPROVED' || status === 'VERIFIED') return 'success';
  if (status === 'REJECTED') return 'danger';
  if (status.includes('PENDING')) return 'warning';
  return 'neutral';
}

export const ClaimsAndVaultSection: React.FC<ClaimsAndVaultSectionProps> = ({
  isArabic,
  claims,
  documents,
  busyKey = null,
  onDecideClaim,
  onSendExpiryReminders,
  onVerifyDocument,
}) => {
  const claimColumns = useMemo<ColumnDef<AdminClaimRecord>[]>(
    () => [
      {
        id: 'employee',
        accessorFn: (row) => row.employee?.fullName || row.userId,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'الموظف' : 'Employee'}
          />
        ),
        meta: {
          label: isArabic ? 'الموظف' : 'Employee',
          cellClassName: 'font-semibold text-ink-primary text-xs',
        },
        cell: ({ row }) => row.original.employee?.fullName || row.original.userId,
      },
      {
        accessorKey: 'category',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'الفئة' : 'Category'}
          />
        ),
        meta: {
          label: isArabic ? 'الفئة' : 'Category',
          cellClassName: 'font-bold text-brand-600 dark:text-brand-400 text-xs',
        },
        cell: ({ row }) => row.original.category,
      },
      {
        accessorKey: 'period',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'الفترة' : 'Period'} />
        ),
        meta: {
          label: isArabic ? 'الفترة' : 'Period',
          cellClassName: 'font-mono tabular-nums text-ink-secondary text-xs',
        },
        cell: ({ row }) => row.original.period,
      },
      {
        accessorKey: 'amountSar',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'المبلغ' : 'Amount'} />
        ),
        meta: {
          label: isArabic ? 'المبلغ' : 'Amount',
          cellClassName: 'font-mono font-bold tabular-nums text-ink-primary text-xs',
        },
        cell: ({ row }) => `${row.original.amountSar.toFixed(2)} SAR`,
      },
      {
        id: 'receipt',
        enableSorting: false,
        header: () => (isArabic ? 'الخصوصية / الإيصال' : 'Privacy / Receipt'),
        meta: { label: isArabic ? 'الخصوصية / الإيصال' : 'Privacy / Receipt' },
        cell: ({ row }) => {
          const claim = row.original;
          return (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {claim.isPrivateMedical && (
                <Badge tone="brand">
                  {isArabic ? 'خاص بالموارد البشرية' : 'DIRECT-TO-HR PRIVATE'}
                </Badge>
              )}
              {(() => {
                const href = safeExternalHref(claim.receiptUrl);
                const label = claim.receiptFileName || (isArabic ? 'عرض الإيصال' : 'View Receipt');
                return href ? (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sky-700 dark:text-sky-300 underline font-semibold"
                  >
                    {label}
                  </a>
                ) : (
                  <span className="text-ink-muted">{label}</span>
                );
              })()}
            </div>
          );
        },
      },
      {
        accessorKey: 'status',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'الحالة' : 'Status'} />
        ),
        meta: { label: isArabic ? 'الحالة' : 'Status' },
        cell: ({ row }) => (
          <Badge tone={statusBadgeTone(row.original.status)}>{row.original.status}</Badge>
        ),
      },
      {
        id: 'actions',
        enableSorting: false,
        enableHiding: false,
        header: () => (isArabic ? 'الإجراءات' : 'Actions'),
        meta: {
          headerClassName: 'text-end',
          cellClassName: 'text-end',
          label: isArabic ? 'الإجراءات' : 'Actions',
        },
        cell: ({ row }) => {
          const claim = row.original;
          const isPending =
            claim.status === 'PENDING_MANAGER' || claim.status === 'PENDING_HR';
          if (!isPending) return null;
          return (
            <div className="inline-flex items-center justify-end gap-1.5">
              <Button
                size="sm"
                variant="success-soft"
                loading={busyKey === `claim:${claim.id}:APPROVED`}
                disabled={busyKey !== null}
                onClick={() => void onDecideClaim(claim.id, 'APPROVED')}
              >
                <Check size={14} strokeWidth={3} aria-hidden="true" />
                {isArabic ? 'اعتماد' : 'Approve'}
              </Button>
              <Button
                size="sm"
                variant="danger-soft"
                loading={busyKey === `claim:${claim.id}:REJECTED`}
                disabled={busyKey !== null}
                onClick={() => void onDecideClaim(claim.id, 'REJECTED')}
              >
                <X size={14} strokeWidth={3} aria-hidden="true" />
                {isArabic ? 'رفض' : 'Reject'}
              </Button>
            </div>
          );
        },
      },
    ],
    [busyKey, isArabic, onDecideClaim],
  );

  const documentColumns = useMemo<ColumnDef<AdminDocumentRecord>[]>(
    () => [
      {
        id: 'employee',
        accessorFn: (row) => row.employee?.fullName || row.userId,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'الموظف' : 'Employee'}
          />
        ),
        meta: {
          label: isArabic ? 'الموظف' : 'Employee',
          cellClassName: 'font-semibold text-ink-primary text-xs',
        },
        cell: ({ row }) => row.original.employee?.fullName || row.original.userId,
      },
      {
        accessorKey: 'documentType',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'نوع المستند' : 'Document Type'}
          />
        ),
        meta: {
          label: isArabic ? 'نوع المستند' : 'Document Type',
          cellClassName: 'font-mono font-bold text-ink-secondary text-xs',
        },
        cell: ({ row }) => row.original.documentType,
      },
      {
        accessorKey: 'title',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'العنوان / الرقم' : 'Title / Number'}
          />
        ),
        meta: {
          label: isArabic ? 'العنوان / الرقم' : 'Title / Number',
          cellClassName: 'text-xs',
        },
        cell: ({ row }) => {
          const doc = row.original;
          return (
            <>
              {(() => {
                const href = safeExternalHref(doc.fileUrl);
                return href ? (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-sky-700 dark:text-sky-300 underline"
                  >
                    {doc.title}
                  </a>
                ) : (
                  <span className="font-semibold text-ink-primary">{doc.title}</span>
                );
              })()}
              {doc.documentNumber ? ` (${doc.documentNumber})` : ''}
            </>
          );
        },
      },
      {
        accessorKey: 'expiryDateIso',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'تاريخ الانتهاء' : 'Expiry Date'}
          />
        ),
        meta: {
          label: isArabic ? 'تاريخ الانتهاء' : 'Expiry Date',
          cellClassName: 'font-mono tabular-nums text-ink-secondary text-xs',
        },
        cell: ({ row }) => {
          const doc = row.original;
          return (
            <>
              <span>{doc.expiryDateIso || '—'}</span>
              {doc.isExpiringSoon && (
                <Badge tone="warning" className="ms-1.5">
                  {isArabic
                    ? `متبقي ${doc.daysUntilExpiry} يوم`
                    : `${doc.daysUntilExpiry}d left`}
                </Badge>
              )}
            </>
          );
        },
      },
      {
        accessorKey: 'status',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'الحالة' : 'Status'} />
        ),
        meta: { label: isArabic ? 'الحالة' : 'Status' },
        cell: ({ row }) => (
          <Badge tone={statusBadgeTone(row.original.status)}>{row.original.status}</Badge>
        ),
      },
      {
        id: 'verify',
        enableSorting: false,
        enableHiding: false,
        header: () => (isArabic ? 'التوثيق' : 'Verify'),
        meta: {
          headerClassName: 'text-end',
          cellClassName: 'text-end',
          label: isArabic ? 'التوثيق' : 'Verify',
        },
        cell: ({ row }) => {
          const doc = row.original;
          if (doc.status !== 'PENDING_VERIFICATION') return null;
          return (
            <div className="inline-flex items-center justify-end gap-1.5">
              <Button
                size="sm"
                variant="success-soft"
                loading={busyKey === `doc:${doc.id}:VERIFIED`}
                disabled={busyKey !== null}
                onClick={() => void onVerifyDocument(doc.id, 'VERIFIED')}
              >
                <Check size={14} strokeWidth={3} aria-hidden="true" />
                {isArabic ? 'توثيق' : 'Verify'}
              </Button>
              <Button
                size="sm"
                variant="danger-soft"
                loading={busyKey === `doc:${doc.id}:REJECTED`}
                disabled={busyKey !== null}
                onClick={() => void onVerifyDocument(doc.id, 'REJECTED')}
              >
                <X size={14} strokeWidth={3} aria-hidden="true" />
                {isArabic ? 'رفض' : 'Reject'}
              </Button>
            </div>
          );
        },
      },
    ],
    [busyKey, isArabic, onVerifyDocument],
  );

  return (
    <div className="space-y-6">
      {/* Reimbursement Claims & Allowances Approval Queue */}
      <Card>
        <CardHeader
          title={
            isArabic
              ? 'مطالبات التعويضات والبدلات (M11)'
              : 'Reimbursement Claims & Allowances (Medical, Insurance, Petrol, Wi-Fi)'
          }
          subtitle={
            isArabic
              ? 'تتم إضافة المطالبات المعتمدة تلقائياً إلى مسير الرواتب الشهري كبدلات غير خاضعة للضريبة.'
              : 'Approved claims are automatically added to the employee’s period payroll run and payslip.'
          }
          action={
            <Badge tone="info" className="tabular-nums">
              {claims.length} {isArabic ? 'مطالبة' : 'Claims'}
            </Badge>
          }
        />

        <CardContent>
          {claims.length === 0 ? (
            <EmptyState
              icon={<Receipt size={20} />}
              title={
                isArabic
                  ? 'لا توجد مطالبات تعويض مسجلة حالياً.'
                  : 'No reimbursement claims submitted yet.'
              }
            />
          ) : (
            <>
              {/* Mobile Cards (< md) */}
              <div className="md:hidden space-y-3">
                {claims.map((claim) => {
                  const isPending =
                    claim.status === 'PENDING_MANAGER' || claim.status === 'PENDING_HR';
                  return (
                    <div
                      key={`mobile-claim-${claim.id}`}
                      className="rounded-xl border border-line bg-surface-subtle/60 p-4 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-ink-primary truncate">
                            {claim.employee?.fullName || claim.userId}
                          </p>
                          <p className="text-xs font-semibold text-brand-600 dark:text-brand-400">
                            {claim.category} · <span className="font-mono tabular-nums">{claim.period}</span>
                          </p>
                        </div>
                        <Badge tone={statusBadgeTone(claim.status)}>{claim.status}</Badge>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-line text-xs">
                        <span className="font-mono font-bold text-ink-primary tabular-nums">
                          {claim.amountSar.toFixed(2)} SAR
                        </span>
                        <div className="flex items-center gap-2">
                          {claim.isPrivateMedical && (
                            <Badge tone="brand">
                              {isArabic ? 'خاص بالموارد البشرية' : 'DIRECT-TO-HR PRIVATE'}
                            </Badge>
                          )}
                          {(() => {
                            const href = safeExternalHref(claim.receiptUrl);
                            const label =
                              claim.receiptFileName || (isArabic ? 'عرض الإيصال' : 'View Receipt');
                            return href ? (
                              <a
                                href={href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-sky-700 dark:text-sky-300 underline font-semibold"
                              >
                                {label}
                              </a>
                            ) : (
                              <span className="text-ink-muted">{label}</span>
                            );
                          })()}
                        </div>
                      </div>

                      {isPending && (
                        <div className="flex items-center justify-end gap-2 pt-1">
                          <Button
                            size="sm"
                            variant="success-soft"
                            loading={busyKey === `claim:${claim.id}:APPROVED`}
                            disabled={busyKey !== null}
                            onClick={() => void onDecideClaim(claim.id, 'APPROVED')}
                          >
                            <Check size={14} strokeWidth={3} aria-hidden="true" />
                {isArabic ? 'اعتماد' : 'Approve'}
                          </Button>
                          <Button
                            size="sm"
                            variant="danger-soft"
                            loading={busyKey === `claim:${claim.id}:REJECTED`}
                            disabled={busyKey !== null}
                            onClick={() => void onDecideClaim(claim.id, 'REJECTED')}
                          >
                            <X size={14} strokeWidth={3} aria-hidden="true" />
                {isArabic ? 'رفض' : 'Reject'}
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table (>= md) */}
              <DataTable
                columns={claimColumns}
                data={claims}
                getRowId={(claim) => claim.id}
                bordered
                isArabic={isArabic}
                containerClassName="hidden md:block"
              />
            </>
          )}
        </CardContent>
      </Card>

      {/* Personal Document Vault & Expiry Verification */}
      <Card>
        <CardHeader
          title={
            isArabic
              ? 'خزنة المستندات الشخصية وتتبع انتهاء الصلاحية (M11.5)'
              : 'Personal Document Vault & Expiry Compliance (Iqama, Passport, Insurance)'
          }
          subtitle={
            isArabic
              ? 'تحقق من مستندات الهوية والتأمين الطبي وأرسل تذكيرات انتهاء الصلاحية.'
              : 'Verify employee compliance documents and dispatch automated expiry alerts.'
          }
          action={
            <Button
              variant="navy"
              size="sm"
              loading={busyKey === 'expiry-reminders'}
              disabled={busyKey !== null}
              onClick={() => void onSendExpiryReminders()}
            >
              {isArabic ? 'إرسال تذكيرات الانتهاء (60 يوماً)' : 'Send Expiry Reminders (60d)'}
            </Button>
          }
        />

        <CardContent>
          {documents.length === 0 ? (
            <EmptyState
              icon={<FileCheck2 size={20} />}
              title={
                isArabic
                  ? 'لا توجد مستندات مرفوعة في الخزنة بعد.'
                  : 'No personal compliance documents uploaded yet.'
              }
            />
          ) : (
            <>
              {/* Mobile Cards (< md) */}
              <div className="md:hidden space-y-3">
                {documents.map((doc) => (
                  <div
                    key={`mobile-doc-${doc.id}`}
                    className="rounded-xl border border-line bg-surface-subtle/60 p-4 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-ink-primary truncate">
                          {doc.employee?.fullName || doc.userId}
                        </p>
                        <p className="text-xs font-mono font-semibold text-ink-secondary">
                          {doc.documentType}
                        </p>
                      </div>
                      <Badge tone={statusBadgeTone(doc.status)}>{doc.status}</Badge>
                    </div>

                    <div className="text-xs space-y-1">
                      <div>
                        {(() => {
                          const href = safeExternalHref(doc.fileUrl);
                          return href ? (
                            <a
                              href={href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-semibold text-sky-700 dark:text-sky-300 underline"
                            >
                              {doc.title}
                            </a>
                          ) : (
                            <span className="font-semibold text-ink-primary">{doc.title}</span>
                          );
                        })()}
                        {doc.documentNumber ? ` (${doc.documentNumber})` : ''}
                      </div>
                      <div className="flex items-center gap-2 font-mono tabular-nums text-ink-secondary">
                        <span>{doc.expiryDateIso || '—'}</span>
                        {doc.isExpiringSoon && (
                          <Badge tone="warning">
                            {isArabic ? `متبقي ${doc.daysUntilExpiry} يوم` : `${doc.daysUntilExpiry}d left`}
                          </Badge>
                        )}
                      </div>
                    </div>

                    {doc.status === 'PENDING_VERIFICATION' && (
                      <div className="flex items-center justify-end gap-2 pt-1 border-t border-line">
                        <Button
                          size="sm"
                          variant="success-soft"
                          loading={busyKey === `doc:${doc.id}:VERIFIED`}
                          disabled={busyKey !== null}
                          onClick={() => void onVerifyDocument(doc.id, 'VERIFIED')}
                        >
                          <Check size={14} strokeWidth={3} aria-hidden="true" />
                {isArabic ? 'توثيق' : 'Verify'}
                        </Button>
                        <Button
                          size="sm"
                          variant="danger-soft"
                          loading={busyKey === `doc:${doc.id}:REJECTED`}
                          disabled={busyKey !== null}
                          onClick={() => void onVerifyDocument(doc.id, 'REJECTED')}
                        >
                          <X size={14} strokeWidth={3} aria-hidden="true" />
                {isArabic ? 'رفض' : 'Reject'}
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Desktop Table (>= md) */}
              <DataTable
                columns={documentColumns}
                data={documents}
                getRowId={(doc) => doc.id}
                bordered
                isArabic={isArabic}
                containerClassName="hidden md:block"
              />
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
};
