import { apiClient, ApiError, getApiMessage } from './client';

export interface AttendanceMonthlyRow {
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

export interface AttendanceMonthlyReport {
  period: string;
  startIso: string;
  endIso: string;
  generatedAt: string;
  summary: {
    totalEmployees: number;
    totalDaysPresent: number;
    totalFlaggedPunches: number;
    totalWorkingHours: number;
  };
  rows: AttendanceMonthlyRow[];
}

export interface LeaveBalanceRow {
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

export interface LeaveBalancesReport {
  year: number;
  generatedAt: string;
  summary: {
    totalEmployees: number;
    totalAnnualRemaining: number;
    totalAnnualUsed: number;
    totalSickUsed: number;
  };
  rows: LeaveBalanceRow[];
}

export interface PayrollRegisterRow {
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

export interface PayrollRegisterReport {
  period: string;
  currency: 'SAR';
  runStatus: 'NOT_PREPARED' | 'PREPARED' | 'REVIEWED' | 'LOCKED';
  isProjected: boolean;
  generatedAt: string;
  totals: {
    totalEmployees: number;
    totalBasicSar: number;
    totalHousingSar: number;
    totalTransportSar: number;
    totalGrossSar: number;
    totalGosiEmployeeSar: number;
    totalGosiEmployerSar: number;
    totalNetSar: number;
  };
  rows: PayrollRegisterRow[];
}

export interface DocumentExpiryRow {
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

export interface DocumentExpiryReport {
  withinDays: number;
  asOfIso: string;
  generatedAt: string;
  summary: {
    totalFlagged: number;
    expiredCount: number;
    expiringSoonCount: number;
  };
  rows: DocumentExpiryRow[];
}

export async function fetchAttendanceMonthlyReport(params: {
  period?: string;
  department?: string;
  branchId?: string;
}): Promise<AttendanceMonthlyReport> {
  try {
    const { data } = await apiClient.get<AttendanceMonthlyReport>(
      '/reports/attendance-monthly',
      { params },
    );
    return data;
  } catch (error) {
    throw new ApiError(getApiMessage(error));
  }
}

export async function fetchLeaveBalancesReport(params: {
  year?: number;
  department?: string;
}): Promise<LeaveBalancesReport> {
  try {
    const { data } = await apiClient.get<LeaveBalancesReport>(
      '/reports/leave-balances',
      { params },
    );
    return data;
  } catch (error) {
    throw new ApiError(getApiMessage(error));
  }
}

export async function fetchPayrollRegisterReport(params: {
  period?: string;
}): Promise<PayrollRegisterReport> {
  try {
    const { data } = await apiClient.get<PayrollRegisterReport>(
      '/reports/payroll-register',
      { params },
    );
    return data;
  } catch (error) {
    throw new ApiError(getApiMessage(error));
  }
}

export async function fetchDocumentExpiryReport(params: {
  withinDays?: number;
}): Promise<DocumentExpiryReport> {
  try {
    const { data } = await apiClient.get<DocumentExpiryReport>(
      '/reports/document-expiry',
      { params },
    );
    return data;
  } catch (error) {
    throw new ApiError(getApiMessage(error));
  }
}
