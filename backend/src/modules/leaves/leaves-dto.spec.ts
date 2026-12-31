import 'reflect-metadata';
import { ArgumentMetadata, BadRequestException, ValidationPipe } from '@nestjs/common';
import { RescheduleLeaveDatesDto } from './dto/leaves.dto';

describe('RescheduleLeaveDatesDto ValidationPipe (W9)', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    transform: true,
    forbidNonWhitelisted: true,
    transformOptions: { enableImplicitConversion: true },
  });

  const metadata: ArgumentMetadata = {
    type: 'body',
    metatype: RescheduleLeaveDatesDto,
  };

  it('accepts valid ISO 8601 date strings', async () => {
    const result = await pipe.transform(
      {
        startDate: '2026-11-10',
        endDate: '2026-11-12',
      },
      metadata,
    );

    expect(result).toBeInstanceOf(RescheduleLeaveDatesDto);
    expect(result).toEqual({
      startDate: '2026-11-10',
      endDate: '2026-11-12',
    });
  });

  it('accepts valid full ISO 8601 timestamps', async () => {
    const result = await pipe.transform(
      {
        startDate: '2026-11-10T00:00:00.000Z',
        endDate: '2026-11-12T23:59:59.000Z',
      },
      metadata,
    );

    expect(result).toBeInstanceOf(RescheduleLeaveDatesDto);
    expect(result.startDate).toBe('2026-11-10T00:00:00.000Z');
    expect(result.endDate).toBe('2026-11-12T23:59:59.000Z');
  });

  it('rejects missing or empty startDate and endDate', async () => {
    await expect(
      pipe.transform({ endDate: '2026-11-12' }, metadata),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform({ startDate: '2026-11-10' }, metadata),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform({ startDate: '', endDate: '2026-11-12' }, metadata),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform({ startDate: '2026-11-10', endDate: '' }, metadata),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects non-ISO-8601 date strings', async () => {
    await expect(
      pipe.transform(
        {
          startDate: '11/10/2026',
          endDate: '2026-11-12',
        },
        metadata,
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform(
        {
          startDate: '2026-11-10',
          endDate: 'not-a-date',
        },
        metadata,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects impossible calendar dates like 2026-02-31', async () => {
    await expect(
      pipe.transform(
        {
          startDate: '2026-02-31',
          endDate: '2026-03-05',
        },
        metadata,
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform(
        {
          startDate: '2026-02-10',
          endDate: '2026-02-31',
        },
        metadata,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects unknown non-whitelisted properties', async () => {
    await expect(
      pipe.transform(
        {
          startDate: '2026-11-10',
          endDate: '2026-11-12',
          status: 'APPROVED',
          daysCount: 0,
        },
        metadata,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects wrong raw JSON types instead of implicitly coercing them', async () => {
    await expect(
      pipe.transform(
        {
          startDate: 20261110,
          endDate: '2026-11-12',
        },
        metadata,
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform(
        {
          startDate: '2026-11-10',
          endDate: 20261112,
        },
        metadata,
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform(
        {
          startDate: true,
          endDate: '2026-11-12',
        },
        metadata,
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform(
        {
          startDate: '2026-11-10',
          endDate: { date: '2026-11-12' },
        },
        metadata,
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
