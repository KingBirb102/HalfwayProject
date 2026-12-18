# WebSocket protocol

Connect to `/ws`. Every message, both directions, is JSON in one envelope:

```json
{ "type": "submit_answer", "id": "req-123", "payload": { } }
```

- `id` is optional on client→server messages. If present, the server echoes it on the reply
  (`ack`, `auth_ok`, `state`, `pong`, or `error`) so the client can match them up.
- Maximum message size is 16 KB (a bigger one closes the socket with code 1009). Anything else invalid gets an `error` reply; the socket stays open.
- **Heartbeat:** the phone sends the plain text `ping` (not JSON) about every 25 seconds. Cloudflare answers the plain text `pong` by itself, without waking the server code. A JSON `ping` envelope also works and gets a JSON `pong`.
- Close code **4001** means "you signed in on another phone"; **4000** means the server data was reset.
- Each socket may send about 20 messages per 10 seconds.
- Messages from one socket are processed in the order they were sent.

## Client → server

| type | payload | Needs sign-in | Reply |
| --- | --- | --- | --- |
| `create_couple` | `{ name, email, password, timezone, anniversaryDate?, categories? }` (the date is optional; leaving it out means "unknown". `categories` is the list of category slugs the creator switched on; leaving it out means every category) | no | `auth_ok` with `token` + `state` |
| `join_couple` | `{ code, name, email, password, timezone }` (no date here; see `set_anniversary`) | no | `auth_ok` with `token` + `state` |
| `login` | `{ email, password }` (the email is not case-sensitive) | no | `auth_ok` with a NEW `token` + `state` (the old phone is signed out) |
| `auth` | `{ token }` | no | `auth_ok` with `state` |
| `sync` | `{}` | yes | `state` |
| `choose_question` | `{ dailyId, questionId }` | yes | `ack` (or `already_chosen`) |
| `submit_answer` | `{ id, dailyId, body }` (max 2000) | yes | `ack { id, createdAt }` |
| `send_message` | `{ id, dailyId, body }` (max 1000) | yes | `ack { id, createdAt }` |
| `edit_message` | `{ id, body }` | yes | `ack { id }` |
| `set_anniversary` | `{ date }` (`YYYY-MM-DD`) | yes | `ack { ok, saved }`. `saved` is false if the couple already has a date (it is never overwritten). Both phones then get a fresh `state`. |
| `list_history` | `{ before? }` (a day key `YYYY-MM-DD`; only days earlier than it) | yes | `history { days, hasMore, next }`. Up to 20 past days, newest first, never today, only days with a chosen question. Each day looks like today's view without `options`, and the hidden-answer rule applies to it. Ask again with `before: next` for older pages. |
| `update_profile` | `{ name?, timezone? }` | yes | `ack` (then a fresh `state` to both) |
| `get_push_config` | `{}` | yes | `push_config { enabled, publicKey, prefs, subscriptions }` |
| `subscribe_push` | `{ subscription, userAgent? }` (`subscription` = `PushSubscription.toJSON()`) | yes | `ack { ok, subscriptions }` |
| `unsubscribe_push` | `{ endpoint }` | yes | `ack { ok, removed, subscriptions }` |
| `get_categories` | none | no | `categories { categories: [{ slug, name, blurb }] }` (the list from `server/config.js`, for the sign-up screen) |
| `update_categories` | `{ categories: [slug, ...] }` (at least one; error `no_categories` / `categories_empty`) | yes | `ack { ok, changed, startsOn }`; the change starts on the couple's next day; both phones get a fresh `state` whose `categories.next` tells the partner |
| `reshuffle_options` | `{ dailyId }` | yes | `ack { ok }`; both phones get `daily_updated` with new options from the newest selection. Unlimited, but error `reshuffle_locked` once today's question is picked |
| `update_notification_prefs` | either of `partnerMessage`, `reminder` (booleans) | yes | `ack { ok, prefs }` |
| `send_test_push` | `{}` | yes | `ack { ok, sent, failed, removed, skipped }` |
| `ping` (JSON form) | `{}` | no | `pong { t }` |

`id` values on messages are **client-generated UUIDs**. Sending the same id twice is safe:
the server stores it once (this is what makes retry-after-reconnect safe).

The device token is a 32-byte random value stored on the phone. The server stores only its
SHA-256 hash.

## Server → client

| type | payload | When |
| --- | --- | --- |
| `auth_ok` | `{ token?, state }` | After create/join/login/auth |
| `state` | full state view | After `sync`, profile change |
| `partner_joined` | full state view | Second person joined |
| `daily_updated` | `{ today }` | Question chosen or someone answered |
| `day_rolled` | full state view | A new day's options were created |
| `message_new` | `{ dailyId, message }` | Only to people allowed to see it |
| `message_edited` | `{ dailyId, message }` | Only to people allowed to see it |
| `push_config` | `{ enabled, publicKey, prefs, subscriptions }` | Reply to `get_push_config` |
| `ack` | `{ ok? , id?, createdAt? }` | Reply to a request |
| `error` | `{ code, message, retryAfterMs? }` | Any failure |
| `pong` | `{ t }` | Reply to `ping` |

### State view (what a phone receives)

```json
{
  "serverTime": "2026-11-19T18:00:00.000Z",
  "couple": { "code": "ABCD2345", "memberCount": 2, "locked": true, "anniversaryDate": null },
  "me":      { "id": "…", "name": "Ayden", "timezone": "America/New_York" },
  "partner": { "id": "…", "name": "Lynn",  "timezone": "America/Los_Angeles" },
  "today": {
    "dailyId": "…", "dayKey": "2026-11-19",
    "options": [ { "id": "con-001", "category": "connection", "categoryName": "Connection", "text": "…" } ],
    "chosen": { "id": "…", "text": "…", "byMe": true, "byName": "Ayden", "at": "…" },
    "iHaveAnswered": false,
    "partnerHasAnswered": true,
    "revealed": false,
    "messages": [ { "id": "…", "kind": "answer", "body": "…", "mine": true, "createdAt": "…", "editedAt": null } ]
  }
}
```

**The hidden-answer rule:** while you have not answered, the partner's answer and chat
messages are not in `messages`, and there is no count of them. The only hint is the boolean
`partnerHasAnswered`. This is built in `server/views.js` and nowhere else.

## Error codes

`bad_request`, `rate_limited`, `server_starting`, `not_signed_in`, `auth_failed`,
`code_not_found`, `code_locked` (couple already has two people), `name_taken`,
`login_failed`, `email_taken`, `already_chosen`, `not_an_option`, `not_chosen_yet`, `already_answered`,
`answer_first`, `push_unavailable`, `not_subscribed`, `day_changed`, `not_found`, `server_error`.

`login_failed` is intentionally vague (it does not say whether the email or the password was
wrong). `email_taken` is the one place the server admits an email is already in use, at sign-up. `day_changed` means the day rolled while you were typing; the client re-syncs.
