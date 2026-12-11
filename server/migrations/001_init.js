/**
 * server/migrations/001_init.js
 * Phase 1 schema (SQLite). Future phases ADD files (002_..., 003_...) and never edit this one.
 *
 * Notes for readers:
 *   - ids are UUID text made in JavaScript.
 *   - timestamps are ISO-8601 text made in JavaScript, so they sort correctly as text.
 *   - dates (day_key, anniversary_date) are "YYYY-MM-DD" text.
 *   - true/false are stored as 1/0.
 *   - option_ids is a JSON array text, e.g. '["con-001","fun-002","ldr-003"]'.
 *   - messages has no separate counter column: SQLite's built-in `rowid` counts up in the
 *     order rows are inserted, and we sort by it ("seq" in the old Postgres version).
 */

export const migration = {
  id: '001_init',
  statements: [
    `CREATE TABLE couples (
       id               TEXT PRIMARY KEY,
       code             TEXT NOT NULL UNIQUE,
       anniversary_date TEXT,
       created_at       TEXT NOT NULL
     )`,

    `CREATE TABLE users (
       id                TEXT PRIMARY KEY,
       couple_id         TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
       display_name      TEXT NOT NULL,
       timezone          TEXT NOT NULL,
       token_hash        TEXT NOT NULL,
       recovery_pin_hash TEXT NOT NULL,
       created_at        TEXT NOT NULL,
       last_seen_at      TEXT NOT NULL
     )`,
    `CREATE UNIQUE INDEX users_token_hash_idx ON users (token_hash)`,
    `CREATE INDEX users_couple_idx ON users (couple_id)`,
    // Names must differ inside a couple (case-insensitive) because recovery uses the name.
    `CREATE UNIQUE INDEX users_couple_name_idx ON users (couple_id, lower(display_name))`,

    `CREATE TABLE questions (
       id         TEXT PRIMARY KEY,
       category   TEXT NOT NULL,
       text       TEXT NOT NULL,
       source     TEXT NOT NULL DEFAULT 'builtin',
       couple_id  TEXT REFERENCES couples(id) ON DELETE CASCADE,
       created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
       active     INTEGER NOT NULL DEFAULT 1
     )`,
    `CREATE INDEX questions_active_idx ON questions (active, category)`,

    `CREATE TABLE daily_questions (
       id                 TEXT PRIMARY KEY,
       couple_id          TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
       day_key            TEXT NOT NULL,
       option_ids         TEXT NOT NULL,
       chosen_question_id TEXT REFERENCES questions(id),
       chosen_by          TEXT REFERENCES users(id) ON DELETE SET NULL,
       chosen_at          TEXT,
       created_at         TEXT NOT NULL,
       UNIQUE (couple_id, day_key)
     )`,

    `CREATE TABLE messages (
       id                TEXT PRIMARY KEY,
       daily_question_id TEXT NOT NULL REFERENCES daily_questions(id) ON DELETE CASCADE,
       user_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
       kind              TEXT NOT NULL CHECK (kind IN ('answer', 'chat')),
       body              TEXT NOT NULL,
       created_at        TEXT NOT NULL,
       edited_at         TEXT,
       deleted_at        TEXT
     )`,
    // One 'answer' per person per day.
    `CREATE UNIQUE INDEX messages_one_answer_idx ON messages (daily_question_id, user_id) WHERE kind = 'answer'`,
    `CREATE INDEX messages_daily_idx ON messages (daily_question_id)`,
  ],
};
