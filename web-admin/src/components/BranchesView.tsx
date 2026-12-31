import React, { useId, useMemo, useRef, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import {
  Building2,
  MapPin,
  Wifi,
  Radio,
  Plus,
  Trash2,
  ChevronRight,
  Pencil,
  Users,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { AdminBranch } from '../data/mockAdminData';
import { PageHeader } from './ui/PageHeader';
import { Card } from './ui/Card';
import { Button } from './ui/Button';
import { Badge } from './ui/Badge';
import { ModalShell } from './ui/ModalShell';
import { StateNotice, EmptyState } from './ui/StateNotice';
import { FormField, inputClassName } from './ui/FormControls';
import { cn } from './ui/cn';
import { useToast } from './ui/ToastProvider';
import { firstBranchError, validateBranchDraft } from '../services/branchForm';
import { DataTable, DataTableColumnHeader, compactTableClassName } from './ui/DataTable';
import { DetailDrawer, DetailField, DetailFieldGrid } from './ui/DetailDrawer';
import { isFormDirty } from '../utils/dirtyForm';
import { formatDistanceMeters } from '../utils/format';

interface BranchesViewProps {
  isArabic: boolean;
  branches: AdminBranch[];
  onSave: (
    branch: Omit<
      AdminBranch,
      'id' | 'activeEmployeesCount' | 'todayPunchesCount' | 'wifiBssids' | 'bleBeacons'
    >,
    id?: string,
  ) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
}

export const BranchesView: React.FC<BranchesViewProps> = ({
  isArabic,
  branches,
  onSave,
  onDelete,
}) => {
  const formId = useId();
  const toast = useToast();
  const [isModalOpen, setIsModalOpen] = useState(false);
  // Design A+C: row click opens the detail drawer; actions live inside it.
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [editingBranch, setEditingBranch] = useState<AdminBranch | null>(null);
  const [deletingBranch, setDeletingBranch] = useState<AdminBranch | null>(null);
  const [deletePending, setDeletePending] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [savePending, setSavePending] = useState(false);
  const savePendingRef = useRef(false);
  const deletePendingRef = useRef(false);

  const [formName, setFormName] = useState('');
  const [formNameAr, setFormNameAr] = useState('');
  const [formCode, setFormCode] = useState('');
  const [formCity, setFormCity] = useState('Riyadh');
  const [formLat, setFormLat] = useState('24.7136');
  const [formLng, setFormLng] = useState('46.6753');
  const [formRadius, setFormRadius] = useState(150);

  // Disabled-until-action: edit Save enables only on change; create
  // enables only once the draft is valid.
  const branchDraft = {
    name: formName,
    nameAr: formNameAr,
    code: formCode,
    city: formCity,
    latitude: formLat,
    longitude: formLng,
    radiusMeters: formRadius,
  };
  const branchDirty = editingBranch
    ? isFormDirty(
        {
          name: editingBranch.name,
          nameAr: editingBranch.nameAr,
          code: editingBranch.code,
          city: editingBranch.city,
          latitude: editingBranch.latitude,
          longitude: editingBranch.longitude,
          radiusMeters: editingBranch.geofenceRadiusMeters,
        },
        branchDraft,
      )
    : true;
  const branchValid =
    firstBranchError(validateBranchDraft(branchDraft), isArabic) === null;

  const handleOpenAdd = () => {
    setEditingBranch(null);
    setValidationError(null);
    setFormName('');
    setFormNameAr('');
    setFormCode('RUH-NEW');
    setFormCity('Riyadh');
    setFormLat('24.7136');
    setFormLng('46.6753');
    setFormRadius(150);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (branch: AdminBranch) => {
    setEditingBranch(branch);
    setValidationError(null);
    setFormName(branch.name);
    setFormNameAr(branch.nameAr);
    setFormCode(branch.code);
    setFormCity(branch.city);
    setFormLat(branch.latitude.toString());
    setFormLng(branch.longitude.toString());
    setFormRadius(branch.geofenceRadiusMeters);
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savePendingRef.current) return;

    const message = firstBranchError(
      validateBranchDraft({
        name: formName,
        nameAr: formNameAr,
        code: formCode,
        city: formCity,
        latitude: formLat,
        longitude: formLng,
        radiusMeters: formRadius,
      }),
      isArabic,
    );
    setValidationError(message);
    if (message) return;

    const lat = parseFloat(formLat);
    const lng = parseFloat(formLng);
    const isUpdate = Boolean(editingBranch);

    savePendingRef.current = true;
    setSavePending(true);
    try {
      await onSave(
        {
          name: formName.trim(),
          nameAr: formNameAr.trim(),
          code: formCode.trim().toUpperCase(),
          city: formCity.trim(),
          address: editingBranch?.address || `${formCity}, Kingdom of Saudi Arabia`,
          latitude: lat,
          longitude: lng,
          geofenceRadiusMeters: formRadius,
        },
        editingBranch?.id,
      );
      setIsModalOpen(false);
      toast.success(
        isArabic
          ? isUpdate
            ? 'تم تحديث بيانات الفرع.'
            : 'تم إنشاء الفرع.'
          : isUpdate
            ? 'Branch updated.'
            : 'Branch created.',
      );
    } catch (err: any) {
      toast.error(
        err?.message ||
          (isArabic ? 'تعذر حفظ بيانات الفرع.' : 'Unable to save branch.'),
      );
    } finally {
      savePendingRef.current = false;
      setSavePending(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingBranch || !onDelete || deletePendingRef.current) return;
    deletePendingRef.current = true;
    setDeletePending(true);
    try {
      await onDelete(deletingBranch.id);
      setDeletingBranch(null);
      if (editingBranch?.id === deletingBranch.id) {
        setIsModalOpen(false);
      }
      toast.success(
        isArabic ? 'تم حذف الفرع.' : 'Branch deleted.',
      );
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : isArabic
            ? 'تعذر حذف الفرع.'
            : 'Unable to delete the branch.',
      );
    } finally {
      deletePendingRef.current = false;
      setDeletePending(false);
    }
  };

  const safeSliderRadius = Number.isFinite(formRadius)
    ? Math.min(10000, Math.max(10, formRadius))
    : 150;

  const selectedBranch = selectedBranchId
    ? (branches.find((b) => b.id === selectedBranchId) ?? null)
    : null;

  const branchName = (b: AdminBranch) => (isArabic ? b.nameAr : b.name);

  // Distinct soft colours (light + dark) for the Wi-Fi / anchor pills.
  const wifiPill = (b: AdminBranch) =>
    b.wifiBssids.length === 0 ? (
      <Badge className="rounded-full font-semibold bg-stone-500/15 text-stone-700 dark:text-stone-300">
        {isArabic ? 'إحداثيات GPS فقط' : 'GPS only'}
      </Badge>
    ) : (
      <Badge className="rounded-full font-semibold bg-sky-500/15 text-sky-700 dark:text-sky-300">
        <Wifi size={11} aria-hidden="true" />
        <span className="tabular-nums">
          {b.wifiBssids.length} SSID{b.wifiBssids.length === 1 ? '' : 's'}
        </span>
      </Badge>
    );

  const activePill = (
    <Badge className="rounded-full font-semibold bg-emerald-500/15 text-emerald-800 dark:text-emerald-300">
      <CheckCircle2 size={11} aria-hidden="true" />
      <span>{isArabic ? 'نطاق نشط' : 'Active anchor'}</span>
    </Badge>
  );

  const branchColumns = useMemo<ColumnDef<AdminBranch>[]>(
    () => [
      {
        accessorKey: 'name',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'الفرع' : 'Branch'} />
        ),
        meta: { label: isArabic ? 'الفرع' : 'Branch' },
        cell: ({ row }) => {
          const b = row.original;
          return (
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-navy/10 text-brand-navy dark:bg-sky-400/15 dark:text-sky-300">
                <Building2 size={17} aria-hidden="true" />
              </span>
              <div className="flex flex-col min-w-0">
                <span className="font-semibold text-ink-primary truncate" title={branchName(b)}>
                  {branchName(b)}
                </span>
                <span className="text-[11px] font-semibold tracking-wide text-brand-600 dark:text-brand-400 tabular-nums truncate">
                  {b.code} · {b.city}
                </span>
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'address',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'العنوان' : 'Address'} />
        ),
        meta: {
          label: isArabic ? 'العنوان' : 'Address',
          cellClassName: 'max-w-[240px] text-ink-secondary',
        },
        cell: ({ row }) => (
          <span className="block truncate" title={row.original.address}>
            {row.original.address}
          </span>
        ),
      },
      {
        accessorKey: 'geofenceRadiusMeters',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={isArabic ? 'النطاق الجغرافي' : 'Geofence'}
          />
        ),
        meta: {
          label: isArabic ? 'النطاق الجغرافي' : 'Geofence',
          cellClassName: 'whitespace-nowrap tabular-nums',
        },
        cell: ({ row }) => {
          const b = row.original;
          return (
            <span className="flex flex-col">
              <span className="font-medium text-ink-primary">
                {formatDistanceMeters(b.geofenceRadiusMeters, isArabic)}
              </span>
              <span className="text-[11px] font-mono text-ink-muted">
                {b.latitude.toFixed(4)}, {b.longitude.toFixed(4)}
              </span>
            </span>
          );
        },
      },
      {
        accessorKey: 'activeEmployeesCount',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={isArabic ? 'الموظفون' : 'Staff'} />
        ),
        meta: {
          label: isArabic ? 'الموظفون' : 'Staff',
          cellClassName: 'whitespace-nowrap tabular-nums text-ink-secondary',
        },
        cell: ({ row }) => {
          const b = row.original;
          return (
            <span>
              {b.activeEmployeesCount} {isArabic ? 'مسجل' : 'assigned'} ·{' '}
              <strong className="text-emerald-700 dark:text-emerald-400">
                {b.todayPunchesCount} {isArabic ? 'حاضر اليوم' : 'present'}
              </strong>
            </span>
          );
        },
      },
      {
        id: 'wifi',
        enableSorting: false,
        header: () => 'Wi-Fi',
        meta: { label: 'Wi-Fi' },
        cell: ({ row }) => wifiPill(row.original),
      },
      {
        id: 'status',
        enableSorting: false,
        header: () => (isArabic ? 'الحالة' : 'Status'),
        meta: { label: isArabic ? 'الحالة' : 'Status' },
        cell: () => activePill,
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
    // branchName/wifiPill/activePill are recreated per render; isArabic drives copy.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isArabic],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={
          isArabic
            ? 'إدارة الفروع والنطاقات الجغرافية'
            : 'Office Branches & Geofence Coordinates'
        }
        subtitle={
          isArabic
            ? 'تحديد مواقع المكاتب الرسمية ونطاق السياج الجغرافي والشبكات اللاسلكية المعتمدة'
            : 'Configured corporate office locations for 6-layer anti-spoofing geofencing'
        }
        actions={
          <Button variant="primary" size="md" onClick={handleOpenAdd}>
            <Plus size={16} aria-hidden="true" />
            <span>{isArabic ? 'إضافة فرع جديد' : 'Add New Branch'}</span>
          </Button>
        }
      />

      {branches.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            icon={<Building2 size={22} aria-hidden="true" />}
            title={isArabic ? 'لا توجد فروع مضافة' : 'No office branches configured'}
            description={
              isArabic
                ? 'أضف أول فرع مكتبي لتحديد إحداثيات GPS ونطاق التحقق الجغرافي.'
                : 'Add your first corporate office branch to set GPS anchors and geofence radius thresholds.'
            }
            action={
              <Button variant="primary" size="md" onClick={handleOpenAdd}>
                <Plus size={16} aria-hidden="true" />
                <span>{isArabic ? 'إضافة فرع جديد' : 'Add New Branch'}</span>
              </Button>
            }
          />
        </Card>
      ) : (
        <Card className="p-4 sm:p-6">
          {/* Mobile compact rows (< md): tap opens the detail drawer */}
          <div className="md:hidden divide-y divide-line/80">
            {branches.map((b) => (
              <button
                key={`mobile-branch-${b.id}`}
                type="button"
                onClick={() => setSelectedBranchId(b.id)}
                aria-label={
                  isArabic
                    ? `فتح تفاصيل فرع ${b.nameAr}`
                    : `Open branch details for ${b.name}`
                }
                className={cn(
                  'flex w-full items-center gap-2.5 px-1 py-2.5 text-start transition-colors hover:bg-surface-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400',
                  selectedBranchId === b.id && 'bg-brand-50/70 dark:bg-brand-400/10',
                )}
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-navy/10 text-brand-navy dark:bg-sky-400/15 dark:text-sky-300">
                  <Building2 size={17} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-semibold text-ink-primary">
                      {branchName(b)}
                    </span>
                    <span className="shrink-0">{wifiPill(b)}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-[11px] text-ink-muted tabular-nums">
                    {b.code} · {b.city} · {formatDistanceMeters(b.geofenceRadiusMeters, isArabic)} · {b.activeEmployeesCount}{' '}
                    {isArabic ? 'موظف' : 'staff'} · {b.todayPunchesCount}{' '}
                    {isArabic ? 'حاضر اليوم' : 'present'}
                  </span>
                  <span className="mt-1 block">{activePill}</span>
                </span>
                <ChevronRight
                  size={16}
                  aria-hidden="true"
                  className="shrink-0 text-ink-muted rtl:rotate-180"
                />
              </button>
            ))}
          </div>

          {/* Desktop compact table (md+): no row buttons, chevron only */}
          <DataTable
            columns={branchColumns}
            data={branches}
            getRowId={(b) => b.id}
            enableColumnVisibility
            pageSize={15}
            isArabic={isArabic}
            containerClassName="hidden md:block"
            tableClassName={cn(compactTableClassName, 'min-w-[820px]')}
            onRowClick={(b) => setSelectedBranchId(b.id)}
            rowClassName={(b) =>
              selectedBranchId === b.id ? 'bg-brand-50/70 dark:bg-brand-400/10' : ''
            }
          />
        </Card>
      )}

      {/* Detail drawer (Design C): full details + solid actions.
          Configure/Delete call exactly the handlers the cards used;
          the edit + delete-confirmation modals below are unchanged. */}
      {selectedBranch && (
        <DetailDrawer
          open={true}
          onClose={() => setSelectedBranchId(null)}
          interactionSuspended={isModalOpen || deletingBranch !== null}
          closeLabel={isArabic ? 'إغلاق التفاصيل' : 'Close details'}
          title={
            <span className="flex items-center gap-3">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-navy/10 text-brand-navy dark:bg-sky-400/15 dark:text-sky-300">
                <Building2 size={22} aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block truncate">{branchName(selectedBranch)}</span>
                <span className="block text-xs font-medium text-ink-muted tabular-nums">
                  {selectedBranch.code} · {selectedBranch.city}
                </span>
              </span>
            </span>
          }
          footer={
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                size="md"
                className="flex-1 min-w-[150px] font-semibold"
                aria-label={
                  isArabic
                    ? `ضبط إعدادات ${selectedBranch.nameAr}`
                    : `Configure ${selectedBranch.name}`
                }
                onClick={() => handleOpenEdit(selectedBranch)}
              >
                <Pencil size={14} aria-hidden="true" />
                {isArabic ? 'ضبط الإعدادات' : 'Configure'}
              </Button>
              {onDelete && (
                <Button
                  variant="danger"
                  size="md"
                  className="flex-1 min-w-[120px] font-semibold"
                  aria-label={
                    isArabic
                      ? `حذف ${selectedBranch.nameAr}`
                      : `Delete ${selectedBranch.name}`
                  }
                  onClick={() => {
                    setDeletingBranch(selectedBranch);
                  }}
                >
                  <Trash2 size={14} aria-hidden="true" />
                  {isArabic ? 'حذف الفرع' : 'Delete Branch'}
                </Button>
              )}
            </div>
          }
        >
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              {activePill}
              {wifiPill(selectedBranch)}
            </div>

            <DetailField label={isArabic ? 'العنوان' : 'Address'}>
              <span className="inline-flex items-start gap-1.5">
                <MapPin
                  size={14}
                  className="mt-0.5 shrink-0 text-brand-600 dark:text-brand-400"
                  aria-hidden="true"
                />
                <span>{selectedBranch.address}</span>
              </span>
            </DetailField>

            <DetailFieldGrid>
              <DetailField label={isArabic ? 'الإحداثيات' : 'Coordinates'}>
                <span className="font-mono tabular-nums">
                  {selectedBranch.latitude.toFixed(4)},{' '}
                  {selectedBranch.longitude.toFixed(4)}
                </span>
              </DetailField>
              <DetailField label={isArabic ? 'نصف القطر الجغرافي' : 'Geofence radius'}>
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Radio
                    size={14}
                    className="shrink-0 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <strong>
                    {formatDistanceMeters(selectedBranch.geofenceRadiusMeters, isArabic)}
                  </strong>
                </span>
              </DetailField>
              <DetailField label={isArabic ? 'الموظفون المسجلون' : 'Staff assigned'}>
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Users
                    size={14}
                    className="shrink-0 text-sky-600 dark:text-sky-400"
                    aria-hidden="true"
                  />
                  {selectedBranch.activeEmployeesCount}
                </span>
              </DetailField>
              <DetailField label={isArabic ? 'الحاضرون اليوم' : 'Present today'}>
                <strong className="text-emerald-700 dark:text-emerald-400 tabular-nums">
                  {selectedBranch.todayPunchesCount}
                </strong>
              </DetailField>
            </DetailFieldGrid>

            <DetailField
              label={isArabic ? 'شبكات Wi-Fi المعتمدة' : 'Authorized Corporate SSIDs'}
            >
              {selectedBranch.wifiBssids.length === 0 ? (
                <span className="text-ink-muted italic">
                  {isArabic ? 'إحداثيات GPS فقط' : 'GPS anchor only'}
                </span>
              ) : (
                <span className="flex flex-wrap gap-1.5">
                  {selectedBranch.wifiBssids.map((ssid) => (
                    <span
                      key={ssid}
                      className="inline-flex items-center gap-1 rounded-md border border-line bg-surface-subtle px-2 py-0.5 font-mono text-[11px] text-ink-secondary"
                    >
                      <Wifi size={11} aria-hidden="true" />
                      {ssid}
                    </span>
                  ))}
                </span>
              )}
            </DetailField>

            {selectedBranch.bleBeacons.length > 0 && (
              <DetailField label={isArabic ? 'منارات BLE' : 'BLE beacons'}>
                <span className="flex flex-wrap gap-1.5">
                  {selectedBranch.bleBeacons.map((beacon) => (
                    <span
                      key={beacon}
                      className="inline-flex items-center gap-1 rounded-md border border-line bg-surface-subtle px-2 py-0.5 font-mono text-[11px] text-ink-secondary"
                    >
                      <Radio size={11} aria-hidden="true" />
                      {beacon}
                    </span>
                  ))}
                </span>
              </DetailField>
            )}
          </div>
        </DetailDrawer>
      )}

      {/* Edit / Add Modal */}
      {isModalOpen && (
        <ModalShell
          open={true}
          onClose={() => !savePending && !deletingBranch && setIsModalOpen(false)}
          maxWidthClass="max-w-md"
          closeLabel={isArabic ? 'إغلاق النموذج' : 'Close modal'}
          title={
            editingBranch
              ? isArabic
                ? 'ضبط النطاق الجغرافي للفرع'
                : 'Configure Office Geofence'
              : isArabic
                ? 'إنشاء فرع مكتبي جديد'
                : 'Create New Office Branch'
          }
          subtitle={
            isArabic
              ? 'حدد إحداثيات GPS ونصف القطر المسموح به للتحقق من بصمات الموظفين.'
              : 'Set hardware GPS anchors and allowable radius for employee punch validation.'
          }
          footer={
            <div className="flex items-center justify-between gap-2">
              {editingBranch && onDelete ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-rose-700 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10"
                  disabled={savePending || deletePending}
                  onClick={() => {
                    setDeletingBranch(editingBranch);
                  }}
                >
                  <Trash2 size={14} aria-hidden="true" />
                  <span>{isArabic ? 'حذف الفرع' : 'Delete Branch'}</span>
                </Button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  disabled={savePending || Boolean(deletingBranch)}
                  onClick={() => setIsModalOpen(false)}
                >
                  {isArabic ? 'إلغاء' : 'Cancel'}
                </Button>
                <Button type="submit" form={formId} variant="primary" size="md" loading={savePending} disabled={!branchDirty || !branchValid}>
                  {isArabic ? 'حفظ إعدادات الفرع' : 'Save Branch Geofence'}
                </Button>
              </div>
            </div>
          }
        >
          <form
            id={formId}
            noValidate
            onSubmit={(event) => void handleSave(event)}
            className="space-y-4"
          >
            {validationError && (
              <StateNotice tone="error">{validationError}</StateNotice>
            )}

            <FormField
              label={isArabic ? 'اسم الفرع (بالإنجليزية)' : 'Branch Name (English)'}
              htmlFor="branch-name-en"
              required
            >
              <input
                id="branch-name-en"
                type="text"
                required
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                className={inputClassName}
                placeholder="e.g. Riyadh HQ - Digital City"
              />
            </FormField>

            <FormField
              label={isArabic ? 'اسم الفرع (بالعربية)' : 'Branch Name (Arabic)'}
              htmlFor="branch-name-ar"
              required={!editingBranch}
              hint={
                editingBranch
                  ? isArabic
                    ? 'الاسم العربي والرمز والمدينة ثابتة بعد الإنشاء.'
                    : 'Arabic name, code, and city are fixed after branch creation.'
                  : undefined
              }
            >
              <input
                id="branch-name-ar"
                type="text"
                required={!editingBranch}
                disabled={Boolean(editingBranch)}
                value={formNameAr}
                onChange={(e) => setFormNameAr(e.target.value)}
                className={inputClassName}
                placeholder="مثال: المقر الرئيسي - الرياض"
              />
            </FormField>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField
                label={isArabic ? 'رمز الفرع' : 'Branch Code'}
                htmlFor="branch-code"
                required={!editingBranch}
              >
                <input
                  id="branch-code"
                  type="text"
                  required={!editingBranch}
                  disabled={Boolean(editingBranch)}
                  value={formCode}
                  onChange={(e) => setFormCode(e.target.value)}
                  className={cn(inputClassName, 'tabular-nums')}
                />
              </FormField>

              <FormField
                label={isArabic ? 'المدينة' : 'City'}
                htmlFor="branch-city"
                required={!editingBranch}
              >
                <input
                  id="branch-city"
                  type="text"
                  required={!editingBranch}
                  disabled={Boolean(editingBranch)}
                  value={formCity}
                  onChange={(e) => setFormCity(e.target.value)}
                  className={inputClassName}
                />
              </FormField>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField
                label={isArabic ? 'خط العرض (Latitude)' : 'Latitude'}
                htmlFor="branch-lat"
                required
              >
                <input
                  id="branch-lat"
                  type="number"
                  step="any"
                  required
                  value={formLat}
                  onChange={(e) => setFormLat(e.target.value)}
                  className={cn(inputClassName, 'font-mono tabular-nums')}
                />
              </FormField>

              <FormField
                label={isArabic ? 'خط الطول (Longitude)' : 'Longitude'}
                htmlFor="branch-lng"
                required
              >
                <input
                  id="branch-lng"
                  type="number"
                  step="any"
                  required
                  value={formLng}
                  onChange={(e) => setFormLng(e.target.value)}
                  className={cn(inputClassName, 'font-mono tabular-nums')}
                />
              </FormField>
            </div>

            <FormField
              label={
                isArabic
                  ? `نصف قطر النطاق الجغرافي (10 – 10,000 متر)`
                  : 'Geofence Radius Threshold (10 – 10,000m)'
              }
              htmlFor="branch-radius"
              hint={isArabic ? 'الافتراضي الموصى به: 150 متر' : 'Recommended default: 150m'}
            >
              <div className="space-y-2.5">
                <div className="flex items-center gap-3">
                  <input
                    id="branch-radius"
                    type="range"
                    min={10}
                    max={10000}
                    step={10}
                    value={safeSliderRadius}
                    onChange={(e) => setFormRadius(parseInt(e.target.value, 10))}
                    className="flex-1 accent-brand-600 dark:accent-brand-400 cursor-pointer"
                  />
                  <input
                    id="branch-radius-number"
                    type="number"
                    min={10}
                    max={10000}
                    aria-label={isArabic ? 'قيمة نصف القطر بالمتر' : 'Geofence radius in meters'}
                    value={Number.isNaN(formRadius) ? '' : formRadius}
                    onChange={(e) => {
                      const val = e.target.value === '' ? NaN : parseInt(e.target.value, 10);
                      setFormRadius(val);
                    }}
                    className={cn(inputClassName, 'w-24 font-mono tabular-nums text-center')}
                  />
                </div>
              </div>
            </FormField>
          </form>
        </ModalShell>
      )}

      {/* Delete Confirmation Modal */}
      {deletingBranch && (
        <ModalShell
          open={true}
          onClose={() => !deletePending && setDeletingBranch(null)}
          maxWidthClass="max-w-md"
          closeLabel={isArabic ? 'إغلاق تأكيد الحذف' : 'Close delete confirmation'}
          title={
            <span className="flex items-center gap-2">
              <AlertTriangle size={18} className="text-rose-600 dark:text-rose-400" aria-hidden="true" />
              <span>{isArabic ? 'تأكيد حذف الفرع' : 'Delete Office Branch?'}</span>
            </span>
          }
          subtitle={
            isArabic
              ? `هل أنت متأكد من حذف فرع "${deletingBranch.nameAr}" (${deletingBranch.code})؟`
              : `Are you sure you want to delete "${deletingBranch.name}" (${deletingBranch.code})?`
          }
          footer={
            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="md"
                disabled={deletePending}
                onClick={() => setDeletingBranch(null)}
              >
                {isArabic ? 'إلغاء' : 'Cancel'}
              </Button>
              <Button
                type="button"
                variant="danger"
                size="md"
                loading={deletePending}
                onClick={() => void handleConfirmDelete()}
              >
                <Trash2 size={14} aria-hidden="true" />
                <span>
                  {deletePending
                    ? isArabic
                      ? 'جارٍ الحذف...'
                      : 'Deleting...'
                    : isArabic
                      ? 'تأكيد الحذف'
                      : 'Delete Branch'}
                </span>
              </Button>
            </div>
          }
        >
          <div className="space-y-3">
            {deletingBranch.activeEmployeesCount > 0 && (
              <StateNotice tone="warning">
                <span className="tabular-nums">
                  {isArabic
                    ? `تنبيه: يوجد ${deletingBranch.activeEmployeesCount} موظف مسجل في هذا الفرع. عند الحذف سيتم إلغاء ربطهم بالفرع تلقائياً.`
                    : `Note: ${deletingBranch.activeEmployeesCount} employee(s) are currently assigned to this branch and will be set to Unassigned.`}
                </span>
              </StateNotice>
            )}
          </div>
        </ModalShell>
      )}
    </div>
  );
};
