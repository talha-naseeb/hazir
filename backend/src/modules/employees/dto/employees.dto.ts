import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsPositive,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { UserRole } from '../../../common/decorators/roles.decorator';
import {
  MAX_ALLOWANCE_SAR,
  MAX_BASIC_SALARY_SAR,
} from '../../../common/utils/compensation.util';

export class InitialLeaveBalanceDto {
  @ApiProperty({ example: 'ANNUAL' })
  @IsString()
  @IsNotEmpty()
  leaveType: string;

  @ApiProperty({ example: 30 })
  @IsInt()
  @Min(0)
  @Max(365)
  totalDays: number;
}

export class CreateEmployeeDto {
  @ApiProperty({ example: 'EMP-006' })
  @IsString()
  @IsNotEmpty()
  employeeId: string;

  @ApiProperty({ example: 'ahmed.mansoor@hazir.online' })
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @ApiProperty({ example: 'Ahmed' })
  @IsString()
  @IsNotEmpty()
  firstName: string;

  @ApiProperty({ example: 'Mansoor' })
  @IsString()
  @IsNotEmpty()
  lastName: string;

  @ApiPropertyOptional({ example: '+966 50 123 4567' })
  @IsString()
  @IsOptional()
  phone?: string;

  @ApiPropertyOptional({ example: '1088776655' })
  @IsString()
  @IsOptional()
  nationalId?: string;

  @ApiPropertyOptional({ example: '2099887766' })
  @IsString()
  @IsOptional()
  iqamaNumber?: string;

  @ApiProperty({ example: true })
  @IsBoolean()
  @IsNotEmpty()
  isSaudi: boolean;

  @ApiProperty({ example: 'Engineering' })
  @IsString()
  @IsNotEmpty()
  department: string;

  @ApiProperty({ example: 'DevOps Engineer' })
  @IsString()
  @IsNotEmpty()
  jobTitle: string;

  @ApiProperty({ enum: UserRole, example: UserRole.EMPLOYEE })
  @IsEnum(UserRole)
  @IsNotEmpty()
  role: UserRole;

  @ApiProperty({ example: 12000, description: 'Monthly basic salary in SAR (> 0)' })
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @IsPositive()
  @Max(MAX_BASIC_SALARY_SAR)
  @IsNotEmpty()
  basicSalarySar: number;

  @ApiPropertyOptional({ example: 3000, default: 0 })
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(MAX_ALLOWANCE_SAR)
  @IsOptional()
  housingAllowanceSar?: number;

  @ApiPropertyOptional({ example: 1000, default: 0 })
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(MAX_ALLOWANCE_SAR)
  @IsOptional()
  transportAllowanceSar?: number;

  @ApiPropertyOptional({ example: 'branch-ruh-hq-01' })
  @IsString()
  @IsOptional()
  branchId?: string;

  @ApiPropertyOptional({ example: 'manager-user-uuid' })
  @IsString()
  @IsOptional()
  managerId?: string;

  @ApiPropertyOptional()
  @IsString() @IsOptional()
  fullNameAr?: string;

  @ApiPropertyOptional()
  @IsString() @IsOptional()
  titleAr?: string;

  @ApiPropertyOptional()
  @IsString() @IsOptional()
  departmentAr?: string;

  @ApiPropertyOptional({ default: false })
  @IsBoolean() @IsOptional()
  isRemoteAllowed?: boolean;

  @ApiPropertyOptional({ type: [InitialLeaveBalanceDto] })
  @IsArray()
  @ArrayUnique((balance: InitialLeaveBalanceDto) => balance.leaveType)
  @ValidateNested({ each: true })
  @Type(() => InitialLeaveBalanceDto)
  @IsOptional()
  initialLeaveBalances?: InitialLeaveBalanceDto[];
}

export const PERSON_NAME_PATTERN = /^[\p{L}][\p{L}\s.'-]*$/u;
export const PHONE_PATTERN = /^\+?[0-9][0-9\s-]{6,19}$/;

export class UpdateEmployeeDto {
  @ApiPropertyOptional({ example: 'Ahmed' })
  @IsString()
  @IsOptional()
  @MinLength(2)
  @MaxLength(50)
  @Matches(PERSON_NAME_PATTERN, { message: 'firstName must contain letters only' })
  firstName?: string;

  @ApiPropertyOptional({ example: 'Mansoor' })
  @IsString()
  @IsOptional()
  @MinLength(2)
  @MaxLength(50)
  @Matches(PERSON_NAME_PATTERN, { message: 'lastName must contain letters only' })
  lastName?: string;

  @ApiPropertyOptional({ example: '+966 50 999 8888' })
  @IsString()
  @IsOptional()
  @Matches(PHONE_PATTERN, { message: 'phone must be a valid phone number' })
  phone?: string;

  @ApiPropertyOptional({ example: 'Senior DevOps Engineer' })
  @IsString()
  @IsOptional()
  jobTitle?: string;

  @ApiPropertyOptional({ example: 'Engineering' })
  @IsString()
  @IsOptional()
  department?: string;

  @ApiPropertyOptional({ example: 'أحمد منصور' })
  @IsString()
  @IsOptional()
  fullNameAr?: string;

  @ApiPropertyOptional({ example: 'مهندس أول' })
  @IsString()
  @IsOptional()
  titleAr?: string;

  @ApiPropertyOptional({ example: 'الهندسة' })
  @IsString()
  @IsOptional()
  departmentAr?: string;

  @ApiPropertyOptional({ example: true })
  @IsBoolean()
  @IsOptional()
  isSaudi?: boolean;

  @ApiPropertyOptional({ example: true })
  @IsBoolean()
  @IsOptional()
  isRemoteAllowed?: boolean;
}

export class EmploymentStatusDto {
  @ApiProperty({ example: 'Resigned' })
  @IsString()
  @Length(3, 300)
  reason: string;
}

/** Self-service profile edit (mobile View Profile): name, phone, picture. */
export class UpdateMyProfileDto {
  @ApiPropertyOptional({ example: 'Sara Alotaibi' })
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(80)
  @Matches(PERSON_NAME_PATTERN, {
    message: 'fullName must contain letters and spaces only',
  })
  fullName?: string;

  @ApiPropertyOptional({ example: '+966 50 482 9104' })
  @IsOptional()
  @IsString()
  @Matches(PHONE_PATTERN, { message: 'phone must be a valid phone number' })
  phone?: string;

  @ApiPropertyOptional({
    description:
      'Profile picture as a small data URI (jpeg/png/webp, client-resized) or https URL; null clears it',
  })
  @IsOptional()
  @IsString()
  @MaxLength(90000)
  @Matches(/^(data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+|https:\/\/[^\s]+)$/, {
    message: 'avatarUrl must be a jpeg/png/webp data URI or https URL',
  })
  avatarUrl?: string | null;
}
