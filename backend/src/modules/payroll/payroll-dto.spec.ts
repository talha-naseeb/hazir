import 'reflect-metadata';
import { ArgumentMetadata, BadRequestException, ValidationPipe } from '@nestjs/common';
import { CreatePayrollAdjustmentDto } from './dto/payroll.dto';

describe('CreatePayrollAdjustmentDto ValidationPipe (W9)', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    transform: true,
    forbidNonWhitelisted: true,
    transformOptions: { enableImplicitConversion: true },
  });

  const metadata: ArgumentMetadata = {
    type: 'body',
    metatype: CreatePayrollAdjustmentDto,
  };

  it('accepts a valid adjustment payload with non-UUID string userId', async () => {
    const result = await pipe.transform(
      {
        userId: 'u-nonsaudi-1',
        period: '2026-12',
        amountSar: 500,
        overtimeHours: 2.5,
        reason: 'Weekend on-call bonus',
      },
      metadata,
    );

    expect(result).toBeInstanceOf(CreatePayrollAdjustmentDto);
    expect(result).toEqual({
      userId: 'u-nonsaudi-1',
      period: '2026-12',
      amountSar: 500,
      overtimeHours: 2.5,
      reason: 'Weekend on-call bonus',
    });
  });

  it('accepts a minimal payload with optional fields omitted', async () => {
    const result = await pipe.transform(
      {
        userId: 'emp-001',
        reason: 'Spot bonus',
      },
      metadata,
    );

    expect(result).toBeInstanceOf(CreatePayrollAdjustmentDto);
    expect(result.userId).toBe('emp-001');
    expect(result.reason).toBe('Spot bonus');
  });

  it('accepts negative amountSar for deductions and zero overtimeHours', async () => {
    const result = await pipe.transform(
      {
        userId: 'emp-002',
        amountSar: -250.5,
        overtimeHours: 0,
        reason: 'Equipment damage deduction',
      },
      metadata,
    );

    expect(result.amountSar).toBe(-250.5);
    expect(result.overtimeHours).toBe(0);
  });

  it('rejects negative overtimeHours', async () => {
    await expect(
      pipe.transform(
        {
          userId: 'emp-001',
          overtimeHours: -1,
          reason: 'Invalid overtime',
        },
        metadata,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects missing or empty required fields (userId, reason)', async () => {
    await expect(
      pipe.transform({ reason: 'Missing user' }, metadata),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform({ userId: '', reason: 'Empty user' }, metadata),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform({ userId: '   ', reason: 'Whitespace user' }, metadata),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform({ userId: 'emp-001' }, metadata),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform({ userId: 'emp-001', reason: '' }, metadata),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects unknown non-whitelisted properties', async () => {
    await expect(
      pipe.transform(
        {
          userId: 'emp-001',
          reason: 'Bonus',
          workspaceId: 'ws-other',
          extraField: true,
        },
        metadata,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects wrong raw JSON types instead of implicitly coercing them', async () => {
    await expect(
      pipe.transform(
        {
          userId: 'emp-001',
          amountSar: '100',
          reason: 'Numeric string amount',
        },
        metadata,
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform(
        {
          userId: 'emp-001',
          overtimeHours: '4',
          reason: 'Numeric string overtime',
        },
        metadata,
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform(
        {
          userId: 12345,
          reason: 'Numeric userId',
        },
        metadata,
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform(
        {
          userId: 'emp-001',
          period: 202612,
          reason: 'Numeric period',
        },
        metadata,
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform(
        {
          userId: 'emp-001',
          reason: 999,
        },
        metadata,
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform(
        {
          userId: 'emp-001',
          amountSar: true,
          reason: 'Boolean amount',
        },
        metadata,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects NaN and Infinity for numeric fields', async () => {
    await expect(
      pipe.transform(
        {
          userId: 'emp-001',
          amountSar: Number.NaN,
          reason: 'NaN amount',
        },
        metadata,
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform(
        {
          userId: 'emp-001',
          overtimeHours: Number.POSITIVE_INFINITY,
          reason: 'Infinity overtime',
        },
        metadata,
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
