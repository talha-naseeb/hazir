import React, { useRef, useState } from 'react';
import { Eye, EyeOff, Languages, Moon, Sun } from 'lucide-react';
import {
  ApiError,
  changeAdminPassword,
  SERVICE_UNAVAILABLE_MESSAGE,
  UserSession,
} from '../api/client';
import { ShiftlyLogo } from './ShiftlyLogo';
import { Button } from './ui/Button';
import { useToast } from './ui/ToastProvider';
import { inputClassName, labelClassName } from './ui/FormControls';

interface ChangePasswordScreenProps {
  session: UserSession;
  onPasswordChanged: (session: UserSession) => void;
  onSignOut: () => void;
  isDark?: boolean;
  onToggleTheme?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  isArabic?: boolean;
  onToggleLanguage?: () => void;
}

const PasswordField: React.FC<{
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  showLabel: string;
  hideLabel: string;
}> = ({ id, label, value, onChange, autoComplete, showLabel, hideLabel }) => {
  const [visible, setVisible] = useState(false);
  return (
    <div className="block">
      <label htmlFor={id} className={labelClassName}>
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          required
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder="••••••••••••"
          className={`${inputClassName} pe-10`}
          autoComplete={autoComplete}
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? hideLabel : showLabel}
          className="absolute inset-y-0 end-0 px-3 inline-flex items-center text-ink-muted hover:text-ink-primary transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400 rounded-e-lg"
        >
          {visible ? (
            <EyeOff size={15} aria-hidden="true" />
          ) : (
            <Eye size={15} aria-hidden="true" />
          )}
        </button>
      </div>
    </div>
  );
};

export const ChangePasswordScreen: React.FC<ChangePasswordScreenProps> = ({
  session,
  onPasswordChanged,
  onSignOut,
  isDark = false,
  onToggleTheme,
  isArabic = false,
  onToggleLanguage,
}) => {
  const toast = useToast();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current) return;

    if (newPassword.length < 8) {
      toast.error(isArabic ? 'كلمة المرور 8 أحرف على الأقل.' : 'Use at least 8 characters.');
      return;
    }
    if (newPassword === currentPassword) {
      toast.error(isArabic ? 'اختر كلمة مرور جديدة مختلفة.' : 'Choose a different password.');
      return;
    }
    if (confirmPassword !== newPassword) {
      toast.error(isArabic ? 'كلمتا المرور غير متطابقتين.' : 'Passwords do not match.');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const nextSession = await changeAdminPassword(currentPassword, newPassword);
      toast.success(isArabic ? 'تم تحديث كلمة المرور.' : 'Password updated.');
      onPasswordChanged(nextSession);
    } catch (requestError) {
      const isUnavailable =
        requestError instanceof ApiError &&
        requestError.message === SERVICE_UNAVAILABLE_MESSAGE;
      if (isUnavailable) {
        toast.error(isArabic ? 'الخدمة غير متاحة مؤقتاً.' : 'Service temporarily unavailable.');
      } else if (requestError instanceof ApiError) {
        toast.error(requestError.message);
      } else {
        toast.error(isArabic ? 'تعذر تحديث كلمة المرور.' : 'Could not update password.');
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-surface-canvas flex flex-col justify-between px-4 py-6 sm:px-6 transition-colors duration-200">
      {/* Quiet Top-End Controls */}
      <header className="w-full max-w-5xl mx-auto flex items-center justify-end gap-1">
        {onToggleLanguage && (
          <button
            type="button"
            onClick={onToggleLanguage}
            aria-label={isArabic ? 'Switch to English' : 'التبديل إلى العربية'}
            className="inline-flex items-center gap-1.5 min-h-[34px] px-2.5 py-1.5 rounded-lg text-xs font-medium text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400"
          >
            <Languages size={14} aria-hidden="true" />
            <span>{isArabic ? 'EN' : 'عربي'}</span>
          </button>
        )}
        {onToggleTheme && (
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400"
          >
            {isDark ? (
              <Sun size={15} aria-hidden="true" />
            ) : (
              <Moon size={15} aria-hidden="true" />
            )}
          </button>
        )}
      </header>

      {/* Centered Minimalist Auth Card */}
      <div className="my-auto py-8 w-full max-w-[400px] mx-auto">
        <div className="flex flex-col items-center text-center mb-7">
          <ShiftlyLogo size="lg" surface="auto" showWordmark={false} />
          <h1 className="mt-4 text-xl font-semibold tracking-tight text-ink-primary">
            {isArabic ? 'تعيين كلمة مرور جديدة' : 'Set your new password'}
          </h1>
          <p className="mt-1 text-xs text-ink-muted">
            {isArabic
              ? 'سجلت الدخول بكلمة مرور مؤقتة. اختر كلمة مرور جديدة للمتابعة إلى مساحة العمل.'
              : 'You signed in with a temporary password. Choose a new password to continue to your workspace.'}
          </p>
          <p className="mt-1 text-xs font-medium text-ink-secondary">
            {session.user.email}
          </p>
        </div>

        <section className="rounded-2xl bg-surface-card border border-line shadow-card p-6 sm:p-7">
          <form className="space-y-4" onSubmit={handleSubmit}>
            <PasswordField
              id="current-password"
              label={isArabic ? 'كلمة المرور الحالية' : 'Current password'}
              value={currentPassword}
              onChange={setCurrentPassword}
              autoComplete="current-password"
              showLabel={isArabic ? 'إظهار كلمة المرور' : 'Show password'}
              hideLabel={isArabic ? 'إخفاء كلمة المرور' : 'Hide password'}
            />
            <PasswordField
              id="new-password"
              label={isArabic ? 'كلمة المرور الجديدة' : 'New password'}
              value={newPassword}
              onChange={setNewPassword}
              autoComplete="new-password"
              showLabel={isArabic ? 'إظهار كلمة المرور' : 'Show password'}
              hideLabel={isArabic ? 'إخفاء كلمة المرور' : 'Hide password'}
            />
            <PasswordField
              id="confirm-password"
              label={isArabic ? 'تأكيد كلمة المرور الجديدة' : 'Confirm new password'}
              value={confirmPassword}
              onChange={setConfirmPassword}
              autoComplete="new-password"
              showLabel={isArabic ? 'إظهار كلمة المرور' : 'Show password'}
              hideLabel={isArabic ? 'إخفاء كلمة المرور' : 'Hide password'}
            />

            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={submitting}
              disabled={
                !currentPassword ||
                newPassword.length < 8 ||
                newPassword === currentPassword ||
                confirmPassword !== newPassword
              }
              className="w-full mt-1"
            >
              {submitting
                ? isArabic
                  ? 'جاري الحفظ…'
                  : 'Saving…'
                : isArabic
                  ? 'حفظ كلمة المرور والمتابعة'
                  : 'Save password & continue'}
            </Button>
          </form>
        </section>

        <p className="mt-5 text-center text-xs text-ink-muted">
          {isArabic ? 'ليس حسابك؟ ' : 'Not your account? '}
          <button
            type="button"
            onClick={onSignOut}
            className="font-medium text-brand-600 dark:text-brand-400 hover:underline cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400"
          >
            {isArabic ? 'تسجيل الخروج' : 'Sign out'}
          </button>
        </p>
      </div>

      {/* Quiet Footer */}
      <footer className="w-full max-w-5xl mx-auto text-center text-[11px] text-ink-muted">
        {isArabic
          ? 'Hazir · جميع جلسات الإدارة محمية ومُسجلة'
          : 'Hazir · Audited HR & Attendance Console'}
      </footer>
    </main>
  );
};
