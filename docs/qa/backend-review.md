# Shiftly Backend — Architecture & Code Review

**Date:** 2026-12-02 · **Reviewer:** Muse (read-only review) · **Framework:** the `backend` skill
(`~/workspace/custom-skills/backend/` — SKILL.md + references/validations.md, sharp_edges.md, patterns.md)

**Scope note — path change:** the repo no longer lives at `Desktop/Mac-HR`. It was renamed to
**`/Users/talhajutt/Desktop/shiftly-app`**, and the backend under review is
`/Users/talhajutt/Desktop/shiftly-app/backend/`. All file paths below are relative to `backend/`.

**Method & coverage:** every controller (18), every service (41), every DTO file (17), all guards /
decorators / filters / middleware, `main.ts`, `app.module.ts`, `bootstrap/`, `config/`,
`prisma/schema.prisma`, and `package.json` were uploaded and read or grep-swept locally —
**108 source files, ≈21,470 lines**. The validation regexes from the skill were adapted to grep /
brace-matched parsers over that corpus. `*.module.ts` wiring files (except app/auth/common),
spec files, seed scripts, and migration SQL contents were inventoried but **not** line-audited;
no tests were run (no shell on the Mac) and **no code was changed**.

**Headline verdict:** a well-architected multi-tenant NestJS backend. **No Critical and no
security-High findings.** The classic failure catalog from the skill (SQL injection, N+1,
external calls in transactions, missing rate limits, hardcoded production secrets, fire-and-forget)
is essentially absent — several of those areas are handled better than the skill's baseline.
The real findings are concentrated in three places: the outbox is not written inside the caller's
transaction, seat-limit enforcement is check-then-act, and two outbox admin operations in the
integrations module bypass the tenant scoping that the queue module implements carefully.

---

## 1. Backend structure map

```
backend/
├── package.json            NestJS 10.4.22 · Prisma 5.14 · @nestjs/throttler 5.2 · ioredis 6.1
│                           bcryptjs · helmet 8 · class-validator 0.14 · passport-jwt
├── prisma/
│   ├── schema.prisma       42 models · 38 enums · ~1,560 lines
│   ├── migrations/         18 timestamped migrations, named by phase (baseline → phase_g)
│   ├── seed.ts · seed-demo.ts
├── src/
│   ├── main.ts             bootstrap; CORS from config; Swagger behind prod opt-in + Basic auth
│   ├── app.module.ts       global guard chain + throttler + all feature modules
│   ├── app.controller.ts   root + /health, /health/live, /health/ready (DB SELECT 1)
│   ├── bootstrap/          configure-app.ts (prefix, ValidationPipe, helmet, body limits, filter)
│   │                       swagger-auth.ts (fail-closed docs policy)
│   ├── config/             configuration.ts (typed AppConfig, fail-fast prod secrets) · cors.ts
│   ├── database/           PrismaService + DatabaseModule
│   ├── common/
│   │   ├── guards/         jwt-auth · roles · platform-admin · password-change
│   │   ├── decorators/     @Public · @Roles · @CurrentUser · @PasswordChangePending
│   │   ├── filters/        http-exception.filter (sanitized errors, DB-down → 503, Sentry on 5xx)
│   │   ├── middleware/     http-logger (request logs → audit HTTP view)
│   │   ├── services/       audit.service (tx-aware record()) · error-tracking.service (Sentry, no-op w/o DSN)
│   │   ├── throttler/      redis-throttler.storage (Redis counters, in-process fallback)
│   │   ├── utils/          pagination · gosi · statutory · leave-calculator · timezone · shift
│   │   │                   haversine · fnv1a · company-time
│   │   └── templates/      email-templates
│   └── modules/            16 feature modules (below)
└── test/                   17 e2e suites + fixtures/utils (see §6)
```

### Modules and their services

