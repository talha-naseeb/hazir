# Backend Fix — Approval Record: Demo Login (H1) + Attendance Exception Dedupe (M8)

- **Approver**: Talha (fix directed 2027-01-01, frontend UI test follow-up)
- **Date/time**: 2027-01-01
- **Phase**: Post-Phase-H backend fix — H1/M8 from FRONTEND-UI-TEST-2027-01-01
- **Commit**: 48cee1da64074d7c8dcd5935f41a87e17280f9cc
- **Build**: Local `development` branch
- **Environment**: local only (demo seed refuses non-localhost DATABASE_URL; prod untouched)
- **Device**: —
- **Automated evidence**: backend `npm run typecheck` clean; `npm run build` clean; jest attendance+auth 6 suites / 73 tests passed, incl. new M8 dedupe test (OPEN exception of same day+type not duplicated, count increments once).
- **Manual checklist**: Local DB reseeded twice (idempotent, exception total stable at 6). `admin@demo-retail.test` and `admin@demo-logistics.test` both verified `POST /api/v1/auth/login` 201 and `POST /api/v1/auth/admin/login` 201 after reseed and after backend restart on the new build; web-admin :3001 returned 200.
- **Root cause H1**: logistics demo admin was login-locked (5 failed attempts, `lockedUntil` set) so the correct password returned 401; seed-demo's user upsert also never reset `passwordHash` on update, so any drifted demo password survived reseeds. Reseed now resets the demo password, clears `failedLoginAttempts`/`lockedUntil`, and restores `canAccessWebAdmin`.
- **Root cause M8**: punch service minted one exception per punch per flag type with no per-day dedupe (3 same-minute punches x ATTESTATION_FAILED + CLIENT_TRUST_SIGNAL = Sara x6); seed also stacked a fresh OPEN geofence exception whenever the relative flagged date moved between reseeds. Punch service now creates an OPEN exception once per day+type; seed moves/reuses the OPEN demo geofence exception and collapses duplicate OPEN exceptions for demo users (Sara 6 -> 2, total exceptions 10 -> 6, counts recomputed).
- **Open defects**: none for H1/M8. Concurrent uncommitted web-admin/backend batch left untouched and unstaged; `backend/reset-owner-password.ts` not committed.
- **Decision**: APPROVED
- **Conditions / notes**: Push `development` only; `main` untouched.

## Executed checklist

| Test ID | Result | Evidence |
| --- | --- | --- |
| H1-01 | PASS | Both demo admins login + admin-login 201 (was logistics 401) |
| H1-02 | PASS | Reseed clears lockout; no demo user left with failed attempts/lock |
| M8-01 | PASS | New unit test: duplicate OPEN type skipped, other type created, count +1 |
| M8-02 | PASS | Reseed collapsed Sara x6 to 2 (1/type), openExceptionCount 6 -> 2; second reseed stable |
| BE-01 | PASS | typecheck + build clean; attendance+auth jest 73/73 |

## Sign-off

- Signature: Talha (approved fix + push in chat)
- Date: 2027-01-01

## Post-gate change rule

Any new commit invalidates this record. Re-run the affected checklist and create a new gate for the new SHA.
