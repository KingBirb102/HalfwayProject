/**
 * tests/worker.test.js
 * Purpose:  END-TO-END test of the real thing: starts Cloudflare's local runtime
 *           (`wrangler dev`, the same engine Cloudflare uses), connects fake phones over
 *           real WebSockets, and plays through pairing, picking, hidden answers, chat,
 *           edits, email login, rate limits, and a restart.
 * Run with: RUN_WORKER_TESTS=1 npm test      (skipped otherwise; it takes about a minute)
 * Needs:    Node 22+ (it uses Node's built-in WebSocket) and `npm install` done.
 */

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import http from 'node:http';
import { generateVapidKeys, b64urlEncode } from '../server/lib/webpush.js';

const ENABLED = process.env.RUN_WORKER_TESTS === '1';
const PORT = 8799;
const BASE = `http://127.0.0.1:${PORT}`;
const ADMIN = 'test-admin-token-123456';
const VAPID = await generateVapidKeys(); // a throwaway pair for this test run
const opts = { skip: !ENABLED && 'set RUN_WORKER_TESTS=1 to run' };

let child = null;
let persistDir = null;
let output = '';

function startWorker() {
  return new Promise((resolve, reject) => {
    // Start wrangler directly (not through npx) in its own process group, so stopWorker can end all of it.
    child = spawn(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'dev', '--port', String(PORT), '--ip', '127.0.0.1', '--persist-to', persistDir, '--var', `ADMIN_TOKEN:${ADMIN}`, '--var', `VAPID_PUBLIC_KEY:${VAPID.publicKey}`, '--var', `VAPID_PRIVATE_KEY:${VAPID.privateKey}`, '--var', 'VAPID_SUBJECT:mailto:test@example.com'], {
      env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
    });
    const timer = setTimeout(() => reject(new Error('wrangler did not start in time:\n' + output.slice(-2000))), 90000);
    const onData = (chunk) => {
      output += chunk.toString();
      if (output.includes(`Ready on`)) {
        clearTimeout(timer);
        resolve();
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('exit', () => clearTimeout(timer));
  });
}

function stopWorker() {
  return new Promise((resolve) => {
    if (!child) return resolve();
    const group = -child.pid; // a negative pid means "the whole process group"
    child.once('exit', () => setTimeout(resolve, 500));
    try { process.kill(group, 'SIGTERM'); } catch { resolve(); }
    setTimeout(() => { try { process.kill(group, 'SIGKILL'); } catch { /* gone */ } resolve(); }, 5000);
    child = null;
  });
}

/**
 * The app starts a new day at midnight (in the couple's earliest time zone). If the test
 * happened to run across that moment, the "today" it is checking would change under it and
 * fail for a reason that has nothing to do with a bug. So if midnight is close in any of
 * the zones used below, wait for it to pass first.
 */
async function waitOutMidnight() {
  const RUN_MINUTES = 4; // the whole run takes about a minute; this is a generous margin
  for (const zone of ['America/New_York', 'America/Chicago', 'America/Los_Angeles']) {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: 'numeric', minute: 'numeric', second: 'numeric', hour12: false }).formatToParts(new Date());
    const get = (type) => Number(parts.find((p) => p.type === type).value) % 24;
    const secondsIntoDay = get('hour') * 3600 + get('minute') * 60 + get('second');
    const secondsToMidnight = 86400 - secondsIntoDay;
    if (secondsToMidnight < RUN_MINUTES * 60) {
      console.log(`[test] midnight in ${zone} is ${secondsToMidnight}s away; waiting for it to pass`);
      await new Promise((resolve) => setTimeout(resolve, (secondsToMidnight + 5) * 1000));
    }
  }
}

before(async () => {
  if (!ENABLED) return;
  await waitOutMidnight();
  persistDir = mkdtempSync(join(tmpdir(), 'halfway-test-'));
  await startWorker();
});

after(async () => {
  if (!ENABLED) return;
  await stopWorker();
  if (persistDir) rmSync(persistDir, { recursive: true, force: true });
});

