/**
 * tests/push.test.js
 * Purpose:  Tests server/services/push.js against a real in-memory SQLite database and a fake
 *           push service: subscriptions, the two settings, partner_message (always, instantly),
 *           the reminder's three trigger points, dead phones, and the test button.
 * Run with: npm test
 */

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { freshDatabase } from './helpers/test-db.js';
import { all, get, run } from '../server/db.js';
import { config } from '../server/config.js';
import { createCouple, joinCouple } from '../server/services/couples.js';
import { ensureToday, chooseQuestion, setDayCreatedHook } from '../server/services/daily.js';
import { insertMessage } from '../server/services/messages.js';
import { generateVapidKeys, b64urlEncode } from '../server/lib/webpush.js';
import {
  configurePush, setPushTransport, setConnectedUsersSource, cleanSubscription, saveSubscription, removeSubscription,
  countSubscriptions, getPrefs, setPrefs, notifyPartner,
  sweepPushes, sweepCouple, flushPushOutbox, clearPushOutbox, pendingPushCount, sendTestPush,
  pushCounts, couplesWithSubscribers,
} from '../server/services/push.js';

const NOON = new Date('2026-11-19T17:00:00Z'); // noon in New York, 9am in Los Angeles
const at = (iso) => new Date(iso);
// New York is UTC-5 in November: 16:00 local = 21:00 UTC, 20:45 local = 01:45 UTC (next day).
const ny1600 = at('2026-11-19T21:00:00Z');
const ny2045 = at('2026-11-20T01:45:00Z');
const la1600 = at('2026-11-20T00:00:00Z'); // 4:00pm in Los Angeles (and 7:00pm in New York)

let sent; // what the fake push service received: { userId, endpoint, payload, options }
let nextStatus; // optional: endpoint -> status, or a function

async function fakeKeys() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  return {
    p256dh: b64urlEncode(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))),
    auth: b64urlEncode(crypto.getRandomValues(new Uint8Array(16))),
  };
}

async function subscribe(userId, host = 'fcm.googleapis.com', name = crypto.randomUUID()) {
  const keys = await fakeKeys();
  const cleaned = cleanSubscription({ endpoint: `https://${host}/send/${name}`, keys });
  saveSubscription(userId, cleaned, 'test-agent');
  return cleaned;
}

beforeEach(async () => {
  clearPushOutbox();
  sent = [];
  nextStatus = null;
  config.PUSH_RETRY_DELAY_MS = 0;
  config.PUSH_SKIP_IF_CONNECTED = false;
  setConnectedUsersSource(() => new Set());
  setDayCreatedHook(() => {});
  const keys = await generateVapidKeys();
  assert.equal(configurePush({ ...keys, subject: 'mailto:test@example.com' }).enabled, true);
  setPushTransport(async (subscription, payload, options) => {
    const row = get('SELECT user_id FROM push_subscriptions WHERE endpoint = ?', subscription.endpoint);
    sent.push({ userId: row && row.user_id, endpoint: subscription.endpoint, payload, options });
    const status = typeof nextStatus === 'function' ? nextStatus(subscription) : (nextStatus && nextStatus[subscription.endpoint]) || 201;
    return { status, ok: status >= 200 && status < 300, gone: status === 404 || status === 410, retryAfterSeconds: null };
  });
});

async function makeCouple({ subscribeBoth = true } = {}) {
  freshDatabase();
  const a = await createCouple({ name: 'Ayden', email: 'ayden1@example.com', password: 'pw-test-123', timezone: 'America/New_York' });
  const l = await joinCouple({ code: a.code, name: 'Lynn', email: 'lynn101@example.com', password: 'pw-test-123', timezone: 'America/Los_Angeles' });
  const couple = { coupleId: a.coupleId, ayden: a.userId, lynn: l.userId };
  if (subscribeBoth) {
    couple.aydenSub = await subscribe(couple.ayden);
    couple.lynnSub = await subscribe(couple.lynn);
  }
  return couple;
}

