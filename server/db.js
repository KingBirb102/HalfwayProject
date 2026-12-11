/**
 * server/db.js
 * Purpose:  The one place that talks to the database. The database is the SQLite that
 *           lives INSIDE the Hub Durable Object (ctx.storage.sql), so there is no network,
 *           no connection string and no pool: queries are plain function calls.
 * Used by:  every file in server/services/, server/migrate.js, server/hub.js
 * Depends:  nothing (it is handed a database "adapter" by hub.js or by the tests)
 *
 * What an adapter looks like (so the same service code runs on Cloudflare AND in tests):
 *   {
 *     exec(sqlText, ...params) -> { toArray(): object[] }   // runs ONE statement; `?` placeholders
 *     transaction(fn)          -> fn()'s result             // all-or-nothing; throws roll back
 *   }
 *
 * WHY EVERYTHING HERE IS SYNCHRONOUS:
 *   Durable Object SQLite calls do not wait. While one request is between two queries
 *   and has no `await` in between, nothing else can run. That makes "check then change"
 *   safe, and it is why we no longer need row locks. (scrypt PIN hashing IS async, so
 *   services hash first, then do their database work in one synchronous step.)
 *
 * RULES FOR WRITING SQL IN THIS PROJECT
 *   - Values always go in as `?` parameters. Never glue user text into a SQL string.
 *   - Timestamps are ISO-8601 text made in JavaScript (see nowIso), ids are UUID text.
 *   - To know whether an UPDATE/INSERT changed anything, end it with RETURNING and
 *     check whether any row came back.
 */

let adapter = null;

/** Called once by hub.js (or a test) before any query runs. */
export function bindDatabase(newAdapter) {
  adapter = newAdapter;
}

function requireAdapter() {
  if (!adapter) throw new Error('Database is not ready yet');
  return adapter;
}

/** Runs a statement and returns every row as a plain object. */
export function all(sqlText, ...params) {
  return requireAdapter().exec(sqlText, ...params).toArray();
}

/** Runs a statement and returns the first row, or undefined. */
export function get(sqlText, ...params) {
  return all(sqlText, ...params)[0];
}

/** Runs a statement you don't need rows from (the result is still fully consumed). */
export function run(sqlText, ...params) {
  all(sqlText, ...params);
}

/** Runs `fn` as ONE all-or-nothing unit. If `fn` throws, nothing it wrote is kept. */
export function transaction(fn) {
  return requireAdapter().transaction(fn);
}

/** The current time as text, e.g. "2026-12-10T18:30:00.000Z". */
export function nowIso(now = new Date()) {
  return now.toISOString();
}

/** A fresh random id. */
export function newId() {
  return crypto.randomUUID();
}

/**
 * Is this error a "that value must be unique" failure? SQLite words it like
 *   "UNIQUE constraint failed: couples.code"
 *   "UNIQUE constraint failed: index 'users_couple_name_idx'"
 * `hint` narrows it to one column or index.
 */
export function isUniqueViolation(err, hint) {
  const message = err && err.message ? String(err.message) : '';
  if (!message.includes('UNIQUE constraint failed')) return false;
  return hint ? message.includes(hint) : true;
}
