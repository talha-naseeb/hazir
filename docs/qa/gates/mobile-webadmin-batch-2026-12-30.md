# Mobile + Web Admin Batch — Approval Record: Login, Splash, Org Tree, Profile, Theme

- **Approver**: Talha
- **Date/time**: 2026-12-30 — **Decision: APPROVED**
- **Phase**: Post-Phase-H batch — mobile forced-dark login with proper logo lockup and Arabic toggle, animated splash (Variant C), Light/Dark/System theme preference, branching org tree, who's-off/remote-work fix, profile name/phone validation and profile picture, web-admin torch theme transition and glass sign-in card, current-date demo seed
- **Commit**: d0b1b3a1db40b055322a9ca866ab63df970b0e9c
- **Build**: Local `development` branch
- **Environment**: local (emulator Medium_Phone, local backend)
- **Device**: Android emulator (Medium_Phone) + Talha's own verification
- **Automated evidence**: Full `npm run verify:all` exit 0 on 2026-12-30 (mobile typecheck + 77/77 tests; backend typecheck + build + 318/318 unit + 144/144 e2e; web-admin 77/77 tests + build).
- **Manual checklist**: Talha verified the changes from his side on 2026-12-30 and ordered push of both repos. Emulator screenshot evidence for login, splash, org tree, who's-off, profile validation and picture.
- **Open defects**: none blocking. Native splash asset reaches devices in next native/production build. Google/Microsoft mobile SSO wiring remains pending (clean explanatory states in UI).
- **Decision**: APPROVED
- **Conditions / notes**: Excluded from commits: `backend/reset-owner-password.ts` (left untracked on the Mac, never-commit). No .env or scratch files committed.

## Executed checklist

| Test ID | Result | Evidence |
| --- | --- | --- |
| BATCH-01 | PASS | `npm run verify:all` exit 0 on 2026-12-30 (counts above) |
| BATCH-02 | PASS | Talha verified from his side 2026-12-30; emulator screenshots |

## Sign-off

- Signature: Talha (verified + ordered push in chat)
- Date: 2026-12-30

## Post-gate change rule

Any new commit invalidates this record. Re-run the affected checklist and create a new gate for the new SHA.
