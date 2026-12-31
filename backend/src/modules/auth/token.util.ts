import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'crypto';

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

const RESET_TOKEN_IV_BYTES = 12;
const RESET_TOKEN_TAG_BYTES = 16;

function deriveResetTokenKey(secret: string): Buffer {
  return createHash('sha256').update(`hazir:pwd-reset:${secret}`).digest();
}

/**
 * Wrap the signed password-reset JWT in AES-256-GCM so URLs carry an opaque
 * base64url token instead of a raw, base64-decodable JWT payload.
 */
export function encryptResetToken(jwt: string, secret: string): string {
  const iv = randomBytes(RESET_TOKEN_IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', deriveResetTokenKey(secret), iv);
  const encrypted = Buffer.concat([cipher.update(jwt, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64url');
}

export function decryptResetToken(token: string, secret: string): string | null {
  try {
    const raw = Buffer.from(token, 'base64url');
    if (raw.length <= RESET_TOKEN_IV_BYTES + RESET_TOKEN_TAG_BYTES) return null;
    const iv = raw.subarray(0, RESET_TOKEN_IV_BYTES);
    const tag = raw.subarray(RESET_TOKEN_IV_BYTES, RESET_TOKEN_IV_BYTES + RESET_TOKEN_TAG_BYTES);
    const ciphertext = raw.subarray(RESET_TOKEN_IV_BYTES + RESET_TOKEN_TAG_BYTES);
    const decipher = createDecipheriv('aes-256-gcm', deriveResetTokenKey(secret), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}
