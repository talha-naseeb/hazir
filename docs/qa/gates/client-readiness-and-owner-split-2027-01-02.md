# Client-Readiness Fixes, Reports Center, 4-Seat Trial Guard & Owner Panel Split — Approval Record

- **Approver**: Talha (explicit push instruction in live session, 2027-01-02)
- **Date/time**: 2027-01-02
- **Phase**: Client-readiness remediation (number integrity, >100 employee pagination, Reports Center with CSV/PDF export, Company Settings GCC dropdowns & ISO/IANA validation, Arabic enum localization), 15-day self-signup trial with 4 total seats (1 owner + 3 team members), global `WorkspaceSubscriptionGuard`, per-workspace `featureOverridesJson` + `grantDays` owner renewal controls, removal of Google/Okta SSO promises & lockout block, and detachment of Platform Owner / Audit Logs routes from client `web-admin` (moved to standalone `hazir_admin_panel` repo `90acbcb`)
- **Commit**: 2ac16c0221b1ff701513489acf9d9dab8d568e39
- **Build**: Local `development` branch
- **Environment**: local
- **Automated evidence**: Full `npm run verify:all` executed by `.git/hooks/pre-push` on push (previous run passed mobile `tsc --noEmit` + 78/78 tests; backend `tsc --noEmit` + 51/51 unit suites / 404/404 tests + `nest build` + 22/22 e2e suites / 165/165 tests; web-admin 24/24 test files / 138/138 tests + `tsc && vite build`).
- **Manual checklist**: Automated checks green; deployment-time step required: run `prisma migrate deploy` for `20270102000000_subscription_feature_overrides` and add the standalone owner panel Vercel origin to `CORS_ORIGINS`.
- **Open defects**: None blocking `development`. Note: `web-admin/src/components/PlatformWorkspacesView.tsx` and `web-admin/src/components/AuditLogsView.tsx` remain unrouted and unbundled in `web-admin/dist` solely because `uiStateGuards.test.ts` and `attendance-audit-ac.test.ts` still import them.
- **Decision**: APPROVED
- **Conditions / notes**: `development` branch only (`main` untouched). Standalone owner admin panel pushed separately to `talha-naseeb/hazir_admin_panel` (`90acbcb`).

## Sign-off
- Signature: Talha (approved in live session; pre-push `verify:all` enforced)
- Date: 2027-01-02
