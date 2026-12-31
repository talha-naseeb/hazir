# Hazir API Versioning Policy

Decided 2026-12-31 (backend industry review, item R7).

- **Canonical base path:** `/api/v1/...` (NestJS URI versioning,
  `defaultVersion: [VERSION_NEUTRAL, '1']` in
  `backend/src/bootstrap/configure-app.ts`).
- **Legacy alias:** unversioned `/api/...` routes keep working unchanged
  so shipped mobile and web-admin clients (base URL `.../api`) do not
  break. Health probes answer on both prefixes
  (`/api/health/live` and `/api/v1/health/live`); the Render
  `healthCheckPath` therefore stays valid as-is.
- **Swagger:** served at `/api/v1/docs` and `/api/docs` (same document,
  same production Basic-auth policy).
- **New clients** must use `/api/v1`. Mobile/web base URLs migrate in a
  later release; the neutral alias is removed only after store clients
  have migrated and a deprecation window has passed.
- **Breaking changes** ship as a new controller version (`/api/v2/...`
  via `@Controller({ version: '2' })`), never by changing v1 semantics.
  Unknown versions answer 404.
