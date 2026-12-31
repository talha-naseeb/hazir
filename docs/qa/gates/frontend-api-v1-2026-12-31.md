# Frontend API v1 + Table Action Buttons — Approval Record

- **Approver**: Talha
- **Date/time**: 2026-12-31
- **Phase**: Frontend canonical /api/v1 (web-admin + mobile) and leave-approvals action-button UI fix. Development branch only; main not merged.
- **Commit**: 3f58d274052a39c36b97eb58a19158d54f28da6e
- **Build**: Local development branch
- **Environment**: local
- **Automated evidence**: Mobile typecheck + 78/78 tests; web-admin typecheck + 81/81 tests + production build (bundle contains /api/v1). Pre-push verify:all gate.
- **Manual checklist**: Talha asked "version done with frontend as well" and flagged leave ACTION buttons wrapping from screenshot. Local proof: demo login network calls all /api/v1/* (discover, admin/login, employees, branches, leaves, attendance, payroll, workspaces); Leave Approvals screenshot (Demo Logistics) shows HR Override/Approve/Reject single-line, equal height, one row.
- **Open defects**: hazir-website makes no API calls (demo form presentational), nothing to version there. Excluded: backend/reset-owner-password.ts (never-commit).
- **Decision**: APPROVED
- **Conditions / notes**: Push development only, do not merge main. Env values with or without /v1 or /api normalize to canonical /api/v1 without double-versioning.

## Sign-off
- Signature: Talha (ordered in chat)
- Date: 2026-12-31
