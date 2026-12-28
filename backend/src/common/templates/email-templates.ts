/**
 * Hazir transactional email templates.
 *
 * One shared, email-safe shell (table layout, inline CSS only, no JS, no
 * external fonts; one hosted Hazir logo image with a ح badge + alt-text
 * fallback for image-blocking clients) in the Arctic Ice & Midnight Navy
 * brand palette
 * (tokens mirrored from web-admin/src/index.css + ShiftlyLogo.tsx):
 *   canvas #F0F6FC · card #FFFFFF · subtle #E2EEF9 · border #C9DCF0
 *   ink #0A1628 · secondary #334E68 · muted #556F8C
 *   header navy #07162B flat (matches logo PNG background exactly;
 *   skyline strip adds depth) · accent #38BDF8
 *   primary action #0284C7
 * Every builder returns { subject, message, html } — `message` is the
 * plain-text fallback and must stay meaningful on its own. All
 * user-supplied values are HTML-escaped before interpolation.
 */
export interface RenderedEmailTemplate {
  subject: string;
  message: string;
  html: string;
}

const PALETTE = {
  canvas: '#F0F6FC',
  card: '#FFFFFF',
  subtle: '#E2EEF9',
  border: '#C9DCF0',
  ink: '#0A1628',
  secondary: '#334E68',
  muted: '#556F8C',
  headerNavy: '#07162B',
  headerNavyLight: '#0E2B4E',
  headerNavyDeep: '#040C18',
  accent: '#38BDF8',
  primary: '#0284C7',
  codeInk: '#0A192F',
} as const;

const FONT_STACK =
  "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Credential/detail panel used inside template bodies. */
function detailPanel(rowsHtml: string): string {
  return `<div style="background:${PALETTE.subtle};border:1px solid ${PALETTE.border};border-radius:12px;padding:14px 16px;margin:14px 0;font-size:13px;color:${PALETTE.secondary};">${rowsHtml}</div>`;
}

function credentialCode(value: string): string {
  return `<code style="font-size:14px;font-weight:700;color:${PALETTE.codeInk};">${escapeHtml(value)}</code>`;
}

/**
 * Gulf skyline / castle silhouette strip for the header base.
 * Email-safe: nested table, bottom-aligned cells, inline styles only
 * (no SVG/background-image, which Outlook/Gmail strip). Tower heights
 * vary like a Gulf skyline; the accent top edge reads as lit rooflines.
 */
function skylineStrip(): string {
  const towers = [10, 20, 12, 30, 16, 38, 14, 24, 10, 34, 18, 26, 12, 20];
  const cells = towers
    .map(
      (h, i) =>
        `<td valign="bottom" style="padding:0;"><div style="height:${h}px;line-height:${h}px;font-size:0;background-color:${i % 2 ? '#12365E' : PALETTE.headerNavyLight};border-top:2px solid ${PALETTE.accent};">&nbsp;</div></td>`,
    )
    .join('');
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;"><tr>${cells}</tr></table>`;
}

