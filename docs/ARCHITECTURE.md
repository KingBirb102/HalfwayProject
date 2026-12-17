# Architecture

Everything runs on Cloudflare. Two pieces matter: the **Worker** (a small front door) and
the **Hub** (a Durable Object, the real back end).

```
 iPhone (Ayden)                      Cloudflare
 ┌────────────────────┐   HTTPS     ┌────────────────────────────────────────────┐
 │ public/ (HTML/CSS/ │ ──────────► │ Static files from public/                  │
 │ JS modules, PWA)   │             │   (security headers from public/_headers)  │
 │                    │             │                                            │
 │ state.js (store)   │  WebSocket  │ Worker  server/worker.js                   │
 │ socket.js          │ ◄─────────► │   /ws      → hand to the Hub               │
 └────────────────────┘    /ws      │   /healthz → ask the Hub                   │
 iPhone (Lynn): same                │   /admin/* → only if ADMIN_TOKEN is set    │
                                    │          │                                 │
                                    │          ▼                                 │
                                    │ Hub  server/hub.js  (ONE Durable Object)   │
                                    │   • SQLite database stored inside it       │
                                    │   • all open WebSockets                    │
                                    │   • new-day alarm (about once a minute)    │
                                    │   • ws/router.js → handlers/*.js           │
                                    │        → services/*.js → views.js          │
                                    └────────────────────────────────────────────┘
```

## Why one Hub

A Durable Object processes one thing at a time and has storage right next to it. For one
couple that makes the tricky parts easy: "first person to tap wins" and "only one answer
each" cannot race, and there is no database server to connect to, wake up, or pay for.
The cost: everything depends on that one Hub, so this is not designed for thousands of couples.

## One request, start to finish

Ayden types an answer and taps send:

1. `actions.js` adds an optimistic ("sending") bubble and calls `socket.request('submit_answer', …)`.
2. The WebSocket (opened to `/ws`) reaches the Worker, which passes it to the Hub.
3. `hub.js → webSocketMessage` hands the text to `ws/router.js`, which checks the envelope,
   the rate limit, and that the socket is signed in.
4. `handlers/submit_answer.js` validates the payload and calls `services/messages.js`.
5. `broadcast.js` loads a snapshot and sends **each phone its own view** built by `views.js`.
6. Ayden's phone gets an `ack`; Lynn's gets `daily_updated` with only `partnerHasAnswered: true`.

## The rules, each in one place

| Rule | File / function |
| --- | --- |
| Which calendar day it is | `server/services/time.js` → `computeDayKey` |
| Which 3 questions are offered | `server/services/picking.js` → `pickOptions` |
| Category weighting hook (phase 2) | `server/services/daily.js` → `getCategoryWeight` |
| Who picks first (atomic) | `server/services/daily.js` → `chooseQuestion` |
| Who may see which message | `server/views.js` → `canViewerSeeMessage` |
| Device token hashing | `server/lib/security.js` |
| Email + password login | `server/services/couples.js` → `loginAccount` (handler `ws/handlers/login.js`) |
| Push notifications (what, to whom, when) | `server/services/push.js` |
| Push encryption + VAPID signing (no libraries) | `server/lib/webpush.js` |
| Rate limits (saved so they survive sleep) | `server/lib/limiters.js`, numbers in `server/config.js` |
| All database access | `server/db.js` (queries live in `server/services/`) |

## Sleeping ("hibernation") and what it means for the code

When the phones are idle the Hub is unloaded from memory, but their connections stay open.
The next message loads it again and runs the constructor in `hub.js`. So:

- Anything that must be remembered lives in the **database** or in a **socket attachment**
  (the small note each socket carries: its random id, IP, and who is signed in).
- The list of open sockets comes from Cloudflare (`ctx.getWebSockets()`), not from a variable.
- Rate-limit lockouts are saved to the database (`meta` table) after they change.
- The phone's heartbeat is the plain text `ping`. Cloudflare answers `pong` without waking
  our code, so idle phones cost nothing and the Hub can sleep.

## Push notifications

Handlers that change the game (`choose_question`, `submit_answer`, `send_message`) call
`notifyXxx()` in `services/push.js`, which only queues a note in memory. `hub.js` sends the phone
its reply first and then calls `flushPushOutbox()`, so a slow push service never delays anyone.
The Hub's alarm also runs `sweepPushes()` for time-based ones ("new question", reminders), and
it keeps running every few minutes even when nobody is connected, as long as someone has
notifications on. Details: `docs/PUSH.md`.

## Start-up

Every time the Hub loads: bind the database → run any new migrations → load the question
file (only if it changed; a fingerprint is stored) → restore rate-limit state. If that fails,
the Hub stays up and `/healthz` reports `startupError`.

## Day rollover

While at least one phone is connected, an alarm fires about once a minute and calls
`ensureToday` for each connected couple (and, when push is on, for every couple with a subscribed phone, every 5 minutes even if nobody is connected). If the day changed, a new row is created and both
phones get `day_rolled`. Every request also checks the day itself, so a couple that opens
the app after midnight always gets the new day.

## Frontend layout

`main.js` builds the shell and picks a screen from the store. `state.js` is the single
source of truth. `socket.js` owns the connection (backoff, heartbeat, re-auth). Screens
live in `screens/`, reusable pieces in `components/`, helpers in `lib/`. The router is a
tiny hash router that also owns the bottom tab bar: Today (`/`), Messages (`/history`) and
Settings (`/settings`). The tab bar hides itself on `/welcome`. Past days come from the
`list_history` message (`server/services/history.js`, answered through `views.js`).

## Tests

| Command | What it covers |
| --- | --- |
| `npm test` | Pure rules and the full data layer against an in-memory SQLite (`tests/services.test.js`) |
| `RUN_WORKER_TESTS=1 npm test` | Also starts Cloudflare's local runtime and plays two phones over real WebSockets (`tests/worker.test.js`), including a restart |
