import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  LeaveApprovalPolicy,
  MembershipRole,
  MembershipStatus,
  SsoConnectionStatus,
  SsoProviderType,
  WorkspacePlanCode,
  WorkspaceStatus,
  WorkspaceType,
} from '@prisma/client';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateWorkspaceDto {
  @ApiProperty({ enum: WorkspaceType })
  @IsEnum(WorkspaceType)
  type: WorkspaceType;

  @ApiProperty({ example: 'Macquires Riyadh' })
  @IsString()
  @MinLength(2)
  name: string;

  @ApiPropertyOptional({ example: 'ماكوايرز الرياض' })
  @IsOptional()
  @IsString()
  nameAr?: string;

  @ApiPropertyOptional({ example: 'SA' })
  @IsOptional()
  @IsString()
  country?: string;

  @ApiPropertyOptional({ example: 'Asia/Riyadh' })
  @IsOptional()
  @IsString()
  timezone?: string;

  @ApiPropertyOptional({ example: 'SAR' })
  @IsOptional()
  @IsString()
  currency?: string;

  @ApiPropertyOptional({ enum: WorkspacePlanCode })
  @IsOptional()
  @IsEnum(WorkspacePlanCode)
  planCode?: WorkspacePlanCode;

  @ApiPropertyOptional({ enum: LeaveApprovalPolicy })
  @IsOptional()
  @IsEnum(LeaveApprovalPolicy)
  leaveApprovalPolicy?: LeaveApprovalPolicy;

  @ApiPropertyOptional({
    example: 'owner@client-company.com',
    description:
      'BUSINESS only: email of the client admin who will own the new workspace. ' +
      'When supplied, the workspace is created for that client (their account + OWNER ' +
      'membership) and the platform operator receives NO membership in it.',
  })
  @IsOptional()
  @IsEmail()
  ownerEmail?: string;

  @ApiPropertyOptional({ example: 'Sara Alotaibi', description: 'Display name for the client admin account' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  ownerName?: string;
}

export class ConvertToBusinessDto {
  @ApiProperty({ example: 'Acme Tech LLC' })
  @IsString()
  @MinLength(2)
  name: string;

  @ApiPropertyOptional({ enum: WorkspacePlanCode, default: WorkspacePlanCode.BUSINESS_STARTER })
  @IsOptional()
  @IsEnum(WorkspacePlanCode)
  planCode?: WorkspacePlanCode;

  @ApiPropertyOptional({ example: 10 })
  @IsOptional()
  @IsInt()
  @Min(2)
  @Max(10000)
  seatsPurchased?: number;
}

export class UpdateWorkspaceDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  nameAr?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  country?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  timezone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  currency?: string;

  @ApiPropertyOptional({ enum: LeaveApprovalPolicy })
  @IsOptional()
  @IsEnum(LeaveApprovalPolicy)
  leaveApprovalPolicy?: LeaveApprovalPolicy;

  @ApiPropertyOptional({ enum: WorkspacePlanCode })
  @IsOptional()
  @IsEnum(WorkspacePlanCode)
  planCode?: WorkspacePlanCode;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100000)
  seatsPurchased?: number;

  @ApiPropertyOptional({ example: 'Retail & E-Commerce' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  industry?: string;

  @ApiPropertyOptional({ example: '1010456789' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  crNumber?: string;

  @ApiPropertyOptional({ example: '310123456700003' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  vatNumber?: string;

  @ApiPropertyOptional({ example: 'hr@company.com' })
  @IsOptional()
  @ValidateIf((_, v) => v !== '' && v !== null && v !== undefined)
  @IsEmail()
  contactEmail?: string;

  @ApiPropertyOptional({ example: '+966112345678' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;

  @ApiPropertyOptional({ example: 'https://company.com' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  website?: string;

  @ApiPropertyOptional({ example: 'King Fahd Road, Riyadh 12211, Saudi Arabia' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Company logo as jpeg/png/webp base64 data URI (<= 200KB) or https URL; null removes logo',
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsString()
  @MaxLength(200000)
  @Matches(/^(data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+|https:\/\/[^\s]+)$/, {
    message: 'logoUrl must be a jpeg/png/webp data URI or https URL',
  })
  logoUrl?: string | null;
}

export class CreateDepartmentDto {
  @ApiProperty({ example: 'Operations' })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name: string;

  @ApiPropertyOptional({ example: 'العمليات' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  nameAr?: string;

  @ApiPropertyOptional({ example: 'OPS' })
  @IsOptional()
  @IsString()
  @MaxLength(24)
  code?: string;
}

export class UpdateDepartmentDto {
  @ApiPropertyOptional({ example: 'Operations' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name?: string;

  @ApiPropertyOptional({ example: 'العمليات' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  nameAr?: string;

  @ApiPropertyOptional({ example: 'OPS' })
  @IsOptional()
  @IsString()
  @MaxLength(24)
  code?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateWorkspaceLogoDto {
  @ApiPropertyOptional({
    nullable: true,
    description: 'Company logo as jpeg/png/webp base64 data URI (<= 200KB) or https URL; null removes logo',
  })
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsString()
  @MaxLength(200000)
  @Matches(/^(data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+|https:\/\/[^\s]+)$/, {
    message: 'logoUrl must be a jpeg/png/webp data URI or https URL',
  })
  logoUrl: string | null;
}

export class UpdateMemberDto {
  @ApiPropertyOptional({ enum: MembershipRole })
  @IsOptional()
  @IsEnum(MembershipRole)
  role?: MembershipRole;

  @ApiPropertyOptional({ enum: MembershipStatus })
  @IsOptional()
  @IsEnum(MembershipStatus)
  status?: MembershipStatus;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID()
  reportsToMembershipId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  jobTitle?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  department?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isRemoteAllowed?: boolean;
}

export class CreateInviteDto {
  @ApiProperty({ example: 'teammate@company.com' })
  @IsEmail()
  email: string;

  @ApiPropertyOptional({ example: 'Ahmed' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  firstName?: string;

  @ApiPropertyOptional({ example: 'Al-Mansoor' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  lastName?: string;

  @ApiPropertyOptional({ example: '+966501234567' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;

  @ApiPropertyOptional({ example: 'EMP-1042' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  employeeId?: string;

  @ApiPropertyOptional({ enum: MembershipRole, default: MembershipRole.EMPLOYEE })
  @IsOptional()
  @IsEnum(MembershipRole)
  role?: MembershipRole;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  jobTitle?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  department?: string;

  @ApiPropertyOptional({ description: 'Optional Department ID from /workspaces/current/departments' })
  @IsOptional()
  @IsUUID()
  departmentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  reportsToMembershipId?: string;

  @ApiPropertyOptional({
    default: true,
    description: 'Automatically enqueue the invitation email via the outbox queue.',
  })
  @IsOptional()
  @IsBoolean()
  sendEmail?: boolean;
}

export class AcceptInviteDto {
  @ApiProperty()
  @IsString()
  @MinLength(8)
  token: string;
}

export class VerifyInviteTempPasswordDto {
  @ApiProperty()
  @IsString()
  @MinLength(8)
  token: string;

  @ApiProperty({ description: 'Temporary password from the invitation email' })
  @IsString()
  @MinLength(4)
  @MaxLength(128)
  temporaryPassword: string;
}

export class CompleteInviteDto {
  @ApiProperty()
  @IsString()
  @MinLength(8)
  token: string;

  @ApiPropertyOptional({
    description: 'Temporary password from the invitation email (required for new accounts)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  temporaryPassword?: string;

  @ApiProperty({
    description:
      'New password for a brand-new account, or existing account password when joining an additional workspace',
  })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password: string;

  @ApiPropertyOptional({ example: 'Ahmed' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  firstName?: string;

  @ApiPropertyOptional({ example: 'Al-Mansoor' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  lastName?: string;

  @ApiPropertyOptional({ example: '+966501234567' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;
}

export class UpsertSsoConnectionDto {
  @ApiProperty({ enum: SsoProviderType })
  @IsEnum(SsoProviderType)
  provider: SsoProviderType;

  @ApiPropertyOptional({ example: 'macquires.com' })
  @IsOptional()
  @IsString()
  domain?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  tenantId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  clientId?: string;

  @ApiPropertyOptional({ description: 'Write-only secret; stored masked in API responses' })
  @IsOptional()
  @IsString()
  clientSecret?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  enforced?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  autoProvision?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  allowHrGroupMapping?: boolean;

  @ApiPropertyOptional({ enum: MembershipRole })
  @IsOptional()
  @IsEnum(MembershipRole)
  defaultRole?: MembershipRole;

  @ApiPropertyOptional({ enum: SsoConnectionStatus })
  @IsOptional()
  @IsEnum(SsoConnectionStatus)
  status?: SsoConnectionStatus;
}

export class SsoGroupMappingItemDto {
  @ApiProperty()
  @IsString()
  providerGroupId: string;

  @ApiProperty()
  @IsString()
  providerGroupName: string;

  @ApiProperty({ enum: MembershipRole })
  @IsEnum(MembershipRole)
  role: MembershipRole;
}

export class UpsertSsoGroupMappingsDto {
  @ApiProperty({ type: [SsoGroupMappingItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SsoGroupMappingItemDto)
  mappings: SsoGroupMappingItemDto[];
}

export class PlatformCreateWorkspaceDto {
  @ApiProperty({ example: 'Acme Trading Co.' })
  @IsString()
  @MinLength(2)
  name: string;

  @ApiPropertyOptional({ example: 'شركة أكمي للتجارة' })
  @IsOptional()
  @IsString()
  nameAr?: string;

  @ApiPropertyOptional({ example: 'SA' })
  @IsOptional()
  @IsString()
  country?: string;

  @ApiPropertyOptional({ example: 'Asia/Riyadh' })
  @IsOptional()
  @IsString()
  timezone?: string;

  @ApiPropertyOptional({ example: 'SAR' })
  @IsOptional()
  @IsString()
  currency?: string;

  @ApiPropertyOptional({ enum: WorkspacePlanCode, default: WorkspacePlanCode.BUSINESS_STARTER })
  @IsOptional()
  @IsEnum(WorkspacePlanCode)
  planCode?: WorkspacePlanCode;

  @ApiPropertyOptional({ example: 25, description: 'Seat cap override; defaults to the plan entitlement' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100000)
  seatsPurchased?: number;

  @ApiPropertyOptional({ enum: LeaveApprovalPolicy })
  @IsOptional()
  @IsEnum(LeaveApprovalPolicy)
  leaveApprovalPolicy?: LeaveApprovalPolicy;

  @ApiProperty({
    example: 'owner@client-company.com',
    description:
      'Email of the client admin who becomes the workspace OWNER. An account is created ' +
      'for them if none exists (one-time temporary password, forced change on first login). ' +
      'The platform operator is never added as a member.',
  })
  @IsEmail()
  ownerEmail: string;

  @ApiPropertyOptional({ example: 'Sara Alotaibi', description: 'Display name for the client admin account' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  ownerName?: string;
}

export class PlatformUpdateWorkspaceDto {
  @ApiPropertyOptional({ enum: WorkspacePlanCode })
  @IsOptional()
  @IsEnum(WorkspacePlanCode)
  planCode?: WorkspacePlanCode;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100000)
  seatsPurchased?: number;

  @ApiPropertyOptional({ enum: WorkspaceStatus })
  @IsOptional()
  @IsEnum(WorkspaceStatus)
  status?: WorkspaceStatus;

  @ApiPropertyOptional({
    enum: ['ACTIVE', 'TRIALING', 'EXPIRED', 'SUSPENDED'],
    description: 'Set subscription billing status (e.g. ACTIVE to convert from trial to paid)',
  })
  @IsOptional()
  @IsIn(['ACTIVE', 'TRIALING', 'EXPIRED', 'SUSPENDED'])
  subscriptionStatus?: 'ACTIVE' | 'TRIALING' | 'EXPIRED' | 'SUSPENDED';

  @ApiPropertyOptional({
    example: 15,
    description: 'Extend the workspace trial by N days from max(now, currentPeriodEnd)',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  extendTrialDays?: number;

  @ApiPropertyOptional({
    example: 30,
    description: 'Grant N active subscription days from max(now, currentPeriodEnd) and set status ACTIVE',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(3650)
  grantDays?: number;

  @ApiPropertyOptional({
    description: 'Per-workspace boolean overrides for plan features (payroll, sso, teamApprovals, apiAccess, auditLog, directorySync, customBranding)',
  })
  @IsOptional()
  @IsObject()
  featureOverrides?: Record<string, boolean>;
}
