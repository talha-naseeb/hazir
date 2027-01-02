import React, { useEffect, useId, useRef, useState } from 'react';
import { Building2, Eye, EyeOff, Languages, Mail, Moon, Shield, Sun } from 'lucide-react';
import {
  ApiError,
  confirmPasswordResetApi,
  loginAdmin,
  requestPasswordResetApi,
  SERVICE_UNAVAILABLE_MESSAGE,
  UserSession,
  verifyPasswordResetTokenApi,
} from '../api/client';
import {
  AuthDiscoveryResult,
  discoverAdminAuth,
  registerAdminWorkspace,
} from '../api/workspacesApi';
import { AuthDeckMobileStrip, AuthDeckShowcase } from './AuthDeckShowcase';
import { Button } from './ui/Button';
import { cn } from './ui/cn';
import { StateNotice } from './ui/StateNotice';
import { useToast } from './ui/ToastProvider';
import { inputClassName, labelClassName } from './ui/FormControls';

interface AdminLoginScreenProps {
  onAuthenticated: (session: UserSession) => void;
  isDark?: boolean;
  onToggleTheme?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  isArabic?: boolean;
  onToggleLanguage?: () => void;
  sessionExpiredNotice?: string | null;
}

export const AdminLoginScreen: React.FC<AdminLoginScreenProps> = ({
  onAuthenticated,
  isDark = false,
  onToggleTheme,
  isArabic = false,
  onToggleLanguage,
  sessionExpiredNotice,
}) => {
  const [resetToken, setResetToken] = useState<string>(() =>
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('resetToken') || ''
      : '',
  );
  const [email, setEmail] = useState<string>(() =>
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('email') || ''
      : '',
  );
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const toast = useToast();
  const [resetLinkError, setResetLinkError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [mode, setMode] = useState<'login' | 'register' | 'forgot' | 'reset'>(() =>
    resetToken ? 'reset' : 'login',
  );
  const [slideDirection, setSlideDirection] = useState<'none' | 'forward' | 'backward'>('none');
  const [resetLinkStatus, setResetLinkStatus] = useState<
    'idle' | 'verifying' | 'valid' | 'invalid'
  >(() => (resetToken ? 'verifying' : 'idle'));
  const [verifiedResetEmail, setVerifiedResetEmail] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  useEffect(() => {
    if (mode !== 'reset' || !resetToken) return;
    // Strip the secret token from the address bar so it does not stay in browser history or Referer headers.
    if (
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).has('resetToken')
    ) {
      window.history.replaceState({}, '', '/workspace/login');
    }
    let cancelled = false;
    setResetLinkStatus('verifying');
    setResetLinkError(null);
    void verifyPasswordResetTokenApi(resetToken)
      .then((res) => {
        if (cancelled) return;
        setVerifiedResetEmail(res.email);
        setEmail((prev) => prev || res.email);
        setResetLinkStatus('valid');
      })
      .catch((err) => {
        if (cancelled) return;
        setResetLinkStatus('invalid');
        const apiErr = err instanceof ApiError ? err : null;
        const msg = isArabic
          ? apiErr?.code === 'RESET_TOKEN_USED'
            ? 'تم استخدام رابط إعادة التعيين بالفعل.'
            : apiErr?.code === 'RESET_TOKEN_EXPIRED'
              ? 'انتهت صلاحية رابط إعادة التعيين.'
              : 'رابط إعادة التعيين غير صالح.'
          : apiErr?.message || 'Invalid or expired reset link.';
        setResetLinkError(msg);
        toast.error(msg);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, resetToken]);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [workspaceName, setWorkspaceName] = useState('');
  const [discovery, setDiscovery] = useState<AuthDiscoveryResult | null>(null);
  const [emailExpanded, setEmailExpanded] = useState(() => Boolean(resetToken));
  const [lastAuthMethod] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem('hazir:last-auth-method');
    } catch {
      return null;
    }
  });
  const passwordId = useId();
  const [splashPhase, setSplashPhase] = useState<'show' | 'fade' | 'gone'>(() =>
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      ? 'gone'
      : 'show',
  );

  useEffect(() => {
    if (splashPhase === 'gone') return;
    const fadeTimer = window.setTimeout(() => setSplashPhase('fade'), 950);
    const goneTimer = window.setTimeout(() => setSplashPhase('gone'), 1400);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(goneTimer);
    };
  }, [splashPhase]);

  const handleEmailBlur = async () => {
    if (mode !== 'login') return;
    const trimmed = email.trim().toLowerCase();
    if (!trimmed.includes('@') || !trimmed.includes('.')) {
      setDiscovery(null);
      return;
    }
    try {
      setDiscovery(await discoverAdminAuth(trimmed));
    } catch {
      // Discovery is advisory; keep login available.
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;
    const startedAt = Date.now();
    setSubmitting(true);
    try {
      if (mode === 'forgot') {
        const res = await requestPasswordResetApi(email);
        toast.success(
          isArabic ? 'تم إرسال رابط إعادة التعيين.' : res.message,
        );
      } else if (mode === 'reset') {
        if (resetLinkStatus !== 'valid') return;
        if (newPassword.length < 8) {
          toast.error(
            isArabic ? 'كلمة المرور 8 أحرف على الأقل.' : 'Use at least 8 characters.',
          );
          return;
        }
        if (confirmPassword !== newPassword) {
          toast.error(
            isArabic ? 'كلمتا المرور غير متطابقتين.' : 'Passwords do not match.',
          );
          return;
        }
        await confirmPasswordResetApi(resetToken, newPassword);
        setPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setResetToken('');
        setResetLinkStatus('idle');
        setVerifiedResetEmail(null);
        if (typeof window !== 'undefined') {
          window.history.replaceState({}, '', '/workspace/login');
        }
        setSlideDirection('backward');
        setMode('login');
        toast.success(
          isArabic ? 'تم تحديث كلمة المرور.' : 'Password updated. Sign in now.',
        );
      } else if (mode === 'register') {
        const res = await registerAdminWorkspace({
          email: email.trim(),
          password,
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          workspaceName: workspaceName.trim(),
        });
        setEmail(res.email);
        setPassword('');
        setFirstName('');
        setLastName('');
        setWorkspaceName('');
        setEmailExpanded(true);
        setSlideDirection('backward');
        setMode('login');
        toast.success(
          isArabic
            ? 'تم إنشاء الحساب. تحقق من بريدك.'
            : 'Account created. Check your email.',
        );
      } else {
        try { window.localStorage.setItem('hazir:last-auth-method', 'email'); } catch { /* ignore */ }
        const session = await loginAdmin(email.trim(), password);
        toast.success(isArabic ? 'تم تسجيل الدخول.' : 'Signed in.');
        onAuthenticated(session);
      }
    } catch (requestError) {
      const isUnavailable =
        requestError instanceof ApiError &&
        requestError.message === SERVICE_UNAVAILABLE_MESSAGE;
      if (isUnavailable) {
        toast.error(
          isArabic ? 'الخدمة غير متاحة مؤقتاً.' : 'Service temporarily unavailable.',
        );
      } else if (requestError instanceof ApiError) {
        toast.error(
          isArabic && requestError.code === 'ACCOUNT_NOT_FOUND'
            ? 'لا يوجد حساب بهذا البريد.'
            : requestError.message,
        );
      } else {
        toast.error(
          isArabic ? 'تعذر تسجيل الدخول.' : 'Unable to sign in.',
        );
      }
    } finally {
      if (import.meta.env.MODE !== 'test') {
        const remainingMs = 300 - (Date.now() - startedAt);
        if (remainingMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, remainingMs));
        }
      }
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const ssoWorkspaces = discovery?.workspaces.map((w) => w.name).filter(Boolean).join(', ');
  const ssoProvider = discovery?.workspaces[0]?.provider ?? 'SSO';

  const authInputClassName = cn(
    inputClassName,
    // Glass inputs so the ح watermark shows through uniformly (no solid fill).
    'bg-white/40 dark:bg-white/[0.06] border-white/50 dark:border-white/10 backdrop-blur-sm',
    'focus-visible:border-sky-600 focus-visible:ring-sky-600/20 dark:focus-visible:border-sky-400 dark:focus-visible:ring-sky-400/25',
  );

  const switchAuthMode = (nextMode: 'login' | 'register') => {
    if (nextMode !== mode) {
      setSlideDirection(nextMode === 'register' ? 'forward' : 'backward');
    }
    setResetLinkError(null);
    setDiscovery(null);
    setEmailExpanded(true);
    setMode(nextMode);
  };

  const panelSlideClass =
    slideDirection === 'forward'
      ? isArabic
        ? 'auth-panel-slide-left'
        : 'auth-panel-slide-right'
      : slideDirection === 'backward'
        ? isArabic
          ? 'auth-panel-slide-right'
          : 'auth-panel-slide-left'
        : '';

  return (
    <main className="auth-ice-navy min-h-screen bg-surface-canvas grid grid-cols-1 lg:grid-cols-12 transition-colors duration-200">
      {splashPhase !== 'gone' && (
        <div
          data-testid="hazir-splash"
          aria-hidden="true"
          className={cn(
            'fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-[#07162B] text-white transition-opacity duration-500',
            splashPhase === 'fade' ? 'opacity-0 pointer-events-none' : 'opacity-100',
          )}
        >
          <img src="/hazir-mark.png" alt="" width={96} height={96} className="auth-splash-mark" />
          <div className="text-3xl font-extrabold tracking-tight">
            Hazir <span className="text-sky-300">حاضر</span>
          </div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.22em] text-sky-200/80">
            {isArabic ? 'الحضور الذكي' : 'Smart Attendance'}
          </div>
        </div>
      )}

      <AuthDeckShowcase isArabic={isArabic} isDark={isDark} />

      <div className="relative lg:col-span-6 flex min-h-screen flex-col px-4 py-6 sm:px-8 lg:px-10 bg-surface-canvas auth-login-in">
        {/* Transparent ح watermark behind the sign-in card (trial) */}
        <img
          src="/brand/hazir-mark-transparent.png"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 w-[min(470px,82%)] -translate-x-1/2 -translate-y-1/2 select-none opacity-[0.10] dark:opacity-[0.08] dark:blur-[6px] dark:saturate-[0.75]"
        />
        {/* Quiet Top-End Controls */}
        <header className="z-20 flex w-full items-center justify-end gap-1 lg:absolute lg:end-10 lg:top-6 lg:w-auto">
          {onToggleLanguage && (
            <button
              type="button"
              onClick={onToggleLanguage}
              aria-label={isArabic ? 'Switch to English' : 'التبديل إلى العربية'}
              className="inline-flex items-center gap-1.5 min-h-[34px] px-2.5 py-1.5 rounded-lg text-xs font-medium text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 dark:focus-visible:ring-sky-400"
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
              className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 dark:focus-visible:ring-sky-400"
            >
              {isDark ? (
                <Sun size={15} aria-hidden="true" />
              ) : (
                <Moon size={15} aria-hidden="true" />
              )}
            </button>
          )}
        </header>

        <div className="flex w-full flex-1 flex-col items-center justify-center py-6 lg:py-16">
          <div className="lg:hidden w-full max-w-[440px] mb-4">
            <AuthDeckMobileStrip isArabic={isArabic} />
          </div>

          <div data-testid="hazir-auth-card" className="w-full max-w-[440px] mx-auto">
          {/* Trial: transparent glass card over the ح watermark.
              Revert: restore "border-line bg-surface-card shadow-sm"
              and remove the watermark <img> above. */}
          <div className="relative rounded-3xl border border-white/60 bg-white/35 shadow-[0_24px_60px_-24px_rgba(7,22,43,0.35)] backdrop-blur-xl px-6 py-7 sm:px-8 dark:border-white/10 dark:bg-white/[0.04]">
            {/* Transparent Hazir logo — no repeated header card */}
            <div data-testid="hazir-auth-logo" className="mb-7 flex justify-center bg-transparent">
              <a
                href="https://hazir.online"
                aria-label={isArabic ? 'Hazir — الموقع الرئيسي' : 'Hazir — main website'}
                className="inline-flex items-center gap-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
              >
                <img src="/hazir-mark.png" alt="" width={48} height={48} className="shrink-0" />
                <span className="flex flex-col leading-none">
                  <span className="text-[22px] font-extrabold tracking-tight text-ink-primary">
                    Hazir <span className="text-sky-600 dark:text-sky-300">حاضر</span>
                  </span>
                  <span className="mt-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-ink-muted">
                    {isArabic ? 'الحضور الذكي' : 'Smart Attendance'}
                  </span>
                </span>
              </a>
            </div>

          <div key={`heading-${mode}`} className={cn('mb-5', panelSlideClass)}>
            <h1 className="text-xl font-semibold tracking-tight text-ink-primary">
              {mode === 'register'
                ? isArabic
                  ? 'إنشاء مساحة عمل Hazir'
                  : 'Create your Hazir workspace'
                : mode === 'forgot'
                  ? isArabic
                    ? 'استعادة كلمة المرور'
                    : 'Reset your password'
                  : mode === 'reset'
                    ? isArabic
                      ? 'تعيين كلمة مرور جديدة'
                      : 'Set a new password'
                    : isArabic
                      ? 'تسجيل الدخول إلى Hazir'
                      : 'Sign in to Hazir'}
            </h1>
            <p className="mt-1 text-xs text-ink-muted">
              {mode === 'register'
                ? isArabic
                  ? 'ابدأ بإعداد حساب المالك ومساحة عمل شركتك.'
                  : 'Set up an owner account for your HR & attendance team.'
                : mode === 'forgot'
                  ? isArabic
                    ? 'أدخل بريد العمل وسنرسل رابط إعادة التعيين.'
                    : 'Enter your work email to receive a password reset link.'
                  : mode === 'reset'
                    ? isArabic
                      ? 'أدخل كلمة مرور قوية لحساب الإدارة.'
                      : 'Choose a strong password for your admin account.'
                    : isArabic
                      ? 'أدخل بريد العمل للمتابعة إلى لوحة التحكم.'
                      : 'Enter your work credentials to access the admin console.'}
            </p>
          </div>

          {mode === 'login' && !emailExpanded && (
            <div className="space-y-3" data-testid="auth-stacked-actions">
              <button
                type="button"
                onClick={() => setEmailExpanded(true)}
                className="relative w-full min-h-[52px] rounded-full bg-[#07162B] dark:bg-sky-400 text-white dark:text-[#041122] font-semibold text-[15px] inline-flex items-center justify-center gap-2.5 hover:opacity-92 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
              >
                <Mail size={18} aria-hidden="true" />
                {isArabic ? 'المتابعة بالبريد الإلكتروني' : 'Continue with email'}
                {lastAuthMethod === 'email' && (
                  <span className="absolute -top-2 end-4 rounded-full bg-sky-400 dark:bg-[#07162B] text-[#041122] dark:text-sky-200 text-[10px] font-bold px-2 py-0.5 shadow">
                    {isArabic ? 'آخر استخدام' : 'Last used'}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => switchAuthMode('register')}
                className="w-full min-h-[52px] rounded-full border border-white/50 dark:border-white/10 bg-white/25 dark:bg-white/[0.04] backdrop-blur text-ink-primary font-semibold text-[15px] inline-flex items-center justify-center gap-2.5 hover:bg-white/40 dark:hover:bg-white/[0.08] transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
              >
                <Building2 size={18} aria-hidden="true" />
                {isArabic ? 'إنشاء مساحة عمل جديدة' : 'Create a workspace'}
              </button>
              <p className="flex items-center justify-center gap-1.5 pt-1 text-[11px] text-ink-muted">
                <Shield size={12} aria-hidden="true" />
                {isArabic
                  ? 'مساحات المؤسسات: الدخول الموحد Microsoft Entra عند فرضه'
                  : 'Enterprise workspaces: Microsoft Entra SSO when enforced'}
              </p>
            </div>
          )}

          {(mode !== 'login' || emailExpanded) && (
          <section className="rounded-2xl bg-transparent border border-white/40 dark:border-white/10 shadow-none p-6 sm:p-7 overflow-hidden auth-caption-in">
            <form onSubmit={handleSubmit} autoComplete="off">
              <div key={`fields-${mode}`} className={cn('space-y-4', panelSlideClass)}>
              {sessionExpiredNotice && (
                <StateNotice
                  tone="warning"
                  role="alert"
                  title={isArabic ? 'انتهت صلاحية الجلسة' : 'Session Expired'}
                >
                  {sessionExpiredNotice}
                </StateNotice>
              )}

              {mode === 'register' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block">
                    <span className={labelClassName}>
                      {isArabic ? 'الاسم الأول' : 'First name'}
                    </span>
                    <input
                      required
                      type="text"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder={isArabic ? 'مثال: سارة' : 'e.g. Sarah'}
                      autoComplete="given-name"
                      className={authInputClassName}
                    />
                  </label>
                  <label className="block">
                    <span className={labelClassName}>
                      {isArabic ? 'اسم العائلة' : 'Last name'}
                    </span>
                    <input
                      required
                      type="text"
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      placeholder={isArabic ? 'مثال: القحطاني' : 'e.g. Al-Qahtani'}
                      autoComplete="family-name"
                      className={authInputClassName}
                    />
                  </label>
                  <label className="block sm:col-span-2">
                    <span className={labelClassName}>
                      {isArabic ? 'اسم الشركة / مساحة العمل' : 'Company / Workspace'}
                    </span>
                    <input
                      required
                      minLength={2}
                      type="text"
                      value={workspaceName}
                      onChange={(e) => setWorkspaceName(e.target.value)}
                      placeholder={isArabic ? 'شركة النخبة للعمليات' : 'Acme Operations'}
                      autoComplete="organization"
                      className={authInputClassName}
                    />
                  </label>
                </div>
              )}

              {mode !== 'reset' && (
                <label className="block">
                  <span className={labelClassName}>
                    {isArabic ? 'البريد الإلكتروني' : 'Work email'}
                  </span>
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value);
                      if (discovery) setDiscovery(null);
                    }}
                    onBlur={() => void handleEmailBlur()}
                    placeholder="name@company.com"
                    className={authInputClassName}
                    autoComplete="username"
                  />
                </label>
              )}

              {mode === 'reset' && resetLinkStatus === 'verifying' && (
                <StateNotice tone="info">
                  {isArabic
                    ? 'جاري التحقق من رابط إعادة تعيين كلمة المرور…'
                    : 'Verifying your password reset link…'}
                </StateNotice>
              )}

              {mode === 'reset' && resetLinkStatus === 'invalid' && (
                <>
                  {resetLinkError && <StateNotice tone="error">{resetLinkError}</StateNotice>}
                  <Button
                    type="button"
                    variant="primary"
                    size="lg"
                    onClick={() => {
                      setResetLinkError(null);
                      setResetToken('');
                      setVerifiedResetEmail(null);
                      setResetLinkStatus('idle');
                      setSlideDirection('backward');
                      setMode('forgot');
                    }}
                    className="w-full mt-1 focus-visible:ring-sky-600 dark:focus-visible:ring-sky-400"
                  >
                    {isArabic ? 'طلب رابط إعادة تعيين جديد' : 'Request a new reset link'}
                  </Button>
                </>
              )}

              {mode === 'reset' && resetLinkStatus === 'valid' && (
                <>
                  {verifiedResetEmail && (
                    <StateNotice tone="success">
                      {isArabic
                        ? `تم التحقق من صلاحية رابط إعادة التعيين لحساب ${verifiedResetEmail}.`
                        : `Verified reset link for ${verifiedResetEmail}.`}
                    </StateNotice>
                  )}
                  <div className="block">
                    <span className={labelClassName}>
                      {isArabic ? 'كلمة المرور الجديدة' : 'New password'}
                    </span>
                    <div className="relative">
                      <input
                        required
                        minLength={8}
                        type={showPassword ? 'text' : 'password'}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="••••••••••••"
                        className={`${authInputClassName} pe-10`}
                        autoComplete="new-password"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={
                          showPassword
                            ? isArabic
                              ? 'إخفاء كلمة المرور'
                              : 'Hide password'
                            : isArabic
                              ? 'إظهار كلمة المرور'
                              : 'Show password'
                        }
                        className="absolute inset-y-0 end-0 px-3 inline-flex items-center text-ink-muted hover:text-ink-primary transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 dark:focus-visible:ring-sky-400 rounded-e-lg"
                      >
                        {showPassword ? (
                          <EyeOff size={15} aria-hidden="true" />
                        ) : (
                          <Eye size={15} aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>
                  <label className="block">
                    <span className={labelClassName}>
                      {isArabic ? 'تأكيد كلمة المرور الجديدة' : 'Confirm new password'}
                    </span>
                    <input
                      required
                      minLength={8}
                      type={showPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••••••"
                      className={authInputClassName}
                      autoComplete="new-password"
                    />
                  </label>
                </>
              )}

              {discovery && !discovery.passwordAllowed && mode === 'login' && (
                <StateNotice
                  tone="warning"
                  title={isArabic ? 'تسجيل الدخول الموحد (SSO) إلزامي' : 'Enterprise SSO Enforced'}
                >
                  {isArabic
                    ? `تم تفعيل الدخول الموحد الإلزامي (${ssoProvider})${ssoWorkspaces ? ` لمساحة العمل (${ssoWorkspaces})` : ''}. يرجى المتابعة عبر مزود الهوية المؤسسي.`
                    : `${ssoProvider} SSO is enforced${ssoWorkspaces ? ` for ${ssoWorkspaces}` : ''}; password sign-in is disabled by workspace policy.`}
                </StateNotice>
              )}

              {(mode === 'login' || mode === 'register') && (
                <div className="block">
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor={passwordId} className="text-xs font-medium text-ink-secondary">
                      {isArabic ? 'كلمة المرور' : 'Password'}
                    </label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => {
                          setResetLinkError(null);
                          setSlideDirection('forward');
                          setMode('forgot');
                        }}
                        className="text-xs font-semibold text-sky-700 hover:text-sky-800 dark:text-sky-400 dark:hover:text-sky-300 cursor-pointer"
                      >
                        {isArabic ? 'نسيت كلمة المرور؟' : 'Forgot password?'}
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      id={passwordId}
                      required
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="••••••••••••"
                      className={`${authInputClassName} pe-10`}
                      autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={
                        showPassword
                          ? isArabic
                            ? 'إخفاء كلمة المرور'
                            : 'Hide password'
                          : isArabic
                            ? 'إظهار كلمة المرور'
                            : 'Show password'
                      }
                      className="absolute inset-y-0 end-0 px-3 inline-flex items-center text-ink-muted hover:text-ink-primary transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 dark:focus-visible:ring-sky-400 rounded-e-lg"
                    >
                      {showPassword ? (
                        <EyeOff size={15} aria-hidden="true" />
                      ) : (
                        <Eye size={15} aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              {(mode !== 'reset' || resetLinkStatus === 'valid') && (
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  loading={submitting}
                  disabled={
                    mode === 'forgot'
                      ? !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
                      : mode === 'reset'
                        ? newPassword.length < 8 || confirmPassword !== newPassword
                        : mode === 'register'
                          ? !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
                            password.length < 8 ||
                            !firstName.trim() ||
                            !lastName.trim() ||
                            !workspaceName.trim()
                          : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
                            !password
                  }
                  className="w-full mt-1 focus-visible:ring-sky-600 dark:focus-visible:ring-sky-400"
                >
                  {submitting
                    ? isArabic
                      ? 'جاري المعالجة…'
                      : 'Processing…'
                    : mode === 'forgot'
                      ? isArabic
                        ? 'إرسال رابط إعادة التعيين'
                        : 'Send reset link'
                      : mode === 'reset'
                        ? isArabic
                          ? 'تعيين كلمة المرور الجديدة'
                          : 'Set new password'
                        : isArabic
                          ? mode === 'register'
                            ? 'إنشاء مساحة العمل'
                            : 'تسجيل الدخول'
                          : mode === 'register'
                            ? 'Create workspace'
                            : 'Sign in'}
                </Button>
              )}

              {(mode === 'forgot' || mode === 'reset') && (
                <div className="text-center pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setResetLinkError(null);
                      setSlideDirection('backward');
                      setMode('login');
                    }}
                    className="text-xs font-semibold text-ink-secondary hover:text-ink-primary cursor-pointer"
                  >
                    {isArabic ? '← العودة لتسجيل الدخول' : '← Back to sign in'}
                  </button>
                </div>
              )}
              </div>
            </form>

            {mode === 'login' && (
              <div className="mt-4 flex items-center justify-center gap-2 rounded-lg px-3 py-2 border border-white/40 dark:border-white/10 bg-white/20 dark:bg-white/[0.03] text-xs text-ink-secondary">
                <Shield size={14} className="text-sky-700 dark:text-sky-400 flex-shrink-0" aria-hidden="true" />
                <span>
                  {isArabic
                    ? 'يدعم الدخول الموحد للمؤسسات عبر Microsoft Entra ID'
                    : 'Microsoft Entra ID Enterprise SSO supported'}
                </span>
              </div>
            )}
          </section>
          )}

          <p className="mt-5 text-center text-xs text-ink-muted">
            {mode === 'login'
              ? isArabic
                ? 'تحتاج مساحة عمل جديدة؟ '
                : 'Need a new workspace? '
              : isArabic
                ? 'لديك حساب بالفعل؟ '
                : 'Already have an account? '}
            <button
              type="button"
              onClick={() => switchAuthMode(mode === 'login' ? 'register' : 'login')}
              className="font-medium text-sky-700 dark:text-sky-400 hover:underline cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 dark:focus-visible:ring-sky-400"
            >
              {mode === 'login'
                ? isArabic
                  ? 'إنشاء مساحة عمل'
                  : 'Create one'
                : isArabic
                  ? 'تسجيل الدخول'
                  : 'Sign in'}
            </button>
          </p>
          </div>
          </div>
        </div>

        {/* Quiet Footer */}
        <footer className="z-20 w-full max-w-[440px] mx-auto text-center text-[11px] text-ink-muted space-y-1.5 pb-2 lg:absolute lg:bottom-5 lg:left-1/2 lg:-translate-x-1/2 lg:pb-0">
          <div>
            <a
              href={isArabic ? 'https://hazir.online/ar/privacy' : 'https://hazir.online/en/privacy'}
              className="hover:text-ink-primary hover:underline underline-offset-2"
            >
              {isArabic ? 'سياسة الخصوصية' : 'Privacy Policy'}
            </a>
            <span aria-hidden="true"> · </span>
            <a
              href={isArabic ? 'https://hazir.online/ar/terms' : 'https://hazir.online/en/terms'}
              className="hover:text-ink-primary hover:underline underline-offset-2"
            >
              {isArabic ? 'الشروط' : 'Terms'}
            </a>
          </div>
          <div>
            {isArabic
              ? 'Hazir · جميع جلسات الإدارة محمية ومُسجلة'
              : 'Hazir · Audited HR & Attendance Console'}
          </div>
        </footer>
      </div>
    </main>
  );
};
