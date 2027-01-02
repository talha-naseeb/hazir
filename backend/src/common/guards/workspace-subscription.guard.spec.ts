import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { WorkspaceSubscriptionGuard } from './workspace-subscription.guard';

describe('WorkspaceSubscriptionGuard', () => {
  function makeContext(opts: {
    method: string;
    url: string;
    user?: any;
  }) {
    return {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({
          method: opts.method,
          originalUrl: opts.url,
          user: opts.user,
        }),
      }),
    } as any;
  }

  it('blocks POST mutations when a workspace trial or granted period has expired', async () => {
    const reflector = { getAllAndOverride: jest.fn(() => false) } as unknown as Reflector;
    const prisma: any = {
      subscription: {
        findUnique: jest.fn(async () => ({
          status: 'TRIALING',
          currentPeriodEnd: new Date(Date.now() - 86_400_000),
        })),
      },
    };
    const guard = new WorkspaceSubscriptionGuard(reflector, prisma);

    await expect(
      guard.canActivate(
        makeContext({
          method: 'POST',
          url: '/api/v1/branches',
          user: { id: 'u-1', workspaceId: 'ws-1', isPlatformAdmin: false },
        }),
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('allows GET reads, platform admins, and active subscriptions', async () => {
    const reflector = { getAllAndOverride: jest.fn(() => false) } as unknown as Reflector;
    const prisma: any = {
      subscription: {
        findUnique: jest.fn(async () => ({
          status: 'ACTIVE',
          currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000),
        })),
      },
    };
    const guard = new WorkspaceSubscriptionGuard(reflector, prisma);

    expect(
      await guard.canActivate(
        makeContext({
          method: 'GET',
          url: '/api/v1/branches',
          user: { id: 'u-1', workspaceId: 'ws-1', isPlatformAdmin: false },
        }),
      ),
    ).toBe(true);

    expect(
      await guard.canActivate(
        makeContext({
          method: 'POST',
          url: '/api/v1/branches',
          user: { id: 'u-1', workspaceId: 'ws-1', isPlatformAdmin: false },
        }),
      ),
    ).toBe(true);

    expect(
      await guard.canActivate(
        makeContext({
          method: 'PATCH',
          url: '/api/v1/platform/workspaces/ws-1',
          user: { id: 'owner-1', workspaceId: 'ws-1', isPlatformAdmin: true },
        }),
      ),
    ).toBe(true);
  });
});
