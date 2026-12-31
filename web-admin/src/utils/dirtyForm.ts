import { useCallback, useRef } from 'react';

/**
 * Disabled-until-action pattern (Talha, 2026-12-31):
 * Save/Update buttons stay disabled while a form is pristine and only
 * enable once the user actually changes something (and the form is
 * valid). After a successful save the baseline resets, so the button
 * disables again until the next change.
 *
 * Comparison is form-friendly: null / undefined / '' are equivalent,
 * strings are trimmed, and numeric strings equal their numbers
 * (form inputs hand back strings for numeric fields).
 */
function normalize(value: unknown): unknown {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed !== '' && /^-?\d+(\.\d+)?$/.test(trimmed)) {
      return Number(trimmed);
    }
    return trimmed;
  }
  if (Array.isArray(value)) return value.map(normalize);
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = normalize((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}

export function isFormDirty(initial: unknown, current: unknown): boolean {
  return JSON.stringify(normalize(initial)) !== JSON.stringify(normalize(current));
}

/**
 * Track dirtiness against a baseline captured on first render.
 * Pass a `resetKey` (e.g. the selected entity id) to re-baseline when
 * the form switches to a different record; call `markClean()` after a
 * successful save to re-disable until the next change.
 */
export function useDirtyForm<T>(current: T, resetKey?: unknown) {
  const baselineRef = useRef<T>(current);
  const keyRef = useRef<unknown>(resetKey);
  if (!Object.is(keyRef.current, resetKey)) {
    keyRef.current = resetKey;
    baselineRef.current = current;
  }
  const markClean = useCallback((next?: T) => {
    baselineRef.current = next === undefined ? baselineRef.current : next;
  }, []);
  const isDirty = isFormDirty(baselineRef.current, current);
  return { isDirty, isPristine: !isDirty, markClean, baseline: baselineRef.current };
}