| Module | Controllers | Services / notable files |
|---|---|---|
| auth | auth | AuthService (36 KB), SessionService, JwtStrategy, token.util, 3 DTO files |
| attendance | attendance | AttendanceService (facade-ish) + punch, queries, remote, shifts, exceptions, devices, DeviceAttestationService |
| audit-logs | audit-logs | AuditLogsService (read side; writes go through common AuditService) |
| branches | branches | BranchesService |
| claims | claims | ClaimsService (31 KB) |
| copilot | copilot | CopilotService (rules-based over local data; no external AI call) |
| directory | directory | DirectoryService (who's-off + directory lists) |
| documents | documents | DocumentsService, DocumentExpiryAlertsService (daily timer scan) |
| employees | employees | EmployeesService (27 KB), EmploymentChangesService, OrganizationGuardService, credentials.util |
| integrations | integrations | IntegrationsService (21 KB) — configs, outbox admin, email webhook delivery |
| leaves | leaves | LeavesService (41.7 KB — largest remaining god-service) |
| notifications | notifications | NotificationsService (incl. Expo push delivery) |
| payroll | payroll | PayrollService **facade** → PayrollRunService, PayslipService, PayrollWpsService, PayrollEosbService, PayrollAnomalyService; payroll-rules.ts (SA-2026.1 in code), payroll-shared.ts |
| performance | performance | PerformanceService (39.8 KB) |
| queue | queue | OutboxQueueService, OutboxWorkerService, OutboxHandlerRegistry (outbox-handler.ts) |
| workspaces | workspaces, platform-workspaces | WorkspaceLifecycleService (34 KB), WorkspaceMembersService, WorkspaceInvitesService, WorkspaceSsoService, PlatformWorkspacesService, entitlements.ts |

### Global request pipeline (app.module.ts:62–78, configure-app.ts)

1. `HttpLoggerMiddleware` on all routes except docs.
2. Global guards in order: **ThrottlerGuard** (default 120 req/min, Redis storage when
   `REDIS_URL` set, in-process fallback) → **JwtAuthGuard** (global; `@Public()` opts out) →
   **PasswordChangeGuard** (403 `PASSWORD_CHANGE_REQUIRED` unless the route is
   `@PasswordChangePending()`).
3. **JwtStrategy.validate** re-hydrates every request: active session lookup, fresh user row,
   membership + workspace status + `sessionVersion` check (jwt.strategy.ts:40–121) — role
   removal, deactivation and workspace suspension take effect immediately, not at token expiry.
4. **RolesGuard** is opt-in per method (`@UseGuards(RolesGuard)` + `@Roles(...)`); it authorizes
   on the **active workspace's membership role** (`effectiveRole`), not the global user role
   (roles.guard.ts:27–35). **PlatformAdminGuard** gates the operator control plane on
   `user.isPlatformAdmin === true` (platform-admin.guard.ts:14–20).
5. Global `ValidationPipe({ whitelist, forbidNonWhitelisted, transform })`
   (configure-app.ts:9–16), global prefix `/api`, helmet (except the docs path), 100 kb body
   limits with oversized bodies normalized to 413, and the sanitizing exception filter.

### Data model highlights (prisma/schema.prisma)

42 models / 38 enums. Tenant-owned rows carry `workspaceId`; most workspace relations are
`onDelete: SetNull` so tenant data survives as orphaned-but-retained rows, while child rows of a
user/run/cycle cascade (see §5, Low-6). Uniqueness is used as a correctness tool, not just
indexing — see §5 strengths. Reporting lines exist in two places (`User.managerId/reportsToId`
and `Membership.reportsToMembershipId`); the membership is the authorization-relevant one
(JwtStrategy/RolesGuard read membership only).

---

## 2. API surface

**158 routes across 18 controllers**, all under `/api`. "Auth" = global JWT guard;
roles shown are the `@Roles(...)` set enforced by RolesGuard; throttle shown where a route
overrides the global 120/min. Every non-public route also passes the PasswordChangeGuard.

### app.controller.ts — base `/api` (all @Public)
| Method | Path | Notes |
|---|---|---|
| GET | /api | service banner |
| GET | /api/health · /api/health/live · /api/health/ready | readiness runs `SELECT 1` (app.controller.ts:58,77) |

### auth.controller.ts — base `/api/auth`
| Method | Path | Access | Throttle |
|---|---|---|---|
| POST | /auth/discover | Public | 15/min |
| POST | /auth/register | Public | 5/min |
| POST | /auth/login | Public | 5/min |
| POST | /auth/admin/login | Public | 5/min |
| POST | /auth/sso-login | Public | 5/min |
| POST | /auth/refresh | Public | 30/min |
| POST | /auth/forgot-password | Public | 5/min |
| GET | /auth/verify-reset-token | Public | 15/min |
| POST | /auth/reset-password | Public | 5/min |
| GET | /auth/roles-info | Public | global only |
| POST | /auth/switch-workspace | Auth | global |
| POST | /auth/logout | Auth, PwdChangePending-ok | global |
| POST | /auth/change-password | Auth, PwdChangePending-ok | global |
| GET | /auth/me | Auth, PwdChangePending-ok | global |

### attendance.controller.ts — base `/api/attendance` (all Auth)
POST /punch · GET /today · POST /remote-requests · GET /remote-requests/mine ·
GET /remote-requests/pending · POST /remote-requests/:id/decision **[MANAGER, HR_ADMIN, SUPER_ADMIN]** ·
GET /exceptions **[MANAGER, HR_ADMIN, SUPER_ADMIN]** · POST /exceptions/:id/review **[RolesGuard]** ·
POST /devices/register **[HR_ADMIN, SUPER_ADMIN]** · GET /devices/mine · POST /devices/revoke ·
POST /offline-sync · GET /my-history · GET /team **[RolesGuard]** ·
GET /all **[MANAGER, HR_ADMIN, SUPER_ADMIN]** · GET /shifts · POST /shifts **[RolesGuard]** ·
POST /shifts/assign **[HR_ADMIN, SUPER_ADMIN]**

### audit-logs.controller.ts — base `/api/audit-logs` (class-level PlatformAdminGuard)
GET / · GET /http — **platform operator only** (the 2026-12-01 product decision, enforced at
audit-logs.controller.ts:21).

### branches.controller.ts — base `/api/branches` (all Auth)
GET / · GET /admin **[RolesGuard]** · GET /:id **[HR_ADMIN, SUPER_ADMIN]** · POST / **[RolesGuard]** ·
PATCH /:id **[HR_ADMIN, SUPER_ADMIN]** · DELETE /:id **[HR_ADMIN, SUPER_ADMIN]**

### claims.controller.ts — base `/api/claims` (all Auth)
GET /policies · PATCH /policies/:category **[RolesGuard]** · POST / · GET /my ·
GET /pending **[RolesGuard]** · GET /admin **[RolesGuard]** · GET /:id ·
PATCH /:id/decision **[RolesGuard]** · PATCH /:id/cancel

### copilot.controller.ts — base `/api/copilot`
POST /ask (Auth)

### directory.controller.ts — base `/api/directory`
GET /whos-off · GET / (Auth)

### documents.controller.ts — base `/api/documents` (all Auth)
POST / · GET /my · GET /admin **[RolesGuard]** · GET /expiring **[RolesGuard]** ·
POST /reminders/expiring **[RolesGuard]** · GET /user/:userId · GET /:id ·
PATCH /:id/verify **[RolesGuard]**

### employees.controller.ts — base `/api/employees` (all Auth)
GET / · GET /admin **[HR_ADMIN, SUPER_ADMIN]** · GET /checklist **[HR_ADMIN, SUPER_ADMIN]**
(declared before `/:id`, employees.controller.ts:102–103) · GET /:id ·
GET /:id/changes **[HR_ADMIN, SUPER_ADMIN]** · GET /:id/pending-approvals **[HR_ADMIN, SUPER_ADMIN]** ·
POST /:id/changes **[HR_ADMIN, SUPER_ADMIN]** · POST /:id/deactivate **[HR_ADMIN, SUPER_ADMIN]** ·
POST /:id/reactivate **[HR_ADMIN, SUPER_ADMIN]** · POST /:id/reset-password **[HR_ADMIN, SUPER_ADMIN]** ·
POST / **[HR_ADMIN, SUPER_ADMIN]** · PATCH /:id **[HR_ADMIN, SUPER_ADMIN]** ·
GET /:id/checklist · POST /:id/checklist **[HR_ADMIN, SUPER_ADMIN]** ·
PATCH /:id/checklist/:taskId **[HR_ADMIN, SUPER_ADMIN]**

Note: `GET /employees`, `GET /employees/:id`, `GET /employees/:id/checklist` carry no `@Roles`;
they rely on service-level workspace scoping (the Phase A model). That is consistent with the
design, but it makes the service the only line of defence for those three reads.

### integrations.controller.ts — base `/api/integrations`
GET /status (**Public** — feature flags only) · GET /admin/configs **[HR_ADMIN, SUPER_ADMIN]** ·
PATCH /admin/configs/:provider **[HR_ADMIN, SUPER_ADMIN]** ·
POST /admin/configs/:provider/test **[HR_ADMIN, SUPER_ADMIN]** ·
GET /admin/outbox **[HR_ADMIN, SUPER_ADMIN, workspace-scoped]** ·
GET /admin/outbox/stats **[HR_ADMIN, SUPER_ADMIN, workspace-scoped]** ·
POST /admin/outbox/:id/retry **[HR_ADMIN, SUPER_ADMIN — NOT workspace-scoped, see Medium-1]** ·
POST /admin/retry-all **[HR_ADMIN, SUPER_ADMIN — global, see Medium-1]**

### leaves.controller.ts — base `/api/leaves` (all Auth)
GET /balances · GET /ledger · POST /request · GET /my-requests ·
GET /pending **[RolesGuard]** · GET /admin **[RolesGuard]** ·
PATCH /:id/decision **[RolesGuard]** · PATCH /:id/cancel · PATCH /:id/dates

### notifications.controller.ts — base `/api/notifications` (all Auth)
GET / · GET /my · PATCH /:id/read · PATCH /read-all · POST /device-token ·
POST /reminders/missing-attendance **[RolesGuard]** · POST /hr-request **[HR_ADMIN, SUPER_ADMIN]**

### payroll.controller.ts — base `/api/payroll` (all Auth)
GET /my-payslip · GET /my-payslips · GET /summary **[RolesGuard]** ·
GET /runs **[HR_ADMIN, SUPER_ADMIN]** · GET /runs/:id **[RolesGuard]** ·
POST /runs **[HR_ADMIN, SUPER_ADMIN]** · POST /runs/:id/review **[RolesGuard]** ·
POST /runs/:id/lock **[HR_ADMIN, SUPER_ADMIN]** · POST /adjustments **[HR_ADMIN, SUPER_ADMIN]** ·
GET /wps-export **[RolesGuard]** · POST /eosb/calculate **[RolesGuard]** ·
GET /eosb/:userId **[HR_ADMIN, SUPER_ADMIN]** · GET /runs/:id/anomalies **[RolesGuard]**

### performance.controller.ts — base `/api/performance` (all Auth)
POST /goals · GET /goals · GET /goals/:id · PATCH /goals/:id · DELETE /goals/:id ·
GET /feedback/my-requests · PUT /feedback/:id/submit ·
POST /cycles **[RolesGuard]** · GET /cycles **[HR_ADMIN, SUPER_ADMIN]** · GET /cycles/:id ·
POST /cycles/:id/advance **[RolesGuard]** · GET /cycles/:id/evaluations ·
GET /cycles/:id/evaluations/:userId · PUT /cycles/:id/evaluations/self ·
PUT /cycles/:id/evaluations/:userId/manager **[RolesGuard]** ·
PATCH /cycles/:id/evaluations/:userId/calibrate **[RolesGuard]** ·
POST /cycles/:id/feedback-requests **[RolesGuard]** · GET /cycles/:id/feedback **[RolesGuard]**
(Role checks on the non-decorated routes are performed inside PerformanceService — the
visibility rules verified in the Phase G work: peers 404, manager/final fields withheld
until RELEASED.)

### platform-workspaces.controller.ts — base `/api/platform/workspaces` (class-level PlatformAdminGuard)
POST / · GET / · PATCH /:id — operator-only tenant provisioning and plan/seat management.

### queue.controller.ts — base `/api/queue` (all **[HR_ADMIN, SUPER_ADMIN]** + workspace scope)
GET /stats · GET /jobs · POST /jobs/:id/replay (cross-tenant id → 404, queue.controller.ts:83–102) ·
POST /drain (see Low-10)

### workspaces.controller.ts — base `/api/workspaces` (all Auth)
GET / · POST / **[PlatformAdminGuard]** · POST /:id/switch · POST /:id/convert-business ·
GET /current · PATCH /current · GET /current/members · PATCH /current/members/:membershipId ·
POST /current/invites · GET /current/invites · DELETE /current/invites/:inviteId ·
POST /invites/accept · GET /current/sso **[PlatformAdminGuard]** ·
PUT /current/sso **[PlatformAdminGuard]** · PUT /current/sso/group-mappings **[PlatformAdminGuard]** ·
POST /backfill **[PlatformAdminGuard]** (see Low-8, Low-9)

**No webhook-receiver endpoints exist anywhere in the surface** — all outbound delivery is
initiated by the outbox worker, which removes the whole class of inbound-webhook
signature/idempotency problems the skill warns about.

---

## 3. Validation sweep (skill: references/validations.md)

Each rule was run over the 108-file corpus (regexes adapted to grep / brace-matched parsing).

| # | Rule (skill id) | Verdict | Evidence |
|---|---|---|---|
| 1 | SQL injection (`backend-sql-injection`) | **PASS** | Zero string-built queries. The only raw SQL in the codebase is two parameterless tagged-template health checks: `prisma.$queryRaw\`SELECT 1\`` (app.controller.ts:58,77). No `$queryRawUnsafe/$executeRawUnsafe`, no interpolation. Everything else is the typed Prisma API. |
| 2 | Hardcoded secret (`backend-hardcoded-secret`) | **PASS** | Zero matches for the skill's patterns across src/. Dev-only fallback constants exist in config (see Low-11) but production startup refuses them. |
| 3 | Unbounded query (`backend-findmany-no-limit`) | **PARTIAL** | 95 `findMany` call sites; 56 have no `take` in the call. Triage: the large majority are bounded by a narrow `where` (single user / day / cycle / workspace config list). Three genuine concerns → Medium-1 (retry-all), Medium-3 (expiry scan), and the directory/day-list notes in §5. List endpoints proper follow the pagination convention (§4). |
| 4 | External call in transaction (`backend-transaction-external-call`) | **PASS** | All **22 `$transaction` spans** (11 files) were brace-extracted and scanned: **zero** `fetch`/axios/HTTP calls inside any transaction. The codebase has only 3 `fetch` sites total, all outside transactions. |
| 5 | Cascade delete (`backend-cascade-delete`) | **FLAG — schema only** | 30+ `onDelete: Cascade` relations (schema.prisma, incl. workspace→children at :1232,1286,1306,1320,1341,1354,1371,1387,1443,1466,1505,1538 and user→owned rows). Exposure is currently nil because the API exposes no hard delete for users or workspaces (employees are deactivated). → Low-6. |
| 6 | Async without error handling (`backend-no-error-handling`) | **PASS (by architecture)** | The rule is Express-shaped; in Nest the equivalent guarantee is the global `HttpExceptionFilter` (configure-app.ts:24), which catches everything, sanitizes internals, maps DB-unreachable to 503 `DATABASE_UNAVAILABLE`, and reports 5xx to Sentry (http-exception.filter.ts:31–117). |
| 7 | Fire-and-forget (`backend-fire-and-forget`) | **PASS** | No unawaited service/prisma calls in request paths. Apparent grep hits are `Promise.all([...])` elements. The only two `void`-discarded calls are deliberate background loops with error handling: outbox worker `void this.drainOnce().catch(...)` (outbox-worker.service.ts:40) and expiry alerts `void this.runSafely()` (document-expiry-alerts.service.ts:65,69). |
| 8 | Auth endpoint rate limit (`backend-login-no-rate-limit`) | **PASS** | Global ThrottlerGuard 120/min (app.module.ts:38–46,68–71) **plus** per-route `@Throttle` on every public auth route: login/admin-login/sso-login/register/forgot/reset at 5/min, refresh 30/min, discover/verify-reset-token 15/min (auth.controller.ts). Storage is Redis-backed with in-process fallback (redis-throttler.storage.ts:129–149); a dedicated `rate-limit.e2e-spec.ts` exists. Account lockout (5 fails / 15 min) is also configured (configuration.ts:209–212). |
| 9 | Await in loop / N+1 (`backend-loop-await`) | **PASS** | Brace-matched scan of every `for/forEach/while/.map(async)` loop in the corpus: **zero** awaited `find*` calls inside loops. The 11 loops containing awaits are write/batch paths (offline-punch processing, outbox claiming/drain, balance creation, calibration updates, membership upserts in backfill) — sequential writes, not read N+1. |
| 10 | Check-then-update race (`backend-check-then-update`) | **PARTIAL** | Counters that matter financially are atomic: leave balances use `usedDays: { increment/decrement }` **inside** `$transaction` (leaves.service.ts:789–792, 965–968, 1200–1203). Uniqueness races are closed by constraints (PayrollRun `@@unique([workspaceId, period])` schema.prisma:838; Payslip `[runId, userId]` :879; Membership `[workspaceId, userId]` :1262). The exception is **seat counting** → Medium-2. |
| 11 | Sync file processing (`backend-sync-file-processing`) | **NOT APPLICABLE** | There are no upload endpoints and no multer/FileInterceptor anywhere. Documents store a client-supplied `fileUrl` string (documents.service.ts:99–100,145); no image/PDF processing happens in the API. |
| 12 | Missing env validation (`backend-missing-env-validation`) | **PASS** | All env access is centralized in `config/configuration.ts` behind a typed `AppConfig`. Required secrets (`JWT_SECRET`, `DATABASE_URL`, `DEVICE_KEY_ENCRYPTION_SECRET`) go through `resolveRequiredValue`, which **throws at startup in production** rather than falling back (configuration.ts:10–24, 114–132, 178–184); JWT secret must additionally be ≥32 chars in production (:122–124). Everything else has an explicit default. Direct `process.env` reads outside config are limited to bootstrap concerns (CORS origins, Swagger credentials, throttler storage, test switches). |
| 13 | JWT without expiry (`backend-jwt-no-expiry`) | **PASS** | `JwtModule` is registered with `signOptions.expiresIn` from config, default **15m** (auth.module.ts:19–20); every explicit sign site passes `expiresIn` (auth.service.ts:219,382,517,880; password-reset tokens 15m at :593–600). The one bare `jwtService.sign(payload)` (auth.service.ts:860) inherits the module-level expiry. Refresh tokens are opaque, hashed (`refreshTokenHash @unique`, schema.prisma:647), rotated, and reuse-detected (see §5). |

---

## 4. Sharp-edges diagnosis (skill: references/sharp_edges.md)

| Edge (skill id) | Verdict | Basis |
|---|---|---|
| N1 Query Massacre (`n1-query-massacre`) | **NOT PRESENT** | Loop scan (§3.9) found no awaited relation finds in loops; list queries use `include`/`select` eagerly. Verified by brace-matched parsing of all 108 files, not sampling. |
| Transaction Timeout Trap (`transaction-timeout-trap`) | **NOT PRESENT** | 0/22 transaction spans contain an external call (§3.4). Side effects that need the network go through the outbox, after commit. |
| Missing Idempotency (`missing-idempotency`) | **NOT PRESENT** | Outbox: `idempotencyKey @unique` (schema.prisma:955) + duplicate-tolerant enqueue that treats a lost unique race as success (outbox-queue.service.ts:54–105) + `enqueueMany` for batches. Punches: `@@unique([userId, clientEventId])` (:366) + replay lookup before processing (device-attestation.service.ts:207–209). Refresh tokens: rotation with reuse detection (session.service.ts:123,157–178). No inbound webhooks exist to protect. **One deviation:** events are not written inside the business transaction → High-1. |
| SQL Injection (`sql-injection`) | **NOT PRESENT** | §3.1. Plus the global ValidationPipe whitelist (configure-app.ts:9–16) and 637 class-validator decorators across 17 DTO files shrink the input surface further. |
| Race Condition Balance (`race-condition-balance`) | **PARTIALLY FOUND** | Seat-limit enforcement is check-then-act (Medium-2). Everywhere else the skill's own prescribed fixes are already in place: atomic conditional increments (leave balances) and unique constraints (payroll runs, payslips, memberships, evaluations `@@unique([cycleId, userId])` schema.prisma:1530). |
| Unbounded Query (`unbounded-query`) | **PARTIALLY FOUND** | Expiry-alert scan and retry-all load unbounded sets (Medium-1, Medium-3). Day-scoped admin lists (`attendance-queries.service.ts:82,124`, `directory.service.ts:16,58`) are bounded by date+workspace but return full relation graphs for a whole company-day — acceptable at current tenant sizes, worth a cap before large tenants. The pagination convention (§5) caps all true list endpoints at MAX 1000. |
| Unhandled Async Error (`unhandled-async-error`) | **NOT PRESENT** | Global filter (§3.6); background loops wrap in `.catch`/`runSafely` with `unref()`ed timers (document-expiry-alerts.service.ts:62–73); outbox failures land in FAILED/DEAD with the error recorded, never swallowed. |
| Secrets In Code (`secrets-in-code`) | **NOT PRESENT (production)** | §3.2 + fail-fast config (§3.12). Dev fallbacks are labelled, localhost-only, and refused in production → Low-11. (Repo-history hygiene — e.g. the previously flagged NVIDIA key in a *different* repo — is outside this codebase.) |
| Missing Rate Limit (`missing-rate-limit`) | **NOT PRESENT** | §3.8. Global + per-route throttling, Redis-shared counters, lockout policy, and an e2e spec dedicated to rate limiting. |
| Cascading Delete Disaster (`cascading-delete-disaster`) | **PRESENT IN SCHEMA, NOT EXPOSED** | Cascades are everywhere in the schema, but there is no API path that hard-deletes a user or workspace today; employee off-boarding is deactivate/reactivate. The disaster scenario needs a delete path that doesn't exist → Low-6 (guard the future, not the present). |
| Sync File Processing (`sync-file-processing`) | **NOT APPLICABLE** | No uploads/file processing in the API (§3.11). |
| Uncached Repeated Query (`uncached-repeated-query`) | **DELIBERATE TRADE-OFF** | JwtStrategy performs session + user + membership queries on **every** authenticated request (jwt.strategy.ts:44,54,78). This is the skill's pattern in form, but it is a conscious security purchase: instant revocation, role changes and suspension without waiting for token expiry. Fine at current scale; revisit with a short-TTL cache or claim-stamping before high-traffic launch → Low-7. (The one genuinely cacheable external lookup — Entra JWKS — *is* cached for 1 h, auth.service.ts:1010–1024.) |

---

## 5. Patterns conformance (skill: references/patterns.md)

**Service Layer — CONFORMS, unevenly finished.** Controllers are thin and delegate; business
rules live in services. The Phase E split is real, not cosmetic: `PayrollService` is a documented
thin facade whose constructor wires five focused sub-services and whose methods only delegate
(payroll.service.ts:22–37 and throughout), with the golden spec pinning behaviour across the
split. Attendance is similarly decomposed (7 services + attestation), workspaces into 5.
The pattern has **not** yet been applied to the remaining large services — LeavesService
(41.7 KB), PerformanceService (39.8 KB), AuthService (36 KB), WorkspaceLifecycleService (34 KB),
ClaimsService (31.4 KB), EmployeesService (27.2 KB). Not a defect today; it is the obvious next
refactor frontier, in that order.

**Outbox — CONFORMS with one deviation (→ High-1).** Durable Postgres outbox
(`IntegrationOutboxEvent`), handler registry per provider (outbox-handler.ts), in-process worker
with configurable poll/batch/max-attempts/exponential backoff/stale-lock recovery
(configuration.ts:160–169), atomic claiming via conditional `updateMany`
(outbox-queue.service.ts:155–161), dead-letter state + operator replay, workspace attribution
stamped by a DB trigger (migration `20261130120000_outbox_workspace_scope`). **Deviation from
the skill's pattern:** the skill requires the event row to be written *in the same transaction*
as the business change. Here `enqueue()` always writes through the root Prisma client, and all
8 call sites sit **outside** the callers' `$transaction` spans (verified by span analysis:
employees.service.ts:489,709; auth.service.ts:610; integrations.service.ts:282,393;
notifications.service.ts:47,398; workspace-lifecycle.service.ts:754).

