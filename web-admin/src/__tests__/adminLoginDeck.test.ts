import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminLoginScreen } from '../components/AdminLoginScreen';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('AdminLoginScreen Ice & Navy 3D Stacked Deck', () => {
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

  it('renders scoped .auth-ice-navy container and 3D deck without bottom counter or control buttons', async () => {
    await renderScreen();

    const main = container.querySelector('main.auth-ice-navy');
    expect(main).toBeTruthy();

    const carousel = container.querySelector('[aria-roledescription="carousel"]');
    expect(carousel).toBeTruthy();
    expect(carousel?.textContent).toContain('Geofenced attendance verified in real time.');

    expect(carousel?.querySelector('[data-testid="deck-counter"]')).toBeNull();
    expect(carousel?.querySelector('button[aria-label="Pause carousel"]')).toBeNull();
  });

  it('cycles slides and updates caption when clicking a peeking deck card', async () => {
    await renderScreen();

    const carousel = container.querySelector('[aria-roledescription="carousel"]')!;

    const approvalsCard = carousel.querySelector(
      '[role="button"][aria-label="03 Approvals"]',
    ) as HTMLElement;
    expect(approvalsCard).toBeTruthy();

    await act(async () => {
      approvalsCard.click();
    });
    expect(carousel.textContent).toContain('Approve leave & shift requests in two clicks.');

    const attendanceCard = carousel.querySelector(
      '[role="button"][aria-label="01 Attendance"]',
    ) as HTMLElement;
    await act(async () => {
      attendanceCard.click();
    });
    expect(carousel.textContent).toContain('Geofenced attendance verified in real time.');
  });

  it('auto-advances slides every 3000ms even on hover and when clicking the front card', async () => {
    vi.useFakeTimers();
    try {
      await renderScreen();

      const carousel = container.querySelector('[aria-roledescription="carousel"]')!;
      expect(carousel.textContent).toContain('Geofenced attendance verified in real time.');

      // Hovering over the deck must not freeze automatic cycling
      const deckWrap = carousel.querySelector('[aria-live="off"]') as HTMLElement;
      deckWrap.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));

      await act(async () => {
        vi.advanceTimersByTime(3000);
      });
      expect(carousel.textContent).toContain('WPS payroll & Nitaqat ratios always audit-ready.');

      // Clicking the active front card advances to Slide 2, and auto-advance continues 3000ms later
      const payrollCard = carousel.querySelector(
        '[role="button"][aria-label="02 WPS Payroll"]',
      ) as HTMLElement;
      await act(async () => {
        payrollCard.click();
      });
      expect(carousel.textContent).toContain('Approve leave & shift requests in two clicks.');

      await act(async () => {
        vi.advanceTimersByTime(3000);
      });
      expect(carousel.textContent).toContain('Ed25519 punch signing & Enterprise SSO.');
    } finally {
      vi.useRealTimers();
    }
  });

  it('switches between Sign in and Create workspace with sliding indicator and name placeholders', async () => {
    await renderScreen();

    expect(container.querySelector('input[type="email"]')).toBeTruthy();
    expect(container.querySelector('input[type="password"]')).toBeTruthy();
    expect(container.textContent).toContain('Sign in to Shiftly');

    const indicator = () =>
      container.querySelector('[data-testid="auth-mode-indicator"]') as HTMLElement | null;
    expect(indicator()?.style.transform).toBe('translate3d(0, 0, 0)');
    expect(indicator()?.className).toContain('bg-brand-600');
    expect(indicator()?.className).toContain('dark:bg-brand-400');

    const signInTab = container.querySelector(
      'button[role="tab"]:nth-of-type(1)',
    ) as HTMLButtonElement;
    const createTab = container.querySelector(
      'button[role="tab"]:nth-of-type(2)',
    ) as HTMLButtonElement;
    expect(createTab).toBeTruthy();
    expect(signInTab.className).toContain('text-white');
    expect(signInTab.className).toContain('dark:text-[#041122]');
    expect(createTab.className).toContain('text-ink-secondary');

    await act(async () => {
      createTab.click();
    });

    expect(indicator()?.style.transform).toBe('translate3d(100%, 0, 0)');
    expect(createTab.className).toContain('text-white');
    expect(createTab.className).toContain('dark:text-[#041122]');
    expect(signInTab.className).toContain('text-ink-secondary');
    expect(container.textContent).toContain('Create your Shiftly workspace');
    expect(container.textContent).toContain('Company / Workspace');
    expect(container.querySelector('input[placeholder="e.g. Sarah"]')).toBeTruthy();
    expect(container.querySelector('input[placeholder="e.g. Al-Qahtani"]')).toBeTruthy();
    expect(container.querySelector('input[type="email"]')).toBeTruthy();
    expect(container.querySelector('input[type="password"]')).toBeTruthy();
  });

  it('renders Arabic copy, RTL sliding indicator, and Arabic placeholders when isArabic is true', async () => {
    await renderScreen({ isArabic: true });

    expect(container.textContent).toContain('01 الحضور');
    expect(container.textContent).toContain('تسجيل الدخول إلى Shiftly');

    const createTab = container.querySelector(
      'button[role="tab"]:nth-of-type(2)',
    ) as HTMLButtonElement;
    await act(async () => {
      createTab.click();
    });

    const indicator = container.querySelector('[data-testid="auth-mode-indicator"]') as HTMLElement;
    expect(indicator.style.transform).toBe('translate3d(-100%, 0, 0)');
    expect(container.querySelector('input[placeholder="مثال: سارة"]')).toBeTruthy();
    expect(container.querySelector('input[placeholder="مثال: القحطاني"]')).toBeTruthy();
  });
});
