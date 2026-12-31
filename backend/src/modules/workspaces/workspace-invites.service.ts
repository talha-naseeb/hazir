import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  MembershipRole,
  MembershipStatus,
  WorkspaceType,
} from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../../common/services/audit.service';
import { OutboxQueueService } from '../queue/outbox-queue.service';
import { generateTemporaryPassword } from '../employees/credentials.util';
import { buildWorkspaceInviteEmail } from '../../common/templates/email-templates';
import {
  CompleteInviteDto,
  CreateInviteDto,
  VerifyInviteTempPasswordDto,
} from './dto/workspaces.dto';
import { WorkspaceMembersService } from './workspace-members.service';
import { WorkspaceLifecycleService } from './workspace-lifecycle.service';
import { mapMembershipRoleToUserRole } from './entitlements';
import {
  assertSeatAvailableForConsumption,
  lockWorkspaceRow,
} from './seat-consumption';
import { assertWorkspaceWriteAllowed } from './trial.util';

const INVITE_TTL_DAYS = 14;
const MAX_INVITE_VERIFY_ATTEMPTS = 5;

const ROLE_LABELS: Record<MembershipRole, string> = {
  OWNER: 'Workspace Owner',
  HR_ADMIN: 'HR Admin',
  MANAGER: 'Manager',
  EMPLOYEE: 'Employee',
};

export type ComputedInviteStatus = 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED';

export function computeInviteStatus(inv: {
  acceptedAt?: Date | null;
  revokedAt?: Date | null;
  expiresAt: Date;
}): ComputedInviteStatus {
  if (inv.acceptedAt) return 'ACCEPTED';
  if (inv.revokedAt) return 'REVOKED';
  if (inv.expiresAt.getTime() <= Date.now()) return 'EXPIRED';
  return 'PENDING';
}

function buildInitials(firstName: string, lastName: string, email: string): string {
  const letters = `${firstName.trim()[0] ?? ''}${lastName.trim()[0] ?? ''}`.toUpperCase();
  if (letters.length > 0) return letters;
  return email.slice(0, 2).toUpperCase() || 'HZ';
}

function maskEmailAddress(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***';
  const visible = local.length <= 2 ? local[0] ?? '*' : local.slice(0, 2);
  return `${visible}***@${domain}`;
}

/**
 * Workspace invitations: create / list / resend / revoke / public preview /
 * two-step temporary-password verification & activation / authenticated accept.
 */
