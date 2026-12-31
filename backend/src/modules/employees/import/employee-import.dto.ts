import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CsvImportPreviewDto {
  @ApiProperty({ description: 'Raw UTF-8 CSV file contents (max 2 MB, max 1000 rows)' })
  @IsString()
  @MinLength(5)
  @MaxLength(2_200_000)
  csvContent: string;

  @ApiPropertyOptional({ enum: ['skip', 'update'], default: 'skip' })
  @IsOptional()
  @IsIn(['skip', 'update'])
  duplicateMode?: 'skip' | 'update';
}

export class CsvImportCommitDto extends CsvImportPreviewDto {
  @ApiPropertyOptional({
    default: true,
    description: 'Automatically enqueue invitation emails with temporary passwords for newly invited rows',
  })
  @IsOptional()
  @IsBoolean()
  sendEmails?: boolean;

  @ApiPropertyOptional({
    description: 'Client-generated idempotency key to prevent accidental double commits on retry',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  idempotencyKey?: string;
}
