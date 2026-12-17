/**
 * tests/push.test.js
 * Purpose:  Tests server/services/push.js against a real in-memory SQLite database and a fake
 *           push service: subscriptions, settings, which notifications go to whom, quiet hours,
 *           "never twice", reminders, dead phones, and the test button.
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
  countSubscriptions, getPrefs, setPrefs, notifyQuestionChosen, notifyPartnerAnswered, notifyPartnerMessage,
  sweepPushes, sweepCouple, flushPushOutbox, clearPushOutbox, pendingPushCount, sendTestPush, inQuietHours,
  pushCounts, couplesWithSubscribers,
} from '../server/services/push.js';

const NOON = new Date('2026-11-19T17:00:00Z'); // noon in New York, 9am in Los Angeles
const at = (iso) => new Date(iso);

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

test('settings start on, change one at a time, and reject nonsense', async () => {
  const c = await makeCouple();
  assert.deepEqual(getPrefs(c.ayden), {
    newQuestion: true, questionChosen: true, partnerAnswered: true, partnerMessage: true, reminder: true,
  });
  assert.equal(setPrefs(c.ayden, { reminder: false }).reminder, false);
  assert.equal(getPrefs(c.ayden).partnerMessage, true);
  assert.equal(getPrefs(c.lynn).reminder, true); // personal
  setPrefs(c.ayden, { partnerMessage: false, reminder: true });
  assert.deepEqual([getPrefs(c.ayden).partnerMessage, getPrefs(c.ayden).reminder], [false, true]);
  assert.throws(() => setPrefs(c.ayden, {}), (e) => e.code === 'bad_request');
  assert.throws(() => setPrefs(c.ayden, { nope: true }), (e) => e.code === 'bad_request');
  assert.throws(() => setPrefs(c.ayden, { reminder: 'yes' }), (e) => e.code === 'bad_request');
});

test('picking the question notifies only the partner, once, and says nothing about the question', async () => {
  const c = await makeCouple();
  const daily = today(c.coupleId);
  const questionId = daily.option_ids[0];
  chooseQuestion({
    coupleId: c.coupleId, userId: c.ayden, dailyId: daily.id, questionId, now: NOON,
  });
  notifyQuestionChosen({ coupleId: c.coupleId, actorUserId: c.ayden, dailyId: daily.id });
  notifyQuestionChosen({ coupleId: c.coupleId, actorUserId: c.ayden, dailyId: daily.id }); // repeat: ignored
  assert.equal(pendingPushCount(), 1);
  await flushPushOutbox();

  assert.deepEqual(bodiesFor(c.lynn), ["Ayden picked today's question."]);
  assert.deepEqual(bodiesFor(c.ayden), []);
  const question = get('SELECT text FROM questions WHERE id = ?', questionId).text;
  assert.ok(!JSON.stringify(sent[0].payload).includes(question));
  assert.equal(sent[0].payload.title, config.APP_NAME);
  assert.equal(sent[0].options.topic, 'question_chosen');
  assert.equal(sent[0].options.ttl, config.PUSH_TTL_SECONDS);
});

test('answers: "your turn" for the first answer, "revealed" for the second', async () => {
  const c = await makeCouple();
  const daily = today(c.coupleId);
  notifyPartnerAnswered({
    coupleId: c.coupleId, actorUserId: c.ayden, dailyId: daily.id, revealed: false,
  });
  notifyPartnerAnswered({
    coupleId: c.coupleId, actorUserId: c.lynn, dailyId: daily.id, revealed: true,
  });
  await flushPushOutbox();
  assert.deepEqual(bodiesFor(c.lynn), ['Ayden answered. Your turn.']);
  assert.deepEqual(bodiesFor(c.ayden), ['Lynn answered. Your answers are revealed!']);
});

test('chat messages notify the partner every time and never include the text', async () => {
  const c = await makeCouple();
  const daily = today(c.coupleId);
  notifyPartnerMessage({ coupleId: c.coupleId, actorUserId: c.lynn, dailyId: daily.id });
  notifyPartnerMessage({ coupleId: c.coupleId, actorUserId: c.lynn, dailyId: daily.id });
  await flushPushOutbox();
  assert.deepEqual(bodiesFor(c.ayden), ['Lynn sent you a message.', 'Lynn sent you a message.']);
  assert.equal(sent[0].payload.tag, 'halfway-chat'); // the phone shows one, not two
  assert.equal(sent[0].options.topic, 'partner_message');
});

test('switched-off kinds, people without phones, and a disabled server send nothing', async () => {
  const c = await makeCouple();
  const daily = today(c.coupleId);
  setPrefs(c.ayden, { partnerMessage: false });
  notifyPartnerMessage({ coupleId: c.coupleId, actorUserId: c.lynn, dailyId: daily.id });
  assert.equal(pendingPushCount(), 0);

  run('DELETE FROM push_subscriptions WHERE user_id = ?', c.ayden);
  notifyPartnerAnswered({
    coupleId: c.coupleId, actorUserId: c.lynn, dailyId: daily.id, revealed: false,
  });
  assert.equal(pendingPushCount(), 0);
  assert.equal(get('SELECT count(*) AS n FROM push_log WHERE user_id = ?', c.ayden).n, 0); // no pointless log rows

  configurePush({});
  notifyPartnerMessage({ coupleId: c.coupleId, actorUserId: c.ayden, dailyId: daily.id });
  assert.equal(pendingPushCount(), 0);
  assert.equal(sweepPushes(NOON), 0);
});

test('new question: both people are told once, but not during their quiet hours', async () => {
  const c = await makeCouple();
  // 11:00 UTC on the 20th = 6am in New York and 3am in Los Angeles: both asleep.
  const early = at('2026-11-20T11:00:00Z');
  const daily = today(c.coupleId, early);
  assert.equal(sweepCouple(c.coupleId, early), 0);
  assert.equal(inQuietHours('America/New_York', early), true);

  // 14:00 UTC = 9am New York (awake), 6am Los Angeles (still asleep): only Ayden.
  assert.equal(sweepCouple(c.coupleId, at('2026-11-20T14:00:00Z')), 1);
  // 16:30 UTC = 8:30am in Los Angeles: now Lynn too.
  assert.equal(sweepCouple(c.coupleId, at('2026-11-20T16:30:00Z')), 1);
  // And never again for the same day.
  assert.equal(sweepCouple(c.coupleId, at('2026-11-20T17:30:00Z')), 0);
  await flushPushOutbox();
  assert.deepEqual(bodiesFor(c.ayden), ['A new question is waiting for you two.']);
  assert.deepEqual(bodiesFor(c.lynn), ['A new question is waiting for you two.']);
  assert.equal(daily.id, get('SELECT id FROM daily_questions WHERE couple_id = ?', c.coupleId).id);
});

test('new question is skipped once it has been picked, and when it is too old', async () => {
  const c = await makeCouple();
  const daily = today(c.coupleId);
  chooseQuestion({
    coupleId: c.coupleId, userId: c.lynn, dailyId: daily.id, questionId: daily.option_ids[0], now: NOON,
  });
  assert.equal(sweepCouple(c.coupleId, NOON), 0);

  const c2 = await makeCouple();
  today(c2.coupleId);
  assert.equal(sweepCouple(c2.coupleId, at('2026-11-20T15:00:00Z')), 0); // 22 hours later: stale
});

test('new question respects each person\'s setting', async () => {
  const c = await makeCouple();
  today(c.coupleId);
  setPrefs(c.lynn, { newQuestion: false });
  assert.equal(sweepCouple(c.coupleId, NOON), 1);
  await flushPushOutbox();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].userId, c.ayden);
});

test('reminder: one nudge, only after the wait, never in quiet hours, never if you already answered', async () => {
  const c = await makeCouple();
  const daily = today(c.coupleId);
  chooseQuestion({
    coupleId: c.coupleId, userId: c.ayden, dailyId: daily.id, questionId: daily.option_ids[0], now: NOON,
  });
  insertMessage({
    id: crypto.randomUUID(), dailyId: daily.id, userId: c.ayden, kind: 'answer', body: 'hi', now: NOON,
  });

  assert.equal(sweepCouple(c.coupleId, at('2026-11-19T19:00:00Z')), 0); // 2 hours: too soon
  assert.equal(sweepCouple(c.coupleId, at('2026-11-20T06:30:00Z')), 0); // 10:30pm in Los Angeles: quiet
  assert.equal(sweepCouple(c.coupleId, at('2026-11-19T20:30:00Z')), 1); // 3.5 hours later
  assert.equal(sweepCouple(c.coupleId, at('2026-11-19T21:30:00Z')), 0); // only once
  await flushPushOutbox();
  assert.deepEqual(bodiesFor(c.lynn), ["Ayden answered a while ago. Whenever you're ready."]);
  assert.equal(sent[0].options.urgency, 'low');

  // If Lynn answers, nobody is reminded of anything.
  const c2 = await makeCouple();
  const d2 = today(c2.coupleId);
  chooseQuestion({
    coupleId: c2.coupleId, userId: c2.lynn, dailyId: d2.id, questionId: d2.option_ids[0], now: NOON,
  });
  for (const userId of [c2.ayden, c2.lynn]) {
    insertMessage({
      id: crypto.randomUUID(), dailyId: d2.id, userId, kind: 'answer', body: 'x', now: NOON,
    });
  }
  assert.equal(sweepCouple(c2.coupleId, at('2026-11-19T22:00:00Z')), 0);
});

test('sweepPushes covers only couples with phones, and survives a restart without repeating', async () => {
  const c = await makeCouple();
  today(c.coupleId);
  assert.equal(sweepPushes(NOON), 2);
  clearPushOutbox(); // as if the Hub restarted before sending: the log says they were handled
  assert.equal(sweepPushes(NOON), 0);

  const lonely = await makeCouple({ subscribeBoth: false });
  today(lonely.coupleId);
  assert.equal(sweepPushes(NOON), 0);
});

test('a gone phone (410) is forgotten; a flaky one is retried once and counted', async () => {
  const c = await makeCouple();
  const daily = today(c.coupleId);
  nextStatus = { [c.aydenSub.endpoint]: 410 };
  notifyPartnerMessage({ coupleId: c.coupleId, actorUserId: c.lynn, dailyId: daily.id });
  await flushPushOutbox();
  assert.equal(countSubscriptions(c.ayden), 0);
  assert.equal(countSubscriptions(c.lynn), 1);

  sent = [];
  nextStatus = { [c.lynnSub.endpoint]: 503 };
  notifyPartnerMessage({ coupleId: c.coupleId, actorUserId: c.ayden, dailyId: daily.id });
  await flushPushOutbox();
  assert.equal(sent.length, 2, 'tried twice');
  assert.equal(get('SELECT failure_count AS n FROM push_subscriptions WHERE user_id = ?', c.lynn).n, 1);

  // A success clears the count.
  nextStatus = null;
  notifyPartnerMessage({ coupleId: c.coupleId, actorUserId: c.ayden, dailyId: daily.id });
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
    notifyPartnerMessage({ coupleId: c.coupleId, actorUserId: c.lynn, dailyId: daily.id });
    await flushPushOutbox();
  }
  assert.equal(countSubscriptions(c.ayden), 0);
});

test('a person with two phones gets it on both; one failing does not stop the other', async () => {
  const c = await makeCouple();
  const second = await subscribe(c.ayden, 'web.push.apple.com');
  const daily = today(c.coupleId);
  nextStatus = { [c.aydenSub.endpoint]: 500 };
  notifyPartnerMessage({ coupleId: c.coupleId, actorUserId: c.lynn, dailyId: daily.id });
  await flushPushOutbox();
  assert.ok(sent.some((s) => s.endpoint === second.endpoint && s.payload.body));
});

test('optionally skips people who have the app open right now', async () => {
  const c = await makeCouple();
  const daily = today(c.coupleId);
  config.PUSH_SKIP_IF_CONNECTED = true;
  setConnectedUsersSource(() => new Set([c.ayden]));
  notifyPartnerMessage({ coupleId: c.coupleId, actorUserId: c.lynn, dailyId: daily.id });
  await flushPushOutbox();
  assert.equal(sent.length, 0);
});

test('the test button reaches all your phones, ignores settings, and has a cooldown', async () => {
  const c = await makeCouple();
  await subscribe(c.ayden, 'web.push.apple.com');
  setPrefs(c.ayden, { partnerMessage: false, partnerAnswered: false });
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
  today(c.coupleId);
  sweepPushes(NOON);
  assert.ok(get('SELECT count(*) AS n FROM push_log').n > 0);
  sweepPushes(new Date(NOON.getTime() + (config.PUSH_LOG_KEEP_DAYS + 1) * 24 * 3600 * 1000));
  assert.equal(all('SELECT * FROM push_log WHERE created_at < ?', NOON.toISOString()).length, 0);

  setPrefs(c.ayden, { reminder: false });
  run('DELETE FROM users WHERE id = ?', c.ayden);
  assert.equal(get('SELECT count(*) AS n FROM push_subscriptions WHERE user_id = ?', c.ayden).n, 0);
  assert.equal(get('SELECT count(*) AS n FROM notification_prefs WHERE user_id = ?', c.ayden).n, 0);
});

test('quiet hours handle the midnight wrap and a disabled window', () => {
  const ny = (hhmm) => new Date(`2026-11-19T${hhmm}:00Z`); // New York is UTC-5 in November
  assert.equal(inQuietHours('America/New_York', ny('02:30')), false); // 9:30pm
  assert.equal(inQuietHours('America/New_York', ny('03:00')), true); // 10:00pm
  assert.equal(inQuietHours('America/New_York', ny('09:00')), true); // 4:00am
  assert.equal(inQuietHours('America/New_York', ny('12:59')), true); // 7:59am
  assert.equal(inQuietHours('America/New_York', ny('13:00')), false); // 8:00am
  assert.equal(inQuietHours('Not/AZone', ny('13:00')), false); // falls back to UTC, 1pm

  const saved = config.PUSH_QUIET_HOURS;
  config.PUSH_QUIET_HOURS = { startHour: 0, endHour: 0 };
  assert.equal(inQuietHours('America/New_York', ny('09:00')), false);
  config.PUSH_QUIET_HOURS = { startHour: 1, endHour: 5 }; // a window that does not wrap
  assert.equal(inQuietHours('UTC', ny('03:00')), true);
  assert.equal(inQuietHours('UTC', ny('06:00')), false);
  config.PUSH_QUIET_HOURS = saved;
});
