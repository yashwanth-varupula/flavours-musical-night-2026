import crypto from 'node:crypto';

/**
 * Generates a cryptographically secure, non-guessable 48-character hex token.
 * Contains zero customer personal information.
 */
export function generateSecureToken(byteLength = 24): string {
  return crypto.randomBytes(byteLength).toString('hex');
}

export function verifyHmacSha256Hex(
  secret: string,
  payload: string,
  expectedHexSignature: string
): boolean {
  if (!secret || !expectedHexSignature) return false;
  const computed = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  const a = Buffer.from(computed, 'utf8');
  const b = Buffer.from(expectedHexSignature, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function normalizeMobile(mobile: string): string {
  return mobile.replace(/[^0-9]/g, '');
}
