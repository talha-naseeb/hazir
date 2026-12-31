import {
  decryptResetToken,
  encryptResetToken,
  formatRefreshToken,
  generateResetCode,
  hashRefreshSecret,
  hashResetCode,
  parseRefreshToken,
  refreshTokenMatches,
  resetCodeMatches,
} from './token.util';

describe('token.util', () => {
  it('formats and parses a sessionId.secret pair', () => {
    const token = formatRefreshToken('session-1', 'abc123');
    expect(token).toBe('session-1.abc123');
    expect(parseRefreshToken(token)).toEqual({ sessionId: 'session-1', secret: 'abc123' });
  });

  it('rejects malformed tokens', () => {
    expect(parseRefreshToken('no-dot')).toBeNull();
    expect(parseRefreshToken('.missing')).toBeNull();
    expect(parseRefreshToken('missing.')).toBeNull();
  });

  it('hashes deterministically and compares in constant time', () => {
    const hash = hashRefreshSecret('super-secret');
    expect(refreshTokenMatches('super-secret', hash)).toBe(true);
    expect(refreshTokenMatches('other-secret', hash)).toBe(false);
  });

  it('never stores the plaintext secret', () => {
    const hash = hashRefreshSecret('x');
    expect(hash).not.toBe('x');
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });
  it('generates 6-digit reset codes', () => {
    for (let i = 0; i < 200; i += 1) {
      expect(generateResetCode()).toMatch(/^\d{6}$/);
    }
  });

  it('hashes reset codes bound to the user and compares in constant time', () => {
    const hash = hashResetCode('user-1', '483920');
    expect(hash).not.toContain('483920');
    expect(resetCodeMatches('user-1', '483920', hash)).toBe(true);
    expect(resetCodeMatches('user-1', '483921', hash)).toBe(false);
    expect(resetCodeMatches('user-2', '483920', hash)).toBe(false);
  });

  it('encrypts reset JWTs into opaque tokens and rejects tampering or wrong secrets', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyLTEifQ.sig';
    const secret = 'test-secret-at-least-32-characters-long';
    const opaque = encryptResetToken(jwt, secret);
    expect(opaque).not.toContain('eyJ');
    expect(opaque).not.toContain('.');
    expect(decryptResetToken(opaque, secret)).toBe(jwt);
    expect(decryptResetToken(opaque, 'wrong-secret-at-least-32-characters')).toBeNull();
    const tampered = `${opaque.slice(0, -2)}AA`;
    expect(decryptResetToken(tampered, secret)).toBeNull();
  });
});
