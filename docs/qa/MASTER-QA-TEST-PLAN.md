# Shiftly — Master Pre-Launch QA Test Plan (Web Admin & Mobile App)

**Version:** 1.0  
**Date:** 2026-12-01  
**Branch / Baseline:** `main` (`eff7944`, Phases 1–15 + Phases A–H complete)  
**Scope:** End-to-end manual QA for **Web Admin Panel** (Platform Super Admin + Client HR Admin) and **Mobile App** (iOS & Android — Employee & Manager) prior to production launch.

---

## 0. Test Environment Setup & Test Accounts

### 0.1 Start Local Stack
Run against the **local PostgreSQL (`shiftly`)** database — do not test against production Neon.

1. **Backend (`localhost:4000`)**:
   ```bash
   cd backend && npm run start:dev
   ```
2. **Seed Demo Tenants (idempotent, local-only)**:
   ```bash
   cd backend && npx ts-node prisma/seed-demo.ts
   ```
   *(Creates **Demo Retail Co** and **Demo Logistics Co** with 12 users each, attendance, leaves, locked payroll, claims, documents, and performance cycles without touching `admin@shiftly.app`.)*
3. **Web Admin (`localhost:3001`)**:
   ```bash
   cd web-admin && npm run dev
   ```
4. **Mobile App (iOS / Android)**:
   ```bash
   npx expo start
   ```
   *(Ensure `EXPO_PUBLIC_API_BASE_URL` points to your Mac's LAN IP `http://<MAC_LAN_IP>:4000/api/v1` when testing on physical devices.)*

### 0.2 Test Accounts Reference
> Password for all demo tenant accounts below: **`Password123!`**

| Workspace | Role | Name | Email | Pre-Seeded State |
| --- | --- | --- | --- | --- |
| **Shiftly Platform** | Platform Super Admin | Shiftly Admin | `admin@shiftly.app` | Local seed password (`.env`) |
| **Demo Retail Co** (`demo-retail`) | HR Admin (Owner) | Sara Alotaibi | `admin@demo-retail.test` | Cycle in `SELF_REVIEW`, open exception, pending leaves/claims |
| **Demo Retail Co** | Manager | Khalid Alharbi | `khalid.alharbi@demo-retail.test` | Direct reports with pending approvals |
| **Demo Retail Co** | Employee 1 | Noura Alqahtani | `noura.alqahtani@demo-retail.test` | Active `SELF_REVIEW` cycle & goals |
| **Demo Retail Co** | Employee 2 | Fahad Alshammari | `fahad.alshammari@demo-retail.test` | Peer for isolation checks (`GG-09`) |
| **Demo Logistics Co** (`demo-logistics`) | HR Admin (Owner) | Mohammed Alsaud | `admin@demo-logistics.test` | Cycle in `RELEASED` state, 11 evaluated staff |
| **Demo Logistics Co** | Manager | Ali Rehman | `ali.rehman@demo-logistics.test` | Direct reports |
| **Demo Logistics Co** | Employee 1 | Imran Sheikh | `imran.sheikh@demo-logistics.test` | Released manager + final performance ratings |

### 0.3 Result Key
Mark each case as: **`[x]` PASS** · **`[!]` FAIL** (log in Section 4) · **`[-]` BLOCKED / N/A**

---

## Part 1 — Web Admin Panel QA

### 1.1 Authentication, Session & Error Handling
| ID | Scenario | Steps | Expected Result | Status |
| --- | --- | --- | --- | --- |
| **WA-AUTH-01** | Valid HR Admin login | Sign in as `admin@demo-retail.test` / `Password123!` | Lands on Overview dashboard; 0 console errors | [ ] |
| **WA-AUTH-02** | Non-enumerating error | Try wrong password, then non-existent email | Identical generic inline error (`Invalid email or password.`); no stack/host text | [ ] |
| **WA-AUTH-03** | Employee / Manager blocked | Try signing into Web Admin as `noura.alqahtani@demo-retail.test` and `khalid.alharbi@demo-retail.test` | Rejected with 403 and clear message; cannot enter admin console | [ ] |
| **WA-AUTH-04** | Backend-down friendly toast | Stop backend temporarily, click Sign In | Floating friendly toast (`service temporarily unavailable`); zero raw Prisma/DB errors | [ ] |
| **WA-AUTH-05** | Session persistence & logout | Refresh browser while logged in → click Sign Out → navigate directly to `/employees` | Refresh keeps session; Sign Out clears session and redirects to Login | [ ] |
| **WA-AUTH-06** | Forced password change | Sign in as a newly created admin/user with `mustChangePassword: true` | Intercepted by Change Password screen; protected routes blocked until updated | [ ] |

### 1.2 Platform Super Admin & Privacy Boundary (`/platform`)
| ID | Scenario | Steps | Expected Result | Status |
| --- | --- | --- | --- | --- |
| **WA-PLAT-01** | Platform workspaces list | Sign in as `admin@shiftly.app` → open **Platform Workspaces** | Shows all workspaces (name, owner, plan, seats, status); **no** client salaries or employee lists | [ ] |
| **WA-PLAT-02** | Privacy-safe client onboarding | Create new workspace (`QA Test Co`, slug `qa-test-co`, owner `owner@qa-test.test`) | Workspace + Owner created; Platform Admin gets **zero membership** in `qa-test-co` | [ ] |
| **WA-PLAT-03** | Plan / Seat cap & Suspend | Edit workspace seat cap; suspend and reactivate a test workspace | Seat cap updates; suspended workspace blocks tenant logins until reactivated | [ ] |
| **WA-PLAT-04** | Tenant Admin blocked from `/platform` | Sign in as `admin@demo-retail.test` → navigate directly to `/platform` | Access denied with clear message; no other tenants visible | [ ] |

### 1.3 Multi-Tenant Isolation (Zero Cross-Tenant Leaks)
| ID | Scenario | Steps | Expected Result | Status |
| --- | --- | --- | --- | --- |
| **WA-ISO-01** | Employees & Branches scoped | Compare Employees & Branches between `demo-retail` and `demo-logistics` | Retail sees only Riyadh/Jeddah & `DRE-*`; Logistics sees only Riyadh/Dammam & `DLG-*` | [ ] |
| **WA-ISO-02** | Leaves, Attendance & Payroll scoped | Open Leaves, Attendance, Payroll, Claims, Documents in both tenants | Zero cross-tenant records or totals in any tab | [ ] |
| **WA-ISO-03** | Performance & Audit Logs scoped | Open Performance & Audit Logs in both tenants | Retail sees `SELF_REVIEW` cycle only; Logistics sees `RELEASED` cycle only | [ ] |

### 1.4 Overview & Setup Wizard
| ID | Scenario | Steps | Expected Result | Status |
| --- | --- | --- | --- | --- |
| **WA-OVR-01** | Live KPIs & Who's Off | Open Overview in `demo-retail` | Active headcount, pending approvals, and Who's Off match real seeded data | [ ] |
| **WA-OVR-02** | Setup Wizard (new workspace) | Sign in as new owner of `qa-test-co` | Setup wizard guides initial branch/policy/employee setup cleanly without loops | [ ] |

### 1.5 Employees & Organization Lifecycle (`EmployeesView`)
| ID | Scenario | Steps | Expected Result | Status |
| --- | --- | --- | --- | --- |
| **WA-EMP-01** | Search, Filter, Paginate | Search by name/ID, filter by department/status, paginate | Server-side results accurate; no duplicate rows; filter bar does not clip at 1440px | [ ] |
| **WA-EMP-02** | Create employee + temp password | Add new employee with branch, role, manager, salary | Employee created; `TemporaryPasswordModal` displays generated temp password; toast shown | [ ] |
| **WA-EMP-03** | Edit employee profile | Edit name, phone, job title; check email/employeeId | Profile saves cleanly with toast; first/last name split correctly; email/ID immutable | [ ] |
| **WA-EMP-04** | Employment change ledger | Open **Employment Change** drawer → change salary, branch, role, or `isRemoteAllowed` with effective date | Change saved to ledger; future effective dates rejected; role change revokes active sessions | [ ] |
| **WA-EMP-05** | Deactivate & Reactivate | Deactivate a manager with pending approvals → verify warning → confirm → reactivate | Warning shows pending approval count; deactivated user hidden from Who's Off; reactivation restores access | [ ] |
| **WA-EMP-06** | Admin password reset | Trigger Reset Password on an employee | Displays new temp password modal; forces password change on next login | [ ] |

### 1.6 Branches & Geofences (`BranchesView`)
| ID | Scenario | Steps | Expected Result | Status |
| --- | --- | --- | --- | --- |
| **WA-BRN-01** | Validation toast on missing fields | Try saving a branch with empty Arabic name or missing coordinates | Clear validation error / toast shown (never fails silently) | [ ] |
| **WA-BRN-02** | Create, Edit & Delete branch | Create branch with lat/lng + radius → edit radius → delete unused branch | All CRUD actions succeed with confirmation toast and updated table | [ ] |

### 1.7 Attendance, Exceptions, Shifts & Remote Requests (`AttendanceView`)
| ID | Scenario | Steps | Expected Result | Status |
| --- | --- | --- | --- | --- |
| **WA-ATT-01** | Live Radar & Punch Drawer (`ATT-12`) | Open Attendance → click a punch row to open detail drawer | Shows punch status, GPS coords, break minutes, and **Layer 7 Attestation** badge (`VERIFIED` / `UNATTESTED` / `FLAGGED`) | [ ] |
| **WA-ATT-02** | Exceptions Review | Open Exceptions subtab → review open `OUTSIDE_OFFICE_GEOFENCE` or `UNATTESTED_PUNCH` exception → Resolve | Exception status updates to resolved with note & toast | [ ] |
| **WA-ATT-03** | Remote Work Requests | Open Remote Requests subtab → Approve / Reject pending request | Status updates immediately; approved employee can now punch remotely for that day | [ ] |
| **WA-ATT-04** | Shifts & Assignments | Create a shift and assign to an employee | Shift persists and appears in employee's schedule | [ ] |

### 1.8 Leaves & Approvals (`LeavesView`)
| ID | Scenario | Steps | Expected Result | Status |
| --- | --- | --- | --- | --- |
| **WA-LVE-01** | Two-stage approval | Approve a `PENDING_HR` leave request and reject another with reason | Status updates; leave balance ledger deducts on approval; notification queued | [ ] |
| **WA-LVE-02** | Company Holidays | View/add a company holiday | Holiday persists per workspace and affects working-day leave calculation | [ ] |

### 1.9 Payroll, WPS, Claims & Document Vault (`PayrollView`)
| ID | Scenario | Steps | Expected Result | Status |
| --- | --- | --- | --- | --- |
| **WA-PAY-01** | Locked run & Payslips | Inspect seeded locked payroll run in `demo-retail` | Totals = sum of payslips; GOSI Saudi (9.75%/11.75%) vs Non-Saudi (2% employer) and overtime adjustment accurate | [ ] |
| **WA-PAY-02** | Prepare & Lock new run | Prepare a new month payroll run → review Anomaly Guard warnings → Lock | Run transitions cleanly; payslips generated for active workspace members only | [ ] |
| **WA-PAY-03** | WPS Export | Download WPS export file for a locked run | Valid CSV downloads with matching employee/salary rows | [ ] |
| **WA-PAY-04** | Reimbursement Claims | Review pending claim → Approve / Reject; check policy limit validation | Claim updates; approved claim links to payroll run | [ ] |
| **WA-PAY-05** | Document Vault & Expiry | View employee documents (including seeded `EXPIRED` ID & `PENDING_VERIFICATION` passport) → Verify document | Expired badge clearly visible; verification updates status | [ ] |

### 1.10 Performance Management (`PerformanceView` — Phase G)
| ID | Scenario | Steps | Expected Result | Status |
| --- | --- | --- | --- | --- |
| **WA-PRF-01** | Cycle state machine | Create a test cycle in `DRAFT` → advance `SELF_REVIEW → MANAGER_REVIEW → CALIBRATION → RELEASED → CLOSED` | Forward-only transitions work; participant evaluations snapshotted at `SELF_REVIEW`; skipping stages blocked | [ ] |
| **WA-PRF-02** | HR Calibration & Audit | During `CALIBRATION`, adjust an employee's final rating and save | New final rating persists; `PERFORMANCE_EVALUATION_CALIBRATED` entry appears in Audit Logs | [ ] |
| **WA-PRF-03** | Goals / OKRs hierarchy | Create Company goal → Team goal → Individual goal linked to parent | Hierarchy renders accurately with weights and progress | [ ] |
| **WA-PRF-04** | 360 Feedback visibility | Request 360 feedback and inspect submitted feedback as HR | HR can view submitted 360 feedback; subject employee never sees raw peer text | [ ] |

### 1.11 Outbox Queue, Audit Logs, Workspaces & AI Copilot
| ID | Scenario | Steps | Expected Result | Status |
| --- | --- | --- | --- | --- |
| **WA-OPS-01** | Outbox Queue & Replay | Open Queue / Operations panel → view `DELIVERED` / `PENDING` / `DEAD` jobs → Replay a dead job (if present) | Stats match DB; tenant-scoped; Replay re-enqueues job | [ ] |
| **WA-OPS-02** | Audit Logs (`AuditLogsView`) — *Platform Super Admin only* | Sign in as `admin@shiftly.app` → open **Audit Logs** → filter by action/date/actor (confirm client HR Admins are redirected away from `/audit-logs` by design) | Shows recent mutations for Platform Admin; inaccessible to client HR Admins | [ ] |
| **WA-OPS-03** | Workspaces & Invites (`WorkspacesView`) | Check workspace settings, seat usage, pending invites, SSO empty state | Accurate seat count; clean empty state for unconfigured SSO | [ ] |
| **WA-OPS-04** | AI HR Copilot (`CopilotModal`) | Open Copilot → click quick-prompt chips (headcount, leaves, payroll) | Returns accurate, live, tenant-scoped answers | [ ] |

### 1.12 UI/UX, Theme 2 (Emerald + Sand), Dark Mode & Arabic RTL (`D-06`–`D-11`)
| ID | Scenario | Steps | Expected Result | Status |
| --- | --- | --- | --- | --- |
| **WA-UX-01** | Arabic / RTL switch | Toggle language EN → AR across Overview, Employees, Attendance, Leaves, Payroll, Performance | Full RTL mirroring; no overlapping labels, cut-off tables, or raw untranslated keys | [ ] |
| **WA-UX-02** | Light & Dark mode (Emerald + Sand) | Toggle Light ↔ Dark mode and navigate across all views | Readable contrast on all cards, modals, badges, and inputs; persists across navigation | [ ] |
| **WA-UX-03** | Zero console / network errors | Keep DevTools Console + Network open during walkthrough | Zero uncaught React errors; zero unexpected 500s | [ ] |

---

## Part 2 — Mobile Application QA (iOS & Android)

### 2.1 Authentication, Workspace & Password Flow
| ID | Scenario | Steps | Expected Result | Status |
| --- | --- | --- | --- | --- |
| **MB-AUTH-01** | Employee login | Sign in as `noura.alqahtani@demo-retail.test` / `Password123!` | Lands on Employee Dashboard; loads profile, balances, and attendance status | [ ] |
| **MB-AUTH-02** | Manager login | Sign in as `khalid.alharbi@demo-retail.test` / `Password123!` | Lands on Dashboard with **Approvals** access for direct reports | [ ] |
| **MB-AUTH-03** | Invalid credentials | Enter wrong password / unknown email | Generic error message; no crash or raw server error | [ ] |
| **MB-AUTH-04** | Forced password change | Sign in as newly created employee with temp password | Routed to `ChangePasswordScreen`; validates password strength; unlocks app after change | [ ] |
| **MB-AUTH-05** | Session persistence & Logout | Force-close app → reopen → verify logged in → tap Sign Out | Session persists via SecureStore/refresh token; Sign Out returns to Login cleanly | [ ] |

### 2.2 Dashboard & Navigation
| ID | Scenario | Steps | Expected Result | Status |
| --- | --- | --- | --- | --- |
| **MB-NAV-01** | Bottom bar & FAB layout | Navigate across all bottom tabs + center Clock-In button on small & large screens | No FAB overlap with notifications, scroll content, or bottom sheets | [ ] |
| **MB-NAV-02** | Arrange Actions & Who's Off | Open Arrange Actions modal, reorder quick actions; open Who's Off | Custom order persists; Who's Off shows only active colleagues on approved leave | [ ] |
| **MB-NAV-03** | Sidebar & Workspace modal | Open Executive Sidebar / Workspace modal | Displays correct company name, role, and branch; no unauthorized admin controls | [ ] |

### 2.3 Attendance, Geofence & Breaks (`ClockInScreen` / `AttendanceScreen`)
| ID | Scenario | Steps | Expected Result | Status |
| --- | --- | --- | --- | --- |
| **MB-ATT-01** | Office Check-In inside geofence (`ATT-10`) | On physical device inside branch geofence, tap **Clock In** | Check-in accepted, marked `OFFICE`, live workday timer starts | [ ] |
| **MB-ATT-02** | Office Check-In outside geofence | Office-only employee attempts Clock In outside branch radius | Rejected (400) with clear distance & radius message | [ ] |
| **MB-ATT-03** | Remote Check-In (standing vs per-day) | Test with `isRemoteAllowed=true` employee AND office employee with approved `RemoteWorkRequest` | Both accepted and marked `REMOTE`; unapproved office employee rejected (403) | [ ] |
| **MB-ATT-04** | Breaks & Net Working Minutes | Tap **Take Break** → wait 1–2 min → tap **End Break** → tap **Clock Out** | Break timer runs; break uses live GPS; net working minutes exclude break time | [ ] |
| **MB-ATT-05** | Auto-close break on Check-Out | Start a break, then tap **Clock Out** directly without ending break | Active break auto-closes cleanly; no orphan break state | [ ] |
| **MB-ATT-06** | Non-blocking Check-Out outside geofence | Move outside geofence (or spoof/change branch radius) and tap **Clock Out** | Check-out accepted (non-blocking) and logs `OUTSIDE_OFFICE_GEOFENCE` exception in Web Admin | [ ] |
| **MB-ATT-07** | Duplicate Check-In prevention | While already checked in, attempt a second Check-In | Blocked cleanly (no duplicate active shift) | [ ] |

### 2.4 Phase B Device Attestation & Offline Sync (Physical Device)
| ID | Scenario | Steps | Expected Result | Status |
| --- | --- | --- | --- | --- |
| **MB-B-01** | Device key enrollment & signed punch (`ATT-10`) | Enroll device on login/clock-in → perform live Clock In → inspect punch in Web Admin | Punch carries HMAC signature; Web Admin Layer 7 shows **`VERIFIED`** (`DEVICE_KEY_HMAC`) | [ ] |
| **MB-B-02** | Offline flight-mode punch & restart persistence (`ATT-11`) | Enable **Airplane Mode** → tap Clock In/Out → **force-kill** the app → reopen app → disable Airplane Mode → tap **Sync Now** | Punch queues locally, survives force-kill, syncs via `/attendance/offline-sync` (`wasOfflineSynced: true`), and disappears from local queue | [ ] |
| **MB-B-03** | Replay protection | Attempt to re-sync an already delivered punch (or verify double-tap Sync Now) | Server returns 409 / deduplicates; zero duplicate attendance records created | [ ] |

### 2.5 Leaves & Manager Approvals (`RequestTimeOffModal` / `ApprovalsScreen`)
| ID | Scenario | Steps | Expected Result | Status |
| --- | --- | --- | --- | --- |
| **MB-LVE-01** | View balances & submit leave | Open Time Off → check Annual/Sick balances → submit future Annual leave request | Request created (`PENDING_MANAGER`), appears in history with status badge | [ ] |
| **MB-LVE-02** | Overlap & half-day validation | Try submitting overlapping dates; try submitting half-day request | Overlapping dates rejected with clear message; valid half-day accepted | [ ] |
| **MB-LVE-03** | Cancel pending leave | Cancel a pending leave request | Status updates to Cancelled; balance remains intact | [ ] |
| **MB-LVE-04** | Manager approval flow | Sign in as `khalid.alharbi@demo-retail.test` → open **Approvals** → approve/reject direct report's leave & remote request | Request advances to `PENDING_HR` (for leave) or `APPROVED` (for remote); badge count drops | [ ] |

### 2.6 Performance Management (`PerformanceScreen` — Phase G)
| ID | Scenario | Steps | Expected Result | Status |
| --- | --- | --- | --- | --- |
| **MB-PRF-01** | My Goals (Demo Retail) | Sign in as `noura.alqahtani@demo-retail.test` → open **Performance** → create/update progress on an individual goal | Goal saves and reflects updated progress bar | [ ] |
| **MB-PRF-02** | Self-Review & Pre-Release Hiding (`GG-08`) | In `SELF_REVIEW` cycle, submit self-rating (1–5) + comments | Self-review saves; **no** manager or final rating fields are visible before release | [ ] |
| **MB-PRF-03** | 360 Feedback Request | Open pending 360 feedback request assigned to you → submit feedback | Submits cleanly and marks request completed | [ ] |
| **MB-PRF-04** | Released Results (Demo Logistics) | Sign in as `imran.sheikh@demo-logistics.test` → open **Performance** | Displays Self, Manager, and Final calibrated rating; **raw 360 peer feedback is NOT shown** | [ ] |
| **MB-PRF-05** | Peer Visibility Isolation (`GG-09`) | Sign in as `fahad.alshammari@demo-retail.test` → inspect Performance tabs | Zero visibility into Noura's goals, ratings, evaluations, or feedback | [ ] |

### 2.7 Self-Service Sub-Modules (`SubModuleModal`)
| ID | Scenario | Steps | Expected Result | Status |
| --- | --- | --- | --- | --- |
| **MB-ESS-01** | Payslips | Open Payslips → view seeded locked payslip | Gross, GOSI deduction, allowances, overtime, and Net match Web Admin | [ ] |
| **MB-ESS-02** | Reimbursement Claims | Submit a new claim (Medical / Petrol / Wi-Fi) with amount & note | Claim appears as pending; shows in Web Admin Claims view | [ ] |
| **MB-ESS-03** | Document Vault | Open Documents → inspect seeded ID/Passport/Contract | Shows expiry status (including expired warning) and verification state | [ ] |
| **MB-ESS-04** | Directory & PII Privacy | Open Company Directory → tap a colleague (`ColleagueDetailModal`) | Shows work profile (name, title, dept, branch, email) only — **no** salary, iqama, or personal PII | [ ] |
| **MB-ESS-05** | Notifications Center | Open Notifications → tap unread notification | Lists leave/cycle/system notifications; marks as read | [ ] |

### 2.8 Mobile UI/UX, Localization & Resilience
| ID | Scenario | Steps | Expected Result | Status |
| --- | --- | --- | --- | --- |
| **MB-UX-01** | Arabic / RTL Mode | Switch app language to Arabic → check Dashboard, Clock-In, Leaves, Performance, Directory | Proper RTL alignment, readable Arabic strings, no clipped text | [ ] |
| **MB-UX-02** | Light & Dark Mode | Switch device/app theme Light ↔ Dark across main screens | Clean contrast; no invisible text or harsh white flashes | [ ] |
| **MB-UX-03** | Network loss handling | Turn off Wi-Fi/data while navigating → trigger an action | Friendly toast / offline indicator; app does not crash or freeze | [ ] |

---

## Part 3 — Cross-Surface End-to-End Journeys (Mobile ↔ Web Admin)

Run these 5 full-loop scenarios to verify both surfaces stay in sync:

- [ ] **E2E-01 — Full Client & Employee Onboarding**
  1. Platform Admin (`admin@shiftly.app`) creates new workspace + HR Owner in Web Admin.
  2. HR Owner logs into Web Admin → completes forced password change → creates branch & new employee.
  3. New employee logs into **Mobile App** with temp password → completes forced password change → lands on Dashboard.
- [ ] **E2E-02 — Signed Punch & Exception Resolution**
  1. Employee clocks in on **Mobile** (inside geofence) → Web Admin shows `VERIFIED` (`DEVICE_KEY_HMAC`).
  2. Employee clocks out outside geofence on **Mobile** → Web Admin shows `OUTSIDE_OFFICE_GEOFENCE` exception → HR resolves it.
- [ ] **E2E-03 — Full 2-Stage Leave Approval**
  1. Employee submits Annual Leave on **Mobile**.
  2. Manager approves on **Mobile** (`ApprovalsScreen`).
  3. HR Admin approves in **Web Admin** (`LeavesView`).
  4. Employee sees `APPROVED` status, updated leave balance, and notification on **Mobile**.
- [ ] **E2E-04 — Full Performance Cycle (`GG-08`)**
  1. HR Admin creates & advances cycle to `SELF_REVIEW` in **Web Admin**.
  2. Employee submits self-review on **Mobile** (`PerformanceScreen`).
  3. HR advances to `MANAGER_REVIEW` → Manager evaluates → HR advances to `CALIBRATION`, adjusts final rating, and advances to `RELEASED`.
  4. Employee refreshes **Mobile** and sees Manager + Final calibrated rating.
- [ ] **E2E-05 — Payroll Lock → Employee Payslip**
  1. HR Admin prepares & locks a payroll run in **Web Admin**.
  2. Employee opens Payslips on **Mobile** and sees the newly locked payslip with matching net pay.

---

## Part 4 — Defect Log & QA Sign-Off

### 4.1 Defect Log
| Defect ID | Test ID | Surface (Web / iOS / Android) | Severity (P0–P3) | Summary & Repro Steps | Status |
| --- | --- | --- | --- | --- | --- |
| **DEF-001** | WA-OVR-01 / WA-ATT-01 | Web Admin | P1 | Attendance & Overview live stream showed `"undefined undefined"` (API returns `fullName`, UI read `firstName`/`lastName`). Fixed via `resolveUserDisplayName` in `web-admin/src/api/client.ts`. | FIXED |
| **DEF-002** | WA-EMP-01 / WA-PRF-01 | Web Admin | P2 | Double carets on `<select>` (`select::picker-icon`), Employees `Actions` column clipped at 1280px, Performance cycle input squished, Header breadcrumb truncated to `"P."`, Branch `Configure` overflow, raw `"BUSINESS_GROWTH"` plan enum in sidebar. | FIXED |
| **DEF-003** | WA-PAY-01 | Web Admin | P3 | Locked payroll run (`2026-10`) showed `"—"` for National ID / Iqama. Added employee fallback in `PayrollView.tsx`. | FIXED |
| **DEF-004** | MB-AUTH-01 | Mobile (Web/iOS/Android) | P1 | Stale LAN IP in `.env` (`192.168.1.6:4000`) + no `fetch` timeout caused infinite Sign In spinner. Updated `.env` to `localhost:4000/api` and added 15s `AbortController` timeout in `src/services/backendApi.ts`. | FIXED |
| **DEF-005** | MB-NAV-03 | Mobile | P1 | `AdminOrgPanelModal` (`Org Tree` & `Branches`) displayed hardcoded mock data instead of live tenant directory & branches. Wired live `/api/directory` + `/api/branches`. | FIXED |
| **DEF-006** | MB-ESS-02 / MB-ESS-03 | Mobile | P1 | `Claims` (`Transactions`) and `Documents` showed static mock data instead of `/api/claims/my` and `/api/documents/my`. Wired live endpoints + claim submission. | FIXED |
| **DEF-007** | MB-LVE-01 | Mobile | P2 | No Employee Leave History list in UI despite `/api/leaves/my-requests` being fetched. Added **My Leave Requests** section under balances in `DashboardScreen.tsx`. | FIXED |
| **DEF-008** | MB-NAV-02 | Mobile | P2 | Static mock `Upcoming Birthdays` and `Upcoming Events` cards shown on Dashboard. Removed static mock fallback and hid sections when empty. | FIXED |
| **DEF-009** | MB-UX-01 | Mobile | P3 | Arabic RTL: `<html dir>` not synced on web, `"Away"` untranslated in MS Teams pill. Fixed in `App.tsx` and `DashboardScreen.tsx`. | FIXED |
| **DEF-010** | WA-OPS-02 | Backend / Web Admin | P1 | Platform Admin `/api/audit-logs` previously filtered only to operator's active workspace. Updated `AuditLogsController` + `AuditLogsService` to return platform-wide audit events for Platform Admins. | FIXED |
| **DEF-011** | WA-PLAT-02 / WA-EMP-02 | Backend / Web Admin | P1 | Automated welcome & reset credential emails queued with full login instructions; temporary passwords masked in admin UI by default. | FIXED |
| **DEF-012** | WA-EMP-01 / WA-EMP-04 | Web Admin | P2 | Removed duplicate custom SVG chevron on `<select>` (`index.css`), silenced pre-password-change `403`s (`App.tsx`), and added direct `"Open Employment & Salary Change →"` jump link inside `EmployeeFormDrawer.tsx`. | FIXED |
| **DEF-013** | MB-ESS-02 / MB-NAV-03 | Mobile | P2 | Deduplicated `approvals` IDs in `backendApi.ts` and surfaced full claim `description` on mobile claim cards. | FIXED |

### 4.2 Pre-Launch QA Sign-Off
| Surface | Tester | Device / Browser | Date | Result |
| --- | --- | --- | --- | --- |
| Web Admin (Desktop EN/AR, Light/Dark) | | | | PENDING |
| Mobile App — iOS (Physical Device) | | | | PENDING |
| Mobile App — Android (Physical Device) | | | | PENDING |
| Cross-Surface E2E Journeys (E2E-01…05) | | | | PENDING |
