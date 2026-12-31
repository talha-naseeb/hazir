/**
 * Hazir transactional email templates.
 *
 * One shared, email-safe shell (table layout, inline CSS only, no JS, no
 * external fonts; one hosted Hazir logo image with a ح badge + alt-text
 * fallback for image-blocking clients) in the Arctic Ice & Midnight Navy
 * brand palette
 * (tokens mirrored from web-admin/src/index.css + HazirLogo.tsx):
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

function wrapHazirEmail(params: {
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
  <style>
    @media only screen and (max-width:600px) {
      .hdr-pad { padding:10px 14px !important; }
      .hdr-logo { width:112px !important; }
      .hdr-label { font-size:9px !important; }
      .body-pad { padding:22px 18px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:24px 12px;background-color:${PALETTE.canvas};font-family:${FONT_STACK};color:${PALETTE.ink};">
  <span style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</span>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background-color:${PALETTE.card};border:1px solid ${PALETTE.border};border-radius:16px;overflow:hidden;">
    <tr>
      <td class="hdr-pad" bgcolor="${PALETTE.headerNavy}" background="https://hazir.online/brand/email-skyline.png" style="background-color:${PALETTE.headerNavy};background-image:url('https://hazir.online/brand/email-skyline.png');background-position:right bottom;background-repeat:no-repeat;background-size:62% auto;padding:10px 18px;border-bottom:3px solid ${PALETTE.primary};">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
          <tr>
            <td valign="middle" style="font-size:18px;font-weight:800;color:#FFFFFF;letter-spacing:-0.02em;">
              <img class="hdr-logo" src="https://hazir.online/brand/hazir-logo-navy.png" alt="Hazir حاضر — Smart Attendance" width="126" height="63" style="display:block;width:126px;max-width:100%;height:auto;border:0;outline:none;text-decoration:none;color:#FFFFFF;font-size:18px;font-weight:800;" />
            </td>
            <td class="hdr-label" align="right" valign="middle" style="font-size:10px;font-weight:800;color:#BAE6FD;text-transform:uppercase;letter-spacing:0.09em;line-height:1.45;">${escapeHtml(badgeEn)}</td>
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td class="body-pad" style="padding:28px;">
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
    html: wrapHazirEmail({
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
    html: wrapHazirEmail({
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
  /** 'web' = reset URL link only; 'mobile' = 6-digit code only; omitted = both. */
  channel?: 'web' | 'mobile';
}): RenderedEmailTemplate {
  const expires = params.expiresInMinutes ?? 24 * 60;
  const durationEn =
    expires >= 60 && expires % 60 === 0
      ? `${expires / 60} ${expires / 60 === 1 ? 'hour' : 'hours'}`
      : `${expires} minutes`;
  const durationAr =
    expires >= 60 && expires % 60 === 0 ? `${expires / 60} ساعة` : `${expires} دقيقة`;
  const includeLink = params.channel !== 'mobile';
  const includeCode = params.channel !== 'web';
  const baseUrl = params.resetBaseUrl || 'https://app.hazir.online/workspace/login';
  const resetUrl = `${baseUrl}?resetToken=${encodeURIComponent(params.resetToken)}`;
  const greeting = params.fullName ? `Hello ${params.fullName},` : 'Hello,';
  const subject = 'Hazir — Reset Your Password';
  const groupedCode = `${params.resetCode.slice(0, 3)} ${params.resetCode.slice(3)}`;

  const messageParts = [
    greeting,
    `We received a request to reset the password for ${params.email}.`,
  ];
  if (includeLink) {
    messageParts.push(`Reset Link (valid for ${durationEn}):\n${resetUrl}`);
  }
  if (includeCode) {
    messageParts.push(
      `Resetting from the Hazir Mobile App? Enter this code in the app:\n${groupedCode}`,
    );
  }
  messageParts.push(
    `This expires in ${durationEn}. If you did not request this, you can safely ignore this email.`,
  );
  const message = messageParts.join('\n\n');

  const introHtmlEn = includeLink
    ? `<p style="margin:0 0 14px;">We received a password reset request for <strong>${escapeHtml(params.email)}</strong>. Click the button below within <strong>${durationEn}</strong> to choose a new password:</p>`
    : `<p style="margin:0 0 14px;">We received a password reset request for <strong>${escapeHtml(params.email)}</strong>. Enter the 6-digit code below in the Hazir Mobile App within <strong>${durationEn}</strong>:</p>`;

  const codePanelHtmlEn = includeCode
    ? detailPanel(`
      <div style="color:${PALETTE.secondary};margin-bottom:6px;text-align:center;">Resetting from the Hazir Mobile App? Enter this code in the app:</div>
      <div style="text-align:center;font-size:32px;font-weight:800;letter-spacing:6px;color:${PALETTE.codeInk};">${escapeHtml(groupedCode)}</div>
      <div style="color:${PALETTE.muted};margin-top:6px;text-align:center;font-size:12px;">The code expires in ${durationEn}.</div>
    `)
    : '';

  const bodyHtmlEn = `
    <p style="margin:0 0 12px;">${escapeHtml(greeting)}</p>
    ${introHtmlEn}
    ${codePanelHtmlEn}
    <p style="margin:0;font-size:12px;color:${PALETTE.muted};">If you did not request a password reset, ignore this email — your account remains secure.</p>
  `;

  const arInstruction =
    includeLink && includeCode
      ? `الرابط ورمز التحقق المكوّن من 6 أرقام صالحان لمدة <strong>${durationAr}</strong>.`
      : includeLink
        ? `رابط إعادة تعيين كلمة المرور صالح لمدة <strong>${durationAr}</strong>.`
        : `رمز التحقق المكوّن من 6 أرقام في تطبيق حاضر صالح لمدة <strong>${durationAr}</strong>.`;

  const bodyHtmlAr = `
    <p style="margin:0;">تلقينا طلباً لإعادة تعيين كلمة المرور لحساب <strong>${escapeHtml(params.email)}</strong>. ${arInstruction} إذا لم تطلب ذلك، يمكنك تجاهل هذه الرسالة بأمان.</p>
  `;

  return {
    subject,
    message,
    html: wrapHazirEmail({
      preheader: `Reset your Hazir password (valid for ${durationEn}).`,
      badgeEn: 'Password Recovery',
      titleEn: 'Reset Your Hazir Password',
      bodyHtmlEn,
      ...(includeLink ? { ctaLabelEn: 'Reset Password', ctaUrl: resetUrl } : {}),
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
    html: wrapHazirEmail({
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
    html: wrapHazirEmail({
      preheader: `HR document request: ${params.documentType}.`,
      badgeEn: 'HR Document Request',
      titleEn: 'Document Requested by HR',
      bodyHtmlEn,
      titleAr: 'طلب مستند من الموارد البشرية',
      bodyHtmlAr,
    }),
  };
}

/**
 * Self-service registration confirmation: sent after a user registers a new
 * Hazir account/workspace so they receive confirmation + a direct Sign In link.
 */
export function buildRegistrationConfirmationEmail(params: {
  fullName?: string;
  email: string;
  workspaceName: string;
  loginUrl?: string;
}): RenderedEmailTemplate {
  const loginUrl = params.loginUrl || 'https://app.hazir.online/workspace/login';
  const greeting = params.fullName ? `Hello ${params.fullName},` : 'Hello,';
  const subject = `Hazir — Registration Confirmed (${params.workspaceName})`;
  const message =
    `${greeting}\n\n` +
    `You have been successfully registered on Hazir using ${params.email}.\n` +
    `Workspace: ${params.workspaceName}\n\n` +
    `Sign in to your account:\n${loginUrl}`;

  const bodyHtmlEn = `
    <p style="margin:0 0 12px;">${escapeHtml(greeting)}</p>
    <p style="margin:0 0 14px;">You have been successfully registered on <strong>Hazir</strong> using <strong>${escapeHtml(params.email)}</strong>.</p>
    ${detailPanel(`
      <div style="margin-bottom:4px;"><strong>Workspace:</strong> ${escapeHtml(params.workspaceName)}</div>
      <div><strong>Email:</strong> ${escapeHtml(params.email)}</div>
    `)}
    <p style="margin:0;font-size:12px;color:${PALETTE.muted};">Click the button below to sign in to your Hazir account.</p>
  `;

  const bodyHtmlAr = `
    <p style="margin:0;">تم تسجيل حسابك بنجاح في <strong>حاضر</strong> باستخدام البريد الإلكتروني <strong>${escapeHtml(params.email)}</strong> لمساحة العمل <strong>${escapeHtml(params.workspaceName)}</strong>. يمكنك الآن تسجيل الدخول باستخدام الزر أدناه.</p>
  `;

  return {
    subject,
    message,
    html: wrapHazirEmail({
      preheader: `You are registered on Hazir (${params.workspaceName}). Sign in to get started.`,
      badgeEn: 'Account Registered',
      titleEn: 'Welcome to Hazir',
      bodyHtmlEn,
      ctaLabelEn: 'Sign In to Hazir',
      ctaUrl: loginUrl,
      titleAr: 'تم تسجيل حسابك بنجاح في حاضر',
      bodyHtmlAr,
      footerNote: params.workspaceName,
    }),
  };
}

/**
 * Workspace employee invitation email: delivers the employee's work email,
 * one-time temporary password, and direct onboarding link so they verify the
 * temporary password and set their own personal password in two steps.
 */
export function buildWorkspaceInviteEmail(params: {
  recipientName?: string;
  email: string;
  workspaceName: string;
  inviterName?: string;
  roleLabel: string;
  jobTitle?: string | null;
  department?: string | null;
  temporaryPassword?: string | null;
  inviteUrl: string;
  expiresInDays?: number;
}): RenderedEmailTemplate {
  const days = params.expiresInDays ?? 14;
  const greetingEn = params.recipientName ? `Hello ${params.recipientName},` : 'Hello,';
  const greetingAr = params.recipientName ? `مرحباً ${params.recipientName}،` : 'مرحباً،';
  const inviterPhraseEn = params.inviterName
    ? `${params.inviterName} has invited you`
    : 'You have been invited';
  const inviterPhraseAr = params.inviterName
    ? `دعاك ${params.inviterName}`
    : 'تمت دعوتك';
  const roleDetails = [params.jobTitle, params.department].filter(Boolean).join(' · ');
  const subject = `You're invited to join ${params.workspaceName} on Hazir`;

  const messageLines = [
    greetingEn,
    '',
    `${inviterPhraseEn} to join ${params.workspaceName} on Hazir as ${params.roleLabel}${roleDetails ? ` (${roleDetails})` : ''}.`,
    '',
    `Email: ${params.email}`,
  ];
  if (params.temporaryPassword) {
    messageLines.push(`Temporary Password: ${params.temporaryPassword}`);
  }
  messageLines.push(
    '',
    `Activate your account and set your new password (valid for ${days} days):`,
    params.inviteUrl,
    '',
    'If you were not expecting this invitation, you can safely ignore this email.',
  );

  const detailRows = [
    `<div><strong>Workspace:</strong> ${escapeHtml(params.workspaceName)}</div>`,
    `<div style="margin-top:6px;"><strong>Email:</strong> ${escapeHtml(params.email)}</div>`,
    roleDetails
      ? `<div style="margin-top:6px;"><strong>Position:</strong> ${escapeHtml(roleDetails)}</div>`
      : '',
    params.temporaryPassword
      ? `<div style="margin-top:6px;"><strong>Temporary Password:</strong> ${credentialCode(params.temporaryPassword)}</div>`
      : '',
  ]
    .filter(Boolean)
    .join('');

  const bodyHtmlEn = `
    <p style="margin:0 0 12px;">${escapeHtml(greetingEn)}</p>
    <p style="margin:0 0 14px;">${escapeHtml(inviterPhraseEn)} to join <strong>${escapeHtml(params.workspaceName)}</strong> on <strong>Hazir</strong> as <strong>${escapeHtml(params.roleLabel)}</strong>.</p>
    ${detailPanel(detailRows)}
    <p style="margin:0;font-size:13px;color:${PALETTE.muted};">${
      params.temporaryPassword
        ? 'Click the button below, enter your temporary password above, and choose your new personal password. This link expires in ' +
          days +
          ' days.'
        : 'Click the button below to accept your invitation and join the workspace. This link expires in ' +
          days +
          ' days.'
    }</p>
  `;

  const bodyHtmlAr = `
    <p style="margin:0 0 10px;">${escapeHtml(greetingAr)}</p>
    <p style="margin:0 0 12px;">${escapeHtml(inviterPhraseAr)} للانضمام إلى <strong>${escapeHtml(params.workspaceName)}</strong> على منصة <strong>حاضر</strong>. اضغط على زر التفعيل أعلاه، وأدخل كلمة المرور المؤقتة لتعيين كلمة مرورك الجديدة. صلاحية الرابط ${days} يوماً.</p>
  `;

  return {
    subject,
    message: messageLines.join('\n'),
    html: wrapHazirEmail({
      preheader: `${params.workspaceName} invited you to Hazir. Activate your account and set your password.`,
      badgeEn: 'Team Invitation',
      titleEn: `Join ${params.workspaceName} on Hazir`,
      bodyHtmlEn,
      ctaLabelEn: params.temporaryPassword ? 'Activate & Set Password' : 'Accept Invitation',
      ctaUrl: params.inviteUrl,
      titleAr: `دعوة للانضمام إلى ${params.workspaceName}`,
      bodyHtmlAr,
      footerNote: params.workspaceName,
    }),
  };
}

/**
 * Trial reminder email: sent 3 days and 1 day before a self-signup business
 * workspace's free trial expires.
 */
export function buildTrialReminderEmail(params: {
  fullName?: string;
  workspaceName: string;
  daysRemaining: number;
  endsAtIso: string;
  upgradeUrl?: string;
}): RenderedEmailTemplate {
  const upgradeUrl = params.upgradeUrl || 'https://app.hazir.online/workspace/login';
  const greetingEn = params.fullName ? `Hello ${params.fullName},` : 'Hello,';
  const greetingAr = params.fullName ? `مرحباً ${params.fullName}،` : 'مرحباً،';
  const dayLabelEn = params.daysRemaining === 1 ? '1 day' : `${params.daysRemaining} days`;
  const subject = `Hazir — ${dayLabelEn} left in your ${params.workspaceName} free trial`;
  const endDateShort = params.endsAtIso.slice(0, 10);

  const message =
    `${greetingEn}\n\n` +
    `Your free trial for "${params.workspaceName}" on Hazir ends in ${dayLabelEn} (${endDateShort}).\n\n` +
    `Upgrade or contact Hazir support to keep adding employees, exporting payroll, and uninterrupted team attendance.\n` +
    `Open Admin Console: ${upgradeUrl}`;

  const bodyHtmlEn = `
    <p style="margin:0 0 12px;">${escapeHtml(greetingEn)}</p>
    <p style="margin:0 0 14px;">Your free trial for <strong>${escapeHtml(params.workspaceName)}</strong> ends in <strong>${escapeHtml(dayLabelEn)}</strong> (${escapeHtml(endDateShort)}).</p>
    ${detailPanel(`
      <div><strong>Workspace:</strong> ${escapeHtml(params.workspaceName)}</div>
      <div style="margin-top:6px;"><strong>Trial Ends:</strong> ${escapeHtml(endDateShort)}</div>
    `)}
    <p style="margin:0;font-size:13px;color:${PALETTE.muted};">Activate your subscription before the trial ends to avoid interruptions when adding employees or exporting payroll.</p>
  `;

  const bodyHtmlAr = `
    <p style="margin:0 0 10px;">${escapeHtml(greetingAr)}</p>
    <p style="margin:0;">تنتهي الفترة التجريبية المجانية لمساحة عمل <strong>${escapeHtml(params.workspaceName)}</strong> خلال <strong>${params.daysRemaining}</strong> يوم (${escapeHtml(endDateShort)}). يرجى تفعيل الاشتراك للاستمرار بدون انقطاع.</p>
  `;

  return {
    subject,
    message,
    html: wrapHazirEmail({
      preheader: `${dayLabelEn} remaining in your ${params.workspaceName} Hazir free trial.`,
      badgeEn: 'Trial Reminder',
      titleEn: `${dayLabelEn} Left in Your Free Trial`,
      bodyHtmlEn,
      ctaLabelEn: 'Manage Workspace',
      ctaUrl: upgradeUrl,
      titleAr: 'تذكير بقرب انتهاء الفترة التجريبية',
      bodyHtmlAr,
      footerNote: params.workspaceName,
    }),
  };
}
