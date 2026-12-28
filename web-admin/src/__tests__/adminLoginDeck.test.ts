import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminLoginScreen } from '../components/AdminLoginScreen';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('AdminLoginScreen simple login (no showcase slides)', () => {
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

  it('renders a simple centered login with no carousel/showcase slides', async () => {
    await renderScreen();

    const main = container.querySelector('main.auth-ice-navy');
    expect(main).toBeTruthy();
    expect(container.querySelector('[aria-roledescription="carousel"]')).toBeNull();
    expect(container.textContent).not.toContain('Geofenced attendance verified in real time.');
    expect(container.querySelector('input[type="email"]')).toBeTruthy();
    expect(container.querySelector('input[type="password"]')).toBeTruthy();
    expect(container.textContent).toContain('Sign in to Hazir');
  });

  it('logo links to the main website https://hazir.online', async () => {
    await renderScreen();

    const logoLink = container.querySelector('a[href="https://hazir.online"]');
    expect(logoLink).toBeTruthy();
    expect(logoLink?.textContent).toContain('Hazir');
    expect(logoLink?.querySelector('img[src="/hazir-mark.png"]')).toBeTruthy();
  });

  it('switches between Sign in and Create workspace with sliding indicator and name placeholders', async () => {
    await renderScreen();

    expect(container.querySelector('input[type="email"]')).toBeTruthy();
    expect(container.querySelector('input[type="password"]')).toBeTruthy();
    expect(container.textContent).toContain('Sign in to Hazir');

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
    expect(container.textContent).toContain('Create your Hazir workspace');
    expect(container.textContent).toContain('Company / Workspace');
    expect(container.querySelector('input[placeholder="e.g. Sarah"]')).toBeTruthy();
    expect(container.querySelector('input[placeholder="e.g. Al-Qahtani"]')).toBeTruthy();
    expect(container.querySelector('input[type="email"]')).toBeTruthy();
    expect(container.querySelector('input[type="password"]')).toBeTruthy();
  });

  it('renders Arabic copy, RTL sliding indicator, and Arabic placeholders when isArabic is true', async () => {
    await renderScreen({ isArabic: true });

    expect(container.textContent).toContain('تسجيل الدخول إلى Hazir');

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
