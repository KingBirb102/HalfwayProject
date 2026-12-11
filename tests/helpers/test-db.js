/**
 * tests/helpers/test-db.js
 * Purpose:  Gives tests a throwaway in-memory SQLite database that looks exactly like the
 *           Durable Object's database to our code (see the "adapter" description in
 *           server/db.js). Uses Node's built-in node:sqlite, so tests need no install,
 *           no Postgres and no Cloudflare.
 * Used by:  tests/services.test.js
 */

import { DatabaseSync } from 'node:sqlite';
import { bindDatabase } from '../../server/db.js';
import { runMigrations } from '../../server/migrate.js';
import { seedQuestions } from '../../server/services/questions.js';

/** Creates a fresh database, plugs it into server/db.js, runs migrations and loads questions. */
export function freshDatabase({ seed = true } = {}) {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  let depth = 0;

  const adapter = {
    exec(sqlText, ...params) {
      const rows = db.prepare(sqlText).all(...params);
      return { toArray: () => rows.map((row) => ({ ...row })) };
    },
    // Nested calls use SAVEPOINTs, like a real database transaction would.
    transaction(fn) {
      const name = `sp${depth}`;
      db.exec(depth === 0 ? 'BEGIN' : `SAVEPOINT ${name}`);
      depth += 1;
      try {
        const result = fn();
        depth -= 1;
        db.exec(depth === 0 ? 'COMMIT' : `RELEASE ${name}`);
        return result;
      } catch (err) {
        depth -= 1;
        db.exec(depth === 0 ? 'ROLLBACK' : `ROLLBACK TO ${name}`);
        throw err;
      }
    },
    raw: db,
  };

  bindDatabase(adapter);
  runMigrations();
  if (seed) seedQuestions();
  return adapter;
}
