import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import {
  commitEmployeeCsvImport,
  CsvImportCommitResult,
  CsvImportPreviewResult,
  fetchEmployeeImportTemplate,
  previewEmployeeCsvImport,
} from '../api/employeesApi';
import { DetailDrawer } from './ui/DetailDrawer';
import { Button } from './ui/Button';
import { Badge } from './ui/Badge';
import { Select } from './ui/FormControls';
import { useToast } from './ui/ToastProvider';

interface ImportEmployeesDrawerProps {
  open: boolean;
  isArabic: boolean;
  onClose: () => void;
  onImported: () => Promise<void>;
}

function downloadTextFile(filename: string, content: string, mime = 'text/csv;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const ImportEmployeesDrawer: React.FC<ImportEmployeesDrawerProps> = ({
  open,
  isArabic,
  onClose,
  onImported,
}) => {
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [csvContent, setCsvContent] = useState('');
  const [duplicateMode, setDuplicateMode] = useState<'skip' | 'update'>('skip');
  const [sendEmails, setSendEmails] = useState(true);
  const [preview, setPreview] = useState<CsvImportPreviewResult | null>(null);
  const [result, setResult] = useState<CsvImportCommitResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resetAll = () => {
    setFileName(null);
    setCsvContent('');
    setPreview(null);
    setResult(null);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleClose = () => {
    resetAll();
    onClose();
  };

  const handleDownloadTemplate = async () => {
    try {
      const tpl = await fetchEmployeeImportTemplate();
      downloadTextFile(tpl.filename, tpl.content);
    } catch (err: any) {
      toast.error(err?.message || 'Unable to download template.');
    }
  };

  const runPreview = async (content: string, mode: 'skip' | 'update') => {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const res = await previewEmployeeCsvImport({ csvContent: content, duplicateMode: mode });
      setPreview(res);
      if (res.alreadyExistingCount > 0) {
        toast.notify(
          isArabic
            ? `${res.alreadyExistingCount} مستخدمين موجودون بالفعل في نظامك — لن يتم إرسال رسائل تفعيل مكررة لهم.`
            : `${res.alreadyExistingCount} ${
                res.alreadyExistingCount === 1 ? 'user already exists' : 'users already exist'
              } in your system — no duplicate activation emails will be sent.`,
          'info',
        );
      }
    } catch (err: any) {
      setPreview(null);
      setError(err?.message || 'Unable to parse CSV file.');
    } finally {
      setBusy(false);
    }
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setError(isArabic ? 'يرجى اختيار ملف بصيغة .csv فقط.' : 'Please upload a .csv file only.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError(isArabic ? 'الحد الأقصى لحجم الملف 2 ميجابايت.' : 'File exceeds the 2 MB limit.');
      return;
    }
    const text = await file.text();
    setFileName(file.name);
    setCsvContent(text);
    await runPreview(text, duplicateMode);
  };

  const handleCommit = async () => {
    if (!preview || !csvContent) return;
    setBusy(true);
    setError(null);
    try {
      const idempotencyKey = `csv-${preview.fileHash.slice(0, 16)}-${Date.now()}`;
      const committed = await commitEmployeeCsvImport({
        csvContent,
        duplicateMode,
        sendEmails,
        idempotencyKey,
      });
      setResult(committed);

      if (committed.alreadyExistingCount > 0 && committed.createdCount === 0) {
        toast.notify(
          isArabic
            ? `${committed.alreadyExistingCount} مستخدمين موجودون بالفعل في نظامك. لم يتم إرسال دعوات مكررة.`
            : `${committed.alreadyExistingCount} users already exist in your system. No duplicate invites were sent.`,
          'info',
        );
      } else {
        const extra =
          committed.alreadyExistingCount > 0
            ? isArabic
              ? ` (تم تخطي ${committed.alreadyExistingCount} موجودين مسبقاً)`
              : ` (${committed.alreadyExistingCount} already exist in your system and were skipped)`
            : '';
        toast.success(
          isArabic
            ? `تمت دعوة ${committed.createdCount} موظفاً بنجاح${extra}.`
            : `Invited ${committed.createdCount} employee${committed.createdCount === 1 ? '' : 's'} successfully${extra}.`,
        );
      }
      await onImported();
    } catch (err: any) {
      const msg = err?.message || 'Unable to complete CSV import.';
      setError(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  const canCommit = Boolean(
    preview &&
      !preview.exceedsSeatLimit &&
      (preview.validCount > 0 || (duplicateMode === 'update' && preview.alreadyExistingCount > 0)),
  );

  return (
    <DetailDrawer
      open={open}
      onClose={handleClose}
      closeLabel={isArabic ? 'إغلاق استيراد CSV' : 'Close CSV import'}
      title={
        <span className="flex items-center gap-2.5">
          <FileSpreadsheet size={18} className="text-brand-600 dark:text-brand-400" aria-hidden="true" />
          <span>{isArabic ? 'استيراد الموظفين عبر CSV' : 'Import Employees (CSV)'}</span>
        </span>
      }
      footer={
        result ? (
          <div className="flex items-center gap-2 w-full">
            {result.errorCsv && (
              <Button
                variant="outline"
                size="md"
                className="flex-1"
                onClick={() => downloadTextFile('hazir-import-report.csv', result.errorCsv!)}
              >
                <Download size={14} aria-hidden="true" />
                <span>{isArabic ? 'تحميل التقرير' : 'Download Report CSV'}</span>
              </Button>
            )}
            <Button variant="primary" size="md" className="flex-1" onClick={handleClose}>
              {isArabic ? 'تم' : 'Done'}
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-2 w-full">
            <Button variant="outline" size="md" onClick={handleClose} disabled={busy}>
              {isArabic ? 'إلغاء' : 'Cancel'}
            </Button>
            <Button
              variant="primary"
              size="md"
              className="flex-1"
              loading={busy}
              disabled={!canCommit}
              onClick={() => void handleCommit()}
            >
              {isArabic
                ? `تأكيد واستيراد (${preview?.validCount ?? 0})`
                : `Import & Invite (${preview?.validCount ?? 0})`}
            </Button>
          </div>
        )
      }
    >
      <div className="space-y-4">
        {result ? (
          <div className="space-y-4 py-2">
            <div className="rounded-xl border border-emerald-300/70 bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-500/10 p-4 space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                <CheckCircle2 size={18} aria-hidden="true" />
                <span>{isArabic ? 'اكتمل الاستيراد' : 'Import complete'}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs text-ink-secondary pt-1">
                <div>
                  {isArabic ? 'دعوات جديدة:' : 'New invites:'}{' '}
                  <strong className="text-ink-primary">{result.createdCount}</strong>
                </div>
                <div>
                  {isArabic ? 'رسائل مرسلة:' : 'Emails queued:'}{' '}
                  <strong className="text-ink-primary">{result.emailsQueued}</strong>
                </div>
                <div>
                  {isArabic ? 'موجودون مسبقاً:' : 'Already in system:'}{' '}
                  <strong className="text-ink-primary">{result.alreadyExistingCount}</strong>
                </div>
                <div>
                  {isArabic ? 'أخطاء:' : 'Errors:'}{' '}
                  <strong className="text-ink-primary">{result.errorCount}</strong>
                </div>
              </div>
            </div>
            <p className="text-xs text-ink-muted">
              {isArabic
                ? 'سيتلقى كل موظف جديد بريداً يحتوي على كلمة مرور مؤقتة ورابط لتفعيل حسابه وتعيين كلمة مروره الجديدة، ثم يمكنه البدء باستخدام تطبيق حاضر للجوال.'
                : 'Each newly invited employee receives an email with a temporary password and activation link to set their own password and start marking attendance on the Hazir mobile app.'}
            </p>
          </div>
        ) : (
          <>
            {/* Step 1: Template & File Upload */}
            <div className="rounded-xl border border-line bg-surface-subtle/50 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-ink-primary">
                    {isArabic ? '1. حمّل قالب CSV' : '1. Download CSV Template'}
                  </p>
                  <p className="text-[11px] text-ink-muted">
                    {isArabic
                      ? 'حتى 1000 صف · 2 ميجابايت · UTF-8'
                      : 'Up to 1,000 rows · 2 MB max · UTF-8'}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleDownloadTemplate()}
                >
                  <Download size={13} aria-hidden="true" />
                  <span>{isArabic ? 'القالب' : 'Template'}</span>
                </Button>
              </div>

              <div className="border-t border-line pt-3 space-y-2">
                <p className="text-xs font-semibold text-ink-primary">
                  {isArabic ? '2. ارفع ملف الموظفين (.csv)' : '2. Upload Employee CSV'}
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(e) => void handleFileChange(e)}
                  className="hidden"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  className="w-full justify-center border-dashed"
                  disabled={busy}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload size={15} aria-hidden="true" />
                  <span>
                    {fileName
                      ? fileName
                      : isArabic
                        ? 'اختر ملف CSV من جهازك'
                        : 'Choose CSV file from computer'}
                  </span>
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <div>
                  <label className="block text-[11px] font-medium text-ink-muted mb-1">
                    {isArabic ? 'عند وجود مستخدم مسبقاً' : 'Existing employees'}
                  </label>
                  <Select
                    value={duplicateMode}
                    onChange={(e) => {
                      const next = e.target.value as 'skip' | 'update';
                      setDuplicateMode(next);
                      if (csvContent) void runPreview(csvContent, next);
                    }}
                    className="w-full"
                  >
                    <option value="skip">
                      {isArabic ? 'تخطي (بدون بريد مكرر)' : 'Skip (no duplicate email)'}
                    </option>
                    <option value="update">
                      {isArabic ? 'تحديث القسم/المسمى فقط' : 'Update dept/title only'}
                    </option>
                  </Select>
                </div>
                <label className="flex items-center gap-2 text-xs text-ink-secondary pt-4 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sendEmails}
                    onChange={(e) => setSendEmails(e.target.checked)}
                    className="rounded border-line accent-brand-600"
                  />
                  <span>
                    {isArabic ? 'إرسال رسائل الدعوة تلقائياً' : 'Send invite emails automatically'}
                  </span>
                </label>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-rose-300 bg-rose-50 dark:border-rose-500/30 dark:bg-rose-500/10 p-3 text-xs text-rose-800 dark:text-rose-200"
              >
                {error}
              </div>
            )}

            {/* Step 2: Preview summary & per-row table */}
            {preview && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="success">
                    {isArabic ? `جاهز: ${preview.validCount}` : `Ready: ${preview.validCount}`}
                  </Badge>
                  {preview.alreadyExistingCount > 0 && (
                    <Badge tone="warning">
                      {isArabic
                        ? `موجود مسبقاً: ${preview.alreadyExistingCount}`
                        : `Already exists: ${preview.alreadyExistingCount}`}
                    </Badge>
                  )}
                  {preview.alreadyInvitedCount > 0 && (
                    <Badge tone="info">
                      {isArabic
                        ? `مدعو مسبقاً: ${preview.alreadyInvitedCount}`
                        : `Pending invite: ${preview.alreadyInvitedCount}`}
                    </Badge>
                  )}
                  {preview.errorCount > 0 && (
                    <Badge tone="danger">
                      {isArabic ? `أخطاء: ${preview.errorCount}` : `Errors: ${preview.errorCount}`}
                    </Badge>
                  )}
                  <span className="text-[11px] text-ink-muted ms-auto tabular-nums">
                    {isArabic
                      ? `المقاعد المتاحة: ${preview.seatsRemaining}`
                      : `Seats remaining: ${preview.seatsRemaining}`}
                  </span>
                </div>

                {preview.exceedsSeatLimit && (
                  <div className="rounded-xl border border-rose-300 bg-rose-50 dark:border-rose-500/30 dark:bg-rose-500/10 p-3 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
                    <AlertTriangle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      {isArabic
                        ? `يتطلب الملف ${preview.seatsNeeded} مقعداً بينما المتاح ${preview.seatsRemaining} فقط.`
                        : `This CSV requires ${preview.seatsNeeded} seats, but only ${preview.seatsRemaining} remain. Upgrade seats or reduce rows.`}
                    </span>
                  </div>
                )}

                {preview.alreadyExistingCount > 0 && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10 p-3 text-xs text-amber-950 dark:text-amber-200">
                    {isArabic
                      ? `${preview.alreadyExistingCount} مستخدمين موجودون بالفعل في نظامك — لن يتم إرسال رسائل تفعيل مكررة لهم.`
                      : `${preview.alreadyExistingCount} user${
                          preview.alreadyExistingCount === 1 ? '' : 's'
                        } already exist in your system and will NOT receive duplicate activation emails.`}
                  </div>
                )}

                <div className="max-h-64 overflow-y-auto rounded-xl border border-line divide-y divide-line/70 text-xs">
                  {preview.rows.slice(0, 100).map((row) => (
                    <div key={`${row.rowNumber}-${row.email}`} className="p-2.5 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-ink-primary truncate">
                          #{row.rowNumber} · {row.firstName} {row.lastName}{' '}
                          <span className="text-ink-muted font-normal">({row.email || '—'})</span>
                        </span>
                        <Badge
                          tone={
                            row.status === 'VALID'
                              ? 'success'
                              : row.status === 'ERROR'
                                ? 'danger'
                                : 'warning'
                          }
                        >
                          {row.status === 'VALID'
                            ? isArabic
                              ? 'جاهز'
                              : 'Ready'
                            : row.status === 'ALREADY_EXISTS'
                              ? isArabic
                                ? 'موجود مسبقاً'
                                : 'Exists'
                              : row.status === 'ALREADY_INVITED'
                                ? isArabic
                                  ? 'مدعو'
                                  : 'Invited'
                                : isArabic
                                  ? 'خطأ'
                                  : 'Error'}
                        </Badge>
                      </div>
                      {row.reason && (
                        <p className="text-[11px] text-ink-muted">{row.reason}</p>
                      )}
                    </div>
                  ))}
                  {preview.rows.length > 100 && (
                    <div className="p-2.5 text-center text-[11px] text-ink-muted">
                      {isArabic
                        ? `عرض أول 100 صف من إجمالي ${preview.rows.length}`
                        : `Showing first 100 of ${preview.rows.length} rows`}
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </DetailDrawer>
  );
};
