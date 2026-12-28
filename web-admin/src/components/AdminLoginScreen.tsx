import React, { useEffect, useId, useState } from 'react';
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
import { ShiftlyLogo } from './ShiftlyLogo';
import { Button } from './ui/Button';
import { cn } from './ui/cn';
import { StateNotice } from './ui/StateNotice';
import { Toast } from './ui/Toast';
import { inputClassName, labelClassName } from './ui/FormControls';

interface AdminLoginScreenProps {
  onAuthenticated: (session: UserSession) => void;
  isDark?: boolean;
  onToggleTheme?: () => void;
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
  const initialResetToken =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('resetToken') || ''
      : '';
  const initialEmail =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('email') || ''
      : '';

  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [mode, setMode] = useState<'login' | 'register' | 'forgot' | 'reset'>(
    initialResetToken ? 'reset' : 'login',
  );
  const [slideDirection, setSlideDirection] = useState<'none' | 'forward' | 'backward'>('none');
  const [resetToken, setResetToken] = useState(initialResetToken);
  const [devResetUrl, setDevResetUrl] = useState<string | null>(null);
  const [tokenFromUrl, setTokenFromUrl] = useState(Boolean(initialResetToken));
  const [verifiedResetEmail, setVerifiedResetEmail] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');

  useEffect(() => {
    if (!initialResetToken) return;
    let cancelled = false;
    void verifyPasswordResetTokenApi(initialResetToken)
      .then((res) => {
        if (cancelled) return;
        setVerifiedResetEmail(res.email);
        if (!email) setEmail(res.email);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof ApiError ? err.message : 'Invalid or expired reset link.');
      });
    return () => {
      cancelled = true;
    };
  }, [initialResetToken]);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [workspaceName, setWorkspaceName] = useState('');
  const [discovery, setDiscovery] = useState<AuthDiscoveryResult | null>(null);
  const [emailExpanded, setEmailExpanded] = useState(Boolean(initialResetToken));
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
    setSubmitting(true);
    setError(null);
    setInfoNotice(null);
    setToast(null);
    try {
      if (mode === 'forgot') {
        const res = await requestPasswordResetApi(email);
        if (res.resetToken && typeof window !== 'undefined') {
          const url = `${window.location.origin}/workspace/login?resetToken=${encodeURIComponent(
            res.resetToken,
          )}&email=${encodeURIComponent(email.trim().toLowerCase())}`;
          setDevResetUrl(url);
        }
        setInfoNotice(
          isArabic
            ? 'تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني (صالح لمدة 15 دقيقة).'
            : res.message,
        );
      } else if (mode === 'reset') {
        await confirmPasswordResetApi(resetToken, newPassword);
        setPassword('');
        setNewPassword('');
        setResetToken('');
        setDevResetUrl(null);
        setTokenFromUrl(false);
        setVerifiedResetEmail(null);
        if (typeof window !== 'undefined') {
          window.history.replaceState({}, '', '/workspace/login');
        }
        setSlideDirection('backward');
        setMode('login');
        setInfoNotice(
          isArabic
            ? 'تم تحديث كلمة المرور بنجاح. يمكنك الآن تسجيل الدخول.'
            : 'Password reset complete. Sign in with your new password.',
        );
      } else if (mode === 'register') {
        try { window.localStorage.setItem('hazir:last-auth-method', 'email'); } catch { /* ignore */ }
        onAuthenticated(
          await registerAdminWorkspace({
            email: email.trim(),
            password,
            firstName: firstName.trim(),
            lastName: lastName.trim(),
            workspaceName: workspaceName.trim(),
          }),
        );
      } else {
        try { window.localStorage.setItem('hazir:last-auth-method', 'email'); } catch { /* ignore */ }
        onAuthenticated(await loginAdmin(email.trim(), password));
      }
    } catch (requestError) {
      // Availability/server problems go in a floating toast, never as a raw
      // inline dump. Credential errors (e.g. invalid email or password) stay
      // inline next to the form, where they belong.
      const isUnavailable =
        requestError instanceof ApiError &&
        requestError.message === SERVICE_UNAVAILABLE_MESSAGE;
      if (isUnavailable) {
        setToast(
          isArabic
            ? 'الخدمة غير متاحة مؤقتًا. حاول مرة أخرى بعد قليل.'
            : SERVICE_UNAVAILABLE_MESSAGE,
        );
      } else if (requestError instanceof ApiError) {
        setError(requestError.message);
      } else {
        setToast(
          isArabic
            ? 'تعذر تسجيل الدخول إلى بوابة الإدارة.'
            : 'Unable to sign in to the administration console.',
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const ssoWorkspaces = discovery?.workspaces.map((w) => w.name).filter(Boolean).join(', ');
  const ssoProvider = discovery?.workspaces[0]?.provider ?? 'SSO';

  const authInputClassName = cn(
    inputClassName,
    'focus-visible:border-sky-600 focus-visible:ring-sky-600/20 dark:focus-visible:border-sky-400 dark:focus-visible:ring-sky-400/25',
  );

  const switchAuthMode = (nextMode: 'login' | 'register') => {
    if (nextMode !== mode) {
      setSlideDirection(nextMode === 'register' ? 'forward' : 'backward');
    }
    setError(null);
    setInfoNotice(null);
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
      {toast && <Toast message={toast} onClose={() => setToast(null)} />}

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

      <div className="lg:col-span-6 flex flex-col justify-between px-4 py-6 sm:px-8 lg:px-10 bg-surface-canvas auth-login-in">
        {/* Quiet Top-End Controls */}
        <header className="w-full max-w-[440px] mx-auto flex items-center justify-end gap-1">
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

        <div className="lg:hidden w-full max-w-[440px] mx-auto mt-4">
          <AuthDeckMobileStrip isArabic={isArabic} />
        </div>

        <div className="my-auto w-full max-w-[440px] mx-auto">
          {/* Scenic Hazir header — Gulf skyline over navy, logo overlaid */}
          <div
            data-testid="hazir-auth-header"
            className="relative overflow-hidden rounded-t-3xl bg-[#07162B] text-white px-6 pt-6 pb-14"
          >
            <div
              aria-hidden="true"
              className="absolute inset-0 opacity-90"
              style={{
                background:
                  'radial-gradient(circle at 82% 18%, rgba(125,211,252,0.5), transparent 34%), radial-gradient(circle at 12% 8%, rgba(56,189,248,0.35), transparent 42%), linear-gradient(160deg, #0E2B4E 0%, #07162B 62%, #040C18 100%)',
              }}
            />
            <svg
              aria-hidden="true"
              viewBox="0 0 440 90"
              preserveAspectRatio="none"
              className="absolute bottom-0 start-0 w-full h-[74px]"
            >
              <path d="M0 90 L0 58 L28 58 L28 38 L44 38 L44 62 L70 62 L70 26 L86 14 L102 26 L102 64 L132 64 L132 44 L158 44 L158 68 L188 68 L188 30 L204 30 L212 12 L220 30 L236 30 L236 66 L268 66 L268 48 L296 48 L296 70 L326 70 L326 36 L344 36 L352 22 L360 36 L378 36 L378 64 L408 64 L408 52 L440 52 L440 90 Z" fill="rgba(4,12,24,0.72)" />
              <path d="M0 90 L0 72 L60 72 L60 56 L120 56 L120 76 L210 76 L210 60 L300 60 L300 78 L380 78 L380 64 L440 64 L440 90 Z" fill="rgba(56,189,248,0.16)" />
            </svg>
            <img
              src="/hazir-mark.png"
              alt=""
              aria-hidden="true"
              className="absolute -end-5 -top-5 w-32 h-32 opacity-20 select-none"
            />
            <a
              href="https://hazir.online"
              aria-label={isArabic ? 'Hazir — الموقع الرئيسي' : 'Hazir — main website'}
              className="relative z-10 inline-flex items-center gap-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
            >
              <img src="/hazir-mark.png" alt="" width={46} height={46} />
              <span className="flex flex-col leading-none">
                <span className="text-xl font-extrabold tracking-tight">
                  Hazir <span className="text-sky-300">حاضر</span>
                </span>
                <span className="mt-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-sky-200/85">
                  {isArabic ? 'الحضور الذكي' : 'Smart Attendance'}
                </span>
              </span>
            </a>
          </div>
          <div className="rounded-b-3xl border border-t-0 border-line bg-surface-card shadow-sm px-6 py-7 sm:px-8 -mt-6 relative z-10">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
            <a
              href="https://hazir.online"
              aria-label={isArabic ? 'Hazir — الموقع الرئيسي' : 'Hazir — main website'}
              className="hidden"
            >
              <ShiftlyLogo
                size="lg"
                subtitle={isArabic ? 'بوابة الإدارة' : 'Admin Console'}
              />
            </a>

            {false && (mode === 'login' || mode === 'register') && (
              <div
                role="tablist"
                aria-label={isArabic ? 'نوع الحساب' : 'Authentication mode'}
                className="relative grid grid-cols-2 rounded-lg p-0.5 border border-line bg-surface-subtle text-xs min-w-[208px]"
              >
                <span
                  aria-hidden="true"
                  data-testid="auth-mode-indicator"
                  className="absolute top-0.5 bottom-0.5 start-0.5 w-[calc(50%-2px)] rounded-md bg-brand-600 dark:bg-brand-400 shadow-sm auth-tab-thumb"
                  style={{
                    transform:
                      mode === 'register'
                        ? isArabic
                          ? 'translate3d(-100%, 0, 0)'
                          : 'translate3d(100%, 0, 0)'
                        : 'translate3d(0, 0, 0)',
                  }}
                />
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'login'}
                  onClick={() => switchAuthMode('login')}
                  className={cn(
                    'relative z-10 text-center whitespace-nowrap px-2.5 py-1.5 rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 dark:focus-visible:ring-sky-400',
                    mode === 'login'
                      ? 'text-white dark:text-[#041122] font-semibold'
                      : 'text-ink-secondary hover:text-ink-primary font-medium',
                  )}
                >
                  {isArabic ? 'دخول' : 'Sign in'}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'register'}
                  onClick={() => switchAuthMode('register')}
                  className={cn(
                    'relative z-10 text-center whitespace-nowrap px-2.5 py-1.5 rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 dark:focus-visible:ring-sky-400',
                    mode === 'register'
                      ? 'text-white dark:text-[#041122] font-semibold'
                      : 'text-ink-secondary hover:text-ink-primary font-medium',
                  )}
                >
                  {isArabic ? 'إنشاء مساحة' : 'Create workspace'}
                </button>
              </div>
            )}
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
                className="w-full min-h-[52px] rounded-full border border-line bg-surface-card text-ink-primary font-semibold text-[15px] inline-flex items-center justify-center gap-2.5 hover:bg-surface-subtle transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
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
          <section className="rounded-2xl bg-surface-card border border-line shadow-card p-6 sm:p-7 overflow-hidden auth-caption-in">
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

              {error && <StateNotice tone="error">{error}</StateNotice>}
              {infoNotice && (
                <StateNotice tone="success">
                  <div className="space-y-1.5">
                    <div>{infoNotice}</div>
                    {mode === 'forgot' && devResetUrl && (
                      <a
                        href={devResetUrl}
                        className="inline-block font-semibold text-sky-700 dark:text-sky-400 underline underline-offset-2"
                      >
                        {isArabic
                          ? 'فتح رابط إعادة التعيين (معاينة محلية مع رمز JWT في الرابط) ←'
                          : 'Open email reset URL (?resetToken=<JWT>) →'}
                      </a>
                    )}
                  </div>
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

              {mode === 'reset' && (
                <>
                  {verifiedResetEmail && (
                    <StateNotice tone="success">
                      {isArabic
                        ? `تم التحقق من صلاحية رابط إعادة التعيين لحساب ${verifiedResetEmail}.`
                        : `Verified JWT reset link for ${verifiedResetEmail}.`}
                    </StateNotice>
                  )}
                  {!tokenFromUrl && (
                    <label className="block">
                      <span className={labelClassName}>
                        {isArabic ? 'رمز إعادة التعيين' : 'Reset token'}
                      </span>
                      <input
                        required
                        type="text"
                        value={resetToken}
                        onChange={(e) => setResetToken(e.target.value)}
                        placeholder={isArabic ? 'الصق رمز إعادة التعيين من البريد' : 'Paste token from reset email'}
                        className={authInputClassName}
                        autoComplete="off"
                      />
                    </label>
                  )}
                  <label className="block">
                    <span className={labelClassName}>
                      {isArabic ? 'كلمة المرور الجديدة' : 'New password'}
                    </span>
                    <input
                      required
                      minLength={8}
                      type={showPassword ? 'text' : 'password'}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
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
                          setError(null);
                          setInfoNotice(null);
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

              <Button
                type="submit"
                variant="primary"
                size="lg"
                loading={submitting}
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

              {(mode === 'forgot' || mode === 'reset') && (
                <div className="text-center pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setInfoNotice(null);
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
              <div className="mt-4 flex items-center justify-center gap-2 rounded-lg px-3 py-2 border border-line bg-surface-subtle text-xs text-ink-secondary">
                <Shield size={14} className="text-sky-700 dark:text-sky-400 flex-shrink-0" aria-hidden="true" />
                <span>
                  {isArabic
                    ? 'يدعم الدخول الموحد للمؤسسات Azure AD و Okta'
                    : 'Azure AD & Okta Enterprise SSO supported'}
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

        {/* Quiet Footer */}
        <footer className="w-full max-w-[440px] mx-auto text-center text-[11px] text-ink-muted space-y-1.5 pb-2">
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