**Pagination convention — CONFORMS, with an honest caveat.** One shared convention
(`common/utils/pagination.util.ts`): `?limit&offset&from&to` everywhere, limit clamped to
[1, 1000], malformed dates are 400s, and the header comment documents the migration honestly —
endpoints that were uncapped *stay* uncapped unless the caller passes a limit
(pagination.util.ts:8–25, 78–92). So the convention governs every list endpoint, but a caller
who passes nothing can still receive a full (scope-bounded) result set from the formerly
uncapped endpoints. That is a deliberate backwards-compatibility choice, recorded here so it
is a decision rather than a surprise.

**Repository Pattern — ABSENT, by design; assessed as fine.** Zero files reference a
repository abstraction; services use `PrismaService` directly. At this scale (single database,
Prisma as the data layer, 37 unit spec files that mock Prisma successfully) a repository layer
would add indirection without buying testability or portability the project actually needs.
The skill lists the pattern as a tool for specific needs (switching databases, heavy query
reuse), none of which apply. No action recommended.

**Retry with Backoff — CONFORMS for outbound delivery; gaps at the edges.** The outbox worker
is the retry engine (backoff base from config, attempt budget, DEAD + replay). The Entra JWKS
fetch is cached. What is missing is **timeouts on the three direct `fetch` calls** (Medium-4)
and any circuit breaker — with only three external call sites, a breaker would be over-engineering
today; timeouts would not.

