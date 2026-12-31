import { BadRequestException } from '@nestjs/common';
import { AttendanceShiftsService } from './attendance-shifts.service';

/**
 * Live-test Medium fixes (2027-01-01): impossible shift times such as
 * 25:99 were accepted, and the assigned count included ended history.
 */
describe('AttendanceShiftsService', () => {
  const makeService = (prisma: any) =>
    new AttendanceShiftsService(prisma as any);

  it.each(['25:99', '24:00', '9:00', '09:60', 'ab:cd'])(
    'rejects invalid startTime %s',
    async (startTime) => {
      const service = makeService({
        shift: { create: jest.fn(), updateMany: jest.fn() },
      });
      await expect(
        service.createShift({ name: 'Bad Shift', startTime }, 'ws-1'),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it('rejects invalid endTime', async () => {
    const service = makeService({
      shift: { create: jest.fn(), updateMany: jest.fn() },
    });
    await expect(
      service.createShift(
        { name: 'Bad Shift', startTime: '09:00', endTime: '26:99' },
        'ws-1',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('accepts valid overnight times', async () => {
    const create = jest.fn(async ({ data }: any) => ({ id: 's1', ...data }));
    const service = makeService({
      shift: { create, updateMany: jest.fn() },
    });
    const shift = await service.createShift(
      { name: 'Night', startTime: '22:00', endTime: '06:00' },
      'ws-1',
    );
    expect(shift.startTime).toBe('22:00');
    expect(shift.endTime).toBe('06:00');
  });

  it('counts distinct currently-assigned users per shift', async () => {
    const service = makeService({
      shift: {
        findMany: jest.fn(async () => [
          { id: 's1', name: 'Standard' },
          { id: 's2', name: 'Night' },
        ]),
      },
      shiftAssignment: {
        findMany: jest.fn(async () => [
          { shiftId: 's1', userId: 'u1' },
          { shiftId: 's1', userId: 'u1' },
          { shiftId: 's1', userId: 'u2' },
          { shiftId: 's2', userId: 'u3' },
        ]),
      },
    });
    const shifts = await service.listShifts('ws-1');
    expect(shifts[0]._count.assignments).toBe(2);
    expect(shifts[1]._count.assignments).toBe(1);
  });
});
