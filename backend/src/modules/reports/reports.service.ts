import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  calculateSaudiGosi,
  halalasToSar,
  sarToHalalas,
} from '../../common/utils/gosi.util';
import { getLocalDateIso, RIYADH_TIMEZONE } from '../../common/utils/timezone.util';
import { getPeriodBounds, normalizePeriod } from '../payroll/payroll-shared';
import { resolvePayrollRuleSet } from '../payroll/payroll-rules';

export interface AttendanceMonthlyReportRow {
  userId: string;
  employeeId: string;
  name: string;
  department: string;
  branchName: string;
  daysPresent: number;
  officeDays: number;
  remoteDays: number;
  verifiedPunches: number;
  flaggedPunches: number;
  rejectedPunches: number;
  totalWorkingMinutes: number;
  openExceptions: number;
}

export interface LeaveBalanceReportRow {
  userId: string;
  employeeId: string;
  name: string;
  department: string;
  annualTotal: number;
  annualUsed: number;
  annualRemaining: number;
  sickTotal: number;
  sickUsed: number;
  sickRemaining: number;
  otherUsed: number;
}

export interface PayrollRegisterReportRow {
  employeeId: string;
  name: string;
  department: string;
  isSaudi: boolean;
  nationalOrIqamaId: string;
  iban: string;
  basicSalarySar: number;
  housingAllowanceSar: number;
  transportAllowanceSar: number;
  otherAllowancesSar: number;
  grossSalarySar: number;
  unpaidLeaveDeductionSar: number;
  gosiEmployeeSar: number;
  gosiEmployerSar: number;
  netSalarySar: number;
}

