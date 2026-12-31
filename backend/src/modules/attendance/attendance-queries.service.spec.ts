import { ForbiddenException } from '@nestjs/common';
import { AttendanceController } from './attendance.controller';
import { AttendanceQueriesService } from './attendance-queries.service';
import { AttendanceService } from './attendance.service';
import { PunchType } from './dto/attendance.dto';

describe('AttendanceQueriesService (W5 team manager scoping)', () => {
  const sampleDay = {
    id: 'day-1',
    userId: 'emp-1',
    workspaceId: 'ws-1',
    dateIso: '2026-10-24',
    mode: 'OFFICE',
    status: 'VERIFIED',
    firstCheckInAt: new Date('2026-10-24T06:00:00Z'),
    lastCheckOutAt: null,
    workingMinutes: 120,
    breakMinutes: 0,
    openExceptionCount: 0,
    user: {
      id: 'emp-1',
      fullName: 'Tariq Ali',
      employeeId: 'EMP-101',
      role: 'EMPLOYEE',
      department: 'Engineering',
      branch: { name: 'Riyadh HQ' },
    },
    events: [{ type: PunchType.CHECK_IN, timestamp: new Date('2026-10-24T06:00:00Z') }],
    exceptions: [],
  };

  function buildService(prismaOverrides: Record<string, unknown> = {}) {
    const prisma = {
      attendanceDay: {
        findMany: jest.fn().mockResolvedValue([sampleDay]),
      },
      attendanceRecord: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      ...prismaOverrides,
    } as any;

    return {
      service: new AttendanceQueriesService(prisma),
      prisma,
    };
  }

  describe('Workspace & manager fail-closed guards', () => {
    it('throws ForbiddenException when workspaceId is missing', async () => {
      const { service, prisma } = buildService();

      await expect(
        service.getTeamAttendance('mgr-1', '2026-10-24', null, 'MANAGER'),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        service.getTeamStatus('2026-10-24', undefined, 'hr-1', 'HR_ADMIN'),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(prisma.attendanceDay.findMany).not.toHaveBeenCalled();
      expect(prisma.attendanceRecord.findMany).not.toHaveBeenCalled();
    });

    it('fails closed with ForbiddenException when !isHrOrSuperAdmin and managerUserId is missing on getTeamAttendance', async () => {
      const { service, prisma } = buildService();

      await expect(
        service.getTeamAttendance('', '2026-10-24', 'ws-1', 'MANAGER'),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        service.getTeamAttendance(undefined as unknown as string, '2026-10-24', 'ws-1'),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(prisma.attendanceDay.findMany).not.toHaveBeenCalled();
      expect(prisma.attendanceRecord.findMany).not.toHaveBeenCalled();
    });

    it('fails closed with ForbiddenException when !isHrOrSuperAdmin and managerUserId is missing on getTeamStatus', async () => {
      const { service, prisma } = buildService();

      await expect(
        service.getTeamStatus('2026-10-24', 'ws-1', null, 'MANAGER'),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        service.getTeamStatus('2026-10-24', 'ws-1', undefined, 'EMPLOYEE'),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        service.getTeamStatus('2026-10-24', 'ws-1'),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(prisma.attendanceDay.findMany).not.toHaveBeenCalled();
      expect(prisma.attendanceRecord.findMany).not.toHaveBeenCalled();
    });
  });

  describe('Manager scoping on AttendanceDay', () => {
    it('scopes attendanceDay.findMany to user.managerId for MANAGER role', async () => {
      const { service, prisma } = buildService();

      const res = await service.getTeamAttendance('mgr-1', '2026-10-24', 'ws-1', 'MANAGER');

      expect(prisma.attendanceDay.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            dateIso: '2026-10-24',
            workspaceId: 'ws-1',
            user: { managerId: 'mgr-1' },
          },
        }),
      );
      expect(res).toEqual([
        expect.objectContaining({
          employeeId: 'EMP-101',
          fullName: 'Tariq Ali',
          branchName: 'Riyadh HQ',
          currentStatus: 'CHECKED_IN',
        }),
      ]);
    });

    it('scopes attendanceDay.findMany to user.managerId when actorRole is omitted or non-elevated', async () => {
      const { service, prisma } = buildService();

      await service.getTeamAttendance('mgr-2', '2026-10-24', 'ws-1');
      await service.getTeamStatus('2026-10-24', 'ws-1', 'mgr-3', 'EMPLOYEE');

      expect(prisma.attendanceDay.findMany).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          where: {
            dateIso: '2026-10-24',
            workspaceId: 'ws-1',
            user: { managerId: 'mgr-2' },
          },
        }),
      );
      expect(prisma.attendanceDay.findMany).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          where: {
            dateIso: '2026-10-24',
            workspaceId: 'ws-1',
            user: { managerId: 'mgr-3' },
          },
        }),
      );
    });
  });

  describe('Elevated roles workspace-wide visibility', () => {
    it.each(['HR_ADMIN', 'SUPER_ADMIN', 'OWNER'])(
      'allows workspace-wide team visibility without managerId filter for %s',
      async (role) => {
        const { service, prisma } = buildService();

        await service.getTeamAttendance('admin-1', '2026-10-24', 'ws-1', role);
        await service.getTeamStatus('2026-10-24', 'ws-1', null, role);

        expect(prisma.attendanceDay.findMany).toHaveBeenNthCalledWith(
          1,
          expect.objectContaining({
            where: {
              dateIso: '2026-10-24',
              workspaceId: 'ws-1',
            },
          }),
        );
        expect(prisma.attendanceDay.findMany).toHaveBeenNthCalledWith(
          2,
          expect.objectContaining({
            where: {
              dateIso: '2026-10-24',
              workspaceId: 'ws-1',
            },
          }),
        );
      },
    );
  });

  describe('AttendanceRecord fallback scoping', () => {
    it('scopes attendanceRecord.findMany to user.managerId for MANAGER when attendanceDay is unavailable', async () => {
      const fallbackRecord = {
        id: 'rec-1',
        userId: 'emp-1',
        dateIso: '2026-10-24',
        workspaceId: 'ws-1',
        user: { fullName: 'Tariq Ali', employeeId: 'EMP-101', role: 'EMPLOYEE', department: 'Engineering' },
      };
      const { service, prisma } = buildService({
        attendanceDay: undefined,
        attendanceRecord: {
          findMany: jest.fn().mockResolvedValue([fallbackRecord]),
        },
      });

      const res = await service.getTeamAttendance('mgr-1', '2026-10-24', 'ws-1', 'MANAGER');

      expect(prisma.attendanceRecord.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            dateIso: '2026-10-24',
            workspaceId: 'ws-1',
            user: { managerId: 'mgr-1' },
          },
        }),
      );
      expect(res).toEqual([fallbackRecord]);
    });

    it('keeps attendanceRecord.findMany workspace-wide for HR_ADMIN/SUPER_ADMIN/OWNER', async () => {
      const { service, prisma } = buildService({
        attendanceDay: undefined,
        attendanceRecord: {
          findMany: jest.fn().mockResolvedValue([]),
        },
      });

      await service.getTeamAttendance('hr-1', '2026-10-24', 'ws-1', 'HR_ADMIN');
      await service.getTeamStatus('2026-10-24', 'ws-1', undefined, 'OWNER');

      expect(prisma.attendanceRecord.findMany).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          where: {
            dateIso: '2026-10-24',
            workspaceId: 'ws-1',
          },
        }),
      );
      expect(prisma.attendanceRecord.findMany).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          where: {
            dateIso: '2026-10-24',
            workspaceId: 'ws-1',
          },
        }),
      );
    });
  });

  describe('Controller & AttendanceService facade wiring', () => {
    it('passes user.workspaceRole ?? user.role from controller through AttendanceService to AttendanceQueriesService', async () => {
      const attendanceServiceMock = {
        getTeamAttendance: jest.fn().mockResolvedValue([]),
      };
      const controller = new AttendanceController(attendanceServiceMock as any);

      await controller.getTeamAttendance(
        {
          id: 'mgr-1',
          employeeId: 'EMP-M1',
          email: 'mgr@example.com',
          role: 'EMPLOYEE',
          workspaceRole: 'MANAGER',
          workspaceId: 'ws-1',
          name: 'Manager User',
        },
        '2026-10-24',
      );
      await controller.getTeamAttendance(
        {
          id: 'hr-1',
          employeeId: 'EMP-H1',
          email: 'hr@example.com',
          role: 'HR_ADMIN',
          workspaceRole: null,
          workspaceId: 'ws-1',
          name: 'HR User',
        },
        '2026-10-24',
      );

      expect(attendanceServiceMock.getTeamAttendance).toHaveBeenNthCalledWith(
        1,
        'mgr-1',
        '2026-10-24',
        'ws-1',
        'MANAGER',
      );
      expect(attendanceServiceMock.getTeamAttendance).toHaveBeenNthCalledWith(
        2,
        'hr-1',
        '2026-10-24',
        'ws-1',
        'HR_ADMIN',
      );
    });

    it('forwards actorRole and managerUserId through AttendanceService facade', async () => {
      const prisma = {
        attendanceDay: { findMany: jest.fn().mockResolvedValue([]) },
        attendanceRecord: { findMany: jest.fn().mockResolvedValue([]) },
      } as any;
      const config = { get: jest.fn() } as any;
      const attestation = { verify: jest.fn() } as any;
      const facade = new AttendanceService(prisma, config, attestation);

      await facade.getTeamAttendance('mgr-1', '2026-10-24', 'ws-1', 'MANAGER');
      await facade.getTeamStatus('2026-10-24', 'ws-1', null, 'HR_ADMIN');

      expect(prisma.attendanceDay.findMany).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          where: {
            dateIso: '2026-10-24',
            workspaceId: 'ws-1',
            user: { managerId: 'mgr-1' },
          },
        }),
      );
      expect(prisma.attendanceDay.findMany).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          where: {
            dateIso: '2026-10-24',
            workspaceId: 'ws-1',
          },
        }),
      );
    });
  });
});
