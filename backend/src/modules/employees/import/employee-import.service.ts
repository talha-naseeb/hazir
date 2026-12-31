import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MembershipRole, MembershipStatus, WorkspaceType } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../../common/services/audit.service';
import { AuthenticatedUser } from '../../../common/decorators/current-user.decorator';
import { OutboxQueueService } from '../../queue/outbox-queue.service';
import { generateTemporaryPassword } from '../credentials.util';
import { buildWorkspaceInviteEmail } from '../../../common/templates/email-templates';
import { getEntitlementsForPlan } from '../../workspaces/entitlements';
import { lockWorkspaceRow } from '../../workspaces/seat-consumption';
import { assertWorkspaceWriteAllowed } from '../../workspaces/trial.util';
import {
  buildCsvTemplate,
  buildErrorCsv,
  ParsedCsvEmployeeRow,
  parseCsvContent,
} from './import-csv.util';
import { CsvImportCommitDto, CsvImportPreviewDto } from './employee-import.dto';

const INVITE_TTL_DAYS = 14;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const E164_REGEX = /^\+[1-9]\d{6,14}$/;

const ROLE_LABELS: Record<MembershipRole, string> = {
  OWNER: 'Workspace Owner',
  HR_ADMIN: 'HR Admin',
  MANAGER: 'Manager',
  EMPLOYEE: 'Employee',
};

export type CsvImportRowStatus =
  | 'VALID'
  | 'ALREADY_EXISTS'
  | 'ALREADY_INVITED'
  | 'ERROR';

export interface CsvImportPreviewRow {
  rowNumber: number;
  employeeId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  department: string;
  jobTitle: string;
  role: MembershipRole;
  branchCode: string;
  branchId: string | null;
  managerEmployeeId: string;
  reportsToMembershipId: string | null;
  isRemoteAllowed: boolean;
  status: CsvImportRowStatus;
  reason?: string;
  existingMembershipId?: string;
}

export interface CsvImportPreviewResult {
  fileHash: string;
  totalRows: number;
  validCount: number;
  alreadyExistingCount: number;
  alreadyInvitedCount: number;
  errorCount: number;
  seatsPurchased: number;
  seatsUsed: number;
  seatsRemaining: number;
  seatsNeeded: number;
  exceedsSeatLimit: boolean;
  rows: CsvImportPreviewRow[];
}

