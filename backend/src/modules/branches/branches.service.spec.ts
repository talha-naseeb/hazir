import { BranchesService } from './branches.service';

describe('BranchesService.findAllForAdmin', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('uses workspace timezone for todayIso and counts distinct non-rejected CHECK_IN users', async () => {
    // 2027-01-01T21:30:00Z is 2027-01-02 00:30 in Asia/Riyadh (UTC+3).
    jest.useFakeTimers().setSystemTime(new Date('2027-01-01T21:30:00.000Z'));

    const findManyAttendance = jest.fn(async () => [
      // Same employee checked in twice at branch-1 -> counts as 1
      { branchId: 'branch-1', userId: 'u-1' },
      { branchId: 'branch-1', userId: 'u-1' },
      // Second distinct employee at branch-1 -> total 2
      { branchId: 'branch-1', userId: 'u-2' },
    ]);

    const prisma: any = {
      workspace: {
        findUnique: jest.fn(async () => ({ timezone: 'Asia/Riyadh' })),
      },
      branch: {
        findMany: jest.fn(async () => [
          { id: 'branch-1', name: 'Riyadh HQ', _count: { users: 10 } },
          { id: 'branch-2', name: 'Jeddah Hub', _count: { users: 5 } },
        ]),
      },
      attendanceRecord: {
        findMany: findManyAttendance,
      },
    };

    const service = new BranchesService(prisma);
    const result = await service.findAllForAdmin('ws-1');

    expect(findManyAttendance).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          workspaceId: 'ws-1',
          dateIso: '2027-01-02',
          type: 'CHECK_IN',
          status: { not: 'REJECTED' },
        }),
      }),
    );

    expect(result).toEqual([
      { id: 'branch-1', name: 'Riyadh HQ', _count: { users: 10, attendance: 2 } },
      { id: 'branch-2', name: 'Jeddah Hub', _count: { users: 5, attendance: 0 } },
    ]);
  });
});
