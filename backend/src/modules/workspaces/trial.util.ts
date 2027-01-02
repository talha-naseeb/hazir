import { ForbiddenException } from '@nestjs/common';

export interface SubscriptionLike {
  status?: string | null;
  currentPeriodEnd?: Date | string | null;
}

export interface WorkspaceTrialSummary {
  status: 'ACTIVE' | 'TRIALING' | 'EXPIRED' | 'SUSPENDED' | 'NONE';
  isTrial: boolean;
  isExpired: boolean;
  inAttendanceGrace: boolean;
  daysRemaining: number | null;
  endsAt: string | null;
  graceEndsAt: string | null;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function computeTrialStatus(
  subscription?: SubscriptionLike | null,
  graceDays = 3,
  now: Date = new Date(),
): WorkspaceTrialSummary {
  if (!subscription) {
    return {
      status: 'ACTIVE',
      isTrial: false,
      isExpired: false,
      inAttendanceGrace: false,
      daysRemaining: null,
      endsAt: null,
      graceEndsAt: null,
    };
  }

  const rawStatus = (subscription.status || 'ACTIVE').toUpperCase();
  const endsAtDate = subscription.currentPeriodEnd
    ? new Date(subscription.currentPeriodEnd)
    : null;
  const endsAtMs = endsAtDate && !Number.isNaN(endsAtDate.getTime()) ? endsAtDate.getTime() : null;
  const graceEndsAtDate =
    endsAtMs !== null ? new Date(endsAtMs + Math.max(0, graceDays) * MS_PER_DAY) : null;

  if (rawStatus === 'TRIALING') {
    if (endsAtMs !== null && endsAtMs <= now.getTime()) {
      const inGrace = graceEndsAtDate !== null && graceEndsAtDate.getTime() > now.getTime();
      return {
        status: 'EXPIRED',
        isTrial: true,
        isExpired: true,
        inAttendanceGrace: inGrace,
        daysRemaining: 0,
        endsAt: endsAtDate!.toISOString(),
        graceEndsAt: graceEndsAtDate ? graceEndsAtDate.toISOString() : null,
      };
    }
    const daysRemaining =
      endsAtMs !== null ? Math.max(1, Math.ceil((endsAtMs - now.getTime()) / MS_PER_DAY)) : null;
    return {
      status: 'TRIALING',
      isTrial: true,
      isExpired: false,
      inAttendanceGrace: false,
      daysRemaining,
      endsAt: endsAtDate ? endsAtDate.toISOString() : null,
      graceEndsAt: graceEndsAtDate ? graceEndsAtDate.toISOString() : null,
    };
  }

  if (rawStatus === 'EXPIRED') {
    const inGrace = graceEndsAtDate !== null && graceEndsAtDate.getTime() > now.getTime();
    return {
      status: 'EXPIRED',
      isTrial: true,
      isExpired: true,
      inAttendanceGrace: inGrace,
      daysRemaining: 0,
      endsAt: endsAtDate ? endsAtDate.toISOString() : null,
      graceEndsAt: graceEndsAtDate ? graceEndsAtDate.toISOString() : null,
    };
  }

  if (rawStatus === 'SUSPENDED') {
    return {
      status: 'SUSPENDED',
      isTrial: false,
      isExpired: false,
      inAttendanceGrace: false,
      daysRemaining: null,
      endsAt: endsAtDate ? endsAtDate.toISOString() : null,
      graceEndsAt: null,
    };
  }

  // Time-boxed ACTIVE subscriptions (granted for N days by the Platform Owner)
  // expire automatically once currentPeriodEnd passes.
  if (endsAtMs !== null && endsAtMs <= now.getTime()) {
    const inGrace = graceEndsAtDate !== null && graceEndsAtDate.getTime() > now.getTime();
    return {
      status: 'EXPIRED',
      isTrial: false,
      isExpired: true,
      inAttendanceGrace: inGrace,
      daysRemaining: 0,
      endsAt: endsAtDate!.toISOString(),
      graceEndsAt: graceEndsAtDate ? graceEndsAtDate.toISOString() : null,
    };
  }

  return {
    status: 'ACTIVE',
    isTrial: false,
    isExpired: false,
    inAttendanceGrace: false,
    daysRemaining:
      endsAtMs !== null ? Math.max(1, Math.ceil((endsAtMs - now.getTime()) / MS_PER_DAY)) : null,
    endsAt: endsAtDate ? endsAtDate.toISOString() : null,
    graceEndsAt: null,
  };
}

/**
 * Enforces that a workspace trial has not expired before allowing write/growth
 * operations (adding/importing employees, sending invites, payroll exports).
 */
export function assertWorkspaceWriteAllowed(
  subscription?: SubscriptionLike | null,
  now: Date = new Date(),
): void {
  const trial = computeTrialStatus(subscription, 0, now);
  if (trial.isExpired) {
    throw new ForbiddenException({
      code: 'TRIAL_EXPIRED',
      message:
        'Your free trial has ended. Upgrade or contact Hazir support to add employees or export data.',
    });
  }
  if (trial.status === 'SUSPENDED') {
    throw new ForbiddenException({
      code: 'SUBSCRIPTION_INACTIVE',
      message: 'Workspace subscription is suspended. Contact Hazir support to reactivate.',
    });
  }
}

/**
 * Mobile attendance punches receive a grace window (`graceDays`, default 3)
 * after trial expiry so field employees are not cut off unexpectedly.
 */
export function assertWorkspaceAttendanceAllowed(
  subscription?: SubscriptionLike | null,
  graceDays = 3,
  now: Date = new Date(),
): void {
  const trial = computeTrialStatus(subscription, graceDays, now);
  if (trial.isExpired && !trial.inAttendanceGrace) {
    throw new ForbiddenException({
      code: 'TRIAL_EXPIRED',
      message:
        'Your company free trial and grace period have ended. Please ask your administrator to activate the workspace.',
    });
  }
  if (trial.status === 'SUSPENDED') {
    throw new ForbiddenException({
      code: 'SUBSCRIPTION_INACTIVE',
      message: 'Your company workspace is currently suspended. Contact your administrator.',
    });
  }
}
