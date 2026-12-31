# Gate: frontend UI fixes H2 + M1-M7 (except M5 access) 2027-01-01

- **Commit**: ff860560be45a12cc7b90130503c43bad9c7ede8
- **Decision**: APPROVED

Fixes from FRONTEND-UI-TEST-2027-01-01 (frontend part): H2 narrow 390px header title truncates/collapses instead of overlapping Copilot; M1 dashboard numbers scoped consistently to today (attendance/verified/flagged today, Who's Off = approved leave covering today, branch on-site today); M2 shared distance/accuracy humaniser (km/m, separators, ± spacing); M3 Add Goal period prefilled with current quarter + visible missing-field hint; M4 shared enum/period label humaniser sweep across admin display only (values unchanged); M6 outbox Retry/Run Queue disabled when nothing pending; M7 employee STATUS is employment state only (Remote stays its own column) + department filter widened. M5 SSO access unchanged by instruction (note only: SSO tab still not rendered for demo OWNER).

Verify: web-admin tests 126/126, typecheck and build green on the commit tree (isolated worktree, concurrent uncommitted batch excluded). Screenshots + DOM metrics in ~/workspace/your_files/hazir-ui-fixes-2027-01-01/ (demo retail login, localhost:3001). Manual QA: NOT RUN by Talha yet.
