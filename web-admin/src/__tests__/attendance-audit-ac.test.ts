import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LivePunchLog } from '../data/mockAdminData';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const mockFetchAdminBranches = vi.fn();
const mockFetchAttendanceExceptions = vi.fn();
const mockReviewAttendanceException = vi.fn();
const mockFetchPendingRemoteRequests = vi.fn();
const mockDecideRemoteRequest = vi.fn();
const mockListShifts = vi.fn();
const mockFetchEmployees = vi.fn();

vi.mock('../api/client', async () => {
  const actual = await vi.importActual<typeof import('../api/client')>('../api/client');
  return {
    ...actual,
    fetchAdminBranches: (...args: unknown[]) => mockFetchAdminBranches(...args),
    fetchAttendanceExceptions: (...args: unknown[]) =>
      mockFetchAttendanceExceptions(...args),
    reviewAttendanceException: (...args: unknown[]) =>
      mockReviewAttendanceException(...args),
    fetchPendingRemoteRequests: (...args: unknown[]) =>
      mockFetchPendingRemoteRequests(...args),
    decideRemoteRequest: (...args: unknown[]) => mockDecideRemoteRequest(...args),
  };
});

vi.mock('../api/copilotApi', async () => {
  const actual =
    await vi.importActual<typeof import('../api/copilotApi')>('../api/copilotApi');
  return {
    ...actual,
    listShifts: (...args: unknown[]) => mockListShifts(...args),
  };
});

vi.mock('../api/employeesApi', async () => {
  const actual =
    await vi.importActual<typeof import('../api/employeesApi')>('../api/employeesApi');
  return {
    ...actual,
    fetchEmployees: (...args: unknown[]) => mockFetchEmployees(...args),
  };
});

import { AttendanceView } from '../components/AttendanceView';

const exceptionItem = {
  id: 'ex-1',
  type: 'OUTSIDE_OFFICE_GEOFENCE',
  severity: 'MEDIUM' as const,
  status: 'OPEN' as const,
  detailsJson: { distanceMeters: 420, branchName: 'Riyadh HQ', geofenceRadiusMeters: 150 },
  createdAt: '2026-12-31T08:05:00.000Z',
  day: {
    dateIso: '2026-12-31',
    mode: 'OFFICE',
    user: { fullName: 'Sara Ali', employeeId: 'EMP-010', department: 'Operations' },
  },
};

const remoteItem = {
  id: 'rem-1',
  startDateIso: '2027-01-03',
  endDateIso: '2027-01-04',
  reason: 'Home internet maintenance visit',
  status: 'PENDING' as const,
  createdAt: '2026-12-31T07:00:00.000Z',
  user: { fullName: 'Omar Khalid', employeeId: 'EMP-011', department: 'Engineering' },
};

const punch: LivePunchLog = {
  id: 'log-1',
  employeeName: 'Sara Ali',
  employeeId: 'EMP-010',
  jobTitle: 'Operations Lead',
  branchName: 'Riyadh HQ',
  type: 'CHECK_IN',
  timestamp: '31 Dec 2026, 8:05 AM',
  dateIso: '2026-12-31',
  workMode: 'OFFICE',
  distanceMeters: 24,
  accuracyMeters: 8.2,
  status: 'VERIFIED',
  securityFlags: [],
  isMockLocation: false,
  isDeviceRooted: false,
  biometricVerified: true,
  wasOfflineSynced: false,
  attestationStatus: 'VERIFIED',
};

function findButton(container: HTMLElement, text: string) {
  return Array.from(container.querySelectorAll('button')).find((b) =>
    b.textContent?.includes(text),
  );
}

describe('Design A+C: Attendance + Audit Logs drawers', () => {
  let container: HTMLDivElement;
  let root: Root | null;

  beforeEach(() => {
    vi.clearAllMocks();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    mockFetchAdminBranches.mockResolvedValue([]);
    mockFetchAttendanceExceptions.mockResolvedValue([exceptionItem]);
    mockReviewAttendanceException.mockResolvedValue(undefined);
    mockFetchPendingRemoteRequests.mockResolvedValue([remoteItem]);
    mockDecideRemoteRequest.mockResolvedValue(undefined);
    mockListShifts.mockResolvedValue([]);
    mockFetchEmployees.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 100 });
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root?.unmount();
      });
      root = null;
    }
    container.remove();
  });

  async function renderAttendance(selectedPunch: LivePunchLog | null = null) {
    await act(async () => {
      root?.render(
        React.createElement(AttendanceView, {
          selectedPunch,
          onCloseInspection: vi.fn(),
          onSelectPunch: vi.fn(),
          isArabic: false,
          attendance: [punch],
        }),
      );
    });
  }

  it('exception Accept/Escalate live in the drawer, not the row', async () => {
    await renderAttendance();
    await act(async () => {
      findButton(container, 'Exceptions Review')?.click();
    });
    expect(findButton(container, 'Accept (Justified)')).toBeUndefined();
    expect(findButton(container, 'Escalate')).toBeUndefined();

    const row = container.querySelector(
      'button[aria-label="Open exception details for Sara Ali"]',
    ) as HTMLButtonElement;
    expect(row).toBeTruthy();
    await act(async () => {
      row.click();
    });

    const accept = findButton(container, 'Accept (Justified)');
    expect(accept).toBeTruthy();
    expect(findButton(container, 'Escalate')).toBeTruthy();
    expect(container.textContent).toContain('420 m away from Riyadh HQ');

    await act(async () => {
      accept?.click();
    });
    expect(mockReviewAttendanceException).toHaveBeenCalledWith(
      'ex-1',
      'ACCEPTED',
      'Reviewed via Web Admin Console',
    );
  });

  it('remote Approve/Reject live in the drawer, not the row', async () => {
    await renderAttendance();
    await act(async () => {
      findButton(container, 'Remote Requests')?.click();
    });
    expect(findButton(container, 'Approve')).toBeUndefined();
    expect(findButton(container, 'Reject')).toBeUndefined();

    const row = container.querySelector(
      'button[aria-label="Open remote request details for Omar Khalid"]',
    ) as HTMLButtonElement;
    await act(async () => {
      row.click();
    });
    expect(container.textContent).toContain('Home internet maintenance visit');

    await act(async () => {
      findButton(container, 'Approve')?.click();
    });
    expect(mockDecideRemoteRequest).toHaveBeenCalledWith('rem-1', 'APPROVED');
  });

  it('punch detail opens as a drawer with the audit layers', async () => {
    await renderAttendance(punch);
    expect(container.textContent).toContain('6-Layer Anti-Spoofing Audit');
    expect(findButton(container, 'Close Audit Record')).toBeTruthy();
    expect(container.querySelector('[role="dialog"]')).toBeTruthy();
  });
});
