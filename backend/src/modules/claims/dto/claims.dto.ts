import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { ClaimCategory } from '@prisma/client';

export class SubmitClaimDto {
  @ApiProperty({ enum: ClaimCategory, example: ClaimCategory.WIFI })
  @IsEnum(ClaimCategory)
  category!: ClaimCategory;

  @ApiPropertyOptional({
    example: '2026-10',
    description: 'Target YYYY-MM payroll period (defaults to current month)',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, {
    message: 'period must be in YYYY-MM format',
  })
  period?: string;

  @ApiProperty({ example: 350, description: 'Claim amount in SAR (> 0)' })
  @IsNumber()
  @Min(0.01)
  amountSar!: number;

  @ApiProperty({ example: 'Monthly fiber internet bill for remote work' })
  @IsString()
  @IsNotEmpty()
  description!: string;

  @ApiPropertyOptional({
    example: 'https://storage.hazir.online/receipts/wifi-oct-2026.pdf',
    description: 'Legacy external https:// URL (optional when receiptStorageKey is provided)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  @Matches(/^https:\/\/[^\s"'<>]+$/i, {
    message: 'receiptUrl must be a valid https:// URL',
  })
  receiptUrl?: string;

  @ApiPropertyOptional({
    example: 'workspaces/ws-1/claims/usr-1/uuid.pdf',
    description: 'Private object storage key returned by POST /claims/receipt-upload-url',
  })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  receiptStorageKey?: string;

  @ApiPropertyOptional({ example: 'application/pdf' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  receiptMimeType?: string;

  @ApiPropertyOptional({ example: 184320 })
  @IsOptional()
  @IsNumber()
  @Min(1)
  receiptFileSizeBytes?: number;

  @ApiPropertyOptional({ example: 'wifi-oct-2026.pdf' })
  @IsOptional()
  @IsString()
  receiptFileName?: string;

  @ApiPropertyOptional({
    example: false,
    description:
      'For MEDICAL or INSURANCE claims: route directly to HR Admin without exposing medical receipts to the line manager',
  })
  @IsOptional()
  @IsBoolean()
  isPrivateMedical?: boolean;

  @ApiPropertyOptional({
    example: false,
    description:
      'When true, allows submitting an amount above the category cap flagged for HR exception review',
  })
  @IsOptional()
  @IsBoolean()
  requestCapException?: boolean;
}

export class ClaimDecisionDto {
  @ApiProperty({ enum: ['APPROVED', 'REJECTED'], example: 'APPROVED' })
  @IsString()
  @IsNotEmpty()
  decision!: 'APPROVED' | 'REJECTED';

  @ApiPropertyOptional({ example: 'Verified receipt against policy cap' })
  @IsOptional()
  @IsString()
  comments?: string;

  @ApiPropertyOptional({
    example: false,
    description:
      'True only when HR Admin is explicitly overriding Stage 1 line-manager review (mirrors leave HR Override)',
  })
  @IsOptional()
  @IsBoolean()
  isHrOverride?: boolean;
}

export class RequestReceiptUploadUrlDto {
  @ApiProperty({ example: 'medical-receipt.pdf' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  fileName!: string;

  @ApiProperty({
    example: 'application/pdf',
    description: 'Allowed: application/pdf, image/jpeg, image/png, image/webp',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  mimeType!: string;

  @ApiProperty({ example: 184320, description: 'Exact file size in bytes' })
  @IsNumber()
  @Min(1)
  sizeBytes!: number;
}

export class UpdateClaimPolicyDto {
  @ApiPropertyOptional({ example: 5000 })
  @IsOptional()
  @IsNumber()
  @Min(1)
  monthlyCapSar?: number;

  @ApiPropertyOptional({ example: 25000 })
  @IsOptional()
  @IsNumber()
  @Min(1)
  annualCapSar?: number;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  allowDirectToHr?: boolean;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
