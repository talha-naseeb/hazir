import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  MembershipRole,
  MembershipStatus,
  SessionRevokeReason,
  WorkspaceStatus,
} from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../../common/services/audit.service';
import { OutboxQueueService } from '../queue/outbox-queue.service';
import { buildTrialReminderEmail } from '../../common/templates/email-templates';
import { getEntitlementsForPlan, sanitizeFeatureOverrides } from './entitlements';
import { PlatformUpdateWorkspaceDto } from './dto/workspaces.dto';
import { WorkspaceLifecycleService } from './workspace-lifecycle.service';
import { computeTrialStatus } from './trial.util';

/**
 * Phase E — platform-operator tenant administration, extracted from the
 * former WorkspacesService god class with no behaviour change: the
 * cross-tenant workspace list and plan/status/seat updates behind
 * PlatformAdminGuard. Per the platform privacy design, this surface
 * exposes business-level data only (name, owner, plan, seats, status) —
 * never client employees or salaries.
 */
@Injectable()
export class PlatformWorkspacesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly lifecycle: WorkspaceLifecycleService,
    @Optional() private readonly queue?: OutboxQueueService,
  ) {}

  async listPlatformWorkspaces(search?: string, status?: WorkspaceStatus) {
    const trimmed = search?.trim();
    const workspaces = await this.prisma.workspace.findMany({
      where: {
        ...(status ? { status } : {}),
        ...(trimmed
          ? {
              OR: [
                { name: { contains: trimmed, mode: 'insensitive' } },
                { slug: { contains: trimmed, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        subscription: true,
        memberships: {
          where: { role: MembershipRole.OWNER, status: MembershipStatus.ACTIVE },
          take: 1,
          include: {
            user: { select: { id: true, email: true, fullName: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return Promise.all(
      workspaces.map(async (w) => {
        const seats = await this.lifecycle.getSeatSummary(w.id);
        const entitlements = getEntitlementsForPlan(
          w.planCode,
          w.subscription?.seatsPurchased,
          (w.subscription as any)?.featureOverridesJson,
        );
        const owner = w.memberships[0]?.user ?? null;
        return {
          id: w.id,
          type: w.type,
          name: w.name,
          nameAr: w.nameAr,
          slug: w.slug,
          country: w.country,
          timezone: w.timezone,
          currency: w.currency,
          planCode: w.planCode,
          status: w.status,
          logoUrl: w.logoUrl ?? null,
          subscriptionStatus: w.subscription?.status ?? 'ACTIVE',
          trialEndsAt: w.subscription?.currentPeriodEnd ?? null,
          trial: computeTrialStatus(w.subscription),
          createdAt: w.createdAt,
          owner,
          entitlements,
          seats,
        };
      }),
    );
  }

  async updatePlatformWorkspace(
    workspaceId: string,
    actorUserId: string,
    dto: PlatformUpdateWorkspaceDto,
    actorWorkspaceId?: string | null,
  ) {
    const workspace = await this.prisma.workspace.findUnique({
      where: { id: workspaceId },
      include: { subscription: true },
    });
    if (!workspace) {
      throw new NotFoundException('Workspace not found.');
    }

    if (
      actorWorkspaceId &&
      actorWorkspaceId === workspaceId &&
      dto.status &&
      dto.status !== WorkspaceStatus.ACTIVE
    ) {
      throw new BadRequestException(
        'Switch to another workspace before suspending your active session workspace.',
      );
    }

    await this.lifecycle.validatePlanAndSeatConstraints(workspaceId, dto.planCode, dto.seatsPurchased);

    const result = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.workspace.update({
        where: { id: workspaceId },
        data: {
          ...(dto.planCode !== undefined ? { planCode: dto.planCode } : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
        },
        include: { subscription: true },
      });

      const resolvedPlan = dto.planCode ?? updated.planCode;
      const defaultSeats = getEntitlementsForPlan(resolvedPlan).maxSeats;
      // Align seat cap with new plan on plan change unless an explicit override was provided.
      const targetSeats =
        dto.seatsPurchased ??
        (dto.planCode !== undefined ? defaultSeats : updated.subscription?.seatsPurchased ?? defaultSeats);

      const needsSubUpdate =
        dto.planCode !== undefined ||
        dto.seatsPurchased !== undefined ||
        dto.status !== undefined ||
        dto.subscriptionStatus !== undefined ||
        dto.extendTrialDays !== undefined ||
        dto.grantDays !== undefined ||
        dto.featureOverrides !== undefined;

      const existingOverrides = sanitizeFeatureOverrides(
        (updated.subscription as any)?.featureOverridesJson,
      );
      const nextFeatureOverrides =
        dto.featureOverrides !== undefined
          ? { ...existingOverrides, ...sanitizeFeatureOverrides(dto.featureOverrides) }
          : existingOverrides;

      if (needsSubUpdate) {
        let nextPeriodEnd = updated.subscription?.currentPeriodEnd ?? null;
        let nextSubStatus =
          dto.subscriptionStatus ??
          (dto.status !== undefined
            ? dto.status
            : updated.subscription?.status ?? 'ACTIVE');

        if (dto.grantDays !== undefined) {
          const baseMs = Math.max(
            Date.now(),
            nextPeriodEnd ? new Date(nextPeriodEnd).getTime() : 0,
          );
          nextPeriodEnd = new Date(baseMs + dto.grantDays * 24 * 60 * 60 * 1000);
          nextSubStatus = 'ACTIVE';
        } else if (dto.extendTrialDays !== undefined) {
          const baseMs = Math.max(
            Date.now(),
            nextPeriodEnd ? new Date(nextPeriodEnd).getTime() : 0,
          );
          nextPeriodEnd = new Date(baseMs + dto.extendTrialDays * 24 * 60 * 60 * 1000);
          nextSubStatus = 'TRIALING';
        } else if (dto.subscriptionStatus === 'ACTIVE') {
          nextPeriodEnd = null;
        }

        await tx.subscription.upsert({
          where: { workspaceId },
          update: {
            seatsPurchased: targetSeats,
            status: nextSubStatus,
            currentPeriodEnd: nextPeriodEnd,
            ...(dto.featureOverrides !== undefined
              ? { featureOverridesJson: nextFeatureOverrides }
              : {}),
          },
          create: {
            workspaceId,
            provider: 'INTERNAL',
            seatsPurchased: targetSeats,
            status: nextSubStatus,
            currentPeriodEnd: nextPeriodEnd,
            ...(dto.featureOverrides !== undefined
              ? { featureOverridesJson: nextFeatureOverrides }
              : {}),
          },
        });
      }

      if (dto.status !== undefined && dto.status !== WorkspaceStatus.ACTIVE) {
        await tx.membership.updateMany({
          where: { workspaceId },
          data: { sessionVersion: { increment: 1 } },
        });
        await tx.authSession.updateMany({
          where: { workspaceId, revokedAt: null },
          data: { revokedAt: new Date(), revokeReason: SessionRevokeReason.DEACTIVATED },
        });
      }

      await this.audit.record(
        {
          workspaceId,
          actorUserId,
          action: 'PLATFORM_WORKSPACE_UPDATED',
          resource: 'Workspace',
          details: {
            previousPlan: workspace.planCode,
            newPlan: updated.planCode,
            previousStatus: workspace.status,
            newStatus: updated.status,
            seatsPurchased: targetSeats,
          },
        },
        tx,
      );

      return {
        workspace: updated,
        entitlements: getEntitlementsForPlan(resolvedPlan, targetSeats, nextFeatureOverrides),
      };
    });

    const seats = await this.lifecycle.getSeatSummary(workspaceId);
    const refreshed = await this.prisma.workspace.findUnique({
      where: { id: workspaceId },
      include: { subscription: true },
    });
    return {
      ...result,
      workspace: {
        ...result.workspace,
        subscription: refreshed?.subscription ?? result.workspace.subscription,
        trial: computeTrialStatus(refreshed?.subscription ?? result.workspace.subscription),
      },
      seats,
    };
  }

  /**
   * Queues idempotent 3-day and 1-day trial expiry reminder emails to workspace
   * owners via the outbox queue. Safe to run on a daily cron or manually.
   */
  async dispatchTrialReminders(now: Date = new Date()) {
    if (!this.queue) return { queued: 0 };
    const trialing = await this.prisma.workspace.findMany({
      where: {
        status: WorkspaceStatus.ACTIVE,
        subscription: {
          status: 'TRIALING',
          currentPeriodEnd: { gt: now },
        },
      },
      include: {
        subscription: true,
        memberships: {
          where: { role: MembershipRole.OWNER, status: MembershipStatus.ACTIVE },
          take: 1,
          include: { user: { select: { email: true, fullName: true } } },
        },
      },
    });

    let queued = 0;
    for (const ws of trialing) {
      const trial = computeTrialStatus(ws.subscription, 0, now);
      if (trial.daysRemaining !== 3 && trial.daysRemaining !== 1) continue;
      const owner = ws.memberships[0]?.user;
      if (!owner?.email || !trial.endsAt) continue;

      const rendered = buildTrialReminderEmail({
        fullName: owner.fullName,
        workspaceName: ws.name,
        daysRemaining: trial.daysRemaining,
        endsAtIso: trial.endsAt,
      });

      await this.queue.enqueue({
        idempotencyKey: `EMAIL:TRIAL_REMINDER:${ws.id}:${trial.daysRemaining}D`,
        provider: 'EMAIL',
        eventType: 'TRIAL_EXPIRY_REMINDER_EMAIL',
        resourceId: ws.id,
        payloadJson: {
          to: owner.email,
          workspaceId: ws.id,
          daysRemaining: trial.daysRemaining,
          subject: rendered.subject,
          message: rendered.message,
          html: rendered.html,
        },
      });
      queued += 1;
    }

    return { queued };
  }
}
