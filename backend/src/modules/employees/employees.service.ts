import {
  Injectable,
  NotFoundException,
  ConflictException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../../common/services/audit.service';
import { SessionService } from '../auth/session.service';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { OrganizationGuardService } from './organization-guard.service';
import { OutboxQueueService } from '../queue/outbox-queue.service';
import { lockWorkspaceRow } from '../workspaces/seat-consumption';
import { assertWorkspaceWriteAllowed } from '../workspaces/trial.util';
import { CreateEmployeeDto, UpdateEmployeeDto, UpdateMyProfileDto } from './dto/employees.dto';
import {
  AdminEmployeeQueryDto,
  EmployeeStatusFilter,
} from './dto/employee-admin.dto';
import { generateTemporaryPassword } from './credentials.util';
import {
  buildEmployeePasswordResetEmail,
  buildEmployeeWelcomeEmail,
} from '../../common/templates/email-templates';
import {
  ListQueryOptions,
  resolveListPagination,
} from '../../common/utils/pagination.util';

export interface EmployeeRequester {
  id: string;
  role: string;
  workspaceId?: string | null;
}

const FULL_PROFILE_ROLES = new Set(['HR_ADMIN', 'SUPER_ADMIN']);

/**
 * Colleagues may see the work profile needed for the directory and org chart,
 * but never compensation, identity numbers, leave balances or credentials.
 */
const LIMITED_PROFILE_SELECT = {
  id: true,
  employeeId: true,
  firstName: true,
  lastName: true,
  fullName: true,
  fullNameAr: true,
  jobTitle: true,
  titleAr: true,
  department: true,
  departmentAr: true,
  email: true,
  phone: true,
  avatarUrl: true,
  avatarInitials: true,
  avatarPresetId: true,
  avatarColor: true,
  branch: {
    select: { id: true, name: true, nameAr: true, code: true },
  },
  manager: {
    select: { id: true, firstName: true, lastName: true, jobTitle: true },
  },
  directReports: {
    select: {
      id: true,
      employeeId: true,
      firstName: true,
      lastName: true,
      jobTitle: true,
      avatarUrl: true,
    },
  },
};

@Injectable()
export class EmployeesService {
  constructor(
    private prisma: PrismaService,
    private organizationGuard: OrganizationGuardService,
    private sessionService: SessionService,
    private audit: AuditService,
    private queue: OutboxQueueService,
  ) {}

  async findAll(
    query?: {
      search?: string;
      department?: string;
      branchId?: string;
    } & ListQueryOptions,
    workspaceId?: string | null,
  ) {
    const wsId = this.requireWorkspaceId(workspaceId);
    const where: any = {
      isActive: true,
      memberships: { some: { workspaceId: wsId, status: 'ACTIVE' } },
    };

    if (query?.department) {
      where.department = query.department;
    }

    if (query?.branchId) {
      where.branchId = query.branchId;
    }

    if (query?.search) {
      where.OR = [
        { firstName: { contains: query.search, mode: 'insensitive' } },
        { lastName: { contains: query.search, mode: 'insensitive' } },
        { employeeId: { contains: query.search, mode: 'insensitive' } },
        { email: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    // Phase E (WS4): the directory list was uncapped; it stays uncapped by
    // default (mobile directory expects the full roster) and gains
    // ?limit=&offset= paging for large workspaces.
    const page = resolveListPagination(query);
    return this.prisma.user.findMany({
      where,
      select: {
        id: true,
        employeeId: true,
        firstName: true,
        lastName: true,
        email: true,
        phone: true,
        department: true,
        jobTitle: true,
        role: true,
        isSaudi: true,
        avatarUrl: true,
        branch: {
          select: { id: true, name: true, nameAr: true, code: true },
        },
        manager: {
          select: { id: true, firstName: true, lastName: true, employeeId: true },
        },
      },
      orderBy: { employeeId: 'asc' },
      take: page.take,
      skip: page.skip,
    });
  }

  async findById(id: string, requester: EmployeeRequester) {
    // Non-self access is tenant-scoped: the target must be an active member
    // of the caller's workspace, otherwise the employee is treated as not
    // found (no cross-tenant existence leak).
    if (requester.id !== id) {
      const wsId = this.requireWorkspaceId(requester.workspaceId);
      await this.assertUserInWorkspace(id, wsId);
    }

    const canViewFullProfile =
      requester.id === id || FULL_PROFILE_ROLES.has(requester.role);

    if (!canViewFullProfile) {
      const limitedUser = await this.prisma.user.findUnique({
        where: { id },
        select: LIMITED_PROFILE_SELECT,
      });

      if (!limitedUser) {
        throw new NotFoundException(`Employee ${id} not found.`);
      }

      return limitedUser;
    }

    const user = await this.prisma.user.findUnique({
      where: { id },
      include: {
        branch: true,
        manager: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            jobTitle: true,
            email: true,
          },
        },
        directReports: {
          select: {
            id: true,
            employeeId: true,
            firstName: true,
            lastName: true,
            jobTitle: true,
            avatarUrl: true,
          },
        },
        leaveBalances: true,
      },
    });

    if (!user) {
      throw new NotFoundException(`Employee ${id} not found.`);
    }

    const { passwordHash, ...safeUser } = user;
    return safeUser;
  }

  private requireWorkspaceId(workspaceId?: string | null): string {
    if (!workspaceId) {
      throw new ForbiddenException('Workspace context is required.');
    }
    return workspaceId;
  }

  private async assertUserInWorkspace(
    userId: string,
    workspaceId: string,
    options: { includeInactive?: boolean } = {},
  ) {
    const membership = await this.prisma.membership.findFirst({
      where: {
        workspaceId,
        userId,
        ...(options.includeInactive ? {} : { status: 'ACTIVE' as const }),
      },
      select: { id: true },
    });
    if (!membership) {
      throw new NotFoundException(`Employee ${userId} not found.`);
    }
  }

  private async ensureEmployeeExists(id: string) {
    const employee = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true },
    });

    if (!employee) {
      throw new NotFoundException(`Employee ${id} not found.`);
    }
  }

  async findAllForAdmin(query: AdminEmployeeQueryDto, workspaceId?: string | null) {
    const wsId = this.requireWorkspaceId(workspaceId);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    const where: any = {
      memberships: { some: { workspaceId: wsId, status: 'ACTIVE' } },
    };

    if (query.status === EmployeeStatusFilter.ACTIVE) where.isActive = true;
    if (query.status === EmployeeStatusFilter.INACTIVE) where.isActive = false;

    if (query.department) where.department = query.department;
    if (query.branchId) where.branchId = query.branchId;
    const term = query.search?.trim();
    if (term) {
      where.OR = [
        { firstName: { contains: term, mode: 'insensitive' } },
        { lastName: { contains: term, mode: 'insensitive' } },
        { employeeId: { contains: term, mode: 'insensitive' } },
        { email: { contains: term, mode: 'insensitive' } },
        { jobTitle: { contains: term, mode: 'insensitive' } },
      ];
    }

    const direction = query.direction ?? 'asc';
    const orderBy: Prisma.UserOrderByWithRelationInput[] =
      query.sort === 'name'
        ? [{ lastName: direction }, { firstName: direction }, { employeeId: 'asc' }]
        : query.sort === 'department'
          ? [{ department: direction }, { employeeId: 'asc' }]
          : query.sort === 'status'
            ? [{ isActive: direction }, { employeeId: 'asc' }]
            : [{ employeeId: direction }];

    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          employeeId: true,
          firstName: true,
          lastName: true,
          email: true,
          phone: true,
          department: true,
          jobTitle: true,
          role: true,
          isSaudi: true,
          isActive: true,
          nationalId: true,
          iqamaNumber: true,
          basicSalarySar: true,
          housingAllowanceSar: true,
          transportAllowanceSar: true,
          avatarUrl: true,
          isRemoteAllowed: true,
          mustChangePassword: true,
          branch: { select: { id: true, name: true, nameAr: true, code: true } },
          manager: { select: { id: true, firstName: true, lastName: true } },
        },
      }),
      this.prisma.user.count({ where }),
    ]);

    return { items, total, page, pageSize };
  }

  private async assertWorkspaceSeatAvailable(
    workspaceId?: string | null,
    tx?: Prisma.TransactionClient,
  ) {
    const db: any = tx ?? this.prisma;
    if (!workspaceId || !db.workspace?.findUnique) return;
    // R3: when called inside the consuming transaction, lock the
    // workspace row first so the seat count cannot change between
    // this check and the membership insert. The pre-transaction call
    // remains as an early advisory check preserving error ordering;
    // this in-transaction call is the authoritative one.
    if (tx) {
      await lockWorkspaceRow(tx, workspaceId);
    }
    const ws = await db.workspace.findUnique({
      where: { id: workspaceId },
      include: { subscription: true },
    });
    if (!ws) return;
    if (ws.type === 'PERSONAL') {
      throw new ForbiddenException({
        code: 'PLAN_SEAT_LIMIT',
        message: 'Personal workspaces cannot add team members. Convert to a Business workspace first.',
      });
    }
    const subStatus = ws.subscription?.status ?? 'ACTIVE';
    if (subStatus !== 'ACTIVE' && subStatus !== 'TRIALING') {
      throw new ForbiddenException({
        code: 'SUBSCRIPTION_INACTIVE',
        message: 'Workspace subscription is not active.',
      });
    }
    assertWorkspaceWriteAllowed(ws.subscription);
    const seatLimit = ws.subscription?.seatsPurchased;
    if (typeof seatLimit === 'number' && seatLimit > 0) {
      const usedSeats = await db.membership.count({
        where: { workspaceId, status: 'ACTIVE' },
      });
      if (usedSeats >= seatLimit) {
        throw new ForbiddenException({
          code: 'PLAN_SEAT_LIMIT',
          message: `Workspace seat limit (${seatLimit}) reached. Upgrade seats to add more employees.`,
        });
      }
    }
  }

  async create(dto: CreateEmployeeDto, actor: AuthenticatedUser) {
    // Admin create flow: fail closed without a workspace context so the new
    // employee, membership and leave balances are always tenant-scoped.
    this.requireWorkspaceId(actor.workspaceId);
    // H1 (QA 2027-01-01): role allowlist by actor rank. actor.role here is
    // the ACTIVE-workspace role (OWNER arrives mapped to SUPER_ADMIN), so
    // the old check let a workspace Owner mint a global SUPER_ADMIN who
    // became another OWNER. SUPER_ADMIN is never grantable through
    // employee creation (platform onboarding / member-role OWNER are the
    // ownership paths), and HR_ADMINs may only create EMPLOYEE/MANAGER —
    // mirroring the member-update and invite guards.
    if (dto.role === 'SUPER_ADMIN') {
      throw new ForbiddenException(
        'SUPER_ADMIN cannot be granted through employee creation.',
      );
    }
    if (dto.role === 'HR_ADMIN' && actor.role !== 'SUPER_ADMIN') {
      throw new ForbiddenException(
        'Only a Workspace Owner can create an HR Admin.',
      );
    }
    if (actor.role !== 'SUPER_ADMIN' && actor.role !== 'HR_ADMIN') {
      throw new ForbiddenException(
        'Only a Workspace Owner or HR Admin can create employees.',
      );
    }
    await this.assertWorkspaceSeatAvailable(actor.workspaceId);

    const existingEmail = await this.prisma.user.findFirst({
      where: { email: dto.email.toLowerCase() },
      select: { id: true, email: true },
    });
    if (existingEmail) {
      throw new ConflictException(`An employee with email ${dto.email} already exists.`);
    }

    // Scope employeeId uniqueness to this workspace so separate client companies
    // can both use IDs like "EMP-1001" without colliding across tenants.
    const existingWsEmpId = await this.prisma.membership.findFirst({
      where: {
        workspaceId: actor.workspaceId!,
        employeeId: dto.employeeId,
      },
      select: { id: true },
    });
    if (existingWsEmpId) {
      throw new ConflictException(`Employee ID ${dto.employeeId} is already in use in this workspace.`);
    }

    // Keep global User.employeeId unique internally if another tenant already holds it.
    let userEmployeeId = dto.employeeId;
    const globalEmpIdTaken = await this.prisma.user.findFirst({
      where: { employeeId: dto.employeeId },
      select: { id: true },
    });
    if (globalEmpIdTaken) {
      userEmployeeId = `${dto.employeeId}-${randomBytes(2).toString('hex').toUpperCase()}`;
    }

    if (dto.branchId && actor.workspaceId) {
      const branch = await this.prisma.branch.findFirst({
        where: { id: dto.branchId, workspaceId: actor.workspaceId },
        select: { id: true },
      });
      if (!branch) {
        throw new BadRequestException('The selected branch does not exist in this workspace.');
      }
    }

    if (dto.managerId) {
      const manager = await this.prisma.user.findUnique({
        where: { id: dto.managerId },
        select: { isActive: true },
      });
      if (!manager) {
        throw new BadRequestException('The selected manager does not exist.');
      }
      if (!manager.isActive) {
        throw new BadRequestException('The selected manager is not active.');
      }
      if (actor.workspaceId) {
        const managerMember = await this.prisma.membership.findFirst({
          where: {
            workspaceId: actor.workspaceId,
            userId: dto.managerId,
            status: 'ACTIVE',
          },
          select: { id: true },
        });
        if (!managerMember) {
          throw new BadRequestException('The selected manager does not belong to this workspace.');
        }
      }
    }

    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await bcrypt.hash(temporaryPassword, 10);
    const year = new Date().getFullYear();
    const balances = dto.initialLeaveBalances?.length
      ? dto.initialLeaveBalances
      : [
          { leaveType: 'ANNUAL', totalDays: 30 },
          { leaveType: 'SICK', totalDays: 30 },
          { leaveType: 'HAJJ', totalDays: 10 },
          { leaveType: 'PATERNITY', totalDays: 3 },
        ];

    const employee = await this.prisma.$transaction(async (tx) => {
      await this.assertWorkspaceSeatAvailable(actor.workspaceId, tx);
      const created = await tx.user.create({
        data: {
          employeeId: userEmployeeId,
          email: dto.email.toLowerCase(),
          passwordHash,
          mustChangePassword: true,
          role: dto.role,
          firstName: dto.firstName,
          lastName: dto.lastName,
          fullName: `${dto.firstName} ${dto.lastName}`,
          fullNameAr: dto.fullNameAr ?? `${dto.firstName} ${dto.lastName}`,
          jobTitle: dto.jobTitle,
          titleAr: dto.titleAr,
          department: dto.department,
          departmentAr: dto.departmentAr,
          phone: dto.phone ?? '',
          isSaudi: dto.isSaudi,
          nationalId: dto.nationalId,
          iqamaNumber: dto.iqamaNumber,
          basicSalarySar: dto.basicSalarySar,
          housingAllowanceSar: dto.housingAllowanceSar ?? 0,
          transportAllowanceSar: dto.transportAllowanceSar ?? 0,
          branchId: dto.branchId,
          managerId: dto.managerId,
          isRemoteAllowed: dto.isRemoteAllowed ?? false,
          remoteGrantedById: dto.isRemoteAllowed ? actor.id : null,
          remoteGrantedAt: dto.isRemoteAllowed ? new Date() : null,
          canAccessWebAdmin:
            dto.role === 'HR_ADMIN' || dto.role === 'SUPER_ADMIN',
        },
      });
      await tx.leaveBalance.createMany({
        data: balances.map((balance) => ({
          workspaceId: actor.workspaceId as string,
          userId: created.id,
          leaveType: balance.leaveType,
          totalDays: balance.totalDays,
          usedDays: 0,
          year,
        })),
      });
      if (actor.workspaceId) {
        const membershipRole =
          dto.role === 'SUPER_ADMIN'
            ? 'OWNER'
            : dto.role === 'HR_ADMIN'
              ? 'HR_ADMIN'
              : dto.role === 'MANAGER'
                ? 'MANAGER'
                : 'EMPLOYEE';
        await tx.membership.upsert({
          where: {
            workspaceId_userId: { workspaceId: actor.workspaceId, userId: created.id },
          },
          update: {},
          create: {
            workspaceId: actor.workspaceId,
            userId: created.id,
            role: membershipRole,
            status: 'ACTIVE',
            employeeId: created.employeeId,
            jobTitle: created.jobTitle,
            titleAr: created.titleAr,
            department: created.department,
            departmentAr: created.departmentAr,
            branchId: created.branchId,
            basicSalarySar: created.basicSalarySar,
            housingAllowanceSar: created.housingAllowanceSar,
            transportAllowanceSar: created.transportAllowanceSar,
            isRemoteAllowed: created.isRemoteAllowed,
          },
        });
      }
      if ((tx as any).onboardingTask?.createMany) {
        await (tx as any).onboardingTask.createMany({
          data: [
            { workspaceId: actor.workspaceId ?? null, userId: created.id, flow: 'ONBOARDING', title: 'Upload National ID / Iqama & Passport', category: 'DOCS' },
            { workspaceId: actor.workspaceId ?? null, userId: created.id, flow: 'ONBOARDING', title: 'Verify Bank IBAN for WPS Payroll', category: 'FINANCE' },
            { workspaceId: actor.workspaceId ?? null, userId: created.id, flow: 'ONBOARDING', title: 'Provision Work Email & Device Access', category: 'IT' },
          ],
        });
      }
      await this.audit.record(
        {
          workspaceId: actor.workspaceId,
          actorUserId: actor.id,
          action: 'EMPLOYEE_CREATED',
          resource: 'User',
          details: { employeeId: created.employeeId, role: created.role },
        },
        tx,
      );
        const rendered = buildEmployeeWelcomeEmail({
          fullName: created.fullName,
          employeeId: created.employeeId,
          email: created.email,
          temporaryPassword,
        });
        await this.queue.enqueue({
          // R1: welcome-email outbox row inside the creation transaction.
          idempotencyKey: `EMAIL:WELCOME:${created.id}`,
          provider: 'EMAIL',
          eventType: 'EMPLOYEE_WELCOME_EMAIL',
          resourceId: created.id,
          payloadJson: {
            to: created.email,
            employeeId: created.employeeId,
            fullName: created.fullName,
            role: created.role,
            workspaceId: actor.workspaceId ?? null,
            subject: rendered.subject,
            message: rendered.message,
            html: rendered.html,
            mustChangePassword: true,
          },
        }, tx);
        await (tx as any).notification?.create({
          data: {
            userId: created.id,
            actorId: actor.id,
            type: 'SYSTEM',
            title: 'Welcome to Hazir',
            titleAr: 'مرحباً بك في حاضر',
            body: `Your Hazir account (${created.employeeId}) is ready. Please change your temporary password on first sign-in.`,
            bodyAr: `تم إعداد حسابك في حاضر (${created.employeeId}). يرجى تغيير كلمة المرور المؤقتة عند تسجيل الدخول الأول.`,
            dataJson: { action: 'EMPLOYEE_CREATED', emailQueued: true },
          },
        });
      return created;
    });

    const { passwordHash: _, ...safeUser } = employee;
    return {
      employee: safeUser,
      ...(process.env.NODE_ENV !== 'production' ? { temporaryPassword } : {}),
      emailNotificationDispatched: true,
    };
  }

  /** Self-service profile update: caller can only edit their own record. */
  async updateMyProfile(dto: UpdateMyProfileDto, actor: AuthenticatedUser) {
    const wsId = this.requireWorkspaceId(actor.workspaceId);
    await this.assertUserInWorkspace(actor.id, wsId);
    const data: Record<string, unknown> = {};
    if (dto.fullName !== undefined) {
      const fullName = dto.fullName.trim().replace(/\s+/g, ' ');
      const parts = fullName.split(' ');
      data.fullName = fullName;
      data.firstName = parts[0];
      data.lastName = parts.slice(1).join(' ') || parts[0];
    }
    if (dto.phone !== undefined) data.phone = dto.phone.trim();
    if (dto.avatarUrl !== undefined) data.avatarUrl = dto.avatarUrl;
    const updated = await this.prisma.user.update({
      where: { id: actor.id },
      data,
    });
    await this.audit.record({
      actorUserId: actor.id,
      action: 'PROFILE_UPDATED',
      resource: 'User',
      details: { employeeId: updated.employeeId, fields: Object.keys(data) },
    });
    const { passwordHash, ...safeUser } = updated;
    return safeUser;
  }

  async update(
    id: string,
    dto: UpdateEmployeeDto,
    actor: AuthenticatedUser,
    workspaceId?: string | null,
  ) {
    const wsId = this.requireWorkspaceId(workspaceId ?? actor.workspaceId);
    await this.assertUserInWorkspace(id, wsId);
    const data: any = { ...dto };
    if (dto.firstName || dto.lastName) {
      const current = await this.prisma.user.findUniqueOrThrow({
        where: { id },
        select: { firstName: true, lastName: true },
      });
      const firstName = dto.firstName ?? current.firstName;
      const lastName = dto.lastName ?? current.lastName;
      data.fullName = `${firstName} ${lastName}`;
    }
    const updated = await this.prisma.user.update({ where: { id }, data });
    await this.audit.record({
      actorUserId: actor.id,
      action: 'EMPLOYEE_UPDATED',
      resource: 'User',
      details: { employeeId: updated.employeeId, fields: Object.keys(dto) },
    });
    const { passwordHash, ...safeUser } = updated;
    return safeUser;
  }

  /**
   * Deactivating a person is one transaction: a surviving Super Admin is
   * guaranteed, live leave requests are cancelled, the account is switched off
   * and the audit trail is written together with those changes. Sessions are
   * revoked only once the transaction has committed.
   */
  async deactivate(
    id: string,
    reason: string,
    actor: AuthenticatedUser,
    workspaceId?: string | null,
  ) {
    const wsId = this.requireWorkspaceId(workspaceId ?? actor.workspaceId);
    await this.assertUserInWorkspace(id, wsId);
    const target = await this.prisma.user.findUniqueOrThrow({
      where: { id },
      select: { role: true },
    });
    if (target.role === 'SUPER_ADMIN' && actor.role !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Only a Super Admin can deactivate a Super Admin.');
    }

    const { cancelled, otherActiveWorkspaces } = await this.prisma.$transaction(async (tx) => {
      await this.organizationGuard.assertSuperAdminRetained(id, tx);

      const pending = await tx.leaveRequest.updateMany({
        where: {
          userId: id,
          workspaceId: wsId,
          status: { in: ['PENDING', 'PENDING_MANAGER', 'PENDING_HR'] },
        },
        data: {
          status: 'REJECTED',
          rejectionReason: 'Account deactivated by HR.',
          decidedById: actor.id,
          decidedAt: new Date(),
        },
      });
      await tx.membership.updateMany({
        where: { workspaceId: wsId, userId: id },
        data: { status: 'SUSPENDED', sessionVersion: { increment: 1 } },
      });
      const otherActive = await tx.membership.count({
        where: { userId: id, workspaceId: { not: wsId }, status: 'ACTIVE' },
      });
      // Only deactivate the global User account when no other active workspace memberships remain.
      if (otherActive === 0) {
        await tx.user.update({ where: { id }, data: { isActive: false } });
      }
      if ((tx as any).onboardingTask?.createMany) {
        await (tx as any).onboardingTask.createMany({
          data: [
            { workspaceId: actor.workspaceId ?? null, userId: id, flow: 'OFFBOARDING', title: 'Revoke IT & Building Access', category: 'IT' },
            { workspaceId: actor.workspaceId ?? null, userId: id, flow: 'OFFBOARDING', title: 'Calculate Final Settlement & EOSB', category: 'FINANCE' },
            { workspaceId: actor.workspaceId ?? null, userId: id, flow: 'OFFBOARDING', title: 'Issue Experience & Clearance Letter', category: 'HR' },
          ],
        });
      }
      await this.audit.record(
        {
          actorUserId: actor.id,
          action: 'EMPLOYEE_DEACTIVATED',
          resource: 'User',
          details: { userId: id, workspaceId: wsId, reason, pendingLeaveRequestsCancelled: pending.count },
        },
        tx,
      );
      return { cancelled: pending.count, otherActiveWorkspaces: otherActive };
    });

    if (otherActiveWorkspaces === 0) {
      await this.sessionService.revokeAllForUser(id, 'DEACTIVATED');
    }

    return { deactivated: true, pendingLeaveRequestsCancelled: cancelled };
  }

  /**
   * Reports how many requests are waiting on a manager before HR deactivates
   * them. The count is advisory: it warns the operator, it does not block.
   */
  async pendingApprovals(id: string, workspaceId?: string | null) {
    const wsId = this.requireWorkspaceId(workspaceId);
    await this.assertUserInWorkspace(id, wsId);
    return {
      pendingApprovals: await this.organizationGuard.pendingApprovalsFor(id, wsId),
    };
  }

  /**
   * Reactivation re-enables the account. Sessions are not recreated; the
   * employee signs in again.
   */
  async reactivate(
    id: string,
    reason: string,
    actor: AuthenticatedUser,
    workspaceId?: string | null,
  ) {
    const wsId = this.requireWorkspaceId(workspaceId ?? actor.workspaceId);
    // Deactivation suspends the membership, so reactivation must still find
    // the (non-ACTIVE) membership in this workspace.
    await this.assertUserInWorkspace(id, wsId, { includeInactive: true });
    await this.assertWorkspaceSeatAvailable(actor.workspaceId);

    await this.prisma.$transaction(async (tx) => {
      await this.assertWorkspaceSeatAvailable(actor.workspaceId, tx);
      await tx.membership.updateMany({
        where: { workspaceId: wsId, userId: id },
        data: { status: 'ACTIVE' },
      });
      await tx.user.update({ where: { id }, data: { isActive: true } });
      await this.audit.record(
        {
          actorUserId: actor.id,
          action: 'EMPLOYEE_REACTIVATED',
          resource: 'User',
          details: { userId: id, reason },
        },
        tx,
      );
    });

    return { reactivated: true };
  }

  /**
   * Password reset issues a fresh temporary credential. The credential change
   * and its audit row commit together; live sessions are revoked only once that
   * transaction has committed so a rolled-back reset leaves no signed-in gap.
   */
  async resetPassword(
    id: string,
    actor: AuthenticatedUser,
    workspaceId?: string | null,
  ) {
    const wsId = this.requireWorkspaceId(workspaceId ?? actor.workspaceId);
    await this.assertUserInWorkspace(id, wsId);
    const target = await this.prisma.user.findUniqueOrThrow({
      where: { id },
      select: { role: true, email: true, fullName: true },
    });
    if (target.role === 'SUPER_ADMIN' && actor.role !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Only a Super Admin can reset a Super Admin password.');
    }
    const otherActiveMemberships = await this.prisma.membership.count({
      where: { userId: id, workspaceId: { not: wsId }, status: 'ACTIVE' },
    });
    if (otherActiveMemberships > 0) {
      throw new ForbiddenException(
        'This user belongs to multiple workspaces and must reset their password via self-service email reset.',
      );
    }

    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await bcrypt.hash(temporaryPassword, 10);

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: {
          passwordHash,
          mustChangePassword: true,
          passwordChangedAt: null,
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      });
      await this.audit.record(
        {
          actorUserId: actor.id,
          action: 'EMPLOYEE_PASSWORD_RESET',
          resource: 'User',
          details: { userId: id },
        },
        tx,
      );
      // R1: reset-email outbox row + notification inside the credential
      // transaction; session revocation stays post-commit below.
        const rendered = buildEmployeePasswordResetEmail({
          fullName: target.fullName,
          email: target.email,
          temporaryPassword,
        });
        await this.queue.enqueue({
          idempotencyKey: `EMAIL:ADMIN_PWD_RESET:${id}:${passwordHash.slice(-12)}`,
          provider: 'EMAIL',
          eventType: 'EMPLOYEE_PASSWORD_RESET_EMAIL',
          resourceId: id,
          payloadJson: {
            to: target.email,
            userId: id,
            workspaceId: wsId,
            subject: rendered.subject,
            message: rendered.message,
            html: rendered.html,
            mustChangePassword: true,
          },
        }, tx);
        await (tx as any).notification?.create({
          data: {
            userId: id,
            actorId: actor.id,
            type: 'SYSTEM', // NotificationType has no SECURITY value; this create silently failed before R1
            title: 'Password Reset by HR',
            titleAr: 'تمت إعادة تعيين كلمة المرور من قبل الموارد البشرية',
            body: 'Your password was reset by HR. Use your temporary password and update it on next sign-in.',
            bodyAr: 'تمت إعادة تعيين كلمة المرور الخاصة بك. استخدم كلمة المرور المؤقتة وقم بتحديثها عند الدخول القادم.',
            dataJson: { action: 'EMPLOYEE_PASSWORD_RESET', emailQueued: true },
          },
        });
    });

    await this.sessionService.revokeAllForUser(id, 'ADMIN_REVOKE');

    return {
      ...(process.env.NODE_ENV !== 'production' ? { temporaryPassword } : {}),
      emailNotificationDispatched: true,
    };
  }

  // A checklist is tenant data: a foreign workspace must get 404 rather than an
  // empty 200 (which confirms the employee exists) or a cross-tenant write.
  private async requireChecklistScope(
    userId: string,
    actor: AuthenticatedUser,
  ) {
    const workspaceId = this.requireWorkspaceId(actor.workspaceId);
    const isHr = actor.role === 'HR_ADMIN' || actor.role === 'SUPER_ADMIN';
    if (!isHr && actor.id !== userId) {
      throw new ForbiddenException('You can only view your own checklist.');
    }
    await this.assertUserInWorkspace(userId, workspaceId);
    return workspaceId;
  }

  async getChecklist(userId: string, actor: AuthenticatedUser) {
    const workspaceId = await this.requireChecklistScope(userId, actor);
    return this.prisma.onboardingTask.findMany({
      where: { userId, workspaceId },
      orderBy: [{ flow: 'asc' }, { createdAt: 'asc' }],
    });
  }

  async addChecklistTask(
    userId: string,
    dto: { flow?: 'ONBOARDING' | 'OFFBOARDING'; title: string; category?: 'DOCS' | 'IT' | 'HR' | 'FINANCE' },
    actor: AuthenticatedUser,
  ) {
    const workspaceId = await this.requireChecklistScope(userId, actor);
    return this.prisma.onboardingTask.create({
      data: {
        workspaceId,
        userId,
        flow: dto.flow ?? 'ONBOARDING',
        title: dto.title.trim(),
        category: dto.category ?? 'HR',
      },
    });
  }

  async toggleChecklistTask(
    userId: string,
    taskId: string,
    status: 'PENDING' | 'DONE',
    actor: AuthenticatedUser,
  ) {
    const workspaceId = await this.requireChecklistScope(userId, actor);
    const task = await this.prisma.onboardingTask.findFirst({
      where: { id: taskId, userId, workspaceId },
    });
    if (!task) {
      throw new NotFoundException('Checklist task not found.');
    }
    return this.prisma.onboardingTask.update({
      where: { id: taskId },
      data: {
        status,
        completedAt: status === 'DONE' ? new Date() : null,
        completedById: status === 'DONE' ? actor.id : null,
      },
    });
  }
}
