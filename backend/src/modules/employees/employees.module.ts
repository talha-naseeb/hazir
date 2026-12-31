import { Module } from '@nestjs/common';
import { EmployeesService } from './employees.service';
import { EmployeesController } from './employees.controller';
import { OrganizationGuardService } from './organization-guard.service';
import { EmploymentChangesService } from './employment-changes.service';
import { EmployeeImportController } from './import/employee-import.controller';
import { EmployeeImportService } from './import/employee-import.service';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule],
  controllers: [EmployeeImportController, EmployeesController],
  providers: [
    EmployeesService,
    OrganizationGuardService,
    EmploymentChangesService,
    EmployeeImportService,
  ],
  exports: [EmployeesService, OrganizationGuardService, EmployeeImportService],
})
export class EmployeesModule {}