export interface DocumentExpiryReportRow {
  id: string;
  employeeId: string;
  employeeName: string;
  department: string;
  documentType: string;
  title: string;
  documentNumber: string;
  expiryDateIso: string;
  daysRemaining: number;
  urgency: 'EXPIRED' | 'EXPIRING_SOON';
  verificationStatus: string;
}

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  private requireWorkspace(workspaceId?: string | null): string {
    if (!workspaceId) {
      throw new ForbiddenException('A workspace context is required for reports.');
    }
    return workspaceId;
  }

  async getMonthlyAttendanceReport(
    workspaceId?: string | null,
    periodInput?: string,
    filters?: { department?: string; branchId?: string },
  ) {
    const wsId = this.requireWorkspace(workspaceId);
    const period = normalizePeriod(periodInput);
    const { startIso, endIso } = getPeriodBounds(period);

    const userWhere: any = {
      isActive: true,
      memberships: { some: { workspaceId: wsId, status: 'ACTIVE' } },
    };
    if (filters?.department) userWhere.department = filters.department;
    if (filters?.branchId) userWhere.branchId = filters.branchId;

    const [employees, records, days] = await Promise.all([
      this.prisma.user.findMany({
        where: userWhere,
        orderBy: { employeeId: 'asc' },
        select: {
          id: true,
          employeeId: true,
          firstName: true,
          lastName: true,
          department: true,
          branch: { select: { name: true } },
        },
      }),
      this.prisma.attendanceRecord.findMany({
        where: {
          workspaceId: wsId,
          dateIso: { gte: startIso, lte: endIso },
        },
        select: {
          userId: true,
          dateIso: true,
          type: true,
          status: true,
          workMode: true,
        },
      }),
      this.prisma.attendanceDay.findMany({
        where: {
          workspaceId: wsId,
          dateIso: { gte: startIso, lte: endIso },
        },
        select: {
          userId: true,
          workingMinutes: true,
          openExceptionCount: true,
        },
      }),
    ]);

    const daySetsByUser = new Map<
      string,
      {
        all: Set<string>;
        office: Set<string>;
        remote: Set<string>;
        verified: number;
        flagged: number;
        rejected: number;
      }
    >();

    for (const rec of records) {
      let bucket = daySetsByUser.get(rec.userId);
      if (!bucket) {
        bucket = {
          all: new Set(),
          office: new Set(),
          remote: new Set(),
          verified: 0,
          flagged: 0,
          rejected: 0,
        };
        daySetsByUser.set(rec.userId, bucket);
      }
      if (rec.status === 'VERIFIED') bucket.verified += 1;
      else if (rec.status === 'REJECTED') bucket.rejected += 1;
      else bucket.flagged += 1;

      if (rec.type === 'CHECK_IN' && rec.status !== 'REJECTED' && rec.dateIso) {
        bucket.all.add(rec.dateIso);
        if (rec.workMode === 'REMOTE') bucket.remote.add(rec.dateIso);
        else bucket.office.add(rec.dateIso);
      }
    }

    const workByUser = new Map<string, { workingMinutes: number; openExceptions: number }>();
    for (const d of days) {
      const curr = workByUser.get(d.userId) ?? { workingMinutes: 0, openExceptions: 0 };
      curr.workingMinutes += d.workingMinutes || 0;
      curr.openExceptions += d.openExceptionCount || 0;
      workByUser.set(d.userId, curr);
    }

    const rows: AttendanceMonthlyReportRow[] = employees.map((emp) => {
      const stats = daySetsByUser.get(emp.id);
      const work = workByUser.get(emp.id);
      return {
        userId: emp.id,
        employeeId: emp.employeeId,
        name: `${emp.firstName} ${emp.lastName}`.trim(),
        department: emp.department || 'General',
        branchName: emp.branch?.name || 'Unassigned',
        daysPresent: stats?.all.size ?? 0,
        officeDays: stats?.office.size ?? 0,
        remoteDays: stats?.remote.size ?? 0,
        verifiedPunches: stats?.verified ?? 0,
        flaggedPunches: stats?.flagged ?? 0,
        rejectedPunches: stats?.rejected ?? 0,
        totalWorkingMinutes: work?.workingMinutes ?? 0,
        openExceptions: work?.openExceptions ?? 0,
      };
    });

    return {
      period,
      startIso,
      endIso,
      generatedAt: new Date().toISOString(),
      summary: {
        totalEmployees: rows.length,
        totalDaysPresent: rows.reduce((s, r) => s + r.daysPresent, 0),
        totalFlaggedPunches: rows.reduce((s, r) => s + r.flaggedPunches, 0),
        totalWorkingHours: Math.round(
          (rows.reduce((s, r) => s + r.totalWorkingMinutes, 0) / 60) * 10,
        ) / 10,
      },
      rows,
    };
  }

  async getLeaveBalancesReport(
    workspaceId?: string | null,
    yearInput?: number,
    department?: string,
  ) {
    const wsId = this.requireWorkspace(workspaceId);
    const year = yearInput ?? new Date().getFullYear();
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      throw new BadRequestException('Year must be a valid 4-digit year.');
    }

    const userWhere: any = {
      isActive: true,
      memberships: { some: { workspaceId: wsId, status: 'ACTIVE' } },
    };
    if (department) userWhere.department = department;

    const employees = await this.prisma.user.findMany({
      where: userWhere,
      orderBy: { employeeId: 'asc' },
      select: {
        id: true,
        employeeId: true,
        firstName: true,
        lastName: true,
        department: true,
        leaveBalances: {
          where: { year },
          select: { leaveType: true, totalDays: true, usedDays: true },
        },
      },
    });

    const rows: LeaveBalanceReportRow[] = employees.map((emp) => {
      let annualTotal = 0;
      let annualUsed = 0;
      let sickTotal = 0;
      let sickUsed = 0;
      let otherUsed = 0;

      for (const bal of emp.leaveBalances) {
        const key = String(bal.leaveType).toUpperCase();
        if (key === 'ANNUAL' || key === 'ANNUAL_VACATION') {
          annualTotal += bal.totalDays;
          annualUsed += bal.usedDays;
        } else if (key === 'SICK' || key === 'SICK_LEAVE') {
          sickTotal += bal.totalDays;
          sickUsed += bal.usedDays;
        } else {
          otherUsed += bal.usedDays;
        }
      }

      return {
        userId: emp.id,
        employeeId: emp.employeeId,
        name: `${emp.firstName} ${emp.lastName}`.trim(),
        department: emp.department || 'General',
        annualTotal,
        annualUsed,
        annualRemaining: Math.max(0, annualTotal - annualUsed),
        sickTotal,
        sickUsed,
        sickRemaining: Math.max(0, sickTotal - sickUsed),
        otherUsed,
      };
    });

    return {
      year,
      generatedAt: new Date().toISOString(),
      summary: {
        totalEmployees: rows.length,
        totalAnnualRemaining: rows.reduce((s, r) => s + r.annualRemaining, 0),
        totalAnnualUsed: rows.reduce((s, r) => s + r.annualUsed, 0),
        totalSickUsed: rows.reduce((s, r) => s + r.sickUsed, 0),
      },
      rows,
    };
  }

  async getPayrollRegisterReport(workspaceId?: string | null, periodInput?: string) {
    const wsId = this.requireWorkspace(workspaceId);
    const period = normalizePeriod(periodInput);

    const existingRun = await this.prisma.payrollRun.findUnique({
      where: { workspaceId_period: { workspaceId: wsId, period } },
      include: { payslips: { orderBy: { employeeIdSnapshot: 'asc' } } },
    });

    let rows: PayrollRegisterReportRow[];
    let runStatus: 'NOT_PREPARED' | 'PREPARED' | 'REVIEWED' | 'LOCKED';

    if (existingRun) {
      runStatus = existingRun.status as 'PREPARED' | 'REVIEWED' | 'LOCKED';
      rows = existingRun.payslips.map((slip) => ({
        employeeId: slip.employeeIdSnapshot,
        name: slip.employeeNameSnapshot,
        department: slip.departmentSnapshot || 'General',
        isSaudi: slip.isSaudiSnapshot,
        nationalOrIqamaId: slip.nationalOrIqamaIdSnapshot || '—',
        iban: slip.ibanSnapshot || '—',
        basicSalarySar: halalasToSar(slip.basicSalaryHalalas),
        housingAllowanceSar: halalasToSar(slip.housingAllowanceHalalas),
        transportAllowanceSar: halalasToSar(slip.transportAllowanceHalalas),
        otherAllowancesSar: halalasToSar(
          slip.overtimeHalalas + Math.max(0, slip.adjustmentsHalalas),
        ),
        grossSalarySar: halalasToSar(slip.grossSalaryHalalas),
        unpaidLeaveDeductionSar: halalasToSar(slip.unpaidLeaveDeductionHalalas),
        gosiEmployeeSar: halalasToSar(slip.gosiEmployeeHalalas),
        gosiEmployerSar: halalasToSar(slip.gosiEmployerHalalas),
        netSalarySar: halalasToSar(slip.netSalaryHalalas),
      }));
    } else {
      runStatus = 'NOT_PREPARED';
      const rules = resolvePayrollRuleSet(period);
      const employees = await this.prisma.user.findMany({
        where: {
          isActive: true,
          memberships: { some: { workspaceId: wsId, status: 'ACTIVE' } },
        },
        orderBy: { employeeId: 'asc' },
      });

      rows = employees.map((emp) => {
        const basicHalalas = sarToHalalas(emp.basicSalarySar);
        const housingHalalas = sarToHalalas(emp.housingAllowanceSar);
        const transportHalalas = sarToHalalas(emp.transportAllowanceSar);
        const gosi = calculateSaudiGosi(
          emp.basicSalarySar,
          emp.housingAllowanceSar,
          emp.isSaudi,
          rules.gosi,
        );
        const grossHalalas = basicHalalas + housingHalalas + transportHalalas;
        const netHalalas = Math.max(0, grossHalalas - gosi.employeeShareHalalas);
        return {
          employeeId: emp.employeeId,
          name: `${emp.firstName} ${emp.lastName}`.trim(),
          department: emp.department || 'General',
          isSaudi: emp.isSaudi,
          nationalOrIqamaId: (emp.isSaudi ? emp.nationalId : emp.iqamaNumber) || '—',
          iban: emp.iban || '—',
          basicSalarySar: halalasToSar(basicHalalas),
          housingAllowanceSar: halalasToSar(housingHalalas),
          transportAllowanceSar: halalasToSar(transportHalalas),
          otherAllowancesSar: 0,
          grossSalarySar: halalasToSar(grossHalalas),
          unpaidLeaveDeductionSar: 0,
          gosiEmployeeSar: halalasToSar(gosi.employeeShareHalalas),
          gosiEmployerSar: halalasToSar(gosi.employerShareHalalas),
          netSalarySar: halalasToSar(netHalalas),
        };
      });
    }

    const round2 = (n: number) => Math.round(n * 100) / 100;

    return {
      period,
      currency: 'SAR',
      runStatus,
      isProjected: runStatus !== 'LOCKED',
      generatedAt: new Date().toISOString(),
      totals: {
        totalEmployees: rows.length,
        totalBasicSar: round2(rows.reduce((s, r) => s + r.basicSalarySar, 0)),
        totalHousingSar: round2(rows.reduce((s, r) => s + r.housingAllowanceSar, 0)),
        totalTransportSar: round2(rows.reduce((s, r) => s + r.transportAllowanceSar, 0)),
        totalGrossSar: round2(rows.reduce((s, r) => s + r.grossSalarySar, 0)),
        totalGosiEmployeeSar: round2(rows.reduce((s, r) => s + r.gosiEmployeeSar, 0)),
        totalGosiEmployerSar: round2(rows.reduce((s, r) => s + r.gosiEmployerSar, 0)),
        totalNetSar: round2(rows.reduce((s, r) => s + r.netSalarySar, 0)),
      },
      rows,
    };
  }

  async getDocumentExpiryReport(workspaceId?: string | null, withinDays = 60) {
    const wsId = this.requireWorkspace(workspaceId);
    const clampedDays = Math.min(365, Math.max(1, Math.floor(withinDays || 60)));

    const workspace = await this.prisma.workspace?.findUnique?.({
      where: { id: wsId },
      select: { timezone: true },
    });
    const todayIso = getLocalDateIso(new Date(), workspace?.timezone || RIYADH_TIMEZONE);
    const todayMs = Date.parse(`${todayIso}T00:00:00.000Z`);

    const docs = await this.prisma.employeeDocument.findMany({
      where: {
        workspaceId: wsId,
        expiryDateIso: { not: null },
      },
      orderBy: { expiryDateIso: 'asc' },
      include: {
        user: {
          select: {
            employeeId: true,
            firstName: true,
            lastName: true,
            department: true,
            isActive: true,
          },
        },
      },
    });

    const rows: DocumentExpiryReportRow[] = [];
    for (const doc of docs) {
      if (!doc.expiryDateIso || !doc.user?.isActive) continue;
      const expiryMs = Date.parse(`${doc.expiryDateIso.slice(0, 10)}T00:00:00.000Z`);
      if (!Number.isFinite(expiryMs)) continue;
      const daysRemaining = Math.floor((expiryMs - todayMs) / 86_400_000);
      if (daysRemaining > clampedDays) continue;

      rows.push({
        id: doc.id,
        employeeId: doc.user.employeeId,
        employeeName: `${doc.user.firstName} ${doc.user.lastName}`.trim(),
        department: doc.user.department || 'General',
        documentType: String(doc.documentType),
        title: doc.title,
        documentNumber: doc.documentNumber || '—',
        expiryDateIso: doc.expiryDateIso.slice(0, 10),
        daysRemaining,
        urgency: daysRemaining < 0 ? 'EXPIRED' : 'EXPIRING_SOON',
        verificationStatus: String(doc.status),
      });
    }

    rows.sort((a, b) => a.daysRemaining - b.daysRemaining);

    return {
      withinDays: clampedDays,
      asOfIso: todayIso,
      generatedAt: new Date().toISOString(),
      summary: {
        totalFlagged: rows.length,
        expiredCount: rows.filter((r) => r.urgency === 'EXPIRED').length,
        expiringSoonCount: rows.filter((r) => r.urgency === 'EXPIRING_SOON').length,
      },
      rows,
    };
  }
}
