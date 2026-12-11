/**
 * server/lib/security.js
 * Purpose:  PIN hashing (scrypt), device tokens (random + SHA-256), timing-safe
 *           comparison, and cryptographically random numbers.
 * Used by:  services/couples.js, services/picking callers.
 * Depends:  Node's built-in crypto only.
 *
 * Honest note: a 4-digit PIN only has 10,000 possibilities, so if someone ever
 * stole the database they could brute-force the hashes offline. The real
 * protection is the online rate limiting (see limiters.js). That is acceptable
 * for a two-person app, but do not reuse this PIN anywhere else.
 */

import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);
const KEY_LENGTH = 32;

/** Hashes a PIN with a fresh random salt. Returns "scrypt$salt$hash" (base64 parts). */
export async function hashPin(pin) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(pin, salt, KEY_LENGTH);
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}

/** Checks a PIN against a stored hash string, using timing-safe comparison. */
export async function verifyPin(pin, stored) {
  const [scheme, saltB64, keyB64] = String(stored).split('$');
  if (scheme !== 'scrypt' || !saltB64 || !keyB64) return false;
  const salt = Buffer.from(saltB64, 'base64');
  const expected = Buffer.from(keyB64, 'base64');
  const actual = await scrypt(pin, salt, expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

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

/**
 * A fixed hash used to burn the same time when a recovery name doesn't exist,
 * so attackers can't tell "no such name" from "wrong PIN" by timing.
 */
export const DUMMY_PIN_HASH =
  'scrypt$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';
