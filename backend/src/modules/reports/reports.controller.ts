import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { ReportsService } from './reports.service';
import { Roles, UserRole } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('HR Reports')
@Controller('reports')
@ApiBearerAuth()
@UseGuards(RolesGuard)
@Roles(UserRole.HR_ADMIN, UserRole.SUPER_ADMIN)
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('attendance-monthly')
  @ApiOperation({ summary: 'Monthly attendance summary per employee for HR export' })
  @ApiQuery({ name: 'period', required: false, example: '2027-01' })
  @ApiQuery({ name: 'department', required: false })
  @ApiQuery({ name: 'branchId', required: false })
  async getAttendanceMonthly(
    @CurrentUser() user: AuthenticatedUser,
    @Query('period') period?: string,
    @Query('department') department?: string,
    @Query('branchId') branchId?: string,
  ) {
    return this.reportsService.getMonthlyAttendanceReport(user.workspaceId, period, {
      department: department?.trim() || undefined,
      branchId: branchId?.trim() || undefined,
    });
  }

  @Get('leave-balances')
  @ApiOperation({ summary: 'Company-wide employee leave balances report for HR export' })
  @ApiQuery({ name: 'year', required: false, example: 2027 })
  @ApiQuery({ name: 'department', required: false })
  async getLeaveBalances(
    @CurrentUser() user: AuthenticatedUser,
    @Query('year') year?: string,
    @Query('department') department?: string,
  ) {
    const parsedYear = year ? Number.parseInt(year, 10) : undefined;
    return this.reportsService.getLeaveBalancesReport(
      user.workspaceId,
      parsedYear && Number.isFinite(parsedYear) ? parsedYear : undefined,
      department?.trim() || undefined,
    );
  }

  @Get('payroll-register')
  @ApiOperation({ summary: 'Monthly payroll register (locked run or projected preview) for HR export' })
  @ApiQuery({ name: 'period', required: false, example: '2027-01' })
  async getPayrollRegister(
    @CurrentUser() user: AuthenticatedUser,
    @Query('period') period?: string,
  ) {
    return this.reportsService.getPayrollRegisterReport(user.workspaceId, period);
  }

  @Get('document-expiry')
  @ApiOperation({ summary: 'Expired and expiring-soon employee documents report for HR export' })
  @ApiQuery({ name: 'withinDays', required: false, example: 60 })
  async getDocumentExpiry(
    @CurrentUser() user: AuthenticatedUser,
    @Query('withinDays') withinDays?: string,
  ) {
    const parsed = withinDays ? Number.parseInt(withinDays, 10) : 60;
    return this.reportsService.getDocumentExpiryReport(
      user.workspaceId,
      Number.isFinite(parsed) ? parsed : 60,
    );
  }
}
