import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// ToastProvider is a thin adapter over react-hot-toast. Mock the library so
// these tests cover our tone mapping / context wiring, not the library's
// internal stacking and timers (and so jsdom's missing matchMedia is moot).
const hot = vi.hoisted(() => {
  const base = vi.fn() as ReturnType<typeof vi.fn> & {
    success: ReturnType<typeof vi.fn>;
    error: ReturnType<typeof vi.fn>;
  };
  base.success = vi.fn();
  base.error = vi.fn();
  return base;
});

vi.mock('react-hot-toast', () => ({
  default: hot,
  Toaster: () => React.createElement('div', { 'data-testid': 'toaster' }),
}));

import { ToastProvider, useToast, type ToastApi } from '../components/ui/ToastProvider';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('ToastProvider', () => {
  let container: HTMLDivElement;
  let root: Root | null = null;
  let captured: ToastApi | null = null;

  const Probe: React.FC = () => {
    captured = useToast();
    return null;
  };

  const mount = async (withProvider: boolean) => {
    const tree = withProvider
      ? React.createElement(ToastProvider, null, React.createElement(Probe))
      : React.createElement(Probe);
    await act(async () => {
      root!.render(tree);
    });
  };

  beforeEach(() => {
    captured = null;
    hot.mockClear();
    hot.success.mockClear();
    hot.error.mockClear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root?.unmount());
    container.remove();
    root = null;
  });

  it('mounts a single Toaster alongside its children', async () => {
    await mount(true);
    expect(container.querySelectorAll('[data-testid="toaster"]')).toHaveLength(1);
  });

  it('routes success/error helpers to the matching react-hot-toast calls', async () => {
    await mount(true);
    captured?.success('saved');
    captured?.error('failed');
    expect(hot.success).toHaveBeenCalledWith('saved');
    expect(hot.error).toHaveBeenCalledWith('failed');
    expect(hot).not.toHaveBeenCalled();
  });

  it('maps notify() tones: success, error, warning (icon) and info (default)', async () => {
    await mount(true);
    captured?.notify('ok', 'success');
    captured?.notify('bad', 'error');
    captured?.notify('careful', 'warning');
    captured?.notify('fyi', 'info');
    captured?.notify('plain');

    expect(hot.success).toHaveBeenCalledWith('ok');
    expect(hot.error).toHaveBeenCalledWith('bad');
    expect(hot).toHaveBeenCalledWith('careful', { icon: '⚠️' });
    expect(hot).toHaveBeenCalledWith('fyi');
    expect(hot).toHaveBeenCalledWith('plain');
  });

  it('is a no-op without the provider so views can be mounted standalone', async () => {
    await mount(false);
    expect(() => captured?.success('nowhere')).not.toThrow();
    expect(hot.success).not.toHaveBeenCalled();
    expect(container.textContent).not.toContain('nowhere');
  });
});
