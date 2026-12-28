import { ConfigService } from '@nestjs/config';
import { OutboxQueueService } from './outbox-queue.service';

describe('OutboxQueueService', () => {
  const prisma = {
    integrationOutboxEvent: {
      findUnique: jest.fn(),
      create: jest.fn(),
      createMany: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
  };
  const config = { get: jest.fn() };
  let service: OutboxQueueService;

  beforeEach(() => {
    jest.resetAllMocks();
    service = new OutboxQueueService(prisma as any, config as unknown as ConfigService);
  });

  it('uses exponential backoff capped at six hours', () => {
    expect(service.backoffMs(1, 1000)).toBe(1000);
    expect(service.backoffMs(2, 1000)).toBe(2000);
    expect(service.backoffMs(3, 1000)).toBe(4000);
    expect(service.backoffMs(99, 30000)).toBe(6 * 60 * 60 * 1000);
  });

  it('falls back to safe queue defaults when config is absent', () => {
    config.get.mockReturnValue(undefined);
    expect(service.settings()).toEqual({
      pollIntervalMs: 5000,
      batchSize: 25,
      maxAttempts: 5,
      backoffBaseMs: 30000,
      staleLockMs: 300000,
    });
  });

  it('does not touch the database for an empty batch', async () => {
    await expect(service.enqueueMany([])).resolves.toBe(0);
    expect(prisma.integrationOutboxEvent.createMany).not.toHaveBeenCalled();
  });

  it('R1: enqueue writes through the caller transaction client, not the root client', async () => {
    const tx = {
      integrationOutboxEvent: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce({ id: 'job-tx', status: 'PENDING' }),
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn(),
      },
    };

    const row = await service.enqueue(
      {
        idempotencyKey: 'EMAIL:R1:tx',
        provider: 'EMAIL',
        eventType: 'R1_TEST',
        resourceId: 'resource-1',
        payloadJson: { test: true },
      },
      tx as any,
    );

    expect(row?.id).toBe('job-tx');
    expect(tx.integrationOutboxEvent.createMany).toHaveBeenCalledWith(
      expect.objectContaining({ skipDuplicates: true }),
    );
    expect(prisma.integrationOutboxEvent.createMany).not.toHaveBeenCalled();
    expect(prisma.integrationOutboxEvent.findUnique).not.toHaveBeenCalled();
  });

  it('R1: duplicate key inside a transaction is tolerated without a unique-violation throw', async () => {
    // createMany count 0 = ON CONFLICT DO NOTHING absorbed the duplicate;
    // the surrounding transaction stays usable (no poisoned-tx error).
    const existing = { id: 'job-dup', status: 'PENDING' };
    const tx = {
      integrationOutboxEvent: {
        findUnique: jest.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(existing),
        createMany: jest.fn().mockResolvedValue({ count: 0 }),
        update: jest.fn(),
      },
    };

    await expect(
      service.enqueue(
        {
          idempotencyKey: 'EMAIL:R1:dup',
          provider: 'EMAIL',
          eventType: 'R1_TEST',
          resourceId: 'resource-1',
          payloadJson: { test: true },
        },
        tx as any,
      ),
    ).resolves.toBe(existing);
  });

  it('never steals a row another worker is already running', async () => {
    const running = { id: 'job-1', status: 'RUNNING' };
    prisma.integrationOutboxEvent.findUnique.mockResolvedValue(running);

    await expect(service.requeue('job-1')).resolves.toBe(running);
    expect(prisma.integrationOutboxEvent.update).not.toHaveBeenCalled();
  });
});
