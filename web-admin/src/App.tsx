import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Sidebar, AdminTab } from './components/Sidebar';
import { Header } from './components/Header';
import { AdminLoginScreen } from './components/AdminLoginScreen';
import { ChangePasswordScreen } from './components/ChangePasswordScreen';
import { InviteAcceptScreen } from './components/InviteAcceptScreen';
import { StateNotice } from './components/ui/StateNotice';
import { useToast } from './components/ui/ToastProvider';
import { RouteErrorBoundary } from './components/ui/RouteErrorBoundary';
import { Button } from './components/ui/Button';
import {
  clearAdminSession,
  getStoredAdminSession,
  PASSWORD_CHANGE_REQUIRED_EVENT,
  SESSION_EXPIRED_EVENT,
  storeAdminSession,
} from './api/adminSession';
import { fetchCurrentWorkspace } from './api/workspacesApi';
import { evaluateCompanyProfileCompletion } from './utils/companyProfile';
import {
  ApiError,
  decideLeave,
  deleteBranch,
  downloadWps,
  fetchAdminAttendance,
  fetchAdminAttendanceTrend,
  fetchAdminBranches,
  fetchAdminEmployees,
  fetchAdminLeaves,
  fetchAdminPayrollSummary,
  logoutAdminApi,
  PayrollSummary,
  saveBranch,
  UserSession,
} from './api/client';
import {
  AdminBranch,
  AdminEmployee,
  AdminLeaveItem,
  LivePunchLog,
} from './data/mockAdminData';
import { LOGIN_PATH, pathForTab, tabFromPath } from './router';

const THEME_STORAGE_KEY = 'macqhr:admin:theme';
const LANG_STORAGE_KEY = 'macqhr:admin:lang';

const OverviewView = lazy(() =>
  import('./components/OverviewView').then((m) => ({ default: m.OverviewView })),
);
const AttendanceView = lazy(() =>
  import('./components/AttendanceView').then((m) => ({ default: m.AttendanceView })),
);
const BranchesView = lazy(() =>
  import('./components/BranchesView').then((m) => ({ default: m.BranchesView })),
);
const LeavesView = lazy(() =>
  import('./components/LeavesView').then((m) => ({ default: m.LeavesView })),
);
const EmployeesView = lazy(() =>
  import('./components/EmployeesView').then((m) => ({ default: m.EmployeesView })),
);
const PayrollView = lazy(() =>
  import('./components/PayrollView').then((m) => ({ default: m.PayrollView })),
);
const AuditLogsView = lazy(() =>
  import('./components/AuditLogsView').then((m) => ({ default: m.AuditLogsView })),
);
const WorkspacesView = lazy(() =>
  import('./components/WorkspacesView').then((m) => ({ default: m.WorkspacesView })),
);
const PlatformWorkspacesView = lazy(() =>
  import('./components/PlatformWorkspacesView').then((m) => ({
    default: m.PlatformWorkspacesView,
  })),
);
const PerformanceView = lazy(() =>
  import('./components/PerformanceView').then((m) => ({ default: m.PerformanceView })),
);

