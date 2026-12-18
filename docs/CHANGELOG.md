# Changelog

## Unreleased

### Question categories: choose them, change them, reshuffle (phase 5, part 4)
- **New:** a sign-up step where the person who creates the couple switches each question category on or off
  (everything on to begin with; at least one must stay on, with a message and a disabled Continue otherwise).
  The partner sees that choice, read-only, after joining. Existing accounts: every category stays on.
- **New:** Settings -> Question categories. Toggle and Save; the change starts the couple's next day, the other
  person is told (a one-time message, plus a note in their Settings until it starts), and the day's draw uses it.
- **New:** an underlined "Reshuffle today's questions" button under the toggles. Draws a new set from your
  newest selection (including a change still waiting for tomorrow). No limit, but not once today's question is picked.
- **Config-driven:** the categories (name, optional one-line `blurb`) come only from `CATEGORIES` in `server/config.js`.
  The phones are sent the list, so adding, renaming, reordering or removing one is a one-file edit.
- New migration `006_categories`; new messages `get_categories`, `update_categories`, `reshuffle_options`.

### Push notifications: simplified to two settings (phase 5, part 3)
- **Changed:** down from five settings to two: **partnerMessage** ("{name} sends a message") covers your
  partner picking the question, answering it, or sending a chat message -- it fires every single time,
  instantly, with no quiet hours. **reminder** ("A reminder if you haven't answered yet") now fires at up to
  three independent points in your own local day: 4:00pm, 8:45pm, and 3+ hours after your partner answers (the
  third stays quiet within 30 minutes of the other two, since those already cover that window).
  Quiet hours and the "new question" push are gone.
- New migration `005_push_simplify` folds the three retired settings into `partnerMessage` for everyone.
- Settings: the "Send a test notification" button is now a pill, to the right of **Turn off notifications**
  (renamed from "Turn off on this phone").

### Push notifications: phone side (phase 5, part 2)
- **New:** right after you create or join an account, the first time you reach Today, a sheet offers to turn on notifications (**Turn on** / **Not now**). It is asked once. On an iPhone opened in Safari (not the Home Screen app) it shows how to add the app to the Home Screen instead.
- **New:** Settings has a **Notifications** block: turn them on or off for this phone, pick which of the five kinds you want, send yourself a test. Hidden if the server has no push keys.
- **New:** `public/sw.js`, the first service worker. It only shows notifications and opens the app when tapped; it caches nothing.
- The app re-sends its subscription each time it signs in (unless you turned notifications off), and **Log out** stops notifications on that phone.
- Files: `js/lib/push.js`, `js/components/pushPrompt.js`, `js/components/notificationSettings.js`, plus styles in `css/components.css`.

### Push notifications: back end (phase 5, part 1)
- **New:** the server can send Web Push notifications (iPhone home-screen app, Android Chrome, desktop). Five kinds: new question, "partner picked", "partner answered" (your turn / revealed), chat message, and a once-a-day reminder. No text from questions, answers or chat is ever put in a push. Per-person on/off for each kind. Full description in `docs/PUSH.md`.
- New messages: `get_push_config`, `subscribe_push`, `unsubscribe_push`, `update_notification_prefs`, `send_test_push` (see `docs/PROTOCOL.md`). New error codes `push_unavailable`, `not_subscribed`.
- New migration `004_push` (tables `push_subscriptions`, `notification_prefs`, `push_log`).
- Encryption and signing are written with Web Crypto only (`server/lib/webpush.js`), tested against RFC 8291's example. `node tools/generate-vapid-keys.mjs` makes the keys.
- The Hub's alarm now also runs while nobody is connected (every 5 minutes) if anyone has notifications on, so "new question" and reminders go out on time. Quiet hours (22:00 to 08:00 for the receiver) hold those two back.
- Off by default: set `VAPID_PUBLIC_KEY`, `VAPID_SUBJECT` and the secret `VAPID_PRIVATE_KEY` to switch it on. `/admin/status` now shows push counts.

