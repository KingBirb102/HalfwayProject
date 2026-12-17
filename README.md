# Halfway (placeholder name)

A tiny private web app for two people. Every day it offers three questions. One of you
picks one, you both answer privately, and answers stay hidden until **both** of you have
answered. Then you talk about it.

Built for one couple (Ayden in New York, Lynn in California), phase 1 of 5.
It runs entirely on Cloudflare's free plan: no separate server, no separate database.

## What phase 1 includes

- Sign up with an email and password, then log in on any phone (no codes to remember)
- Pairing with an 8-character couple code, which is only needed once, to link your two accounts
- A new question every day, following the **earliest** time zone of the two of you
- Server-picked options (3 per day, no repeats until the pool runs out)
- First person to tap picks the question for both of you
- Hidden answers until both have answered (enforced on the server, not just hidden on screen)
- Chat after the reveal, editing your own messages, "depth meter" while you type
- Installable on an iPhone home screen (PWA), no app store

## Push notifications

New accounts are offered notifications on the Today screen, and Settings has the switches. They stay
off until you add keys to the server (see `docs/PUSH.md`). The only service worker (`public/sw.js`) is
for notifications; it caches nothing. On iPhone they only work from the Home Screen app.

## What is NOT in phase 1

Custom questions, history, rerolls, important days, mood faces, widgets, push
notifications. See `docs/ROADMAP.md` for where each one plugs in. The only service worker is
the one for push notifications; it caches nothing.

## Deploying

Follow `docs/DEPLOY.md`: upload to GitHub in the browser, connect the repo to Cloudflare in
the browser. No command line.

## Running it on your own computer (optional)

You do not need this to deploy. With Node 22 or newer installed:

1. `npm install`
2. `npm run dev`
3. Open http://localhost:8787 (the data is kept in a hidden `.wrangler` folder; delete it to start fresh)

## Running the tests

- `npm test` runs the fast tests: day key, question picking, hidden-answer rules, security
  helpers, and every game rule against an in-memory SQLite database.
- `RUN_WORKER_TESTS=1 npm test` additionally starts Cloudflare's local runtime and plays two
  fake phones through the whole app over real WebSockets, including a restart (about a minute).

## Folder map

| Folder / file | What lives there |
| --- | --- |
| `wrangler.jsonc` | Cloudflare settings: name, the Hub, where the website files are |
| `server/worker.js` | The front door: `/ws`, `/healthz`, optional `/admin/*` |
| `server/hub.js` | The Hub: the database, live connections, and the new-day alarm |
| `server/views.js` | The single gate for hidden answers |
| `server/services/` | The rules: day key (`time.js`), picking (`picking.js`), couples, daily, messages |
| `server/ws/` | WebSocket router and one handler file per message type |
| `server/migrations/` | Numbered database setup steps, applied automatically |
| `public/` | Everything the phone loads: HTML, CSS, plain JavaScript modules, icons, `_headers` |
| `server/services/push.js`, `server/lib/webpush.js` | Push notifications: who gets what and when, and the encryption (`docs/PUSH.md`) |
| `data/questions.json` | The question bank (see `docs/QUESTION_BANK.md`) |
| `tests/` | `node --test` tests |
| `tools/` | `build-pip.mjs`: writes Pip's SVG files and the character sheet from `public/js/lib/pip.js`; `generate-vapid-keys.mjs`: makes the push keys |
| `docs/` | Architecture, protocol, data model, design system, roadmap, deploy, debugging |

## Honest status

Automated tests pass, including the whole app running on Cloudflare's local runtime with
two fake phones, and the screens were driven with two emulated iPhones in a headless browser.
What has **not** been checked: a real deploy to your Cloudflare account, a real iPhone in
Safari (keyboard behaviour, home-screen mode), and the Google Fonts (blocked in the build
environment, so the fallback fonts were what got screenshotted). See `docs/DEBUGGING.md`
for what to send back if something looks off.

## A note on passwords

For this version (a two-person testing app), passwords are stored exactly as typed, not hashed.
They are only sent over the secure connection (WebSocket over HTTPS), and logins are rate
limited. Before the app is used by anyone else, hash them (for example with scrypt, as the old
PIN code did). Device tokens are already stored hashed.

## A note on security (XSS, once, in plain words)

"XSS" means someone sneaking their own code into a page by typing it into a text box, so
it runs on the other person's phone. This app prevents it two ways: all user text is put
on screen with `textContent` (the browser treats it as plain text, never as code), and a
Content-Security-Policy header (in `public/_headers`) tells the browser to run only scripts
from this site. Never change the code to use `innerHTML` with user text.
