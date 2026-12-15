export interface RenderedEmailTemplate {
  subject: string;
  message: string;
  html: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapShiftlyEmail(params: {
  preheader: string;
  badgeEn: string;
  titleEn: string;
  bodyHtmlEn: string;
  ctaLabelEn: string;
  ctaUrl: string;
  titleAr: string;
  bodyHtmlAr: string;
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
  } = params;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(titleEn)}</title>
</head>
<body style="margin:0;padding:24px 12px;background-color:#F7F3EA;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1C2420;">
  <span style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</span>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background-color:#FFFDF8;border:1px solid #E3D5B8;border-radius:16px;overflow:hidden;">
    <tr>
      <td style="background-color:#06231B;padding:20px 28px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
          <tr>
            <td style="font-size:18px;font-weight:800;color:#ECFDF5;letter-spacing:-0.02em;">Shiftly</td>
            <td align="right" style="font-size:11px;font-weight:700;color:#34D399;text-transform:uppercase;letter-spacing:0.06em;">${escapeHtml(badgeEn)}</td>
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td style="padding:28px;">
        <h1 style="margin:0 0 12px;font-size:20px;font-weight:700;color:#1C2420;">${escapeHtml(titleEn)}</h1>
        <div style="font-size:14px;line-height:1.6;color:#525C54;">${bodyHtmlEn}</div>
        <div style="margin:24px 0;">
          <a href="${escapeHtml(ctaUrl)}" style="display:inline-block;background-color:#059669;color:#FFFFFF;font-size:14px;font-weight:700;text-decoration:none;padding:12px 22px;border-radius:10px;">${escapeHtml(ctaLabelEn)}</a>
        </div>
        <hr style="border:none;border-top:1px solid #EFE7D3;margin:24px 0;" />
        <div dir="rtl" lang="ar" style="text-align:right;font-family:'Tajawal',Tahoma,Arial,sans-serif;">
          <h2 style="margin:0 0 10px;font-size:17px;font-weight:700;color:#1C2420;">${escapeHtml(titleAr)}</h2>
          <div style="font-size:14px;line-height:1.7;color:#525C54;">${bodyHtmlAr}</div>
        </div>
      </td>
    </tr>
    <tr>
      <td style="padding:16px 28px;background-color:#EFE7D3;font-size:12px;color:#525C54;text-align:center;">
        Shiftly HR &amp; Workforce Platform • Automated Security Notification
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
  const loginUrl = params.loginUrl || 'https://shiftly-admin-center.vercel.app/workspace/login';
  const subject = `Welcome to Shiftly — ${params.workspaceName} Admin Account Ready`;
  const message =
    `Hello ${params.fullName},\n\n` +
    `Your company workspace "${params.workspaceName}" (${params.workspaceSlug}) has been created on Shiftly.\n\n` +
    `Admin Console: ${loginUrl}\n` +
    `Sign-in Email: ${params.email}\n` +
    `Temporary Password: ${params.temporaryPassword}\n\n` +
    `You will be asked to set your own private password immediately upon first sign-in.`;

  const bodyHtmlEn = `
    <p style="margin:0 0 12px;">Hello <strong>${escapeHtml(params.fullName)}</strong>,</p>
    <p style="margin:0 0 14px;">Your business workspace <strong>${escapeHtml(params.workspaceName)}</strong> (<code>${escapeHtml(params.workspaceSlug)}</code>) is live on Shiftly.</p>
    <div style="background:#F7F3EA;border:1px solid #E3D5B8;border-radius:12px;padding:14px 16px;margin:14px 0;font-size:13px;">
      <div><strong>Sign-in Email:</strong> ${escapeHtml(params.email)}</div>
      <div style="margin-top:6px;"><strong>Temporary Password:</strong> <code style="font-size:14px;font-weight:700;color:#065F46;">${escapeHtml(params.temporaryPassword)}</code></div>
    </div>
    <p style="margin:0;font-size:13px;color:#788076;">For your security, Shiftly will require you to replace this temporary password on your first sign-in.</p>
  `;

  const bodyHtmlAr = `
    <p style="margin:0 0 10px;">مرحباً <strong>${escapeHtml(params.fullName)}</strong>،</p>
    <p style="margin:0 0 12px;">تم تفعيل مساحة عمل شركتكم <strong>${escapeHtml(params.workspaceName)}</strong> على منصة شفتلي. يرجى تسجيل الدخول باستخدام البريد الإلكتروني وكلمة المرور المؤقتة أعلاه وتعيين كلمة مرور جديدة فور الدخول الأول.</p>
  `;

  return {
    subject,
    message,
    html: wrapShiftlyEmail({
      preheader: `Your ${params.workspaceName} admin workspace is ready on Shiftly.`,
      badgeEn: 'Workspace Provisioned',
      titleEn: `Welcome to Shiftly, ${params.workspaceName}`,
      bodyHtmlEn,
      ctaLabelEn: 'Sign In to Admin Console',
      ctaUrl: loginUrl,
      titleAr: 'مرحباً بك في شفتلي — تم تجهيز حساب شركتك',
      bodyHtmlAr,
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
  const loginUrl = params.loginUrl || 'https://shiftly-admin-center.vercel.app';
  const subject = `Welcome to Shiftly — Your Employee Account (${params.employeeId})`;
  const message =
    `Hello ${params.fullName},\n\n` +
    `An employee account (${params.employeeId}) has been generated in your name on Shiftly.\n\n` +
    `Sign-in Email: ${params.email}\n` +
    `Temporary Password: ${params.temporaryPassword}\n\n` +
    `Sign in on the Shiftly Mobile App and choose your new personal password on first login.`;

  const bodyHtmlEn = `
    <p style="margin:0 0 12px;">Hello <strong>${escapeHtml(params.fullName)}</strong>,</p>
    <p style="margin:0 0 14px;">Your organization has created a Shiftly account in your name (Employee ID: <strong>${escapeHtml(params.employeeId)}</strong>).</p>
    <div style="background:#F7F3EA;border:1px solid #E3D5B8;border-radius:12px;padding:14px 16px;margin:14px 0;font-size:13px;">
      <div><strong>Work Email:</strong> ${escapeHtml(params.email)}</div>
      <div style="margin-top:6px;"><strong>Auto-Generated Password:</strong> <code style="font-size:14px;font-weight:700;color:#065F46;">${escapeHtml(params.temporaryPassword)}</code></div>
    </div>
    <p style="margin:0;font-size:13px;color:#788076;">Open the Shiftly Mobile App to sign in — you will be prompted to set your own private password right away.</p>
  `;

  const bodyHtmlAr = `
    <p style="margin:0 0 10px;">مرحباً <strong>${escapeHtml(params.fullName)}</strong>،</p>
    <p style="margin:0;">تم إنشاء حساب موظف باسمك على شفتلي (الرقم الوظيفي: <strong>${escapeHtml(params.employeeId)}</strong>). سجل الدخول عبر تطبيق شفتلي للجوال باستخدام كلمة المرور التلقائية أعلاه ثم قم بتغييرها فوراً.</p>
  `;

  return {
    subject,
    message,
    html: wrapShiftlyEmail({
      preheader: `Your Shiftly employee account (${params.employeeId}) is ready.`,
      badgeEn: 'Employee Onboarding',
      titleEn: 'Your Shiftly Account Is Ready',
      bodyHtmlEn,
      ctaLabelEn: 'Open Shiftly',
      ctaUrl: loginUrl,
      titleAr: 'تم إنشاء حسابك الوظيفي في شفتلي',
      bodyHtmlAr,
    }),
  };
}

export function buildPasswordResetEmail(params: {
  fullName?: string;
  email: string;
  resetToken: string;
  expiresInMinutes?: number;
  resetBaseUrl?: string;
}): RenderedEmailTemplate {
  const expires = params.expiresInMinutes ?? 15;
  const baseUrl = params.resetBaseUrl || 'https://shiftly-admin-center.vercel.app/workspace/login';
  const resetUrl = `${baseUrl}?resetToken=${encodeURIComponent(params.resetToken)}&email=${encodeURIComponent(params.email)}`;
  const greeting = params.fullName ? `Hello ${params.fullName},` : 'Hello,';
  const subject = 'Shiftly — Reset Your Password';
  const message =
    `${greeting}\n\n` +
    `We received a request to reset the password for ${params.email}.\n\n` +
    `Reset Link (valid for ${expires} minutes):\n${resetUrl}\n\n` +
    `Reset Token (for Mobile App):\n${params.resetToken}\n\n` +
    `If you did not request this, you can safely ignore this email.`;

  const bodyHtmlEn = `
    <p style="margin:0 0 12px;">${escapeHtml(greeting)}</p>
    <p style="margin:0 0 14px;">We received a password reset request for <strong>${escapeHtml(params.email)}</strong>. Click the button below within <strong>${expires} minutes</strong> to choose a new password:</p>
    <div style="background:#F7F3EA;border:1px solid #E3D5B8;border-radius:12px;padding:12px 14px;margin:14px 0;font-size:12px;">
      <div style="color:#525C54;margin-bottom:4px;">Resetting from the Shiftly Mobile App? Paste this one-time reset token:</div>
      <code style="display:block;word-break:break-all;font-weight:700;color:#065F46;">${escapeHtml(params.resetToken)}</code>
    </div>
    <p style="margin:0;font-size:12px;color:#788076;">If you did not request a password reset, ignore this email — your account remains secure.</p>
  `;

  const bodyHtmlAr = `
    <p style="margin:0;">تلقينا طلباً لإعادة تعيين كلمة المرور لحساب <strong>${escapeHtml(params.email)}</strong>. الرابط والرمز صالحان لمدة <strong>${expires} دقيقة</strong>. إذا لم تطلب ذلك، يمكنك تجاهل هذه الرسالة بأمان.</p>
  `;

  return {
    subject,
    message,
    html: wrapShiftlyEmail({
      preheader: `Reset your Shiftly password (valid for ${expires} minutes).`,
      badgeEn: 'Password Recovery',
      titleEn: 'Reset Your Shiftly Password',
      bodyHtmlEn,
      ctaLabelEn: 'Reset Password',
      ctaUrl: resetUrl,
      titleAr: 'إعادة تعيين كلمة المرور',
      bodyHtmlAr,
    }),
  };
}
