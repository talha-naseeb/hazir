import { describe, expect, it } from 'vitest';
import { normalizeApiBaseUrl } from '../api/apiBase';

describe('normalizeApiBaseUrl', () => {
  it('defaults to the versioned fallback', () => {
    expect(normalizeApiBaseUrl(undefined, '/api/v1')).toBe('/api/v1');
    expect(normalizeApiBaseUrl('', '/api/v1')).toBe('/api/v1');
  });
  it('appends /v1 to an unversioned /api base', () => {
    expect(normalizeApiBaseUrl('/api', '/api/v1')).toBe('/api/v1');
    expect(normalizeApiBaseUrl('https://api.hazir.online/api', '/api/v1')).toBe(
      'https://api.hazir.online/api/v1',
    );
  });
  it('never double-versions', () => {
    expect(normalizeApiBaseUrl('/api/v1', '/api/v1')).toBe('/api/v1');
    expect(normalizeApiBaseUrl('/api/v1/', '/api/v1')).toBe('/api/v1');
    expect(
      normalizeApiBaseUrl('https://api.hazir.online/api/v1', '/api/v1'),
    ).toBe('https://api.hazir.online/api/v1');
  });
  it('adds the full prefix to a bare origin', () => {
    expect(normalizeApiBaseUrl('https://api.hazir.online', '/api/v1')).toBe(
      'https://api.hazir.online/api/v1',
    );
  });
});