@Injectable()
export class WorkspaceInvitesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly members: WorkspaceMembersService,
    private readonly lifecycle: WorkspaceLifecycleService,
    @Optional() private readonly queue?: OutboxQueueService,
    @Optional() private readonly config?: ConfigService,
  ) {}

  private hashInviteToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  private resolveInviteBaseUrl(): string {
    const fromConfig = this.config?.get<string>('email.inviteBaseUrl')?.trim();
    if (fromConfig) return fromConfig.replace(/\/+$/, '');
    const fromEnv = process.env.INVITE_BASE_URL?.trim();
    if (fromEnv) return fromEnv.replace(/\/+$/, '');
    return process.env.NODE_ENV === 'production'
      ? 'https://app.hazir.online'
      : 'http://localhost:3001';
  }

  private buildInviteUrl(rawToken: string): string {
    return `${this.resolveInviteBaseUrl()}/?invite=${encodeURIComponent(rawToken)}`;
  }

  async createInvite(workspaceId: string, actorUserId: string, dto: CreateInviteDto) {
    const actor = await this.members.requireMembership(workspaceId, actorUserId);
    if (actor.role !== MembershipRole.OWNER && actor.role !== MembershipRole.HR_ADMIN) {
      throw new ForbiddenException('Only Workspace Owners or HR Admins can invite teammates.');
    }

    const workspace = await this.prisma.workspace.findUnique({
      where: { id: workspaceId },
      include: { subscription: true },
    });
    if (!workspace) {
      throw new NotFoundException('Workspace not found.');
    }
    assertWorkspaceWriteAllowed(workspace.subscription);
    if (workspace.type === WorkspaceType.PERSONAL) {
      throw new ForbiddenException({
        code: 'PLAN_SEAT_LIMIT',
        message: 'Individual workspaces cannot invite teammates. Convert to a Business workspace first.',
      });
    }

    const proposedRole = dto.role ?? MembershipRole.EMPLOYEE;
    if (
      actor.role === MembershipRole.HR_ADMIN &&
      (proposedRole === MembershipRole.OWNER || proposedRole === MembershipRole.HR_ADMIN)
    ) {
      throw new ForbiddenException('HR Admins can only invite EMPLOYEE or MANAGER members.');
    }

    const seats = await this.lifecycle.getSeatSummary(workspaceId);
    if (seats.isAtLimit) {
      throw new ForbiddenException({
        code: 'PLAN_SEAT_LIMIT',
        message: `All ${seats.seatsPurchased} seats in this workspace are used. Upgrade or free a seat before inviting.`,
      });
    }

    const email = dto.email.trim().toLowerCase();
    const existingActiveMember = await this.prisma.membership.findFirst({
      where: {
        workspaceId,
        user: { email },
        status: { in: [MembershipStatus.ACTIVE, MembershipStatus.INVITED] },
      },
    });
    if (existingActiveMember) {
      throw new ConflictException({
        code: 'USER_ALREADY_EXISTS',
        message: `${email} already exists as an active member in your workspace.`,
      });
    }

    const existingPendingInvite = await this.prisma.invite.findFirst({
      where: {
        workspaceId,
        email,
        acceptedAt: null,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
    });
    if (existingPendingInvite) {
      throw new ConflictException({
        code: 'INVITE_ALREADY_PENDING',
        message: `An active invitation already exists for ${email}. Use Resend instead.`,
      });
    }

    if (dto.reportsToMembershipId) {
      const manager = await this.prisma.membership.findFirst({
        where: { id: dto.reportsToMembershipId, workspaceId },
      });
      if (!manager) {
        throw new BadRequestException('Selected reporting manager does not belong to this workspace.');
      }
    }

    if (dto.branchId) {
      const branch = await this.prisma.branch?.findFirst({
        where: { id: dto.branchId, workspaceId },
        select: { id: true },
      });
      if (!branch) {
        throw new BadRequestException('Selected branch does not belong to this workspace.');
      }
    }

    let resolvedDepartment = dto.department?.trim() || null;
    let resolvedDepartmentId: string | null = null;
    if (dto.departmentId) {
      const dept = await (this.prisma as any).department?.findFirst({
        where: { id: dto.departmentId, workspaceId, isActive: true },
        select: { id: true, name: true },
      });
      if (!dept) {
        throw new BadRequestException('Selected department does not belong to this workspace.');
      }
      resolvedDepartmentId = dept.id;
      resolvedDepartment = dept.name;
    }

    const existingAccount = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    const inviter = await this.prisma.user.findUnique({
      where: { id: actorUserId },
      select: { fullName: true, firstName: true, lastName: true },
    });
    const inviterName =
      inviter?.fullName?.trim() ||
      [inviter?.firstName, inviter?.lastName].filter(Boolean).join(' ').trim() ||
      undefined;

    const rawToken = randomBytes(24).toString('hex');
    const tokenHash = this.hashInviteToken(rawToken);
    const temporaryPassword = existingAccount ? null : generateTemporaryPassword();
    const temporaryPasswordHash = temporaryPassword
      ? await bcrypt.hash(temporaryPassword, 10)
      : null;
    const expiresAt = new Date(Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);
    const shouldQueueEmail = dto.sendEmail !== false && Boolean(this.queue);
    const firstName = dto.firstName?.trim() || null;
    const lastName = dto.lastName?.trim() || null;
    const recipientName = [firstName, lastName].filter(Boolean).join(' ') || undefined;

    const invite = await this.prisma.$transaction(async (tx) => {
      const created = await tx.invite.create({
        data: {
          workspaceId,
          email,
          firstName,
          lastName,
          phone: dto.phone?.trim() || null,
          employeeId: dto.employeeId?.trim() || null,
          branchId: dto.branchId ?? null,
          role: proposedRole,
          jobTitle: dto.jobTitle?.trim() || null,
          department: resolvedDepartment,
          departmentId: resolvedDepartmentId,
          reportsToMembershipId: dto.reportsToMembershipId ?? null,
          tokenHash,
          temporaryPasswordHash,
          failedVerifyAttempts: 0,
          expiresAt,
          invitedByMembershipId: actor.id,
        },
      });

      await this.audit.record(
        {
          workspaceId,
          actorUserId,
          action: 'WORKSPACE_INVITE_CREATED',
          resource: 'Invite',
          details: {
            inviteId: created.id,
            email,
            role: proposedRole,
            emailQueued: shouldQueueEmail,
          },
        },
        tx,
      );

      if (shouldQueueEmail && this.queue) {
        const rendered = buildWorkspaceInviteEmail({
          recipientName,
          email,
          workspaceName: workspace.name,
          inviterName,
          roleLabel: ROLE_LABELS[proposedRole],
          jobTitle: created.jobTitle,
          department: created.department,
          temporaryPassword,
          inviteUrl: this.buildInviteUrl(rawToken),
          expiresInDays: INVITE_TTL_DAYS,
        });
        await this.queue.enqueue(
          {
            idempotencyKey: `EMAIL:INVITE:${created.id}`,
            provider: 'EMAIL',
            eventType: 'WORKSPACE_INVITE_EMAIL',
            resourceId: created.id,
            payloadJson: {
              to: email,
              workspaceId,
              inviteId: created.id,
              subject: rendered.subject,
              message: rendered.message,
              html: rendered.html,
            },
          },
          tx,
        );
      }

      return created;
    });

    return {
      invite: {
        id: invite.id,
        workspaceId: invite.workspaceId,
        email: invite.email,
        firstName: invite.firstName,
        lastName: invite.lastName,
        phone: invite.phone,
        employeeId: invite.employeeId,
        branchId: invite.branchId,
        role: invite.role,
        jobTitle: invite.jobTitle,
        department: invite.department,
        expiresAt: invite.expiresAt,
        createdAt: invite.createdAt,
        status: computeInviteStatus(invite),
      },
      inviteToken: rawToken,
      emailQueued: shouldQueueEmail,
      ...(process.env.NODE_ENV !== 'production' && temporaryPassword
        ? { temporaryPassword }
        : {}),
    };
  }

  async resendInvite(workspaceId: string, inviteId: string, actorUserId: string) {
    const actor = await this.members.requireMembership(workspaceId, actorUserId);
    if (actor.role !== MembershipRole.OWNER && actor.role !== MembershipRole.HR_ADMIN) {
      throw new ForbiddenException('Only Workspace Owners or HR Admins can resend invitations.');
    }

    const invite = await this.prisma.invite.findFirst({
      where: { id: inviteId, workspaceId },
      include: { workspace: { include: { subscription: true } } },
    });
    if (!invite) {
      throw new NotFoundException('Invitation not found in this workspace.');
    }
    assertWorkspaceWriteAllowed((invite.workspace as any)?.subscription);
    if (invite.acceptedAt) {
      throw new BadRequestException('This invitation has already been accepted.');
    }
    if (invite.revokedAt) {
      throw new BadRequestException('Revoked invitations cannot be resent. Create a new invitation instead.');
    }

    // Never send an activation email to someone who is already an active member.
    const activeMember = await this.prisma.membership.findFirst({
      where: {
        workspaceId,
        user: { email: invite.email.toLowerCase() },
        status: MembershipStatus.ACTIVE,
      },
    });
    if (activeMember) {
      throw new ConflictException({
        code: 'USER_ALREADY_EXISTS',
        message: `${invite.email} is already an active member in your workspace. No activation email was sent.`,
      });
    }

    const existingAccount = await this.prisma.user.findUnique({
      where: { email: invite.email.toLowerCase() },
      select: { id: true },
    });
    const inviter = await this.prisma.user.findUnique({
      where: { id: actorUserId },
      select: { fullName: true, firstName: true, lastName: true },
    });
    const inviterName =
      inviter?.fullName?.trim() ||
      [inviter?.firstName, inviter?.lastName].filter(Boolean).join(' ').trim() ||
      undefined;

    const rawToken = randomBytes(24).toString('hex');
    const tokenHash = this.hashInviteToken(rawToken);
    const temporaryPassword = existingAccount ? null : generateTemporaryPassword();
    const temporaryPasswordHash = temporaryPassword
      ? await bcrypt.hash(temporaryPassword, 10)
      : null;
    const expiresAt = new Date(Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);
    const shouldQueueEmail = Boolean(this.queue);
    const recipientName =
      [invite.firstName, invite.lastName].filter(Boolean).join(' ') || undefined;

    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.invite.update({
        where: { id: invite.id },
        data: {
          tokenHash,
          temporaryPasswordHash,
          failedVerifyAttempts: 0,
          expiresAt,
        },
      });

      await this.audit.record(
        {
          workspaceId,
          actorUserId,
          action: 'WORKSPACE_INVITE_RESENT',
          resource: 'Invite',
          details: { inviteId: invite.id, email: invite.email, emailQueued: shouldQueueEmail },
        },
        tx,
      );

      if (shouldQueueEmail && this.queue) {
        const rendered = buildWorkspaceInviteEmail({
          recipientName,
          email: invite.email,
          workspaceName: invite.workspace.name,
          inviterName,
          roleLabel: ROLE_LABELS[invite.role],
          jobTitle: invite.jobTitle,
          department: invite.department,
          temporaryPassword,
          inviteUrl: this.buildInviteUrl(rawToken),
          expiresInDays: INVITE_TTL_DAYS,
        });
        await this.queue.enqueue(
          {
            idempotencyKey: `EMAIL:INVITE:${invite.id}:RESEND:${Date.now()}`,
            provider: 'EMAIL',
            eventType: 'WORKSPACE_INVITE_EMAIL',
            resourceId: invite.id,
            payloadJson: {
              to: invite.email,
              workspaceId,
              inviteId: invite.id,
              subject: rendered.subject,
              message: rendered.message,
              html: rendered.html,
            },
          },
          tx,
        );
      }

      return next;
    });

    return {
      invite: {
        id: updated.id,
        workspaceId: updated.workspaceId,
        email: updated.email,
        firstName: updated.firstName,
        lastName: updated.lastName,
        phone: updated.phone,
        employeeId: updated.employeeId,
        branchId: updated.branchId,
        role: updated.role,
        jobTitle: updated.jobTitle,
        department: updated.department,
        expiresAt: updated.expiresAt,
        createdAt: updated.createdAt,
        status: computeInviteStatus(updated),
      },
      inviteToken: rawToken,
      emailQueued: shouldQueueEmail,
      ...(process.env.NODE_ENV !== 'production' && temporaryPassword
        ? { temporaryPassword }
        : {}),
    };
  }

  async listInvites(workspaceId: string, actorUserId: string) {
    const actor = await this.members.requireMembership(workspaceId, actorUserId);
    if (actor.role !== MembershipRole.OWNER && actor.role !== MembershipRole.HR_ADMIN) {
      throw new ForbiddenException('Only Workspace Owners or HR Admins can view invitations.');
    }

    const rows = await this.prisma.invite.findMany({
      where: { workspaceId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        workspaceId: true,
        email: true,
        firstName: true,
        lastName: true,
        phone: true,
        employeeId: true,
        branchId: true,
        branch: { select: { id: true, name: true, nameAr: true } },
        role: true,
        jobTitle: true,
        department: true,
        reportsToMembershipId: true,
        expiresAt: true,
        acceptedAt: true,
        revokedAt: true,
        createdAt: true,
      },
    });

    return rows.map((row) => ({
      ...row,
      status: computeInviteStatus(row),
    }));
  }

  async revokeInvite(workspaceId: string, inviteId: string, actorUserId: string) {
    const actor = await this.members.requireMembership(workspaceId, actorUserId);
    if (actor.role !== MembershipRole.OWNER && actor.role !== MembershipRole.HR_ADMIN) {
      throw new ForbiddenException('Only Workspace Owners or HR Admins can revoke invitations.');
    }

    const invite = await this.prisma.invite.findFirst({
      where: { id: inviteId, workspaceId },
    });
    if (!invite) {
      throw new NotFoundException('Invitation not found in this workspace.');
    }
    if (invite.acceptedAt) {
      throw new BadRequestException('Cannot revoke an invitation that has already been accepted.');
    }

    const updated = await this.prisma.invite.update({
      where: { id: invite.id },
      data: { revokedAt: new Date() },
    });

    await this.audit.record({
      workspaceId,
      actorUserId,
      action: 'WORKSPACE_INVITE_REVOKED',
      resource: 'Invite',
      details: { inviteId: invite.id, email: invite.email },
    });

    return updated;
  }

  /**
   * Public preview for the standalone onboarding screen (`/?invite=<token>`).
   * Strictly minimal: returns ONLY what Step 1 needs without exposing PII,
   * org metadata, inviter details, or large base64 payloads before the
   * employee verifies their temporary password.
   */
  async previewInvite(rawToken: string) {
    const cleaned = rawToken?.trim();
    if (!cleaned || cleaned.length < 8) {
      return { status: 'INVALID' as const };
    }

    const tokenHash = this.hashInviteToken(cleaned);
    const invite = await this.prisma.invite.findUnique({
      where: { tokenHash },
      select: {
        email: true,
        temporaryPasswordHash: true,
        failedVerifyAttempts: true,
        expiresAt: true,
        acceptedAt: true,
        revokedAt: true,
        workspace: {
          select: {
            name: true,
            nameAr: true,
          },
        },
      },
    });

    if (!invite) {
      return { status: 'INVALID' as const };
    }

    const status = invite.revokedAt
      ? ('REVOKED' as const)
      : invite.acceptedAt
        ? ('ACCEPTED' as const)
        : invite.expiresAt.getTime() <= Date.now()
          ? ('EXPIRED' as const)
          : ('VALID' as const);

    // Non-valid tokens return ONLY their status — zero workspace or user data.
    if (status !== 'VALID') {
      return { status };
    }

    const existingUser = await this.prisma.user.findUnique({
      where: { email: invite.email.toLowerCase() },
      select: { id: true },
    });

    return {
      status,
      maskedEmail: maskEmailAddress(invite.email),
      workspaceName: invite.workspace.name,
      workspaceNameAr: invite.workspace.nameAr,
      accountExists: Boolean(existingUser),
      requiresTemporaryPassword: !existingUser && Boolean(invite.temporaryPasswordHash),
      locked: invite.failedVerifyAttempts >= MAX_INVITE_VERIFY_ATTEMPTS,
    };
  }

  /**
   * Step 1 of two-step public onboarding: verify the temporary password sent in
   * the invitation email before unlocking Step 2 details (email, name, role).
   */
  async verifyInviteTempPassword(dto: VerifyInviteTempPasswordDto) {
    const tokenHash = this.hashInviteToken(dto.token.trim());
    const invite = await this.prisma.invite.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        jobTitle: true,
        department: true,
        temporaryPasswordHash: true,
        failedVerifyAttempts: true,
        expiresAt: true,
        acceptedAt: true,
        revokedAt: true,
      },
    });

    if (!invite) {
      throw new NotFoundException('Invitation token is invalid.');
    }
    if (invite.revokedAt) {
      throw new BadRequestException('This invitation has been revoked.');
    }
    if (invite.acceptedAt) {
      throw new ConflictException('This invitation has already been used.');
    }
    if (invite.expiresAt.getTime() <= Date.now()) {
      throw new BadRequestException(
        'This invitation has expired. Ask your workspace admin to resend it.',
      );
    }
    if (invite.failedVerifyAttempts >= MAX_INVITE_VERIFY_ATTEMPTS) {
      throw new ForbiddenException({
        code: 'INVITE_LOCKED',
        message:
          'Too many incorrect temporary password attempts. Ask your workspace admin to resend the invitation.',
      });
    }

    if (!invite.temporaryPasswordHash) {
      return {
        verified: true,
        email: invite.email,
        firstName: invite.firstName,
        lastName: invite.lastName,
        role: invite.role,
        jobTitle: invite.jobTitle,
        department: invite.department,
      };
    }

    const matches = await bcrypt.compare(
      dto.temporaryPassword.trim(),
      invite.temporaryPasswordHash,
    );
    if (!matches) {
      const nextAttempts = invite.failedVerifyAttempts + 1;
      await this.prisma.invite.update({
        where: { id: invite.id },
        data: { failedVerifyAttempts: nextAttempts },
      });
      throw new UnauthorizedException({
        code: 'INVALID_TEMP_PASSWORD',
        message: 'The temporary password you entered is incorrect.',
        remainingAttempts: Math.max(0, MAX_INVITE_VERIFY_ATTEMPTS - nextAttempts),
      });
    }

    return {
      verified: true,
      email: invite.email,
      firstName: invite.firstName,
      lastName: invite.lastName,
      role: invite.role,
      jobTitle: invite.jobTitle,
      department: invite.department,
    };
  }

  /**
   * Step 2 of public onboarding:
   * - Brand-new user: re-verifies temporary password (if set), creates User +
   *   ACTIVE Membership + default LeaveBalances in one atomic transaction with
   *   workspace seat locking (and zero phantom payroll defaults), and marks
   *   the invitation accepted.
   * - Existing Hazir user: verifies their existing password and adds/activates
   *   their membership in this workspace without creating a duplicate account.
   */
  async completeInvite(dto: CompleteInviteDto) {
    const tokenHash = this.hashInviteToken(dto.token.trim());
    const invite = await this.prisma.invite.findUnique({
      where: { tokenHash },
      include: { workspace: true },
    });

    if (!invite) {
      throw new NotFoundException('Invitation token is invalid.');
    }
    if (invite.revokedAt) {
      throw new BadRequestException('This invitation has been revoked.');
    }
    if (invite.acceptedAt) {
      throw new ConflictException('This invitation has already been used.');
    }
    if (invite.expiresAt.getTime() <= Date.now()) {
      throw new BadRequestException(
        'This invitation has expired. Ask your workspace admin to resend it.',
      );
    }

    const email = invite.email.toLowerCase();
    const existingUser = await this.prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      if (invite.workspace.type === WorkspaceType.BUSINESS && existingUser.isPlatformAdmin) {
        throw new ForbiddenException(
          'Platform operator accounts cannot join client workspaces.',
        );
      }
      const passwordOk = await bcrypt.compare(dto.password, existingUser.passwordHash);
      if (!passwordOk) {
        throw new UnauthorizedException(
          'Incorrect password for your existing Hazir account.',
        );
      }

      const result = await this.prisma.$transaction(async (tx) => {
        await lockWorkspaceRow(tx, invite.workspaceId);
        const existingMembership = await tx.membership.findUnique({
          where: {
            workspaceId_userId: { workspaceId: invite.workspaceId, userId: existingUser.id },
          },
        });
        if (!existingMembership || existingMembership.status === MembershipStatus.SUSPENDED) {
          await assertSeatAvailableForConsumption(tx, invite.workspaceId);
        }

        const membership = existingMembership
          ? await tx.membership.update({
              where: { id: existingMembership.id },
              data: {
                role: invite.role,
                status: MembershipStatus.ACTIVE,
                reportsToMembershipId: invite.reportsToMembershipId,
                ...(invite.jobTitle ? { jobTitle: invite.jobTitle } : {}),
                ...(invite.department ? { department: invite.department } : {}),
                ...(invite.departmentId ? { departmentId: invite.departmentId } : {}),
                ...(invite.branchId ? { branchId: invite.branchId } : {}),
              },
            })
          : await tx.membership.create({
              data: {
                workspaceId: invite.workspaceId,
                userId: existingUser.id,
                role: invite.role,
                status: MembershipStatus.ACTIVE,
                employeeId:
                  invite.employeeId || `EMP-${randomBytes(3).toString('hex').toUpperCase()}`,
                jobTitle: invite.jobTitle,
                department: invite.department,
                departmentId: invite.departmentId ?? null,
                branchId: invite.branchId ?? null,
                reportsToMembershipId: invite.reportsToMembershipId,
                basicSalarySar: 0,
                housingAllowanceSar: 0,
                transportAllowanceSar: 0,
              },
            });

        await tx.invite.update({
          where: { id: invite.id },
          data: { acceptedAt: new Date() },
        });

        await this.audit.record(
          {
            workspaceId: invite.workspaceId,
            actorUserId: existingUser.id,
            action: 'WORKSPACE_INVITE_COMPLETED',
            resource: 'Membership',
            details: {
              inviteId: invite.id,
              membershipId: membership.id,
              role: membership.role,
              accountCreated: false,
            },
          },
          tx,
        );

        return membership;
      });

      const canAccessWebAdmin =
        existingUser.canAccessWebAdmin ||
        invite.role === MembershipRole.OWNER ||
        invite.role === MembershipRole.HR_ADMIN;

      return {
        activated: true,
        accountCreated: false,
        canAccessWebAdmin,
        email,
        workspace: {
          id: invite.workspace.id,
          name: invite.workspace.name,
          nameAr: invite.workspace.nameAr,
          slug: invite.workspace.slug,
          logoUrl: invite.workspace.logoUrl,
        },
        membership: {
          id: result.id,
          role: result.role,
          status: result.status,
        },
      };
    }

    // New user path: enforce temporary password check if set on the invite.
    if (invite.failedVerifyAttempts >= MAX_INVITE_VERIFY_ATTEMPTS) {
      throw new ForbiddenException({
        code: 'INVITE_LOCKED',
        message:
          'Too many incorrect temporary password attempts. Ask your workspace admin to resend the invitation.',
      });
    }
    if (invite.temporaryPasswordHash) {
      const providedTemp = dto.temporaryPassword?.trim() || '';
      const matches = providedTemp
        ? await bcrypt.compare(providedTemp, invite.temporaryPasswordHash)
        : false;
      if (!matches) {
        const nextAttempts = invite.failedVerifyAttempts + 1;
        await this.prisma.invite.update({
          where: { id: invite.id },
          data: { failedVerifyAttempts: nextAttempts },
        });
        throw new UnauthorizedException({
          code: 'INVALID_TEMP_PASSWORD',
          message: 'The temporary password you entered is incorrect.',
          remainingAttempts: Math.max(0, MAX_INVITE_VERIFY_ATTEMPTS - nextAttempts),
        });
      }
    }

    const firstName = dto.firstName?.trim() || invite.firstName?.trim() || '';
    const lastName = dto.lastName?.trim() || invite.lastName?.trim() || '';
    if (!firstName || !lastName) {
      throw new BadRequestException('First name and last name are required to activate your account.');
    }
    const fullName = `${firstName} ${lastName}`.trim();
    const passwordHash = await bcrypt.hash(dto.password, 10);
    const canAccessWebAdmin =
      invite.role === MembershipRole.OWNER || invite.role === MembershipRole.HR_ADMIN;
    const legacyRole = mapMembershipRoleToUserRole(invite.role);
    const year = new Date().getFullYear();

    // Ensure User.employeeId stays unique even if another workspace used the same ID.
    let userEmployeeId =
      invite.employeeId?.trim() || `EMP-${randomBytes(3).toString('hex').toUpperCase()}`;
    if (invite.employeeId?.trim()) {
      const collision = await this.prisma.user.findUnique({
        where: { employeeId: userEmployeeId },
        select: { id: true },
      });
      if (collision) {
        userEmployeeId = `${userEmployeeId}-${randomBytes(2).toString('hex').toUpperCase()}`;
      }
    }

    const membershipEmployeeId = invite.employeeId?.trim() || userEmployeeId;

    const { membership } = await this.prisma.$transaction(async (tx) => {
      await lockWorkspaceRow(tx, invite.workspaceId);
      await assertSeatAvailableForConsumption(tx, invite.workspaceId);

      const createdUser = await tx.user.create({
        data: {
          employeeId: userEmployeeId,
          email,
          passwordHash,
          role: legacyRole,
          firstName,
          lastName,
          fullName,
          fullNameAr: fullName,
          jobTitle: invite.jobTitle || ROLE_LABELS[invite.role],
          department: invite.department || 'General',
          phone: dto.phone?.trim() || invite.phone || null,
          avatarInitials: buildInitials(firstName, lastName, email),
          branchId: invite.branchId ?? null,
          iban: null,
          basicSalarySar: 0,
          housingAllowanceSar: 0,
          transportAllowanceSar: 0,
          isActive: true,
          canAccessWebAdmin,
          mustChangePassword: false,
          passwordChangedAt: new Date(),
        },
      });

      const createdMembership = await tx.membership.create({
        data: {
          workspaceId: invite.workspaceId,
          userId: createdUser.id,
          role: invite.role,
          status: MembershipStatus.ACTIVE,
          employeeId: membershipEmployeeId,
          jobTitle: invite.jobTitle,
          department: invite.department,
          departmentId: invite.departmentId ?? null,
          branchId: invite.branchId ?? null,
          reportsToMembershipId: invite.reportsToMembershipId,
          basicSalarySar: 0,
          housingAllowanceSar: 0,
          transportAllowanceSar: 0,
        },
      });

      const defaultBalances: Array<{ leaveType: string; totalDays: number }> = [
        { leaveType: 'ANNUAL', totalDays: 30 },
        { leaveType: 'SICK', totalDays: 30 },
        { leaveType: 'HAJJ', totalDays: 10 },
        { leaveType: 'PATERNITY', totalDays: 3 },
      ];
      if ((tx as any).leaveBalance?.createMany) {
        await tx.leaveBalance.createMany({
          data: defaultBalances.map((b) => ({
            userId: createdUser.id,
            workspaceId: invite.workspaceId,
            leaveType: b.leaveType,
            year,
            totalDays: b.totalDays,
            usedDays: 0,
            pendingDays: 0,
            remainingDays: b.totalDays,
          })),
          skipDuplicates: true,
        });
      }

      await tx.invite.update({
        where: { id: invite.id },
        data: { acceptedAt: new Date() },
      });

      await this.audit.record(
        {
          workspaceId: invite.workspaceId,
          actorUserId: createdUser.id,
          action: 'WORKSPACE_INVITE_COMPLETED',
          resource: 'User',
          details: {
            inviteId: invite.id,
            membershipId: createdMembership.id,
            role: createdMembership.role,
            accountCreated: true,
          },
        },
        tx,
      );

      return { user: createdUser, membership: createdMembership };
    });

    return {
      activated: true,
      accountCreated: true,
      canAccessWebAdmin,
      email,
      workspace: {
        id: invite.workspace.id,
        name: invite.workspace.name,
        nameAr: invite.workspace.nameAr,
        slug: invite.workspace.slug,
        logoUrl: invite.workspace.logoUrl,
      },
      membership: {
        id: membership.id,
        role: membership.role,
        status: membership.status,
      },
    };
  }

  async acceptInvite(userId: string, userEmail: string, rawToken: string) {
    const tokenHash = this.hashInviteToken(rawToken.trim());
    const invite = await this.prisma.invite.findUnique({
      where: { tokenHash },
      include: { workspace: true },
    });

    if (!invite) {
      throw new NotFoundException('Invitation token is invalid.');
    }
    if (invite.revokedAt) {
      throw new BadRequestException('This invitation has been revoked.');
    }
    if (invite.acceptedAt) {
      throw new ConflictException('This invitation has already been used.');
    }
    if (invite.expiresAt.getTime() <= Date.now()) {
      throw new BadRequestException('This invitation has expired. Ask your workspace admin for a new invite.');
    }
    if (invite.email.toLowerCase() !== userEmail.trim().toLowerCase()) {
      throw new ForbiddenException(
        'This invitation was issued for a different email address.',
      );
    }
    if (invite.workspace.type === WorkspaceType.BUSINESS) {
      // Design rule A2: platform operator identities hold no membership in
      // client businesses — not even by accepting an invite a client sent to
      // the operator's email by mistake.
      const acceptingUser = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { isPlatformAdmin: true },
      });
      if (acceptingUser?.isPlatformAdmin === true) {
        throw new ForbiddenException(
          'Platform operator accounts cannot join client workspaces.',
        );
      }
    }

    return this.prisma.$transaction(async (tx) => {
      // R3: serialize seat consumption for this workspace, then re-check
      // the seat limit inside the transaction that activates the
      // membership.
      await lockWorkspaceRow(tx, invite.workspaceId);
      const existing = await tx.membership.findUnique({
        where: {
          workspaceId_userId: { workspaceId: invite.workspaceId, userId },
        },
      });
      if (!existing || existing.status === MembershipStatus.SUSPENDED) {
        await assertSeatAvailableForConsumption(tx, invite.workspaceId);
      }

      const membership = existing
        ? await tx.membership.update({
            where: { id: existing.id },
            data: {
              role: invite.role,
              status: MembershipStatus.ACTIVE,
              reportsToMembershipId: invite.reportsToMembershipId,
              ...(invite.jobTitle ? { jobTitle: invite.jobTitle } : {}),
              ...(invite.department ? { department: invite.department } : {}),
              ...(invite.branchId ? { branchId: invite.branchId } : {}),
            },
          })
        : await tx.membership.create({
            data: {
              workspaceId: invite.workspaceId,
              userId,
              role: invite.role,
              status: MembershipStatus.ACTIVE,
              employeeId:
                invite.employeeId || `EMP-${randomBytes(3).toString('hex').toUpperCase()}`,
              jobTitle: invite.jobTitle,
              department: invite.department,
              branchId: invite.branchId ?? null,
              reportsToMembershipId: invite.reportsToMembershipId,
              basicSalarySar: 0,
              housingAllowanceSar: 0,
              transportAllowanceSar: 0,
            },
          });

      await tx.invite.update({
        where: { id: invite.id },
        data: { acceptedAt: new Date() },
      });

      await this.audit.record(
        {
          workspaceId: invite.workspaceId,
          actorUserId: userId,
          action: 'WORKSPACE_INVITE_ACCEPTED',
          resource: 'Membership',
          details: { inviteId: invite.id, membershipId: membership.id, role: membership.role },
        },
        tx,
      );

      return { workspace: invite.workspace, membership };
    });
  }
}
