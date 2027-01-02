import { describe, expect, it } from 'vitest';
import { isLoginPath, LOGIN_PATH, pathForTab, tabFromPath } from '../router';

describe('admin router helpers', () => {
  it('resolves valid route paths to their corresponding admin tab', () => {
    expect(tabFromPath('/dashboard')).toBe('overview');
    expect(tabFromPath('/home')).toBe('overview');
    expect(tabFromPath('/overview')).toBe('overview');
    expect(tabFromPath('/employees')).toBe('employees');
    expect(tabFromPath('/attendance')).toBe('attendance');
    expect(tabFromPath('/branches')).toBe('branches');
    expect(tabFromPath('/leaves')).toBe('leaves');
    expect(tabFromPath('/payroll')).toBe('payroll');
    expect(tabFromPath('/reports')).toBe('reports');
    expect(tabFromPath('/workspaces')).toBe('workspaces');
    // Platform owner panel lives in its own standalone repo (hazir_admin_panel)
    expect(tabFromPath('/platform')).toBe('overview');
    expect(tabFromPath('/logs')).toBe('overview');
    expect(tabFromPath('/audit-logs')).toBe('overview');
  });

  it('defaults root, login, or unknown paths to overview once authenticated', () => {
    expect(LOGIN_PATH).toBe('/workspace/login');
    expect(tabFromPath('/')).toBe('overview');
    expect(tabFromPath('/workspace/login')).toBe('overview');
    expect(tabFromPath('')).toBe('overview');
    expect(tabFromPath('/unknown-route')).toBe('overview');
  });

  it('root and /workspace/login both render sign-in/sign-up', () => {
    expect(isLoginPath('/')).toBe(true);
    expect(isLoginPath('/workspace/login')).toBe(true);
    expect(isLoginPath('/dashboard')).toBe(false);
  });

  it('formats canonical paths for each tab with or without a workspace slug', () => {
    expect(pathForTab('overview')).toBe('/dashboard');
    expect(pathForTab('employees')).toBe('/employees');
    expect(pathForTab('reports')).toBe('/reports');
    expect(pathForTab('reports', 'macquires')).toBe('/macquires/reports');
    expect(pathForTab('workspaces')).toBe('/workspaces');

    expect(pathForTab('overview', 'macquires')).toBe('/macquires/dashboard');
    expect(pathForTab('attendance', 'macquires')).toBe('/macquires/attendance');
    expect(pathForTab('branches', 'Kinctero HQ')).toBe('/kinctero-hq/branches');
  });

  it('resolves tenant-prefixed paths to the right admin tab', () => {
    expect(tabFromPath('/macquires/dashboard')).toBe('overview');
    expect(tabFromPath('/macquires/attendance')).toBe('attendance');
    expect(tabFromPath('/kinctero/branches')).toBe('branches');
    expect(tabFromPath('/kinctero/leaves')).toBe('leaves');
    expect(tabFromPath('/macquires')).toBe('overview');
  });
});
