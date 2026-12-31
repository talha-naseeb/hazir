import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp } from './utils/test-app';
import { resetDatabase, testPrisma } from './utils/test-db';
import {
  createBranch,
  createUser,
  ensureDefaultWorkspace,
  TEST_PASSWORD,
} from './utils/fixtures';

/**
 * Regression suite for the 2027-01-01 senior-QA bug hunt (Critical + High).
 * C1 salary overexposure, H1 privilege escalation, H2 branch-delete guard,
 * H3 claim stage skip, H4 leave stage falsification, H5 salary bounds,
 * H6 duplicate branch 409, H7 payroll-adjustment bounds.
 */
describe('QA Critical+High 2027-01-01 (e2e)', () => {
  let app: INestApplication;
  let workspace: any;
  let branch: any;
  let owner: any;
  let hr: any;
  let manager: any;
  let employee: any;
  let ownerToken: string;
  let hrToken: string;
  let managerToken: string;
  let employeeToken: string;

  const login = async (email: string, admin = false) => {
    const res = await request(app.getHttpServer())
      .post(admin ? '/api/auth/admin/login' : '/api/auth/login')
      .send({ email, password: TEST_PASSWORD })
      .expect(201);
    return res.body.accessToken as string;
  };

  beforeAll(async () => {
    app = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase();
    workspace = await ensureDefaultWorkspace(testPrisma);
    branch = await createBranch(testPrisma, 'Riyadh HQ');
    owner = await createUser(testPrisma, {
      email: 'owner@qa.sa',
      employeeId: 'QA-OWNER',
      role: 'SUPER_ADMIN',
      branchId: branch.id,
      basicSalarySar: 40000,
    });
    hr = await createUser(testPrisma, {
      email: 'hr@qa.sa',
      employeeId: 'QA-HR',
      role: 'HR_ADMIN',
      branchId: branch.id,
      basicSalarySar: 28000,
    });
    manager = await createUser(testPrisma, {
      email: 'mgr@qa.sa',
      employeeId: 'QA-MGR',
      role: 'MANAGER',
      branchId: branch.id,
      managerId: hr.id,
    });
    employee = await createUser(testPrisma, {
      email: 'emp@qa.sa',
      employeeId: 'QA-EMP',
      role: 'EMPLOYEE',
      branchId: branch.id,
      managerId: manager.id,
      basicSalarySar: 12000,
    });
    ownerToken = await login('owner@qa.sa', true);
    hrToken = await login('hr@qa.sa', true);
    managerToken = await login('mgr@qa.sa');
    employeeToken = await login('emp@qa.sa');
  });

  afterAll(async () => {
    await app.close();
    await testPrisma.$disconnect();
  });

  it('C1: employee/manager member list strips other members salary, keeps own', async () => {
    for (const [token, selfId] of [
      [employeeToken, employee.id],
      [managerToken, manager.id],
    ] as const) {
      const res = await request(app.getHttpServer())
        .get('/api/workspaces/current/members')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.body.length).toBeGreaterThanOrEqual(4);
      for (const member of res.body) {
        if (member.userId === selfId) {
          expect(member.basicSalarySar).toBeDefined();
        } else {
          expect(member.basicSalarySar).toBeUndefined();
          expect(member.housingAllowanceSar).toBeUndefined();
          expect(member.transportAllowanceSar).toBeUndefined();
        }
      }
    }
    // HR/Owner still see salary fields (admin console needs them).
    const hrRes = await request(app.getHttpServer())
      .get('/api/workspaces/current/members')
      .set('Authorization', `Bearer ${hrToken}`)
      .expect(200);
    expect(hrRes.body.every((m: any) => m.basicSalarySar !== undefined)).toBe(true);
  });

  it('C1: employees list and colleague profile expose no salary/PII to employees', async () => {
    const list = await request(app.getHttpServer())
      .get('/api/employees')
      .set('Authorization', `Bearer ${employeeToken}`)
      .expect(200);
    for (const item of list.body) {
      expect(item.basicSalarySar).toBeUndefined();
      expect(item.nationalId).toBeUndefined();
      expect(item.iqamaNumber).toBeUndefined();
      expect(item.iban).toBeUndefined();
    }
    const profile = await request(app.getHttpServer())
      .get(`/api/employees/${owner.id}`)
      .set('Authorization', `Bearer ${employeeToken}`)
      .expect(200);
    expect(profile.body.basicSalarySar).toBeUndefined();
    expect(profile.body.nationalId).toBeUndefined();
    expect(profile.body.passwordHash).toBeUndefined();
  });

  const employeePayload = (overrides: Record<string, unknown> = {}) => ({
    employeeId: 'QA-NEW-1',
    email: 'new1@qa.sa',
    firstName: 'New',
    lastName: 'Person',
    isSaudi: true,
    department: 'Operations',
    jobTitle: 'Specialist',
    role: 'EMPLOYEE',
    basicSalarySar: 9000,
    ...overrides,
  });

  it('H1: SUPER_ADMIN can never be granted via employee create (HR or Owner)', async () => {
    for (const token of [hrToken, ownerToken]) {
      await request(app.getHttpServer())
        .post('/api/employees')
        .set('Authorization', `Bearer ${token}`)
        .send(employeePayload({ role: 'SUPER_ADMIN' }))
        .expect(403);
    }
    expect(
      await testPrisma.user.findUnique({ where: { email: 'new1@qa.sa' } }),
    ).toBeNull();
  });

  it('H1: HR cannot create HR_ADMIN; Owner can', async () => {
    await request(app.getHttpServer())
      .post('/api/employees')
      .set('Authorization', `Bearer ${hrToken}`)
      .send(employeePayload({ role: 'HR_ADMIN' }))
      .expect(403);
    await request(app.getHttpServer())
      .post('/api/employees')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send(employeePayload({ role: 'HR_ADMIN' }))
      .expect(201);
  });

  it('H1: HR cannot invite OWNER/HR_ADMIN nor promote a member to OWNER', async () => {
    for (const role of ['OWNER', 'HR_ADMIN']) {
      await request(app.getHttpServer())
        .post('/api/workspaces/current/invites')
        .set('Authorization', `Bearer ${hrToken}`)
        .send({ email: `invite-${role.toLowerCase()}@qa.sa`, role })
        .expect(403);
    }
    const membership = await testPrisma.membership.findFirstOrThrow({
      where: { workspaceId: workspace.id, userId: employee.id },
    });
    await request(app.getHttpServer())
      .patch(`/api/workspaces/current/members/${membership.id}`)
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ role: 'OWNER' })
      .expect(403);
    const after = await testPrisma.membership.findUniqueOrThrow({
      where: { id: membership.id },
    });
    expect(after.role).toBe('EMPLOYEE');
  });

  it('H1: employment ROLE change cannot grant SUPER_ADMIN or (for HR) HR_ADMIN', async () => {
    const change = (role: string) => ({
      type: 'ROLE',
      effectiveDate: '2027-01-01',
      reason: 'QA regression check',
      role,
    });
    await request(app.getHttpServer())
      .post(`/api/employees/${employee.id}/changes`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send(change('SUPER_ADMIN'))
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/employees/${employee.id}/changes`)
      .set('Authorization', `Bearer ${hrToken}`)
      .send(change('HR_ADMIN'))
      .expect(403);
  });

  it('H2: deleting a branch with assigned staff is 409 with the staff count', async () => {
    const res = await request(app.getHttpServer())
      .delete(`/api/branches/${branch.id}`)
      .set('Authorization', `Bearer ${hrToken}`)
      .expect(409);
    expect(JSON.stringify(res.body)).toMatch(/4/);
    // Nobody was unassigned and the branch still exists.
    expect(
      await testPrisma.user.count({ where: { branchId: branch.id } }),
    ).toBe(4);
    expect(
      await testPrisma.branch.findUnique({ where: { id: branch.id } }),
    ).not.toBeNull();
  });

  it('H2: deleting an empty branch still succeeds', async () => {
    const empty = await createBranch(testPrisma, 'Empty Branch');
    await request(app.getHttpServer())
      .delete(`/api/branches/${empty.id}`)
      .set('Authorization', `Bearer ${hrToken}`)
      .expect(200);
  });

  it('H6: duplicate branch name or code is 409, not 500', async () => {
    const payload = {
      name: 'Riyadh HQ',
      code: 'NEW-CODE',
      city: 'Riyadh',
      latitude: 24.7,
      longitude: 46.6,
    };
    await request(app.getHttpServer())
      .post('/api/branches')
      .set('Authorization', `Bearer ${hrToken}`)
      .send(payload)
      .expect(409);
    await testPrisma.branch.update({
      where: { id: branch.id },
      data: { code: 'RUH-HQ' },
    });
    await request(app.getHttpServer())
      .post('/api/branches')
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ ...payload, name: 'Other Branch', code: 'RUH-HQ' })
      .expect(409);
  });

  const makeClaim = () =>
    testPrisma.reimbursementClaim.create({
      data: {
        workspaceId: workspace.id,
        userId: employee.id,
        category: 'PETROL',
        period: '2027-01',
        amountHalalas: 10000,
        description: 'QA claim',
        receiptUrl: 'https://files.example.sa/receipt.pdf',
        status: 'PENDING_MANAGER',
        stage: 'STAGE_1_MANAGER',
      },
    });

  it('H3: HR cannot skip claim Stage 1 without explicit override', async () => {
    const claim = await makeClaim();
    await request(app.getHttpServer())
      .patch(`/api/claims/${claim.id}/decision`)
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ decision: 'APPROVED' })
      .expect(409);
    const after = await testPrisma.reimbursementClaim.findUniqueOrThrow({
      where: { id: claim.id },
    });
    expect(after.status).toBe('PENDING_MANAGER');
    expect(after.managerReviewedById).toBeNull();
    expect(after.hrReviewedById).toBeNull();
  });

  it('H3: HR claim override approves and records HR (not manager) as reviewer', async () => {
    const claim = await makeClaim();
    const res = await request(app.getHttpServer())
      .patch(`/api/claims/${claim.id}/decision`)
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ decision: 'APPROVED', isHrOverride: true })
      .expect(200);
    expect(res.body.status).toBe('APPROVED');
    const after = await testPrisma.reimbursementClaim.findUniqueOrThrow({
      where: { id: claim.id },
    });
    expect(after.hrReviewedById).toBe(hr.id);
    expect(after.managerReviewedById).toBeNull();
  });

  const makeLeave = () =>
    testPrisma.leaveRequest.create({
      data: {
        workspaceId: workspace.id,
        userId: employee.id,
        type: 'ANNUAL',
        startDate: new Date('2027-02-01T00:00:00Z'),
        endDate: new Date('2027-02-02T00:00:00Z'),
        daysCount: 2,
        status: 'PENDING_MANAGER',
        stage: 'STAGE_1_MANAGER',
      },
    });

  it('H4: HR approving leave Stage 1 without override is rejected, not falsified', async () => {
    const leave = await makeLeave();
    await request(app.getHttpServer())
      .patch(`/api/leaves/${leave.id}/decision`)
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ decision: 'APPROVED' })
      .expect(409);
    const after = await testPrisma.leaveRequest.findUniqueOrThrow({
      where: { id: leave.id },
    });
    expect(after.status).toBe('PENDING_MANAGER');
    expect(after.managerReviewedById).toBeNull();
  });

  it('H4: manager Stage 1 then HR Stage 2 records each reviewer truthfully', async () => {
    const leave = await makeLeave();
    await request(app.getHttpServer())
      .patch(`/api/leaves/${leave.id}/decision`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ decision: 'APPROVED' })
      .expect(200);
    let after = await testPrisma.leaveRequest.findUniqueOrThrow({
      where: { id: leave.id },
    });
    expect(after.status).toBe('PENDING_HR');
    expect(after.managerReviewedById).toBe(manager.id);
    await request(app.getHttpServer())
      .patch(`/api/leaves/${leave.id}/decision`)
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ decision: 'APPROVED' })
      .expect(200);
    after = await testPrisma.leaveRequest.findUniqueOrThrow({
      where: { id: leave.id },
    });
    expect(after.status).toBe('APPROVED');
    expect(after.hrReviewedById).toBe(hr.id);
    expect(after.managerReviewedById).toBe(manager.id);
  });

  it('H4: HR leave override records HR reviewer and leaves manager fields empty', async () => {
    const leave = await makeLeave();
    await request(app.getHttpServer())
      .patch(`/api/leaves/${leave.id}/decision`)
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ decision: 'APPROVED', isHrOverride: true })
      .expect(200);
    const after = await testPrisma.leaveRequest.findUniqueOrThrow({
      where: { id: leave.id },
    });
    expect(after.status).toBe('APPROVED');
    expect(after.hrReviewedById).toBe(hr.id);
    expect(after.managerReviewedById).toBeNull();
  });

  it('H5: negative, zero and absurd salaries are rejected on create', async () => {
    const bad: Array<Record<string, unknown>> = [
      { basicSalarySar: -5000 },
      { basicSalarySar: 0 },
      { basicSalarySar: 999999999999 },
      { basicSalarySar: 9000, housingAllowanceSar: -100 },
      { basicSalarySar: 9000, transportAllowanceSar: 999999999 },
    ];
    for (const [index, overrides] of bad.entries()) {
      await request(app.getHttpServer())
        .post('/api/employees')
        .set('Authorization', `Bearer ${hrToken}`)
        .send(
          employeePayload({
            employeeId: `QA-BAD-${index}`,
            email: `bad${index}@qa.sa`,
            ...overrides,
          }),
        )
        .expect(400);
    }
  });

  it('H5: salary employment change enforces the same bounds', async () => {
    await request(app.getHttpServer())
      .post(`/api/employees/${employee.id}/changes`)
      .set('Authorization', `Bearer ${hrToken}`)
      .send({
        type: 'SALARY',
        effectiveDate: '2027-01-01',
        reason: 'QA regression check',
        basicSalarySar: -1,
      })
      .expect(400);
    await request(app.getHttpServer())
      .post(`/api/employees/${employee.id}/changes`)
      .set('Authorization', `Bearer ${hrToken}`)
      .send({
        type: 'SALARY',
        effectiveDate: '2027-01-01',
        reason: 'QA regression check',
        basicSalarySar: 0,
      })
      .expect(400);
  });

  it('H7: zero and payroll-wiping adjustments are rejected, sane ones pass', async () => {
    const adjustment = (amountSar: number) => ({
      userId: employee.id,
      period: '2027-01',
      amountSar,
      reason: 'QA regression adjustment',
    });
    await request(app.getHttpServer())
      .post('/api/payroll/adjustments')
      .set('Authorization', `Bearer ${hrToken}`)
      .send(adjustment(0))
      .expect(400);
    await request(app.getHttpServer())
      .post('/api/payroll/adjustments')
      .set('Authorization', `Bearer ${hrToken}`)
      .send(adjustment(-999999))
      .expect(400);
    await request(app.getHttpServer())
      .post('/api/payroll/adjustments')
      .set('Authorization', `Bearer ${hrToken}`)
      .send(adjustment(999999))
      .expect(400);
    await request(app.getHttpServer())
      .post('/api/payroll/adjustments')
      .set('Authorization', `Bearer ${hrToken}`)
      .send(adjustment(-500))
      .expect(201);
  });
});
