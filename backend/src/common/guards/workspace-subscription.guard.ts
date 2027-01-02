import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../../database/prisma.service';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { AuthenticatedUser } from '../decorators/current-user.decorator';
import { assertWorkspaceWriteAllowed } from '../../modules/workspaces/trial.util';

/**
 * Global auth/subscription guard enforcing trial & granted-period expiry across
 * state-changing workspace API calls.
 *
 * - Allows @Public(), read-only (GET/HEAD/OPTIONS), /auth/*, /platform/*,
 *   /audit-logs/*, and platform-operator sessions.
 * - Allows /attendance/punch and /attendance/offline-sync (they run their own
 *   assertWorkspaceAttendanceAllowed check with the 3-day field grace window).
 * - Blocks any other write once the workspace's trial/granted period expires
 *   or is suspended (403 TRIAL_EXPIRED / SUBSCRIPTION_INACTIVE).
 */
@Injectable()
export class WorkspaceSubscriptionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest();
    const method = String(req?.method || 'GET').toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      return true;
    }

    const user = req?.user as AuthenticatedUser | undefined;
    if (!user || user.isPlatformAdmin === true || !user.workspaceId) {
      return true;
    }

    const url = String(req?.originalUrl || req?.url || '').toLowerCase();
    if (
      url.includes('/auth/') ||
      url.includes('/platform/') ||
      url.includes('/audit-logs') ||
      url.includes('/attendance/punch') ||
      url.includes('/attendance/offline-sync')
    ) {
      return true;
    }

    if (!this.prisma?.subscription?.findUnique) {
      return true;
    }

    const subscription = await this.prisma.subscription.findUnique({
      where: { workspaceId: user.workspaceId },
      select: { status: true, currentPeriodEnd: true },
    });

    assertWorkspaceWriteAllowed(subscription);
    return true;
  }
}
