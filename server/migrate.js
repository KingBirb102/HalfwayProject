/**
 * server/migrate.js
 * Purpose:  Brings the database up to date. Each migration (server/migrations/NNN_name.js)
 *           runs once, in order, and is recorded in `schema_migrations` so it never repeats.
 *           Also holds a tiny `meta` table (key/value) used for small bookkeeping such as
 *           "which version of the question file was last loaded" and saved rate-limit state.
 * Used by:  server/hub.js (every time the Hub starts up)
 * Depends:  db.js, migrations/*.js
 *
 * To change the database later: add a NEW file (002_something.js), add it to the list
 * below, and deploy. NEVER edit a migration that has already run.
 *
 * A Durable Object is a single instance, so there is no "two servers migrating at once"
 * problem and no lock is needed (the old Postgres version needed an advisory lock).
 */

import { all, get, run, transaction, nowIso } from './db.js';
import { migration as m001 } from './migrations/001_init.js';
import { migration as m002 } from './migrations/002_email_login.js';
import { migration as m003 } from './migrations/003_short_codes.js';
import { migration as m004 } from './migrations/004_push.js';
import { migration as m005 } from './migrations/005_push_simplify.js';
import { migration as m006 } from './migrations/006_categories.js';

// EXTENSION POINT (phases 2-5): import each new migration and add it to the end of this list.
const MIGRATIONS = [m001, m002, m003, m004, m005, m006];

export function runMigrations() {
  run(`CREATE TABLE IF NOT EXISTS schema_migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL)`);
  run(`CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)`);

  const done = new Set(all('SELECT id FROM schema_migrations').map((row) => row.id));
  for (const migration of MIGRATIONS) {
    if (done.has(migration.id)) continue;
    transaction(() => {
      for (const statement of migration.statements) run(statement);
      run('INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)', migration.id, nowIso());
    });
    console.log(`[migrate] applied ${migration.id}`);
  }
}

/** Reads a small saved value (or null). */
export function getMeta(key) {
  const row = get('SELECT value FROM meta WHERE key = ?', key);
  return row ? row.value : null;
}

/** Saves a small value, replacing any old one. */
export function setMeta(key, value) {
  run('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);
}
