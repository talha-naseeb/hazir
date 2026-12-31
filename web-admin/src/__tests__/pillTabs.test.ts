import { describe, expect, it } from 'vitest';
import {
  buildTabSearch,
  nextTabIndex,
  parseTabParam,
  seatUsagePercent,
} from '../utils/pillTabs';

describe('pill tabs keyboard navigation', () => {
  it('moves with arrow keys and wraps in LTR', () => {
    expect(nextTabIndex(0, 7, 'ArrowRight', false)).toBe(1);
    expect(nextTabIndex(6, 7, 'ArrowRight', false)).toBe(0);
    expect(nextTabIndex(0, 7, 'ArrowLeft', false)).toBe(6);
    expect(nextTabIndex(3, 7, 'ArrowLeft', false)).toBe(2);
  });

  it('flips arrow direction in RTL', () => {
    // Next tab sits to the left in RTL.
    expect(nextTabIndex(0, 7, 'ArrowLeft', true)).toBe(1);
    expect(nextTabIndex(6, 7, 'ArrowLeft', true)).toBe(0);
    expect(nextTabIndex(0, 7, 'ArrowRight', true)).toBe(6);
    expect(nextTabIndex(3, 7, 'ArrowRight', true)).toBe(2);
  });

  it('Home/End jump to first/last regardless of direction', () => {
    expect(nextTabIndex(4, 7, 'Home', false)).toBe(0);
    expect(nextTabIndex(4, 7, 'End', false)).toBe(6);
    expect(nextTabIndex(4, 7, 'Home', true)).toBe(0);
    expect(nextTabIndex(4, 7, 'End', true)).toBe(6);
  });

  it('ignores non-navigation keys and empty tab lists', () => {
    expect(nextTabIndex(0, 7, 'Enter', false)).toBeNull();
    expect(nextTabIndex(0, 7, 'Tab', false)).toBeNull();
    expect(nextTabIndex(0, 0, 'ArrowRight', false)).toBeNull();
  });
});

describe('pill tabs deep links', () => {
  const payrollTabs = [
    'overview',
    'run',
    'wps',
    'claims',
    'vault',
    'eosb',
    'integrations',
  ] as const;

  it('parses a valid ?tab= value', () => {
    expect(parseTabParam('?tab=claims', payrollTabs, 'overview')).toBe('claims');
    expect(parseTabParam('?tab=eosb&x=1', payrollTabs, 'overview')).toBe('eosb');
  });

  it('falls back for missing or unknown values', () => {
    expect(parseTabParam('', payrollTabs, 'overview')).toBe('overview');
    expect(parseTabParam('?tab=nope', payrollTabs, 'overview')).toBe('overview');
    // A company tab id is not valid on the payroll page.
    expect(parseTabParam('?tab=members', payrollTabs, 'overview')).toBe('overview');
  });

  it('sets tab while preserving other params such as invite tokens', () => {
    expect(buildTabSearch('?invite=abc123', 'members')).toBe(
      '?invite=abc123&tab=members',
    );
    expect(buildTabSearch('?tab=overview&invite=abc123', 'invites')).toBe(
      '?tab=invites&invite=abc123',
    );
    expect(buildTabSearch('', 'run')).toBe('?tab=run');
    expect(buildTabSearch('?tab=run', null)).toBe('');
  });
});

describe('seat usage percent (company header / plan card)', () => {
  it('computes real usage and clamps to 0-100', () => {
    expect(seatUsagePercent(148, 200)).toBe(74);
    expect(seatUsagePercent(0, 200)).toBe(0);
    expect(seatUsagePercent(250, 200)).toBe(100);
  });

  it('returns null instead of a fabricated figure without purchased seats', () => {
    expect(seatUsagePercent(10, 0)).toBeNull();
    expect(seatUsagePercent(Number.NaN, 200)).toBeNull();
  });
});
