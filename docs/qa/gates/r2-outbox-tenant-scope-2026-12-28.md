# R2 — Approval Record: Tenant-Scoped Outbox Retry Endpoints (Backend Hardening)

- **Approver**: Talha
- **Date/time**: 2026-12-28 — **Decision: APPROVED**
- **Phase**: Backend hardening R2 (from the 2026-12-02 backend review, finding M1) — `POST /integrations/admin/outbox/:id/retry` and `POST /integrations/admin/retry-all` now receive the authenticated caller and scope to their workspace, mirroring the queue controller pattern: cross-tenant or unknown event id returns 404 (no existence leak), a session without a workspace fails closed, retry-all drains only the caller workspace and is bounded to the oldest 100 events. Platform operator access remains platform-wide. Retry-all was scoped rather than made operator-only because the web-admin Payroll page exposes it on the tenant surface; response shape unchanged, no web-admin change needed.
- **Commit**: c6ffdce12e0b58ae26406584d70e8ad145340c01
- **Build**: Local `development` branch
- **Environment**: local
- **Device**: —
- **Automated evidence**: New e2e suite `backend/test/r2-outbox-tenant-scope.e2e-spec.ts` 6/6 PASS on 2026-12-28 (cross-tenant retry 404 + event untouched; own event delivered; tenant retry-all drains only own workspace; operator retry and retry-all platform-wide; 101 queued events → exactly 100 attempted). Backend unit 37 suites 297/297 PASS; full backend e2e 18 suites 126/126 PASS; `nest build` exit 0. Full `npm run verify:all` is enforced by the pre-push hook on this push and must pass before the push lands.
- **Manual checklist**: NOT RUN for this batch — approval is for commit + push of the verified fix, recorded at Talha direction in chat on 2026-12-28. No device/manual QA is claimed.
- **Open defects**: none blocking for R2. The no-workspace fail-closed branch is implemented but not e2e-exercised (test fixture logins always bind a workspace). Backend hardening R3 (atomic seat counting) remains an open follow-up, not part of this batch.
- **Decision**: APPROVED
- **Conditions / notes**: Excluded from the commit: command .txt files, `backend/reset-owner-password.ts`, `backend/LOCAL-DB-SETUP.txt` (left untracked on the Mac).

## Executed checklist

| Test ID | Result | Evidence |
| --- | --- | --- |
| R2-01..06 | PASS | New tenant-scope e2e suite 6/6 on 2026-12-28 (in this commit) |
| R2-07 | PASS | Backend unit 297/297 + full e2e 126/126 + build exit 0 on 2026-12-28 |
| R2-08 | PASS | Pre-push hook `verify:all` + gate check on this push (hook output) |
| R2-09 | NOT RUN | Manual/device QA for this batch — not claimed |

## Sign-off

- Signature: Talha (approved commit + push in chat)
- Date: 2026-12-28

## Post-gate change rule

Any new commit invalidates this record. Re-run the affected checklist and create a new gate for the new SHA.
