import { INestApplication } from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import request from 'supertest';
import { createTestApp } from './utils/test-app';
import { resetDatabase, testPrisma } from './utils/test-db';
import { createUser, TEST_PASSWORD } from './utils/fixtures';

/**
 * R3 (backend review M2): seat consumption must be atomic. Invite
 * acceptance previously consumed a seat with no check at all, and
 * employee creation checked-then-acted outside its transaction, so
 * concurrent consumptions could overshoot the purchased seat count.
 * Every consumption path now locks the workspace row inside the
 * consuming transaction and re-counts before inserting/activating:
 * exactly one racer wins the last seat, the loser gets the same
 * 403 PLAN_SEAT_LIMIT contract as the non-racing paths.
 */
describe('R3 — atomic seat consumption (R3-01..06)', () => {
  let app: INestApplication;
  let ownerToken: string;
  let workspaceId: string;
  let ownerMembershipId: string;
  let seq = 0;

  const unique = (label: string) => `${label}-${++seq}@r3.shiftly.sa`;

  beforeAll(async () => {
    app = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase();
    const ownerEmail = unique('owner');
    const reg = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        workspaceType: 'BUSINESS',
        workspaceName: `R3 Seats Co ${++seq}`,
        email: ownerEmail,
        password: 'ShiftlyTest123!',
        firstName: 'Owner',
        lastName: 'User',
      })
      .expect(201);
    const ownerLogin = await request(app.getHttpServer())
      .post('/api/auth/admin/login')
      .send({ email: ownerEmail, password: 'ShiftlyTest123!' })
      .expect(201);
    ownerToken = ownerLogin.body.accessToken;
    workspaceId = reg.body.workspace.id;
    // Owner occupies seat 1 of 2: exactly one seat left to race for.
    await testPrisma.subscription.update({
      where: { workspaceId },
      data: { seatsPurchased: 2 },
    });
    const ownerMembership = await testPrisma.membership.findFirst({
      where: { workspaceId, role: 'OWNER' },
    });
    ownerMembershipId = ownerMembership!.id;
  });

  afterAll(async () => {
    await app.close();
    await testPrisma.$disconnect();
  });

  /** Seed a pending invite directly (bypasses the creation-time early
   *  check, staging the overshoot scenario R3 must contain). */
  const seedInvite = async (email: string) => {
    const rawToken = randomBytes(24).toString('hex');
    await testPrisma.invite.create({
      data: {
        workspaceId,
        email,
        role: 'EMPLOYEE',
        tokenHash: createHash('sha256').update(rawToken).digest('hex'),
        expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
        invitedByMembershipId: ownerMembershipId,
      },
    });
    return rawToken;
  };

  const makeInvitee = async (email: string) => {
    await createUser(testPrisma, {
      email,
      employeeId: `EMP-R3-${++seq}`,
      role: 'EMPLOYEE',
    });
    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password: TEST_PASSWORD })
      .expect(201);
    return login.body.accessToken as string;
  };

  const accept = (token: string, inviteToken: string) =>
    request(app.getHttpServer())
      .post('/api/workspaces/invites/accept')
      .set('Authorization', `Bearer ${token}`)
      .send({ token: inviteToken });

  const createEmployee = (email: string) =>
    request(app.getHttpServer())
      .post('/api/employees')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        employeeId: `EMP-R3-NEW-${++seq}`,
        email,
        firstName: 'New',
        lastName: 'Hire',
        isSaudi: true,
        department: 'Engineering',
        jobTitle: 'Engineer',
        role: 'EMPLOYEE',
        basicSalarySar: 9000,
      });

  const activeCount = () =>
    testPrisma.membership.count({
      where: { workspaceId, status: 'ACTIVE' },
    });

  it('R3-01: two invite accepts racing for the last seat — exactly one succeeds', async () => {
    const emailA = unique('invitee-a');
    const emailB = unique('invitee-b');
    const [tokenA, tokenB] = [await seedInvite(emailA), await seedInvite(emailB)];
    const [authA, authB] = [await makeInvitee(emailA), await makeInvitee(emailB)];

    const results = await Promise.allSettled([
      accept(authA, tokenA),
      accept(authB, tokenB),
    ]);
    const statuses = results
      .map((r) => (r.status === 'fulfilled' ? r.value.status : 0))
      .sort();
    expect(statuses).toEqual([201, 403]);
    const loser = results.find(
      (r) => r.status === 'fulfilled' && r.value.status === 403,
    ) as PromiseFulfilledResult<any>;
    expect(loser.value.body.code).toBe('PLAN_SEAT_LIMIT');
    expect(await activeCount()).toBe(2);
  });

  it('R3-02: employee creation racing an invite accept — exactly one succeeds', async () => {
    const email = unique('invitee-race');
    const inviteToken = await seedInvite(email);
    const auth = await makeInvitee(email);

    const results = await Promise.allSettled([
      createEmployee(unique('hire-race')),
      accept(auth, inviteToken),
    ]);
    const statuses = results
      .map((r) => (r.status === 'fulfilled' ? r.value.status : 0))
      .sort();
    expect(statuses).toEqual([201, 403]);
    const loser = results.find(
      (r) => r.status === 'fulfilled' && r.value.status === 403,
    ) as PromiseFulfilledResult<any>;
    expect(loser.value.body.code).toBe('PLAN_SEAT_LIMIT');
    expect(await activeCount()).toBe(2);
  });

  it('R3-03: non-racing at-limit accept and create keep the existing 403 contract', async () => {
    await createEmployee(unique('hire-fill')).expect(201);
    expect(await activeCount()).toBe(2);

    const email = unique('invitee-late');
    const inviteToken = await seedInvite(email);
    const auth = await makeInvitee(email);
    const acceptRes = await accept(auth, inviteToken).expect(403);
    expect(acceptRes.body.code).toBe('PLAN_SEAT_LIMIT');

    const createRes = await createEmployee(unique('hire-late')).expect(403);
    expect(createRes.body.code).toBe('PLAN_SEAT_LIMIT');
    expect(createRes.body.message).toContain(
      'Workspace seat limit (2) reached',
    );
    expect(await activeCount()).toBe(2);
  });

  it('R3-04: under-limit accept and create are unchanged', async () => {
    await testPrisma.subscription.update({
      where: { workspaceId },
      data: { seatsPurchased: 3 },
    });
    const email = unique('invitee-ok');
    const inviteToken = await seedInvite(email);
    const auth = await makeInvitee(email);
    await accept(auth, inviteToken).expect(201);
    await createEmployee(unique('hire-ok')).expect(201);
    expect(await activeCount()).toBe(3);
  });

  it('R3-05: member reactivation respects the seat limit atomically', async () => {
    const first = await createEmployee(unique('hire-first')).expect(201);
    const firstMembership = await testPrisma.membership.findFirst({
      where: { workspaceId, userId: first.body.employee.id },
    });
    const patchMember = (membershipId: string, status: string) =>
      request(app.getHttpServer())
        .patch(`/api/workspaces/current/members/${membershipId}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ status });

    await patchMember(firstMembership!.id, 'SUSPENDED').expect(200);
    expect(await activeCount()).toBe(1);

    // Another hire takes the freed seat; reactivating the suspended
    // member would overshoot and must now be refused.
    const second = await createEmployee(unique('hire-second')).expect(201);
    expect(await activeCount()).toBe(2);
    const blocked = await patchMember(firstMembership!.id, 'ACTIVE').expect(403);
    expect(blocked.body.code).toBe('PLAN_SEAT_LIMIT');
    expect(await activeCount()).toBe(2);

    // Free a seat again and reactivation succeeds as before.
    const secondMembership = await testPrisma.membership.findFirst({
      where: { workspaceId, userId: second.body.employee.id },
    });
    await patchMember(secondMembership!.id, 'SUSPENDED').expect(200);
    await patchMember(firstMembership!.id, 'ACTIVE').expect(200);
    expect(await activeCount()).toBe(2);
  });

  it('R3-06: invite creation early check is unchanged', async () => {
    const invite = (email: string) =>
      request(app.getHttpServer())
        .post('/api/workspaces/current/invites')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ email, role: 'EMPLOYEE' });
    await invite(unique('pending-one')).expect(201);
    const blocked = await invite(unique('pending-two')).expect(403);
    expect(blocked.body.code).toBe('PLAN_SEAT_LIMIT');
  });
});