export const App: React.FC = () => {
  const toast = useToast();
  const [inviteToken, setInviteToken] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const raw = new URLSearchParams(window.location.search).get('invite')?.trim();
    return raw ? raw : null;
  });
  const [currentTab, setCurrentTab] = useState<AdminTab>(() => {
    if (typeof window === 'undefined') return 'overview';
    return tabFromPath(window.location.pathname);
  });
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
    } catch {
      return false;
    }
  });
  const [isArabic, setIsArabic] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(LANG_STORAGE_KEY) === 'ar';
    } catch {
      return false;
    }
  });
  const [session, setSession] = useState<UserSession | null>(() => {
    if (
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('resetToken')
    ) {
      clearAdminSession();
      return null;
    }
    return getStoredAdminSession();
  });
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState<string | null>(null);
  const [passwordChangeRequired, setPasswordChangeRequired] = useState(false);
  const [accessKeySeen, setAccessKeySeen] = useState<string | null>(null);
  const hasMountedThemeRef = useRef(false);
  const themeTransitioningRef = useRef(false);
  const suppressThemeCrossfadeRef = useRef(false);

  // Route-scoped cached slices (loaded lazily only when the active route needs them)
  const [employees, setEmployees] = useState<AdminEmployee[] | null>(null);
  const [branches, setBranches] = useState<AdminBranch[] | null>(null);
  const [leaves, setLeaves] = useState<AdminLeaveItem[] | null>(null);
  const [attendance, setAttendance] = useState<LivePunchLog[] | null>(null);
  const [attendanceTrend, setAttendanceTrend] = useState<LivePunchLog[] | null>(null);
  const [payroll, setPayroll] = useState<PayrollSummary | null>(null);

  const [routeLoading, setRouteLoading] = useState(false);
  const [exportingWps, setExportingWps] = useState(false);
  const exportingWpsRef = useRef(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedPunch, setSelectedPunch] = useState<LivePunchLog | null>(null);

  const workspaceSlug = session?.workspace?.slug;

  const navigateTab = useCallback(
    (tab: AdminTab) => {
      setCurrentTab(tab);
      if (typeof window !== 'undefined') {
        const targetPath = pathForTab(tab, workspaceSlug);
        if (window.location.pathname !== targetPath) {
          window.history.pushState({ tab }, '', targetPath);
        }
      }
    },
    [workspaceSlug],
  );

  // Route access guard, resolved during render — before any view mounts.
  // The 'platform' and 'logs' views are operator-only (audit logs became
  // platform-owner-only on 2026-12-01): when the session changes (sign-in
  // or a restored session) and the restored/requested tab is an
  // operator-only tab for a non-operator, fall back to the dashboard
  // immediately. Adjusting state during render re-renders before anything
  // commits, so the guarded view never renders, its API calls never fire,
  // and no error is shown — the user simply lands on the dashboard as if
  // the route was never requested. A platform admin is untouched.
  const onOperatorOnlyTab = currentTab === 'platform' || currentTab === 'logs';
  const accessKey = session
    ? `${session.user.id}:${session.user.isPlatformAdmin === true}:${onOperatorOnlyTab}`
    : null;
  if (accessKey !== accessKeySeen) {
    setAccessKeySeen(accessKey);
    if (session && onOperatorOnlyTab && session.user.isPlatformAdmin !== true) {
      setCurrentTab('overview');
      if (typeof window !== 'undefined') {
        const targetPath = pathForTab('overview', workspaceSlug);
        if (window.location.pathname !== targetPath) {
          window.history.replaceState({ tab: 'overview' }, '', targetPath);
        }
      }
    }
  }

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (inviteToken) return;
    if (!session) {
      const isLoginRoute =
        window.location.pathname === '/' || window.location.pathname === LOGIN_PATH;
      if (!isLoginRoute) {
        const loginCanonical = LOGIN_PATH + window.location.search;
        window.history.replaceState({ tab: 'login' }, '', loginCanonical);
      }
      return;
    }
    // Normalize "/" or "/workspace/login" to "/:slug/dashboard"
    const resolved: AdminTab = tabFromPath(window.location.pathname);
    setCurrentTab(resolved);
    const canonical = pathForTab(resolved, workspaceSlug) + window.location.search;
    if (window.location.pathname + window.location.search !== canonical) {
      window.history.replaceState({ tab: resolved }, '', canonical);
    }
    const onPopState = () => {
      setCurrentTab(tabFromPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [session, workspaceSlug, inviteToken]);

  useEffect(() => {
    const rootEl = document.documentElement;
    let timer: number | undefined;

    if (!hasMountedThemeRef.current) {
      hasMountedThemeRef.current = true;
    } else if (suppressThemeCrossfadeRef.current) {
      // Circular view-transition reveal is handling this switch.
      suppressThemeCrossfadeRef.current = false;
    } else {
      rootEl.classList.add('theme-transitioning');
      timer = window.setTimeout(() => {
        rootEl.classList.remove('theme-transitioning');
      }, 240);
    }

    rootEl.classList.toggle('dark', isDark);
    document.body.classList.toggle('dark', isDark);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }

    return () => {
      if (timer !== undefined) {
        window.clearTimeout(timer);
      }
      rootEl.classList.remove('theme-transitioning');
    };
  }, [isDark]);


  // Premium circular "torch flash" theme reveal (View Transitions API),
  // direction-aware: switching to dark spreads the new theme out from the
  // toggle icon as an expanding circle; switching back to light contracts
  // the dark theme back into the icon, revealing light underneath. Falls
  // back to the plain crossfade switch when the API is unavailable or the
  // user prefers reduced motion.
  const handleToggleTheme = useCallback((event: React.MouseEvent<HTMLElement>) => {
    if (themeTransitioningRef.current) return;

    type ViewTransitionLike = { ready: Promise<void>; finished: Promise<void> };
    const startViewTransition = (
      document as Document & {
        startViewTransition?: (update: () => void) => ViewTransitionLike;
      }
    ).startViewTransition;
    const prefersReducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;

    if (prefersReducedMotion || typeof startViewTransition !== 'function') {
      setIsDark((d) => !d);
      return;
    }

    const rect = event.currentTarget.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const endRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    );

    const nextDark = !document.documentElement.classList.contains('dark');
    themeTransitioningRef.current = true;
    // theme-vt-active suppresses every CSS colour transition for the
    // duration (see index.css) so the snapshot and the live page beneath
    // it show the settled theme — otherwise elements caught mid-crossfade
    // in the snapshot jump to their settled colours when the transition
    // tears down, which reads as a screen flash. The --vt-x/--vt-y vars
    // give the incoming snapshot its initial 0-radius clip so there is no
    // unclipped frame before the WAAPI animation starts.
    document.documentElement.style.setProperty('--vt-x', `${x}px`);
    document.documentElement.style.setProperty('--vt-y', `${y}px`);
    document.documentElement.classList.add('theme-vt-active');
    if (!nextDark) {
      // Contracting back to light: the old (dark) snapshot must sit on top
      // so it can shrink into the icon over the incoming light theme.
      document.documentElement.classList.add('theme-vt-contract');
    }
    const transition = startViewTransition.call(document, () => {
      // The .dark class normally lands in the effect below (after paint),
      // which is too late for the transition snapshot — apply it
      // synchronously here; the effect then re-applies it idempotently.
      // Suppress the 220ms colour crossfade so the snapshot and the live
      // page show the settled theme, not a mid-crossfade blend.
      suppressThemeCrossfadeRef.current = true;
      flushSync(() => setIsDark(nextDark));
      document.documentElement.classList.toggle('dark', nextDark);
      document.body.classList.toggle('dark', nextDark);
    });

    transition.ready
      .then(() => {
        document.documentElement.animate(
          {
            clipPath: nextDark
              ? [
                  `circle(0px at ${x}px ${y}px)`,
                  `circle(${endRadius}px at ${x}px ${y}px)`,
                ]
              : [
                  `circle(${endRadius}px at ${x}px ${y}px)`,
                  `circle(0px at ${x}px ${y}px)`,
                ],
          },
          {
            duration: 600,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            // Hold the final clip until teardown — with fill:none the
            // contracting (dark) snapshot would un-clip to full-screen
            // for a frame at animation end: a flash.
            fill: 'both',
            pseudoElement: nextDark
              ? '::view-transition-new(root)'
              : '::view-transition-old(root)',
          } as KeyframeAnimationOptions,
        );
      })
      .catch(() => {
        // Transition skipped (e.g. tab hidden) — theme already switched.
      });
    transition.finished
      .catch(() => undefined)
      .finally(() => {
        themeTransitioningRef.current = false;
        document.documentElement.classList.remove(
          'theme-vt-contract',
          'theme-vt-active',
        );
        document.documentElement.style.removeProperty('--vt-x');
        document.documentElement.style.removeProperty('--vt-y');
      });
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('dir', isArabic ? 'rtl' : 'ltr');
    document.documentElement.setAttribute('lang', isArabic ? 'ar' : 'en');
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, isArabic ? 'ar' : 'en');
    } catch {
      // ignore storage errors
    }
  }, [isArabic]);

  useEffect(() => {
    if (!isMobileDrawerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsMobileDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMobileDrawerOpen]);

  const cacheRef = useRef({
    employees: false,
    branches: false,
    leaves: false,
    attendance: false,
    attendanceTrend: false,
    payroll: false,
  });
  const sessionEpochRef = useRef(0);
  const routeLoadSeqRef = useRef(0);

  const resetRouteCache = useCallback(() => {
    sessionEpochRef.current += 1;
    routeLoadSeqRef.current += 1;
    setRouteLoading(false);
    cacheRef.current = {
      employees: false,
      branches: false,
      leaves: false,
      attendance: false,
      attendanceTrend: false,
      payroll: false,
    };
  }, []);

  const loadRouteData = useCallback(
    async (tab: AdminTab, force = false) => {
      if (!session || session.user.mustChangePassword) return;

      const epoch = sessionEpochRef.current;
      const seq = ++routeLoadSeqRef.current;
      setLoadError(null);

      // /logs, /workspaces, /platform and /performance manage their own requests inside their views
      if (tab === 'logs' || tab === 'workspaces' || tab === 'platform' || tab === 'performance') {
        setRouteLoading(false);
        return;
      }

      const tasks: Promise<void>[] = [];
      const c = cacheRef.current;

      if (tab === 'overview') {
        if (force || !c.employees)
          tasks.push(
            fetchAdminEmployees().then((v) => {
              if (sessionEpochRef.current !== epoch) return;
              c.employees = true;
              setEmployees(v);
            }),
          );
        if (force || !c.branches)
          tasks.push(
            fetchAdminBranches().then((v) => {
              if (sessionEpochRef.current !== epoch) return;
              c.branches = true;
              setBranches(v);
            }),
          );
        if (force || !c.leaves)
          tasks.push(
            fetchAdminLeaves().then((v) => {
              if (sessionEpochRef.current !== epoch) return;
              c.leaves = true;
              setLeaves(v);
            }),
          );
        if (force || !c.attendance)
          tasks.push(
            fetchAdminAttendance().then((v) => {
              if (sessionEpochRef.current !== epoch) return;
              c.attendance = true;
              setAttendance(v);
            }),
          );
        if (force || !c.attendanceTrend)
          tasks.push(
            fetchAdminAttendanceTrend().then((v) => {
              if (sessionEpochRef.current !== epoch) return;
              c.attendanceTrend = true;
              setAttendanceTrend(v);
            }),
          );
        if (force || !c.payroll)
          tasks.push(
            fetchAdminPayrollSummary().then((v) => {
              if (sessionEpochRef.current !== epoch) return;
              c.payroll = true;
              setPayroll(v);
            }),
          );
      } else if (tab === 'attendance') {
        if (force || !c.attendance)
          tasks.push(
            fetchAdminAttendance().then((v) => {
              if (sessionEpochRef.current !== epoch) return;
              c.attendance = true;
              setAttendance(v);
            }),
          );
      } else if (tab === 'branches') {
        if (force || !c.branches)
          tasks.push(
            fetchAdminBranches().then((v) => {
              if (sessionEpochRef.current !== epoch) return;
              c.branches = true;
              setBranches(v);
            }),
          );
      } else if (tab === 'leaves') {
        if (force || !c.leaves)
          tasks.push(
            fetchAdminLeaves().then((v) => {
              if (sessionEpochRef.current !== epoch) return;
              c.leaves = true;
              setLeaves(v);
            }),
          );
      } else if (tab === 'employees') {
        if (force || !c.branches)
          tasks.push(
            fetchAdminBranches().then((v) => {
              if (sessionEpochRef.current !== epoch) return;
              c.branches = true;
              setBranches(v);
            }),
          );
        if (force || !c.employees)
          tasks.push(
            fetchAdminEmployees().then((v) => {
              if (sessionEpochRef.current !== epoch) return;
              c.employees = true;
              setEmployees(v);
            }),
          );
      } else if (tab === 'payroll') {
        if (force || !c.employees)
          tasks.push(
            fetchAdminEmployees().then((v) => {
              if (sessionEpochRef.current !== epoch) return;
              c.employees = true;
              setEmployees(v);
            }),
          );
        if (force || !c.payroll)
          tasks.push(
            fetchAdminPayrollSummary().then((v) => {
              if (sessionEpochRef.current !== epoch) return;
              c.payroll = true;
              setPayroll(v);
            }),
          );
      }

      if (tasks.length === 0) {
        setRouteLoading(false);
        return;
      }

      setRouteLoading(true);
      try {
        await Promise.all(tasks);
      } catch (error) {
        if (sessionEpochRef.current !== epoch || routeLoadSeqRef.current !== seq) return;
        setLoadError(
          error instanceof ApiError
            ? error.message
            : 'Unable to load administration data for this route.',
        );
      } finally {
        if (sessionEpochRef.current === epoch && routeLoadSeqRef.current === seq) {
          setRouteLoading(false);
        }
      }
    },
    [session],
  );

  useEffect(() => {
    void loadRouteData(currentTab, false);
  }, [currentTab, loadRouteData]);

  useEffect(() => {
    const handleSessionExpired = () => {
      resetRouteCache();
      setLoadError(null);
      setSession(null);
      setEmployees(null);
      setBranches(null);
      setLeaves(null);
      setAttendance(null);
      setPayroll(null);
      setSelectedPunch(null);
      if (typeof window === 'undefined' || !new URLSearchParams(window.location.search).get('invite')) {
        setCurrentTab('overview');
      }
      setSessionExpiredNotice(
        isArabic
          ? 'انتهت صلاحية جلسة العمل الخاصة بك. يرجى إعادة تسجيل الدخول للمتابعة.'
          : 'Your administrative session has expired. Please sign in again to continue.',
      );
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
    return () =>
      window.removeEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
  }, [isArabic, resetRouteCache]);

  // Defensive route to the change-password screen: any API response that
  // comes back PASSWORD_CHANGE_REQUIRED (e.g. a session stored before the
  // login response carried the flag) sends the user to the gate screen
  // instead of bouncing them to login.
  useEffect(() => {
    const handlePasswordChangeRequired = () => setPasswordChangeRequired(true);
    window.addEventListener(
      PASSWORD_CHANGE_REQUIRED_EVENT,
      handlePasswordChangeRequired,
    );
    return () =>
      window.removeEventListener(
        PASSWORD_CHANGE_REQUIRED_EVENT,
        handlePasswordChangeRequired,
      );
  }, []);

  const handleLogout = () => {
    const activeToken = session?.token ?? getStoredAdminSession()?.token;
    clearAdminSession();
    void logoutAdminApi(activeToken);
    resetRouteCache();
    setLoadError(null);
    setSessionExpiredNotice(null);
    setSession(null);
    setEmployees(null);
    setBranches(null);
    setLeaves(null);
    setAttendance(null);
    setPayroll(null);
    setSelectedPunch(null);
    if (typeof window === 'undefined' || !new URLSearchParams(window.location.search).get('invite')) {
      setCurrentTab('overview');
    }
    toast.success(isArabic ? 'تم تسجيل الخروج بنجاح.' : 'Signed out.');
  };

  const handleExportWps = async (month?: string) => {
    if (exportingWpsRef.current) return;
    exportingWpsRef.current = true;
    setExportingWps(true);
    const epoch = sessionEpochRef.current;
    try {
      await downloadWps(month);
      if (sessionEpochRef.current !== epoch) return;
      toast.success(
        isArabic ? 'تم تنزيل ملف حماية الأجور (WPS).' : 'Mudad WPS file downloaded.',
      );
    } catch (error) {
      if (sessionEpochRef.current !== epoch) return;
      const msg = error instanceof ApiError ? error.message : 'Unable to download the WPS file.';
      setLoadError(msg);
      toast.error(msg);
    } finally {
      exportingWpsRef.current = false;
      setExportingWps(false);
    }
  };

  const handleExitInvite = (goToLogin = false) => {
    setInviteToken(null);
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      params.delete('invite');
      const query = params.toString();
      const targetPath = goToLogin
        ? LOGIN_PATH
        : session
          ? pathForTab('workspaces', workspaceSlug)
          : LOGIN_PATH;
      window.history.replaceState({}, '', query ? `${targetPath}?${query}` : targetPath);
    }
    if (session && !goToLogin) {
      setCurrentTab('workspaces');
    }
  };

  const handleSignOutAndStayOnInvite = () => {
    const activeToken = session?.token ?? getStoredAdminSession()?.token;
    clearAdminSession();
    void logoutAdminApi(activeToken);
    resetRouteCache();
    setLoadError(null);
    setSessionExpiredNotice(null);
    setSession(null);
    setEmployees(null);
    setBranches(null);
    setLeaves(null);
    setAttendance(null);
    setPayroll(null);
    setSelectedPunch(null);
  };

  // Hydrate full company profile fields once per workspace session so the
  // persistent completion banner reflects live server values even if the user
  // signed in before profile fields were added to the session object.
  const syncedWorkspaceProfileRef = useRef<string | null>(null);
  useEffect(() => {
    const wsId = session?.workspace?.id;
    if (
      !wsId ||
      session?.user.isPlatformAdmin === true ||
      session?.workspace?.type !== 'BUSINESS'
    ) {
      return;
    }
    if (syncedWorkspaceProfileRef.current === wsId) return;
    syncedWorkspaceProfileRef.current = wsId;
    let active = true;
    Promise.resolve()
      .then(() => fetchCurrentWorkspace())
      .then((cur) => {
        if (!active || !cur?.workspace) return;
        setSession((prev) => {
          if (!prev || prev.workspace?.id !== cur.workspace.id) return prev;
          const merged: UserSession = {
            ...prev,
            workspace: {
              ...prev.workspace,
              name: cur.workspace.name,
              nameAr: cur.workspace.nameAr ?? null,
              logoUrl: cur.workspace.logoUrl ?? null,
              industry: cur.workspace.industry ?? null,
              crNumber: cur.workspace.crNumber ?? null,
              vatNumber: cur.workspace.vatNumber ?? null,
              contactEmail: cur.workspace.contactEmail ?? null,
              phone: cur.workspace.phone ?? null,
              website: cur.workspace.website ?? null,
              address: cur.workspace.address ?? null,
              trial: cur.workspace.trial ?? prev.workspace.trial,
            },
          };
          storeAdminSession(merged);
          return merged;
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [session?.workspace?.id, session?.workspace?.type, session?.user.isPlatformAdmin]);

  // Dedicated public onboarding route whenever ?invite=<token> is present.
  // Renders cleanly for unauthenticated employees without exposing Admin Login
  // or "Create a workspace", and warns logged-in admins if the invite is for someone else.
  if (inviteToken) {
    return (
      <InviteAcceptScreen
        token={inviteToken}
        currentSession={session}
        onExitInvite={handleExitInvite}
        onSignOutAndStay={handleSignOutAndStayOnInvite}
        isDark={isDark}
        onToggleTheme={handleToggleTheme}
        isArabic={isArabic}
        onToggleLanguage={() => setIsArabic((a) => !a)}
      />
    );
  }

  if (!session) {
    return (
      <AdminLoginScreen
        onAuthenticated={(newSession) => {
          setSessionExpiredNotice(null);
          setSession(newSession);
        }}
        isDark={isDark}
        onToggleTheme={handleToggleTheme}
        isArabic={isArabic}
        onToggleLanguage={() => setIsArabic((a) => !a)}
        sessionExpiredNotice={sessionExpiredNotice}
      />
    );
  }

  // Forced password-change gate: the user IS authenticated, but the account
  // still carries a temporary password. Nothing of the main app renders
  // until the password is replaced — the backend enforces the same rule
  // (403 PASSWORD_CHANGE_REQUIRED on every other endpoint).
  if (session.user.mustChangePassword || passwordChangeRequired) {
    return (
      <ChangePasswordScreen
        session={session}
        onPasswordChanged={(newSession) => {
          setPasswordChangeRequired(false);
          setSessionExpiredNotice(null);
          setSession(newSession);
        }}
        onSignOut={handleLogout}
        isDark={isDark}
        onToggleTheme={handleToggleTheme}
        isArabic={isArabic}
        onToggleLanguage={() => setIsArabic((a) => !a)}
      />
    );
  }

  const isPlatformAdmin = session.user.isPlatformAdmin === true;
  const profileCompletion = evaluateCompanyProfileCompletion(session.workspace);
  const showProfileCompletionBanner =
    !isPlatformAdmin &&
    session.workspace?.type === 'BUSINESS' &&
    !profileCompletion.isComplete;

  const pendingLeavesCount = leaves
    ? leaves.filter(
        (leave) =>
          leave.status === 'PENDING' ||
          leave.status === 'PENDING_MANAGER' ||
          leave.status === 'PENDING_HR',
      ).length
    : undefined;

  const routeFallback = (
    <div
      className="space-y-5 motion-safe:animate-pulse"
      aria-busy="true"
      aria-label={isArabic ? 'جاري تحميل بيانات القسم' : `Loading ${currentTab} view`}
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <div className="h-7 w-48 rounded-lg bg-surface-subtle" />
          <div className="h-4 w-72 max-w-full rounded-lg bg-surface-subtle" />
        </div>
        <div className="h-9 w-32 rounded-xl bg-surface-subtle" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((slot) => (
          <div
            key={slot}
            className="rounded-xl border border-line bg-surface-card p-5 shadow-card space-y-3"
          >
            <div className="h-3.5 w-24 rounded bg-surface-subtle" />
            <div className="h-7 w-20 rounded bg-surface-subtle" />
            <div className="h-3 w-32 rounded bg-surface-subtle" />
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-line bg-surface-card p-5 shadow-card space-y-3">
        <div className="h-5 w-44 rounded bg-surface-subtle" />
        <div className="h-48 w-full rounded-xl bg-surface-subtle/70" />
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-surface-canvas text-ink-primary flex">
      <div className="hidden md:block">
        <Sidebar
          currentTab={currentTab}
          onSelectTab={navigateTab}
          isCollapsed={isCollapsed}
          onToggleCollapse={() => setIsCollapsed(!isCollapsed)}
          session={session}
          isArabic={isArabic}
          onLogout={handleLogout}
          pendingLeavesCount={pendingLeavesCount}
        />
      </div>

      {isMobileDrawerOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden bg-black/70 backdrop-blur-sm flex"
          role="dialog"
          aria-modal="true"
          aria-label={isArabic ? 'قائمة التنقل' : 'Navigation menu'}
        >
          <Sidebar
            currentTab={currentTab}
            onSelectTab={(tab) => {
              navigateTab(tab);
              setIsMobileDrawerOpen(false);
            }}
            isCollapsed={false}
            onToggleCollapse={() => {}}
            session={session}
            isArabic={isArabic}
            onLogout={handleLogout}
            isMobile
            onCloseMobile={() => setIsMobileDrawerOpen(false)}
            pendingLeavesCount={pendingLeavesCount}
          />
          <div
            className="flex-1"
            onClick={() => setIsMobileDrawerOpen(false)}
            aria-hidden="true"
          />
        </div>
      )}

      <div
        className={`flex-1 flex flex-col min-w-0 transition-all duration-300 ${
          isCollapsed ? 'md:ms-20' : 'md:ms-64'
        }`}
      >
        <Header
          currentTab={currentTab}
          onSelectTab={navigateTab}
          isDark={isDark}
          onToggleTheme={handleToggleTheme}
          isArabic={isArabic}
          onToggleLanguage={() => setIsArabic(!isArabic)}
          onToggleMobileDrawer={() => setIsMobileDrawerOpen(true)}
          session={session}
          onLogout={handleLogout}
          pendingLeavesCount={pendingLeavesCount}
        />

        {session.workspace?.trial &&
          (session.workspace.trial.isTrial || session.workspace.trial.isExpired) && (
            <div
              role="status"
              className={
                session.workspace.trial.isExpired
                  ? 'border-b border-rose-300/70 bg-rose-50 dark:border-rose-500/30 dark:bg-rose-500/10 px-4 sm:px-6 py-2.5 text-xs text-rose-900 dark:text-rose-200 flex flex-wrap items-center justify-between gap-2'
                  : 'border-b border-amber-300/70 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10 px-4 sm:px-6 py-2.5 text-xs text-amber-950 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2'
              }
            >
              <span className="font-medium">
                {session.workspace.trial.isExpired
                  ? isArabic
                    ? 'انتهت الفترة التجريبية المجانية — الحساب في وضع القراءة فقط. تواصل مع دعم حاضر لتفعيل الاشتراك.'
                    : 'Your free trial has expired — workspace is in read-only mode. Contact Hazir support to activate your plan.'
                  : isArabic
                    ? `الفترة التجريبية المجانية · متبقي ${session.workspace.trial.daysRemaining ?? 0} يوم`
                    : `Free Trial · ${session.workspace.trial.daysRemaining ?? 0} ${
                        session.workspace.trial.daysRemaining === 1 ? 'day' : 'days'
                      } remaining`}
              </span>
              {session.workspace.trial.endsAt && (
                <span className="text-[11px] opacity-80 tabular-nums">
                  {isArabic ? 'تنتهي في: ' : 'Ends: '}
                  {session.workspace.trial.endsAt.slice(0, 10)}
                </span>
              )}
            </div>
          )}

        {showProfileCompletionBanner && (
          <div
            role="status"
            className="border-b border-sky-300/60 bg-sky-50/90 dark:border-sky-500/25 dark:bg-sky-500/10 px-4 sm:px-6 py-2 text-xs text-sky-950 dark:text-sky-100 flex items-center justify-between gap-3"
          >
            <span className="font-medium">
              {isArabic ? 'أكمل ملف شركتك' : 'Complete your company profile'}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => navigateTab('workspaces')}
              className="shrink-0"
            >
              {isArabic ? 'إكمال الملف' : 'Complete Profile'}
            </Button>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {loadError && (
            <StateNotice
              tone="error"
              className="mb-4"
              action={
                <Button
                  variant="danger"
                  size="sm"
                  loading={routeLoading}
                  onClick={() => void loadRouteData(currentTab, true)}
                >
                  {isArabic ? 'إعادة المحاولة' : 'Retry'}
                </Button>
              }
            >
              {loadError}
            </StateNotice>
          )}

          <RouteErrorBoundary resetKey={currentTab} isArabic={isArabic}>
            <Suspense fallback={routeFallback}>
            {currentTab === 'overview' &&
              (employees && branches && leaves && attendance && payroll ? (
                <OverviewView
                  onNavigate={navigateTab}
                  onSelectPunch={(punch) => {
                    setSelectedPunch(punch);
                    navigateTab('attendance');
                  }}
                  onExportWps={() => void handleExportWps()}
                  exportingWps={exportingWps}
                  isArabic={isArabic}
                  employees={employees}
                  branches={branches}
                  leaves={leaves}
                  attendance={attendance}
                  attendanceTrend={attendanceTrend ?? []}
                  payroll={payroll}
                />
              ) : (
                routeFallback
              ))}

            {currentTab === 'attendance' &&
              (attendance ? (
                <AttendanceView
                  selectedPunch={selectedPunch}
                  onCloseInspection={() => setSelectedPunch(null)}
                  onSelectPunch={setSelectedPunch}
                  isArabic={isArabic}
                  attendance={attendance}
                />
              ) : (
                routeFallback
              ))}

            {currentTab === 'branches' &&
              (branches ? (
                <BranchesView
                  isArabic={isArabic}
                  branches={branches}
                  onSave={async (branch, id) => {
                    const epoch = sessionEpochRef.current;
                    await saveBranch(branch, id);
                    if (sessionEpochRef.current !== epoch) return;
                    const updatedBranches = await fetchAdminBranches();
                    if (sessionEpochRef.current !== epoch) return;
                    setBranches(updatedBranches);
                  }}
                  onDelete={async (id) => {
                    const epoch = sessionEpochRef.current;
                    await deleteBranch(id);
                    if (sessionEpochRef.current !== epoch) return;
                    const [updatedBranches, updatedEmployees] = await Promise.all([
                      fetchAdminBranches(),
                      employees ? fetchAdminEmployees() : Promise.resolve(null),
                    ]);
                    if (sessionEpochRef.current !== epoch) return;
                    setBranches(updatedBranches);
                    if (updatedEmployees) setEmployees(updatedEmployees);
                  }}
                />
              ) : (
                routeFallback
              ))}

            {currentTab === 'leaves' &&
              (leaves ? (
                <LeavesView
                  isArabic={isArabic}
                  requests={leaves}
                  onDecision={async (id, decision, comments, isHrOverride) => {
                    const epoch = sessionEpochRef.current;
                    await decideLeave(id, decision, comments, isHrOverride);
                    if (sessionEpochRef.current !== epoch) return;
                    const updatedLeaves = await fetchAdminLeaves();
                    if (sessionEpochRef.current !== epoch) return;
                    setLeaves(updatedLeaves);
                  }}
                />
              ) : (
                routeFallback
              ))}

            {currentTab === 'employees' && (
              <EmployeesView
                isArabic={isArabic}
                branches={branches ?? []}
                managers={(employees ?? []).filter((employee) => employee.role === 'MANAGER')}
                onChanged={async () => {
                  const epoch = sessionEpochRef.current;
                  const [updatedEmployees, updatedPayroll] = await Promise.all([
                    fetchAdminEmployees(),
                    payroll ? fetchAdminPayrollSummary() : Promise.resolve(null),
                  ]);
                  if (sessionEpochRef.current !== epoch) return;
                  setEmployees(updatedEmployees);
                  if (updatedPayroll) setPayroll(updatedPayroll);
                }}
              />
            )}

            {currentTab === 'payroll' &&
              (employees && payroll ? (
                <PayrollView
                  onExportWps={(month) => void handleExportWps(month)}
                  exportingWps={exportingWps}
                  isArabic={isArabic}
                  employees={employees}
                  payroll={payroll}
                />
              ) : (
                routeFallback
              ))}

            {currentTab === 'workspaces' && (
              <WorkspacesView
                isArabic={isArabic}
                session={session}
                onSessionChanged={(nextSession) => {
                  resetRouteCache();
                  setLoadError(null);
                  setSession(nextSession);
                  setEmployees(null);
                  setBranches(null);
                  setLeaves(null);
                  setAttendance(null);
                  setPayroll(null);
                  setSelectedPunch(null);
                }}
              />
            )}

            {currentTab === 'platform' && isPlatformAdmin && (
              <PlatformWorkspacesView isArabic={isArabic} session={session} />
            )}

            {currentTab === 'performance' && (
              <PerformanceView isArabic={isArabic} session={session} />
            )}

            {currentTab === 'logs' && isPlatformAdmin && (
              <AuditLogsView isArabic={isArabic} />
            )}
            </Suspense>
          </RouteErrorBoundary>
          {routeLoading && currentTab !== 'logs' && (
            <span className="sr-only">Loading route data</span>
          )}
        </main>
      </div>
    </div>
  );
};

export default App;
