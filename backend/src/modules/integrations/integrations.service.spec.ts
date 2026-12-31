import { IntegrationsController } from './integrations.controller';
import { IntegrationsService } from './integrations.service';

/**
 * Phase D: the admin outbox list/stats are workspace-scoped. The platform
 * operator (workspaceId === undefined) keeps the platform-wide view; a
 * workspace admin only ever sees their own workspace's rows; a caller with
 * no workspace context fails closed.
 */
describe('IntegrationsService outbox workspace scoping (Phase D)', () => {
  function buildService() {
    const prisma = {
      integrationConfig: {
        findFirst: jest.fn().mockImplementation(({ where }) =>
          Promise.resolve({
            id: `cfg-${where.provider}`,
            provider: where.provider,
            workspaceId: where.workspaceId ?? null,
            enabled: where.provider !== 'ENTRA_SSO',
            simulateFailure: false,
          }),
        ),
        create: jest.fn(),
      },
      integrationOutboxEvent: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
    };
    const queue = {
      stats: jest
        .fn()
        .mockResolvedValue({ pending: 9, running: 1, delivered: 40, failed: 2, dead: 1 }),
    };
    const worker = {};
    const config = { get: jest.fn() };
    const service = new IntegrationsService(
      prisma as any,
      queue as any,
      worker as any,
      config as any,
    );
    return { prisma, queue, service };
  }

  it('R5: bounds the email webhook fetch with an abort signal; a timeout rejects for outbox retry', async () => {
    const prisma = { integrationOutboxEvent: { findMany: jest.fn(), count: jest.fn() } };
    const config = {
      get: jest.fn().mockReturnValue({
        webhookUrl: 'https://mailer.example.test/hook',
        from: 'noreply@shiftly.app',
      }),
    };
    const service = new IntegrationsService(
      prisma as any,
      {} as any,
      {} as any,
      config as any,
    );
    const timeoutError = new Error('The operation timed out');
    timeoutError.name = 'TimeoutError';
    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockRejectedValueOnce(timeoutError);

    try {
      await expect(
        (service as any).sendEmail(
          { eventType: 'EMPLOYEE_WELCOME_EMAIL', resourceId: 'emp-1' },
          { to: 'emp@clientco.sa', subject: 'Welcome' },
        ),
      ).rejects.toThrow('timed out');
      const init = fetchSpy.mock.calls[0][1] as RequestInit;
      expect(init.signal).toBeInstanceOf(AbortSignal);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  function buildEmailService(emailConfig: Record<string, unknown>) {
    const prisma = {
      integrationOutboxEvent: { findMany: jest.fn(), count: jest.fn() },
    };
    const config = { get: jest.fn().mockReturnValue(emailConfig) };
    return new IntegrationsService(
      prisma as any,
      {} as any,
      {} as any,
      config as any,
    );
  }

  it('Resend mode: Bearer auth + Resend-shaped body when EMAIL_API_KEY is set', async () => {
    const service = buildEmailService({
      webhookUrl: 'https://api.resend.com/emails',
      apiKey: 're_test_placeholder',
      from: 'onboarding@resend.dev',
    });
    const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ id: 're_123' }),
    } as any);

    try {
      const id = await (service as any).sendEmail(
        { eventType: 'CLIENT_ADMIN_WELCOME_EMAIL', resourceId: 'owner-1' },
        {
          to: 'owner@clientco.sa',
          subject: 'Welcome to Hazir',
          message: 'Plain text body',
          html: '<p>HTML body</p>',
          employeeId: 'emp-9',
        },
      );
      expect(id).toBe('re_123');
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('https://api.resend.com/emails');
      expect(init.headers).toEqual({
        'Content-Type': 'application/json',
        Authorization: 'Bearer re_test_placeholder',
      });
      expect(JSON.parse(init.body as string)).toEqual({
        from: 'onboarding@resend.dev',
        to: 'owner@clientco.sa',
        subject: 'Welcome to Hazir',
        text: 'Plain text body',
        html: '<p>HTML body</p>',
      });
      expect(init.signal).toBeInstanceOf(AbortSignal);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('Resend mode: omits html and falls back to eventType subject', async () => {
    const service = buildEmailService({
      webhookUrl: 'https://api.resend.com/emails',
      apiKey: 're_test_placeholder',
      from: 'onboarding@resend.dev',
    });
    const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ id: 're_456' }),
    } as any);

    try {
      await (service as any).sendEmail(
        { eventType: 'HR_DOCUMENT_REQUEST_EMAIL', resourceId: 'emp-2' },
        { to: 'emp@clientco.sa', message: 'Please upload your Iqama.' },
      );
      const init = fetchSpy.mock.calls[0][1] as RequestInit;
      const sent = JSON.parse(init.body as string);
      expect(sent).toEqual({
        from: 'onboarding@resend.dev',
        to: 'emp@clientco.sa',
        subject: 'HR_DOCUMENT_REQUEST_EMAIL',
        text: 'Please upload your Iqama.',
      });
      expect(sent).not.toHaveProperty('html');
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('Resend mode: refuses to send without a recipient, fetch never called', async () => {
    const service = buildEmailService({
      webhookUrl: 'https://api.resend.com/emails',
      apiKey: 're_test_placeholder',
      from: 'onboarding@resend.dev',
    });
    const fetchSpy = jest.spyOn(global, 'fetch');

    try {
      await expect(
        (service as any).sendEmail(
          { eventType: 'EMPLOYEE_PASSWORD_RESET_EMAIL', resourceId: 'emp-3' },
          { subject: 'Reset', message: 'Temporary password: x' },
        ),
      ).rejects.toThrow(/no recipient/);
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('legacy mode: no auth header, generic webhook payload when no API key', async () => {
    const service = buildEmailService({
      webhookUrl: 'https://mailer.example.test/hook',
      from: 'noreply@shiftly.app',
    });
    const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({}),
    } as any);
    const payload = {
      to: 'emp@clientco.sa',
      subject: 'Welcome',
      message: 'Hello',
      html: '<p>Hello</p>',
      employeeId: 'emp-1',
    };

    try {
      const id = await (service as any).sendEmail(
        { eventType: 'EMPLOYEE_WELCOME_EMAIL', resourceId: 'emp-1' },
        payload,
      );
      expect(id).toBe('mail-employee_welcome_email-emp-1');
      const init = fetchSpy.mock.calls[0][1] as RequestInit;
      expect(init.headers).toEqual({ 'Content-Type': 'application/json' });
      expect(JSON.parse(init.body as string)).toEqual({
        from: 'noreply@shiftly.app',
        to: 'emp@clientco.sa',
        subject: 'Welcome',
        employeeId: 'emp-1',
        message: 'Hello',
        html: '<p>Hello</p>',
        data: payload,
      });
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('non-2xx still throws, with the provider error body included', async () => {
    const service = buildEmailService({
      webhookUrl: 'https://api.resend.com/emails',
      apiKey: 're_test_placeholder',
      from: 'onboarding@resend.dev',
    });
    const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: false,
      status: 422,
      text: async () => '{"message":"Invalid `to` field"}',
    } as any);

    try {
      await expect(
        (service as any).sendEmail(
          { eventType: 'EMPLOYEE_WELCOME_EMAIL', resourceId: 'emp-4' },
          { to: 'not-an-email', subject: 'Welcome', message: 'Hello' },
        ),
      ).rejects.toThrow(/HTTP 422.*Invalid `to` field/);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('scopes the outbox list to the caller workspace', async () => {
    const { prisma, service } = buildService();

    await service.listOutboxEvents({ workspaceId: 'ws-a' });

    expect(prisma.integrationOutboxEvent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ workspaceId: 'ws-a' }),
      }),
    );
  });

  it('leaves the list unscoped for the platform operator', async () => {
    const { prisma, service } = buildService();

    await service.listOutboxEvents({ workspaceId: undefined });

    const where = prisma.integrationOutboxEvent.findMany.mock.calls[0][0].where;
    expect(where).not.toHaveProperty('workspaceId');
  });

  it('fails closed when the caller has no workspace context', async () => {
    const { prisma, service } = buildService();

    const rows = await service.listOutboxEvents({ workspaceId: null });

    expect(rows).toEqual([]);
    expect(prisma.integrationOutboxEvent.findMany).not.toHaveBeenCalled();
  });

  it('scopes stats by workspace via per-status counts', async () => {
    const { prisma, queue, service } = buildService();
    prisma.integrationOutboxEvent.count.mockImplementation(
      ({ where }: { where: { status: string } }) =>
        Promise.resolve(where.status === 'PENDING' ? 3 : where.status === 'DEAD' ? 1 : 0),
    );

    const stats = await service.getOutboxStats('ws-a');

    expect(prisma.integrationOutboxEvent.count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ workspaceId: 'ws-a' }),
      }),
    );
    expect(queue.stats).not.toHaveBeenCalled();
    expect(stats).toEqual({ pending: 3, running: 0, delivered: 0, failed: 0, dead: 1 });
  });

  it('uses the platform-wide queue stats for the platform operator', async () => {
    const { queue, service } = buildService();

    const stats = await service.getOutboxStats(undefined);

    expect(queue.stats).toHaveBeenCalledTimes(1);
    expect(stats.pending).toBe(9);
  });

  it('returns zeroed stats when the caller has no workspace context', async () => {
    const { prisma, queue, service } = buildService();

    const stats = await service.getOutboxStats(null);

    expect(stats).toEqual({ pending: 0, running: 0, delivered: 0, failed: 0, dead: 0 });
    expect(prisma.integrationOutboxEvent.count).not.toHaveBeenCalled();
    expect(queue.stats).not.toHaveBeenCalled();
  });

  it('W6: scopes getAllConfigs outboxSummary to the caller workspace via findMany', async () => {
    const { prisma, service } = buildService();
    prisma.integrationOutboxEvent.findMany.mockResolvedValueOnce([
      { provider: 'TEAMS', status: 'DELIVERED' },
      { provider: 'TEAMS', status: 'DELIVERED' },
      { provider: 'OUTLOOK', status: 'FAILED' },
      { provider: 'EMAIL', status: 'PENDING' },
    ]);

    const result = await service.getAllConfigs('ws-a');

    expect(prisma.integrationOutboxEvent.findMany).toHaveBeenCalledWith({
      where: { workspaceId: 'ws-a' },
      select: { provider: true, status: true },
    });
    expect(result.configs).toHaveLength(3);
    expect(result.outboxSummary).toEqual([
      { provider: 'TEAMS', status: 'DELIVERED', count: 2 },
      { provider: 'OUTLOOK', status: 'FAILED', count: 1 },
      { provider: 'EMAIL', status: 'PENDING', count: 1 },
    ]);
  });

  it('W6: returns unscoped outboxSummary when platformWide is true', async () => {
    const { prisma, service } = buildService();
    prisma.integrationOutboxEvent.findMany.mockResolvedValueOnce([
      { provider: 'EMAIL', status: 'DEAD' },
      { provider: 'EMAIL', status: 'DEAD' },
      { provider: 'TEAMS', status: 'DELIVERED' },
    ]);

    const result = await service.getAllConfigs(undefined, { platformWide: true });

    expect(prisma.integrationOutboxEvent.findMany).toHaveBeenCalledWith({
      select: { provider: true, status: true },
    });
    expect(result.outboxSummary).toEqual([
      { provider: 'EMAIL', status: 'DEAD', count: 2 },
      { provider: 'TEAMS', status: 'DELIVERED', count: 1 },
    ]);
  });

  it('W6: fails closed with empty outboxSummary when workspaceId is missing and platformWide is not true', async () => {
    const { prisma, service } = buildService();

    await expect(service.getAllConfigs(undefined)).resolves.toMatchObject({
      outboxSummary: [],
    });
    await expect(service.getAllConfigs(null)).resolves.toMatchObject({
      outboxSummary: [],
    });
    await expect(
      service.getAllConfigs(undefined, { platformWide: false }),
    ).resolves.toMatchObject({
      outboxSummary: [],
    });

    expect(prisma.integrationOutboxEvent.findMany).not.toHaveBeenCalled();
  });

  it('W6: controller passes platformWide flag from user.isPlatformAdmin to getAllConfigs', async () => {
    const getAllConfigs = jest.fn().mockResolvedValue({ configs: [], outboxSummary: [] });
    const controller = new IntegrationsController({ getAllConfigs } as any);

    await controller.getAdminConfigs({
      id: 'u-admin',
      workspaceId: 'ws-a',
      isPlatformAdmin: false,
    } as any);
    expect(getAllConfigs).toHaveBeenLastCalledWith('ws-a', { platformWide: false });

    await controller.getAdminConfigs({
      id: 'u-platform',
      workspaceId: null,
      isPlatformAdmin: true,
    } as any);
    expect(getAllConfigs).toHaveBeenLastCalledWith(null, { platformWide: true });
  });
});
