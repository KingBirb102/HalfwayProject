/**
 * server/migrations/005_push_simplify.js
 * Simplifies notifications to just two settings: `partner_message` (your partner picks,
 * answers, or writes to you) and `reminder` (a nudge if you haven't answered). The three
 * separate settings 004_push added (new_question, question_chosen, partner_answered) are
 * folded into partner_message; anyone's old `reminder` choice is kept as-is.
 *
 * Rebuilds the table rather than using ALTER TABLE ... DROP COLUMN, so this works on any
 * SQLite version. push_log keeps its shape; its `ref` values for reminders now carry a
 * suffix (":1600", ":2045", ":partner3h") for the three trigger points -- old rows are
 * just stale data that the regular 30-day sweep clears out on its own.
 */

export const migration = {
  id: '005_push_simplify',
  statements: [
    `CREATE TABLE notification_prefs_new (
       user_id         TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
       partner_message INTEGER NOT NULL DEFAULT 1,
       reminder        INTEGER NOT NULL DEFAULT 1,
       updated_at      TEXT NOT NULL
     )`,
    `INSERT INTO notification_prefs_new (user_id, partner_message, reminder, updated_at)
       SELECT user_id, 1, reminder, updated_at FROM notification_prefs`,
    `DROP TABLE notification_prefs`,
    `ALTER TABLE notification_prefs_new RENAME TO notification_prefs`,
  ],
};