### Main tabs in the new look, and a look switch
- Today, Messages and Settings now share the startup look: Fraunces, violet pill buttons and fields, rounded cards instead of paper slips, the HalfWay logo, a Pip above each heading. All of it lives in `public/css/look-new.css`; the colours and fonts come from the same token swap as the startup (`startup.css`).
- Settings has a new "Look" block: Soft violet (new) or Classic dark (the original). It is saved on that phone only (`lib/look.js`, localStorage key `halfway.look`), nothing goes to the server. The startup screens always use the new look.
- Fixed: `--fern` and `--fern-deep` were used by the partner's chat bubble and the envelope seal but never defined, so they drew nothing. They now map to the green tokens (this also fixes the classic look).


### Startup polish, round 2
- Pip's faces are now level and centred (eyes, cheeks and ticks sit evenly either side of one centre line). Sleepy stays exactly as supplied. All of it comes from `public/js/lib/pip.js`; run `node tools/build-pip.mjs` to refresh the SVGs and the character sheet.
- Layout fix: the step's content box no longer shrinks, so long screens (account, log in, date) scroll and the buttons are never cut off. The button bar has no background any more, and a small text link sits right under its button.
- First screen: no top bar, logo and buttons nearer the edges, a bigger picture, a smaller headline close under it. Name, choice, time zone, code, log in and date screens tuned as asked.
- Browser top colour now follows the screen (theme-color is switched while the startup shows).
- Password minimum is now 4 characters, and couple codes are 4 characters (letters and numbers, case does not matter). Migration `003_short_codes` gives existing couples a new 4-character code.


- **Startup look redone** from the mock-ups: sign-up, log in, the first steps, the splash and the waking screen. Background `#2C2B3B` with a matte grain, buttons `#74647F`, text `#FFFFFF`, the logo "HalfWay" in Architects Daughter, everything else in Fraunces. The welcome screen shows the new "halfway" picture: two Pips and a dotted path. Frontend only, nothing on the server changed.
- **Pip redrawn from the supplied artwork.** The body, halo and cheek ticks are unchanged. Ten faces: neutral, happy, happier, sleepy, sad, excited, blushing, thinking, celebrating, sorry. Old names (waiting, curious, shy) still work. The art lives in `public/js/lib/pip.js`; the character sheet is `docs/PIP_CHARACTER_SHEET.html`, generated by `tools/build-pip.mjs`.
- **Every startup screen redone as picture, words, buttons**, each with its own composition (see the table in `docs/DESIGN_SYSTEM.md`). New hero pictures in `public/js/lib/scenes.js`: a clock, calendar, envelope, ticket, confetti and a two-Pip welcome card. Buttons are pill-shaped and stay on screen on short phones.
- The main tabs keep their current look. The new Pip also appears there.
- **Redo of the look** to the supplied design doc: a genuinely dark purple-black surface, purple
  as the main colour and deep green as the second. Scrapbook pieces (parchment, washi tape, arched
  pages, grain, handwriting font) are removed. Headings use IM Fell English, everything else Hanken Grotesk.
- **Companion:** a temporary, original Takodachi-inspired stand-in replaces Pip's drawing. The app
  still calls it Pip for now. Real artwork can be set in `MASCOT_IMAGES`.
- **Docs:** `docs/design-guidelines.md` and `docs/DESIGN_SYSTEM.md` are rewritten to match.
- No behaviour, data or server changes.

## 3.0.0: Email and password instead of name, code and PIN

- **Sign-in:** the welcome screen now offers **Sign up** and **I already have an account**.
  Sign-up asks for your name, email and password (replacing the PIN step), then you start a
  couple or join one with the code. Logging in needs only your email and password, on any phone.
- **The couple code** is now only needed to pair the two of you once. It is no longer part of
  signing in.
- **Removed:** the 4-digit recovery PIN, the `recover` message, and the scrypt PIN hashing.
  New message `login` (`{ email, password }`). Errors `login_failed` and `email_taken` replace
  `recover_failed`. Rate limits are per IP and per email address.
- **Passwords are stored as typed, not hashed**, by decision for this testing-scope app. They
  travel only over the secure WebSocket. Device tokens are still stored hashed. Before this is
  used beyond testing, passwords should be hashed (see `server/lib/security.js`).
