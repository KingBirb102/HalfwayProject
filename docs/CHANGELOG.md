# Changelog

## Unreleased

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
