# Roadmap: where phases 2 to 5 plug in

Search the code for `EXTENSION POINT (phase N)` to find each hook.

## Phase 2: custom questions, categories, history

- **Custom questions "from <name>".** The `questions` table already has `source`,
  `couple_id`, and `created_by`. Add a screen to write one, a handler `add_question`, and
  include couple-owned rows in `getActivePool` (`server/services/questions.js`). Show
  "from Lynn" in the question card using `created_by`.
- **Categories page.** `config.CATEGORIES` is the list. Store per-couple weights in a new
  table (migration `002_`, a new file in `server/migrations/` that you also add to the list in `server/migrate.js`) and return them from `getCategoryWeight` in `server/services/daily.js`.
  The picker already accepts weights; today the hook returns 1.
- **Bump.** A new message type `bump` (add a handler file and a row in the router map);
  broadcast to the partner only.
- **History (basic version done in 2.2.0).** The Messages tab lists past days. Still to do: search, filter by category, favourites.
- **Reroll.** A handler that replaces `option_ids` while `chosen_question_id IS NULL`, with
  a per-day limit stored on `daily_questions`.

## Phase 3: important days

`couples.anniversary_date` already exists and is returned in the state view. It is currently set once (creator first, else the joiner) and never changed, so phase 3 needs an "edit" path, with a decision on whether either partner may change it. Add a table
`important_days` (migration `00x_`), a Settings section, and show a countdown on Today.

## Phase 4: mood faces and a widget

- Add `users.mood` + `mood_at` (or a `moods` table) and a `set_mood` handler; add
  `partnerMood` to `buildStateView` (marked in `server/views.js`).
- **Scriptable iOS widget:** add a `GET /api/widget?token=…` route in `server/worker.js` (and its path in `run_worker_first` in `wrangler.jsonc`), answered by a Hub method, returning a
  tiny JSON (partner mood, whether they answered). Use a separate long-lived widget token
  stored hashed like the device token, so the widget never holds your main token.

## Phase 5: push notifications

**Done (see `docs/PUSH.md`):** subscriptions, settings, the five kinds of notification, quiet hours, the alarm, VAPID/encryption, the service worker, the sign-up prompt and the Settings section. Still unchecked: a real iPhone and Android phone with real keys. The original plan below is kept for reference.

- Add `public/sw.js` (the first service worker), a `push_subscriptions` table, VAPID keys in
  Cloudflare secrets (Settings → Variables and Secrets), and a `subscribe_push` handler.
- A scheduled job (the Hub's alarm in `server/hub.js` already runs about once a minute while
  someone is connected; for pushes while nobody is, set a Cron Trigger in `wrangler.jsonc`
  that calls a Hub method) sends "new question" and "Lynn answered" pushes. Never put message text in a push.
- Remember iOS only allows web push for home-screen-installed apps.
- When the service worker arrives, decide on an offline cache strategy deliberately; phase 1
  avoided one so updates always load fresh.

## Principles to keep

1. Hidden-answer logic stays only in `server/views.js`.
2. New tables go in new numbered migrations; never edit old ones.
3. Tunables go in `server/config.js` or `public/js/config.js`.
4. Add a `node --test` for each new rule.