- **Migration `002_email_login`:** wipes every existing couple, person, day and message (test
  data, as agreed). The question bank is kept. This runs once, automatically, when the Hub next
  starts.
- Tests: new email and password input checks, a migration test that starts from the old schema,
  and the end-to-end suite now signs up, joins, logs in on a new phone, and checks lockouts.
- Not included yet: "forgot my password" and changing a password or email.

## 2.2.0: New look, tab bar, Messages page

- **Look:** a dark scrapbook theme (see `docs/DESIGN_SYSTEM.md`). Dark plum desk, aged-parchment
  pages, gold accents, a wax seal on the sealed envelope, washi tape, torn paper slips, an arched
  question page. Fonts: IM Fell English, Caveat (pencil notes) and Hanken Grotesk. Pip is restyled
  as a paper sticker. The theme is swapped by editing the palette in `public/css/tokens.css`.
- **Tab bar:** Today, Messages, Settings. Settings is now a page, not a bottom sheet.
- **Messages page:** every past day, newest first, with both answers (when you are allowed to
  see them) and the chat tucked behind "Read more messages". New message `list_history`.
  The hidden-answer rule holds for old days: if you skipped a day, your partner's words from
  it stay sealed.
- Tests: 5 new unit tests (paging, the rule on old days, empty cases) and 1 end-to-end test.
  The browser test now also covers the tabs, the Messages page, and that a live update does
  not bounce you off a tab.
- Deploy note: no database change. Just push the files.

## 2.1.0: Anniversary question simplified

- Only the person who creates the couple is asked for the anniversary during setup.
- The person who joins is asked only AFTER joining, and only if the creator skipped it
  (new message `set_anniversary`). A date that is already set is never overwritten.
- No date at all ("unknown") is valid.
- Tests: new unit tests and a new end-to-end test for this rule. The end-to-end suite also now
  puts a time-zone change back after testing it, because that change can legitimately start a
  new day depending on the time of day the tests run.
- Deploy note: the Hub's database is unchanged, so nothing to reset. Just push the files.

## 2.0.0: Moved from Render + Neon to Cloudflare

- Hosting: one Cloudflare Worker (front door) + one Durable Object, "the Hub", on the free plan.
- Database: SQLite built into the Hub, replacing Neon Postgres. Existing test data was
  not migrated (it was discarded on purpose); the question bank reloads automatically.
- WebSockets: Cloudflare's hibernating WebSockets replace the `ws` library. Heartbeat is now
  the plain text `ping`/`pong`, answered by Cloudflare without waking the server code.
- New-day check: an alarm inside the Hub (about once a minute while someone is connected)
  replaces the server timer.
- Rate-limit lockouts are saved to the database so sleeping can't clear them.
- Security headers and CSP moved to `public/_headers`; WebSocket connections from other
  websites are refused (Origin check).
- Optional `/admin/status` and `/admin/reset` links, enabled only if you set `ADMIN_TOKEN`.
- Removed: Express, `ws`, `pg`, Render settings, the Postgres integration tests.
- Added: `wrangler.jsonc`, `tests/services.test.js` (data layer on in-memory SQLite),
  `tests/worker.test.js` (end to end on Cloudflare's local runtime).
- Docs: DEPLOY, ARCHITECTURE, DATA_MODEL, DEBUGGING, README rewritten for Cloudflare.
- The browser app itself is unchanged apart from the heartbeat (`public/js/socket.js`).

## 1.0.0 (0.1.0 in the first notes): Phase 1 on Render + Neon

- Pairing with couple code, scrypt-hashed recovery PIN, device tokens (hashed on the server)
- Daily question: server-picked options, earliest-time-zone day key, atomic first-to-pick
- Hidden answers until both answered, enforced in `server/views.js`
- Chat, editing own messages, depth meter, sealed envelope reveal
- Installable PWA (no service worker yet)
- WebSocket protocol with reconnect, heartbeat, optimistic sending
- Migrations, question seeding, `/healthz`
- 63 automated tests (including real-database integration tests)

Known deviations from the brief:
- The onboarding screens run in this order: welcome, name, create-or-join, [code], time zone, PIN, together, [share], [home-screen guide], finish.