function wrapShiftlyEmail(params: {
  preheader: string;
  badgeEn: string;
  titleEn: string;
  bodyHtmlEn: string;
  /** Omit both to render without a call-to-action button. */
  ctaLabelEn?: string;
  ctaUrl?: string;
  titleAr: string;
  bodyHtmlAr: string;
  /** Optional footer context, e.g. the workspace name. */
  footerNote?: string;
}): string {
  const {
    preheader,
    badgeEn,
    titleEn,
    bodyHtmlEn,
    ctaLabelEn,
    ctaUrl,
    titleAr,
    bodyHtmlAr,
    footerNote,
  } = params;
  const ctaHtml =
    ctaLabelEn && ctaUrl
      ? `
        <div style="margin:24px 0 4px;">
          <a href="${escapeHtml(ctaUrl)}" style="display:inline-block;background-color:${PALETTE.primary};color:#FFFFFF;font-size:14px;font-weight:700;text-decoration:none;padding:12px 22px;border-radius:10px;">${escapeHtml(ctaLabelEn)}</a>
        </div>`
      : '';
  const footerNoteHtml = footerNote
    ? `<div style="margin-bottom:4px;">${escapeHtml(footerNote)}</div>`
    : '';
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(titleEn)}</title>
</head>
<body style="margin:0;padding:24px 12px;background-color:${PALETTE.canvas};font-family:${FONT_STACK};color:${PALETTE.ink};">
  <span style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</span>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background-color:${PALETTE.card};border:1px solid ${PALETTE.border};border-radius:16px;overflow:hidden;">
    <tr>
      <td bgcolor="${PALETTE.headerNavy}" style="background-color:${PALETTE.headerNavy};padding:20px 28px 14px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
          <tr>
            <td style="font-size:18px;font-weight:800;color:#FFFFFF;letter-spacing:-0.02em;">
              <img src="https://hazir.online/brand/hazir-logo-navy.png" alt="Hazir حاضر — Smart Attendance" width="180" height="90" style="display:block;width:180px;max-width:100%;height:auto;border:0;outline:none;text-decoration:none;color:#FFFFFF;font-size:18px;font-weight:800;" />
              <div style="margin-top:6px;font-size:11px;font-weight:700;color:${PALETTE.accent};letter-spacing:0.04em;"><span style="display:inline-block;width:18px;height:18px;line-height:18px;text-align:center;background-color:${PALETTE.headerNavyLight};border:1px solid rgba(56,189,248,0.35);border-radius:6px;color:${PALETTE.accent};font-size:11px;font-weight:800;vertical-align:middle;">ح</span>&nbsp;&nbsp;<span lang="ar">حاضر</span> · Smart Attendance</div>
            </td>
            <td align="right" style="font-size:11px;font-weight:700;color:${PALETTE.accent};text-transform:uppercase;letter-spacing:0.06em;">${escapeHtml(badgeEn)}</td>
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td bgcolor="${PALETTE.headerNavy}" style="background-color:${PALETTE.headerNavy};padding:0;line-height:0;font-size:0;">${skylineStrip()}</td>
    </tr>
    <tr>
      <td style="padding:28px;">
        <h1 style="margin:0 0 12px;font-size:20px;font-weight:700;color:${PALETTE.ink};">${escapeHtml(titleEn)}</h1>
        <div style="font-size:14px;line-height:1.6;color:${PALETTE.secondary};">${bodyHtmlEn}</div>${ctaHtml}
        <hr style="border:none;border-top:1px solid ${PALETTE.border};margin:24px 0;" />
        <div dir="rtl" lang="ar" style="text-align:right;font-family:'Tajawal',Tahoma,Arial,sans-serif;">
          <h2 style="margin:0 0 10px;font-size:17px;font-weight:700;color:${PALETTE.ink};">${escapeHtml(titleAr)}</h2>
          <div style="font-size:14px;line-height:1.7;color:${PALETTE.secondary};">${bodyHtmlAr}</div>
        </div>
      </td>
    </tr>
    <tr>
      <td style="padding:16px 28px;background-color:${PALETTE.subtle};font-size:12px;color:${PALETTE.muted};text-align:center;">
        ${footerNoteHtml}Sent by Hazir · HR &amp; Workforce Platform · Automated notification — please do not reply
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildClientAdminWelcomeEmail(params: {
  fullName: string;
  email: string;
  workspaceName: string;
  workspaceSlug: string;
  temporaryPassword: string;
  loginUrl?: string;
}): RenderedEmailTemplate {
  const loginUrl = params.loginUrl || 'https://app.hazir.online/workspace/login';
  const subject = `Welcome to Hazir — ${params.workspaceName} Admin Account Ready`;
  const message =
    `Hello ${params.fullName},\n\n` +
    `Your company workspace "${params.workspaceName}" (${params.workspaceSlug}) has been created on Hazir.\n\n` +
    `Admin Console: ${loginUrl}\n` +
    `Sign-in Email: ${params.email}\n` +
    `Temporary Password: ${params.temporaryPassword}\n\n` +
    `You will be asked to set your own private password immediately upon first sign-in.`;

  const bodyHtmlEn = `
    <p style="margin:0 0 12px;">Hello <strong>${escapeHtml(params.fullName)}</strong>,</p>
    <p style="margin:0 0 14px;">Your business workspace <strong>${escapeHtml(params.workspaceName)}</strong> (<code>${escapeHtml(params.workspaceSlug)}</code>) is live on Hazir.</p>
    ${detailPanel(`
      <div><strong>Sign-in Email:</strong> ${escapeHtml(params.email)}</div>
      <div style="margin-top:6px;"><strong>Temporary Password:</strong> ${credentialCode(params.temporaryPassword)}</div>
    `)}
    <p style="margin:0;font-size:13px;color:${PALETTE.muted};">For your security, Hazir will require you to replace this temporary password on your first sign-in.</p>
  `;

  const bodyHtmlAr = `
    <p style="margin:0 0 10px;">مرحباً <strong>${escapeHtml(params.fullName)}</strong>،</p>
    <p style="margin:0 0 12px;">تم تفعيل مساحة عمل شركتكم <strong>${escapeHtml(params.workspaceName)}</strong> على منصة حاضر. يرجى تسجيل الدخول باستخدام البريد الإلكتروني وكلمة المرور المؤقتة أعلاه وتعيين كلمة مرور جديدة فور الدخول الأول.</p>
  `;

  return {
    subject,
    message,
    html: wrapShiftlyEmail({
      preheader: `Your ${params.workspaceName} admin workspace is ready on Hazir.`,
      badgeEn: 'Workspace Provisioned',
      titleEn: `Welcome to Hazir, ${params.workspaceName}`,
      bodyHtmlEn,
      ctaLabelEn: 'Sign In to Admin Console',
      ctaUrl: loginUrl,
      titleAr: 'مرحباً بك في حاضر — تم تجهيز حساب شركتك',
      bodyHtmlAr,
      footerNote: params.workspaceName,
    }),
  };
}