function today(coupleId, now = NOON) {
  return ensureToday(coupleId, now).daily;
}

function answer(dailyId, userId, now = NOON) {
  insertMessage({
    id: crypto.randomUUID(), dailyId, userId, kind: 'answer', body: 'hi', now,
  });
}

const bodiesFor = (userId) => sent.filter((s) => s.userId === userId).map((s) => s.payload.body);

// ---------------------------------------------------------------------------------------------

test('configurePush stays off without all three settings, and reports why', () => {
  assert.equal(configurePush({}).enabled, false);
  assert.match(configurePush({ publicKey: 'x', privateKey: 'y', subject: 'mailto:a@b.c' }).reason, /not a valid key/);
  assert.equal(configurePush({ publicKey: 'x', privateKey: 'y', subject: 'nope' }).enabled, false);
});

test('subscription checks: only real push services over https, with proper keys', async () => {
  const keys = await fakeKeys();
  const ok = (endpoint) => cleanSubscription({ endpoint, keys });
  assert.ok(ok('https://fcm.googleapis.com/fcm/send/abc'));
  assert.ok(ok('https://web.push.apple.com/QAbc'));
  assert.ok(ok('https://updates.push.services.mozilla.com/wpush/v2/abc'));
  assert.ok(ok('https://wns2-par02p.notify.windows.com/w/?token=abc'));
  for (const bad of [
    'http://fcm.googleapis.com/x', // not https
    'https://evil.example.com/x', // not a push service
    'https://fcm.googleapis.com.evil.com/x', // look-alike
    'https://user:pw@fcm.googleapis.com/x', // credentials in the address
    'https://fcm.googleapis.com:8443/x', // odd port
    'https://localhost/x',
    'not a url',
  ]) assert.throws(() => ok(bad), (err) => err.code === 'bad_request', bad);
  assert.throws(() => cleanSubscription({ endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: 'AAAA', auth: keys.auth } }));
  assert.throws(() => cleanSubscription({ endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: keys.p256dh, auth: 'AAAA' } }));
  assert.throws(() => cleanSubscription(null));
  assert.throws(() => cleanSubscription({ endpoint: 'https://fcm.googleapis.com/x' }));
});

test('subscribing is idempotent, moves with the phone, is capped, and can be undone only by its owner', async () => {
  const c = await makeCouple({ subscribeBoth: false });
  const first = await subscribe(c.ayden, 'fcm.googleapis.com', 'phone-1');
  assert.equal(countSubscriptions(c.ayden), 1);
  saveSubscription(c.ayden, first); // again: same row refreshed
  assert.equal(countSubscriptions(c.ayden), 1);

  saveSubscription(c.lynn, first); // someone else signs in on that phone: it moves
  assert.equal(countSubscriptions(c.ayden), 0);
  assert.equal(countSubscriptions(c.lynn), 1);

  assert.equal(removeSubscription(c.ayden, first.endpoint), false); // not Ayden's any more
  assert.equal(removeSubscription(c.lynn, first.endpoint), true);

  for (let i = 0; i < config.PUSH_MAX_SUBSCRIPTIONS_PER_USER + 3; i += 1) await subscribe(c.ayden, 'fcm.googleapis.com', `p${i}`);
  assert.equal(countSubscriptions(c.ayden), config.PUSH_MAX_SUBSCRIPTIONS_PER_USER);
  assert.deepEqual(couplesWithSubscribers(), [c.coupleId]);
  assert.equal(pushCounts().subscribedPeople, 1);
});

