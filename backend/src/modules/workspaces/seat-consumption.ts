import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { MembershipStatus, Prisma, WorkspaceType } from '@prisma/client';
import { getEntitlementsForPlan } from './entitlements';

/**
 * R3 (backend review M2): atomic seat consumption.
 *
 * Seat limits used to be enforced check-then-act: the count was read
 * outside (or without) the transaction that created/activated the
 * membership, and invite acceptance did not re-check at all. Two
 * concurrent consumptions could both observe a free seat and both take
 * it, overshooting the purchased seat count — the product billing unit.
 *
 * The fix serializes the seat decision per workspace: every consumption
 * path locks the Workspace row (SELECT ... FOR UPDATE) inside its
 * transaction before counting, so count + insert/activate are atomic
 * with respect to other seat consumptions in the same workspace. The
 * lock is held only for the consuming transaction and is always the
 * first lock taken, so seat paths cannot deadlock against each other.
 * No schema change; the single raw query is parameterized.
 */
export async function lockWorkspaceRow(
  tx: Prisma.TransactionClient,
  workspaceId: string,
): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "Workspace" WHERE id = ${workspaceId} FOR UPDATE`;
}

/**
 * Assert, inside the caller transaction, that one more seat can be
 * consumed in this workspace. Locks the workspace row first, so the
 * count it reads cannot change until the caller transaction commits
 * or rolls back. Limit and counting mirror
 * WorkspaceLifecycleService.getSeatSummary (PERSONAL = 1 seat,
 * otherwise plan entitlements with the subscription override;
 * ACTIVE + INVITED memberships count as used). Pending invites are
 * deliberately not counted here: an invite being accepted is itself
 * pending, and counting other pending invites would let two racing
 * accepts both fail while a seat sits free — consumption is decided
 * on memberships, exactly one racer wins.
 */
export async function assertSeatAvailableForConsumption(
  tx: Prisma.TransactionClient,
  workspaceId: string,
): Promise<void> {
  await lockWorkspaceRow(tx, workspaceId);

  const workspace = await tx.workspace.findUnique({
    where: { id: workspaceId },
    include: { subscription: true },
  });
  if (!workspace) {
    throw new NotFoundException('Workspace not found.');
  }

  const entitlements = getEntitlementsForPlan(
    workspace.planCode,
    workspace.subscription?.seatsPurchased,
  );
  const seatLimit =
    workspace.type === WorkspaceType.PERSONAL ? 1 : entitlements.maxSeats;

  const usedSeats = await tx.membership.count({
    where: {
      workspaceId,
      status: { in: [MembershipStatus.ACTIVE, MembershipStatus.INVITED] },
    },
  });

  if (usedSeats >= seatLimit) {
    throw new ForbiddenException({
      code: 'PLAN_SEAT_LIMIT',
      message: `All ${seatLimit} seats in this workspace are used. Upgrade or free a seat to add more members.`,
    });
  }
}
