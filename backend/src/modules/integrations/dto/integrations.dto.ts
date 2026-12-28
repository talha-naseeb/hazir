import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString } from 'class-validator';

/**
 * R6: was an inline body type on PATCH /integrations/admin/configs/:provider
 * — invisible to the ValidationPipe and Swagger. Field semantics unchanged:
 * omitted fields are left untouched, explicit null clears webhookUrl /
 * tenantId (IsOptional skips null as well as undefined).
 * The global ValidationPipe runs with enableImplicitConversion, which
 * would coerce e.g. enabled: "yes" to true before @IsBoolean ever sees
 * it. The raw-value @Transform on each field defeats that coercion so
 * wrong-typed payloads 400 instead of silently converting.
 */
export class UpdateIntegrationConfigDto {
  @ApiPropertyOptional({ example: true })
  @Transform(({ obj }) => obj.enabled)
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional({
    example: 'https://hooks.example.test/teams',
    nullable: true,
  })
  @Transform(({ obj }) => obj.webhookUrl)
  @IsOptional()
  @IsString()
  webhookUrl?: string | null;

  @ApiPropertyOptional({ example: 'contoso-tenant-id', nullable: true })
  @Transform(({ obj }) => obj.tenantId)
  @IsOptional()
  @IsString()
  tenantId?: string | null;

  @ApiPropertyOptional({ example: false })
  @Transform(({ obj }) => obj.simulateFailure)
  @IsOptional()
  @IsBoolean()
  simulateFailure?: boolean;
}
