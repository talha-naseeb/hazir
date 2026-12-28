import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString } from 'class-validator';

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
