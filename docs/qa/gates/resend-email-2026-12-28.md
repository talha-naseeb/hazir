# Email Live — Approval Record: Resend Adapter + Password-Reset Recipient Fix

- **Approver**: Talha
- **Date/time**: 2026-12-28 — **Decision: APPROVED**
- **Phase**: Launch step — email delivery live via Resend. Adapter: EMAIL_API_KEY mode switch in sendEmail (Bearer auth, Resend payload {from,to,subject,text,html}); key unset keeps legacy generic-webhook payload byte-identical; R5 10s timeout both modes; non-2xx throws into outbox retry/DEAD with provider error detail. Fix: EMPLOYEE_PASSWORD_RESET_EMAIL enqueue now carries to: target.email (was missing — would dead-letter).
- **Commit**: 0d8c57ceb30561ce3b04c72c8167bb3596defa03
- **Build**: Local `development` branch
- **Environment**: local (Resend test sender onboarding@resend.dev; domain verification pending — tryshiftly.site purchase in progress by Talha)
- **Device**: —
- **Automated evidence**: Backend typecheck clean; unit 37 suites 305/305 PASS (+5 adapter tests, reset spec extended); full backend e2e 20 suites 136/136 PASS; nest build exit 0. LIVE PROOF 2026-12-28: backend started locally with Talha Resend key in backend/.env (key never in chat), proof outbox row DELIVERED first attempt, Resend externalMessageId recorded, deliveredAt 2026-12-28T13:49:50Z, lastError null. Full `npm run verify:all` enforced by pre-push hook on this push.
- **Manual checklist**: NOT RUN beyond the live proof send to Talha own inbox — no device/manual QA claimed.
- **Open defects**: none blocking. Pending launch items: verify tryshiftly.site in Resend + flip EMAIL_FROM to no-reply@tryshiftly.site; same EMAIL_* env vars in Render at deploy; employee reset email is text-only (cosmetic vs auth reset HTML).
- **Decision**: APPROVED
- **Conditions / notes**: Excluded from the commit: command .txt files, `backend/reset-owner-password.ts`, `backend/LOCAL-DB-SETUP.txt`, `backend/.env` (contains the Resend key — never committed).

## Executed checklist

| Test ID | Result | Evidence |
| --- | --- | --- |
| EM-01 | PASS | Adapter unit tests both modes (auth/body, html omission, legacy shape, non-2xx) |
| EM-02 | PASS | Reset enqueue payload carries to (extended spec) |
| EM-03 | PASS | Live proof email DELIVERED via Resend 2026-12-28, externalMessageId recorded |
| EM-04 | PASS | Backend unit 305/305 + full e2e 136/136 + typecheck + build exit 0 |
| EM-05 | PASS | Pre-push hook `verify:all` + gate check on this push (hook output) |
| EM-06 | NOT RUN | Manual/device QA — not claimed |

## Sign-off

- Signature: Talha (approved fix + commit + push in chat)
- Date: 2026-12-28

## Post-gate change rule

Any new commit invalidates this record. Re-run the affected checklist and create a new gate for the new SHA.
