import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminLoginScreen } from '../components/AdminLoginScreen';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('AdminLoginScreen Hazir carousel login', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  const renderScreen = async (props: Partial<React.ComponentProps<typeof AdminLoginScreen>> = {}) => {
    await act(async () => {
      root.render(
        React.createElement(AdminLoginScreen, {
          onAuthenticated: vi.fn(),
          isDark: false,
          isArabic: false,
          ...props,
        }),
      );
    });
  };

  it('renders Hazir carousel showcase beside sign-in/sign-up', async () => {
    await renderScreen();

    const main = container.querySelector('main.auth-ice-navy');
    expect(main).toBeTruthy();
    expect(container.querySelector('[data-testid="auth-carousel"]')).toBeTruthy();
    expect(container.querySelector('[aria-roledescription="carousel"]')).toBeTruthy();
    expect(container.textContent).toContain('Geofenced attendance verified in real time.');
    expect(container.textContent).toContain('01 Attendance');
    expect(container.textContent).toContain('02 WPS Payroll');
    expect(container.textContent).toContain('03 Approvals');
    expect(container.textContent).toContain('04 Security');
    expect(container.querySelector('[data-testid="auth-carousel-mobile"]')).toBeTruthy();
    // No repeated navy header card: transparent logo inside centered auth card;
    // skyline remains on the carousel side only.
    expect(container.querySelector('[data-testid="hazir-auth-header"]')).toBeNull();
    const authCard = container.querySelector('[data-testid="hazir-auth-card"]');
    expect(authCard).toBeTruthy();
    expect(authCard?.className).toContain('max-w-[440px]');
    expect(authCard?.className).toContain('mx-auto');
    const authLogo = container.querySelector('[data-testid="hazir-auth-logo"]');
    expect(authLogo).toBeTruthy();
    expect(authLogo?.className).toContain('bg-transparent');
    expect(authLogo?.querySelector('a[href="https://hazir.online"]')).toBeTruthy();
    expect(container.querySelectorAll('[data-testid="hazir-skyline"]').length).toBeGreaterThanOrEqual(1);
    expect(container.querySelector('[data-testid="auth-stacked-actions"]')).toBeTruthy();
    expect(container.textContent).toContain('Continue with email');
    expect(container.textContent).toContain('Create a workspace');
    expect(container.textContent).not.toContain('Continue with Google');
    expect(container.textContent).not.toContain('Continue with Apple');
    expect(container.querySelector('a[href="https://hazir.online/en/privacy"]')).toBeTruthy();
    expect(container.querySelector('a[href="https://hazir.online/en/terms"]')).toBeTruthy();
    expect(container.querySelector('input[type="email"]')).toBeNull();
    const continueBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Continue with email'),
    ) as HTMLButtonElement;
    await act(async () => { continueBtn.click(); });
    expect(container.querySelector('input[type="email"]')).toBeTruthy();
    expect(container.querySelector('input[type="password"]')).toBeTruthy();
    expect(container.textContent).toContain('Sign in to Hazir');
    expect(container.textContent).toContain('Create one');
  });

  it('shows Hazir logo splash first on load', async () => {
    await renderScreen();
    const splash = container.querySelector('[data-testid="hazir-splash"]');
    expect(splash).toBeTruthy();
    expect(splash?.textContent).toContain('Hazir');
    expect(splash?.querySelector('img[src="/hazir-mark.png"]')).toBeTruthy();
  });

  it('logo links to the main website https://hazir.online', async () => {
    await renderScreen();

    const logoLink = container.querySelector('a[href="https://hazir.online"]');
    expect(logoLink).toBeTruthy();
    expect(logoLink?.textContent).toContain('Hazir');
    expect(logoLink?.querySelector('img[src="/hazir-mark.png"]')).toBeTruthy();
  });

  it('stacked actions expand email form and switch to Create workspace', async () => {
    await renderScreen();
    expect(container.textContent).toContain('Sign in to Hazir');
    const createBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Create a workspace'),
    ) as HTMLButtonElement;
    await act(async () => { createBtn.click(); });
    expect(container.textContent).toContain('Create your Hazir workspace');
    expect(container.textContent).toContain('Company / Workspace');
    expect(container.querySelector('input[placeholder="e.g. Sarah"]')).toBeTruthy();
    expect(container.querySelector('input[placeholder="e.g. Al-Qahtani"]')).toBeTruthy();
    expect(container.querySelector('input[type="email"]')).toBeTruthy();
    expect(container.querySelector('input[type="password"]')).toBeTruthy();
  });

  it('renders Arabic stacked actions and placeholders when isArabic is true', async () => {
    await renderScreen({ isArabic: true });
    expect(container.textContent).toContain('تسجيل الدخول إلى Hazir');
    expect(container.textContent).toContain('المتابعة بالبريد الإلكتروني');
    expect(container.querySelector('a[href="https://hazir.online/ar/privacy"]')).toBeTruthy();
    const createBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('إنشاء مساحة عمل جديدة'),
    ) as HTMLButtonElement;
    await act(async () => { createBtn.click(); });
    expect(container.querySelector('input[placeholder="مثال: سارة"]')).toBeTruthy();
    expect(container.querySelector('input[placeholder="مثال: القحطاني"]')).toBeTruthy();
  });
});
