/**
 * Pure helpers for the shared PillTabs component (Payroll P-B top pill
 * tabs + Company Settings S-C tabs). Kept separate from the component so
 * keyboard navigation, deep-link parsing and seat maths are unit-tested.
 */

/**
 * Index a keyboard event should move focus/selection to, or null when the
 * key is not a tab-navigation key. Arrow keys wrap around; in RTL the
 * visual direction flips (ArrowLeft moves to the next tab, which sits to
 * the left). Home/End always jump to the first/last tab in DOM order.
 */
export function nextTabIndex(
  currentIndex: number,
  tabCount: number,
  key: string,
  isRtl: boolean,
): number | null {
  if (tabCount <= 0) return null;
  const current = Math.min(Math.max(currentIndex, 0), tabCount - 1);
  switch (key) {
    case 'ArrowRight':
      return (current + (isRtl ? -1 : 1) + tabCount) % tabCount;
    case 'ArrowLeft':
      return (current + (isRtl ? 1 : -1) + tabCount) % tabCount;
    case 'Home':
      return 0;
    case 'End':
      return tabCount - 1;
    default:
      return null;
  }
}

/**
 * Read the active sub-tab from a `?tab=` deep link. Unknown or missing
 * values fall back so a stale/hand-edited link never blanks the page.
 */
export function parseTabParam<T extends string>(
  search: string,
  validIds: readonly T[],
  fallback: T,
): T {
  const raw = new URLSearchParams(search).get('tab');
  return raw && (validIds as readonly string[]).includes(raw)
    ? (raw as T)
    : fallback;
}

/**
 * Return a query string with `tab` set (or removed when null), preserving
 * every other parameter — e.g. the workspace `?invite=` token must survive
 * a sub-tab switch.
 */
export function buildTabSearch(search: string, tabId: string | null): string {
  const params = new URLSearchParams(search);
  if (tabId) {
    params.set('tab', tabId);
  } else {
    params.delete('tab');
  }
  const next = params.toString();
  return next ? `?${next}` : '';
}

/**
 * Real seat-usage percentage for the company header / plan card.
 * Null when there is no purchased-seat figure to divide by — the UI then
 * shows an honest empty state instead of a fabricated percentage.
 */
export function seatUsagePercent(
  usedSeats: number,
  seatsPurchased: number,
): number | null {
  if (!Number.isFinite(usedSeats) || !Number.isFinite(seatsPurchased)) {
    return null;
  }
  if (seatsPurchased <= 0) return null;
  const percent = (Math.max(0, usedSeats) / seatsPurchased) * 100;
  return Math.min(100, Math.max(0, percent));
}
