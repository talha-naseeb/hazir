import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class DirectoryService {
  constructor(private prisma: PrismaService) {}

  async getWhosOffToday(workspaceId?: string | null) {
    if (!workspaceId) {
      throw new ForbiddenException('Workspace context is required.');
    }
    const today = new Date();
    const startOfToday = new Date(today.setHours(0, 0, 0, 0));
    const endOfToday = new Date(today.setHours(23, 59, 59, 999));

    const activeLeaves = await this.prisma.leaveRequest.findMany({
      where: {
        workspaceId,
        status: 'APPROVED',
        startDate: { lte: endOfToday },
        endDate: { gte: startOfToday },
        // Deactivation rejects live requests but keeps approved history; an
        // inactive employee must not stay on the live Who's Off list.
        user: {
          isActive: true,
          memberships: { some: { workspaceId, status: 'ACTIVE' } },
        },
      },
      include: {
        user: {
          select: {
            id: true,
            employeeId: true,
            firstName: true,
            lastName: true,
            jobTitle: true,
            department: true,
            avatarUrl: true,
          },
        },
      },
      orderBy: { startDate: 'asc' },
    });

    const leaveEntries = activeLeaves.map((l) => ({
      id: l.id,
      employee: l.user,
      leaveType: l.type,
      startDate: l.startDate,
      endDate: l.endDate,
      daysCount: l.daysCount,
    }));

    // Working remotely today: approved remote-work requests covering today.
    // (Previously only leave rows were returned, so the mobile "Remote"
    // filter could never populate.)
    const todayIso = startOfToday.toISOString().slice(0, 10);
    const remoteRequests = await this.prisma.remoteWorkRequest.findMany({
      where: {
        status: 'APPROVED',
        startDateIso: { lte: todayIso },
        endDateIso: { gte: todayIso },
        user: {
          isActive: true,
          memberships: { some: { workspaceId, status: 'ACTIVE' } },
        },
      },
      include: {
        user: {
          select: {
            id: true,
            employeeId: true,
            firstName: true,
            lastName: true,
            jobTitle: true,
            department: true,
            avatarUrl: true,
          },
        },
      },
      orderBy: { startDateIso: 'asc' },
    });

    const remoteEntries = remoteRequests.map((r) => {
      const startDate = new Date(`${r.startDateIso}T00:00:00.000Z`);
      const endDate = new Date(`${r.endDateIso}T00:00:00.000Z`);
      return {
        id: r.id,
        employee: r.user,
        leaveType: 'REMOTE_WORK',
        startDate,
        endDate,
        daysCount:
          Math.round((endDate.getTime() - startDate.getTime()) / 86400000) + 1,
      };
    });

    // One entry per person: leave wins over remote if both somehow apply.
    const seen = new Set(leaveEntries.map((e) => e.employee.id));
    return [
      ...leaveEntries,
      ...remoteEntries.filter((e) => !seen.has(e.employee.id)),
    ];
  }

  async getDirectory(workspaceId?: string | null) {
    if (!workspaceId) {
      throw new ForbiddenException('Workspace context is required.');
    }
    const employees = await this.prisma.user.findMany({
      where: {
        isActive: true,
        memberships: { some: { workspaceId, status: 'ACTIVE' } },
      },
      select: {
        id: true,
        employeeId: true,
        firstName: true,
        lastName: true,
        email: true,
        phone: true,
        jobTitle: true,
        titleAr: true,
        department: true,
        departmentAr: true,
        fullNameAr: true,
        avatarUrl: true,
        avatarColor: true,
        managerId: true,
        role: true,
        branch: {
          select: { name: true, nameAr: true, code: true },
        },
      },
      orderBy: { firstName: 'asc' },
    });

    // Determine who has clocked in today
    const today = new Date();
    const startOfToday = new Date(today.setHours(0, 0, 0, 0));
    const endOfToday = new Date(today.setHours(23, 59, 59, 999));

    const todayPunches = await this.prisma.attendanceRecord.findMany({
      where: {
        workspaceId,
        timestamp: { gte: startOfToday, lte: endOfToday },
      },
    });

    // Check who is on approved leave
    const whosOff = await this.getWhosOffToday(workspaceId);
    const offUserIds = new Set(whosOff.map((w) => w.employee.id));

    return employees.map((emp) => {
      let status = 'OFFLINE';
      if (offUserIds.has(emp.id)) {
        status = 'ON_LEAVE';
      } else {
        const empPunches = todayPunches.filter((p) => p.userId === emp.id);
        const checkIn = empPunches.find((p) => p.type === 'CHECK_IN');
        const checkOut = empPunches.reverse().find((p) => p.type === 'CHECK_OUT');

        if (checkIn && !checkOut) {
          status = 'PRESENT_ON_SITE';
        } else if (checkIn && checkOut) {
          status = 'CHECKED_OUT';
        }
      }

      return {
        ...emp,
        presenceStatus: status,
      };
    });
  }
}
