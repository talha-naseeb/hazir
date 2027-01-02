import { ForbiddenException } from '@nestjs/common';
import { ReportsService } from './reports.service';

describe('ReportsService', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('fails closed when workspaceId is missing', async () => {
    const service = new ReportsService({} as any);
    await expect(service.getMonthlyAttendanceReport(null, '2027-01')).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.getLeaveBalancesReport(undefined, 2027)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.getPayrollRegisterReport(null, '2027-01')).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.getDocumentExpiryReport(null, 60)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('aggregates monthly attendance per employee without double-counting multiple check-ins on the same day', async () => {
    const prisma: any = {
      user: {
        findMany: jest.fn(async () => [
          {
            id: 'u-1',
            employeeId: 'EMP-001',
            firstName: 'Sara',
            lastName: 'Alotaibi',
            department: 'Operations',
            branch: { name: 'Riyadh HQ' },
          },
        ]),
      },
      attendanceRecord: {
        findMany: jest.fn(async () => [
          { userId: 'u-1', dateIso: '2027-01-03', type: 'CHECK_IN', status: 'VERIFIED', workMode: 'OFFICE' },
          { userId: 'u-1', dateIso: '2027-01-03', type: 'CHECK_OUT', status: 'VERIFIED', workMode: 'OFFICE' },
          { userId: 'u-1', dateIso: '2027-01-04', type: 'CHECK_IN', status: 'FLAGGED', workMode: 'REMOTE' },
          { userId: 'u-1', dateIso: '2027-01-05', type: 'CHECK_IN', status: 'REJECTED', workMode: 'OFFICE' },
        ]),
      },
      attendanceDay: {
        findMany: jest.fn(async () => [
          { userId: 'u-1', workingMinutes: 480, openExceptionCount: 0 },
          { userId: 'u-1', workingMinutes: 420, openExceptionCount: 1 },
        ]),
      },
    };

    const service = new ReportsService(prisma);
    const report = await service.getMonthlyAttendanceReport('ws-1', '2027-01');

    expect(report.period).toBe('2027-01');
    expect(report.rows).toHaveLength(1);
    expect(report.rows[0]).toMatchObject({
      employeeId: 'EMP-001',
      daysPresent: 2,
      officeDays: 1,
      remoteDays: 1,
      verifiedPunches: 2,
      flaggedPunches: 1,
      rejectedPunches: 1,
      totalWorkingMinutes: 900,
      openExceptions: 1,
    });
    expect(report.summary.totalWorkingHours).toBe(15);
  });

  it('marks payroll register as projected when no payroll run exists and locked when run is LOCKED', async () => {
    const prisma: any = {
      payrollRun: {
        findUnique: jest.fn(async () => null),
      },
      user: {
        findMany: jest.fn(async () => [
          {
            employeeId: 'EMP-001',
            firstName: 'Amina',
            lastName: 'Saudi',
            department: 'Finance',
            isSaudi: true,
            nationalId: '1012345678',
            iqamaNumber: null,
            iban: 'SA4420000001234567891234',
            basicSalarySar: 10000,
            housingAllowanceSar: 2500,
            transportAllowanceSar: 500,
          },
        ]),
      },
    };

    const service = new ReportsService(prisma);
    const projected = await service.getPayrollRegisterReport('ws-1', '2027-01');
    expect(projected.runStatus).toBe('NOT_PREPARED');
    expect(projected.isProjected).toBe(true);
    expect(projected.totals.totalGrossSar).toBe(13000);
    expect(projected.totals.totalGosiEmployeeSar).toBe(1218.75);
    expect(projected.totals.totalNetSar).toBe(11781.25);

    prisma.payrollRun.findUnique.mockResolvedValue({
      status: 'LOCKED',
      payslips: [
        {
          employeeIdSnapshot: 'EMP-001',
          employeeNameSnapshot: 'Amina Saudi',
          departmentSnapshot: 'Finance',
          isSaudiSnapshot: true,
          nationalOrIqamaIdSnapshot: '1012345678',
          ibanSnapshot: 'SA4420000001234567891234',
          basicSalaryHalalas: 1000000,
          housingAllowanceHalalas: 250000,
          transportAllowanceHalalas: 50000,
          overtimeHalalas: 0,
          adjustmentsHalalas: 0,
          grossSalaryHalalas: 1300000,
          unpaidLeaveDeductionHalalas: 0,
          gosiEmployeeHalalas: 121875,
          gosiEmployerHalalas: 146875,
          netSalaryHalalas: 1178125,
        },
      ],
    });
    const locked = await service.getPayrollRegisterReport('ws-1', '2027-01');
    expect(locked.runStatus).toBe('LOCKED');
    expect(locked.isProjected).toBe(false);
    expect(locked.totals.totalNetSar).toBe(11781.25);
  });

  it('flags expired and expiring-soon documents using workspace timezone', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2027-01-10T09:00:00.000Z'));
    const prisma: any = {
      workspace: { findUnique: jest.fn(async () => ({ timezone: 'Asia/Riyadh' })) },
      employeeDocument: {
        findMany: jest.fn(async () => [
          {
            id: 'd-1',
            documentType: 'IQAMA',
            title: 'Iqama',
            documentNumber: '2123456789',
            expiryDateIso: '2027-01-05',
            status: 'VERIFIED',
            user: {
              employeeId: 'EMP-002',
              firstName: 'Ravi',
              lastName: 'Kumar',
              department: 'Ops',
              isActive: true,
            },
          },
          {
            id: 'd-2',
            documentType: 'PASSPORT',
            title: 'Passport',
            documentNumber: 'P123',
            expiryDateIso: '2027-02-01',
            status: 'PENDING_VERIFICATION',
            user: {
              employeeId: 'EMP-003',
              firstName: 'Omar',
              lastName: 'Ali',
              department: 'Sales',
              isActive: true,
            },
          },
          {
            id: 'd-3',
            documentType: 'CONTRACT',
            title: 'Contract',
            documentNumber: 'C999',
            expiryDateIso: '2027-09-01',
            status: 'VERIFIED',
            user: {
              employeeId: 'EMP-004',
              firstName: 'Lina',
              lastName: 'Nasser',
              department: 'HR',
              isActive: true,
            },
          },
        ]),
      },
    };

    const service = new ReportsService(prisma);
    const report = await service.getDocumentExpiryReport('ws-1', 60);

    expect(report.summary).toEqual({
      totalFlagged: 2,
      expiredCount: 1,
      expiringSoonCount: 1,
    });
    expect(report.rows.map((r) => ({ id: r.id, urgency: r.urgency, days: r.daysRemaining }))).toEqual([
      { id: 'd-1', urgency: 'EXPIRED', days: -5 },
      { id: 'd-2', urgency: 'EXPIRING_SOON', days: 22 },
    ]);
  });
});
