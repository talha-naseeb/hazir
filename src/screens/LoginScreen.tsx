import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { ShiftlyLogo } from '../components/ShiftlyLogo';
import {
  AuthCredentials,
  AuthSession,
  authenticateWithPasswordApi,
} from '../services/authService';
import {
  BackendApiError,
  discoverWorkspaceAuth,
  requestForgotPasswordApi,
  resetPasswordWithCodeApi,
} from '../services/backendApi';
import type { AuthDiscoveryResult } from '../services/workspaceService';
import { MACQUIRES_PALETTE, ThemeColors } from '../theme/colors';
import { AppLanguage, rtlRow, rtlText, TYPOGRAPHY } from '../theme/typography';

interface LoginScreenProps {
  colors: ThemeColors;
  lang: AppLanguage;
  onLoginSuccess: (session: AuthSession) => void | Promise<void>;
  onToggleLanguage: () => void;
  onToggleTheme: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  colors,
  lang,
  onLoginSuccess,
  onToggleLanguage,
  onToggleTheme,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [discovery, setDiscovery] = useState<AuthDiscoveryResult | null>(null);
  const [authMode, setAuthMode] = useState<'login' | 'forgot' | 'reset'>('login');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const isRTL = lang === 'ar';

  const handleEmailBlur = async () => {
    const trimmed = email.trim().toLowerCase();
    if (!trimmed.includes('@') || !trimmed.includes('.')) {
      setDiscovery(null);
      return;
    }
    try {
      const result = await discoverWorkspaceAuth(trimmed);
      setDiscovery(result);
    } catch {
      // Discovery is advisory; do not block sign-in if offline.
    }
  };

