# Standalone Onboarding & Workspace UX — Approval Record

- **Approver**: Talha (explicit live review + commit/push approval in session, 2027-01-01)
- **Date/time**: 2027-01-01
- **Phase**: Standalone launch without MS Entra / Google tenant integration — 2-step temp-password public invite onboarding (with minimal non-PII preview hardening), 15-day configurable free trial + Plan & Seats expiry countdown, per-workspace `employeeId` uniqueness + bulk CSV import, workspace company logo upload & display (web-admin + mobile), enriched mandatory Company Settings + persistent minimalist completion banner, workspace Departments CRUD with auto-generated codes + `departmentId` linking, international phone input + red asterisks + sidebar seam collapse toggle
- **Commit**: d8af95148bb877d86412afd56ae534f47a0eef74
- **Build**: Local `development` branch
- **Environment**: local
- **Automated evidence**: `npm run verify:all` ALL GREEN 2027-01-01 (mobile `tsc --noEmit` + 78/78 tests; backend `tsc --noEmit` + 48/48 unit suites / 393/393 tests + `nest build` + 22/22 e2e suites / 165/165 tests; web-admin 23/23 test files / 135/135 tests + `tsc && vite build`). All 5 Prisma migrations (`20270101000000`–`20270101000400`) verified against PostgreSQL.
- **Manual checklist**: Live browser verification executed on `localhost:3001` (Company Logo live in sidebar & header, minimalist Team Invitations drawer + removed Accept Invite Token tab + bordered international PhoneInput + red asterisks + generic placeholders, Import CSV drawer, auto-code Departments tab, Plan & Seats expiry countdown, simplified `"Complete your company profile"` banner + `"Your profile has been completed."` toast on save, floating header/sidebar seam collapse button, hardened non-PII `GET /workspaces/invites/preview/:token`).
- **Open defects**: None blocking `development`. Employee document upload UI on web-admin (backend `POST /documents` already exists) remains a separate future scope item.
- **Decision**: APPROVED
- **Conditions / notes**: `development` branch only (`main` untouched). Excluded: `backend/reset-owner-password.ts` (never-commit) and `.env` files.

## Sign-off
- Signature: Talha (approved in live session; automated `verify:all` green)
- Date: 2027-01-01