**API Versioning — ABSENT; acceptable now, decide before external exposure.** The API is
`/api/*` with no version segment (configure-app.ts:8) and Swagger version "1.0.0" is cosmetic.
Both consumers (mobile app, web-admin) are first-party and ship in lockstep with the backend,
so the skill's versioning pattern buys little today. It becomes important the moment a third
party or an un-updatable client depends on the API. Recommendation R7.

**Event-Driven / Saga — where relevant, present in spirit.** Cross-service side effects are
event-driven via the outbox + handler registry rather than direct calls. No multi-service
distributed transactions exist (single deployable, single database), so Saga is not applicable;
multi-step writes use ordinary `$transaction` (22 spans) with audit rows written **inside** the
caller's transaction via `AuditService.record(dto, tx)` (e.g. workspace-invites.service.ts:281–292).

---

## 6. Structure & development assessment

**Module organization — strong.** Sixteen feature modules with consistent shape
(controller / services / dto / module), cross-cutting concerns centralized in `common/`, and a
small `bootstrap/` for app assembly. The two control planes are cleanly separated in the route
tree itself: `/platform/*` + PlatformAdminGuard for the operator, `/workspaces/current/*` for
the tenant, with the operator explicitly holding **no** membership in client workspaces
(enforced even against invite-acceptance, workspace-invites.service.ts:233–245).

