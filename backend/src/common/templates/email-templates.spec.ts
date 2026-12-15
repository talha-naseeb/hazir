import {
  buildClientAdminWelcomeEmail,
  buildEmployeeWelcomeEmail,
  buildPasswordResetEmail,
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
      expiresInMinutes: 15,
    });
    expect(reset.html).toContain('reset-jwt-token');
    expect(reset.html).toContain('15 minutes');
  });
});
