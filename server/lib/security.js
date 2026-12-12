/**
 * server/lib/security.js
 * Purpose:  Device tokens (random + SHA-256), timing-safe comparison, and
 *           cryptographically random numbers.
 * Used by:  services/couples.js, services/picking callers.
 * Depends:  Node's built-in crypto only.
 *
 * Passwords are NOT hashed (a deliberate choice for this two-person app; see the README).
 * They are stored as typed and protected by HTTPS/WSS in transit plus the online rate limits.
 * Device tokens ARE hashed, because they sit in a long-lived row that nobody should be able to
 * read back out and reuse.
 */

import crypto from 'node:crypto';

/** A new long random device token (32 bytes, URL-safe text). Given to the phone once. */
export function newDeviceToken() {
  return crypto.randomBytes(32).toString('base64url');
}

/** SHA-256 of a token, as hex. We store ONLY this, never the token itself. */
export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/** Timing-safe comparison of two hex strings. */
export function safeEqualHex(a, b) {
  const bufA = Buffer.from(String(a), 'hex');
  const bufB = Buffer.from(String(b), 'hex');
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

/** Cryptographically random integer from 0 up to (not including) n. */
export function randomIntBelow(n) {
  return crypto.randomInt(n);
}

/** Cryptographically random float in [0, 1). */
export function randomFloat() {
  return crypto.randomInt(0, 2 ** 32) / 2 ** 32;
}
