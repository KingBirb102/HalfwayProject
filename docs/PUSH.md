# Push notifications

Both halves are built: the server (what it sends and when) and the phone side (the service worker,
the sign-up prompt and the Settings switches). This page covers both and how to switch it on.

## What gets sent

Just two settings, each on until a person switches it off:

| Setting | Label on screen | Who gets it | When |
| --- | --- | --- | --- |
| `partnerMessage` | "{name} sends a message" | the partner | **Every single time**, instantly, no quiet hours: your partner picks today's question, answers it, or sends a chat message. A later one replaces an earlier one still on the phone's screen. |
| `reminder` | "A reminder if you haven't answered yet" | whoever hasn't finished today's question | At up to three points in **your own** local day (see below). Each can fire at most once per day, independently of the others. |

Plus a `test` push (no setting; the "Send a test notification" button in Settings, ignores your
other settings).

**No question, answer or message text is ever in a push**, only things like "Ayden sent you a
message." (A push passes through Apple's or Google's servers; it is encrypted, but they see that
it exists.)

### The reminder's three trigger points

All three check "have you answered today's question yet?" at the moment they would fire, and do
nothing if you have. Each is its own independent flag for the day, so more than one can fire on a
day you're slow to answer.

1. **4:00pm**, your local time.
2. **8:45pm**, your local time.
3. **Your partner answered 3+ hours ago.** This one stays quiet within 30 minutes of either fixed
   time above (15:30–16:30 or 20:15–21:15 your local time) -- those two already cover that window,
   so this is only the "in-between" nudge.

## How it works

```
 game handler (choose / answer / chat)         Hub alarm (every 1 min if a phone is connected,
   └─ notifyPartner(): writes a note to an       every 5 min if nobody is but notifications are on)
      in-memory OUTBOX and returns                 ├─ sweepPushes(): the reminder's 3 trigger points
 hub.js: the phone's reply goes out first,         └─ flushPushOutbox()
   THEN flushPushOutbox() runs
        │
        ▼
 services/push.js deliverToUser ──► lib/webpush.js: encrypt (RFC 8291) + sign (VAPID, RFC 8292)
        └─► POST to the phone's push service (Apple / Google / Mozilla / Microsoft) ──► phone
```

- **partnerMessage never dedupes:** every pick, answer and message queues its own push, right
  away, regardless of time of day.
- **reminder never repeats itself:** the `push_log` table holds one row per (person, trigger, day)
  -- the row is written *before* sending, so a restart or a repeated alarm cannot double-send any
  one of the three triggers. A failed send is not retried later.
- **Dead phones:** HTTP 404/410 means the phone un-subscribed, so we delete it. Any other
  failure counts against it (`failure_count`); after `PUSH_MAX_FAILURES` (8) in a row it is deleted.
  Network errors, 429 and 5xx get one retry first.
- **No library:** `server/lib/webpush.js` uses only Web Crypto and `fetch`, because the usual
  `web-push` package needs Node-only modules that don't run on Cloudflare. The encryption is
  tested against the official RFC 8291 example (`tests/webpush.test.js`) and was also decrypted
  by an independent implementation (Python `http_ece`).
- **Only real push services:** the phone tells us *where* to POST, so a subscription is accepted
  only if it is `https` and on a known push host (`config.PUSH_ENDPOINT_HOST_SUFFIXES`). Otherwise
  a signed-in person could make our server call any website.
- **Write budget:** a successful send writes to the database only if it changes something
  (first success, or recovering from failures). The alarm does reads only, unless something is due.

All the numbers (the two fixed reminder times, the 3-hour delay, the 30-minute exclusion, sweep interval, limits) are in `server/config.js`
under "Push notifications".

## Switching it on (deploy)

1. On any computer with Node 22+: `node tools/generate-vapid-keys.mjs`. Keep the output.
2. In `wrangler.jsonc`, fill in `vars`: `VAPID_PUBLIC_KEY` (the public key) and `VAPID_SUBJECT`
   (`mailto:you@example.com`; Apple rejects pushes without a contact address). Commit.
3. Cloudflare dashboard → **Workers & Pages → halfway → Settings → Variables and Secrets** → add a
   **Secret** named `VAPID_PRIVATE_KEY` with the private key. Save and deploy.
4. Check `/admin/status?token=…`: `push.enabled` should be `true`. If it is `false`, the Cloudflare
   log says why (`[hub] push notifications are off: …`).