@Injectable()
export class EmployeeImportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Optional() private readonly queue?: OutboxQueueService,
    @Optional() private readonly config?: ConfigService,
  ) {}

  private resolveInviteBaseUrl(): string {
    const fromConfig = this.config?.get<string>('email.inviteBaseUrl')?.trim();
    if (fromConfig) return fromConfig.replace(/\/+$/, '');
    const fromEnv = process.env.INVITE_BASE_URL?.trim();
    if (fromEnv) return fromEnv.replace(/\/+$/, '');
    return process.env.NODE_ENV === 'production'
      ? 'https://app.hazir.online'
      : 'http://localhost:3001';
  }

  getTemplate() {
    return {
      filename: 'hazir-employees-template.csv',
      content: buildCsvTemplate(),
    };
  }

  private async resolveWorkspaceAndPermissions(actor: AuthenticatedUser) {
    if (!actor.workspaceId) {
      throw new ForbiddenException('Active workspace context is required for CSV import.');
    }
    if (actor.role !== 'SUPER_ADMIN' && actor.role !== 'HR_ADMIN') {
      throw new ForbiddenException('Only Workspace Owners or HR Admins can import employees.');
    }
    const workspace = await this.prisma.workspace.findUnique({
      where: { id: actor.workspaceId },
      include: { subscription: true },
    });
    if (!workspace) {
      throw new ForbiddenException('Workspace not found.');
    }
    if (workspace.type === WorkspaceType.PERSONAL) {
      throw new ForbiddenException({
        code: 'PLAN_SEAT_LIMIT',
        message: 'Personal workspaces cannot bulk-import employees. Convert to a Business workspace first.',
      });
    }
    assertWorkspaceWriteAllowed(workspace.subscription);

    const actorMembership = await this.prisma.membership.findUnique({
      where: {
        workspaceId_userId: { workspaceId: workspace.id, userId: actor.id },
      },
      include: { user: { select: { fullName: true, firstName: true, lastName: true } } },
    });
    if (
      !actorMembership ||
      actorMembership.status !== MembershipStatus.ACTIVE ||
      (actorMembership.role !== MembershipRole.OWNER &&
        actorMembership.role !== MembershipRole.HR_ADMIN)
    ) {
      throw new ForbiddenException('Only active Workspace Owners or HR Admins can import employees.');
    }

    return { workspace, actorMembership };
  }

  private normalizeRole(
    raw: string,
    actorRole: MembershipRole,
  ): { role: MembershipRole; error?: string } {
    const upper = (raw || 'EMPLOYEE').trim().toUpperCase();
    // Aligned with H1 (QA 2027-01-01): OWNER / SUPER_ADMIN can never be granted
    // through employee creation or CSV bulk import.
    if (upper === 'OWNER' || upper === 'SUPER_ADMIN') {
      return {
        role: MembershipRole.EMPLOYEE,
        error: 'OWNER / SUPER_ADMIN cannot be granted through CSV import.',
      };
    }
    const map: Record<string, MembershipRole> = {
      EMPLOYEE: MembershipRole.EMPLOYEE,
      MANAGER: MembershipRole.MANAGER,
      HR_ADMIN: MembershipRole.HR_ADMIN,
    };
    const resolved = map[upper];
    if (!resolved) {
      return {
        role: MembershipRole.EMPLOYEE,
        error: `Unsupported role "${raw}". Use EMPLOYEE, MANAGER, or HR_ADMIN.`,
      };
    }
    if (actorRole === MembershipRole.HR_ADMIN && resolved === MembershipRole.HR_ADMIN) {
      return {
        role: resolved,
        error: 'HR Admins can only import EMPLOYEE or MANAGER roles.',
      };
    }
    return { role: resolved };
  }

  async preview(
    dto: CsvImportPreviewDto,
    actor: AuthenticatedUser,
  ): Promise<CsvImportPreviewResult> {
    const { workspace, actorMembership } = await this.resolveWorkspaceAndPermissions(actor);
    const parsedRows = parseCsvContent(dto.csvContent);
    const fileHash = createHash('sha256').update(dto.csvContent).digest('hex');

    const [memberships, pendingInvites, branches] = await Promise.all([
      this.prisma.membership.findMany({
        where: { workspaceId: workspace.id },
        select: {
          id: true,
          status: true,
          employeeId: true,
          user: { select: { email: true } },
        },
      }),
      this.prisma.invite.findMany({
        where: {
          workspaceId: workspace.id,
          acceptedAt: null,
          revokedAt: null,
          expiresAt: { gt: new Date() },
        },
        select: { id: true, email: true, employeeId: true },
      }),
      this.prisma.branch.findMany({
        where: { workspaceId: workspace.id, isActive: true },
        select: { id: true, code: true, name: true },
      }),
    ]);

    const activeEmailToMembership = new Map<string, string>();
    const empIdToMembershipId = new Map<string, string>();
    let activeMemberCount = 0;
    for (const m of memberships) {
      const em = m.user.email.toLowerCase();
      if (m.status === MembershipStatus.ACTIVE || m.status === MembershipStatus.INVITED) {
        activeEmailToMembership.set(em, m.id);
        activeMemberCount += 1;
      }
      if (m.employeeId) {
        empIdToMembershipId.set(m.employeeId.toLowerCase(), m.id);
      }
    }

    const pendingInviteEmails = new Set(pendingInvites.map((i) => i.email.toLowerCase()));
    const branchLookup = new Map<string, string>();
    for (const b of branches) {
      if (b.code) branchLookup.set(b.code.trim().toLowerCase(), b.id);
      branchLookup.set(b.name.trim().toLowerCase(), b.id);
    }

    const seenEmails = new Set<string>();
    const seenEmpIds = new Set<string>();
    const rows: CsvImportPreviewRow[] = [];

    for (const r of parsedRows) {
      const evaluated = this.validateRow(
        r,
        actorMembership.role,
        activeEmailToMembership,
        empIdToMembershipId,
        pendingInviteEmails,
        branchLookup,
        seenEmails,
        seenEmpIds,
      );
      rows.push(evaluated);
    }

    const validCount = rows.filter((r) => r.status === 'VALID').length;
    const alreadyExistingCount = rows.filter((r) => r.status === 'ALREADY_EXISTS').length;
    const alreadyInvitedCount = rows.filter((r) => r.status === 'ALREADY_INVITED').length;
    const errorCount = rows.filter((r) => r.status === 'ERROR').length;

    const entitlements = getEntitlementsForPlan(
      workspace.planCode,
      workspace.subscription?.seatsPurchased,
    );
    const seatsPurchased = workspace.subscription?.seatsPurchased ?? entitlements.maxSeats;
    const seatsUsed = activeMemberCount + pendingInvites.length;
    const seatsRemaining = Math.max(0, seatsPurchased - seatsUsed);
    const seatsNeeded = validCount;

    return {
      fileHash,
      totalRows: rows.length,
      validCount,
      alreadyExistingCount,
      alreadyInvitedCount,
      errorCount,
      seatsPurchased,
      seatsUsed,
      seatsRemaining,
      seatsNeeded,
      exceedsSeatLimit: seatsNeeded > seatsRemaining,
      rows,
    };
  }

  private validateRow(
    r: ParsedCsvEmployeeRow,
    actorRole: MembershipRole,
    activeEmailToMembership: Map<string, string>,
    empIdToMembershipId: Map<string, string>,
    pendingInviteEmails: Set<string>,
    branchLookup: Map<string, string>,
    seenEmails: Set<string>,
    seenEmpIds: Set<string>,
  ): CsvImportPreviewRow {
    const errors: string[] = [];
    const roleCheck = this.normalizeRole(r.role, actorRole);
    if (roleCheck.error) errors.push(roleCheck.error);

    if (!r.email || !EMAIL_REGEX.test(r.email)) {
      errors.push('Valid work email is required.');
    }
    if (!r.firstName) {
      errors.push('First name is required.');
    }
    if (!r.lastName) {
      errors.push('Last name is required.');
    }
    if (r.phone && !E164_REGEX.test(r.phone)) {
      errors.push('Phone must be in E.164 format (e.g. +966501234567).');
    }

    let branchId: string | null = null;
    if (r.branchCode) {
      const matchedBranch = branchLookup.get(r.branchCode.toLowerCase());
      if (!matchedBranch) {
        errors.push(`Branch "${r.branchCode}" was not found in this workspace.`);
      } else {
        branchId = matchedBranch;
      }
    }

    let reportsToMembershipId: string | null = null;
    if (r.managerEmployeeId) {
      const matchedManager = empIdToMembershipId.get(r.managerEmployeeId.toLowerCase());
      if (!matchedManager) {
        errors.push(`Manager ID "${r.managerEmployeeId}" does not match an active workspace member.`);
      } else {
        reportsToMembershipId = matchedManager;
      }
    }

    if (r.email && seenEmails.has(r.email)) {
      errors.push(`Duplicate email "${r.email}" appears earlier in this CSV.`);
    }
    if (r.employeeId && seenEmpIds.has(r.employeeId.toLowerCase())) {
      errors.push(`Duplicate employee_id "${r.employeeId}" appears earlier in this CSV.`);
    }

    if (r.email) seenEmails.add(r.email);
    if (r.employeeId) seenEmpIds.add(r.employeeId.toLowerCase());

    const existingMembershipId = r.email ? activeEmailToMembership.get(r.email) : undefined;
    if (existingMembershipId) {
      return {
        ...r,
        role: roleCheck.role,
        branchId,
        reportsToMembershipId,
        status: 'ALREADY_EXISTS',
        reason: 'User already exists as an active member in your system (no duplicate email sent).',
        existingMembershipId,
      };
    }

    if (r.email && pendingInviteEmails.has(r.email)) {
      return {
        ...r,
        role: roleCheck.role,
        branchId,
        reportsToMembershipId,
        status: 'ALREADY_INVITED',
        reason: 'A pending invitation already exists for this email.',
      };
    }

    if (
      r.employeeId &&
      empIdToMembershipId.has(r.employeeId.toLowerCase())
    ) {
      errors.push(`Employee ID "${r.employeeId}" is already assigned to another member in this workspace.`);
    }

    if (errors.length > 0) {
      return {
        ...r,
        role: roleCheck.role,
        branchId,
        reportsToMembershipId,
        status: 'ERROR',
        reason: errors.join(' '),
      };
    }

    return {
      ...r,
      role: roleCheck.role,
      branchId,
      reportsToMembershipId,
      status: 'VALID',
    };
  }

  async commit(dto: CsvImportCommitDto, actor: AuthenticatedUser) {
    const { workspace, actorMembership } = await this.resolveWorkspaceAndPermissions(actor);

    // Idempotent retry check
    const idemKey = dto.idempotencyKey?.trim();
    if (idemKey && (this.prisma as any).employeeImport?.findUnique) {
      const prior = await this.prisma.employeeImport.findUnique({
        where: { idempotencyKey: idemKey },
      });
      if (prior && prior.workspaceId === workspace.id) {
        return {
          importId: prior.id,
          idempotentReplay: true,
          totalRows: prior.totalRows,
          createdCount: prior.createdCount,
          updatedCount: prior.updatedCount,
          alreadyExistingCount: prior.alreadyExistingCount,
          skippedCount: prior.skippedCount,
          errorCount: prior.errorCount,
          emailsQueued: prior.emailsQueued,
          errorCsv: null,
        };
      }
    }

    const preview = await this.preview(dto, actor);
    if (preview.exceedsSeatLimit) {
      throw new ForbiddenException({
        code: 'PLAN_SEAT_LIMIT',
        message: `Import requires ${preview.seatsNeeded} seats, but only ${preview.seatsRemaining} seats remain in your workspace.`,
      });
    }

    const duplicateMode = dto.duplicateMode ?? 'skip';
    const shouldSendEmails = dto.sendEmails !== false && Boolean(this.queue);
    const validRows = preview.rows.filter((r) => r.status === 'VALID');
    const existingRows = preview.rows.filter((r) => r.status === 'ALREADY_EXISTS');
    const invitedRows = preview.rows.filter((r) => r.status === 'ALREADY_INVITED');
    const errorRows = preview.rows.filter((r) => r.status === 'ERROR');

    if (validRows.length === 0 && (duplicateMode !== 'update' || existingRows.length === 0)) {
      if (preview.alreadyExistingCount > 0 && errorRows.length === 0) {
        return {
          importId: null,
          idempotentReplay: false,
          totalRows: preview.totalRows,
          createdCount: 0,
          updatedCount: 0,
          alreadyExistingCount: preview.alreadyExistingCount,
          skippedCount: preview.alreadyExistingCount + invitedRows.length,
          errorCount: 0,
          emailsQueued: 0,
          errorCsv: null,
        };
      }
      if (errorRows.length > 0) {
        throw new BadRequestException(
          `No valid rows to import (${errorRows.length} rows have validation errors).`,
        );
      }
    }

    // Pre-check which valid emails already have global Hazir accounts (different workspace)
    // and pre-hash invite tokens/temporary passwords outside the lock so the DB lock is brief.
    const existingGlobalUsers = await this.prisma.user.findMany({
      where: { email: { in: validRows.map((r) => r.email) } },
      select: { email: true },
    });
    const globalEmails = new Set(existingGlobalUsers.map((u) => u.email.toLowerCase()));

    const preparedInvites = await Promise.all(
      validRows.map(async (row) => {
        const rawToken = randomBytes(24).toString('hex');
        const tokenHash = createHash('sha256').update(rawToken).digest('hex');
        const temporaryPassword = globalEmails.has(row.email)
          ? null
          : generateTemporaryPassword();
        const temporaryPasswordHash = temporaryPassword
          ? await bcrypt.hash(temporaryPassword, 10)
          : null;
        return { row, rawToken, tokenHash, temporaryPassword, temporaryPasswordHash };
      }),
    );

    const inviterUser = actorMembership.user;
    const inviterName =
      inviterUser?.fullName?.trim() ||
      [inviterUser?.firstName, inviterUser?.lastName].filter(Boolean).join(' ').trim() ||
      undefined;
    const inviteBaseUrl = this.resolveInviteBaseUrl();
    const expiresAt = new Date(Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);

    const result = await this.prisma.$transaction(async (tx) => {
      await lockWorkspaceRow(tx, workspace.id);

      // Re-verify seat budget atomically inside workspace lock.
      const [activeCount, pendingCount] = await Promise.all([
        tx.membership.count({
          where: {
            workspaceId: workspace.id,
            status: { in: [MembershipStatus.ACTIVE, MembershipStatus.INVITED] },
          },
        }),
        tx.invite.count({
          where: {
            workspaceId: workspace.id,
            acceptedAt: null,
            revokedAt: null,
            expiresAt: { gt: new Date() },
          },
        }),
      ]);
      const seatsCap =
        workspace.subscription?.seatsPurchased ??
        getEntitlementsForPlan(workspace.planCode).maxSeats;
      if (activeCount + pendingCount + preparedInvites.length > seatsCap) {
        throw new ForbiddenException({
          code: 'PLAN_SEAT_LIMIT',
          message: `Seat limit (${seatsCap}) would be exceeded by importing ${preparedInvites.length} employees.`,
        });
      }

      let createdCount = 0;
      let emailsQueued = 0;
      for (const item of preparedInvites) {
        const created = await tx.invite.create({
          data: {
            workspaceId: workspace.id,
            email: item.row.email,
            firstName: item.row.firstName,
            lastName: item.row.lastName,
            phone: item.row.phone || null,
            employeeId: item.row.employeeId || null,
            branchId: item.row.branchId,
            role: item.row.role,
            jobTitle: item.row.jobTitle || null,
            department: item.row.department || null,
            reportsToMembershipId: item.row.reportsToMembershipId,
            tokenHash: item.tokenHash,
            temporaryPasswordHash: item.temporaryPasswordHash,
            failedVerifyAttempts: 0,
            expiresAt,
            invitedByMembershipId: actorMembership.id,
          },
        });
        createdCount += 1;

        if (shouldSendEmails && this.queue) {
          const rendered = buildWorkspaceInviteEmail({
            recipientName: `${item.row.firstName} ${item.row.lastName}`.trim(),
            email: item.row.email,
            workspaceName: workspace.name,
            inviterName,
            roleLabel: ROLE_LABELS[item.row.role],
            jobTitle: item.row.jobTitle || null,
            department: item.row.department || null,
            temporaryPassword: item.temporaryPassword,
            inviteUrl: `${inviteBaseUrl}/?invite=${encodeURIComponent(item.rawToken)}`,
            expiresInDays: INVITE_TTL_DAYS,
          });
          await this.queue.enqueue(
            {
              idempotencyKey: `EMAIL:INVITE:${created.id}`,
              provider: 'EMAIL',
              eventType: 'WORKSPACE_INVITE_EMAIL',
              resourceId: created.id,
              payloadJson: {
                to: item.row.email,
                workspaceId: workspace.id,
                inviteId: created.id,
                subject: rendered.subject,
                message: rendered.message,
                html: rendered.html,
              },
            },
            tx,
          );
          emailsQueued += 1;
        }
      }

      // Optional safe metadata update for existing members when duplicateMode === 'update'.
      // Never resets passwords or queues activation emails for active users!
      let updatedCount = 0;
      if (duplicateMode === 'update') {
        for (const row of existingRows) {
          if (!row.existingMembershipId) continue;
          const patchData: Record<string, unknown> = {};
          if (row.department) patchData.department = row.department;
          if (row.jobTitle) patchData.jobTitle = row.jobTitle;
          if (row.branchId) patchData.branchId = row.branchId;
          if (Object.keys(patchData).length > 0) {
            await tx.membership.update({
              where: { id: row.existingMembershipId },
              data: patchData,
            });
            updatedCount += 1;
          }
        }
      }

      const skippedCount =
        (duplicateMode === 'update' ? existingRows.length - updatedCount : existingRows.length) +
        invitedRows.length;

      let importId: string | null = null;
      if ((tx as any).employeeImport?.create) {
        const record = await tx.employeeImport.create({
          data: {
            workspaceId: workspace.id,
            actorUserId: actor.id,
            idempotencyKey: idemKey || null,
            fileHash: preview.fileHash,
            duplicateMode,
            totalRows: preview.totalRows,
            createdCount,
            updatedCount,
            alreadyExistingCount: existingRows.length,
            skippedCount,
            errorCount: errorRows.length,
            emailsQueued,
          },
        });
        importId = record.id;
      }

      await this.audit.record(
        {
          workspaceId: workspace.id,
          actorUserId: actor.id,
          action: 'EMPLOYEES_CSV_IMPORTED',
          resource: 'EmployeeImport',
          details: {
            importId,
            fileHash: preview.fileHash,
            totalRows: preview.totalRows,
            createdCount,
            updatedCount,
            alreadyExistingCount: existingRows.length,
            errorCount: errorRows.length,
            emailsQueued,
          },
        },
        tx,
      );

      return {
        importId,
        idempotentReplay: false,
        totalRows: preview.totalRows,
        createdCount,
        updatedCount,
        alreadyExistingCount: existingRows.length,
        skippedCount,
        errorCount: errorRows.length,
        emailsQueued,
      };
    });

    const nonValidForReport = [...errorRows, ...existingRows, ...invitedRows];
    const errorCsv =
      nonValidForReport.length > 0 ? buildErrorCsv(nonValidForReport) : null;

    return {
      ...result,
      errorCsv,
    };
  }
}
