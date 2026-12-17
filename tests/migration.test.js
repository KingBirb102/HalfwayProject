/**
 * tests/migration.test.js
 * Purpose:  Starts from the OLD (phase 1, PIN-based) database with real-looking rows, runs the
 *           new migration, and checks that test accounts are wiped while the question bank stays.
 *           This is the step most likely to go wrong on a live database, so it gets its own test.
 * Run with: npm test
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { bindDatabase, all, get, run } from '../server/db.js';
import { runMigrations } from '../server/migrate.js';
import { migration as m001 } from '../server/migrations/001_init.js';
import { migration as m003 } from '../server/migrations/003_short_codes.js';
import { seedQuestions } from '../server/services/questions.js';

test('migration 002 wipes old couples and messages, keeps the questions, and drops the PIN column', () => {
  // 1. Build the old database exactly as phase 1 left it.
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  bindDatabase({
    exec: (sqlText, ...params) => {
      const rows = db.prepare(sqlText).all(...params);
      return { toArray: () => rows.map((r) => ({ ...r })) };
    },
    transaction: (fn) => {
      db.exec('BEGIN');
      try {
        const result = fn();
        db.exec('COMMIT');
        return result;
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },
  });
  run('CREATE TABLE IF NOT EXISTS schema_migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  run('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
  for (const statement of m001.statements) run(statement);
  run("INSERT INTO schema_migrations (id, applied_at) VALUES ('001_init', 'x')");
  seedQuestions();
  run("INSERT INTO meta (key, value) VALUES ('limiters', '{}')");

  run("INSERT INTO couples (id, code, created_at) VALUES ('c1', 'ABCDEFGH', 'x')");
  run("INSERT INTO users (id, couple_id, display_name, timezone, token_hash, recovery_pin_hash, created_at, last_seen_at) VALUES ('u1', 'c1', 'Ayden', 'America/New_York', 'tok', 'scrypt$a$b', 'x', 'x')");
  run("INSERT INTO daily_questions (id, couple_id, day_key, option_ids, created_at) VALUES ('d1', 'c1', '2026-11-19', '[]', 'x')");
  run("INSERT INTO messages (id, daily_question_id, user_id, kind, body, created_at) VALUES ('m1', 'd1', 'u1', 'answer', 'hello', 'x')");
  assert.equal(get('SELECT count(*) AS n FROM users').n, 1);

  // 2. Run the app's migrations, which now include 002.
  runMigrations();

  // 3. Test accounts and their days are gone; the question bank is not.
  assert.equal(get('SELECT count(*) AS n FROM couples').n, 0);
  assert.equal(get('SELECT count(*) AS n FROM users').n, 0);
  assert.equal(get('SELECT count(*) AS n FROM daily_questions').n, 0);
  assert.equal(get('SELECT count(*) AS n FROM messages').n, 0);
  assert.equal(get('SELECT count(*) AS n FROM questions').n, 24);
  assert.equal(get("SELECT count(*) AS n FROM meta WHERE key = 'limiters'").n, 0);

  // 4. The new users table has email + password and no PIN.
  const columns = all('PRAGMA table_info(users)').map((c) => c.name);
  assert.ok(columns.includes('email') && columns.includes('password'));
  assert.ok(!columns.includes('recovery_pin_hash'));

  // 5. Email is unique.
  run("INSERT INTO couples (id, code, created_at) VALUES ('c2', 'ZXCVBNMK', 'x')");
  run("INSERT INTO users (id, couple_id, display_name, email, password, timezone, token_hash, created_at, last_seen_at) VALUES ('u2', 'c2', 'Lee', 'a@b.co', 'pw', 'UTC', 't2', 'x', 'x')");
  assert.throws(() => run("INSERT INTO users (id, couple_id, display_name, email, password, timezone, token_hash, created_at, last_seen_at) VALUES ('u3', 'c2', 'Kim', 'a@b.co', 'pw', 'UTC', 't3', 'x', 'x')"));

  // 6. Running again changes nothing.
  runMigrations();
  assert.equal(all('SELECT id FROM schema_migrations').length, 5);

  // 7. Migration 003 gave a leftover 8-character code a new 4-character one from the alphabet,
  //    and left a 4-character code alone. (Run its statement by hand: 002 had wiped the old rows.)
  run("INSERT INTO couples (id, code, created_at) VALUES ('c8', 'ABCDEFGH', 'x')");
  run("INSERT INTO couples (id, code, created_at) VALUES ('c4', 'ZXCV', 'x')");
  for (const statement of m003.statements) run(statement);
  assert.match(get("SELECT code FROM couples WHERE id = 'c8'").code, /^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{4}$/);
  assert.equal(get("SELECT code FROM couples WHERE id = 'c4'").code, 'ZXCV');
});