export function buildEmployeeWelcomeEmail(params: {
  fullName: string;
  employeeId: string;
  email: string;
  temporaryPassword: string;
  loginUrl?: string;
}): RenderedEmailTemplate {
  const loginUrl = params.loginUrl || 'https://app.hazir.online';
  const subject = `Welcome to Hazir — Your Employee Account (${params.employeeId})`;
  const message =
    `Hello ${params.fullName},\n\n` +
    `An employee account (${params.employeeId}) has been generated in your name on Hazir.\n\n` +
    `Sign-in Email: ${params.email}\n` +
    `Temporary Password: ${params.temporaryPassword}\n\n` +
    `Sign in on the Hazir Mobile App and choose your new personal password on first login.`;

  const bodyHtmlEn = `
    <p style="margin:0 0 12px;">Hello <strong>${escapeHtml(params.fullName)}</strong>,</p>
    <p style="margin:0 0 14px;">Your organization has created a Hazir account in your name (Employee ID: <strong>${escapeHtml(params.employeeId)}</strong>).</p>
    ${detailPanel(`
      <div><strong>Work Email:</strong> ${escapeHtml(params.email)}</div>
      <div style="margin-top:6px;"><strong>Auto-Generated Password:</strong> ${credentialCode(params.temporaryPassword)}</div>
    `)}
    <p style="margin:0;font-size:13px;color:${PALETTE.muted};">Open the Hazir Mobile App to sign in — you will be prompted to set your own private password right away.</p>
  `;

  const bodyHtmlAr = `
    <p style="margin:0 0 10px;">مرحباً <strong>${escapeHtml(params.fullName)}</strong>،</p>
    <p style="margin:0;">تم إنشاء حساب موظف باسمك على حاضر (الرقم الوظيفي: <strong>${escapeHtml(params.employeeId)}</strong>). سجل الدخول عبر تطبيق حاضر للجوال باستخدام كلمة المرور التلقائية أعلاه ثم قم بتغييرها فوراً.</p>
  `;

  return {
    subject,
    message,
    html: wrapShiftlyEmail({
      preheader: `Your Hazir employee account (${params.employeeId}) is ready.`,
      badgeEn: 'Employee Onboarding',
      titleEn: 'Your Hazir Account Is Ready',
      bodyHtmlEn,
      ctaLabelEn: 'Open Hazir',
      ctaUrl: loginUrl,
      titleAr: 'تم إنشاء حسابك الوظيفي في حاضر',
      bodyHtmlAr,
    }),
  };
}

