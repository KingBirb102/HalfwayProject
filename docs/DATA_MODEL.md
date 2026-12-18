# Data model

The database is **SQLite stored inside the Hub** (a Cloudflare Durable Object). Tables are
created by numbered migrations in `server/migrations/` (written as small JavaScript files
holding SQL). `server/migrate.js` runs any it hasn't run yet each time the Hub starts and
records them in `schema_migrations`.

**Never edit a migration that has run. Add a new numbered file, and add it to the list in `server/migrate.js`.**

```
couples 1 ──< users (max 2 per couple)
couples 1 ──< daily_questions >── 1 questions
daily_questions 1 ──< messages >── 1 users
users 1 ──< push_subscriptions (one per phone/browser)
users 1 ── 1 notification_prefs (optional; no row = everything on)
users 1 ──< push_log (which notifications were already handled)
couples 1 ── 1 couple_categories (optional; no row = every category on)
meta: small key/value notes (question-file fingerprint, saved rate-limit lockouts)
```

## Conventions

- ids are random UUID text made in JavaScript; timestamps are ISO-8601 text
  (`2026-12-10T18:30:00.000Z`); dates are `YYYY-MM-DD` text; true/false is `1`/`0`.
- Safe "check then change" is easy here: the Hub runs one request at a time and SQL calls
  don't wait, so nothing slips in between. The important rules are also enforced by the
  database itself (unique indexes, one-statement updates), as a second layer.

## Tables

**couples**: `id`, `code` (unique, 8 chars from an alphabet without 0/O/1/I/L), `anniversary_date` (optional, used in phase 3), `created_at`.

`anniversary_date` has one source of truth: this column. Empty (NULL) means "unknown" and is valid. Only the person who creates the couple is asked up front. The second person is asked after joining, and only if it is still empty. The rule is one statement (`UPDATE … WHERE anniversary_date IS NULL`), so once set it is never overwritten. There is no way to change it afterwards yet; that belongs to phase 3 (important days).

**users**: `id`, `couple_id`, `display_name`, `email` (unique, stored lowercased), `password` (stored as typed, not hashed, by decision for this testing-scope app; see `server/lib/security.js`), `timezone` (IANA name), `token_hash` (SHA-256 of the device token, unique), `created_at`, `last_seen_at`. Names must differ within a couple, case-insensitively (a unique index on `lower(display_name)`), so you are easy to tell apart. Migration `002_email_login` wiped the old test accounts and dropped the recovery PIN column.

**questions**: `id` (stable slug like `ldr-002`), `category`, `text`, `source` (`builtin` now, `custom` in phase 2), `couple_id` (NULL = everyone), `created_by`, `active` (1/0). Rows are never deleted. Removing a question from the JSON sets `active=0`, so past days keep their text.

**daily_questions**: one per couple per day. `UNIQUE (couple_id, day_key)` makes creation safe to repeat. `option_ids` is a JSON list of the 3 offered ids. `chosen_question_id/chosen_by/chosen_at` are filled by one statement, `UPDATE … WHERE chosen_question_id IS NULL`, so only one person's pick can ever win.

**messages**: `kind` is `answer` or `chat`. A partial unique index allows only one `answer` per person per day. Order is SQLite's built-in `rowid` (counts up as rows are added). `id` is supplied by the phone (UUID) so retries are idempotent. `deleted_at` is reserved; deleting is out of scope.

**meta**: `key`, `value`. Keys in use: `questions_fingerprint` (so the question file is only rewritten when it changes) and `limiters` (rate-limit lockouts, so they survive the Hub sleeping).

**push_subscriptions** (migration `004_push`): `id`, `user_id`, `endpoint` (unique; the push service address for one install), `p256dh` + `auth` (the keys used to encrypt for it), `user_agent`, `created_at`, `last_success_at`, `failure_count`. A person keeps at most 5; subscribing again from the same phone refreshes the row, and if someone else signs in on that phone it moves to them. Deleted when a send gets 404/410 or fails 8 times in a row.

**notification_prefs**: `user_id` plus one 1/0 column per setting (`partner_message`, `reminder`). A missing row means both on. Migration `005_push_simplify` rebuilt this table down to just these two columns (it originally had three more, since folded into `partner_message`).

**couple_categories**: one row per couple, made only when somebody chooses (so every couple from before the feature has no row, which means every category in `server/config.js` is on). `enabled` is a JSON list of slugs in effect (NULL = everything, which is also what "all on" is saved as, so categories added to the config later reach those couples automatically). `pending` / `pending_from` / `pending_by` / `pending_at` hold a change made in Settings that starts on a later day; the first draw of that day promotes it. `chosen_by` is who picked at sign-up. Slugs not in the config are ignored. Migration `006_categories`.

**push_log**: `(user_id, kind, ref)` is the primary key. `kind` is always `reminder` (the only one that ever needs this -- `partner_message` fires every time, with no dedupe). `ref` is the day's id plus which of the three reminder triggers it was (`<dailyId>:1600`, `<dailyId>:2045` or `<dailyId>:partner3h`), so each of the three can fire once a day independently. A row means "this one was already sent", written before sending so nothing goes out twice. Rows older than 30 days are deleted by the sweep.

See `docs/PUSH.md`.

## Day key

`day_key` is a calendar date. It is the date in the **earliest** time zone of the two
people, meaning the one with the smallest current UTC offset (Los Angeles at UTC-8 beats
New York at UTC-5). In practice the new day starts when midnight arrives in the zone that
reaches it last, so the previous question stays open until it is a new day for both of you
(3 a.m. in New York). The offset is recomputed from `Intl` every time, so daylight-saving
changes are handled. See `server/services/time.js` and `tests/time.test.js`.

## Free-plan write budget

Cloudflare's free plan limits database rows written per day. The app is careful: it does
not rewrite the questions on each start, updates `last_seen_at` at most every 5 minutes,
and only saves rate-limit state when it changes.

## Looking at your data (Data Studio)

The tables above live inside the Hub, not in D1, so look for them here instead:

1. Cloudflare dashboard → **Durable Objects** (it may sit under **Workers & Pages** or **Storage & databases**).
2. Click the namespace for **Hub** (it may be shown as `halfway-Hub`).
3. Click **Data Studio**.
4. When it asks for the object, choose the **name** option and type `hub` (all lowercase).
5. Click a table in the list to browse it, or use the **Query** tab to run SQL, for example
   `SELECT id, display_name, timezone, last_seen_at FROM users;` or
   `SELECT count(*) FROM messages;`

Things to know: Data Studio is marked Beta, needs Editor access to the Worker (you own it,
so you have that), and it talks to the live app: queries count toward your free-plan
limits and are recorded in Cloudflare's audit log. Treat it like production: look freely,
but **do not edit or delete rows by hand** unless you know why. Prefer `/admin/reset` for
wiping. Also, it will show message text, including your partner's answer before you have
answered, which the app itself never does. Looking defeats the point of the game, so
stick to counts or the `users` table.

## Wiping test data

Use the optional `/admin/reset` link (see `docs/DEPLOY.md` step 7), or delete the local
`.wrangler` folder when running on your own computer.

## Backups

The data lives only inside the Hub on Cloudflare. Cloudflare keeps point-in-time recovery
for SQLite Durable Objects, but I could not verify the details or how to trigger a restore
without a command line. If your history matters to you, treat that as not yet guaranteed.
