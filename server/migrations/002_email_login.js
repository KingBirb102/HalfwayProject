/**
 * server/migrations/002_email_login.js
 * Switches sign-in from "couple code + name + PIN" to "email + password".
 *
 * This is a one-time reset, agreed for a testing-only app: it deletes every couple, person,
 * day and message (the question bank in `questions` is kept). Then it rebuilds `users`
 * without the recovery PIN and with an email and password. SQLite cannot add a NOT NULL
 * column without a default, so rebuilding the (now empty) table is the clean way.
 *
 * Passwords are stored as typed (no hashing), by decision. See server/lib/security.js.
 */

export const migration = {
  id: '002_email_login',
  statements: [
    // 1. Wipe test data, children first so the foreign keys are happy.
    'DELETE FROM messages',
    'DELETE FROM daily_questions',
    'DELETE FROM users',
    'DELETE FROM couples',
    "DELETE FROM meta WHERE key = 'limiters'", // saved lockouts belonged to the old codes

    // 2. Rebuild users: no recovery_pin_hash, add email + password.
    'DROP TABLE users',
    `CREATE TABLE users (
       id           TEXT PRIMARY KEY,
       couple_id    TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
       display_name TEXT NOT NULL,
       email        TEXT NOT NULL,
       password     TEXT NOT NULL,
       timezone     TEXT NOT NULL,
       token_hash   TEXT NOT NULL,
       created_at   TEXT NOT NULL,
       last_seen_at TEXT NOT NULL
     )`,
    'CREATE UNIQUE INDEX users_email_idx ON users (email)',
    'CREATE UNIQUE INDEX users_token_hash_idx ON users (token_hash)',
    'CREATE INDEX users_couple_idx ON users (couple_id)',
    // Names still differ inside a couple, so the two of you are easy to tell apart.
    'CREATE UNIQUE INDEX users_couple_name_idx ON users (couple_id, lower(display_name))',
  ],
};
