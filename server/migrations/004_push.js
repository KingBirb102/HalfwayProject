/**
 * server/migrations/004_push.js
 * Push notifications (phase 5, back end). Three small tables:
 *
 *   push_subscriptions   one row per phone/browser that said "yes, notify me". `endpoint` is
 *                        the address of the push service (Apple / Google / Mozilla) for that
 *                        install; p256dh + auth are the keys used to encrypt for it.
 *   notification_prefs   which kinds of notification a person wants. No row = all defaults (on).
 *   push_log             "we already dealt with this": one row per (person, kind, thing) so a
 *                        notification is never sent twice, even if the alarm runs again or the
 *                        Hub restarts. Old rows are pruned by services/push.js.
 */

export const migration = {
  id: '004_push',
  statements: [
    `CREATE TABLE push_subscriptions (
       id              TEXT PRIMARY KEY,
       user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
       endpoint        TEXT NOT NULL UNIQUE,
       p256dh          TEXT NOT NULL,
       auth            TEXT NOT NULL,
       user_agent      TEXT,
       created_at      TEXT NOT NULL,
       last_success_at TEXT,
       failure_count   INTEGER NOT NULL DEFAULT 0
     )`,
    `CREATE INDEX push_subscriptions_user_idx ON push_subscriptions (user_id)`,

    `CREATE TABLE notification_prefs (
       user_id          TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
       new_question     INTEGER NOT NULL DEFAULT 1,
       question_chosen  INTEGER NOT NULL DEFAULT 1,
       partner_answered INTEGER NOT NULL DEFAULT 1,
       partner_message  INTEGER NOT NULL DEFAULT 1,
       reminder         INTEGER NOT NULL DEFAULT 1,
       updated_at       TEXT NOT NULL
     )`,

    `CREATE TABLE push_log (
       user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
       kind       TEXT NOT NULL,
       ref        TEXT NOT NULL,
       created_at TEXT NOT NULL,
       PRIMARY KEY (user_id, kind, ref)
     )`,
    `CREATE INDEX push_log_created_idx ON push_log (created_at)`,
  ],
};