export function buildPasswordResetEmail(params: {
  fullName?: string;
  email: string;
  /** Web reset-link token — appears ONLY inside the button/link URL. */
  resetToken: string;
  /** 6-digit code for the mobile app (never the raw token). */
  resetCode: string;
  expiresInMinutes?: number;
  resetBaseUrl?: string;
}): RenderedEmailTemplate {
  const expires = params.expiresInMinutes ?? 15;
  const baseUrl = params.resetBaseUrl || 'https://app.hazir.online/workspace/login';
  const resetUrl = `${baseUrl}?resetToken=${encodeURIComponent(params.resetToken)}&email=${encodeURIComponent(params.email)}`;
  const greeting = params.fullName ? `Hello ${params.fullName},` : 'Hello,';
  const subject = 'Hazir — Reset Your Password';
  const groupedCode = `${params.resetCode.slice(0, 3)} ${params.resetCode.slice(3)}`;
  const message =
    `${greeting}\n\n` +
    `We received a request to reset the password for ${params.email}.\n\n` +
    `Reset Link (valid for ${expires} minutes):\n${resetUrl}\n\n` +
    `Resetting from the Hazir Mobile App? Enter this code in the app:\n${groupedCode}\n\n` +
    `The code expires in ${expires} minutes. If you did not request this, you can safely ignore this email.`;

  const bodyHtmlEn = `
    <p style="margin:0 0 12px;">${escapeHtml(greeting)}</p>
    <p style="margin:0 0 14px;">We received a password reset request for <strong>${escapeHtml(params.email)}</strong>. Click the button below within <strong>${expires} minutes</strong> to choose a new password:</p>
    ${detailPanel(`
      <div style="color:${PALETTE.secondary};margin-bottom:6px;text-align:center;">Resetting from the Hazir Mobile App? Enter this code in the app:</div>
      <div style="text-align:center;font-size:32px;font-weight:800;letter-spacing:6px;color:${PALETTE.codeInk};">${escapeHtml(groupedCode)}</div>
      <div style="color:${PALETTE.muted};margin-top:6px;text-align:center;font-size:12px;">The code expires in ${expires} minutes.</div>
    `)}
    <p style="margin:0;font-size:12px;color:${PALETTE.muted};">If you did not request a password reset, ignore this email — your account remains secure.</p>
  `;

  const bodyHtmlAr = `
    <p style="margin:0;">تلقينا طلباً لإعادة تعيين كلمة المرور لحساب <strong>${escapeHtml(params.email)}</strong>. الرابط ورمز التحقق المكوّن من 6 أرقام صالحان لمدة <strong>${expires} دقيقة</strong>. إذا لم تطلب ذلك، يمكنك تجاهل هذه الرسالة بأمان.</p>
  `;

  return {
    subject,
    message,
    html: wrapShiftlyEmail({
      preheader: `Reset your Hazir password (valid for ${expires} minutes).`,
      badgeEn: 'Password Recovery',
      titleEn: 'Reset Your Hazir Password',
      bodyHtmlEn,
      ctaLabelEn: 'Reset Password',
      ctaUrl: resetUrl,
      titleAr: 'إعادة تعيين كلمة المرور',
      bodyHtmlAr,
    }),
  };
}

/**
 * HR-initiated reset: an admin issued a fresh temporary password.
 * Subject/message are byte-identical to the previous text-only payload.
 */
