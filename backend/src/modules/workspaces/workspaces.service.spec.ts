import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import {
  MembershipRole,
  MembershipStatus,
  SessionRevokeReason,
  SsoConnectionStatus,
  SsoProviderType,
  UserRole,
  WorkspacePlanCode,
  WorkspaceType,
} from '@prisma/client';
import {
  getEntitlementsForPlan,
  mapMembershipRoleToUserRole,
  mapUserRoleToMembershipRole,
  slugifyWorkspaceName,
} from './entitlements';
import { WorkspacesService } from './workspaces.service';

function buildService() {
  const prisma: any = {
    user: { findUnique: jest.fn(), findMany: jest.fn(), create: jest.fn() },
    workspace: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn() },
    membership: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      upsert: jest.fn(),
    },
    invite: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    branch: { findFirst: jest.fn() },
    leaveBalance: { createMany: jest.fn() },
    $queryRaw: jest.fn().mockResolvedValue([]),
    ssoConnection: { findUnique: jest.fn(), upsert: jest.fn() },
    ssoGroupMapping: { findMany: jest.fn(), deleteMany: jest.fn(), createMany: jest.fn() },
    subscription: { upsert: jest.fn() },
    authSession: { updateMany: jest.fn() },
    $transaction: jest.fn(async (cb: (tx: unknown) => unknown) => cb(prisma)),
  };
  const audit = { record: jest.fn() };
  const queue = { enqueue: jest.fn() };
  const service = new WorkspacesService(prisma as any, audit as any, queue as any);
  return { prisma, audit, queue, service };
}

describe('Phase 13 entitlements & role mappings', () => {
  it('computes plan entitlements accurately and supports seat overrides for business/enterprise', () => {
    const free = getEntitlementsForPlan(WorkspacePlanCode.INDIVIDUAL_FREE);
    expect(free.maxSeats).toBe(1);
    expect(free.payroll).toBe(false);
    expect(free.sso).toBe(false);

    const growth = getEntitlementsForPlan(WorkspacePlanCode.BUSINESS_GROWTH);
    expect(growth.maxSeats).toBe(50);
    expect(growth.payroll).toBe(true);
    expect(growth.sso).toBe(true);
    expect(growth.directorySync).toBe(false);

    const entCustom = getEntitlementsForPlan(WorkspacePlanCode.ENTERPRISE, 500);
    expect(entCustom.maxSeats).toBe(500);
    expect(entCustom.directorySync).toBe(true);
  });

  it('maps UserRole <-> MembershipRole symmetrically', () => {
    expect(mapUserRoleToMembershipRole(UserRole.SUPER_ADMIN)).toBe(MembershipRole.OWNER);
    expect(mapUserRoleToMembershipRole(UserRole.HR_ADMIN)).toBe(MembershipRole.HR_ADMIN);
    expect(mapMembershipRoleToUserRole(MembershipRole.OWNER)).toBe(UserRole.SUPER_ADMIN);
    expect(slugifyWorkspaceName('  Macquires Saudi LLC! ')).toBe('macquires-saudi-llc');
  });
});