test('exactly two settings, starting on, changed one at a time, rejecting nonsense', async () => {
  const c = await makeCouple();
  assert.deepEqual(getPrefs(c.ayden), { partnerMessage: true, reminder: true });
  assert.equal(setPrefs(c.ayden, { reminder: false }).reminder, false);
  assert.equal(getPrefs(c.ayden).partnerMessage, true);
  assert.equal(getPrefs(c.lynn).reminder, true); // personal
  setPrefs(c.ayden, { partnerMessage: false, reminder: true });
  assert.deepEqual([getPrefs(c.ayden).partnerMessage, getPrefs(c.ayden).reminder], [false, true]);
  assert.throws(() => setPrefs(c.ayden, {}), (e) => e.code === 'bad_request');
  assert.throws(() => setPrefs(c.ayden, { nope: true }), (e) => e.code === 'bad_request');
  assert.throws(() => setPrefs(c.ayden, { newQuestion: true }), (e) => e.code === 'bad_request'); // the old, now-removed setting
  assert.throws(() => setPrefs(c.ayden, { reminder: 'yes' }), (e) => e.code === 'bad_request');
});

test('picking, answering and chatting all notify only the partner, every time, and never say what was written', async () => {
  const c = await makeCouple();
  const daily = today(c.coupleId);
  const questionId = daily.option_ids[0];
  chooseQuestion({
    coupleId: c.coupleId, userId: c.ayden, dailyId: daily.id, questionId, now: NOON,
  });
  notifyPartner({
    coupleId: c.coupleId, actorUserId: c.ayden, dailyId: daily.id, action: 'chosen',
  });
  answer(daily.id, c.ayden);
  notifyPartner({
    coupleId: c.coupleId, actorUserId: c.ayden, dailyId: daily.id, action: 'answered', revealed: false,
  });
  notifyPartner({
    coupleId: c.coupleId, actorUserId: c.ayden, dailyId: daily.id, action: 'message',
  });
  notifyPartner({
    coupleId: c.coupleId, actorUserId: c.ayden, dailyId: daily.id, action: 'message',
  }); // a second message: still notifies every time, no "only once"
  assert.equal(pendingPushCount(), 4);
  await flushPushOutbox();

  assert.deepEqual(bodiesFor(c.lynn), [
    "Ayden picked today's question.",
    'Ayden answered. Your turn.',
    'Ayden sent you a message.',
    'Ayden sent you a message.',
  ]);
  assert.deepEqual(bodiesFor(c.ayden), []);
  const question = get('SELECT text FROM questions WHERE id = ?', questionId).text;
  for (const s of sent) assert.ok(!JSON.stringify(s.payload).includes(question));
  assert.equal(sent[0].payload.title, config.APP_NAME);
  assert.equal(sent[0].options.topic, 'partner_message');
  assert.equal(sent[0].options.ttl, config.PUSH_TTL_SECONDS);
  assert.equal(sent[0].payload.tag, 'halfway-chat'); // same tag for all three: a newer one replaces an older one on screen
});

test('"revealed" only when the partner had already answered too', async () => {
  const c = await makeCouple();
  const daily = today(c.coupleId);
  notifyPartner({
    coupleId: c.coupleId, actorUserId: c.ayden, dailyId: daily.id, action: 'answered', revealed: false,
  });
  notifyPartner({
    coupleId: c.coupleId, actorUserId: c.lynn, dailyId: daily.id, action: 'answered', revealed: true,
  });
  await flushPushOutbox();
  assert.deepEqual(bodiesFor(c.lynn), ['Ayden answered. Your turn.']);
  assert.deepEqual(bodiesFor(c.ayden), ['Lynn answered. Your answers are revealed!']);
});

test('the partnerMessage setting, no phone, and a disabled server all mean nothing is queued', async () => {
  const c = await makeCouple();
  const daily = today(c.coupleId);
  setPrefs(c.ayden, { partnerMessage: false });
  notifyPartner({
    coupleId: c.coupleId, actorUserId: c.lynn, dailyId: daily.id, action: 'message',
  });
  assert.equal(pendingPushCount(), 0);

  run('DELETE FROM push_subscriptions WHERE user_id = ?', c.ayden);
  notifyPartner({
    coupleId: c.coupleId, actorUserId: c.lynn, dailyId: daily.id, action: 'answered',
  });
  assert.equal(pendingPushCount(), 0);

  configurePush({});
  notifyPartner({
    coupleId: c.coupleId, actorUserId: c.ayden, dailyId: daily.id, action: 'message',
  });
  assert.equal(pendingPushCount(), 0);
  assert.equal(sweepPushes(NOON), 0);
});

