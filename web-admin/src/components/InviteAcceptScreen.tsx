import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Languages,
  LogOut,
  Moon,
  ShieldCheck,
  Smartphone,
  Sun,
} from 'lucide-react';
import { ApiError, UserSession } from '../api/client';
import {
  acceptWorkspaceInvite,
  completePublicInvite,
  CompletePublicInviteResult,
  previewPublicInvite,
  PublicInvitePreview,
  verifyInviteTempPassword,
} from '../api/workspacesApi';
import { ShiftlyLogo } from './ShiftlyLogo';
import { Button } from './ui/Button';
import { inputClassName, labelClassName } from './ui/FormControls';
import { useToast } from './ui/ToastProvider';

interface InviteAcceptScreenProps {
  token: string;
  currentSession: UserSession | null;
  onExitInvite: (goToLogin?: boolean) => void;
  onSignOutAndStay: () => void;
  isDark?: boolean;
  onToggleTheme?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  isArabic?: boolean;
  onToggleLanguage?: () => void;
}

type OnboardingStep = 'verify-temp' | 'set-password' | 'existing-account' | 'done';

const PasswordInput: React.FC<{
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoComplete?: string;
  isArabic: boolean;
}> = ({ id, label, value, onChange, placeholder, autoComplete, isArabic }) => {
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
          placeholder={placeholder ?? '••••••••••••'}
          className={`${inputClassName} pe-10`}
          autoComplete={autoComplete}
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={
            visible
              ? isArabic
                ? 'إخفاء كلمة المرور'
                : 'Hide password'
              : isArabic
                ? 'إظهار كلمة المرور'
                : 'Show password'
          }
          className="absolute inset-y-0 end-0 px-3 inline-flex items-center text-ink-muted hover:text-ink-primary transition-colors cursor-pointer"
        >
          {visible ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
};

export const InviteAcceptScreen: React.FC<InviteAcceptScreenProps> = ({
  token,
  currentSession,
  onExitInvite,
  onSignOutAndStay,
  isDark = false,
  onToggleTheme,
  isArabic = false,
  onToggleLanguage,
}) => {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PublicInvitePreview | null>(null);
  const [step, setStep] = useState<OnboardingStep>('verify-temp');

  // Form state (full email & profile details are populated ONLY after Step 1 verification)
  const [tempPassword, setTempPassword] = useState('');
  const [verifiedEmail, setVerifiedEmail] = useState('');
  const [verifiedSubtitle, setVerifiedSubtitle] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [existingPassword, setExistingPassword] = useState('');
  const [agreedTerms, setAgreedTerms] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [completed, setCompleted] = useState<CompletePublicInviteResult | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    setInlineError(null);
    previewPublicInvite(token)
      .then((res) => {
        if (!active) return;
        setPreview(res);
        if (res.status === 'VALID') {
          if (res.accountExists) {
            setStep('existing-account');
          } else if (res.requiresTemporaryPassword) {
            setStep('verify-temp');
          } else {
            setStep('set-password');
          }
        }
      })
      .catch((err) => {
        if (!active) return;
        const rawMsg = err instanceof ApiError ? err.message : '';
        // Never leak raw HTTP routes like "Cannot GET /api/v1/..." to end users.
        const looksTechnical =
          !rawMsg ||
          /cannot\s+(get|post|put|patch|delete)\s+\//i.test(rawMsg) ||
          /\/api\//i.test(rawMsg) ||
          /network error|econnrefused|status code/i.test(rawMsg);
        setLoadError(
          looksTechnical
            ? isArabic
              ? 'تعذر التحقق من رابط الدعوة حالياً. يرجى المحاولة مرة أخرى أو التواصل مع مسؤول الشركة.'
              : "We couldn't verify this invitation link right now. Please try again in a moment or contact your workspace admin."
            : rawMsg,
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, isArabic]);

  const workspaceName = isArabic
    ? preview?.workspaceNameAr || preview?.workspaceName || 'Hazir'
    : preview?.workspaceName || 'Hazir';
  const workspaceInitials = workspaceName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || 'HZ';

  const signedInDifferentUser = Boolean(
    currentSession && preview?.status === 'VALID' && !preview.accountExists,
  );
  const signedInMaybeOwner = Boolean(
    currentSession && preview?.status === 'VALID' && preview.accountExists,
  );

  const handleVerifyTempPassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current) return;
    if (!tempPassword.trim()) {
      setInlineError(
        isArabic
          ? 'يرجى إدخال كلمة المرور المؤقتة من بريدك الإلكتروني.'
          : 'Please enter the temporary password from your invitation email.',
      );
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    setInlineError(null);
    try {
      const res = await verifyInviteTempPassword(token, tempPassword);
      if (res.email) setVerifiedEmail(res.email);
      if (res.firstName && !firstName) setFirstName(res.firstName);
      if (res.lastName && !lastName) setLastName(res.lastName);
      setVerifiedSubtitle([res.jobTitle, res.department].filter(Boolean).join(' · '));
      setStep('set-password');
    } catch (error) {
      const msg =
        error instanceof ApiError
          ? error.message
          : isArabic
            ? 'كلمة المرور المؤقتة غير صحيحة.'
            : 'The temporary password is incorrect.';
      setInlineError(msg);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleCompleteNewUser = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current) return;
    if (!firstName.trim() || !lastName.trim()) {
      setInlineError(
        isArabic ? 'يرجى إدخال الاسم الأول واسم العائلة.' : 'Please enter your first and last name.',
      );
      return;
    }
    if (newPassword.length < 8) {
      setInlineError(
        isArabic
          ? 'يجب أن تتكون كلمة المرور الجديدة من 8 أحرف على الأقل.'
          : 'Your new password must be at least 8 characters.',
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setInlineError(
        isArabic ? 'كلمتا المرور غير متطابقتين.' : 'New password and confirmation do not match.',
      );
      return;
    }
    if (!agreedTerms) {
      setInlineError(
        isArabic
          ? 'يرجى الموافقة على الشروط وسياسة الخصوصية.'
          : 'Please agree to the Terms & Privacy Policy.',
      );
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setInlineError(null);
    try {
      const res = await completePublicInvite({
        token,
        temporaryPassword: preview?.requiresTemporaryPassword ? tempPassword.trim() : undefined,
        password: newPassword,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
      });
      setCompleted(res);
      setStep('done');
      toast.success(
        isArabic
          ? 'تم تفعيل حسابك بنجاح!'
          : 'Your Hazir account is activated and ready!',
      );
    } catch (error) {
      setInlineError(
        error instanceof ApiError
          ? error.message
          : isArabic
            ? 'تعذر تفعيل الحساب. يرجى المحاولة مجدداً.'
            : 'Unable to activate your account. Please try again.',
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleJoinExistingUser = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setInlineError(null);
    try {
      if (signedInMaybeOwner) {
        const res = await acceptWorkspaceInvite(token);
        setCompleted({
          activated: true,
          accountCreated: false,
          canAccessWebAdmin:
            res.membership?.role === 'OWNER' ||
            res.membership?.role === 'HR_ADMIN' ||
            Boolean(currentSession?.user.canAccessWebAdmin),
          email: currentSession?.user.email ?? '',
          workspace: {
            id: res.workspace?.id ?? '',
            name: res.workspace?.name ?? workspaceName,
            nameAr: res.workspace?.nameAr ?? preview?.workspaceNameAr ?? null,
            slug: res.workspace?.slug ?? '',
            logoUrl: null,
          },
          membership: {
            id: res.membership?.id ?? '',
            role: res.membership?.role ?? 'EMPLOYEE',
            status: 'ACTIVE',
          },
        });
      } else {
        if (!existingPassword) {
          setInlineError(
            isArabic ? 'يرجى إدخال كلمة مرور حسابك.' : 'Please enter your existing account password.',
          );
          return;
        }
        const res = await completePublicInvite({
          token,
          password: existingPassword,
        });
        setCompleted(res);
      }
      setStep('done');
      toast.success(
        isArabic
          ? `تم انضمامك إلى ${workspaceName}.`
          : `You have joined ${workspaceName}.`,
      );
    } catch (error) {
      setInlineError(
        error instanceof ApiError
          ? error.message
          : isArabic
            ? 'تعذر قبول الدعوة.'
            : 'Unable to join this workspace.',
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleCopyInviteLink = () => {
    if (typeof window === 'undefined') return;
    const url = `${window.location.origin}/?invite=${encodeURIComponent(token)}`;
    void navigator.clipboard
      ?.writeText(url)
      ?.then(() => {
        setCopiedLink(true);
        toast.success(isArabic ? 'تم نسخ رابط الدعوة.' : 'Invite link copied.');
        window.setTimeout(() => setCopiedLink(false), 2000);
      })
      ?.catch(() => {});
  };

  return (
    <div
      dir={isArabic ? 'rtl' : 'ltr'}
      className="min-h-screen bg-surface-canvas text-ink-primary flex flex-col justify-between px-4 py-6"
    >
      {/* Top utilities */}
      <div className="w-full max-w-lg mx-auto flex items-center justify-between">
        <ShiftlyLogo size="sm" surface="auto" showWordmark />
        <div className="flex items-center gap-2">
          {onToggleLanguage && (
            <button
              type="button"
              onClick={onToggleLanguage}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-card px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink-primary transition-colors cursor-pointer"
            >
              <Languages size={14} aria-hidden="true" />
              <span>{isArabic ? 'EN' : 'عربي'}</span>
            </button>
          )}
          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex items-center justify-center rounded-lg border border-line bg-surface-card p-1.5 text-ink-secondary hover:text-ink-primary transition-colors cursor-pointer"
            >
              {isDark ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />}
            </button>
          )}
        </div>
      </div>

      {/* Main Card */}
      <div className="w-full max-w-md mx-auto my-8">
        <div className="rounded-2xl border border-line bg-surface-card shadow-card p-6 sm:p-7 space-y-5">
          {loading ? (
            <div className="py-10 text-center space-y-3">
              <div className="h-8 w-8 mx-auto rounded-full border-2 border-brand-600 border-t-transparent animate-spin" />
              <p className="text-sm text-ink-secondary">
                {isArabic ? 'جاري التحقق من دعوتك...' : 'Verifying your invitation...'}
              </p>
            </div>
          ) : loadError || !preview || preview.status !== 'VALID' ? (
            <div className="py-4 text-center space-y-4">
              <div className="w-12 h-12 mx-auto rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center">
                <AlertCircle size={24} aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-lg font-semibold text-ink-primary">
                  {preview?.status === 'EXPIRED'
                    ? isArabic
                      ? 'انتهت صلاحية رابط الدعوة'
                      : 'Invitation Link Expired'
                    : preview?.status === 'REVOKED'
                      ? isArabic
                        ? 'تم إلغاء هذه الدعوة'
                        : 'Invitation Revoked'
                      : preview?.status === 'ACCEPTED'
                        ? isArabic
                          ? 'تم قبول هذه الدعوة مسبقاً'
                          : 'Invitation Already Activated'
                        : isArabic
                          ? 'رابط الدعوة غير صالح'
                          : 'Invalid Invitation Link'}
                </h1>
                <p className="text-sm text-ink-secondary break-words">
                  {loadError
                    ? loadError
                    : preview?.status === 'EXPIRED'
                      ? isArabic
                        ? `انتهت صلاحية دعوتك إلى ${workspaceName}. اطلب من مسؤول الموارد البشرية إعادة إرسال الدعوة.`
                        : `Your invitation to ${workspaceName} has expired. Please ask your workspace admin to resend it.`
                      : preview?.status === 'REVOKED'
                        ? isArabic
                          ? 'قام مسؤول مساحة العمل بإلغاء هذه الدعوة.'
                          : 'A workspace administrator revoked this invitation.'
                        : preview?.status === 'ACCEPTED'
                          ? isArabic
                            ? 'تم تفعيل حسابك بالفعل. يمكنك تسجيل الدخول عبر تطبيق حاضر.'
                            : 'This invitation has already been activated. Sign in using the Hazir Mobile App.'
                          : isArabic
                            ? 'تأكد من فتح الرابط الكامل المرسل في بريدك الإلكتروني.'
                            : 'Please check that you opened the full link from your invitation email.'}
                </p>
              </div>
              <Button
                variant="outline"
                size="md"
                className="w-full"
                onClick={() => onExitInvite(!currentSession)}
              >
                {currentSession
                  ? isArabic
                    ? 'العودة إلى لوحة التحكم'
                    : 'Back to Admin Console'
                  : isArabic
                    ? 'الذهاب إلى تسجيل الدخول'
                    : 'Go to Sign In'}
              </Button>
            </div>
          ) : signedInDifferentUser && step !== 'done' ? (
            /* Logged in as a different user (e.g. Admin opened an employee's invite link) */
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-brand-900 text-white flex items-center justify-center font-bold text-sm">
                  {workspaceInitials}
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-ink-muted">
                    {isArabic ? 'دعوة موظف لـ' : 'Employee Invitation for'}
                  </p>
                  <p className="font-semibold text-ink-primary truncate">{workspaceName}</p>
                </div>
              </div>

              <div className="rounded-xl border border-amber-300/70 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10 p-3.5 text-xs space-y-1.5 text-amber-950 dark:text-amber-200">
                <p className="font-semibold">
                  {isArabic
                    ? 'أنت مسجل الدخول بحساب آخر'
                    : 'Signed in as a different account'}
                </p>
                <p>
                  {isArabic
                    ? `أنت مسجل الدخول حالياً بحساب ${currentSession?.user.email}، بينما هذه الدعوة مخصصة لموظف جديد (${preview.maskedEmail ?? ''}).`
                    : `You are signed in as ${currentSession?.user.email}, while this invitation belongs to a new employee (${preview.maskedEmail ?? ''}). Share this link with them to activate their account.`}
                </p>
              </div>

              <div className="space-y-2">
                <Button
                  variant="primary"
                  size="md"
                  className="w-full"
                  onClick={handleCopyInviteLink}
                >
                  {copiedLink ? (
                    <>
                      <Check size={15} aria-hidden="true" />
                      <span>{isArabic ? 'تم نسخ الرابط' : 'Link Copied'}</span>
                    </>
                  ) : (
                    <>
                      <Copy size={15} aria-hidden="true" />
                      <span>{isArabic ? 'نسخ رابط الدعوة للموظف' : 'Copy Link for Employee'}</span>
                    </>
                  )}
                </Button>
                <Button
                  variant="outline"
                  size="md"
                  className="w-full"
                  onClick={() => onExitInvite(false)}
                >
                  <Building2 size={15} aria-hidden="true" />
                  <span>{isArabic ? 'العودة إلى لوحة التحكم' : 'Back to Admin Console'}</span>
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full text-ink-muted"
                  onClick={onSignOutAndStay}
                >
                  <LogOut size={14} aria-hidden="true" />
                  <span>
                    {isArabic
                      ? 'تسجيل الخروج وفتح الدعوة كموظف'
                      : 'Sign out & open as invited employee'}
                  </span>
                </Button>
              </div>
            </div>
          ) : step === 'done' && completed ? (
            /* Step 3: Account Ready */
            <div className="py-3 text-center space-y-4">
              <div className="w-14 h-14 mx-auto rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <CheckCircle2 size={28} aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-xl font-bold text-ink-primary">
                  {isArabic ? 'حسابك جاهز الآن!' : 'Your account is ready!'}
                </h1>
                <p className="text-sm text-ink-secondary break-words">
                  {isArabic
                    ? `أصبحت عضواً نشطاً في ${workspaceName}. سجل الدخول باستخدام `
                    : `You are now active in ${workspaceName}. Sign in using `}
                  <strong className="text-ink-primary">{completed.email}</strong>
                  {isArabic ? ' وكلمة مرورك الجديدة.' : ' and your new password.'}
                </p>
              </div>

              <div className="rounded-xl border border-line bg-surface-subtle/60 p-4 text-start space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-ink-primary">
                  <Smartphone size={16} className="text-brand-600 dark:text-brand-400" aria-hidden="true" />
                  <span>{isArabic ? 'ابدأ عبر تطبيق حاضر للجوال' : 'Start with the Hazir Mobile App'}</span>
                </div>
                <p className="text-xs text-ink-secondary">
                  {isArabic
                    ? 'افتح تطبيق حاضر على هاتفك لتسجيل الحضور والانصراف، طلبات الإجازة، والملف الشخصي.'
                    : 'Open the Hazir Mobile App on your phone to clock in/out for attendance, view shifts, and manage leave requests.'}
                </p>
              </div>

              {completed.canAccessWebAdmin ? (
                <Button
                  variant="primary"
                  size="md"
                  className="w-full"
                  onClick={() => onExitInvite(true)}
                >
                  {isArabic ? 'تسجيل الدخول إلى لوحة التحكم' : 'Sign In to Admin Console'}
                </Button>
              ) : (
                <p className="text-xs text-ink-muted">
                  {isArabic
                    ? 'يمكنك إغلاق هذه الصفحة الآن وفتح تطبيق حاضر على جوالك.'
                    : 'You can close this tab now and sign in on the Hazir Mobile App.'}
                </p>
              )}
            </div>
          ) : (
            /* Valid invite: Workspace header + Step 1 / Step 2 / Existing account */
            <>
              <div className="flex items-center gap-3 pb-3 border-b border-line">
                <div className="w-11 h-11 rounded-xl bg-brand-900 text-white flex items-center justify-center font-bold text-sm shrink-0">
                  {workspaceInitials}
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-ink-muted">
                    {isArabic ? 'دعوة للانضمام إلى' : "You're invited to join"}
                  </p>
                  <p className="text-base font-bold text-ink-primary truncate">{workspaceName}</p>
                  {verifiedSubtitle && (
                    <p className="text-xs text-ink-secondary truncate">{verifiedSubtitle}</p>
                  )}
                </div>
              </div>

              {/* Step progress indicator for 2-step temp-password flow */}
              {!preview.accountExists && preview.requiresTemporaryPassword && (
                <div className="flex items-center gap-2 text-xs">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium ${
                      step === 'verify-temp'
                        ? 'bg-brand-600 text-white'
                        : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {step === 'set-password' ? <Check size={12} aria-hidden="true" /> : '1'}
                    <span>{isArabic ? 'كلمة المرور المؤقتة' : 'Verify Temp Password'}</span>
                  </span>
                  <span className="h-px flex-1 bg-line" />
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium ${
                      step === 'set-password'
                        ? 'bg-brand-600 text-white'
                        : 'bg-surface-subtle text-ink-muted'
                    }`}
                  >
                    <span>2</span>
                    <span>{isArabic ? 'كلمة المرور الجديدة' : 'New Password'}</span>
                  </span>
                </div>
              )}

              {preview.locked && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 dark:border-rose-500/30 dark:bg-rose-500/10 p-3 text-xs text-rose-800 dark:text-rose-200">
                  {isArabic
                    ? 'تم قفل هذه الدعوة بعد عدة محاولات خاطئة. يرجى طلب إعادة إرسال الدعوة من المسؤول.'
                    : 'This invitation was locked after too many incorrect temporary password attempts. Ask your workspace admin to resend it.'}
                </div>
              )}

              {inlineError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-300 bg-rose-50 dark:border-rose-500/30 dark:bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200"
                >
                  {inlineError}
                </div>
              )}

              {step === 'verify-temp' && (
                <form onSubmit={(e) => void handleVerifyTempPassword(e)} className="space-y-4">
                  <div>
                    <h1 className="text-lg font-bold text-ink-primary">
                      {isArabic ? 'تفعيل حسابك الوظيفي' : 'Activate your account'}
                    </h1>
                    <p className="mt-1 text-xs text-ink-secondary">
                      {isArabic
                        ? 'أدخل كلمة المرور المؤقتة المرسلة في بريد الدعوة للمتابعة وتعيين كلمة مرورك الجديدة.'
                        : 'Enter the temporary password from your invitation email to verify your identity and set your new password.'}
                    </p>
                  </div>

                  <div>
                    <label htmlFor="invite-email-readonly" className={labelClassName}>
                      {isArabic ? 'البريد الإلكتروني' : 'Invited Email'}
                    </label>
                    <input
                      id="invite-email-readonly"
                      type="text"
                      readOnly
                      value={preview.maskedEmail ?? ''}
                      className={`${inputClassName} bg-surface-subtle text-ink-secondary cursor-not-allowed`}
                    />
                  </div>

                  <PasswordInput
                    id="invite-temp-password"
                    label={
                      isArabic
                        ? 'كلمة المرور المؤقتة (من البريد الإلكتروني)'
                        : 'Temporary Password (from your email)'
                    }
                    value={tempPassword}
                    onChange={setTempPassword}
                    placeholder={isArabic ? 'أدخل كلمة المرور المؤقتة' : 'Enter temporary password'}
                    autoComplete="one-time-code"
                    isArabic={isArabic}
                  />

                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    loading={submitting}
                    disabled={Boolean(preview.locked) || !tempPassword.trim()}
                    className="w-full"
                  >
                    <KeyRound size={15} aria-hidden="true" />
                    <span>
                      {isArabic ? 'التحقق والمتابعة' : 'Verify Temporary Password'}
                    </span>
                    <ArrowRight size={15} className="rtl:rotate-180" aria-hidden="true" />
                  </Button>
                </form>
              )}

              {step === 'set-password' && (
                <form onSubmit={(e) => void handleCompleteNewUser(e)} className="space-y-4">
                  <div>
                    <h1 className="text-lg font-bold text-ink-primary">
                      {isArabic ? 'تعيين كلمة المرور الجديدة' : 'Set your new password'}
                    </h1>
                    <p className="mt-1 text-xs text-ink-secondary">
                      {isArabic
                        ? 'اختر كلمة مرور خاصة بك لحفظها على حسابك وتفعيل دخولك لتطبيق حاضر.'
                        : 'Choose a personal password (at least 8 characters) to save to your account.'}
                    </p>
                  </div>

                  <div>
                    <label htmlFor="invite-email-step2" className={labelClassName}>
                      {isArabic ? 'البريد الإلكتروني' : 'Work Email'}
                    </label>
                    <input
                      id="invite-email-step2"
                      type="email"
                      readOnly
                      value={verifiedEmail || preview.maskedEmail || ''}
                      className={`${inputClassName} bg-surface-subtle text-ink-secondary cursor-not-allowed`}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="invite-first-name" className={labelClassName}>
                        {isArabic ? 'الاسم الأول' : 'First Name'}
                      </label>
                      <input
                        id="invite-first-name"
                        type="text"
                        required
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        className={inputClassName}
                      />
                    </div>
                    <div>
                      <label htmlFor="invite-last-name" className={labelClassName}>
                        {isArabic ? 'اسم العائلة' : 'Last Name'}
                      </label>
                      <input
                        id="invite-last-name"
                        type="text"
                        required
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        className={inputClassName}
                      />
                    </div>
                  </div>

                  <PasswordInput
                    id="invite-new-password"
                    label={isArabic ? 'كلمة المرور الجديدة' : 'New Password'}
                    value={newPassword}
                    onChange={setNewPassword}
                    autoComplete="new-password"
                    isArabic={isArabic}
                  />

                  <PasswordInput
                    id="invite-confirm-password"
                    label={isArabic ? 'تأكيد كلمة المرور الجديدة' : 'Confirm New Password'}
                    value={confirmPassword}
                    onChange={setConfirmPassword}
                    autoComplete="new-password"
                    isArabic={isArabic}
                  />

                  <label className="flex items-start gap-2 text-xs text-ink-secondary cursor-pointer">
                    <input
                      type="checkbox"
                      checked={agreedTerms}
                      onChange={(e) => setAgreedTerms(e.target.checked)}
                      className="mt-0.5 rounded border-line accent-brand-600"
                    />
                    <span>
                      {isArabic
                        ? 'أوافق على شروط الاستخدام وسياسة الخصوصية لمنصة حاضر.'
                        : 'I agree to the Hazir Terms of Service and Privacy Policy.'}
                    </span>
                  </label>

                  <div className="flex items-center gap-2">
                    {preview.requiresTemporaryPassword && (
                      <Button
                        type="button"
                        variant="outline"
                        size="md"
                        onClick={() => {
                          setInlineError(null);
                          setStep('verify-temp');
                        }}
                      >
                        <ArrowLeft size={15} className="rtl:rotate-180" aria-hidden="true" />
                      </Button>
                    )}
                    <Button
                      type="submit"
                      variant="primary"
                      size="md"
                      loading={submitting}
                      className="flex-1"
                    >
                      <ShieldCheck size={15} aria-hidden="true" />
                      <span>
                        {isArabic ? 'حفظ كلمة المرور وتفعيل الحساب' : 'Save Password & Activate'}
                      </span>
                    </Button>
                  </div>
                </form>
              )}

              {step === 'existing-account' && (
                <form onSubmit={(e) => void handleJoinExistingUser(e)} className="space-y-4">
                  <div>
                    <h1 className="text-lg font-bold text-ink-primary">
                      {isArabic
                        ? `الانضمام إلى ${workspaceName}`
                        : `Join ${workspaceName}`}
                    </h1>
                    <p className="mt-1 text-xs text-ink-secondary">
                      {signedInMaybeOwner
                        ? isArabic
                          ? 'لديك حساب نشط في حاضر بالفعل. اضغط أدناه للانضمام إلى مساحة العمل.'
                          : 'You already have a Hazir account and are signed in. Click below to join this workspace.'
                        : isArabic
                          ? 'لديك حساب حاضر بهذا البريد الإلكتروني. أدخل كلمة مرورك الحالية للانضمام إلى مساحة العمل.'
                          : 'You already have a Hazir account with this email. Enter your existing password to join this workspace.'}
                    </p>
                  </div>

                  <div>
                    <label htmlFor="invite-existing-email" className={labelClassName}>
                      {isArabic ? 'البريد الإلكتروني' : 'Email'}
                    </label>
                    <input
                      id="invite-existing-email"
                      type="text"
                      readOnly
                      value={preview.maskedEmail ?? ''}
                      className={`${inputClassName} bg-surface-subtle text-ink-secondary cursor-not-allowed`}
                    />
                  </div>

                  {!signedInMaybeOwner && (
                    <PasswordInput
                      id="invite-existing-password"
                      label={isArabic ? 'كلمة مرور حسابك الحالي' : 'Your Hazir Account Password'}
                      value={existingPassword}
                      onChange={setExistingPassword}
                      autoComplete="current-password"
                      isArabic={isArabic}
                    />
                  )}

                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    loading={submitting}
                    className="w-full"
                  >
                    <ShieldCheck size={15} aria-hidden="true" />
                    <span>{isArabic ? 'قبول والانضمام' : 'Accept & Join Workspace'}</span>
                  </Button>
                </form>
              )}
            </>
          )}
        </div>
      </div>

      {/* Footer */}
      <div className="text-center text-xs text-ink-muted">
        {isArabic
          ? 'حاضر · منصة إدارة الموارد البشرية والحضور الذكي'
          : 'Hazir · Audited HR & Smart Attendance Platform'}
      </div>
    </div>
  );
};
