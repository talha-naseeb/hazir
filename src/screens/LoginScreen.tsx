import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  Image,
  KeyboardAvoidingView,
  LayoutAnimation,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  UIManager,
  View,
} from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { Feather } from '@expo/vector-icons';
import {
  AuthCredentials,
  AuthSession,
  authenticateWithPasswordApi,
} from '../services/authService';
import {
  BackendApiError,
  requestForgotPasswordApi,
  resetPasswordWithCodeApi,
} from '../services/backendApi';
import { MACQUIRES_PALETTE, ThemeColors } from '../theme/colors';
import { AppLanguage, rtlRow, rtlText, TYPOGRAPHY } from '../theme/typography';

interface LoginScreenProps {
  colors: ThemeColors;
  lang: AppLanguage;
  onLoginSuccess: (session: AuthSession) => void | Promise<void>;
  onToggleLanguage: () => void;
}

type AuthMode = 'login' | 'forgot' | 'code' | 'newPassword';
type LastMethod = 'google' | 'microsoft' | 'email';

const RESEND_COOLDOWN_SECONDS = 30;
const LAST_METHOD_KEY = 'hazir.auth.lastMethod';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  colors,
  lang,
  onLoginSuccess,
  onToggleLanguage,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [focusedField, setFocusedField] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [emailExpanded, setEmailExpanded] = useState(false);
  const [lastMethod, setLastMethod] = useState<LastMethod | null>(null);
  const codeInputRef = useRef<any>(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const stored =
          Platform.OS === 'web'
            ? globalThis.localStorage?.getItem(LAST_METHOD_KEY)
            : await SecureStore.getItemAsync(LAST_METHOD_KEY);
        if (cancelled) return;
        if (stored === 'google' || stored === 'microsoft' || stored === 'email') {
          setLastMethod(stored);
          if (stored === 'email') setEmailExpanded(true);
        }
      } catch {
        // Last-used badge is cosmetic; never block sign-in on storage.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const rememberMethod = async (method: LastMethod) => {
    setLastMethod(method);
    try {
      if (Platform.OS === 'web') {
        globalThis.localStorage?.setItem(LAST_METHOD_KEY, method);
      } else {
        await SecureStore.setItemAsync(LAST_METHOD_KEY, method);
      }
    } catch {
      // Cosmetic only.
    }
  };

  const toggleEmailForm = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setEmailExpanded((prev) => !prev);
  };

  // Honest provider wiring: backend has a Microsoft Entra token-exchange
  // endpoint (POST /auth/sso-login) but no mobile OIDC flow yet, and Google
  // SSO is not built in the backend. Never fake a sign-in — say so cleanly.
  const handleProviderTap = (provider: 'google' | 'microsoft') => {
    setErrorMessage(null);
    setInfoMessage(
      provider === 'google'
        ? isRTL
          ? 'تسجيل الدخول عبر Google قادم قريباً — استخدم بريدك الإلكتروني الآن.'
          : 'Google sign-in is coming soon — use your email for now.'
        : isRTL
          ? 'الدخول الموحد Microsoft يُفعَّل لمساحة عملك من قبل المسؤول، وتسجيل الدخول عبر Microsoft على الجوال غير متاح بعد — استخدم بريدك الإلكتروني.'
          : 'Microsoft SSO is enabled per workspace by your admin, and mobile Microsoft sign-in is not available yet — use your email for now.',
    );
  };

  const isRTL = lang === 'ar';
  // Skyline asset is mostly sky in its top half; scale it taller than the
  // screen and shift up so the Kingdom Centre arch + skyline band sit at
  // vertical centre-frame instead of hugging the bottom edge.
  const win = Dimensions.get('window');
  const bgHeight = win.height * 1.45;
  const bgWidth = bgHeight * (810 / 1440);
  const isResetFlow = authMode !== 'login';
  const resetStep = authMode === 'forgot' ? 1 : authMode === 'code' ? 2 : 3;

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const transitionTo = (mode: AuthMode) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setAuthMode(mode);
  };

  const goToMode = (mode: AuthMode) => {
    setErrorMessage(null);
    setInfoMessage(null);
    transitionTo(mode);
  };

  const sendResetCode = async (): Promise<string> => {
    const res = await requestForgotPasswordApi(email);
    if (res.resetCode) {
      // Non-production convenience only; in production the code
      // arrives by email and the user types it.
      setResetCode(res.resetCode);
    }
    setResendCooldown(RESEND_COOLDOWN_SECONDS);
    return res.message;
  };

  const handleResendCode = async () => {
    if (resendCooldown > 0 || isSubmitting) return;
    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      await sendResetCode();
      setInfoMessage(
        isRTL
          ? 'تم إرسال رمز جديد إلى بريدك الإلكتروني.'
          : 'A new code has been sent to your email.',
      );
    } catch (error) {
      const message =
        error instanceof BackendApiError ? error.message : 'Could not resend the code.';
      setErrorMessage(isRTL ? `تعذر الإجراء: ${message}` : message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePrimaryAction = async () => {
    setErrorMessage(null);

    // Step 2 (code entry) is a UX gate: the API accepts code + new
    // password together at step 3, so the code stays in state here.
    if (authMode === 'code') {
      if (!/^\d{6}$/.test(resetCode)) {
        setErrorMessage(
          isRTL ? 'أدخل الرمز المكون من 6 أرقام.' : 'Enter the 6-digit code from your email.',
        );
        codeInputRef.current?.focus();
        return;
      }
      setInfoMessage(null);
      transitionTo('newPassword');
      return;
    }

    if (authMode === 'newPassword') {
      if (newPassword.length < 8) {
        setErrorMessage(
          isRTL
            ? 'يجب أن تكون كلمة المرور 8 أحرف على الأقل.'
            : 'Password must be at least 8 characters.',
        );
        return;
      }
      if (newPassword !== confirmPassword) {
        setErrorMessage(
          isRTL ? 'كلمتا المرور غير متطابقتين.' : 'Passwords do not match.',
        );
        return;
      }
    }

    setIsSubmitting(true);
    setInfoMessage(null);
    try {
      if (authMode === 'forgot') {
        const message = await sendResetCode();
        transitionTo('code');
        setInfoMessage(
          isRTL
            ? 'إذا كان الحساب موجوداً، فقد تم إرسال رمز من 6 أرقام إلى بريدك الإلكتروني.'
            : message,
        );
      } else if (authMode === 'newPassword') {
        await resetPasswordWithCodeApi(email, resetCode, newPassword);
        setPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setResetCode('');
        transitionTo('login');
        setInfoMessage(
          isRTL
            ? 'تم تحديث كلمة المرور بنجاح. سجل الدخول بكلمة المرور الجديدة.'
            : 'Password updated! Sign in with your new password.',
        );
      } else {
        const session = await authenticateWithPasswordApi({ email, password });
        await rememberMethod('email');
        await onLoginSuccess(session);
      }
    } catch (error) {
      const message =
        error instanceof BackendApiError
          ? error.message
          : 'Invalid credentials. Please try again.';
      setErrorMessage(isRTL ? `تعذر الإجراء: ${message}` : message);
      // A rejected/expired code sends the user back to step 2 to re-enter
      // or resend, instead of leaving them stuck on the password step.
      if (authMode === 'newPassword' && /code|expired|invalid/i.test(message)) {
        transitionTo('code');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const titles: Record<AuthMode, { title: string; subtitle: string }> = {
    login: {
      title: isRTL ? 'تسجيل الدخول' : 'Sign In',
      subtitle: isRTL
        ? 'أدخل بيانات حسابك للمتابعة إلى مساحة العمل'
        : 'Enter your credentials to access your workspace',
    },
    forgot: {
      title: isRTL ? 'إعادة تعيين كلمة المرور' : 'Reset Password',
      subtitle: isRTL
        ? 'أدخل بريدك الإلكتروني وسنرسل لك رمزاً من 6 أرقام'
        : 'Enter your email and we will send you a 6-digit code',
    },
    code: {
      title: isRTL ? 'أدخل رمز التحقق' : 'Enter Verification Code',
      subtitle: isRTL
        ? `أرسلنا رمزاً من 6 أرقام إلى ${email.trim()}`
        : `We sent a 6-digit code to ${email.trim()}`,
    },
    newPassword: {
      title: isRTL ? 'تعيين كلمة مرور جديدة' : 'Set New Password',
      subtitle: isRTL
        ? 'اختر كلمة مرور جديدة لحسابك'
        : 'Choose a new password for your account',
    },
  };

  const primaryLabel =
    authMode === 'forgot'
      ? isRTL
        ? 'إرسال الرمز'
        : 'Send Code'
      : authMode === 'code'
        ? isRTL
          ? 'تحقق من الرمز'
          : 'Verify Code'
        : authMode === 'newPassword'
          ? isRTL
            ? 'تعيين كلمة المرور الجديدة'
            : 'Set New Password'
          : isRTL
            ? 'تسجيل الدخول'
            : 'Sign In';

  const inputBorder = (field: string) =>
    focusedField === field ? colors.accent : colors.border;

  const renderPasswordField = (
    label: string,
    value: string,
    onChange: (value: string) => void,
    visible: boolean,
    onToggleVisible: () => void,
    field: string,
  ) => (
    <>
      {label !== '' && (
        <Text
          style={[styles.inputLabel, { color: colors.textPrimary }, rtlText(isRTL)]}
        >
          {label}
        </Text>
      )}
      <View
        style={[
          styles.inputRowContainer,
          rtlRow(isRTL),
          { borderColor: inputBorder(field), backgroundColor: colors.isDark ? 'rgba(5, 13, 26, 0.60)' : 'rgba(255, 255, 255, 0.96)' },
        ]}
      >
        <Feather
          name="lock"
          size={18}
          color={colors.textMuted}
          style={{ marginRight: isRTL ? 0 : 8, marginLeft: isRTL ? 8 : 0 }}
        />
        <TextInput
          style={[styles.textInput, { color: colors.textPrimary }, rtlText(isRTL)]}
          value={value}
          onChangeText={onChange}
          onFocus={() => setFocusedField(field)}
          onBlur={() => setFocusedField(null)}
          placeholder="••••••••"
          placeholderTextColor={colors.textMuted}
          secureTextEntry={!visible}
          autoCapitalize="none"
        />
        <TouchableOpacity
          onPress={onToggleVisible}
          style={styles.eyeBtn}
          accessibilityLabel="Toggle password visibility"
        >
          <Feather
            name={visible ? 'eye-off' : 'eye'}
            size={18}
            color={colors.textMuted}
          />
        </TouchableOpacity>
      </View>
    </>
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Full-screen scenic background — skyline covers whole width/height */}
      <Image
        source={require('../../assets/riyadh-skyline-portrait.webp')}
        resizeMode="cover"
        style={{
          position: 'absolute',
          width: bgWidth,
          height: bgHeight,
          left: (win.width - bgWidth) / 2,
          top: -win.height * 0.45,
        }}
      />
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            backgroundColor: colors.isDark
              ? 'rgba(5, 13, 26, 0.48)'
              : 'rgba(5, 13, 26, 0.22)',
          },
        ]}
      />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.container}
      >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.headerRow, rtlRow(isRTL)]}>
          <TouchableOpacity
            onPress={() => void Linking.openURL('https://hazir.online')}
            accessibilityRole="link"
            accessibilityLabel="Hazir — main website"
          >
            <Image
              source={require('../../assets/brand/hazir-logo-full-white.png')}
              resizeMode="contain"
              style={styles.headerLogoLockup}
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.headerPill}
            onPress={onToggleLanguage}
            accessibilityLabel="Switch Language"
          >
            <Feather name="globe" size={13} color="#FFFFFF" />
            <Text style={styles.headerPillText}>
              {lang === 'en' ? 'عربي' : 'EN'}
            </Text>
          </TouchableOpacity>
        </View>
        <View style={styles.centerWrap}>
        {/* Transparent glass sheet over the full-screen image */}
        <View
          style={[
            styles.cardContainer,
            {
              backgroundColor: colors.isDark
                ? 'rgba(8, 20, 38, 0.78)'
                : 'rgba(255, 255, 255, 0.90)',
              borderColor: colors.isDark
                ? 'rgba(56, 189, 248, 0.35)'
                : 'rgba(255, 255, 255, 0.95)',
            },
          ]}
        >
          {isResetFlow && (
            <>
              <TouchableOpacity
                style={[styles.resetBackRow, rtlRow(isRTL)]}
                onPress={() =>
                  goToMode(
                    authMode === 'forgot'
                      ? 'login'
                      : authMode === 'code'
                        ? 'forgot'
                        : 'code',
                  )
                }
                accessibilityRole="button"
                accessibilityLabel={isRTL ? 'رجوع' : 'Back'}
              >
                <Feather
                  name={isRTL ? 'chevron-right' : 'chevron-left'}
                  size={20}
                  color={colors.textSecondary}
                />
                <Text style={[styles.resetBackText, { color: colors.textSecondary }]}>
                  {isRTL ? 'رجوع' : 'Back'}
                </Text>
              </TouchableOpacity>
              <View style={styles.sheetTitleWrap}>
                <View
                  style={[
                    styles.resetIconBadge,
                    { backgroundColor: colors.primarySoft },
                  ]}
                >
                  <Feather
                    name={
                      authMode === 'forgot'
                        ? 'mail'
                        : authMode === 'code'
                          ? 'shield'
                          : 'lock'
                    }
                    size={24}
                    color={colors.primary}
                  />
                </View>
                <Text
                  style={[styles.welcomeTitle, { color: colors.textPrimary }]}
                >
                  {titles[authMode].title}
                </Text>
                <Text
                  style={[styles.welcomeSubtitle, { color: colors.textMuted }]}
                >
                  {titles[authMode].subtitle}
                </Text>
                <View style={[styles.progressDots, rtlRow(isRTL)]}>
                  {[1, 2, 3].map((step) => (
                    <View
                      key={step}
                      style={[
                        styles.progressDot,
                        step === resetStep && styles.progressDotActive,
                        {
                          backgroundColor:
                            step <= resetStep ? colors.primary : colors.border,
                        },
                      ]}
                    />
                  ))}
                </View>
              </View>
            </>
          )}

          {errorMessage && (
            <View
              style={[
                styles.errorBanner,
                rtlRow(isRTL),
                { backgroundColor: colors.dangerBg, borderColor: colors.dangerText },
              ]}
            >
              <Feather name="alert-circle" size={15} color={colors.dangerText} />
              <Text style={[styles.errorBannerText, { color: colors.dangerText }]}>
                {errorMessage}
              </Text>
            </View>
          )}

          {infoMessage && (
            <View
              style={[
                styles.errorBanner,
                rtlRow(isRTL),
                { backgroundColor: colors.primarySoft, borderColor: colors.primary },
              ]}
            >
              <Feather name="check-circle" size={14} color={colors.primary} />
              <Text style={[styles.errorBannerText, { color: colors.textPrimary }, rtlText(isRTL)]}>
                {infoMessage}
              </Text>
            </View>
          )}

          {authMode === 'login' && (
            <View style={styles.providerStack}>
              {(
                [
                  {
                    method: 'google' as const,
                    label: isRTL ? 'المتابعة عبر Google' : 'Continue with Google',
                  },
                  {
                    method: 'microsoft' as const,
                    label: isRTL ? 'المتابعة عبر Microsoft' : 'Continue with Microsoft',
                  },
                ]
              ).map(({ method, label }) => (
                <View key={method} style={styles.providerBtnWrap}>
                  <TouchableOpacity
                    style={[
                      styles.providerBtn,
                      rtlRow(isRTL),
                      {
                        backgroundColor: colors.isDark
                            ? 'rgba(16, 36, 66, 0.85)'
                            : 'rgba(255, 255, 255, 0.96)',
                        borderColor:
                          lastMethod === method ? colors.textPrimary : colors.border,
                        borderWidth: lastMethod === method ? 1.5 : 1,
                      },
                    ]}
                    onPress={() => handleProviderTap(method)}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel={label}
                  >
                    {method === 'google' ? (
                      <Text style={styles.googleG}>G</Text>
                    ) : (
                      <View style={styles.msGrid}>
                        <View style={[styles.msSquare, { backgroundColor: '#F25022' }]} />
                        <View style={[styles.msSquare, { backgroundColor: '#7FBA00' }]} />
                        <View style={[styles.msSquare, { backgroundColor: '#00A4EF' }]} />
                        <View style={[styles.msSquare, { backgroundColor: '#FFB900' }]} />
                      </View>
                    )}
                    <Text style={[styles.providerBtnText, { color: colors.textPrimary }]}>
                      {label}
                    </Text>
                  </TouchableOpacity>
                  {lastMethod === method && (
                    <View
                      style={[
                        styles.lastUsedBadge,
                        isRTL ? { left: 14 } : { right: 14 },
                      ]}
                    >
                      <Feather name="clock" size={10} color="#FFFFFF" />
                      <Text style={styles.lastUsedText}>
                        {isRTL ? 'آخر استخدام' : 'Last used'}
                      </Text>
                    </View>
                  )}
                </View>
              ))}

              <View style={styles.providerBtnWrap}>
                <TouchableOpacity
                  style={[
                    styles.providerBtn,
                    rtlRow(isRTL),
                    {
                      backgroundColor: colors.isDark ? 'rgba(16, 36, 66, 0.85)' : 'rgba(255, 255, 255, 0.96)',
                      borderColor:
                        lastMethod === 'email' ? colors.textPrimary : colors.border,
                      borderWidth: lastMethod === 'email' ? 1.5 : 1,
                    },
                  ]}
                  onPress={toggleEmailForm}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={isRTL ? 'المتابعة عبر البريد الإلكتروني' : 'Continue with email'}
                >
                  <Feather name="mail" size={19} color={colors.textPrimary} />
                  <Text style={[styles.providerBtnText, { color: colors.textPrimary }]}>
                    {isRTL ? 'المتابعة عبر البريد الإلكتروني' : 'Continue with email'}
                  </Text>
                  <Feather
                    name={emailExpanded ? 'chevron-up' : 'chevron-down'}
                    size={18}
                    color={colors.textMuted}
                    style={styles.providerChevron}
                  />
                </TouchableOpacity>
                {lastMethod === 'email' && (
                  <View
                    style={[styles.lastUsedBadge, isRTL ? { left: 14 } : { right: 14 }]}
                  >
                    <Feather name="clock" size={10} color="#FFFFFF" />
                    <Text style={styles.lastUsedText}>
                      {isRTL ? 'آخر استخدام' : 'Last used'}
                    </Text>
                  </View>
                )}
              </View>
            </View>
          )}

          {(authMode === 'forgot' || (authMode === 'login' && emailExpanded)) && (
            <>
              <Text
                style={[
                  styles.inputLabel,
                  { color: colors.textPrimary },
                  rtlText(isRTL),
                ]}
              >
                {isRTL ? 'البريد الإلكتروني للعمل' : 'Work Email'}
              </Text>
              <View
                style={[
                  styles.inputRowContainer,
                  rtlRow(isRTL),
                  {
                    borderColor: inputBorder('email'),
                    backgroundColor: colors.isDark ? 'rgba(5, 13, 26, 0.60)' : 'rgba(255, 255, 255, 0.96)',
                  },
                ]}
              >
                <Feather
                  name="mail"
                  size={18}
                  color={colors.textMuted}
                  style={{ marginRight: isRTL ? 0 : 8, marginLeft: isRTL ? 8 : 0 }}
                />
                <TextInput
                  style={[
                    styles.textInput,
                    { color: colors.textPrimary },
                    rtlText(isRTL),
                  ]}
                  value={email}
                  onChangeText={setEmail}
                  onFocus={() => setFocusedField('email')}
                  onBlur={() => setFocusedField(null)}
                  placeholder="name@email.com"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="email"
                />
              </View>
            </>
          )}

          {(authMode === 'code' || authMode === 'newPassword') && (
            <View
              style={[
                styles.emailChip,
                rtlRow(isRTL),
                {
                  backgroundColor: colors.isDark
                    ? 'rgba(5, 13, 26, 0.35)'
                    : 'rgba(255, 255, 255, 0.90)',
                  borderColor: colors.border,
                },
              ]}
            >
              <Feather name="mail" size={14} color={colors.accent} />
              <Text
                style={[styles.emailChipText, { color: colors.textPrimary }]}
                numberOfLines={1}
              >
                {email.trim()}
              </Text>
              <TouchableOpacity onPress={() => goToMode('forgot')}>
                <Text style={[styles.forgotPasswordText, { color: colors.accent }]}>
                  {isRTL ? 'تغيير' : 'Change'}
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {authMode === 'login' && emailExpanded && (
            <>
              <View style={[styles.labelRow, rtlRow(isRTL)]}>
                <Text
                  style={[
                    styles.inputLabel,
                    styles.labelInRow,
                    { color: colors.textPrimary },
                    rtlText(isRTL),
                  ]}
                >
                  {isRTL ? 'كلمة المرور' : 'Password'}
                </Text>
                <TouchableOpacity onPress={() => goToMode('forgot')}>
                  <Text style={[styles.forgotPasswordText, { color: colors.accent }]}>
                    {isRTL ? 'نسيت كلمة المرور؟' : 'Forgot Password?'}
                  </Text>
                </TouchableOpacity>
              </View>
              {renderPasswordField(
                '',
                password,
                setPassword,
                showPassword,
                () => setShowPassword((prev) => !prev),
                'password',
              )}
            </>
          )}

          {authMode === 'code' && (
            <>
              <Text
                style={[styles.inputLabel, { color: colors.textPrimary }, rtlText(isRTL)]}
              >
                {isRTL ? 'رمز التحقق (6 أرقام)' : 'Verification Code (6 digits)'}
              </Text>
              <TouchableOpacity
                activeOpacity={1}
                onPress={() => codeInputRef.current?.focus()}
                style={[styles.codeBoxesRow, rtlRow(isRTL)]}
                accessibilityLabel="Verification code"
              >
                {Array.from({ length: 6 }).map((_, index) => {
                  const digit = resetCode[index] ?? '';
                  const isActiveBox = index === resetCode.length;
                  return (
                    <View
                      key={index}
                      style={[
                        styles.codeBox,
                        {
                          borderColor: isActiveBox ? colors.accent : colors.border,
                          backgroundColor: colors.isDark ? 'rgba(5, 13, 26, 0.60)' : 'rgba(255, 255, 255, 0.96)',
                        },
                      ]}
                    >
                      <Text style={[styles.codeBoxText, { color: colors.textPrimary }]}>
                        {digit}
                      </Text>
                    </View>
                  );
                })}
                <TextInput
                  ref={codeInputRef}
                  style={styles.codeHiddenInput}
                  value={resetCode}
                  onChangeText={(value) =>
                    setResetCode(value.replace(/[^0-9]/g, '').slice(0, 6))
                  }
                  keyboardType="number-pad"
                  maxLength={6}
                  autoComplete="one-time-code"
                  textContentType="oneTimeCode"
                  autoCapitalize="none"
                  autoFocus
                  caretHidden
                />
              </TouchableOpacity>

              <View style={[styles.resendRow, rtlRow(isRTL)]}>
                <Text style={[styles.resendText, { color: colors.textMuted }]}>
                  {isRTL ? 'لم يصلك الرمز؟' : "Didn't receive the code?"}
                </Text>
                <TouchableOpacity
                  onPress={() => void handleResendCode()}
                  disabled={resendCooldown > 0 || isSubmitting}
                >
                  <Text
                    style={[
                      styles.forgotPasswordText,
                      { color: resendCooldown > 0 ? colors.textMuted : colors.accent },
                    ]}
                  >
                    {resendCooldown > 0
                      ? isRTL
                        ? `إعادة الإرسال (${resendCooldown})`
                        : `Resend in ${resendCooldown}s`
                      : isRTL
                        ? 'إعادة إرسال الرمز'
                        : 'Resend Code'}
                  </Text>
                </TouchableOpacity>
              </View>
            </>
          )}

          {authMode === 'newPassword' && (
            <>
              {renderPasswordField(
                isRTL ? 'كلمة المرور الجديدة' : 'New Password',
                newPassword,
                setNewPassword,
                showPassword,
                () => setShowPassword((prev) => !prev),
                'newPassword',
              )}
              {renderPasswordField(
                isRTL ? 'تأكيد كلمة المرور الجديدة' : 'Confirm New Password',
                confirmPassword,
                setConfirmPassword,
                showConfirmPassword,
                () => setShowConfirmPassword((prev) => !prev),
                'confirmPassword',
              )}
              <Text style={[styles.passwordHint, { color: colors.textMuted }, rtlText(isRTL)]}>
                {isRTL
                  ? '8 أحرف على الأقل.'
                  : 'At least 8 characters.'}
              </Text>
            </>
          )}

          {/* Primary Action Button */}
          {(authMode !== 'login' || emailExpanded) && (
          <TouchableOpacity
            style={[
              styles.primaryBtn,
              {
                backgroundColor: isSubmitting
                  ? MACQUIRES_PALETTE.spanishGrey
                  : colors.primary,
                shadowColor: colors.primary,
              },
            ]}
            onPress={() => void handlePrimaryAction()}
            disabled={isSubmitting}
            activeOpacity={0.85}
          >
            {isSubmitting ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <View style={[styles.btnRow, rtlRow(isRTL)]}>
                <Text style={styles.primaryBtnText}>{primaryLabel}</Text>
                <Feather
                  name={isRTL ? 'arrow-left' : 'arrow-right'}
                  size={17}
                  color="#FFFFFF"
                />
              </View>
            )}
          </TouchableOpacity>
          )}

          {authMode === 'login' && (
            <View style={[styles.legalRow, rtlRow(isRTL)]}>
              <TouchableOpacity
                onPress={() =>
                  void Linking.openURL(`https://hazir.online/${lang}/privacy`)
                }
              >
                <Text style={[styles.legalText, { color: colors.textPrimary }]}>
                  {isRTL ? 'سياسة الخصوصية' : 'Privacy Policy'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() =>
                  void Linking.openURL(`https://hazir.online/${lang}/terms`)
                }
              >
                <Text style={[styles.legalText, { color: colors.textPrimary }]}>
                  {isRTL ? 'الشروط' : 'Terms'}
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {false && (
            <View style={[styles.ssoNoteRow, rtlRow(isRTL)]}>
              <Feather name="shield" size={13} color={colors.textMuted} />
              <Text style={[styles.ssoNoteText, { color: colors.textMuted }, rtlText(isRTL)]}>
                {isRTL
                  ? 'مساحات المؤسسات: الدخول الموحد Microsoft Entra عند فرضه'
                  : 'Enterprise workspaces: Microsoft Entra SSO when enforced'}
              </Text>
            </View>
          )}



        </View>

        </View>

        <View style={styles.footerWrap}>
          <Text style={styles.footerSubText}>
            {isRTL ? 'محمي بتشفير الجلسات المتقدم' : 'Secured by advanced session encryption'}
          </Text>
        </View>
      </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  glowOrb: {
    position: 'absolute',
    width: 280,
    height: 280,
    borderRadius: 140,
  },
  watermark: {
    position: 'absolute',
    width: 340,
    height: 340,
    right: -90,
    top: '38%',
  },
  scrollContent: {
    flexGrow: 1,
    paddingBottom: 18,
  },
  centerWrap: {
    flex: 1,
    justifyContent: 'center',
    paddingVertical: 20,
  },
  bottomScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '55%',
  },
  headerScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(5, 13, 26, 0.28)',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    marginTop: 48,
  },
  headerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 18,
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.55)',
  },
  headerPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
    textShadowColor: 'rgba(5, 13, 26, 0.65)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  headerLogoLockup: {
    width: 196,
    height: 80,
  },
  sheetTitleWrap: {
    alignItems: 'center',
    marginBottom: 20,
  },
  resetBackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    alignSelf: 'flex-start',
    paddingVertical: 4,
    paddingRight: 10,
    marginBottom: 10,
  },
  resetBackText: {
    fontSize: 14,
    fontWeight: '700',
  },
  resetIconBadge: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  progressDots: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 16,
  },
  progressDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  progressDotActive: {
    width: 22,
  },
  providerStack: {
    gap: 14,
    marginTop: 6,
    marginBottom: 18,
  },
  providerBtnWrap: {
    position: 'relative',
  },
  providerBtn: {
    height: 56,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    gap: 14,
  },
  providerBtnText: {
    fontSize: 15,
    fontWeight: '700',
  },
  providerChevron: {
    marginLeft: 'auto',
  },
  googleG: {
    fontSize: 20,
    fontWeight: '800',
    color: '#4285F4',
    width: 22,
    textAlign: 'center',
  },
  msGrid: {
    width: 20,
    height: 20,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 2,
  },
  msSquare: {
    width: 9,
    height: 9,
  },
  lastUsedBadge: {
    position: 'absolute',
    top: -10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#14532D',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  lastUsedText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  legalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 16,
    marginBottom: 2,
  },
  legalText: {
    fontSize: 13,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  legalDot: {
    fontSize: 13,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  utilPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 18,
    borderWidth: 1,
  },
  utilPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  brandHero: {
    alignItems: 'center',
    marginBottom: 22,
  },
  welcomeTitle: {
    fontSize: 27,
    fontWeight: '800',
    marginBottom: 6,
    letterSpacing: 0.2,
    textAlign: 'center',
  },
  welcomeSubtitle: {
    fontSize: 14,
    fontWeight: '500',
    lineHeight: 20,
    textAlign: 'center',
    paddingHorizontal: 8,
  },
  cardContainer: {
    borderRadius: 28,
    borderWidth: 1,
    marginHorizontal: 18,
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 24,
    shadowColor: '#050D1A',
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.35,
    shadowRadius: 30,
    elevation: 12,
  },
  stepIndicator: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 20,
    paddingHorizontal: 4,
  },
  stepItem: {
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  stepDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDotText: {
    fontSize: 12,
    fontWeight: '800',
  },
  stepLabel: {
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 11,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 14,
  },
  errorBannerText: {
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 17,
    flex: 1,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 7,
  },
  labelInRow: {
    marginBottom: 0,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 7,
  },
  forgotPasswordText: {
    fontSize: 12,
    fontWeight: '700',
  },
  inputRowContainer: {
    height: 52,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    marginBottom: 14,
  },
  textInput: {
    flex: 1,
    height: '100%',
    fontSize: 14,
  },
  eyeBtn: {
    padding: 6,
  },
  emailChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 16,
  },
  emailChipText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  codeBoxesRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 14,
  },
  codeBox: {
    flex: 1,
    height: 62,
    borderRadius: 16,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codeBoxText: {
    fontSize: 24,
    fontWeight: '800',
  },
  codeHiddenInput: {
    position: 'absolute',
    width: '100%',
    height: '100%',
    opacity: 0,
  },
  resendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginBottom: 16,
  },
  resendText: {
    fontSize: 12,
    fontWeight: '500',
  },
  passwordHint: {
    fontSize: 11,
    fontWeight: '500',
    marginTop: -6,
    marginBottom: 14,
  },
  primaryBtn: {
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
    marginBottom: 14,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 5,
  },
  btnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  ssoNoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginBottom: 4,
  },
  ssoNoteText: {
    fontSize: 11,
    fontWeight: '500',
    textAlign: 'center',
  },
  backLink: {
    alignItems: 'center',
    marginTop: 6,
    paddingVertical: 4,
  },
  footerWrap: {
    alignItems: 'center',
    gap: 3,
    marginTop: 16,
  },
  footerText: {
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
  },
  footerSubText: {
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
    color: '#FFFFFF',
    textShadowColor: 'rgba(5, 13, 26, 0.85)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
});
