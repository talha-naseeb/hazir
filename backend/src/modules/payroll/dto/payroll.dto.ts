import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { MAX_PAYROLL_ADJUSTMENT_SAR } from '../../../common/utils/compensation.util';

/**
 * R6: was an inline body type on POST /payroll/runs — invisible to the
 * ValidationPipe and Swagger. Field semantics unchanged: `period` format
 * (YYYY-MM) is still normalized/validated by payroll-shared, so a bad
 * period keeps its existing 400 message; the DTO only enforces types.
 * The global ValidationPipe runs with enableImplicitConversion, which
 * would coerce e.g. period: 202612 to "202612" before @IsString ever
 * sees it. The raw-value @Transform on each field defeats that coercion
 * so wrong-typed payloads 400 instead of silently converting.
 */
export class CreatePayrollRunDto {
  @ApiPropertyOptional({
    example: '2026-12',
    description: 'Payroll period, YYYY-MM. Defaults to the current month.',
  })
  @Transform(({ obj }) => obj.period)
  @IsOptional()
  @IsString()
  period?: string;

  @ApiPropertyOptional({ example: 'December run' })
  @Transform(({ obj }) => obj.notes)
  @IsOptional()
  @IsString()
  notes?: string;
}

export class CreatePayrollAdjustmentDto {
  @ApiProperty({
    example: 'emp-user-123',
    description: 'Target employee user ID',
  })
  @Transform(({ obj }) => obj.userId)
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: 'userId must not be blank' })
  userId!: string;

  @ApiPropertyOptional({
    example: '2026-12',
    description: 'Payroll period, YYYY-MM. Defaults to the current month.',
  })
  @IsOptional()
  @Transform(({ obj }) => obj.period)
  @IsString()
  period?: string;

  @ApiPropertyOptional({
    example: 500,
    description: 'Adjustment amount in SAR (negative values allowed for deductions)',
  })
  @IsOptional()
  @Transform(({ obj }) => obj.amountSar)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(-MAX_PAYROLL_ADJUSTMENT_SAR)
  @Max(MAX_PAYROLL_ADJUSTMENT_SAR)
  amountSar?: number;

  @ApiPropertyOptional({
    example: 4.5,
    description: 'Overtime hours (>= 0)',
  })
  @IsOptional()
  @Transform(({ obj }) => obj.overtimeHours)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(744)
  overtimeHours?: number;

  @ApiProperty({ example: 'Performance bonus for Q4 delivery' })
  @Transform(({ obj }) => obj.reason)
  @IsString()
  @IsNotEmpty()
  reason!: string;
}
