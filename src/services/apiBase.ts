/**
 * Canonical API base: every client calls /api/v1.
 * Accepts env values with or without the version (and with or without
 * the /api prefix) so existing deployments keep working:
 *   undefined                 -> fallback (already versioned)
 *   /api                      -> /api/v1
 *   /api/v1/                  -> /api/v1
 *   https://host/api          -> https://host/api/v1
 *   https://host/api/v1       -> https://host/api/v1
 *   https://host              -> https://host/api/v1
 *   https://host/custom       -> https://host/custom/v1
 */
export function normalizeApiBaseUrl(
  raw: string | undefined | null,
  fallback: string,
): string {
  const value = (raw ?? '').trim().replace(/\/+$/, '');
  if (!value) return fallback;
  if (/\/v1$/.test(value)) return value;
  if (/\/api$/.test(value)) return `${value}/v1`;
  // Bare origin (scheme + host, no path) needs the full /api/v1 prefix.
  if (/^[a-z][a-z0-9+.-]*:\/\/[^/]+$/i.test(value)) return `${value}/api/v1`;
  return `${value}/v1`;
}
