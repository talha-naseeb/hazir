import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsISO8601,
  IsNumber,
  IsPositive,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { EmploymentChangeType } from '@prisma/client';
import { UserRole } from '../../../common/decorators/roles.decorator';
import {
  MAX_ALLOWANCE_SAR,
  MAX_BASIC_SALARY_SAR,
} from '../../../common/utils/compensation.util';

export class EmploymentChangeDto {
  @IsEnum(EmploymentChangeType)
  type: EmploymentChangeType;

  @IsISO8601()
  effectiveDate: string;

  @IsString()
  @Length(3, 300)
  reason: string;

  @ValidateIf((o) => o.type === EmploymentChangeType.TRANSFER)
  @IsString()
  branchId?: string;

  @ValidateIf((o) => o.type === EmploymentChangeType.PROMOTION)
  @IsString()
  @Length(2, 120)
  jobTitle?: string;

  @ValidateIf((o) => o.type === EmploymentChangeType.SALARY)
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @IsPositive()
  @Max(MAX_BASIC_SALARY_SAR)
  basicSalarySar?: number;

  @ValidateIf((o) => o.type === EmploymentChangeType.SALARY)
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(MAX_ALLOWANCE_SAR)
  housingAllowanceSar?: number;

  @ValidateIf((o) => o.type === EmploymentChangeType.SALARY)
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(MAX_ALLOWANCE_SAR)
  transportAllowanceSar?: number;

  @ValidateIf((o) => o.type === EmploymentChangeType.ROLE)
  @IsEnum(UserRole)
  role?: UserRole;

  @ValidateIf((o) => o.type === EmploymentChangeType.MANAGER)
  @IsOptional()
  @IsString()
  @MinLength(1)
  managerId?: string | null;

  @ValidateIf((o) => o.type === EmploymentChangeType.REMOTE_ELIGIBILITY)
  @IsBoolean()
  isRemoteAllowed?: boolean;
}
