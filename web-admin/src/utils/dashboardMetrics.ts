/**
 * Dashboard metric derivations (M1, 2027-01-01).
 *
 * The dashboard previously mixed scopes: the attendance KPI counted the
 * last-100 punches ever fetched as "today" (100% present, 95 verified),
 * while branch cards counted today's punches (0% on-site) and "Who's Off"
 * counted every approved leave ever (11). Every figure here is scoped to
 * the same calendar day so the cards cannot contradict each other.
 */

export interface DashboardPunch {
  employeeId: string;
  type: string;
  status: string;
  dateIso?: string;
}

export interface DashboardLeave {
  employeeId: string;
  status: string;
  startDate: string;
  endDate: string;
}

/** Punches recorded on `todayIso` (local yyyy-mm-dd) only. */
export function punchesOnDay<T extends DashboardPunch>(
  punches: T[],
  todayIso: string,
): T[] {
  return punches.filter((punch) => punch.dateIso === todayIso);
}

export interface TodayAttendanceSummary {
  /** Distinct employees who checked in today. */
  checkedIn: number;
  /** Verified punches recorded today. */
  verifiedPunchesCount: number;
  /** Non-verified (flagged/rejected) punches recorded today. */
  flaggedPunchesCount: number;
}

export function summariseTodayAttendance(
  punches: DashboardPunch[],
  todayIso: string,
): TodayAttendanceSummary {
  const today = punchesOnDay(punches, todayIso);
  const verifiedPunchesCount = today.filter(
    (punch) => punch.status === 'VERIFIED',
  ).length;
  return {
    checkedIn: new Set(
      today
        .filter((punch) => punch.type === 'CHECK_IN')
        .map((punch) => punch.employeeId),
    ).size,
    verifiedPunchesCount,
    flaggedPunchesCount: today.length - verifiedPunchesCount,
  };
}

/**
 * Distinct employees on approved leave that covers today — "who's off",
 * not every approved leave in history. When `activeEmployeeIds` is given,
 * leaves for people no longer on the roster are excluded.
 */
export function countOnApprovedLeaveToday(
  leaves: DashboardLeave[],
  todayIso: string,
  activeEmployeeIds?: ReadonlySet<string>,
): number {
  const ids = new Set<string>();
  for (const leave of leaves) {
    if (leave.status !== 'APPROVED') continue;
    if (leave.startDate.slice(0, 10) > todayIso) continue;
    if (leave.endDate.slice(0, 10) < todayIso) continue;
    if (activeEmployeeIds && !activeEmployeeIds.has(leave.employeeId)) {
      continue;
    }
    ids.add(leave.employeeId);
  }
  return ids.size;
}