  const handleSignIn = async () => {
    setIsSubmitting(true);
    setErrorMessage(null);
    setInfoMessage(null);
    try {
      if (authMode === 'forgot') {
        const res = await requestForgotPasswordApi(email);
        if (res.resetCode) {
          // Non-production convenience only; in production the code
          // arrives by email and the user types it.
          setResetCode(res.resetCode);
        }
        setAuthMode('reset');
        setInfoMessage(
          isRTL
            ? 'إذا كان الحساب موجوداً، فقد تم إرسال رمز إعادة تعيين كلمة المرور إلى بريدك الإلكتروني.'
            : res.message,
        );
      } else if (authMode === 'reset') {
        await resetPasswordWithCodeApi(email, resetCode, newPassword);
        setPassword('');
        setNewPassword('');
        setResetCode('');
        setAuthMode('login');
        setInfoMessage(
          isRTL
            ? 'تم تحديث كلمة المرور بنجاح. سجل الدخول بكلمة المرور الجديدة.'
            : 'Password updated! Sign in with your new password.',
        );
      } else {
        const session = await authenticateWithPasswordApi({ email, password });
        await onLoginSuccess(session);
      }
    } catch (error) {
      const message =
        error instanceof BackendApiError
          ? error.message
          : 'Invalid credentials. Please try again.';
      setErrorMessage(isRTL ? `تعذر الإجراء: ${message}` : message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.container, { backgroundColor: colors.background }]}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Top Header Utilities: Language Switcher & Dark Mode */}
        <View style={[styles.topBar, rtlRow(isRTL)]}>
          <TouchableOpacity
            style={[
              styles.utilPill,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
            onPress={onToggleLanguage}
            accessibilityLabel="Switch Language"
          >
            <Feather name="globe" size={13} color={colors.accent} />
            <Text style={[styles.utilPillText, { color: colors.textPrimary }]}>
              {lang === 'en' ? 'عربي' : 'EN'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.utilPill,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
            onPress={onToggleTheme}
            accessibilityLabel="Toggle Theme"
          >
            <Feather
              name={colors.isDark ? 'sun' : 'moon'}
              size={13}
              color={colors.accent}
            />
            <Text style={[styles.utilPillText, { color: colors.textPrimary }]}>
              {colors.isDark ? 'Light' : 'Dark'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Simple brand header — logo opens the main website */}
        <View style={styles.brandHero}>
          <TouchableOpacity
            onPress={() => void Linking.openURL('https://hazir.online')}
            accessibilityRole="link"
            accessibilityLabel="Hazir — main website"
          >
            <ShiftlyLogo
              colors={colors}
              size="lg"
              showWordmark={true}
              showSubtitle={false}
            />
          </TouchableOpacity>
          <Text
            style={[
              styles.welcomeTitle,
              { color: colors.textPrimary },
              rtlText(isRTL),
            ]}
          >
            {isRTL ? 'تسجيل الدخول' : 'Sign In'}
          </Text>
          <Text
            style={[
              styles.welcomeSubtitle,
              { color: colors.textMuted },
              rtlText(isRTL),
            ]}
          >
            {isRTL
              ? 'أدخل بيانات حسابك للمتابعة إلى مساحة العمل'
              : 'Enter your credentials to access your workspace'}
          </Text>
        </View>

        {/* Card Form */}
        <View
          style={[
            styles.cardContainer,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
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

          {/* Work Email Field */}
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
                borderColor: colors.border,
                backgroundColor: colors.background,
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
              onChangeText={(value) => {
                setEmail(value);
                if (discovery) setDiscovery(null);
              }}
              onBlur={handleEmailBlur}
              placeholder="name@email.com"
              placeholderTextColor={colors.textMuted}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>

          {discovery && (discovery.workspaces.length > 0 || !discovery.passwordAllowed) && (
            <View
              style={[
                styles.errorBanner,
                rtlRow(isRTL),
                {
                  backgroundColor: discovery.passwordAllowed
                    ? colors.background
                    : colors.warningBg,
                  borderColor: discovery.passwordAllowed
                    ? colors.border
                    : colors.warningText,
                },
              ]}
            >
              <Feather
                name={discovery.passwordAllowed ? 'layers' : 'shield'}
                size={14}
                color={discovery.passwordAllowed ? colors.primaryBright : colors.warningText}
              />
              <Text
                style={[
                  styles.errorBannerText,
                  {
                    color: discovery.passwordAllowed
                      ? colors.textSecondary
                      : colors.warningText,
                  },
                  rtlText(isRTL),
                ]}
              >
                {!discovery.passwordAllowed
                  ? isRTL
                    ? `تسجيل الدخول بكلمة المرور معطّل لأن الدخول الموحد (${discovery.workspaces[0]?.provider ?? 'SSO'}) مفروض لمساحة العمل.`
                    : `Password sign-in is disabled — ${discovery.workspaces[0]?.provider ?? 'SSO'} SSO is enforced for this workspace.`
                  : isRTL
                    ? `تم العثور على ${discovery.workspaces.length} مساحة عمل مرتبطة بهذا البريد.`
                    : `${discovery.workspaces.length} workspace(s) linked to this email.`}
              </Text>
            </View>
          )}

          {/* Password / Reset Fields */}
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
            <>
              <View style={[styles.labelRow, rtlRow(isRTL)]}>
                <Text
                  style={[
                    styles.inputLabel,
                    { color: colors.textPrimary },
                    rtlText(isRTL),
                  ]}
                >
                  {isRTL ? 'كلمة المرور' : 'Password'}
                </Text>
                <TouchableOpacity
                  onPress={() => {
                    setErrorMessage(null);
                    setInfoMessage(null);
                    setAuthMode('forgot');
                  }}
                >
                  <Text
                    style={[styles.forgotPasswordText, { color: colors.accent }]}
                  >
                    {isRTL ? 'نسيت كلمة المرور؟' : 'Forgot Password?'}
                  </Text>
                </TouchableOpacity>
              </View>

              <View
                style={[
                  styles.inputRowContainer,
                  rtlRow(isRTL),
                  {
                    borderColor: colors.border,
                    backgroundColor: colors.background,
                  },
                ]}
              >
                <Feather
                  name="lock"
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
                  value={password}
                  onChangeText={setPassword}
                  placeholder="••••••••"
                  placeholderTextColor={colors.textMuted}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                />
                <TouchableOpacity
                  onPress={() => setShowPassword((prev) => !prev)}
                  style={styles.eyeBtn}
                  accessibilityLabel="Toggle password visibility"
                >
                  <Feather
                    name={showPassword ? 'eye-off' : 'eye'}
                    size={18}
                    color={colors.textMuted}
                  />
                </TouchableOpacity>
              </View>
            </>
          )}

          {authMode === 'reset' && (
            <>
              <Text style={[styles.inputLabel, { color: colors.textPrimary, marginTop: 10 }, rtlText(isRTL)]}>
                {isRTL ? 'رمز التحقق (6 أرقام)' : 'Verification Code (6 digits)'}
              </Text>
              <View
                style={[
                  styles.inputRowContainer,
                  rtlRow(isRTL),
                  { borderColor: colors.border, backgroundColor: colors.background },
                ]}
              >
                <Feather
                  name="key"
                  size={18}
                  color={colors.textMuted}
                  style={{ marginRight: isRTL ? 0 : 8, marginLeft: isRTL ? 8 : 0 }}
                />
                <TextInput
                  style={[styles.textInput, { color: colors.textPrimary }, rtlText(isRTL)]}
                  value={resetCode}
                  onChangeText={(value) => setResetCode(value.replace(/[^0-9]/g, '').slice(0, 6))}
                  placeholder={isRTL ? 'أدخل الرمز من البريد الإلكتروني' : 'Enter code from email'}
                  placeholderTextColor={colors.textMuted}
                  keyboardType="number-pad"
                  maxLength={6}
                  autoComplete="one-time-code"
                  autoCapitalize="none"
                />
              </View>

              <Text style={[styles.inputLabel, { color: colors.textPrimary, marginTop: 10 }, rtlText(isRTL)]}>
                {isRTL ? 'كلمة المرور الجديدة' : 'New Password'}
              </Text>
              <View
                style={[
                  styles.inputRowContainer,
                  rtlRow(isRTL),
                  { borderColor: colors.border, backgroundColor: colors.background },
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
                  value={newPassword}
                  onChangeText={setNewPassword}
                  placeholder="••••••••"
                  placeholderTextColor={colors.textMuted}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                />
              </View>
            </>
          )}

          {/* Primary Action Button */}
          <TouchableOpacity
            style={[
              styles.primaryBtn,
              {
                backgroundColor: isSubmitting
                  ? MACQUIRES_PALETTE.spanishGrey
                  : colors.primary,
              },
            ]}
            onPress={handleSignIn}
            disabled={isSubmitting}
            activeOpacity={0.85}
          >
            {isSubmitting ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <View style={[styles.btnRow, rtlRow(isRTL)]}>
                <Text style={styles.primaryBtnText}>
                  {authMode === 'forgot'
                    ? isRTL
                      ? 'إرسال رابط إعادة التعيين'
                      : 'Send Reset Instructions'
                    : authMode === 'reset'
                      ? isRTL
                        ? 'تعيين كلمة المرور الجديدة'
                        : 'Set New Password'
                      : isRTL
                        ? 'تسجيل الدخول'
                        : 'Sign In'}
                </Text>
                <Feather
                  name={isRTL ? 'arrow-left' : 'arrow-right'}
                  size={17}
                  color="#FFFFFF"
                />
              </View>
            )}
          </TouchableOpacity>

          {authMode !== 'login' && (
            <TouchableOpacity
              style={{ alignItems: 'center', marginTop: 14 }}
              onPress={() => {
                setErrorMessage(null);
                setInfoMessage(null);
                setAuthMode('login');
              }}
            >
              <Text style={[styles.forgotPasswordText, { color: colors.textSecondary }]}>
                {isRTL ? '← العودة لتسجيل الدخول' : '← Back to Sign In'}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Footer info */}
        <View style={styles.footerWrap}>
          <Text style={[styles.footerText, { color: colors.textMuted }]}>
            {isRTL ? 'Hazir • الحضور الذكي وإدارة فرق العمل' : 'Hazir • Smart Attendance'}
          </Text>
          <Text style={[styles.footerSubText, { color: colors.textMuted }]}>
            {isRTL ? 'محمي بتشفير الجلسات المتقدم' : 'Secured by advanced session encryption'}
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 22,
    paddingTop: 24,
    paddingBottom: 40,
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
    fontSize: 22,
    fontWeight: '800',
    marginTop: 14,
    marginBottom: 4,
    textAlign: 'center',
  },
  welcomeSubtitle: {
    fontSize: 13,
    fontWeight: '500',
    textAlign: 'center',
    paddingHorizontal: 10,
  },
  rolePickerSection: {
    marginBottom: 16,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 8,
  },
  roleTabsRow: {
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'space-between',
  },
  roleTabBtn: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleTabText: {
    fontSize: 12,
    marginBottom: 2,
  },
  roleSubText: {
    fontSize: 10,
    fontWeight: '500',
  },
  cardContainer: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 20,
    marginBottom: 20,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 14,
  },
  errorBannerText: {
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 6,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    marginBottom: 6,
  },
  forgotPasswordText: {
    fontSize: 12,
    fontWeight: '700',
  },
  inputRowContainer: {
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  textInput: {
    flex: 1,
    height: '100%',
    fontSize: 14,
  },
  eyeBtn: {
    padding: 6,
  },
  primaryBtn: {
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
    marginBottom: 16,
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
  footerWrap: {
    alignItems: 'center',
    gap: 3,
  },
  footerText: {
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
  },
  footerSubText: {
    fontSize: 10,
    fontWeight: '500',
    textAlign: 'center',
  },
});