describe('WorkspacesService', () => {
  it('blocks invites on PERSONAL workspaces with PLAN_SEAT_LIMIT', async () => {
    const { prisma, service } = buildService();
    prisma.membership.findUnique.mockResolvedValue({
      id: 'mem-owner',
      workspaceId: 'ws-1',
      userId: 'user-1',
      role: MembershipRole.OWNER,
      status: MembershipStatus.ACTIVE,
    });
    prisma.workspace.findUnique.mockResolvedValue({
      id: 'ws-1',
      type: WorkspaceType.PERSONAL,
      planCode: WorkspacePlanCode.INDIVIDUAL_FREE,
    });

    await expect(
      service.createInvite('ws-1', 'user-1', { email: 'friend@example.com' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('blocks invites when seats are at the plan limit', async () => {
    const { prisma, service } = buildService();
    prisma.membership.findUnique.mockResolvedValue({
      id: 'mem-owner',
      workspaceId: 'ws-1',
      userId: 'user-1',
      role: MembershipRole.OWNER,
      status: MembershipStatus.ACTIVE,
    });
    prisma.workspace.findUnique.mockResolvedValue({
      id: 'ws-1',
      type: WorkspaceType.BUSINESS,
      planCode: WorkspacePlanCode.BUSINESS_STARTER,
      subscription: { seatsPurchased: 10 },
    });
    prisma.membership.count.mockResolvedValue(9);
    prisma.invite.count.mockResolvedValue(1);

    await expect(
      service.createInvite('ws-1', 'user-1', { email: 'eleventh@company.com' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('prevents HR_ADMIN from granting OWNER or HR_ADMIN roles', async () => {
    const { prisma, service } = buildService();
    prisma.membership.findUnique.mockResolvedValue({
      id: 'mem-hr',
      workspaceId: 'ws-1',
      userId: 'user-hr',
      role: MembershipRole.HR_ADMIN,
      status: MembershipStatus.ACTIVE,
    });
    prisma.membership.findFirst.mockResolvedValue({
      id: 'mem-emp',
      workspaceId: 'ws-1',
      userId: 'user-emp',
      role: MembershipRole.EMPLOYEE,
      status: MembershipStatus.ACTIVE,
    });

    await expect(
      service.updateMember('ws-1', 'mem-emp', 'user-hr', { role: MembershipRole.OWNER }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('protects the last active OWNER from demotion or suspension', async () => {
    const { prisma, service } = buildService();
    prisma.membership.findUnique.mockResolvedValue({
      id: 'mem-owner',
      workspaceId: 'ws-1',
      userId: 'user-owner',
      role: MembershipRole.OWNER,
      status: MembershipStatus.ACTIVE,
    });
    prisma.membership.findFirst.mockResolvedValue({
      id: 'mem-owner',
      workspaceId: 'ws-1',
      userId: 'user-owner',
      role: MembershipRole.OWNER,
      status: MembershipStatus.ACTIVE,
    });
    prisma.membership.count.mockResolvedValue(0);

    await expect(
      service.updateMember('ws-1', 'mem-owner', 'user-owner', { role: MembershipRole.EMPLOYEE }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects SSO group mapping to OWNER and requires opt-in for HR_ADMIN', async () => {
    const { prisma, service } = buildService();
    prisma.membership.findUnique.mockResolvedValue({
      id: 'mem-owner',
      workspaceId: 'ws-1',
      userId: 'user-owner',
      role: MembershipRole.OWNER,
      status: MembershipStatus.ACTIVE,
    });
    prisma.ssoConnection.findUnique.mockResolvedValue({
      id: 'sso-1',
      workspaceId: 'ws-1',
      allowHrGroupMapping: false,
    });

    await expect(
      service.upsertGroupMappings('ws-1', 'user-owner', {
        mappings: [
          {
            providerGroupId: 'grp-1',
            providerGroupName: 'Owners',
            role: MembershipRole.OWNER,
          },
        ],
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.upsertGroupMappings('ws-1', 'user-owner', {
        mappings: [
          {
            providerGroupId: 'grp-2',
            providerGroupName: 'HR',
            role: MembershipRole.HR_ADMIN,
          },
        ],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('blocks enforcing or verifying GOOGLE SSO until Google OIDC login is implemented', async () => {
    const { prisma, service } = buildService();
    prisma.membership.findUnique.mockResolvedValue({
      id: 'mem-owner',
      workspaceId: 'ws-1',
      userId: 'user-owner',
      role: MembershipRole.OWNER,
      status: MembershipStatus.ACTIVE,
    });
    prisma.workspace.findUnique.mockResolvedValue({
      id: 'ws-1',
      planCode: WorkspacePlanCode.ENTERPRISE,
      subscription: { seatsPurchased: 50 },
    });

    await expect(
      service.upsertSsoConfig('ws-1', 'user-owner', {
        provider: 'GOOGLE' as any,
        enforced: true,
        status: 'DRAFT' as any,
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.upsertSsoConfig('ws-1', 'user-owner', {
        provider: 'GOOGLE' as any,
        enforced: false,
        status: 'VERIFIED' as any,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('blocks non-platform owners from self-upgrading plan or seats via updateCurrentWorkspace', async () => {
    const { prisma, service } = buildService();
    prisma.membership.findUnique.mockResolvedValue({
      id: 'mem-owner',
      workspaceId: 'ws-1',
      userId: 'user-owner',
      role: MembershipRole.OWNER,
      status: MembershipStatus.ACTIVE,
    });
    prisma.user.findUnique.mockResolvedValue({ isPlatformAdmin: false });

    await expect(
      service.updateCurrentWorkspace('ws-1', 'user-owner', { planCode: WorkspacePlanCode.ENTERPRISE }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects invalid country, currency, or IANA timezone on updateCurrentWorkspace', async () => {
    const { prisma, service } = buildService();
    prisma.membership.findUnique.mockResolvedValue({
      id: 'mem-owner',
      workspaceId: 'ws-1',
      userId: 'user-owner',
      role: MembershipRole.OWNER,
      status: MembershipStatus.ACTIVE,
    });
    prisma.workspace.findUnique.mockResolvedValue({
      id: 'ws-1',
      planCode: WorkspacePlanCode.BUSINESS_GROWTH,
      subscription: { seatsPurchased: 50 },
    });

    await expect(
      service.updateCurrentWorkspace('ws-1', 'user-owner', { country: 'Saudi Arabia' }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.updateCurrentWorkspace('ws-1', 'user-owner', { currency: 'RIYAL' }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.updateCurrentWorkspace('ws-1', 'user-owner', { timezone: 'Riyadh' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('blocks non-platform owners from self-allocating ENTERPRISE or BUSINESS_GROWTH via convertPersonalToBusiness', async () => {
    for (const planCode of [WorkspacePlanCode.ENTERPRISE, WorkspacePlanCode.BUSINESS_GROWTH]) {
      const { prisma, service } = buildService();
      prisma.membership.findUnique.mockResolvedValue({
        id: 'mem-owner',
        workspaceId: 'ws-personal',
        userId: 'user-owner',
        role: MembershipRole.OWNER,
        status: MembershipStatus.ACTIVE,
      });
      prisma.workspace.findUnique.mockResolvedValue({
        id: 'ws-personal',
        type: WorkspaceType.PERSONAL,
        planCode: WorkspacePlanCode.INDIVIDUAL_FREE,
      });
      prisma.user.findUnique.mockResolvedValue({ isPlatformAdmin: false });

      await expect(
        service.convertPersonalToBusiness('ws-personal', 'user-owner', {
          name: 'Blocked Plan',
          planCode,
        }),
      ).rejects.toThrow('Plan and seat allocations are managed by the Hazir platform operator.');
    }
  });

  it('blocks non-platform owners from exceeding default BUSINESS_STARTER seats via convertPersonalToBusiness', async () => {
    for (const dto of [
      { name: 'Blocked Starter Seats', planCode: WorkspacePlanCode.BUSINESS_STARTER, seatsPurchased: 11 },
      { name: 'Blocked Omitted Plan Seats', seatsPurchased: 50 },
    ]) {
      const { prisma, service } = buildService();
      prisma.membership.findUnique.mockResolvedValue({
        id: 'mem-owner',
        workspaceId: 'ws-personal',
        userId: 'user-owner',
        role: MembershipRole.OWNER,
        status: MembershipStatus.ACTIVE,
      });
      prisma.workspace.findUnique.mockResolvedValue({
        id: 'ws-personal',
        type: WorkspaceType.PERSONAL,
        planCode: WorkspacePlanCode.INDIVIDUAL_FREE,
      });
      prisma.user.findUnique.mockResolvedValue({ isPlatformAdmin: false });

      await expect(
        service.convertPersonalToBusiness('ws-personal', 'user-owner', dto),
      ).rejects.toThrow('Plan and seat allocations are managed by the Hazir platform operator.');
    }
  });

  it('allows non-platform owners to convert personal workspace to BUSINESS_STARTER with <= 10 seats or omitted fields', async () => {
    for (const [dto, expectedSeats] of [
      [{ name: 'Self Serve Five', planCode: WorkspacePlanCode.BUSINESS_STARTER, seatsPurchased: 5 }, 5],
      [{ name: 'Self Serve Default' }, 10],
    ] as const) {
      const { prisma, service } = buildService();
      prisma.membership.findUnique.mockResolvedValue({
        id: 'mem-owner',
        workspaceId: 'ws-personal',
        userId: 'user-owner',
        role: MembershipRole.OWNER,
        status: MembershipStatus.ACTIVE,
      });
      prisma.workspace.findUnique.mockResolvedValue({
        id: 'ws-personal',
        type: WorkspaceType.PERSONAL,
        planCode: WorkspacePlanCode.INDIVIDUAL_FREE,
      });
      prisma.workspace.update.mockResolvedValue({
        id: 'ws-personal',
        type: WorkspaceType.BUSINESS,
        name: dto.name,
        planCode: WorkspacePlanCode.BUSINESS_STARTER,
      });

      const result = await service.convertPersonalToBusiness('ws-personal', 'user-owner', { ...dto });
      expect(result.workspace.planCode).toBe(WorkspacePlanCode.BUSINESS_STARTER);
      expect(result.entitlements.maxSeats).toBe(expectedSeats);
      expect(prisma.user.findUnique).not.toHaveBeenCalled();
    }
  });

  it('allows platform admin owners to convert personal workspace to ENTERPRISE with custom seats', async () => {
    const { prisma, service } = buildService();
    prisma.membership.findUnique.mockResolvedValue({
      id: 'mem-owner',
      workspaceId: 'ws-personal',
      userId: 'user-platform',
      role: MembershipRole.OWNER,
      status: MembershipStatus.ACTIVE,
    });
    prisma.workspace.findUnique.mockResolvedValue({
      id: 'ws-personal',
      type: WorkspaceType.PERSONAL,
      planCode: WorkspacePlanCode.INDIVIDUAL_FREE,
    });
    prisma.user.findUnique.mockResolvedValue({ isPlatformAdmin: true });
    prisma.workspace.update.mockResolvedValue({
      id: 'ws-personal',
      type: WorkspaceType.BUSINESS,
      name: 'Platform Enterprise',
      planCode: WorkspacePlanCode.ENTERPRISE,
    });

    const result = await service.convertPersonalToBusiness('ws-personal', 'user-platform', {
      name: 'Platform Enterprise',
      planCode: WorkspacePlanCode.ENTERPRISE,
      seatsPurchased: 500,
    });
    expect(result.workspace.planCode).toBe(WorkspacePlanCode.ENTERPRISE);
    expect(result.entitlements.maxSeats).toBe(500);
  });

  it('revokes all active sessions and increments sessionVersion for non-actor members when SSO becomes enforced', async () => {
    const { prisma, audit, service } = buildService();
    prisma.membership.findUnique.mockResolvedValue({
      id: 'mem-owner',
      workspaceId: 'ws-growth',
      userId: 'user-owner',
      role: MembershipRole.OWNER,
      status: MembershipStatus.ACTIVE,
    });
    prisma.workspace.findUnique.mockResolvedValue({
      id: 'ws-growth',
      type: WorkspaceType.BUSINESS,
      planCode: WorkspacePlanCode.BUSINESS_GROWTH,
      subscription: { seatsPurchased: 50 },
    });
    prisma.ssoConnection.findUnique.mockResolvedValue({
      id: 'sso-1',
      workspaceId: 'ws-growth',
      enforced: false,
    });
    prisma.ssoConnection.upsert.mockResolvedValue({
      id: 'sso-1',
      workspaceId: 'ws-growth',
      provider: SsoProviderType.MICROSOFT,
      enforced: true,
      autoProvision: true,
      status: SsoConnectionStatus.VERIFIED,
    });
    prisma.membership.findMany.mockResolvedValue([
      { userId: 'user-emp-1' },
      { userId: 'user-emp-2' },
    ]);

    const saved = await service.upsertSsoConfig('ws-growth', 'user-owner', {
      provider: SsoProviderType.MICROSOFT,
      domain: 'NovaLabs.sa',
      enforced: true,
      status: SsoConnectionStatus.VERIFIED,
    });

    expect(saved.enforced).toBe(true);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.membership.findMany).toHaveBeenCalledWith({
      where: {
        workspaceId: 'ws-growth',
        status: MembershipStatus.ACTIVE,
        userId: { not: 'user-owner' },
      },
      select: { userId: true },
    });
    expect(prisma.membership.updateMany).toHaveBeenCalledWith({
      where: {
        workspaceId: 'ws-growth',
        status: MembershipStatus.ACTIVE,
        userId: { in: ['user-emp-1', 'user-emp-2'] },
      },
      data: { sessionVersion: { increment: 1 } },
    });
    expect(prisma.authSession.updateMany).toHaveBeenCalledWith({
      where: {
        userId: { in: ['user-emp-1', 'user-emp-2'] },
        revokedAt: null,
      },
      data: {
        revokedAt: expect.any(Date),
        revokeReason: SessionRevokeReason.ADMIN_REVOKE,
      },
    });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: 'ws-growth',
        actorUserId: 'user-owner',
        action: 'WORKSPACE_SSO_UPDATED',
      }),
      prisma,
    );
  });

  it('does not revoke sessions when SSO was already enforced or when enforced is false', async () => {
    const { prisma, service } = buildService();
    prisma.membership.findUnique.mockResolvedValue({
      id: 'mem-owner',
      workspaceId: 'ws-growth',
      userId: 'user-owner',
      role: MembershipRole.OWNER,
      status: MembershipStatus.ACTIVE,
    });
    prisma.workspace.findUnique.mockResolvedValue({
      id: 'ws-growth',
      type: WorkspaceType.BUSINESS,
      planCode: WorkspacePlanCode.BUSINESS_GROWTH,
      subscription: { seatsPurchased: 50 },
    });
    prisma.ssoConnection.findUnique.mockResolvedValue({
      id: 'sso-1',
      workspaceId: 'ws-growth',
      enforced: true,
    });
    prisma.ssoConnection.upsert.mockResolvedValue({
      id: 'sso-1',
      workspaceId: 'ws-growth',
      provider: SsoProviderType.MICROSOFT,
      enforced: true,
      autoProvision: false,
      status: SsoConnectionStatus.VERIFIED,
    });

    await service.upsertSsoConfig('ws-growth', 'user-owner', {
      provider: SsoProviderType.MICROSOFT,
      enforced: true,
    });

    expect(prisma.membership.findMany).not.toHaveBeenCalled();
    expect(prisma.membership.updateMany).not.toHaveBeenCalled();
    expect(prisma.authSession.updateMany).not.toHaveBeenCalled();
  });

  it('skips updateMany calls when no non-actor active members exist on SSO enforcement', async () => {
    const { prisma, service } = buildService();
    prisma.membership.findUnique.mockResolvedValue({
      id: 'mem-owner',
      workspaceId: 'ws-growth',
      userId: 'user-owner',
      role: MembershipRole.OWNER,
      status: MembershipStatus.ACTIVE,
    });
    prisma.workspace.findUnique.mockResolvedValue({
      id: 'ws-growth',
      type: WorkspaceType.BUSINESS,
      planCode: WorkspacePlanCode.BUSINESS_GROWTH,
      subscription: { seatsPurchased: 50 },
    });
    prisma.ssoConnection.findUnique.mockResolvedValue(null);
    prisma.ssoConnection.upsert.mockResolvedValue({
      id: 'sso-1',
      workspaceId: 'ws-growth',
      provider: SsoProviderType.MICROSOFT,
      enforced: true,
      autoProvision: false,
      status: SsoConnectionStatus.VERIFIED,
    });
    prisma.membership.findMany.mockResolvedValue([]);

    await service.upsertSsoConfig('ws-growth', 'user-owner', {
      provider: SsoProviderType.MICROSOFT,
      enforced: true,
    });

    expect(prisma.membership.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.membership.updateMany).not.toHaveBeenCalled();
    expect(prisma.authSession.updateMany).not.toHaveBeenCalled();
  });
});

describe('Phase D platform onboarding (createClientWorkspace)', () => {
  const actor = {
    id: 'user-operator',
    email: 'operator@shiftly.app',
    isPlatformAdmin: true,
  };

  function mockOnboarding(
    prisma: any,
    existingOwner: Record<string, unknown> | null,
  ) {
    prisma.user.findUnique.mockImplementation(async (args: any) => {
      if (args?.where?.id === 'user-operator') return actor;
      if (args?.where?.email === 'owner@acme.test') return existingOwner;
      return null;
    });
    prisma.workspace.findUnique.mockImplementation(async (args: any) => {
      if (args?.where?.slug) return null;
      if (args?.where?.id === 'ws-new') {
        return {
          id: 'ws-new',
          type: WorkspaceType.BUSINESS,
          planCode: WorkspacePlanCode.BUSINESS_STARTER,
          subscription: { seatsPurchased: 10 },
        };
      }
      return null;
    });
    prisma.workspace.create.mockResolvedValue({
      id: 'ws-new',
      slug: 'acme-trading',
      name: 'Acme Trading',
      subscription: { seatsPurchased: 10 },
    });
    prisma.workspace.update.mockResolvedValue({
      id: 'ws-new',
      slug: 'acme-trading',
      name: 'Acme Trading',
      ownerMembershipId: 'mem-owner',
    });
    prisma.membership.create.mockResolvedValue({ id: 'mem-owner' });
    prisma.membership.count.mockResolvedValue(1);
    prisma.invite.count.mockResolvedValue(0);
  }

  it('creates the business and the client OWNER account, never a membership for the operator', async () => {
    const { prisma, queue, service } = buildService();
    mockOnboarding(prisma, null);
    prisma.user.create.mockResolvedValue({
      id: 'user-client',
      email: 'owner@acme.test',
      employeeId: 'EMP-CLIENT1',
      fullName: 'Sara Owner',
      role: 'SUPER_ADMIN',
      isRemoteAllowed: false,
    });

    const result = await service.createClientWorkspace('user-operator', {
      name: 'Acme Trading',
      ownerEmail: 'Owner@Acme.test',
      ownerName: 'Sara Owner',
    });

    expect(prisma.user.create).toHaveBeenCalledTimes(1);
    const createdUser = prisma.user.create.mock.calls[0][0].data;
    expect(createdUser.email).toBe('owner@acme.test');
    expect(createdUser.mustChangePassword).toBe(true);
    expect(createdUser.canAccessWebAdmin).toBe(true);

    expect(prisma.membership.create).toHaveBeenCalledTimes(1);
    const membershipData = prisma.membership.create.mock.calls[0][0].data;
    expect(membershipData.workspaceId).toBe('ws-new');
    expect(membershipData.userId).toBe('user-client');
    expect(membershipData.role).toBe(MembershipRole.OWNER);
    expect(membershipData.userId).not.toBe('user-operator');

    expect(result.accountCreated).toBe(true);
    expect(typeof result.temporaryPassword).toBe('string');
    // R1: welcome email is enqueued inside the creation transaction (tx is
    // the prisma mock itself in this suite).
    expect(queue.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: 'EMAIL:CLIENT_ADMIN_WELCOME:user-client',
        provider: 'EMAIL',
      }),
      prisma,
    );
  });

  it('reuses an existing client account without resetting its password', async () => {
    const { prisma, queue, service } = buildService();
    mockOnboarding(prisma, {
      id: 'user-existing',
      email: 'owner@acme.test',
      employeeId: 'EMP-EXIST1',
      fullName: 'Existing Owner',
      isPlatformAdmin: false,
      isRemoteAllowed: false,
    });

    const result = await service.createClientWorkspace('user-operator', {
      name: 'Acme Trading',
      ownerEmail: 'owner@acme.test',
    });

    expect(prisma.user.create).not.toHaveBeenCalled();
    expect(prisma.membership.create.mock.calls[0][0].data.userId).toBe('user-existing');
    expect(result.accountCreated).toBe(false);
    expect(result.temporaryPassword).toBeUndefined();
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it('rejects a non-platform actor', async () => {
    const { prisma, service } = buildService();
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-plain',
      email: 'plain@acme.test',
      isPlatformAdmin: false,
    });

    await expect(
      service.createClientWorkspace('user-plain', {
        name: 'Acme Trading',
        ownerEmail: 'owner@acme.test',
      }),
    ).rejects.toThrow('Only the Hazir platform operator');
    expect(prisma.workspace.create).not.toHaveBeenCalled();
  });

  it('rejects a platform operator email as the client owner (design rule A2)', async () => {
    const { prisma, service } = buildService();
    prisma.user.findUnique.mockImplementation(async (args: any) => {
      if (args?.where?.id === 'user-operator') return actor;
      if (args?.where?.email === 'second-op@shiftly.app') {
        return { id: 'user-op2', email: 'second-op@shiftly.app', isPlatformAdmin: true };
      }
      return null;
    });

    await expect(
      service.createClientWorkspace('user-operator', {
        name: 'Acme Trading',
        ownerEmail: 'second-op@shiftly.app',
      }),
    ).rejects.toThrow('platform operator account');
    expect(prisma.workspace.create).not.toHaveBeenCalled();
  });

  it('routes BUSINESS createWorkspace calls with ownerEmail through client onboarding', async () => {
    const { prisma, service } = buildService();
    mockOnboarding(prisma, null);
    prisma.user.create.mockResolvedValue({
      id: 'user-client',
      email: 'owner@acme.test',
      employeeId: 'EMP-CLIENT1',
      fullName: 'Owner',
      role: 'SUPER_ADMIN',
      isRemoteAllowed: false,
    });

    const result = (await service.createWorkspace('user-operator', {
      type: WorkspaceType.BUSINESS,
      name: 'Acme Trading',
      ownerEmail: 'owner@acme.test',
    })) as any;

    expect(result.accountCreated).toBe(true);
    expect(prisma.membership.create.mock.calls[0][0].data.userId).toBe('user-client');
  });
});

describe('Phase 1 Standalone Invite Flow (Email, Resend, Two-Step Onboarding)', () => {
  it('queues an automated invite email with temporary password and stores onboarding fields', async () => {
    const { prisma, queue, service } = buildService();
    prisma.membership.findUnique.mockResolvedValue({
      id: 'mem-owner',
      workspaceId: 'ws-1',
      userId: 'user-owner',
      role: MembershipRole.OWNER,
      status: MembershipStatus.ACTIVE,
    });
    prisma.workspace.findUnique.mockResolvedValue({
      id: 'ws-1',
      name: 'Demo Retail Co',
      type: WorkspaceType.BUSINESS,
      planCode: WorkspacePlanCode.BUSINESS_GROWTH,
      subscription: { seatsPurchased: 50 },
    });
    prisma.membership.count.mockResolvedValue(12);
    prisma.invite.count.mockResolvedValue(0);
    prisma.membership.findFirst.mockResolvedValue(null);
    prisma.invite.findFirst.mockResolvedValue(null);
    prisma.user.findUnique.mockImplementation(async (args: any) => {
      if (args?.where?.id === 'user-owner') return { fullName: 'Sara Alotaibi' };
      return null;
    });
    prisma.invite.create.mockImplementation(async ({ data }: any) => ({
      id: 'inv-1',
      ...data,
      createdAt: new Date(),
    }));

    const res = await service.createInvite('ws-1', 'user-owner', {
      email: 'talha@demo.test',
      firstName: 'Talha',
      lastName: 'Naseeb',
      jobTitle: 'Sales Associate',
      department: 'Sales',
      role: MembershipRole.EMPLOYEE,
    });

    expect(res.emailQueued).toBe(true);
    expect(res.temporaryPassword).toBeDefined();
    expect(res.invite.firstName).toBe('Talha');
    expect(queue.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'EMAIL',
        eventType: 'WORKSPACE_INVITE_EMAIL',
        payloadJson: expect.objectContaining({
          to: 'talha@demo.test',
        }),
      }),
      expect.anything(),
    );
  });

  it('blocks inviting or resending to an already-active member and sends no email', async () => {
    const { prisma, queue, service } = buildService();
    prisma.membership.findUnique.mockResolvedValue({
      id: 'mem-owner',
      workspaceId: 'ws-1',
      userId: 'user-owner',
      role: MembershipRole.OWNER,
      status: MembershipStatus.ACTIVE,
    });
    prisma.workspace.findUnique.mockResolvedValue({
      id: 'ws-1',
      name: 'Demo Retail Co',
      type: WorkspaceType.BUSINESS,
      planCode: WorkspacePlanCode.BUSINESS_GROWTH,
      subscription: { seatsPurchased: 50 },
    });
    prisma.membership.count.mockResolvedValue(5);
    prisma.invite.count.mockResolvedValue(0);
    prisma.membership.findFirst.mockResolvedValue({
      id: 'mem-existing',
      status: MembershipStatus.ACTIVE,
    });

    await expect(
      service.createInvite('ws-1', 'user-owner', { email: 'active@demo.test' }),
    ).rejects.toThrow(ConflictException);
    expect(queue.enqueue).not.toHaveBeenCalled();

    // Resend also refuses to email an active member.
    prisma.invite.findFirst.mockResolvedValue({
      id: 'inv-old',
      workspaceId: 'ws-1',
      email: 'active@demo.test',
      acceptedAt: null,
      revokedAt: null,
      expiresAt: new Date(Date.now() + 86_400_000),
      workspace: { id: 'ws-1', name: 'Demo Retail Co' },
    });
    await expect(
      service.resendInvite('ws-1', 'inv-old', 'user-owner'),
    ).rejects.toThrow(ConflictException);
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it('verifies temporary password in Step 1 and activates new employee with zero phantom salary in Step 2', async () => {
    const { prisma, service } = buildService();
    const tempHash = await bcrypt.hash('MqTemp999999!', 10);
    const futureExpiry = new Date(Date.now() + 86_400_000);
    const inviteRow = {
      id: 'inv-1',
      workspaceId: 'ws-1',
      email: 'talha@demo.test',
      firstName: 'Talha',
      lastName: 'Naseeb',
      phone: '+966501112233',
      employeeId: 'EMP-1042',
      branchId: 'branch-1',
      role: MembershipRole.EMPLOYEE,
      jobTitle: 'Sales Associate',
      department: 'Sales',
      reportsToMembershipId: null,
      temporaryPasswordHash: tempHash,
      failedVerifyAttempts: 0,
      expiresAt: futureExpiry,
      acceptedAt: null,
      revokedAt: null,
      workspace: {
        id: 'ws-1',
        name: 'Demo Retail Co',
        nameAr: 'شركة التجزئة',
        slug: 'demo-retail',
        logoUrl: null,
        type: WorkspaceType.BUSINESS,
      },
    };
    prisma.invite.findUnique.mockResolvedValue(inviteRow);
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.workspace.findUnique.mockResolvedValue({
      id: 'ws-1',
      type: WorkspaceType.BUSINESS,
      planCode: WorkspacePlanCode.BUSINESS_GROWTH,
      subscription: { seatsPurchased: 50 },
    });
    prisma.membership.count.mockResolvedValue(12);
    prisma.user.create.mockImplementation(async ({ data }: any) => ({
      id: 'user-talha',
      ...data,
    }));
    prisma.membership.create.mockImplementation(async ({ data }: any) => ({
      id: 'mem-talha',
      ...data,
    }));

    // Wrong temporary password increments attempt counter and rejects.
    await expect(
      service.verifyInviteTempPassword({
        token: 'raw-invite-token-1234',
        temporaryPassword: 'WrongPassword!',
      }),
    ).rejects.toThrow(UnauthorizedException);
    expect(prisma.invite.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'inv-1' },
        data: { failedVerifyAttempts: 1 },
      }),
    );

    // Correct temporary password passes Step 1.
    const verified = await service.verifyInviteTempPassword({
      token: 'raw-invite-token-1234',
      temporaryPassword: 'MqTemp999999!',
    });
    expect(verified.verified).toBe(true);
    expect(verified.email).toBe('talha@demo.test');

    // Step 2 completes activation, sets new password, zero phantom salary, and marks accepted.
    const completed = await service.completeInvite({
      token: 'raw-invite-token-1234',
      temporaryPassword: 'MqTemp999999!',
      password: 'MyNewStrongPassword123!',
      firstName: 'Talha',
      lastName: 'Naseeb',
    });
    expect(completed.activated).toBe(true);
    expect(completed.accountCreated).toBe(true);
    expect(completed.canAccessWebAdmin).toBe(false);
    const createdUserData = prisma.user.create.mock.calls[0][0].data;
    expect(createdUserData.basicSalarySar).toBe(0);
    expect(createdUserData.housingAllowanceSar).toBe(0);
    expect(createdUserData.transportAllowanceSar).toBe(0);
    expect(createdUserData.iban).toBeNull();
    expect(createdUserData.mustChangePassword).toBe(false);
    expect(await bcrypt.compare('MyNewStrongPassword123!', createdUserData.passwordHash)).toBe(
      true,
    );
  });

  it('returns only minimal masked metadata from public previewInvite without leaking PII or logos', async () => {
    const { prisma, service } = buildService();
    prisma.invite.findUnique.mockResolvedValue({
      email: 'talhanaseeb27@gmail.com',
      temporaryPasswordHash: 'hash',
      failedVerifyAttempts: 0,
      expiresAt: new Date(Date.now() + 86_400_000),
      acceptedAt: null,
      revokedAt: null,
      workspace: { name: 'Demo Retail Co', nameAr: 'شركة التجزئة' },
    });
    prisma.user.findUnique.mockResolvedValue(null);

    const preview = (await service.previewInvite('valid-token-12345678')) as Record<string, unknown>;
    expect(preview).toEqual({
      status: 'VALID',
      maskedEmail: 'ta***@gmail.com',
      workspaceName: 'Demo Retail Co',
      workspaceNameAr: 'شركة التجزئة',
      accountExists: false,
      requiresTemporaryPassword: true,
      locked: false,
    });
    expect(preview.email).toBeUndefined();
    expect(preview.firstName).toBeUndefined();
    expect(preview.inviterName).toBeUndefined();
    expect(preview.logoUrl).toBeUndefined();
  });
});