// ---- a fake phone -----------------------------------------------------
let counter = 0;
function openPhone() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
    const phone = { ws, frames: [], raw: [], closed: null, token: null, state: null };
    const waiters = [];
    ws.onmessage = (event) => {
      phone.raw.push(event.data);
      if (typeof event.data !== 'string' || event.data === 'pong') return;
      const env = JSON.parse(event.data);
      phone.frames.push(env);
      for (const w of [...waiters]) if (w.test(env)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(env); }
    };
    ws.onclose = (event) => { phone.closed = event.code; };
    ws.onerror = () => reject(new Error('socket error'));
    ws.onopen = () => resolve(phone);

    phone.send = (type, payload = {}) => {
      counter += 1;
      const id = `req-${counter}`;
      const reply = phone.waitFor((e) => e.id === id, 8000);
      ws.send(JSON.stringify({ type, id, payload }));
      return reply;
    };
    phone.waitFor = (test, ms = 8000) => {
      const hit = phone.frames.find(test);
      if (hit) return Promise.resolve(hit);
      return new Promise((res, rej) => {
        const timer = setTimeout(() => rej(new Error('timed out waiting for a frame')), ms);
        waiters.push({ test, resolve: (e) => { clearTimeout(timer); res(e); } });
      });
    };
    phone.waitForType = (type, after = 0) => phone.waitFor((e) => e.type === type && phone.frames.indexOf(e) >= after);
    phone.allText = () => phone.raw.join('\n');
    phone.waitClosed = async (ms = 5000) => {
      const start = Date.now();
      while (phone.closed === null && Date.now() - start < ms) await new Promise((r) => setTimeout(r, 50));
      return phone.closed;
    };
  });
}

const get = async (path) => (await fetch(BASE + path)).json();

// The couple shared by the tests below (they run in order).
const couple = { a: null, l: null, code: null, tokens: {} };
const SECRET = 'LYNN-SECRET-ANSWER-9f3k';

test('health, admin hidden without token, and static files carry security headers', opts, async () => {
  assert.deepEqual(await get('/healthz?db=1'), { ok: true, ready: true, startupError: null, db: 'up' });
  assert.equal((await fetch(`${BASE}/admin/status`)).status, 403);
  assert.equal((await fetch(`${BASE}/admin/status?token=wrong-token-wrong-token`)).status, 403);
  const page = await fetch(BASE + '/');
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal(page.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await fetch(BASE + '/js/main.js')).status, 200);
});

