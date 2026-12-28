import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { OutboxHandlerRegistry } from '../src/modules/queue/outbox-handler';
import { OutboxQueueService } from '../src/modules/queue/outbox-queue.service';
import { createTestApp } from './utils/test-app';
import { resetDatabase, testPrisma } from './utils/test-db';
import {
  createUser,
  ensureDefaultWorkspace,
  TEST_PASSWORD,
} from './utils/fixtures';

/**
 * R4–R8 quick bundle (backend review M3/M4/L1/L4–L8), HTTP-level proofs:
 * R6 DTOs reject invalid bodies on the two formerly inline-typed endpoints
 * while valid payloads keep working; R8b queue drain is tenant-scoped like
 * R2's retry-all; R8c offline-sync has an explicit 500-item batch cap.
 * (R4 paging and R5 timeouts are unit-proven in their service specs; R8a
 * backfill removal is asserted in phase13/phase14.)
 */
describe('R4–R8 bundle — DTO validation, drain scoping, offline cap', () => {
  let app: INestApplication;
  let queue: OutboxQueueService;
  let deliver: jest.Mock;
  let workspaceAId: string;
  let workspaceBId: string;
  let hrToken: string;
  let operatorToken: string;

  beforeAll(async () => {
    app = await createTestApp();
    queue = app.get(OutboxQueueService);
    deliver = jest.fn().mockResolvedValue('fake-message-id');
    app.get(OutboxHandlerRegistry).register({
      providers: ['EMAIL'],
      deliver,
    } as any);
  });

  beforeEach(async () => {
    await resetDatabase();
    deliver.mockReset();
    deliver.mockResolvedValue('fake-message-id');

    workspaceAId = (await ensureDefaultWorkspace(testPrisma)).id;
    const workspaceB = await testPrisma.workspace.create({
      data: {
        type: 'BUSINESS',
        name: 'Tenant B Co',
        slug: 'tenant-b-co',
        country: 'SA',
        timezone: 'Asia/Riyadh',
        currency: 'SAR',
        planCode: 'BUSINESS_GROWTH',
        status: 'ACTIVE',
        subscription: {
          create: { provider: 'INTERNAL', seatsPurchased: 50, status: 'ACTIVE' },
        },
      },
    });
    workspaceBId = workspaceB.id;

    const hr = await createUser(testPrisma, {
      email: 'hr.bundle@shiftly.app',
      employeeId: 'EMP-BHR',
      role: 'HR_ADMIN',
    });
    const operator = await createUser(testPrisma, {
      email: 'operator.bundle@shiftly.app',
      employeeId: 'EMP-BOP',
      role: 'SUPER_ADMIN',
      isPlatformAdmin: true,
    });
    const login = (email: string) =>
      request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email, password: TEST_PASSWORD })
        .expect(201);
    hrToken = (await login(hr.email)).body.accessToken;
    operatorToken = (await login(operator.email)).body.accessToken;
  });

  afterAll(async () => {
    await app.close();
    await testPrisma.$disconnect();
  });

  const enqueueFor = (workspaceId: string, key: string) =>
    queue.enqueue({
      idempotencyKey: key,
      provider: 'EMAIL',
      eventType: 'BUNDLE_TEST',
      resourceId: 'resource-bundle',
      payloadJson: { test: true, workspaceId },
    });

  const reload = (id: string) =>
    testPrisma.integrationOutboxEvent.findUnique({ where: { id } });

  it('R6-01: POST /payroll/runs rejects wrong types and unknown fields, accepts the valid body', async () => {
    await request(app.getHttpServer())
      .post('/api/payroll/runs')
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ period: 202612 })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/payroll/runs')
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ period: '2026-12', bogusField: true })
      .expect(400);

    // Bad period format keeps the service's existing 400 contract.
    await request(app.getHttpServer())
      .post('/api/payroll/runs')
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ period: 'Dec 2026' })
      .expect(400);

    const ok = await request(app.getHttpServer())
      .post('/api/payroll/runs')
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ period: '2026-12' })
      .expect(201);
    expect(ok.body.period).toBe('2026-12');
  });

  it('R6-02: PATCH /integrations/admin/configs/:provider rejects wrong types and unknown fields, accepts valid patches incl. null-clear', async () => {
    await request(app.getHttpServer())
      .patch('/api/integrations/admin/configs/TEAMS')
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ enabled: 'yes' })
      .expect(400);

    await request(app.getHttpServer())
      .patch('/api/integrations/admin/configs/TEAMS')
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ enabled: true, bogusField: 1 })
      .expect(400);

    await request(app.getHttpServer())
      .patch('/api/integrations/admin/configs/TEAMS')
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ enabled: true })
      .expect(200);

    await request(app.getHttpServer())
      .patch('/api/integrations/admin/configs/TEAMS')
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ webhookUrl: null, tenantId: null })
      .expect(200);
  });

  it('R8b-01: tenant drain delivers only the caller workspace; operator drain stays platform-wide', async () => {
    const own = await enqueueFor(workspaceAId, 'EMAIL:BUNDLE:drain-own');
    const foreign = await enqueueFor(workspaceBId, 'EMAIL:BUNDLE:drain-foreign');

    const res = await request(app.getHttpServer())
      .post('/api/queue/drain')
      .set('Authorization', `Bearer ${hrToken}`)
      .expect(201);
    expect(res.body.claimed).toBe(1);
    expect(res.body.delivered).toBe(1);
    expect((await reload(own!.id))?.status).toBe('DELIVERED');
    const foreignAfter = await reload(foreign!.id);
    expect(foreignAfter?.status).toBe('PENDING');
    expect(foreignAfter?.attempts).toBe(0);
    expect(deliver).toHaveBeenCalledTimes(1);

    const opRes = await request(app.getHttpServer())
      .post('/api/queue/drain')
      .set('Authorization', `Bearer ${operatorToken}`)
      .expect(201);
    expect(opRes.body.delivered).toBe(1);
    expect((await reload(foreign!.id))?.status).toBe('DELIVERED');
  });

  it('R8c-01: offline-sync over the 500-item cap is a clear 400; at the cap it passes validation', async () => {
    const item = (n: number) => ({
      queueId: `q-${n}`,
      type: 'CHECK_IN',
      latitude: 24.7,
      longitude: 46.6,
      accuracyMeters: 10,
      clientTimestamp: '2026-12-28T08:00:00.000Z',
      branchId: 'branch-1',
    });

    const over = await request(app.getHttpServer())
      .post('/api/attendance/offline-sync')
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ punches: Array.from({ length: 501 }, (_, i) => item(i)) })
      .expect(400);
    expect(JSON.stringify(over.body)).toContain('500');

    // Exactly at the cap: validation passes and each item is reported back
    // individually (rejected here — no enrolled device/signature — which is
    // the normal per-item contract, not a batch failure).
    const atCap = await request(app.getHttpServer())
      .post('/api/attendance/offline-sync')
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ punches: Array.from({ length: 500 }, (_, i) => item(i)) })
      .expect(201);
    expect(atCap.body.accepted + atCap.body.rejected).toBe(500);
  }, 60_000);
});
