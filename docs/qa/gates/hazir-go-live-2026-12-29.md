# Hazir Go-Live — Approval Record: Email Templates + Reset Code + Rebrand

- **Approver**: Talha
- **Date/time**: 2026-12-29 — **Decision: APPROVED**
- **Phase**: Launch — full Shiftly → Hazir rebrand and go-live on hazir.online (website), app.hazir.online (web admin), api.hazir.online (backend). Includes 234ff85 email templates + 6-digit password reset code and c3cc240 rebrand (user-visible name, CORS, API rewrite, EAS URLs, EMAIL_FROM default).
- **Commit**: c3cc240e104e298dc540229d153a462e315a8222
- **Build**: Local `development` branch, fast-forward merged to `main`
- **Environment**: production (Vercel + Render + Neon; Resend domain hazir.online verified)
- **Device**: —
- **Automated evidence**: Mobile typecheck clean, tests 77/77 PASS. Backend typecheck clean, unit 37 suites 313/313 PASS, nest build exit 0, e2e 21 suites 144/144 PASS (incl. reset-code suite). Web-admin tests 15 files 76/76 PASS, vite build exit 0. Website build PASS (40/40 pages, separate repo). Full `npm run verify:all` enforced by pre-push hook on this push.
- **Manual checklist**: NOT RUN beyond automated evidence — no device/manual QA claimed. Mobile reset-code UI typechecked, not device-tested.
- **Open defects**: none blocking. Pending: EMAIL_API_KEY to be pasted in Render by Talha (production email sends blocked until then); logo/screenshot image assets still carry Shiftly artwork (replacement art needed); Vercel/Render project renames + Shiftly domain removal handled separately.
- **Decision**: APPROVED
- **Conditions / notes**: Excluded from commits: command .txt scratch files, `backend/reset-owner-password.ts`, `backend/LOCAL-DB-SETUP.txt`, `backend/.env` (contains secrets — never committed). Internal identifiers, bundle ID/package, slug/scheme, storage keys intentionally unchanged.

## Executed checklist

| Test ID | Result | Evidence |
| --- | --- | --- |
| HZ-01 | PASS | Backend unit 313/313 + e2e 144/144 + typecheck + build |
| HZ-02 | PASS | Mobile typecheck + 77/77; web-admin 76/76 + build |
| HZ-03 | PASS | Website build 40/40 pages, Hazir/حاضر titles in output |
| HZ-04 | PASS | Pre-push hook `verify:all` + gate check on this push (hook output) |
| HZ-05 | NOT RUN | Manual/device QA — not claimed |

## Sign-off

- Signature: Talha (approved full rebrand incl. GitHub repo renames + go-live in chat, 2026-12-29 00:40 PKT)
- Date: 2026-12-29

## Post-gate change rule

Any new commit invalidates this record. Re-run the affected checklist and create a new gate for the new SHA.