test('a socket from a different website is refused', opts, async () => {
  const status = await new Promise((resolve) => {
    const req = http.request({
      host: '127.0.0.1', port: PORT, path: '/ws',
      headers: { Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==', Origin: 'https://evil.example' },
    });
    req.on('response', (res) => resolve(res.statusCode));
    req.on('upgrade', () => resolve(101));
    req.on('error', () => resolve(0));
    req.end();
  });
  assert.equal(status, 403);
});

test('plain-text ping gets a plain pong; junk is rejected without killing the socket', opts, async () => {
  const p = await openPhone();
  p.ws.send('ping');
  await new Promise((r) => setTimeout(r, 300));
  assert.ok(p.raw.includes('pong'));
  p.ws.send('not json at all');
  const err = await p.waitFor((e) => e.type === 'error');
  assert.equal(err.payload.code, 'bad_request');
  const pong = await p.send('ping');
  assert.equal(pong.type, 'pong');
  p.ws.close();
});

test('pairing: Ayden creates, Lynn joins with the code, both get state', opts, async () => {
  couple.a = await openPhone();
  const created = await couple.a.send('create_couple', { name: 'Ayden', email: 'ayden@test.example.com', password: 'pw-ayden-123', timezone: 'America/New_York' });
  assert.equal(created.type, 'auth_ok');
  couple.tokens.a = created.payload.token;
  couple.code = created.payload.state.couple.code;
  assert.match(couple.code, /^[A-HJKMNP-Z2-9]{4}$/);
  assert.equal(created.payload.state.partner, null);

  couple.l = await openPhone();
  const joined = await couple.l.send('join_couple', { code: couple.code, name: 'Lynn', email: 'lynn@test.example.com', password: 'pw-lynn-123', timezone: 'America/Los_Angeles' });
  assert.equal(joined.type, 'auth_ok');
  couple.tokens.l = joined.payload.token;
  assert.equal(joined.payload.state.partner.name, 'Ayden');
  assert.equal(joined.payload.state.today.options.length, 3);

  const told = await couple.a.waitForType('partner_joined');
  assert.equal(told.payload.partner.name, 'Lynn');
  assert.equal(told.payload.today.options.length, 3);

  const third = await openPhone();
  const refused = await third.send('join_couple', { code: couple.code, name: 'Sam', email: 'sam@test.example.com', password: 'pw-sam-123', timezone: 'Asia/Tokyo' }).catch((e) => e);
  assert.equal(refused.type, 'error');
  assert.equal(refused.payload.code, 'code_locked');
  third.ws.close();
});

test('first to tap wins when both tap at the same moment', opts, async () => {
  const { today } = (await couple.a.send('sync')).payload;
  const [one, two] = today.options;
  const mark = { a: couple.a.frames.length, l: couple.l.frames.length };
  const [ra, rl] = await Promise.all([
    couple.a.send('choose_question', { dailyId: today.dailyId, questionId: one.id }),
    couple.l.send('choose_question', { dailyId: today.dailyId, questionId: two.id }),
  ]);
  const results = [ra, rl];
  assert.equal(results.filter((r) => r.type === 'ack').length, 1, 'exactly one winner');
  assert.equal(results.filter((r) => r.type === 'error' && r.payload.code === 'already_chosen').length, 1);
  const stateA = (await couple.a.send('sync')).payload.today;
  const stateL = (await couple.l.send('sync')).payload.today;
  assert.equal(stateA.chosen.id, stateL.chosen.id);
  assert.ok(couple.a.frames.length > mark.a && couple.l.frames.length > mark.l);
});

test('HIDDEN ANSWERS: Ayden receives nothing of what Lynn wrote until he answers', opts, async () => {
  const { today } = (await couple.a.send('sync')).payload;
  const dailyId = today.dailyId;
  const aMark = couple.a.frames.length;

  await couple.l.send('submit_answer', { id: crypto.randomUUID(), dailyId, body: SECRET });
  await couple.l.send('send_message', { id: crypto.randomUUID(), dailyId, body: `${SECRET} chat` });

  const update = await couple.a.waitFor((e) => e.type === 'daily_updated' && couple.a.frames.indexOf(e) >= aMark);
  assert.equal(update.payload.today.partnerHasAnswered, true);
  assert.equal(update.payload.today.messages.length, 0);
  // Ask for the full state too, then check EVERYTHING Ayden's phone ever received.
  await couple.a.send('sync');
  assert.ok(!couple.a.allText().includes(SECRET), 'Lynn secret leaked to Ayden');
  assert.equal(couple.a.frames.filter((e) => e.type === 'message_new').length, 0);

  // Ayden chatting before answering is refused, so he can't peek via the thread.
  const early = await couple.a.send('send_message', { id: crypto.randomUUID(), dailyId, body: 'hi' });
  assert.equal(early.type, 'error');

  // Ayden answers: now everything unlocks, in order.
  const answer = await couple.a.send('submit_answer', { id: crypto.randomUUID(), dailyId, body: 'ayden-answer' });
  assert.equal(answer.type, 'ack');
  const full = (await couple.a.send('sync')).payload.today;
  assert.equal(full.revealed, true);
  assert.deepEqual(full.messages.map((m) => m.body), [SECRET, `${SECRET} chat`, 'ayden-answer']);
  assert.deepEqual(full.messages.map((m) => m.mine), [false, false, true]);
  // Lynn saw Ayden's answer arrive live.
  const live = await couple.l.waitFor((e) => e.type === 'daily_updated' && e.payload.today.messages.some((m) => m.body === 'ayden-answer'));
  assert.equal(live.payload.today.messages.find((m) => m.body === 'ayden-answer').mine, false);
});

test('sending twice with the same id saves once; a second answer is refused; edits work and show', opts, async () => {
  const { today } = (await couple.a.send('sync')).payload;
  const id = crypto.randomUUID();
  const one = await couple.a.send('send_message', { id, dailyId: today.dailyId, body: 'same' });
  const two = await couple.a.send('send_message', { id, dailyId: today.dailyId, body: 'same' });
  assert.equal(one.type, 'ack');
  assert.equal(two.type, 'ack');
  const after = (await couple.a.send('sync')).payload.today;
  assert.equal(after.messages.filter((m) => m.id === id).length, 1);

  const again = await couple.a.send('submit_answer', { id: crypto.randomUUID(), dailyId: today.dailyId, body: 'another' });
  assert.equal(again.payload.code, 'already_answered');

  await couple.a.send('edit_message', { id, body: 'same, but better' });
  const edited = await couple.l.waitFor((e) => e.type === 'message_edited' && e.payload.message.id === id);
  assert.equal(edited.payload.message.body, 'same, but better');
  assert.ok(edited.payload.message.editedAt);

  const hijack = await couple.l.send('edit_message', { id, body: 'mine now' });
  assert.equal(hijack.payload.code, 'not_found');
});

test('oversized text and oversized frames are refused', opts, async () => {
  const { today } = (await couple.a.send('sync')).payload;
  const tooLong = await couple.a.send('send_message', { id: crypto.randomUUID(), dailyId: today.dailyId, body: 'x'.repeat(1001) });
  assert.equal(tooLong.payload.code, 'bad_request');
  const big = await openPhone();
  big.ws.send('x'.repeat(20 * 1024));
  assert.equal(await big.waitClosed(), 1009);
});

test('profile: changing a time zone reaches both phones; duplicate names are refused', opts, async () => {
  const dup = await couple.l.send('update_profile', { name: 'AYDEN' });
  assert.equal(dup.payload.code, 'name_taken');
  const mark = couple.a.frames.length;
  const ok = await couple.l.send('update_profile', { timezone: 'America/Chicago' });
  assert.equal(ok.type, 'ack');
  const pushed = await couple.a.waitFor((e) => e.type === 'state' && couple.a.frames.indexOf(e) >= mark);
  assert.equal(pushed.payload.partner.timezone, 'America/Chicago');

  // Put it back. Depending on the time of day, Chicago and Los Angeles can be on different
  // dates, and a change of zone can legitimately start a new day (that is a real rule, tested
  // in services.test.js). Restoring the zone brings back the original day for the tests below.
  const back = await couple.l.send('update_profile', { timezone: 'America/Los_Angeles' });
  assert.equal(back.type, 'ack');
});

test('sign back in with the saved token on a new connection', opts, async () => {
  const p = await openPhone();
  assert.equal((await p.send('auth', { token: couple.tokens.l })).type, 'auth_ok');
  const bad = await (await openPhone()).send('auth', { token: 'z'.repeat(43) });
  assert.equal(bad.type, 'error');
  p.ws.close();
});

test('logging in on a new phone gives a new token and signs the old phone out', opts, async () => {
  const wrong = await (await openPhone()).send('login', { email: 'lynn@test.example.com', password: 'wrong-password' });
  assert.equal(wrong.payload.code, 'login_failed');

  const fresh = await openPhone();
  const back = await fresh.send('login', { email: 'LYNN@test.example.com', password: 'pw-lynn-123' });
  assert.equal(back.type, 'auth_ok');
  assert.notEqual(back.payload.token, couple.tokens.l);
  assert.equal(await couple.l.waitClosed(), 4001); // the old phone is kicked out
  const old = await (await openPhone()).send('auth', { token: couple.tokens.l });
  assert.equal(old.type, 'error');
  couple.tokens.l = back.payload.token;
  couple.l = fresh;
});

test('too many wrong login tries locks it out, and the lockout survives a restart', opts, async () => {
  let last = null;
  for (let i = 0; i < 12 && !(last && last.payload.code === 'rate_limited'); i++) {
    const p = await openPhone();
    last = await p.send('login', { email: 'lynn@test.example.com', password: 'wrong-password' });
    p.ws.close();
  }
  assert.equal(last.payload.code, 'rate_limited');
  assert.ok(last.payload.retryAfterMs > 0);

  // Restart the whole thing. Memory is wiped, exactly like hibernation. Only saved data survives.
  couple.a.ws.close();
  couple.l.ws.close();
  await stopWorker();
  output = '';
  await startWorker();

  const p = await openPhone();
  const still = await p.send('login', { email: 'lynn@test.example.com', password: 'pw-lynn-123' });
  assert.equal(still.payload.code, 'rate_limited', 'lockout must survive a restart');
  p.ws.close();
});

test('after a restart, the data and the saved tokens are all still there', opts, async () => {
  const p = await openPhone();
  const auth = await p.send('auth', { token: couple.tokens.a });
  assert.equal(auth.type, 'auth_ok');
  const today = auth.payload.state.today;
  assert.equal(today.revealed, true);
  assert.equal(today.messages.length, 4);
  p.ws.close();
});

test('admin: status shows counts only; reset needs confirmation and wipes people but keeps questions', opts, async () => {
  const status = await get(`/admin/status?token=${ADMIN}`);
  assert.equal(status.couples, 1);
  assert.equal(status.users, 2);
  assert.equal(status.questions, 24);
  assert.ok(!JSON.stringify(status).includes(SECRET));

  assert.equal((await fetch(`${BASE}/admin/reset?token=${ADMIN}`)).status, 400);
  assert.deepEqual(await get(`/admin/reset?token=${ADMIN}&confirm=wipe-everything`), { reset: true });
  const after = await get(`/admin/status?token=${ADMIN}`);
  assert.equal(after.couples, 0);
  assert.equal(after.messages, 0);
  assert.equal(after.questions, 24);

  const p = await openPhone();
  assert.equal((await p.send('auth', { token: couple.tokens.a })).type, 'error');
  p.ws.close();
});

test('anniversary: creator skips, joiner fills it in once; a later attempt cannot overwrite it', opts, async () => {
  const a = await openPhone();
  const created = await a.send('create_couple', { name: 'Ann', email: 'ann@test.example.com', password: 'pw-ann-123', timezone: 'America/New_York' }); // no date: "unknown" is valid
  assert.equal(created.type, 'auth_ok');
  assert.equal(created.payload.state.couple.anniversaryDate, null);

  const l = await openPhone();
  const joined = await l.send('join_couple', { code: created.payload.state.couple.code, name: 'Lee', email: 'lee@test.example.com', password: 'pw-lee-123', timezone: 'America/Chicago' });
  assert.equal(joined.payload.state.couple.anniversaryDate, null); // so the app knows to ask the joiner

  const mark = a.frames.length;
  const first = await l.send('set_anniversary', { date: '2024-02-29' });
  assert.deepEqual(first.payload, { ok: true, saved: true });
  const pushed = await a.waitFor((e) => e.type === 'state' && a.frames.indexOf(e) >= mark);
  assert.equal(pushed.payload.couple.anniversaryDate, '2024-02-29'); // the creator's phone hears about it

  const second = await a.send('set_anniversary', { date: '2025-01-01' });
  assert.deepEqual(second.payload, { ok: true, saved: false });
  assert.equal((await a.send('sync')).payload.couple.anniversaryDate, '2024-02-29');

  assert.equal((await a.send('set_anniversary', { date: null })).payload.code, 'bad_request');
  assert.equal((await a.send('set_anniversary', { date: 'not-a-date' })).payload.code, 'bad_request');
  assert.equal((await a.send('set_anniversary', { date: '2999-01-01' })).payload.code, 'bad_request');
  a.ws.close();
  l.ws.close();
});

test('history: signed-in phones get a page (empty on day one); a bad cursor is refused; strangers are refused', opts, async () => {
  const a = await openPhone();
  const created = await a.send('create_couple', { name: 'Hal', email: 'hal@test.example.com', password: 'pw-hal-123', timezone: 'America/New_York' });
  const empty = await a.send('list_history', {});
  assert.equal(empty.type, 'history');
  assert.deepEqual(empty.payload.days, []);
  assert.equal(empty.payload.hasMore, false);
  assert.equal((await a.send('list_history', { before: 'yesterday' })).payload.code, 'bad_request');
  a.ws.close();

  const stranger = await openPhone(); // not signed in
  assert.equal((await stranger.send('list_history', {})).type, 'error');
  stranger.ws.close();
  assert.ok(created.payload.state);
});

test('push: config, subscribe/unsubscribe, settings and the test button (no real push service is contacted)', opts, async () => {
  const a = await openPhone();
  await a.send('create_couple', { name: 'Pushy', email: 'pushy@test.example.com', password: 'pw-push-123', timezone: 'America/New_York' });

  const config = await a.send('get_push_config');
  assert.equal(config.type, 'push_config');
  assert.equal(config.payload.enabled, true);
  assert.equal(config.payload.publicKey, VAPID.publicKey);
  assert.equal(config.payload.subscriptions, 0);
  assert.equal(config.payload.prefs.partnerMessage, true);

  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const keys = {
    p256dh: b64urlEncode(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))),
    auth: b64urlEncode(crypto.getRandomValues(new Uint8Array(16))),
  };
  const endpoint = 'https://fcm.googleapis.com/fcm/send/test-phone';

  assert.equal((await a.send('subscribe_push', { subscription: { endpoint: 'https://evil.example.com/x', keys } })).payload.code, 'bad_request');
  assert.equal((await a.send('subscribe_push', { subscription: { endpoint, keys: { p256dh: 'AAAA', auth: keys.auth } } })).payload.code, 'bad_request');
  assert.equal((await a.send('subscribe_push', {})).payload.code, 'bad_request');
  assert.equal((await a.send('send_test_push')).payload.code, 'not_subscribed');

  const ok = await a.send('subscribe_push', { subscription: { endpoint, keys }, userAgent: 'test' });
  assert.deepEqual(ok.payload, { ok: true, subscriptions: 1 });
  assert.equal((await a.send('subscribe_push', { subscription: { endpoint, keys } })).payload.subscriptions, 1); // same phone again
  assert.equal((await a.send('get_push_config')).payload.subscriptions, 1);

  const prefs = await a.send('update_notification_prefs', { reminder: false });
  assert.equal(prefs.payload.prefs.reminder, false);
  assert.equal((await a.send('update_notification_prefs', { bogus: true })).payload.code, 'bad_request');
  assert.equal((await a.send('update_notification_prefs', { reminder: 'no' })).payload.code, 'bad_request');
  assert.equal((await a.send('get_push_config')).payload.prefs.reminder, false);

  const status = await (await fetch(`${BASE}/admin/status?token=${ADMIN}`)).json();
  assert.equal(status.push.enabled, true);
  assert.equal(status.push.subscriptions, 1);
  assert.ok(!JSON.stringify(status).includes(endpoint)); // counts only

  const removed = await a.send('unsubscribe_push', { endpoint });
  assert.deepEqual(removed.payload, { ok: true, removed: true, subscriptions: 0 });

  const stranger = await openPhone();
  assert.equal((await stranger.send('subscribe_push', { subscription: { endpoint, keys } })).payload.code, 'not_signed_in');
  assert.equal((await stranger.send('get_push_config')).payload.code, 'not_signed_in');
  a.ws.close();
  stranger.ws.close();
});

test('the server log never contains message text, tokens or passwords', opts, async () => {
  assert.ok(!output.includes(SECRET));
  assert.ok(!output.includes('pw-lynn-123'));
  assert.ok(!output.includes('pw-ayden-123'));
  assert.ok(!output.includes(couple.tokens.a));
  assert.ok(!output.includes(couple.tokens.l));
});
