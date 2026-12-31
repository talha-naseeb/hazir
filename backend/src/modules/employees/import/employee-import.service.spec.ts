import { ForbiddenException } from '@nestjs/common';
import {
  MembershipRole,
  MembershipStatus,
  UserRole,
  WorkspacePlanCode,
  WorkspaceType,
} from '@prisma/client';
import { EmployeeImportService } from './employee-import.service';

function buildImportService() {
  const prisma: any = {
    workspace: { findUnique: jest.fn() },
    membership: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      update: jest.fn(),
    },
    invite: {
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
    },
    branch: { findMany: jest.fn() },
    user: { findMany: jest.fn() },
    employeeImport: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
    $queryRaw: jest.fn().mockResolvedValue([]),
    $transaction: jest.fn(async (cb: (tx: unknown) => unknown) => cb(prisma)),
  };
  const audit = { record: jest.fn() };
  const queue = { enqueue: jest.fn() };
  const service = new EmployeeImportService(prisma, audit as any, queue as any);
  return { prisma, audit, queue, service };
}

const actor = {
  id: 'owner-1',
  email: 'sara@demo-retail.sa',
  role: UserRole.SUPER_ADMIN,
  workspaceId: 'ws-1',
} as any;

describe('EmployeeImportService', () => {
  it('detects active existing users (never sends them duplicate emails) and creates invites for new rows', async () => {
    const { prisma, audit, queue, service } = buildImportService();
    prisma.workspace.findUnique.mockResolvedValue({
      id: 'ws-1',
      name: 'Demo Retail Co',
      type: WorkspaceType.BUSINESS,
      planCode: WorkspacePlanCode.BUSINESS_GROWTH,
      subscription: { status: 'ACTIVE', seatsPurchased: 50, currentPeriodEnd: null },
    });
    prisma.membership.findUnique.mockResolvedValue({
      id: 'mem-owner',
      workspaceId: 'ws-1',
      userId: 'owner-1',
      role: MembershipRole.OWNER,
      status: MembershipStatus.ACTIVE,
      user: { fullName: 'Sara Alotaibi' },
    });
    prisma.membership.findMany.mockResolvedValue([
      {
        id: 'mem-active',
        status: MembershipStatus.ACTIVE,
        employeeId: 'EMP-100',
        user: { email: 'existing@demo.sa' },
      },
    ]);
    prisma.invite.findMany.mockResolvedValue([]);
    prisma.branch.findMany.mockResolvedValue([
      { id: 'br-1', code: 'RUH-HQ', name: 'Riyadh HQ' },
    ]);
    prisma.user.findMany.mockResolvedValue([]);
    prisma.membership.count.mockResolvedValue(1);
    prisma.invite.count.mockResolvedValue(0);
    prisma.invite.create.mockImplementation(async ({ data }: any) => ({
      id: `inv-${data.email}`,
      ...data,
    }));
    prisma.employeeImport.create.mockResolvedValue({ id: 'imp-1' });

    const csv = [
      'employee_id,first_name,last_name,email,phone,department,job_title,role,branch_code',
      'EMP-100,Ali,Existing,existing@demo.sa,+966501111111,Sales,Rep,EMPLOYEE,RUH-HQ',
      'EMP-101,Talha,Naseeb,talha@demo.sa,+966502222222,Sales,Associate,EMPLOYEE,RUH-HQ',
      'EMP-102,Bad,Email,not-an-email,,Sales,Associate,EMPLOYEE,RUH-HQ',
    ].join('\n');

    const preview = await service.preview({ csvContent: csv }, actor);
    expect(preview.totalRows).toBe(3);
    expect(preview.validCount).toBe(1);
    expect(preview.alreadyExistingCount).toBe(1);
    expect(preview.errorCount).toBe(1);
    expect(preview.exceedsSeatLimit).toBe(false);

    const committed = await service.commit(
      { csvContent: csv, sendEmails: true },
      actor,
    );
    expect(committed.createdCount).toBe(1);
    expect(committed.alreadyExistingCount).toBe(1);
    expect(committed.errorCount).toBe(1);
    expect(committed.emailsQueued).toBe(1);
    // Only talha@demo.sa received an activation email — NEVER existing@demo.sa!
    expect(queue.enqueue).toHaveBeenCalledTimes(1);
    expect(queue.enqueue.mock.calls[0][0].payloadJson.to).toBe('talha@demo.sa');
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'EMPLOYEES_CSV_IMPORTED' }),
      expect.anything(),
    );
  });

  it('rejects commit when import exceeds remaining workspace seats', async () => {
    const { prisma, service } = buildImportService();
    prisma.workspace.findUnique.mockResolvedValue({
      id: 'ws-1',
      name: 'Small Co',
      type: WorkspaceType.BUSINESS,
      planCode: WorkspacePlanCode.BUSINESS_STARTER,
      subscription: { status: 'TRIALING', seatsPurchased: 2, currentPeriodEnd: new Date(Date.now() + 86_400_000) },
    });
    prisma.membership.findUnique.mockResolvedValue({
      id: 'mem-owner',
      workspaceId: 'ws-1',
      userId: 'owner-1',
      role: MembershipRole.OWNER,
      status: MembershipStatus.ACTIVE,
      user: { fullName: 'Owner' },
    });
    prisma.membership.findMany.mockResolvedValue([
      { id: 'mem-owner', status: MembershipStatus.ACTIVE, employeeId: 'EMP-1', user: { email: 'owner@small.sa' } },
    ]);
    prisma.invite.findMany.mockResolvedValue([]);
    prisma.branch.findMany.mockResolvedValue([]);

    const csv = [
      'employee_id,first_name,last_name,email',
      'EMP-2,One,User,one@small.sa',
      'EMP-3,Two,User,two@small.sa',
    ].join('\n');

    await expect(service.commit({ csvContent: csv }, actor)).rejects.toThrow(ForbiddenException);
  });
});