**Tenant isolation — defence in depth, fail-closed.** (1) JWTs are workspace-scoped and
re-validated against live membership state per request (jwt.strategy.ts:78–104).
(2) Authorization uses the active membership's role, not the global role (roles.guard.ts:27–35).
(3) Services take `workspaceId` from the session, never from client input — the queue
controller's scope helper documents this explicitly and returns 404 rather than leaking
existence (queue.controller.ts:48–55, 88–97). (4) No-workspace context yields empty results,
not global ones (queue.controller.ts:33–38). The two exceptions found are in the integrations
outbox admin actions (Medium-1).

**DTO validation — strong.** Global pipe with `whitelist + forbidNonWhitelisted + transform`
means undeclared fields are rejected, not ignored. 17 DTO files carry **637 class-validator
decorators** (workspaces.dto.ts alone: 124 across 11 classes; performance.dto.ts: 92 across 9).
Two endpoints bypass DTOs with inline body types (Low-5).

**Error handling — consistent.** One global filter, one response envelope
(`statusCode/timestamp/path/error/message[/code/errors]`), no stack or Prisma internals leaked,
DB outages mapped to a deliberate 503 contract (http-exception.filter.ts). Services throw
Nest HTTP exceptions with stable `code` strings (e.g. `PASSWORD_CHANGE_REQUIRED`) that the
web-admin keys off.

