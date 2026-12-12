# Debugging

## What to paste back to me

1. **What you did**, in one or two lines ("Lynn tapped Send, nothing happened").
2. **What you saw** versus what you expected. A screenshot helps.
3. **Which phone** (iPhone model, Safari or home-screen app).
4. **The text at `/healthz?db=1`** (it has no private data).
5. **The Cloudflare logs**, the last 20 or so lines around the problem (see below).

The app is built never to log message text, tokens, or passwords, so logs are safe to paste.

## Looking at the logs

Cloudflare dashboard → **Workers & Pages** → **halfway** → **Logs** (it may be under
**Observability**). Use **Live** / real-time logs, then reproduce the problem on your phone
and watch lines appear. Lines starting `[hub]`, `[migrate]`, `[questions]`, `[ws]`,
`[rollover]` are the app. Look for `error` or `STARTUP FAILED`.

Build problems (the deploy itself failing) are under **Deployments** or **Builds** on the
same page: open the failed one to see its log.

## Common problems

| You see | Likely cause | Fix |
| --- | --- | --- |
| Build fails: name mismatch / "worker name" | Cloudflare project name differs from `name` in `wrangler.jsonc` | Make them identical (`halfway`) |
| Build fails: Durable Object / "migrations" / "free plan" error | The Hub class wasn't set up as SQLite-backed | `wrangler.jsonc` must contain `"migrations": [{ "tag": "v1", "new_sqlite_classes": ["Hub"] }]` |
| "Waking the server up" for a long time | Bad signal, or the Hub failed to start | Open `/healthz`. If it shows a `startupError`, send me it. |
| Blank page | Content-Security-Policy or a JavaScript error | In `public/_headers`, temporarily delete the long `Content-Security-Policy:` line, redeploy, and tell me what the browser console says |
| App says signed out after the reset link | You (or a test) ran `/admin/reset` | Expected: everyone starts over from the welcome screen |
| `/admin/...` says "Not found" | `ADMIN_TOKEN` isn't set | Add it as a **Secret** (DEPLOY.md step 7) and redeploy |
| `/admin/...` says "Forbidden" | Wrong token in the address | Copy it again |
| Server refuses to start, `startupError` mentions `questions.json` | A typo in the question file | The message names the bad entry; fix and commit |
| "That name is taken" on join | Both people chose the same name | Use different names |
| "That email already has an account" on sign-up | That email was used before (maybe a test account) | Log in instead, or use another email. `/admin/reset` clears test accounts. |
| Fonts look plain | Google Fonts blocked or offline | Falls back to Georgia/Helvetica; harmless |
| App looks stale after an update | Old copy cached on the phone | Close and reopen; for the home-screen app, swipe it away first |
| Everything fails for the rest of the day | Free daily limit hit (unlikely for two people) | It resets at midnight UTC; tell me if it happens |

## Lost a phone / new phone

Open the app → **I already have an account** → enter your email and password. The old phone
is signed out. After about 8 wrong tries from one connection (or 10 for one email address),
logging in locks for a while (15 to 60 minutes). The lockout is saved, so waiting for the
server to "go to sleep" doesn't clear it.

## Looking inside the database

Not under "D1". Use Cloudflare's **Data Studio** for the Hub: steps are in
`docs/DATA_MODEL.md` under "Looking at your data". Please avoid reading message text there
(it would spoil the hidden answers); counts and the `users` table are enough for debugging.

## Wiping test data (starting fresh)

With the optional `ADMIN_TOKEN` set up (DEPLOY.md step 7), open
`https://YOUR-ADDRESS.workers.dev/admin/reset?token=YOUR-PASSWORD&confirm=wipe-everything`.
This deletes every couple, person, day, and message. The question bank is kept. Phones
that were signed in return to the welcome screen. `/admin/status?token=…` shows counts so
you can confirm.

## Checking the hidden-answer rule yourself

Use two phones (or one phone and one computer browser). Lynn answers; on Ayden's phone
you should see only a note that Lynn answered and a sealed envelope, with none of her words.
When Ayden answers, both answers appear.

## Running the checks on your own computer (needs Node 22+)

- `npm test` runs the fast tests (about 60).
- `RUN_WORKER_TESTS=1 npm test` also starts Cloudflare's local runtime and plays two fake
  phones through the whole app (about a minute).
