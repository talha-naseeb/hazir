import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import { DocumentType, DocumentVerificationStatus } from '@prisma/client';

export class UploadDocumentDto {
  @ApiPropertyOptional({
    description:
      'Target employee userId (HR_ADMIN / SUPER_ADMIN can upload on behalf of an employee; defaults to caller)',
  })
  @IsOptional()
  @IsString()
  userId?: string;

  @ApiProperty({
    enum: DocumentType,
    example: DocumentType.NATIONAL_ID_IQAMA,
  })
  @IsEnum(DocumentType)
  documentType!: DocumentType;

  @ApiProperty({ example: 'Saudi National ID / Iqama Card' })
  @IsString()
  @IsNotEmpty()
  title!: string;

  @ApiPropertyOptional({ example: '1033333333' })
  @IsOptional()
  @IsString()
  documentNumber?: string;

  @ApiPropertyOptional({
    example: 'https://storage.hazir.online/vault/iqama-1033333333.pdf',
    description: 'Legacy external https:// URL (optional when storageKey is provided)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  @Matches(/^https:\/\/[^\s"'<>]+$/i, {
    message: 'fileUrl must be a valid https:// URL',
  })
  fileUrl?: string;

  @ApiPropertyOptional({
    example: 'workspaces/ws-1/vault/usr-1/uuid.pdf',
    description: 'Private object storage key returned by POST /documents/upload-url',
  })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  storageKey?: string;

  @ApiPropertyOptional({ example: 'application/pdf' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  mimeType?: string;

  @ApiPropertyOptional({ example: 245760 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(52428800)
  fileSizeBytes?: number;

  @ApiPropertyOptional({ example: 'iqama-1033333333.pdf' })
  @IsOptional()
  @IsString()
  fileName?: string;

  @ApiPropertyOptional({ example: '2024-01-15' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'issuedDateIso must be in YYYY-MM-DD format',
  })
  issuedDateIso?: string;

  @ApiPropertyOptional({ example: '2026-12-01' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'expiryDateIso must be in YYYY-MM-DD format',
  })
  expiryDateIso?: string;
}

export class VerifyDocumentDto {
  @ApiProperty({
    enum: [
      DocumentVerificationStatus.VERIFIED,
      DocumentVerificationStatus.REJECTED,
    ],
    example: DocumentVerificationStatus.VERIFIED,
  })
  @IsEnum(DocumentVerificationStatus)
  status!: DocumentVerificationStatus;

  @ApiPropertyOptional({ example: 'Verified original ID against Absher/Muqeem' })
  @IsOptional()
  @IsString()
  verificationNote?: string;
}

export class RequestDocumentUploadUrlDto {
  @ApiPropertyOptional({
    description:
      'Target employee userId (HR_ADMIN / SUPER_ADMIN can request upload URL for an employee; defaults to caller)',
  })
  @IsOptional()
  @IsString()
  userId?: string;

  @ApiProperty({ example: 'iqama-scan.pdf' })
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

  @ApiProperty({ example: 245760, description: 'Exact file size in bytes' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(52428800)
  sizeBytes!: number;
}

export class ExpiringDocumentsQueryDto {
  @ApiPropertyOptional({
    example: 60,
    description: 'Lookahead window in days for expiring documents (default 60)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  withinDays?: number = 60;
}
