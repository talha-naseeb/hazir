# Gate: performance form alignment 2026-12-31

- **Commit**: 748d0caec10b9169e421428873cc0c5dc69963a7
- **Decision**: APPROVED

Talha flagged Performance Add-goal row misalignment. Root cause: items-end only at lg/xl so buttons floated/stretched below that, auto columns cramped Level and let Title balloon, and sm (32px) buttons sat beside 38px inputs elsewhere. Fix: shared exact 38px input/select/button-md height, items-end at all widths, fixed sensible columns (Title 684->448px at 1440), sm->md beside inputs in payroll/employees-checklist/audit/SSO-mapping. Measured all controls h=38 same bottom at 1440/900, light+dark, TEAM level single row. Web-admin tests 97/97, typecheck+build green. Screenshots ~/workspace/your_files/hazir-perf-alignment/. Manual QA: NOT RUN by Talha yet.