Never change or lose the keys after phones have subscribed: a phone's subscription is tied to
the public key, so new keys mean everyone must subscribe again.

Local testing: put the same three values in a `.dev.vars` file (already git-ignored) next to `wrangler.jsonc`.

## Messages the phone can send (see PROTOCOL.md for the table)

| type | payload | reply |
| --- | --- | --- |
| `get_push_config` | `{}` | `push_config { enabled, publicKey, prefs, subscriptions }` |
| `subscribe_push` | `{ subscription, userAgent? }` where `subscription` is `PushSubscription.toJSON()` | `ack { ok, subscriptions }` |
| `unsubscribe_push` | `{ endpoint }` | `ack { ok, removed, subscriptions }` |
| `update_notification_prefs` | either of `partnerMessage`, `reminder` as booleans | `ack { ok, prefs }` |
| `send_test_push` | `{}` | `ack { ok, sent, failed, removed, skipped }` (30 s cooldown) |

Errors: `push_unavailable` (server has no VAPID settings), `not_subscribed`, plus the usual `bad_request` and `rate_limited`.

## What the payload looks like

The service worker's `push` event receives this JSON:

```json
{ "title": "Halfway", "body": "Lynn answered. Your turn.", "kind": "partner_message",
  "tag": "halfway-chat", "url": "/", "ts": 1766000000000 }
```

(A reminder payload looks the same, with `"kind": "reminder"` and `"tag": "halfway-reminder"`.)

## The phone side (front end)

| File | What it does |
| --- | --- |
| `public/sw.js` | The service worker. Shows each push as a notification and opens the app when tapped. Caches nothing, so updates still load fresh. |
| `public/js/lib/push.js` | Support check, permission, subscribe/unsubscribe, preferences, and `refreshSubscription()` |
| `public/js/components/pushPrompt.js` | The one-time "Stay in the loop" sheet |
| `public/js/components/notificationSettings.js` | The Notifications block in Settings |

**When people are asked:** right after creating or joining an account. `actions.js` leaves a `pending` note
(`halfway.pushPrompt` in localStorage); about a second after the person lands on **Today**, a sheet slides up with
**Turn on notifications** or **Not now**. Either way it is never shown again; Settings has the switches for later.
Logging in on a second phone does not trigger the sheet (use Settings there).

What the sheet does on each kind of phone:

- Server has no VAPID keys, or the browser can't do push: nothing is shown.
- Notifications already allowed: the phone is signed up silently.
- Notifications blocked: nothing is shown; Settings explains how to unblock.
- iPhone in a Safari tab (not the Home Screen app): shows "Share, then Add to Home Screen" steps instead.
- Otherwise: the **Turn on** tap asks the browser for permission, then subscribes and sends `subscribe_push`.

**iPhone rules the code follows:** the permission question is asked inside the tap, before any other `await`
(`push.enable()`); every push shows a notification (the worker never stays silent, or iOS cancels the
subscription); and the app only works for push when installed to the Home Screen (iOS 16.4+).

**Other behaviour:**

- Each time the app signs in it re-sends its subscription (`refreshSubscription`), which keeps the server's copy
  fresh. This is skipped if the person turned notifications off in Settings (`halfway.pushOptOut`).
- Turning off in Settings removes this phone only; the person's other phones keep theirs.
- **Log out** first tells the server to stop notifying that phone, so a logged-out phone stops buzzing.
  (Signing in on a *new* phone signs the old one out remotely; that old phone can't be cleaned up then, so its
  entry is removed the next time the push service says it's gone, or when it fails 8 times.)
- The app shows live updates itself, but a banner may still appear while it is open. Don't suppress it in the
  worker: iOS requires every push to show something. If it bothers you, set `PUSH_SKIP_IF_CONNECTED` on the server.

## Checking it works

- `npm test` covers the encryption, VAPID signing, partnerMessage, all three reminder triggers (and their 30-minute exclusion), never-twice, retries and clean-up.
- `RUN_WORKER_TESTS=1 npm test` also checks the real runtime: config, subscribe, settings, admin counts.
- The phone side was driven in headless Chromium against the real local runtime (prompt, subscribe, settings,
  turn off, reload), with the browser's push API faked.
- Not yet checked: delivery to a real iPhone or Android phone (needs real keys and a deployed address). Use
  **Send a test notification** in Settings first when you try it; if the server log shows
  `the push service refused our credentials`, recheck the three VAPID settings.
