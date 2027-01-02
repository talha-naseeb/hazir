import { ForbiddenException } from '@nestjs/common';
import {
  assertWorkspaceAttendanceAllowed,
  assertWorkspaceWriteAllowed,
  computeTrialStatus,
} from './trial.util';

describe('trial.util', () => {
  const now = new Date('2027-01-10T12:00:00Z');

  it('reports active TRIALING status with accurate remaining days', () => {
    const endsAt = new Date(now.getTime() + 15 * 24 * 60 * 60 * 1000);
    const summary = computeTrialStatus(
      { status: 'TRIALING', currentPeriodEnd: endsAt },
      3,
      now,
    );
    expect(summary.status).toBe('TRIALING');
    expect(summary.isTrial).toBe(true);
    expect(summary.isExpired).toBe(false);
    expect(summary.daysRemaining).toBe(15);
    expect(() => assertWorkspaceWriteAllowed({ status: 'TRIALING', currentPeriodEnd: endsAt }, now)).not.toThrow();
    expect(() => assertWorkspaceAttendanceAllowed({ status: 'TRIALING', currentPeriodEnd: endsAt }, 3, now)).not.toThrow();
  });

  it('blocks admin writes on expiry while allowing mobile attendance during the 3-day grace window', () => {
    const expiredOneDayAgo = new Date(now.getTime() - 1 * 24 * 60 * 60 * 1000);
    const summary = computeTrialStatus(
      { status: 'TRIALING', currentPeriodEnd: expiredOneDayAgo },
      3,
      now,
    );
    expect(summary.status).toBe('EXPIRED');
    expect(summary.isExpired).toBe(true);
    expect(summary.inAttendanceGrace).toBe(true);
    expect(summary.daysRemaining).toBe(0);

    expect(() =>
      assertWorkspaceWriteAllowed({ status: 'TRIALING', currentPeriodEnd: expiredOneDayAgo }, now),
    ).toThrow(ForbiddenException);
    expect(() =>
      assertWorkspaceAttendanceAllowed(
        { status: 'TRIALING', currentPeriodEnd: expiredOneDayAgo },
        3,
        now,
      ),
    ).not.toThrow();
  });

  it('blocks mobile attendance once the grace window also passes', () => {
    const expiredFiveDaysAgo = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000);
    const summary = computeTrialStatus(
      { status: 'TRIALING', currentPeriodEnd: expiredFiveDaysAgo },
      3,
      now,
    );
    expect(summary.isExpired).toBe(true);
    expect(summary.inAttendanceGrace).toBe(false);

    expect(() =>
      assertWorkspaceAttendanceAllowed(
        { status: 'TRIALING', currentPeriodEnd: expiredFiveDaysAgo },
        3,
        now,
      ),
    ).toThrow(ForbiddenException);
  });

  it('allows ACTIVE subscriptions without expiry and expires time-boxed ACTIVE periods once ended', () => {
    const summary = computeTrialStatus({ status: 'ACTIVE', currentPeriodEnd: null }, 3, now);
    expect(summary.status).toBe('ACTIVE');
    expect(summary.isTrial).toBe(false);
    expect(summary.isExpired).toBe(false);

    const active30d = computeTrialStatus(
      { status: 'ACTIVE', currentPeriodEnd: new Date(now.getTime() + 30 * 86_400_000) },
      3,
      now,
    );
    expect(active30d.status).toBe('ACTIVE');
    expect(active30d.daysRemaining).toBe(30);
    expect(active30d.isExpired).toBe(false);

    const expiredGrant = computeTrialStatus(
      { status: 'ACTIVE', currentPeriodEnd: new Date(now.getTime() - 86_400_000) },
      3,
      now,
    );
    expect(expiredGrant.status).toBe('EXPIRED');
    expect(expiredGrant.isExpired).toBe(true);
    expect(() =>
      assertWorkspaceWriteAllowed(
        { status: 'ACTIVE', currentPeriodEnd: new Date(now.getTime() - 86_400_000) },
        now,
      ),
    ).toThrow(ForbiddenException);
  });
});
