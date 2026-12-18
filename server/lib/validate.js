/**
 * server/lib/validate.js
 * Purpose:  Small input cleaners. Every value that arrives over the WebSocket goes
 *           through one of these before anything else touches it. They either
 *           return a cleaned value or throw an AppError.
 * Used by:  ws handlers.
 * Depends:  config.js, errors.js, services/time.js (for time zone checking).
 */

import { config } from '../config.js';
import { AppError } from './errors.js';
import { isValidTimeZone } from '../services/time.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/;

function bad(message, field) {
  return new AppError('bad_request', message, { field });
}

/** Payload must be a plain object. */
export function requireObject(payload) {
  if (payload === undefined || payload === null) return {};
  if (typeof payload !== 'object' || Array.isArray(payload)) throw bad('Payload must be an object.');
  return payload;
}

/** Display name: trimmed, single-spaced, 1..NAME_MAX characters, no control characters. */
export function cleanName(value) {
  if (typeof value !== 'string') throw bad('Please enter a name.', 'name');
  const name = value.replace(/\s+/g, ' ').trim();
  if (name.length < 1 || name.length > config.NAME_MAX) {
    throw bad(`Names can be 1 to ${config.NAME_MAX} characters.`, 'name');
  }
  if (CONTROL_CHARS_RE.test(name)) throw bad('That name has odd characters in it.', 'name');
  return name;
}

/** Email address: trimmed, lowercased, one "@", and a dot in the domain. */
export function cleanEmail(value) {
  if (typeof value !== 'string') throw bad('Please enter your email.', 'email');
  const email = value.trim().toLowerCase();
  if (email.length > config.EMAIL_MAX || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw bad("That email doesn't look quite right.", 'email');
  }
  return email;
}

/** Password: 4 to 200 characters. Spaces and symbols are allowed and kept exactly as typed. */
export function cleanPassword(value) {
  if (typeof value !== 'string' || value.length < config.PASSWORD_MIN) {
    throw bad(`Passwords need at least ${config.PASSWORD_MIN} characters.`, 'password');
  }
  if (value.length > config.PASSWORD_MAX) {
    throw bad(`Passwords can be at most ${config.PASSWORD_MAX} characters.`, 'password');
  }
  return value;
}

/** Couple code: uppercased, stray characters removed, must be the right length. */
export function cleanCode(value) {
  if (typeof value !== 'string') throw new AppError('code_not_found', "That code doesn't look right.");
  const allowed = new Set(config.COUPLE_CODE_ALPHABET);
  const code = value
    .toUpperCase()
    .split('')
    .filter((ch) => allowed.has(ch))
    .join('');
  if (code.length !== config.COUPLE_CODE_LENGTH) {
    throw new AppError('code_not_found', "That code doesn't look right.");
  }
  return code;
}

/** IANA time zone like "America/New_York". */
export function cleanTimeZone(value) {
  if (typeof value !== 'string' || !isValidTimeZone(value)) {
    throw bad("That time zone isn't one we recognise.", 'timezone');
  }
  return value;
}

/** Message/answer text with a per-kind max length. Newlines normalised. */
export function cleanBody(value, maxLength) {
  if (typeof value !== 'string') throw bad('Write something first.', 'body');
  const body = value.replace(/\r\n/g, '\n').trim();
  if (body.length < 1) throw bad('Write something first.', 'body');
  if (body.length > maxLength) throw bad(`That's too long (max ${maxLength} characters).`, 'body');
  return body;
}

/** UUID string (used for client-generated message ids and row ids). */
export function cleanUuid(value, field = 'id') {
  if (typeof value !== 'string' || !UUID_RE.test(value)) throw bad('Invalid id.', field);
  return value.toLowerCase();
}

/** Stable question slug like "ldr-002". */
export function cleanQuestionId(value) {
  if (typeof value !== 'string' || !/^[a-z0-9-]{1,40}$/.test(value)) throw bad('Invalid question.', 'questionId');
  return value;
}

/** A calendar date "YYYY-MM-DD" or null. Must be a real date, not far in the future. */
export function cleanDateOrNull(value) {
  if (value === null) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw bad('That date is invalid.', 'anniversaryDate');
  const date = new Date(`${value}T00:00:00Z`);
  const valid = !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
  const tooEarly = date.getUTCFullYear() < 1990;
  const tooLate = date.getTime() > Date.now() + 2 * 24 * 3600 * 1000;
  if (!valid || tooEarly || tooLate) throw bad('That date is invalid.', 'anniversaryDate');
  return value;
}

/**
 * A list of category slugs. Each must exist in server/config.js. Repeats are dropped.
 * An empty list is the "at least one category must be on" rule, so it gets its own friendly error.
 */
export function cleanCategories(value) {
  if (!Array.isArray(value) || value.length > 100 || value.some((slug) => typeof slug !== 'string')) {
    throw bad('Pick which categories you want.', 'categories');
  }
  const known = new Set(config.CATEGORIES.map((c) => c.slug));
  const chosen = [...new Set(value)].filter((slug) => known.has(slug));
  if (chosen.length === 0) throw new AppError('no_categories', 'Keep at least one category turned on.', { field: 'categories' });
  return config.CATEGORIES.map((c) => c.slug).filter((slug) => chosen.includes(slug));
}
