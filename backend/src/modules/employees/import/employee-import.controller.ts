import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { CurrentUser, AuthenticatedUser } from '../../../common/decorators/current-user.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { EmployeeImportService } from './employee-import.service';
import { CsvImportCommitDto, CsvImportPreviewDto } from './employee-import.dto';

/**
 * Registered BEFORE EmployeesController in EmployeesModule so `/employees/import/*`
 * routes never collide with `/employees/:id`.
 */
@ApiTags('Employees CSV Import')
@ApiBearerAuth()
@Controller('employees/import')
export class EmployeeImportController {
  constructor(private readonly importService: EmployeeImportService) {}

  @Get('template')
  @UseGuards(RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN)
  @ApiOperation({ summary: 'Download the CSV template for bulk employee onboarding' })
  getTemplate() {
    return this.importService.getTemplate();
  }

  @Post('preview')
  @UseGuards(RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN)
  @ApiOperation({
    summary:
      'Validate a CSV upload without writing: reports per-row errors, duplicates, active existing members, and seat capacity',
  })
  preview(
    @Body() dto: CsvImportPreviewDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.importService.preview(dto, actor);
  }

  @Post('commit')
  @UseGuards(RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN)
  @ApiOperation({
    summary:
      'Commit a validated CSV import: creates invites + queues activation emails, skipping active members',
  })
  commit(
    @Body() dto: CsvImportCommitDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.importService.commit(dto, actor);
  }
}
