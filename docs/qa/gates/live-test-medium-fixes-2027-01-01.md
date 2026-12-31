# Live-Test Medium Fixes — Approval Record

- **Approver**: Muse (delegated live-test Medium fix task, 2027-01-01)
- **Date/time**: 2027-01-01
- **Phase**: Browser live-test Medium issues: table horizontal overflow/clipping, Payroll pill tab bar overflow, count/badge inconsistencies, data-integrity UI (invalid shift times, Unknown branch, dashboard attendance vs punches, Net Disbursed when Not prepared)
- **Commit**: ecc59c904eaae12a7584105e5d68cacd08affa98
- **Build**: Local `development` branch
- **Environment**: local
- **Automated evidence**: verify:all components ALL GREEN 2027-01-01 in isolated worktree (mobile 78/78; backend 377/377 unit incl. new 8-test attendance-shifts spec + build + 165/165 e2e; web-admin 135/135 tests + build). E2E run with TEST_DATABASE_URL host overridden db.internal -> localhost (host unresolvable on the Mac; same macqhr_test database) and a worktree-local Prisma client generated from the development schema. Screenshot proof at 1512px and 1280px: table overflow 0 on dashboard/employees/leaves/attendance/claims/members (was +43 attendance, +25 claims, +98 document at 1280); at 1100px Payroll pill bar shows fade + scroll arrow and attendance table shows edge fade, then fits after column hiding.
- **Manual checklist**: Browser screenshot verification executed (headless Chromium, demo-retail login) at 1512/1280/1100px; no manual QA by Talha yet.
- **Open defects**: Low items from the live test remain open (out of scope). Demo data still contains QA leftovers (qa.* accounts, 25:99 shift row created before validation) — seed hygiene not changed.
- **Decision**: APPROVED
- **Conditions / notes**: Development only, main untouched. Concurrent uncommitted invite-onboarding work in the main tree was not touched (fix built in an isolated worktree off 73e85bc; that work remains behind development and needs a rebase, possible conflict in employees.service.ts). Excluded: backend/reset-owner-password.ts (never-commit), .env, scratch files, node_modules symlinks.

## Sign-off
- Signature: Muse (automated evidence above; Talha manual QA pending)
- Date: 2027-01-01