export function buildEmployeePasswordResetEmail(params: {
  fullName?: string;
  email: string;
  temporaryPassword: string;
  loginUrl?: string;
}): RenderedEmailTemplate {
  const loginUrl = params.loginUrl || 'https://app.hazir.online';
  const subject = 'Hazir — Your Password Has Been Reset by HR';
  const message = `Your Hazir account password has been reset.\n\nTemporary password: ${params.temporaryPassword}\n\nAll active sessions were signed out. Please sign in and choose a new password immediately.`;
  const greeting = params.fullName ? `Hello ${params.fullName},` : 'Hello,';

  const bodyHtmlEn = `
    <p style="margin:0 0 12px;">${escapeHtml(greeting)}</p>
    <p style="margin:0 0 14px;">Your Hazir account password has been reset by HR for <strong>${escapeHtml(params.email)}</strong>. Use the temporary password below to sign in:</p>
    ${detailPanel(`
      <div><strong>Temporary Password:</strong> ${credentialCode(params.temporaryPassword)}</div>
    `)}
    <p style="margin:0;font-size:13px;color:${PALETTE.muted};">All active sessions were signed out. Please sign in and choose a new password immediately.</p>
  `;

  const bodyHtmlAr = `
    <p style="margin:0;">تمت إعادة تعيين كلمة المرور الخاصة بك من قبل الموارد البشرية. استخدم كلمة المرور المؤقتة أعلاه لتسجيل الدخول وتعيين كلمة مرور جديدة فوراً. تم تسجيل الخروج من جميع الجلسات النشطة.</p>
  `;

  return {
    subject,
    message,
    html: wrapShiftlyEmail({
      preheader: 'Your Hazir password was reset by HR — sign in with the temporary password.',
      badgeEn: 'Password Reset by HR',
      titleEn: 'Your Password Has Been Reset',
      bodyHtmlEn,
      ctaLabelEn: 'Sign In to Hazir',
      ctaUrl: loginUrl,
      titleAr: 'تمت إعادة تعيين كلمة المرور من قبل الموارد البشرية',
      bodyHtmlAr,
    }),
  };
}

/**
 * HR document/compliance request. The HR-authored `message` stays the
 * plain-text body verbatim; HTML wraps it (escaped) with request details.
 * No deep link exists in the payload, so no CTA button is rendered.
 */
export function buildHrDocumentRequestEmail(params: {
  fullName: string;
  documentType: string;
  message: string;
  dueDateIso?: string | null;
}): RenderedEmailTemplate {
  const subject = `Hazir — HR Document Request: ${params.documentType}`;
  const message = params.message;
  const dueHtml = params.dueDateIso
    ? `<div style="margin-top:6px;"><strong>Due Date:</strong> ${escapeHtml(params.dueDateIso)}</div>`
    : '';
  const messageHtml = escapeHtml(params.message).replace(/\n/g, '<br />');

  const bodyHtmlEn = `
    <p style="margin:0 0 12px;">Hello <strong>${escapeHtml(params.fullName)}</strong>,</p>
    <p style="margin:0 0 14px;">HR has requested the following document from you:</p>
    ${detailPanel(`
      <div><strong>Document:</strong> ${escapeHtml(params.documentType)}</div>${dueHtml}
    `)}
    <p style="margin:0 0 14px;">${messageHtml}</p>
    <p style="margin:0;font-size:13px;color:${PALETTE.muted};">Please upload the document in the Hazir app, or contact your HR team if you need help.</p>
  `;

  const bodyHtmlAr = `
    <p style="margin:0;">طلبت الموارد البشرية المستند التالي منك: <strong>${escapeHtml(params.documentType)}</strong>. يرجى رفع المستند عبر تطبيق حاضر أو التواصل مع فريق الموارد البشرية عند الحاجة.</p>
  `;

  return {
    subject,
    message,
    html: wrapShiftlyEmail({
      preheader: `HR document request: ${params.documentType}.`,
      badgeEn: 'HR Document Request',
      titleEn: 'Document Requested by HR',
      bodyHtmlEn,
      titleAr: 'طلب مستند من الموارد البشرية',
      bodyHtmlAr,
    }),
  };
}