**Tests — broad, and aimed at the risky parts.** 37 unit spec files under `src/` (payroll
golden + rules, performance, attendance + device attestation, workspaces, employees,
employment changes, session, outbox queue + worker, throttler storage, pagination, guards,
config, CORS, email templates…) and **17 e2e suites** under `test/` — including dedicated
suites for tenant isolation (`phase-a-tenant-isolation`), attestation (`phase-b-attestation`),
the queue (`phase-c-queue`), platform admin (`phase14-platform-admin`), performance
(`phase-g-performance`), auth sessions, and rate limiting. (Counts are files present on disk;
the last full green run — 293 unit tests, 118 e2e tests — is as reported on 2026-12-01.)

**Migration discipline — good.** 18 sequential, timestamped migrations named after the phase
that motivated them (`20261128140000_phase_a_tenant_isolation` …
`20261201120000_phase_g_performance`), plus `migration_lock.toml`. The outbox workspace-scope
migration implements attribution as a database trigger rather than trusting callers — a
notably defensive choice. (Migration SQL bodies were not line-audited in this pass.)

**Remaining god-services** are the main structural debt (see §5, Service Layer). The other
structural note: `LeavesService` at 41.7 KB also concentrates the leave ledger, balances,
approvals and holiday logic that payroll and notifications depend on — it is the highest-value
split candidate.

---

## 7. Findings (ranked)

### Critical
**None.**

### High

**H1 — Outbox events are not written inside the business transaction.**
*Skill: patterns.md → Outbox Pattern; sharp_edges.md → Missing Idempotency (adjacent).*
`OutboxQueueService.enqueue` (outbox-queue.service.ts:54) writes via the root Prisma client and
accepts no transaction client; span analysis confirms **all 8 enqueue call sites are outside**
their callers' `$transaction` blocks (employees.service.ts:489,709; auth.service.ts:610;
integrations.service.ts:282,393; notifications.service.ts:47,398;
workspace-lifecycle.service.ts:754). Consequence: if the process dies (or the enqueue query
fails) after the business commit but before the enqueue, the side effect — a welcome email
carrying a new employee's first credentials, a password-reset email, a payroll-locked
notification — is **silently lost**, with no row anywhere to replay. The existing mitigations
are real but address the opposite failure: idempotency keys + the unique index stop
*duplicates*, the durable table + worker + DEAD/replay stop *delivery* failures; nothing
detects a *never-enqueued* event. Ranked High because the skill's first principle is data
integrity and one affected flow (employee welcome) is the only credential-delivery channel —
tempered by the fact that business data itself is never lost and the window is a crash, not
normal operation.

### Medium

**M1 — Integrations outbox admin actions bypass tenant scoping (and retry-all is unbounded).**
*Skill: sharp_edges.md → Unbounded Query; project rule → tenant isolation fail-closed.*
`POST /integrations/admin/outbox/:id/retry` doesn't even receive the caller — it executes
delivery for **any** workspace's event id (integrations.controller.ts:116–123).
`POST /integrations/admin/retry-all` calls `retryFailedOutboxEvents()`, which loads **all**
FAILED/PENDING/DEAD events across **all** workspaces with no `take`
(integrations.service.ts:627–630) and delivers them sequentially. Any tenant HR_ADMIN can
therefore trigger deliveries belonging to other tenants and force a platform-wide retry storm.
The sibling queue controller implements exactly the right pattern (scope from session,
cross-tenant id → 404, queue.controller.ts:83–102), which makes this an inconsistency, not a
philosophy. No event *contents* are returned to the caller, which is why this is Medium, not High.

