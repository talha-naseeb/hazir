# Gate — CI flake fix 2027-01-02

- **Commit**: b2c256a315e5a3d6618275c7d0643466f89eb04e
- **Decision**: APPROVED

Verify workflow failed on development 2027-01-01 (7d9b55c) and 2027-01-02
while the identical SHA passed on main — flaky web-admin uiStateGuards test
asserting async SSO/members fetch results after fixed microtask counts.
Fixed with waitForText polling. Local: web-admin 136/136 x4 incl. CPU load,
backend unit 402/402, e2e 165/165 fresh DB + TZ=UTC. Manual QA: NOT RUN
(test-only change).
