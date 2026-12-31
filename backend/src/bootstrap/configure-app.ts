import { ValidationPipe, VERSION_NEUTRAL, VersioningType } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import * as express from 'express';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { HttpExceptionFilter } from '../common/filters/http-exception.filter';
import { ErrorTrackingService } from '../common/services/error-tracking.service';

export function configureApp(app: NestExpressApplication): void {
  app.setGlobalPrefix('api');
  // R7 (backend industry review 2026-12-31): URI versioning. Canonical
  // routes are /api/v1/...; VERSION_NEUTRAL keeps the legacy unversioned
  // /api/... routes as a backward-compatible alias so shipped mobile and
  // web-admin clients (base URL .../api) keep working unchanged. Health
  // probes answer on both (/api/health/live and /api/v1/health/live), so
  // the Render healthCheckPath stays valid. New breaking changes ship as
  // a new controller version; the neutral alias is removed only after
  // store clients have migrated to /api/v1.
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: [VERSION_NEUTRAL, '1'],
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  // Phase E (WS5): 5xx errors are reported to the error tracker (a no-op
  // unless SENTRY_DSN is configured). Resolved from the DI container so
  // the filter and the app share one configured instance; if a minimal
  // test module does not provide it, the filter simply runs untracked.
  let errorTracking: ErrorTrackingService | undefined;
  try {
    errorTracking = app.get(ErrorTrackingService, { strict: false });
  } catch {
    errorTracking = undefined;
  }
  app.useGlobalFilters(new HttpExceptionFilter(errorTracking));

  // Allow larger payloads strictly for CSV bulk imports (up to 3 MB) and
  // company logo uploads (up to 256 KB), while keeping every other endpoint
  // tightly capped at 100 KB (verified by transport.e2e-spec.ts).
  app.use(['/api/employees/import', '/api/v1/employees/import'], express.json({ limit: '3mb' }));
  app.use(
    ['/api/workspaces/current/logo', '/api/v1/workspaces/current/logo'],
    express.json({ limit: '256kb' }),
  );
  app.useBodyParser('json', { limit: '100kb' });
  app.useBodyParser('urlencoded', { limit: '100kb', extended: true });

  // body-parser rejects an oversized body before Nest routes run. Calling
  // next(new PayloadTooLargeException()) from raw Express middleware bypasses
  // HttpExceptionFilter, so send the lean 413 JSON response directly.
  app.use((error: unknown, req: Request, res: Response, next: NextFunction) => {
    if ((error as { type?: string } | null)?.type === 'entity.too.large') {
      const requestId = (req as any).requestId as string | undefined;
      res.status(413).json({
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Request payload is too large.',
        ...(requestId ? { requestId } : {}),
      });
      return;
    }
    next(error);
  });

  const helmetMiddleware = helmet();
  app.use((req: Request, res: Response, next: NextFunction) => {
    // Swagger UI ships an inline bootstrap script and is served over HTTP in
    // development; helmet's default CSP blocks the first and upgrades the second.
    if (req.path.startsWith('/api/docs') || req.path.startsWith('/api/v1/docs')) {
      next();
      return;
    }
    helmetMiddleware(req, res, next);
  });
}
