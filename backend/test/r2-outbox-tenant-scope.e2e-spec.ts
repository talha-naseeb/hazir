import { INestApplication } from '@nestjs/common';
import { IntegrationProvider } from '@prisma/client';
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
 * R2 (backend review M1): the integrations outbox admin actions must be
 * tenant-scoped exactly like the outbox list/stats and the queue
 * controller's replay — a tenant HR admin may only retry their own
 * workspace's events, cross-tenant ids answer 404, retry-all only drains
 * the caller's workspace (bounded batch), and the platform operator keeps
 * platform-wide access.
 */
describe('R2 — integrations outbox retry tenant scoping (R2-01..06)', () => {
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

    // Same seam as the Phase C suite: delivery success is deterministic and
    // transport-independent; scoping is the contract under test.
    app.get(OutboxHandlerRegistry).register({
      providers: ['EMAIL'],
      deliver,
    } as any);
  });

  beforeEach(async () => {
    await resetDatabase();
    deliver.mockReset();
    deliver.mockResolvedValue('fake-message-id');

    // Tenant A = the fixture default workspace the HR admin's session binds
    // to. Tenant B = a second business with no members in this suite; its
    // events must be invisible/untouchable to tenant A's admin.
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
      email: 'hr.r2@shiftly.app',
      employeeId: 'EMP-R2HR',
      role: 'HR_ADMIN',
    });
    const operator = await createUser(testPrisma, {
      email: 'operator.r2@shiftly.app',
      employeeId: 'EMP-R2OP',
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
      eventType: 'R2_TEST',
      resourceId: 'resource-r2',
      payloadJson: { test: true, workspaceId },
    });

  const reload = (id: string) =>
    testPrisma.integrationOutboxEvent.findUnique({ where: { id } });

  it('R2-01: tenant admin retrying another workspace\'s event gets 404 and the event is untouched', async () => {
    const foreign = await enqueueFor(workspaceBId, 'EMAIL:R2:foreign');
    expect(foreign?.workspaceId).toBe(workspaceBId);

    await request(app.getHttpServer())
      .post(`/api/integrations/admin/outbox/${foreign!.id}/retry`)
      .set('Authorization', `Bearer ${hrToken}`)
      .expect(404);

    // Unknown ids answer identically — existence is never leaked.
    await request(app.getHttpServer())
      .post('/api/integrations/admin/outbox/00000000-0000-4000-8000-000000000000/retry')
      .set('Authorization', `Bearer ${hrToken}`)
      .expect(404);

    const after = await reload(foreign!.id);
    expect(after?.status).toBe('PENDING');
    expect(after?.attempts).toBe(0);
    expect(deliver).not.toHaveBeenCalled();
  });

  it('R2-02: tenant admin retrying their own workspace\'s event works', async () => {
    const own = await enqueueFor(workspaceAId, 'EMAIL:R2:own');
    expect(own?.workspaceId).toBe(workspaceAId);

    const res = await request(app.getHttpServer())
      .post(`/api/integrations/admin/outbox/${own!.id}/retry`)
      .set('Authorization', `Bearer ${hrToken}`)
      .expect(201);
    expect(res.body.status).toBe('DELIVERED');
    expect((await reload(own!.id))?.status).toBe('DELIVERED');
    expect(deliver).toHaveBeenCalledTimes(1);
  });

  it('R2-03: tenant retry-all drains only the caller\'s workspace', async () => {
    const own = await enqueueFor(workspaceAId, 'EMAIL:R2:all-own');
    const foreign = await enqueueFor(workspaceBId, 'EMAIL:R2:all-foreign');

    const res = await request(app.getHttpServer())
      .post('/api/integrations/admin/retry-all')
      .set('Authorization', `Bearer ${hrToken}`)
      .expect(201);
    expect(res.body.retriedCount).toBe(1);
    expect(res.body.deliveredCount).toBe(1);

    expect((await reload(own!.id))?.status).toBe('DELIVERED');
    const foreignAfter = await reload(foreign!.id);
    expect(foreignAfter?.status).toBe('PENDING');
    expect(foreignAfter?.attempts).toBe(0);
    expect(deliver).toHaveBeenCalledTimes(1);
  });

  it('R2-04: platform operator can retry any workspace\'s event', async () => {
    const foreign = await enqueueFor(workspaceBId, 'EMAIL:R2:operator-retry');

    const res = await request(app.getHttpServer())
      .post(`/api/integrations/admin/outbox/${foreign!.id}/retry`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .expect(201);
    expect(res.body.status).toBe('DELIVERED');
    expect((await reload(foreign!.id))?.status).toBe('DELIVERED');
  });

  it('R2-05: platform operator retry-all stays platform-wide', async () => {
    const a = await enqueueFor(workspaceAId, 'EMAIL:R2:operator-all-a');
    const b = await enqueueFor(workspaceBId, 'EMAIL:R2:operator-all-b');

    const res = await request(app.getHttpServer())
      .post('/api/integrations/admin/retry-all')
      .set('Authorization', `Bearer ${operatorToken}`)
      .expect(201);
    expect(res.body.retriedCount).toBe(2);
    expect(res.body.deliveredCount).toBe(2);
    expect((await reload(a!.id))?.status).toBe('DELIVERED');
    expect((await reload(b!.id))?.status).toBe('DELIVERED');
  });

  it('R2-06: retry-all is a bounded batch, not an unbounded scan', async () => {
    await queue.enqueueMany(
      Array.from({ length: 101 }, (_, index) => ({
        idempotencyKey: `EMAIL:R2:batch:${index}`,
        provider: 'EMAIL' as IntegrationProvider,
        eventType: 'R2_TEST',
        resourceId: `batch-${index}`,
        payloadJson: { index, workspaceId: workspaceAId },
      })),
    );

    const res = await request(app.getHttpServer())
      .post('/api/integrations/admin/retry-all')
      .set('Authorization', `Bearer ${hrToken}`)
      .expect(201);
    expect(res.body.retriedCount).toBe(100);
    expect(res.body.deliveredCount).toBe(100);

    const remaining = await testPrisma.integrationOutboxEvent.count({
      where: { workspaceId: workspaceAId, status: 'PENDING' },
    });
    expect(remaining).toBe(1);
  });
});
