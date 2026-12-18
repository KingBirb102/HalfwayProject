/**
 * server/services/time.js
 * Purpose:  Time zone math, including THE DAY-KEY RULE (the couple's "today").
 * Used by:  services/daily.js, lib/validate.js, tests/time.test.js.
 * Depends:  Intl (built into Node). No database, no dependencies, so it's easy to test.
 */

const formatterCache = new Map();

/** Intl.DateTimeFormat objects are slow to build, so we keep one per time zone. */
function getFormatter(timeZone) {
  let formatter = formatterCache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatterCache.set(timeZone, formatter);
  }
  return formatter;
}

/** Reads the wall-clock parts (year, month, ...) of an instant in a time zone. */
function readParts(timeZone, date) {
  const parts = {};
  for (const part of getFormatter(timeZone).formatToParts(date)) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value);
  }
  if (parts.hour === 24) parts.hour = 0; // some engines print midnight as 24
  return parts;
}

/** True if `value` is a time zone name this server understands. */
export function isValidTimeZone(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 64) return false;
  try {
    getFormatter(value);
    return true;
  } catch {
    return false;
  }
}

/**
 * How far ahead of UTC a time zone is RIGHT NOW, in minutes (New York in winter = -300).
 * Calculated from Intl every time, never hard-coded, so daylight saving just works.
 */
export function getOffsetMinutes(timeZone, date = new Date()) {
  const p = readParts(timeZone, date);
  const wallClockAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const realInstant = Math.floor(date.getTime() / 1000) * 1000;
  return Math.round((wallClockAsUtc - realInstant) / 60000);
}

/** The calendar date "YYYY-MM-DD" in a time zone at a given instant. */
export function dateKeyInZone(timeZone, date = new Date()) {
  const p = readParts(timeZone, date);
  const pad = (n, width = 2) => String(n).padStart(width, '0');
  return `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)}`;
}

/** The hour of day (0-23) on the wall clock in a time zone. */
export function localHour(timeZone, date = new Date()) {
  return readParts(isValidTimeZone(timeZone) ? timeZone : 'UTC', date).hour;
}

/** Minutes since local midnight (0-1439) on the wall clock in a time zone. Used for the reminder times. */
export function localMinutesOfDay(timeZone, date = new Date()) {
  const parts = readParts(isValidTimeZone(timeZone) ? timeZone : 'UTC', date);
  return parts.hour * 60 + parts.minute;
}

/** The day after a day key: "2026-11-19" -> "2026-11-20" (handles month and year ends). */
export function nextDayKey(dayKey) {
  const date = new Date(`${dayKey}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

/**
 * THE DAY-KEY RULE
 * ----------------
 * A couple's "today" is the calendar date in whichever member's time zone is
 * currently EARLIEST, meaning the one with the SMALLEST UTC offset right now.
 *
 * Why: the new day's question should never show up before the new day has begun for
 * BOTH people. The zone furthest behind (e.g. California) is the last to hit
 * midnight, so we wait for it. For New York + California that is midnight Pacific
 * (3:00 AM Eastern).
 *
 * If only one member exists yet, that member's zone is used. If the list is empty or
 * all zones are invalid we fall back to UTC.
 *
 * @param {string[]} timeZones IANA names of the couple's members
 * @param {Date} now           injectable so tests can pick any moment
 * @returns {string} "YYYY-MM-DD"
 */
export function computeDayKey(timeZones, now = new Date()) {
  const valid = timeZones.filter(isValidTimeZone);
  if (valid.length === 0) return dateKeyInZone('UTC', now);

  let earliestZone = valid[0];
  let smallestOffset = getOffsetMinutes(valid[0], now);
  for (const zone of valid.slice(1)) {
    const offset = getOffsetMinutes(zone, now);
    if (offset < smallestOffset) {
      smallestOffset = offset;
      earliestZone = zone;
    }
  }
  return dateKeyInZone(earliestZone, now);
}
