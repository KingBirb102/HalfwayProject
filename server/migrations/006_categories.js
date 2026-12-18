/**
 * server/migrations/006_categories.js
 * Lets each couple choose which question categories they want.
 *
 * One row per couple, created only when somebody actually chooses. NO ROW means "every category
 * in server/config.js is on", which is exactly what every couple that existed before this
 * migration should get, and it means we never copy the category list into the database.
 *
 *   enabled       JSON list of category slugs in effect now. NULL = every category in the config.
 *   pending       JSON list that takes over on a later day (a change made in Settings waits for
 *                 the next day), or NULL when nothing is waiting.
 *   pending_from  the first day_key ("YYYY-MM-DD") the pending list applies to.
 *   pending_by    who asked for the pending change (so their partner can be told).
 *   pending_at    when they asked.
 *   chosen_by     who made the first choice while signing up (the partner sees it, read-only).
 */

export const migration = {
  id: '006_categories',
  statements: [
    `CREATE TABLE couple_categories (
       couple_id    TEXT PRIMARY KEY REFERENCES couples(id) ON DELETE CASCADE,
       enabled      TEXT,
       pending      TEXT,
       pending_from TEXT,
       pending_by   TEXT REFERENCES users(id) ON DELETE SET NULL,
       pending_at   TEXT,
       chosen_by    TEXT REFERENCES users(id) ON DELETE SET NULL,
       updated_at   TEXT NOT NULL
     )`,
  ],
};
