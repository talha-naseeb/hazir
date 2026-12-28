import { createHash, randomBytes, randomInt, timingSafeEqual } from 'crypto';

export function generateRefreshSecret(): string {
  return randomBytes(32).toString('base64url');
}

export function hashRefreshSecret(secret: string): string {
  return createHash('sha256').update(secret).digest('hex');
}

export function refreshTokenMatches(secret: string, hash: string): boolean {
  const presented = Buffer.from(hashRefreshSecret(secret), 'hex');
  const stored = Buffer.from(hash, 'hex');
  return presented.length === stored.length && timingSafeEqual(presented, stored);
}

export function formatRefreshToken(sessionId: string, secret: string): string {
  return `${sessionId}.${secret}`;
}

export function parseRefreshToken(token: string): { sessionId: string; secret: string } | null {
  const separator = token.indexOf('.');
  if (separator <= 0 || separator === token.length - 1) return null;
  return { sessionId: token.slice(0, separator), secret: token.slice(separator + 1) };
}

/** Cryptographically random 6-digit password-reset code (mobile flow). */
export function generateResetCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

/**
 * sha256 of (userId:code). A 6-digit code has low entropy, so the hash is
 * not the defence on its own — expiry (15m), the 5-attempt cap and the
 * endpoint throttle are. Hashing still keeps plaintext codes out of the DB
 * (same pattern as refresh secrets / invite tokens in this codebase);
 * bcrypt would add ~100ms per attempt without changing the attack math
 * under the attempt cap.
 */
export function hashResetCode(userId: string, code: string): string {
  return createHash('sha256').update(`${userId}:${code}`).digest('hex');
}

export function resetCodeMatches(userId: string, code: string, hash: string): boolean {
  const presented = Buffer.from(hashResetCode(userId, code), 'hex');
  const stored = Buffer.from(hash, 'hex');
  return presented.length === stored.length && timingSafeEqual(presented, stored);
}
