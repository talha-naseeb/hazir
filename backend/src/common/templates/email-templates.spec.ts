import {
  buildClientAdminWelcomeEmail,
  buildEmployeePasswordResetEmail,
  buildEmployeeWelcomeEmail,
  buildHrDocumentRequestEmail,
  buildPasswordResetEmail,
  buildRegistrationConfirmationEmail,
  buildWorkspaceInviteEmail,
} from './email-templates';

describe('email-templates', () => {
  it('renders bilingual HTML and text for client workspace owner welcome email', () => {
    const rendered = buildClientAdminWelcomeEmail({
      fullName: 'Layla Almansour',
      email: 'hr@alnoor-tech.test',
      workspaceName: 'Al Noor Tech',
      workspaceSlug: 'al-noor-tech',
      temporaryPassword: 'TempPassword123!',
    });

    expect(rendered.subject).toContain('Al Noor Tech');
    expect(rendered.message).toContain('TempPassword123!');
    expect(rendered.html).toContain('dir="rtl"');
    expect(rendered.html).toContain('Layla Almansour');
  });

  it('renders employee welcome and forgot-password reset templates cleanly', () => {
    const emp = buildEmployeeWelcomeEmail({
      fullName: 'Maha Alqahtani',
      employeeId: 'ANH-002',
      email: 'maha@alnoor-tech.test',
      temporaryPassword: 'EmpPassword123!',
    });
    expect(emp.subject).toContain('ANH-002');
    expect(emp.html).toContain('EmpPassword123!');

    const reset = buildPasswordResetEmail({
      fullName: 'Maha Alqahtani',
      email: 'maha@alnoor-tech.test',
      resetToken: 'reset-jwt-token',
      resetCode: '483920',
      expiresInMinutes: 15,
    });
    // 6-digit code shown grouped, in HTML and plain text.
    expect(reset.html).toContain('483 920');
    expect(reset.message).toContain('483 920');
    expect(reset.html).toContain('15 minutes');
    // Raw token must never appear as a visible block — only inside the
    // web reset link URL (button href / text link), once each.
    expect(reset.html).not.toContain('Reset Token (for Mobile App)');
    expect(reset.html).not.toContain('Paste this');
    expect(reset.message).not.toContain('Reset Token (for Mobile App)');
    expect(reset.html.split('reset-jwt-token')).toHaveLength(2);
    expect(reset.message.split('reset-jwt-token')).toHaveLength(2);
    expect(reset.html).toContain('resetToken=reset-jwt-token');
  });

  it('scopes password reset email to link-only for web and code-only for mobile', () => {
    const webReset = buildPasswordResetEmail({
      fullName: 'Maha Alqahtani',
      email: 'maha@alnoor-tech.test',
      resetToken: 'web-jwt-token',
      resetCode: '483920',
      expiresInMinutes: 15,
      channel: 'web',
    });
    expect(webReset.html).toContain('resetToken=web-jwt-token');
    expect(webReset.html).toContain('Reset Password');
    expect(webReset.html).not.toContain('483 920');
    expect(webReset.message).not.toContain('483 920');

    const mobileReset = buildPasswordResetEmail({
      fullName: 'Maha Alqahtani',
      email: 'maha@alnoor-tech.test',
      resetToken: 'mobile-jwt-token',
      resetCode: '483920',
      expiresInMinutes: 15,
      channel: 'mobile',
    });
    expect(mobileReset.html).toContain('483 920');
    expect(mobileReset.message).toContain('483 920');
    expect(mobileReset.html).not.toContain('mobile-jwt-token');
    expect(mobileReset.message).not.toContain('mobile-jwt-token');
    expect(mobileReset.html).not.toContain('Reset Password');
  });

  it('renders HR-initiated password reset with unchanged subject/message contract', () => {
    const rendered = buildEmployeePasswordResetEmail({
      fullName: 'Maha Alqahtani',
      email: 'maha@alnoor-tech.test',
      temporaryPassword: 'TempReset123!',
    });
    expect(rendered.subject).toBe('Hazir — Your Password Has Been Reset by HR');
    expect(rendered.message).toBe(
      'Your Hazir account password has been reset.\n\nTemporary password: TempReset123!\n\nAll active sessions were signed out. Please sign in and choose a new password immediately.',
    );
    expect(rendered.html).toContain('Maha Alqahtani');
    expect(rendered.html).toContain('TempReset123!');
    expect(rendered.html).toContain('Sign In to Hazir');
  });

  it('degrades gracefully when optional name is missing', () => {
    const rendered = buildEmployeePasswordResetEmail({
      email: 'maha@alnoor-tech.test',
      temporaryPassword: 'TempReset123!',
    });
    expect(rendered.html).toContain('Hello,');
    expect(rendered.html).not.toContain('undefined');
  });

  it('renders HR document request without a CTA and keeps HR message verbatim', () => {
    const rendered = buildHrDocumentRequestEmail({
      fullName: 'Omar Haddad',
      documentType: 'Iqama Copy',
      message: 'Please upload a clear copy.\nThank you.',
      dueDateIso: '2027-01-15',
    });
    expect(rendered.subject).toBe('Hazir — HR Document Request: Iqama Copy');
    expect(rendered.message).toBe('Please upload a clear copy.\nThank you.');
    expect(rendered.html).toContain('Iqama Copy');
    expect(rendered.html).toContain('2027-01-15');
    expect(rendered.html).not.toContain('<a href=');
  });

  it('omits due date row when not provided', () => {
    const rendered = buildHrDocumentRequestEmail({
      fullName: 'Omar Haddad',
      documentType: 'Passport Copy',
      message: 'Please upload.',
    });
    expect(rendered.html).not.toContain('Due Date');
    expect(rendered.html).not.toContain('undefined');
    expect(rendered.html).not.toContain('null');
  });

  it('HTML-escapes user-supplied values (no injection)', () => {
    const evil = '<script>alert(1)</script>';
    const welcome = buildClientAdminWelcomeEmail({
      fullName: evil,
      email: 'hr@evil.test',
      workspaceName: '"><img src=x onerror=alert(2)>',
      workspaceSlug: 'evil',
      temporaryPassword: 'Temp123!',
    });
    expect(welcome.html).not.toContain('<script>');
    expect(welcome.html).not.toContain('<img src=x');
    expect(welcome.html).toContain('&lt;script&gt;');

    const doc = buildHrDocumentRequestEmail({
      fullName: evil,
      documentType: evil,
      message: evil,
    });
    expect(doc.html).not.toContain('<script>');
    expect(doc.html).toContain('&lt;script&gt;');
  });


  it('carries compact Design B header (logo, faint Saudi skyline, accent line) in every template', () => {
    const rendered = buildEmployeeWelcomeEmail({
      fullName: 'Maha Alqahtani',
      employeeId: 'ANH-002',
      email: 'maha@alnoor-tech.test',
      temporaryPassword: 'EmpPassword123!',
    });
    expect(rendered.html).toContain(
      '<img class="hdr-logo" src="https://hazir.online/brand/hazir-logo-navy.png" alt="Hazir حاضر — Smart Attendance" width="126"',
    );
    expect(rendered.html).toContain('https://hazir.online/brand/email-skyline.png');
    expect(rendered.html).toContain('background-size:62% auto');
    expect(rendered.html).toContain('border-bottom:3px solid #0284C7');
    expect(rendered.html).toContain('@media only screen and (max-width:600px)');
    expect(rendered.html).not.toContain('· Smart Attendance</div>');
  });

  it('uses Arctic Ice & Midnight Navy palette, not the retired Emerald+Sand', () => {
    const rendered = buildEmployeeWelcomeEmail({
      fullName: 'Maha Alqahtani',
      employeeId: 'ANH-002',
      email: 'maha@alnoor-tech.test',
      temporaryPassword: 'EmpPassword123!',
    });
    expect(rendered.html).toContain('#07162B');
    expect(rendered.html).toContain('#0284C7');
    expect(rendered.html).toContain('#F0F6FC');
    expect(rendered.html).not.toContain('#06231B');
    expect(rendered.html).not.toContain('#F7F3EA');
    expect(rendered.html).not.toContain('#059669');
  });

  it('renders self-service registration confirmation email with Sign In CTA', () => {
    const rendered = buildRegistrationConfirmationEmail({
      fullName: 'Nadia Salem',
      email: 'nadia@acme.sa',
      workspaceName: 'Acme Corp',
      loginUrl: 'https://app.hazir.online/workspace/login',
    });
    expect(rendered.subject).toContain('Acme Corp');
    expect(rendered.message).toContain('successfully registered on Hazir using nadia@acme.sa');
    expect(rendered.html).toContain('Sign In to Hazir');
    expect(rendered.html).toContain('https://app.hazir.online/workspace/login');
  });

  it('renders workspace invite email with temporary password and activation link', () => {
    const rendered = buildWorkspaceInviteEmail({
      recipientName: 'Talha Naseeb',
      email: 'talha@demo-retail.sa',
      workspaceName: 'Demo Retail Co',
      inviterName: 'Sara Alotaibi',
      roleLabel: 'Employee',
      jobTitle: 'Sales Associate',
      department: 'Sales',
      temporaryPassword: 'MqTempPass9!',
      inviteUrl: 'https://app.hazir.online/?invite=abc123456789',
      expiresInDays: 14,
    });
    expect(rendered.subject).toContain('Demo Retail Co');
    expect(rendered.message).toContain('MqTempPass9!');
    expect(rendered.message).toContain('https://app.hazir.online/?invite=abc123456789');
    expect(rendered.html).toContain('Talha Naseeb');
    expect(rendered.html).toContain('Sara Alotaibi');
    expect(rendered.html).toContain('MqTempPass9!');
    expect(rendered.html).toContain('Activate &amp; Set Password');
  });
});
