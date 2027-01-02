import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { getLocalDateIso, RIYADH_TIMEZONE } from '../../common/utils/timezone.util';
import { CreateBranchDto, UpdateBranchDto } from './dto/branches.dto';

@Injectable()
export class BranchesService {
  constructor(private prisma: PrismaService) {}

  async findAll(workspaceId?: string | null) {
    if (!workspaceId) {
      throw new ForbiddenException('Workspace context is required.');
    }
    return this.prisma.branch.findMany({
      where: { isActive: true, workspaceId },
      orderBy: { name: 'asc' },
    });
  }

  async findById(id: string, workspaceId?: string | null) {
    if (!workspaceId) {
      throw new ForbiddenException('Workspace context is required.');
    }
    const branch = await this.prisma.branch.findFirst({
      where: { id, workspaceId },
      include: {
        users: {
          select: {
            id: true,
            employeeId: true,
            firstName: true,
            lastName: true,
            role: true,
            department: true,
          },
        },
      },
    });

    if (!branch) {
      throw new NotFoundException(`Branch with ID ${id} not found.`);
    }

    return branch;
  }

  async findAllForAdmin(workspaceId?: string | null) {
    if (!workspaceId) {
      throw new ForbiddenException('Workspace context is required.');
    }

    const workspace = await this.prisma.workspace?.findUnique?.({
      where: { id: workspaceId },
      select: { timezone: true },
    });
    const timezone = workspace?.timezone || RIYADH_TIMEZONE;
    const todayIso = getLocalDateIso(new Date(), timezone);

    const [branches, todayCheckIns] = await Promise.all([
      this.prisma.branch.findMany({
        where: { isActive: true, workspaceId },
        orderBy: { name: 'asc' },
        include: {
          _count: {
            select: {
              users: {
                where: {
                  isActive: true,
                  memberships: { some: { workspaceId, status: 'ACTIVE' } },
                },
              },
            },
          },
        },
      }),
      this.prisma.attendanceRecord.findMany({
        where: {
          workspaceId,
          dateIso: todayIso,
          type: 'CHECK_IN',
          status: { not: 'REJECTED' },
          branchId: { not: null },
        },
        select: { branchId: true, userId: true },
      }),
    ]);

    const distinctUsersByBranch = new Map<string, Set<string>>();
    for (const record of todayCheckIns) {
      if (!record.branchId) continue;
      let set = distinctUsersByBranch.get(record.branchId);
      if (!set) {
        set = new Set<string>();
        distinctUsersByBranch.set(record.branchId, set);
      }
      set.add(record.userId);
    }

    return branches.map((branch) => ({
      ...branch,
      _count: {
        users: branch._count.users,
        attendance: distinctUsersByBranch.get(branch.id)?.size ?? 0,
      },
    }));
  }

  async create(createDto: CreateBranchDto, actorUserId?: string, workspaceId?: string | null) {
    if (!workspaceId) {
      throw new ForbiddenException('Workspace context is required.');
    }
    // H6 (QA 2027-01-01): duplicate (workspaceId, name|code) hit the DB
    // unique constraint and surfaced as a 500. Pre-check for a clean 409
    // and still translate a racing P2002 the same way.
    const duplicate = await this.prisma.branch.findFirst({
      where: {
        workspaceId,
        OR: [
          { name: createDto.name },
          ...(createDto.code ? [{ code: createDto.code }] : []),
        ],
      },
      select: { id: true, name: true, code: true },
    });
    if (duplicate) {
      throw new ConflictException(
        duplicate.name === createDto.name
          ? `A branch named "${createDto.name}" already exists in this workspace.`
          : `A branch with code "${createDto.code}" already exists in this workspace.`,
      );
    }
    let created;
    try {
      created = await this.prisma.branch.create({
        data: {
          ...createDto,
          workspaceId,
          nameAr: createDto.nameAr || createDto.name,
          cityAr: createDto.cityAr || createDto.city,
          geofenceRadiusMeters: createDto.geofenceRadiusMeters ?? 150,
          radiusMeters: createDto.geofenceRadiusMeters ?? 150,
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'A branch with this name or code already exists in this workspace.',
        );
      }
      throw error;
    }
    if (this.prisma.auditLog?.create) {
      await this.prisma.auditLog.create({
        data: {
          workspaceId,
          actorUserId: actorUserId ?? null,
          action: 'BRANCH_CREATED',
          resource: 'Branch',
          detailsJson: {
            branchId: created.id,
            name: created.name,
            city: created.city,
            geofenceRadiusMeters: created.geofenceRadiusMeters,
          },
        },
      });
    }
    return created;
  }

  async update(id: string, updateDto: UpdateBranchDto, actorUserId?: string, workspaceId?: string | null) {
    if (!workspaceId) {
      throw new ForbiddenException('Workspace context is required.');
    }
    await this.findById(id, workspaceId);
    const updated = await this.prisma.branch.update({
      where: { id },
      data: {
        ...updateDto,
        ...(updateDto.geofenceRadiusMeters !== undefined
          ? { radiusMeters: updateDto.geofenceRadiusMeters }
          : {}),
      },
    });
    if (this.prisma.auditLog?.create) {
      await this.prisma.auditLog.create({
        data: {
          workspaceId,
          actorUserId: actorUserId ?? null,
          action: 'BRANCH_UPDATED',
          resource: 'Branch',
          detailsJson: {
            branchId: updated.id,
            name: updated.name,
            geofenceRadiusMeters: updated.geofenceRadiusMeters,
          },
        },
      });
    }
    return updated;
  }

  async remove(id: string, actorUserId?: string, workspaceId?: string | null) {
    if (!workspaceId) {
      throw new ForbiddenException('Workspace context is required.');
    }
    const branch = await this.findById(id, workspaceId);

    // H2 (QA 2027-01-01): deleting a branch silently unassigned every
    // employee on it. Refuse while staff are assigned (active members of
    // this workspace); HR must reassign them first.
    const assignedStaff = await this.prisma.user.count({
      where: {
        branchId: id,
        memberships: { some: { workspaceId, status: 'ACTIVE' } },
      },
    });
    if (assignedStaff > 0) {
      throw new ConflictException(
        `Cannot delete branch "${branch.name}": ${assignedStaff} staff member(s) are still assigned. Reassign them to another branch first.`,
      );
    }

    if (this.prisma.user?.updateMany) {
      await this.prisma.user.updateMany({
        where: {
          branchId: id,
          memberships: { some: { workspaceId, status: 'ACTIVE' } },
        },
        data: { branchId: null },
      });
    }
    if (this.prisma.attendanceRecord?.updateMany) {
      await this.prisma.attendanceRecord.updateMany({
        where: { branchId: id, workspaceId },
        data: { branchId: null },
      });
    }

    await this.prisma.branch.delete({
      where: { id },
    });

    if (this.prisma.auditLog?.create) {
      await this.prisma.auditLog.create({
        data: {
          workspaceId,
          actorUserId: actorUserId ?? null,
          action: 'BRANCH_DELETED',
          resource: 'Branch',
          detailsJson: {
            branchId: branch.id,
            name: branch.name,
            code: branch.code,
            city: branch.city,
            unassignedEmployeesCount: branch.users?.length ?? 0,
          },
        },
      });
    }

    return {
      deleted: true,
      id: branch.id,
      name: branch.name,
      unassignedEmployeesCount: branch.users?.length ?? 0,
    };
  }
}
