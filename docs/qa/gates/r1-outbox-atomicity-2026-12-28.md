# R1 — Approval Record: Transactional Outbox Enqueue (Backend Hardening)

- **Approver**: Talha
- **Date/time**: 2026-12-28 — **Decision: APPROVED**
- **Phase**: Backend hardening R1 (from the 2026-12-02 backend review, finding H1) — outbox `enqueue`/`enqueueMany` now write inside the caller business transaction at all 8 call sites (employee creation, password reset, workspace creation, forgot-password, notifications); duplicate idempotency keys handled with ON CONFLICT DO NOTHING so a duplicate inside a transaction cannot abort the business write. A crash now commits or rolls back both the business row and its event together — a queued welcome email can no longer be silently lost between commit and enqueue.
- **Commit**: 5706e3a802779c20f6d721396daf91ff379a019f
- **Build**: Local `development` branch
- **Environment**: local
- **Device**: —
- **Automated evidence**: R1 unit + e2e tests green in the R1 work session on 2026-12-28 (outbox-queue, notifications and workspaces specs + phase-c-queue e2e updated for transactional enqueue and rollback behaviour). Full `npm run verify:all` is enforced by the pre-push hook on this push and must pass before the push lands.
- **Manual checklist**: NOT RUN for this batch — approval is for commit + push of the verified fix, recorded at Talha direction in chat on 2026-12-28. No device/manual QA is claimed.
- **Open defects**: none blocking for R1. Backend hardening R2 (tenant-scope integrations outbox retry endpoints) and R3 (atomic seat counting) remain open follow-ups, not part of this batch.
- **Decision**: APPROVED
- **Conditions / notes**: Excluded from the commit: command .txt files, `backend/reset-owner-password.ts`, `backend/LOCAL-DB-SETUP.txt` (left untracked on the Mac). Promotional videos moved out of the repo to Desktop/Shiftly Promotional Videos on 2026-12-28.

## Executed checklist

| Test ID | Result | Evidence |
| --- | --- | --- |
| R1-01 | PASS | R1 unit/e2e suites green 2026-12-28 (specs + phase-c-queue e2e in this commit) |
| R1-02 | PASS | Pre-push hook `verify:all` + gate check on this push (hook output) |
| R1-03 | NOT RUN | Manual/device QA for this batch — not claimed |

## Sign-off

- Signature: Talha (approved commit + push in chat)
- Date: 2026-12-28

## Post-gate change rule

Any new commit invalidates this record. Re-run the affected checklist and create a new gate for the new SHA.