test('no question chosen yet, or nobody subscribed: the reminder sweep has nothing to do', async () => {
  const c = await makeCouple();
  today(c.coupleId);
  assert.equal(sweepCouple(c.coupleId, ny1600), 0); // nothing chosen: nothing to answer

  const lonely = await makeCouple({ subscribeBoth: false });
  const d2 = today(lonely.coupleId);
  chooseQuestion({
    coupleId: lonely.coupleId, userId: lonely.ayden, dailyId: d2.id, questionId: d2.option_ids[0], now: NOON,
  });
  assert.equal(sweepCouple(lonely.coupleId, ny1600), 0);
});

test('reminder #1: fires at 4:00pm local for anyone who has not answered, once per day', async () => {
  const c = await makeCouple();
  const daily = today(c.coupleId);
  chooseQuestion({
    coupleId: c.coupleId, userId: c.ayden, dailyId: daily.id, questionId: daily.option_ids[0], now: NOON,
  });
  assert.equal(sweepCouple(c.coupleId, at('2026-11-19T20:30:00Z')), 0); // 3:30pm NY: too soon
  assert.equal(sweepCouple(c.coupleId, ny1600), 1); // Ayden only: Lynn is 1pm, not yet 4pm for her
  assert.equal(sweepCouple(c.coupleId, ny1600), 0); // not again
  await flushPushOutbox();
  assert.deepEqual(bodiesFor(c.ayden), ["You haven't answered today's question yet."]);
  assert.deepEqual(bodiesFor(c.lynn), []);
  assert.equal(sent[0].options.urgency, 'low');
});

test('reminder #2: fires at 8:45pm local, independently of #1', async () => {
  // Only Ayden is subscribed, so his timezone (America/New_York) is the only clock in play here.
  const c = await makeCouple({ subscribeBoth: false });
  c.aydenSub = await subscribe(c.ayden);
  const daily = today(c.coupleId);
  chooseQuestion({
    coupleId: c.coupleId, userId: c.ayden, dailyId: daily.id, questionId: daily.option_ids[0], now: NOON,
  });
  assert.equal(sweepCouple(c.coupleId, ny1600), 1); // consumes #1 (4:00pm), so it won't confuse the #2 checks below
  assert.equal(sweepCouple(c.coupleId, at('2026-11-20T01:00:00Z')), 0); // 8:00pm NY: too soon for #2
  assert.equal(sweepCouple(c.coupleId, ny2045), 1);
  assert.equal(sweepCouple(c.coupleId, ny2045), 0);
  await flushPushOutbox();
  assert.deepEqual(bodiesFor(c.ayden), ["You haven't answered today's question yet.", "You haven't answered today's question yet."]);
});

test('reminder #3: partner answered 3+ hours ago, away from the two fixed times', async () => {
  const c = await makeCouple();
  const daily = today(c.coupleId);
  chooseQuestion({
    coupleId: c.coupleId, userId: c.ayden, dailyId: daily.id, questionId: daily.option_ids[0], now: NOON,
  });
  answer(daily.id, c.lynn, NOON); // Lynn answers at noon UTC (7am her time, 9am Ayden's time... see below)
  // Ayden's timezone is America/New_York. Lynn answered at 2026-11-19T17:00:00Z (noon UTC = 12:00pm NY).
  assert.equal(sweepCouple(c.coupleId, at('2026-11-19T18:30:00Z')), 0); // 1.5h later: too soon
  assert.equal(sweepCouple(c.coupleId, at('2026-11-19T20:30:00Z')), 1); // 3.5h later = 3:30pm NY
  assert.equal(sweepCouple(c.coupleId, at('2026-11-19T20:30:00Z')), 0); // only once
  await flushPushOutbox();
  assert.deepEqual(bodiesFor(c.ayden), ["You haven't answered today's question yet."]);
  assert.equal(sent[0].options.urgency, 'low');
});

