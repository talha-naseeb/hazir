import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp } from './utils/test-app';
import { resetDatabase, testPrisma } from './utils/test-db';
import { createBranch, createUser, TEST_PASSWORD } from './utils/fixtures';

describe('Phase 13: Multi-Tenant Workspaces, Memberships, Invites & SSO (e2e)', () => {
  let app: INestApplication;
  let ownerUser: any;
  let platformAdmin: any;
  let teammateUser: any;
  let outsiderUser: any;
  let branchRiyadh: any;

  beforeAll(async () => {
    app = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase();
    branchRiyadh = await createBranch(testPrisma, 'Riyadh HQ');

    ownerUser = await createUser(testPrisma, {
      email: 'owner@macqhr.sa',
      employeeId: 'EMP-OWN1',
      role: 'SUPER_ADMIN',
      branchId: branchRiyadh.id,
    });

    platformAdmin = await createUser(testPrisma, {
      email: 'platform@shiftly.sa',
      employeeId: 'EMP-PLT1',
      role: 'SUPER_ADMIN',
      isPlatformAdmin: true,
      branchId: branchRiyadh.id,
    });

    teammateUser = await createUser(testPrisma, {
      email: 'teammate@acme.sa',
      employeeId: 'EMP-TM01',
      role: 'EMPLOYEE',
      branchId: branchRiyadh.id,
    });

    outsiderUser = await createUser(testPrisma, {
      email: 'outsider@otherco.sa',
      employeeId: 'EMP-OUT1',
      role: 'EMPLOYEE',
      branchId: branchRiyadh.id,
    });
  });

  afterAll(async () => {
    await app.close();
    await testPrisma.$disconnect();
  });

  async function loginAs(email: string) {
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password: TEST_PASSWORD })
      .expect(201);
    return res.body;
  }

  it('provisions default Macquires workspace on login', async () => {
    const loginBody = await loginAs(ownerUser.email);
    expect(loginBody.workspace.slug).toBe('macquires');
    expect(loginBody.membership.role).toBe('OWNER');
    expect(loginBody.entitlements.payroll).toBe(true);

    // R8: the legacy POST /workspaces/backfill migration endpoint was
    // removed (no client ever called it); it must stay gone even for the
    // platform operator.
    const platformLogin = await loginAs(platformAdmin.email);
    await request(app.getHttpServer())
      .post('/api/workspaces/backfill')
      .set('Authorization', `Bearer ${platformLogin.accessToken}`)
      .expect(404);
  });

  it('supports PERSONAL workspace signup, blocks invites on PERSONAL, and converts PERSONAL -> BUSINESS', async () => {
    const personalRes = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        email: 'solo@acme.sa',
        password: TEST_PASSWORD,
        firstName: 'Solo',
        lastName: 'Founder',
        workspaceType: 'PERSONAL',
        workspaceName: 'Teammate Solo Workspace',
        country: 'SA',
        timezone: 'Asia/Riyadh',
      })
      .expect(201);

    const personalId = personalRes.body.workspace.id;
    expect(personalRes.body.registered).toBe(true);
    expect(personalRes.body.accessToken).toBeUndefined();
    expect(personalRes.body.workspace.type).toBe('PERSONAL');

    const personalLogin = await loginAs('solo@acme.sa');
    expect(personalLogin.entitlements.maxSeats).toBe(1);
    const personalToken = personalLogin.accessToken as string;

    // Inviting on PERSONAL workspace is blocked with 403 PLAN_SEAT_LIMIT
    await request(app.getHttpServer())
      .post('/api/workspaces/current/invites')
      .set('Authorization', `Bearer ${personalToken}`)
      .send({ email: 'other@acme.sa' })
      .expect(403);

    // Convert PERSONAL -> BUSINESS
    const convertRes = await request(app.getHttpServer())
      .post(`/api/workspaces/${personalId}/convert-business`)
      .set('Authorization', `Bearer ${personalToken}`)
      .send({
        name: 'Acme Studio',
        planCode: 'BUSINESS_STARTER',
        seatsPurchased: 2,
      })
      .expect(201);

    expect(convertRes.body.workspace.type).toBe('BUSINESS');
    expect(convertRes.body.entitlements.maxSeats).toBe(2);

    // Now invite 1 teammate (fills 2nd of 2 seats), then 2nd invite is blocked by seat limit
    await request(app.getHttpServer())
      .post('/api/workspaces/current/invites')
      .set('Authorization', `Bearer ${personalToken}`)
      .send({ email: 'hire1@acme.sa', role: 'EMPLOYEE' })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/workspaces/current/invites')
      .set('Authorization', `Bearer ${personalToken}`)
      .send({ email: 'hire2@acme.sa', role: 'EMPLOYEE' })
      .expect(403);
  });

  it('enforces invite acceptance, cross-tenant isolation, role session invalidation (sv), and enforced SSO', async () => {
    const platformLogin = await loginAs(platformAdmin.email);
    const platformToken = platformLogin.accessToken as string;

    // Platform Admin provisions a separate BUSINESS_GROWTH workspace
    const bizRes = await request(app.getHttpServer())
      .post('/api/workspaces')
      .set('Authorization', `Bearer ${platformToken}`)
      .send({
        type: 'BUSINESS',
        name: 'Nova Labs',
        planCode: 'BUSINESS_GROWTH',
      })
      .expect(201);

    const novaWorkspaceId = bizRes.body.workspace.id;

    // Switch Platform Admin into Nova Labs
    const switchOwner = await request(app.getHttpServer())
      .post(`/api/workspaces/${novaWorkspaceId}/switch`)
      .set('Authorization', `Bearer ${platformToken}`)
      .expect(201);
    const novaOwnerToken = switchOwner.body.accessToken as string;

    // Owner invites teammateUser to Nova Labs
    const inviteRes = await request(app.getHttpServer())
      .post('/api/workspaces/current/invites')
      .set('Authorization', `Bearer ${novaOwnerToken}`)
      .send({
        email: teammateUser.email,
        role: 'MANAGER',
        jobTitle: 'Engineering Lead',
      })
      .expect(201);

    const inviteToken = inviteRes.body.inviteToken as string;

    // Cross-tenant isolation: outsider cannot switch into Nova Labs
    const outsiderLogin = await loginAs(outsiderUser.email);
    await request(app.getHttpServer())
      .post(`/api/workspaces/${novaWorkspaceId}/switch`)
      .set('Authorization', `Bearer ${outsiderLogin.accessToken}`)
      .expect(403);

    // Wrong email cannot accept teammate's invite
    await request(app.getHttpServer())
      .post('/api/workspaces/invites/accept')
      .set('Authorization', `Bearer ${outsiderLogin.accessToken}`)
      .send({ token: inviteToken })
      .expect(403);

    // Teammate accepts invite and switches into Nova Labs
    const teammateLogin = await loginAs(teammateUser.email);
    const acceptRes = await request(app.getHttpServer())
      .post('/api/workspaces/invites/accept')
      .set('Authorization', `Bearer ${teammateLogin.accessToken}`)
      .send({ token: inviteToken })
      .expect(201);

    const teammateMembershipId = acceptRes.body.membership.id;

    // Replay of single-use invite is rejected
    await request(app.getHttpServer())
      .post('/api/workspaces/invites/accept')
      .set('Authorization', `Bearer ${teammateLogin.accessToken}`)
      .send({ token: inviteToken })
      .expect(409);

    // Teammate switches into Nova Labs
    const teammateNovaSwitch = await request(app.getHttpServer())
      .post(`/api/workspaces/${novaWorkspaceId}/switch`)
      .set('Authorization', `Bearer ${teammateLogin.accessToken}`)
      .expect(201);
    const teammateNovaToken = teammateNovaSwitch.body.accessToken as string;

    // Owner promotes/changes teammate's role -> bumps sv and revokes teammate's active Nova session
    await request(app.getHttpServer())
      .patch(`/api/workspaces/current/members/${teammateMembershipId}`)
      .set('Authorization', `Bearer ${novaOwnerToken}`)
      .send({ role: 'EMPLOYEE' })
      .expect(200);

    // Old token for teammate in Nova Labs is immediately rejected (401)
    await request(app.getHttpServer())
      .get('/api/workspaces/current')
      .set('Authorization', `Bearer ${teammateNovaToken}`)
      .expect(401);

    // Give teammate an active session in their default workspace (Macquires) and pre-SSO reset credentials
    const preSsoSession = await loginAs(teammateUser.email);
    await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${preSsoSession.accessToken}`)
      .expect(200);

    const preSsoResetRes = await request(app.getHttpServer())
      .post('/api/auth/forgot-password')
      .send({ email: teammateUser.email })
      .expect(201);
    expect(preSsoResetRes.body.resetToken).toBeTruthy();
    expect(preSsoResetRes.body.resetCode).toMatch(/^\d{6}$/);

    // Owner configures enforced Microsoft SSO on Nova Labs
    await request(app.getHttpServer())
      .put('/api/workspaces/current/sso')
      .set('Authorization', `Bearer ${novaOwnerToken}`)
      .send({
        provider: 'MICROSOFT',
        domain: 'novalabs.sa',
        tenantId: 'tenant-nova-123',
        clientId: 'client-nova-123',
        clientSecret: 'super-secret-value-9999',
        enforced: true,
        autoProvision: true,
        defaultRole: 'EMPLOYEE',
        status: 'VERIFIED',
      })
      .expect(200);

    // Actor (novaOwnerToken) is NOT locked out and secrets are masked on read
    const ssoRead = await request(app.getHttpServer())
      .get('/api/workspaces/current/sso')
      .set('Authorization', `Bearer ${novaOwnerToken}`)
      .expect(200);
    expect(ssoRead.body.connection.clientSecretMasked).not.toContain('super-secret-value');
    expect(ssoRead.body.connection.clientSecretMasked).toContain('9999');

    // W1: All active sessions for affected non-actor members (even in other workspaces) are revoked
    await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${preSsoSession.accessToken}`)
      .expect(401);
    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .send({ refreshToken: preSsoSession.refreshToken })
      .expect(401);

    // W4: /auth/discover is domain-only, non-enumerating, and omits workspace id UUIDs
    const discoverNovaRes = await request(app.getHttpServer())
      .post('/api/auth/discover')
      .send({ email: 'someone@novalabs.sa' })
      .expect(201);
    expect(discoverNovaRes.body.passwordAllowed).toBe(false);
    expect(discoverNovaRes.body.workspaces).toEqual([
      {
        name: 'Nova Labs',
        type: 'BUSINESS',
        ssoRequired: true,
        provider: 'MICROSOFT',
      },
    ]);
    expect(discoverNovaRes.body.workspaces[0]).not.toHaveProperty('id');

    const discoverAcmeRes = await request(app.getHttpServer())
      .post('/api/auth/discover')
      .send({ email: teammateUser.email })
      .expect(201);
    expect(discoverAcmeRes.body).toEqual({
      passwordAllowed: true,
      workspaces: [],
    });

    // Password login for teammateUser is now blocked by enforced SSO (403)
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: teammateUser.email, password: TEST_PASSWORD })
      .expect(403);

    // W1: forgot-password, reset-password, reset-password-code, and change-password are blocked (403)
    await request(app.getHttpServer())
      .post('/api/auth/forgot-password')
      .send({ email: teammateUser.email })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/auth/forgot-password')
      .send({ email: 'unknown@acme.sa' })
      .expect(404);

    await request(app.getHttpServer())
      .post('/api/auth/reset-password')
      .send({ token: preSsoResetRes.body.resetToken, newPassword: 'NewPassword456!' })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/auth/reset-password-code')
      .send({ email: teammateUser.email, code: '000000', newPassword: 'NewPassword456!' })
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/auth/reset-password-code')
      .send({
        email: teammateUser.email,
        code: preSsoResetRes.body.resetCode,
        newPassword: 'NewPassword456!',
      })
      .expect(403);

    const unconsumedCode = await testPrisma.passwordResetCode.findUnique({
      where: { userId: teammateUser.id },
    });
    expect(unconsumedCode?.consumedAt).toBeNull();

    await request(app.getHttpServer())
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${novaOwnerToken}`)
      .send({ currentPassword: TEST_PASSWORD, newPassword: 'NewPassword456!' })
      .expect(403);
  });

  it('supports self-service account & BUSINESS workspace registration and scopes newly created employees', async () => {
    const regRes = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        email: 'founder@deserttech.sa',
        password: TEST_PASSWORD,
        firstName: 'Laila',
        lastName: 'Harbi',
        workspaceType: 'BUSINESS',
        workspaceName: 'Desert Tech',
      })
      .expect(201);

    expect(regRes.body.registered).toBe(true);
    expect(regRes.body.emailQueued).toBe(true);
    expect(regRes.body.accessToken).toBeUndefined();
    expect(regRes.body.workspace.slug).toBe('desert-tech');
    expect(regRes.body.workspace.type).toBe('BUSINESS');

    const founderLogin = await loginAs('founder@deserttech.sa');
    expect(founderLogin.membership.role).toBe('OWNER');
    expect(founderLogin.accessToken).toBeTruthy();

    // Registering same email again returns 409 Conflict
    await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        email: 'founder@deserttech.sa',
        password: TEST_PASSWORD,
        firstName: 'Laila',
        lastName: 'Harbi',
      })
      .expect(409);

    // Owner creates an employee inside Desert Tech -> automatically gets an active Membership in Desert Tech
    const empRes = await request(app.getHttpServer())
      .post('/api/employees')
      .set('Authorization', `Bearer ${founderLogin.accessToken}`)
      .send({
        employeeId: 'EMP-DT01',
        email: 'dev@deserttech.sa',
        firstName: 'Omar',
        lastName: 'Zaid',
        role: 'EMPLOYEE',
        jobTitle: 'Backend Engineer',
        department: 'Engineering',
        isSaudi: true,
        basicSalarySar: 12000,
      })
      .expect(201);

    const membersRes = await request(app.getHttpServer())
      .get('/api/workspaces/current/members')
      .set('Authorization', `Bearer ${founderLogin.accessToken}`)
      .expect(200);

    expect(membersRes.body.some((m: any) => m.userId === empRes.body.employee.id)).toBe(true);
  });
});
