import { DirectoryService } from './directory.service';

describe('DirectoryService.getWhosOffToday', () => {
  it('includes approved leave AND approved remote work covering today', async () => {
    const prisma: any = {
      leaveRequest: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'leave-1',
            type: 'ANNUAL',
            startDate: new Date(),
            endDate: new Date(),
            daysCount: 4,
            user: { id: 'u1', firstName: 'Huda', lastName: 'Alrashid' },
          },
        ]),
      },
      remoteWorkRequest: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'remote-1',
            startDateIso: new Date().toISOString().slice(0, 10),
            endDateIso: new Date().toISOString().slice(0, 10),
            user: { id: 'u2', firstName: 'Reem', lastName: 'Alotaibi' },
          },
          {
            id: 'remote-dup',
            startDateIso: new Date().toISOString().slice(0, 10),
            endDateIso: new Date().toISOString().slice(0, 10),
            user: { id: 'u1', firstName: 'Huda', lastName: 'Alrashid' },
          },
        ]),
      },
    };
    const service = new DirectoryService(prisma);
    const result = await service.getWhosOffToday('ws-1');
    expect(result).toHaveLength(2);
    expect(result.map((r: any) => r.leaveType)).toEqual([
      'ANNUAL',
      'REMOTE_WORK',
    ]);
    const remoteWhere = prisma.remoteWorkRequest.findMany.mock.calls[0][0].where;
    expect(remoteWhere.status).toBe('APPROVED');
  });
});