test('reminder #3 stays quiet within 30 minutes of 4:00pm or 8:45pm (those cover it)', async () => {
  const c = await makeCouple();
  const daily = today(c.coupleId);
  chooseQuestion({
    coupleId: c.coupleId, userId: c.ayden, dailyId: daily.id, questionId: daily.option_ids[0], now: NOON,
  });
  // 3h after this answer would land at 3:45pm NY -- inside the 30-minute window before 4:00pm.
  answer(daily.id, c.lynn, at('2026-11-19T19:45:00Z'));
  assert.equal(sweepCouple(c.coupleId, at('2026-11-19T20:15:00Z')), 0); // exactly 3h later = 3:45pm NY: excluded
  // Once we're outside the window (4:35pm NY, 3h50m after the answer), #3 can fire.
  assert.equal(sweepCouple(c.coupleId, at('2026-11-19T21:35:00Z')), 1);
});

test('reminder settings and subscriptions are respected; already answering stops all three', async () => {
  const c = await makeCouple();
  const daily = today(c.coupleId);
  chooseQuestion({
    coupleId: c.coupleId, userId: c.ayden, dailyId: daily.id, questionId: daily.option_ids[0], now: NOON,
  });
  setPrefs(c.ayden, { reminder: false });
  assert.equal(sweepCouple(c.coupleId, la1600), 1); // it's now 4pm for Lynn (LA) too, and she still wants hers
  await flushPushOutbox();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].userId, c.lynn);

  const c2 = await makeCouple();
  const d2 = today(c2.coupleId);
  chooseQuestion({
    coupleId: c2.coupleId, userId: c2.ayden, dailyId: d2.id, questionId: d2.option_ids[0], now: NOON,
  });
  answer(d2.id, c2.ayden);
  answer(d2.id, c2.lynn);
  assert.equal(sweepCouple(c2.coupleId, la1600), 0); // both finished: nothing to remind anyone about
});

test('sweepPushes covers only couples with phones, and survives a restart without repeating', async () => {
  const c = await makeCouple();
  const daily = today(c.coupleId);
  chooseQuestion({
    coupleId: c.coupleId, userId: c.ayden, dailyId: daily.id, questionId: daily.option_ids[0], now: NOON,
  });
  assert.equal(sweepPushes(ny1600), 1); // it's 4pm for Ayden (NY); Lynn (LA) is only 1pm, not due yet
  clearPushOutbox(); // as if the Hub restarted before sending: the log says it was handled
  assert.equal(sweepPushes(ny1600), 0);

  const lonely = await makeCouple({ subscribeBoth: false });
  today(lonely.coupleId);
  assert.equal(sweepPushes(ny1600), 0); // the lonely couple has nobody subscribed, and nothing new for the first one
});

test('a gone phone (410) is forgotten; a flaky one is retried once and counted', async () => {
  const c = await makeCouple();
  const daily = today(c.coupleId);
  nextStatus = { [c.aydenSub.endpoint]: 410 };
  notifyPartner({
    coupleId: c.coupleId, actorUserId: c.lynn, dailyId: daily.id, action: 'message',
  });
  await flushPushOutbox();
  assert.equal(countSubscriptions(c.ayden), 0);
  assert.equal(countSubscriptions(c.lynn), 1);

  sent = [];
  nextStatus = { [c.lynnSub.endpoint]: 503 };
  notifyPartner({
    coupleId: c.coupleId, actorUserId: c.ayden, dailyId: daily.id, action: 'message',
  });
  await flushPushOutbox();
  assert.equal(sent.length, 2, 'tried twice');
  assert.equal(get('SELECT failure_count AS n FROM push_subscriptions WHERE user_id = ?', c.lynn).n, 1);

  nextStatus = null;
  notifyPartner({
    coupleId: c.coupleId, actorUserId: c.ayden, dailyId: daily.id, action: 'message',
  });
  await flushPushOutbox();
  const row = get('SELECT failure_count AS n, last_success_at AS at FROM push_subscriptions WHERE user_id = ?', c.lynn);
  assert.equal(row.n, 0);
  assert.ok(row.at);
});

