import {
  ArgumentsHost,
  BadRequestException,
  HttpException,
  HttpStatus,
  NotFoundException,
} from '@nestjs/common';
import { HttpExceptionFilter } from './http-exception.filter';

function makeHost(req: Record<string, unknown>) {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  const host = {
    switchToHttp: () => ({
      getRequest: () => req,
      getResponse: () => ({ status }),
    }),
  } as unknown as ArgumentsHost;
  return { host, status, json };
}

describe('HttpExceptionFilter', () => {
  it('returns a lean error envelope without statusCode, timestamp, path, or redundant error', () => {
    const filter = new HttpExceptionFilter();
    const { host, status, json } = makeHost({
      method: 'POST',
      url: '/api/auth/forgot-password',
      requestId: 'req-123',
    });

    filter.catch(
      new NotFoundException({
        code: 'ACCOUNT_NOT_FOUND',
        message: 'No account found for this email.',
      }),
      host,
    );

    expect(status).toHaveBeenCalledWith(404);
    expect(json).toHaveBeenCalledWith({
      code: 'ACCOUNT_NOT_FOUND',
      message: 'No account found for this email.',
      requestId: 'req-123',
    });
    const body = json.mock.calls[0][0];
    expect(body).not.toHaveProperty('statusCode');
    expect(body).not.toHaveProperty('timestamp');
    expect(body).not.toHaveProperty('path');
    expect(body).not.toHaveProperty('error');
  });

  it('derives a default code and preserves validation errors arrays', () => {
    const filter = new HttpExceptionFilter();
    const { host, status, json } = makeHost({
      method: 'POST',
      url: '/api/payroll/wps',
    });

    filter.catch(
      new BadRequestException({
        message: 'Validation failed',
        errors: ['Missing IBAN'],
      }),
      host,
    );

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({
      code: 'BAD_REQUEST',
      message: 'Validation failed',
      errors: ['Missing IBAN'],
    });
  });

  it('maps Prisma initialization errors to 503 and redacts sensitive URL params in tracking', () => {
    const captureException = jest.fn();
    const filter = new HttpExceptionFilter({ captureException } as any);
    const { host, status, json } = makeHost({
      method: 'GET',
      url: '/api/auth/verify-reset-token?token=secret-jwt&resetToken=opaque-123',
      requestId: 'req-503',
    });

    const prismaErr = new Error("Can't reach database server at db.internal:5432");
    prismaErr.name = 'PrismaClientInitializationError';
    filter.catch(prismaErr, host);

    expect(status).toHaveBeenCalledWith(503);
    expect(json).toHaveBeenCalledWith({
      code: 'DATABASE_UNAVAILABLE',
      message: 'The service is temporarily unavailable. Please try again in a moment.',
      requestId: 'req-503',
    });
    expect(captureException).toHaveBeenCalledWith(
      prismaErr,
      expect.objectContaining({
        path: '/api/auth/verify-reset-token?token=[REDACTED]&resetToken=[REDACTED]',
        statusCode: 503,
      }),
    );
  });

  it('replaces raw ThrottlerException text with a clean 429 message', () => {
    const filter = new HttpExceptionFilter();
    const { host, status, json } = makeHost({
      method: 'POST',
      url: '/api/auth/forgot-password',
      requestId: 'req-429',
    });

    filter.catch(
      new HttpException(
        'ThrottlerException: Too Many Requests',
        HttpStatus.TOO_MANY_REQUESTS,
      ),
      host,
    );

    expect(status).toHaveBeenCalledWith(429);
    expect(json).toHaveBeenCalledWith({
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many requests. Please wait a minute and try again.',
      requestId: 'req-429',
    });
  });
});
