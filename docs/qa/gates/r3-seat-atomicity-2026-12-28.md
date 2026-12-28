# R3 — Approval Record: Atomic Seat Consumption (Backend Hardening)

- **Approver**: Talha
- **Date/time**: 2026-12-28 — **Decision: APPROVED**
- **Phase**: Backend hardening R3 (from the 2026-12-02 backend review, finding M2) — seat consumption is now atomic: each consuming transaction first locks the workspace row (SELECT ... FOR UPDATE, parameterized), then counts seats and inserts/activates, serializing the seat decision per workspace. Covered paths: invite acceptance (previously no seat re-check at all), employee creation, employee reactivation, and member reactivation SUSPENDED to ACTIVE (extra unchecked path found in the R3 audit). No schema change; at-limit error contract unchanged (403 PLAN_SEAT_LIMIT). Invite creation keeps its early advisory check; acceptance now caps billing.
- **Commit**: 8209e72ebd7e8ebaa8a8bc7ce59a8e425be17cdb
- **Build**: Local `development` branch
- **Environment**: local
- **Device**: —
- **Automated evidence**: New e2e suite `backend/test/r3-seat-atomicity.e2e-spec.ts` 6/6 PASS on 2026-12-28 (two invite accepts racing for the last seat: exactly one 201, loser 403 PLAN_SEAT_LIMIT, final count equals limit; employee-create vs invite-accept race: exactly one wins; at-limit contract preserved; under-limit unchanged; member reactivation blocked at limit and allowed after freeing a seat; invite-creation early check unchanged). Backend typecheck clean; unit 37 suites 297/297 PASS; full backend e2e 19 suites 132/132 PASS; `nest build` exit 0. Full `npm run verify:all` is enforced by the pre-push hook on this push and must pass before the push lands.
- **Manual checklist**: NOT RUN for this batch — approval is for commit + push of the verified fix, recorded at Talha direction in chat on 2026-12-28. No device/manual QA is claimed.
- **Open defects**: none blocking for R3. Known pre-existing inconsistency flagged, not changed: the employees path defines the seat limit from raw seatsPurchased (skip-when-unset) while the invite path uses plan entitlements — unification is a separate decision. Backend hardening quick bundle R4/R5/R6/R8 remains an open follow-up, not part of this batch.
- **Decision**: APPROVED
- **Conditions / notes**: Excluded from the commit: command .txt files, `backend/reset-owner-password.ts`, `backend/LOCAL-DB-SETUP.txt` (left untracked on the Mac).

## Executed checklist

| Test ID | Result | Evidence |
| --- | --- | --- |
| R3-01..06 | PASS | New seat-atomicity e2e suite 6/6 on 2026-12-28 (in this commit) |
| R3-07 | PASS | Backend unit 297/297 + full e2e 132/132 + typecheck + build exit 0 on 2026-12-28 |
| R3-08 | PASS | Pre-push hook `verify:all` + gate check on this push (hook output) |
| R3-09 | NOT RUN | Manual/device QA for this batch — not claimed |

## Sign-off

- Signature: Talha (approved commit + push in chat)
- Date: 2026-12-28

## Post-gate change rule

Any new commit invalidates this record. Re-run the affected checklist and create a new gate for the new SHA.