**M2 — Seat limits are enforced check-then-act; invite acceptance doesn't re-check at all.**
*Skill: sharp_edges.md → Race Condition Balance; validations.md → backend-check-then-update.*
Invite creation reads the seat summary and throws if at limit (workspace-invites.service.ts:68–72);
employee creation does the same via `assertWorkspaceSeatAvailable` (employees.service.ts:305–346,
called at :346 and :643) — in both cases the count and the insert are not atomic. Worse,
`acceptInvite`'s transaction creates/activates the membership **without any seat re-check**
(workspace-invites.service.ts:247–300), so N pending invites issued under the limit can all be
accepted over it, and employee creation can race the same gap. Impact is billing integrity
(seats are the product's pricing unit), not data loss or security — hence Medium. There is no
database-level way to cap a count; the fix is transactional (see R3).

**M3 — Document expiry scan is unbounded and cross-tenant, with per-row awaits.**
*Skill: sharp_edges.md → Unbounded Query.*
`DocumentExpiryAlertsService.runOnce` loads **every** document with an expiry date across
**all** workspaces — no workspace filter, no `take` (document-expiry-alerts.service.ts,
`runOnce`, the `employeeDocument.findMany` at the top of the method) — then, per document,
awaits a dedupe lookup and possibly a notification create (the loop immediately following).
It runs daily on a timer (document-expiry-alerts.service.ts:62–73). Today this is a few
hundred rows; it grows linearly with total platform documents and holds them all in memory.
The per-document work is also the run's critical path, so scan duration grows the same way.

**M4 — Outbound HTTP calls have no timeout.**
*Skill: patterns.md → Retry with Backoff (partial); sharp_edges.md → Transaction Timeout Trap family.*
The codebase's only three `fetch` sites pass no `AbortSignal`/timeout:
email webhook delivery (integrations.service.ts:542), Expo push (notifications.service.ts:131),
and the Entra JWKS fetch (auth.service.ts:1016). A hung provider therefore stalls an outbox
worker slot until the stale-lock recovery (5 min default) frees the row, and a hung JWKS
endpoint can hang an SSO login on cache miss. The codebase already knows the idiom —
error-tracking.service.ts:139–141 uses `AbortSignal.timeout(2000)` for Sentry.

### Low

**L1 — Two endpoints bypass the DTO standard.**
`POST /payroll/runs` takes an inline body type `{ period?: string; notes?: string }`
(payroll.controller.ts:121) and `PATCH /integrations/admin/configs/:provider` an inline object
type (integrations.controller.ts:50–55). The global pipe still strips undeclared fields and
the services validate what they consume (period format is normalized/validated in
payroll-shared), so risk is low — but these are the only two cracks in an otherwise uniform
DTO wall (§6), and inline types are invisible to Swagger validation docs.

**L2 — `onDelete: Cascade` breadth is a latent, not current, risk.**
30+ cascades including workspace→memberships/SSO/shifts/performance (schema.prisma:1232–1544)
and user→attendance/leaves/payslips/documents. Because the API offers **no** hard-delete for
users or workspaces (deactivation instead), nothing can trigger a cascade storm today. If a
workspace-deletion or GDPR-erasure feature is ever built, it must not ride these cascades —
it will need the skill's prescribed soft-delete + batched background cleanup.

**L3 — Per-request auth rehydration cost (deliberate).**
3 DB queries per authenticated request (jwt.strategy.ts:44,54,78). Correct trade-off now;
revisit before scale (short-TTL membership cache keyed by `sessionVersion`, or accept and
load-test). Recorded so the cost is a known decision.

**L4 — Legacy `POST /workspaces/backfill` endpoint still exposed.**
workspaces.controller.ts:205–209. PlatformAdminGuard-protected and idempotent by design, but
it is one-off migration surface ("backfill legacy single-company data into Macquires
workspace") still reachable in production. Remove or sunset-flag it.

**L5 — SSO configuration is operator-only — verify this is intended.**
`GET/PUT /workspaces/current/sso` and group mappings sit behind **PlatformAdminGuard**
(workspaces.controller.ts:173–201), so a client workspace's own OWNER/HR cannot read or change
their workspace's SSO via the API — only the platform operator can. If operator-managed SSO is
the product intent, this is correct and should be documented as such; if clients are meant to
self-serve SSO (the web-admin renders the panel inside the workspace UI), this is a functional
gap. Flagged as a question, not asserted as a bug.

**L6 — Any tenant HR admin can trigger a platform-wide queue drain.**
`POST /queue/drain` is role-gated to HR_ADMIN/SUPER_ADMIN (queue.controller.ts:105–112) but
runs `worker.drainOnce()` over **all** workspaces' due jobs. Deliveries still go only to each
event's own destination, so impact is operational (forced work, timing manipulation), not
confidentiality. Consider restricting to the platform operator or the caller's workspace scope.

**L7 — Dev fallback credentials are compiled into the config module.**
configuration.ts:1–3 defines `DEV_JWT_SECRET` and a localhost `DATABASE_URL` containing a
literal password. Production startup refuses both (configuration.ts:10–24), and the values are
obviously fake/localhost — but the skill's secrets rule flags the pattern on sight, and the
safety depends entirely on `NODE_ENV=production` being set correctly on every deploy target.
Worth a deploy-checklist line: assert `NODE_ENV=production` in the host config (Render
`render.yaml`), since a mis-set environment silently boots with the dev JWT secret.

**L8 — Offline punch sync has no explicit per-request batch cap.**
`syncOfflinePunches` iterates `dto.punches` without a length check (attendance-punch.service.ts,
sync method ~:612). The 100 kb global body limit (configure-app.ts:27) bounds it in practice;
an explicit cap (e.g. 500) would make the bound intentional and the error message useful.

**Informational — no API versioning; no repository layer.** Both assessed in §5: acceptable
for first-party-only consumers today; neither needs action now.

---

## 8. What is genuinely well-built (evidence, not flattery)

- **Session security is above the usual standard.** Refresh tokens are opaque, stored hashed,
  rotated on use, and **reuse of a rotated token is detected and kills the session family**
  (session.service.ts:123,157–178). Password change/reset revokes all sessions
  (auth.service.ts:569,721). Access tokens live 15 minutes. Login lockout is configurable
  (configuration.ts:209–212).
- **Tenant isolation is layered, not sprinkled.** Scoped JWTs + per-request membership
  re-validation + membership-role authorization + session-derived workspace scoping in
  services + cross-tenant 404s + a DB trigger stamping outbox workspace attribution. The
  Phase A RC-1 lesson (global role ≠ tenant role) is encoded in comments at the exact lines
  that enforce it (roles.guard.ts:27–35, jwt.strategy.ts:106–110).
- **The outbox is production-grade apart from H1.** Atomic claiming, idempotency keys,
  exponential backoff, stale-lock recovery, dead-letter + replay, per-workspace stats —
  and an honest failure mode for email: with no transport configured the handler *throws*
  so the row backs off to DEAD "instead of pretending the mail was sent"
  (configuration.ts:96–101 comment; integrations.service.ts:535–541).
- **Error contract discipline.** One filter, sanitized messages, a deliberate 503 for DB
  outages, stable machine-readable `code`s that the frontend actually consumes
  (http-exception.filter.ts; password-change.guard.ts:23–28).
- **Config discipline.** A single typed config factory that *refuses to boot* in production
  with dev secrets (configuration.ts:10–24) is the control most codebases only write down in
  a wiki. Queue, throttling, GOSI rates, session lifetimes — all named, defaulted, and in
  one place.
- **Swagger is treated as attack surface.** In production the docs need an explicit opt-in
  **and** Basic-auth credentials, and an opt-in without credentials *fails closed*
  (main.ts:36–52; bootstrap/swagger-auth.ts, with its own spec).
- **Tests aim at the dangerous parts.** Tenant isolation, device attestation, queue
  semantics, payroll golden figures, and rate limiting each have dedicated suites (§6) —
  coverage follows risk, not line count.
- **The code documents its own decisions.** Phase-tagged comments explain *why* (RC-1,
  WS4/WS5/WS6, design rule A2) at the enforcement points. Several findings above were
  *easier* to verify because the intent was written next to the code.

---

## 9. Recommended fixes (priority order — recommendations only)

| # | Fix | Addresses | Sketch |
|---|---|---|---|
| R1 | Make outbox enqueue transactional: let `enqueue`/`enqueueMany` accept an optional Prisma transaction client and pass `tx` at the 8 call sites that already run inside `$transaction`; for call sites without a surrounding transaction, wrap the business write + enqueue in one. | H1 | Signature-compatible change in outbox-queue.service.ts; call-site edits are mechanical. Add a regression test: force a rollback after the business write and assert no orphan event; force an enqueue failure and assert the business write rolled back. |
| R2 | Scope the integrations outbox admin actions like the queue controller: thread the caller into `retryOutboxEvent` (404 on cross-tenant id) and restrict `retry-all` to the platform operator (or scope it to the caller's workspace). Add a `take` cap + cursor to the retry-all scan. | M1 | Copy the `outboxScope` pattern from queue.controller.ts:48–55 — it already exists in the same codebase (and in integrations.controller.ts:79–82 for reads). |
| R3 | Make seat consumption atomic: re-check seats **inside** `acceptInvite`'s transaction and inside employee creation, using a serializable transaction or a locked workspace/subscription row (`SELECT … FOR UPDATE` via the existing raw-query escape hatch, or an atomic counter column on Subscription maintained with conditional updates). | M2 | The invite-accept fix is the important half (it currently has no check at all); add a concurrency e2e: two accepts racing for the last seat → exactly one succeeds. |
| R4 | Bound the expiry scan: page the document query (cursor on `expiryDateIso, id`, batch ~500) and process per batch; optionally group by workspace so a single tenant's volume can't dominate the run. | M3 | Keeps the daily timer; memory and duration become O(batch), not O(platform). |
| R5 | Add timeouts to the three `fetch` sites (e.g. `AbortSignal.timeout(10_000)` for webhook/push, 5_000 for JWKS), matching the existing Sentry idiom. | M4 | One-line per site; add to the outbox worker's delivery contract so handlers inherit a deadline. |
| R6 | Promote the two inline body types to DTOs (`CreatePayrollRunDto`, `UpdateIntegrationConfigDto`) with class-validator decorators. | L1 | Restores the uniform DTO wall and Swagger accuracy. |
| R7 | Decide the API-versioning policy **before** any third-party or store-frozen client depends on the API; if that day comes, adopt the skill's `/api/v1` + deprecation-header pattern in one move rather than per-endpoint. | §5 | Policy decision, not code — cheapest to record now. |
| R8 | Housekeeping bundle: remove or sunset-flag `POST /workspaces/backfill`; restrict `POST /queue/drain` to the platform operator; add an explicit offline-sync batch cap; add `NODE_ENV=production` to the deploy checklist (with the dev-secret boot refusal as the safety net); confirm and document the operator-only SSO decision (L5). | L4–L8 | Each is a few lines; bundle into one cleanup commit. |
| R9 | Split the remaining god-services in risk order — LeavesService first (money-adjacent ledger logic), then PerformanceService, AuthService, WorkspaceLifecycleService — reusing the PayrollService facade playbook (facade first, golden tests pinned, no behaviour change). | §5/§6 | Do opportunistically when each area is next touched, not as a big-bang refactor. |

---

*End of review. No files on the Mac were modified; this report was produced from read-only
uploads. Companion raw data: `api-surface-raw.txt` (machine-extracted route list used to
build §2).*