test('a phone that keeps failing is eventually dropped', async () => {
  const c = await makeCouple();
  const daily = today(c.coupleId);
  nextStatus = { [c.aydenSub.endpoint]: 400 };
  for (let i = 0; i < config.PUSH_MAX_FAILURES; i += 1) {
    notifyPartner({
      coupleId: c.coupleId, actorUserId: c.lynn, dailyId: daily.id, action: 'message',
    });
    await flushPushOutbox();
  }
  assert.equal(countSubscriptions(c.ayden), 0);
});

test('a person with two phones gets it on both; one failing does not stop the other', async () => {
  const c = await makeCouple();
  const second = await subscribe(c.ayden, 'web.push.apple.com');
  const daily = today(c.coupleId);
  nextStatus = { [c.aydenSub.endpoint]: 500 };
  notifyPartner({
    coupleId: c.coupleId, actorUserId: c.lynn, dailyId: daily.id, action: 'message',
  });
  await flushPushOutbox();
  assert.ok(sent.some((s) => s.endpoint === second.endpoint && s.payload.body));
});

test('optionally skips people who have the app open right now', async () => {
  const c = await makeCouple();
  const daily = today(c.coupleId);
  config.PUSH_SKIP_IF_CONNECTED = true;
  setConnectedUsersSource(() => new Set([c.ayden]));
  notifyPartner({
    coupleId: c.coupleId, actorUserId: c.lynn, dailyId: daily.id, action: 'message',
  });
  await flushPushOutbox();
  assert.equal(sent.length, 0);
});

test('the test button reaches all your phones, ignores settings, and has a cooldown', async () => {
  const c = await makeCouple();
  await subscribe(c.ayden, 'web.push.apple.com');
  setPrefs(c.ayden, { partnerMessage: false, reminder: false });
  const result = await sendTestPush(c.ayden, NOON);
  assert.equal(result.sent, 2);
  assert.equal(sent[0].payload.kind, 'test');
  await assert.rejects(() => sendTestPush(c.ayden, new Date(NOON.getTime() + 5000)), (e) => e.code === 'rate_limited');
  await sendTestPush(c.ayden, new Date(NOON.getTime() + 60000));

  run('DELETE FROM push_subscriptions WHERE user_id = ?', c.lynn);
  await assert.rejects(() => sendTestPush(c.lynn, NOON), (e) => e.code === 'not_subscribed');
  configurePush({});
  await assert.rejects(() => sendTestPush(c.ayden, new Date(NOON.getTime() + 999999)), (e) => e.code === 'push_unavailable');
});

test('old log rows are pruned, and deleting a person removes their phones and settings', async () => {
  const c = await makeCouple();
  const daily = today(c.coupleId);
  chooseQuestion({
    coupleId: c.coupleId, userId: c.ayden, dailyId: daily.id, questionId: daily.option_ids[0], now: NOON,
  });
  sweepPushes(ny1600);
  assert.ok(get('SELECT count(*) AS n FROM push_log').n > 0);
  sweepPushes(new Date(ny1600.getTime() + (config.PUSH_LOG_KEEP_DAYS + 1) * 24 * 3600 * 1000));
  assert.equal(all('SELECT * FROM push_log WHERE created_at < ?', ny1600.toISOString()).length, 0);

  setPrefs(c.ayden, { reminder: false });
  run('DELETE FROM users WHERE id = ?', c.ayden);
  assert.equal(get('SELECT count(*) AS n FROM push_subscriptions WHERE user_id = ?', c.ayden).n, 0);
  assert.equal(get('SELECT count(*) AS n FROM notification_prefs WHERE user_id = ?', c.ayden).n, 0);
});
