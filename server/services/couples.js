/**
 * server/services/couples.js
 * Purpose:  Couples and people: creating a couple, joining with a code, logging in with
 *           email + password, checking device tokens, and profile changes.
 * Used by:  ws handlers.
 * Depends:  db.js, lib/security.js, lib/errors.js, config.js
 *
 * Security reminders:
 *   - The device token is returned to the phone ONCE. We keep only its SHA-256 hash.
 *   - Logging in gives a NEW token and invalidates the old one (one phone at a time).
 *   - Passwords are stored as typed, by decision (see lib/security.js). Never log them.
 *   - The couple code is internal: it is only needed to pair the second person.
 */

import {
  all, get, run, transaction, nowIso, newId, isUniqueViolation,
} from '../db.js';
import { config } from '../config.js';
import { AppError } from '../lib/errors.js';
import { newDeviceToken, hashToken, safeEqualHex, randomIntBelow } from '../lib/security.js';
import { saveInitialCategories } from './categories.js';

const NAME_TAKEN = () => new AppError('name_taken', 'Your partner is already using that name. Try a nickname?');
const EMAIL_TAKEN = () => new AppError('email_taken', 'That email already has an account. Try logging in instead.');

/** Makes a code like "K7M2" from the look-alike-free alphabet. */
export function generateCoupleCode() {
  let code = '';
  for (let i = 0; i < config.COUPLE_CODE_LENGTH; i++) {
    code += config.COUPLE_CODE_ALPHABET[randomIntBelow(config.COUPLE_CODE_ALPHABET.length)];
  }
  return code;
}

/**
 * Creates a couple plus its first member. `categories` (optional) is the list of category slugs the
 * creator switched on while signing up; leave it out and every category is on.
 * @returns {Promise<{coupleId:string, userId:string, token:string, code:string}>}
 */
export async function createCouple({
  name, email, password, timezone, anniversaryDate, categories,
}) {
  const token = newDeviceToken();

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateCoupleCode();
    try {
      return transaction(() => {
        const now = nowIso();
        const coupleId = newId();
        const userId = newId();
        run(
          'INSERT INTO couples (id, code, anniversary_date, created_at) VALUES (?, ?, ?, ?)',
          coupleId, code, anniversaryDate || null, now,
        );
        run(
          `INSERT INTO users (id, couple_id, display_name, email, password, timezone, token_hash, created_at, last_seen_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          userId, coupleId, name, email, password, timezone, hashToken(token), now, now,
        );
        if (categories) saveInitialCategories(coupleId, userId, categories);
        return { coupleId, userId, token, code };
      });
    } catch (err) {
      if (isUniqueViolation(err, 'couples.code')) continue; // extremely rare code clash: try a new code
      if (isUniqueViolation(err, 'users.email')) throw EMAIL_TAKEN();
      throw err;
    }
  }
  throw new Error('Could not generate a unique couple code');
}

/**
 * Adds the second member. Everything happens in one synchronous transaction, so two
 * people racing to join cannot both get in (the second one sees the first already there).
 * @throws AppError code_not_found | code_locked | name_taken | email_taken
 */
export async function joinCouple({ code, name, email, password, timezone, anniversaryDate }) {
  const token = newDeviceToken();

  try {
    return transaction(() => {
      const couple = get('SELECT id, anniversary_date FROM couples WHERE code = ?', code);
      if (!couple) throw new AppError('code_not_found', "We couldn't find a couple with that code.");

      const members = all('SELECT lower(display_name) AS name FROM users WHERE couple_id = ?', couple.id);
      if (members.length >= config.MAX_COUPLE_MEMBERS) {
        throw new AppError('code_locked', 'That couple already has two people, so the code is locked.');
      }
      if (members.some((m) => m.name === name.toLowerCase())) throw NAME_TAKEN();

      const now = nowIso();
      const userId = newId();
      run(
        `INSERT INTO users (id, couple_id, display_name, email, password, timezone, token_hash, created_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        userId, couple.id, name, email, password, timezone, hashToken(token), now, now,
      );

      // Only fill the anniversary if nobody set it yet (never overwrite).
      if (anniversaryDate && !couple.anniversary_date) {
        run('UPDATE couples SET anniversary_date = ? WHERE id = ?', anniversaryDate, couple.id);
      }
      return { coupleId: couple.id, userId, token };
    });
  } catch (err) {
    if (isUniqueViolation(err, 'users_couple_name_idx')) throw NAME_TAKEN();
    if (isUniqueViolation(err, 'users.email')) throw EMAIL_TAKEN();
    throw err;
  }
}

/**
 * Log in on any phone: email + password. Issues a fresh device token (the old phone is
 * signed out). An unknown email and a wrong password fail in exactly the same way.
 * @throws AppError login_failed
 */
export async function loginAccount({ email, password }) {
  const row = get('SELECT id, couple_id, password FROM users WHERE email = ?', email);
  if (!row || row.password !== password) {
    throw new AppError('login_failed', "That email and password don't match. Check both and try again.");
  }

  const token = newDeviceToken();
  run('UPDATE users SET token_hash = ?, last_seen_at = ? WHERE id = ?', hashToken(token), nowIso(), row.id);
  return { coupleId: row.couple_id, userId: row.id, token };
}

/**
 * Checks a device token. Returns { id, coupleId } or null.
 * The lookup is by hash; we then compare again with timing-safe equality.
 */
export function authenticateToken(token, now = new Date()) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 100) return null;
  const tokenHash = hashToken(token);
  const row = get('SELECT id, couple_id, token_hash, last_seen_at FROM users WHERE token_hash = ?', tokenHash);
  if (!row || !safeEqualHex(row.token_hash, tokenHash)) return null;

  // Update last_seen at most every 5 minutes (saves database writes).
  const fiveMinutesAgo = nowIso(new Date(now.getTime() - 5 * 60 * 1000));
  if (row.last_seen_at < fiveMinutesAgo) {
    run('UPDATE users SET last_seen_at = ? WHERE id = ?', nowIso(now), row.id);
  }
  return { id: row.id, coupleId: row.couple_id };
}

/**
 * Changes name and/or time zone. The name is what your partner sees.
 * @throws AppError name_taken
 */
export function updateProfile(userId, { name, timezone }) {
  try {
    transaction(() => {
      if (name !== undefined) run('UPDATE users SET display_name = ? WHERE id = ?', name, userId);
      if (timezone !== undefined) run('UPDATE users SET timezone = ? WHERE id = ?', timezone, userId);
    });
  } catch (err) {
    if (isUniqueViolation(err, 'users_couple_name_idx')) throw NAME_TAKEN();
    throw err;
  }
}

/**
 * Sets the couple's anniversary date ONLY if nobody has set one yet. Never overwrites.
 * (The person who creates the couple is asked first; their partner is asked only if
 * they skipped it. A date of "unknown" is just an empty value and is perfectly valid.)
 * @returns {boolean} true if the date was saved, false if the couple already had one
 */
export function setAnniversaryIfEmpty(coupleId, date) {
  const row = get(
    'UPDATE couples SET anniversary_date = ? WHERE id = ? AND anniversary_date IS NULL RETURNING id',
    date, coupleId,
  );
  return Boolean(row);
}

/** The couple row and its members (oldest first). */
export function getCoupleWithMembers(coupleId) {
  const couple = get('SELECT id, code, anniversary_date FROM couples WHERE id = ?', coupleId);
  const members = all(
    'SELECT id, display_name, timezone FROM users WHERE couple_id = ? ORDER BY created_at, rowid',
    coupleId,
  );
  return { couple: couple || null, members };
}
