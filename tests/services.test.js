/**
 * tests/services.test.js
 * Purpose:  Tests the real game rules against a real (in-memory) SQLite database:
 *           pairing, the code lock, first-to-pick, hidden answers, edits, email login,
 *           idempotent sends, day rollover, and question seeding.
 * Run with: npm test
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDatabase } from './helpers/test-db.js';
import { all, get } from '../server/db.js';
import { runMigrations } from '../server/migrate.js';
import { seedQuestions, loadQuestionFile } from '../server/services/questions.js';
import {
  createCouple, joinCouple, loginAccount, authenticateToken, updateProfile, getCoupleWithMembers, setAnniversaryIfEmpty,
} from '../server/services/couples.js';
import { ensureToday, chooseQuestion, setDayCreatedHook } from '../server/services/daily.js';
import { insertMessage, editMessage, getMessagesForDaily } from '../server/services/messages.js';
import { loadSnapshot } from '../server/services/state.js';
import { buildStateView, buildHistoryView } from '../server/views.js';
import { loadHistory } from '../server/services/history.js';

const NOON = new Date('2026-11-19T17:00:00Z'); // noon in New York, 9am in Los Angeles
const NEXT_DAY = new Date('2026-11-20T17:00:00Z');

/** A couple with Ayden (New York) and Lynn (Los Angeles). */
async function makeCouple() {
  freshDatabase();
  const a = await createCouple({ name: 'Ayden', email: 'ayden1@example.com', password: 'pw-ayden-123', timezone: 'America/New_York', password: 'pw-test-123' });
  const l = await joinCouple({ code: a.code, name: 'Lynn', email: 'lynn101@example.com', password: 'pw-test-123', timezone: 'America/Los_Angeles', password: 'pw-test-123' });
  return { a, l, coupleId: a.coupleId };
}

function viewFor(coupleId, viewerId, now = NOON) {
  const snapshot = loadSnapshot(coupleId, now);
  return buildStateView({ ...snapshot, viewerId, serverNow: now });
}

test('migrations are safe to run twice, and the questions load once (and survive the email reset)', () => {
  freshDatabase();
  runMigrations();
  assert.equal(all('SELECT id FROM schema_migrations').length, 2);
  assert.equal(get('SELECT count(*) AS n FROM questions').n, 24);
  assert.equal(seedQuestions(), false); // same list: it writes nothing
});

test('seeding updates edited text and retires removed questions without deleting them', () => {
  freshDatabase();
  const list = loadQuestionFile();
  const edited = list.slice(1).map((q, i) => (i === 0 ? { ...q, text: 'A brand new wording of this question?' } : q));
  assert.equal(seedQuestions(edited), true);
  assert.equal(get('SELECT count(*) AS n FROM questions').n, 24); // nothing deleted
  assert.equal(get('SELECT active FROM questions WHERE id = ?', list[0].id).active, 0);
  assert.equal(get('SELECT text FROM questions WHERE id = ?', list[1].id).text, 'A brand new wording of this question?');
});

test('a bad question file is rejected with a readable message', () => {
  freshDatabase();
  assert.throws(() => seedQuestions([{ id: 'x-1', category: 'nope', text: 'Hello there?' }]), /unknown category/);
  assert.throws(() => seedQuestions([{ id: 'x-1', category: 'future', text: 'Hello there?' }, { id: 'x-1', category: 'future', text: 'Hello again?' }]), /repeats the id/);
});

test('pairing: code works once, then the couple is locked; names must differ', async () => {
  freshDatabase();
  const a = await createCouple({ name: 'Ayden', email: 'ayden2@example.com', password: 'pw-ayden-123', timezone: 'America/New_York', password: 'pw-test-123' });
  assert.match(a.code, /^[A-HJKMNP-Z2-9]{8}$/);
  await assert.rejects(joinCouple({ code: a.code, name: 'ayden', email: 'ayden102@example.com', password: 'pw-test-123', timezone: 'America/Los_Angeles', password: 'pw-test-123' }), { code: 'name_taken' });
  await assert.rejects(joinCouple({ code: 'ZZZZZZZZ', name: 'Lynn', email: 'lynn103@example.com', password: 'pw-test-123', timezone: 'America/Los_Angeles', password: 'pw-test-123' }), { code: 'code_not_found' });
  const l = await joinCouple({ code: a.code, name: 'Lynn', email: 'lynn104@example.com', password: 'pw-test-123', timezone: 'America/Los_Angeles', password: 'pw-test-123' });
  assert.equal(l.coupleId, a.coupleId);
  await assert.rejects(joinCouple({ code: a.code, name: 'Third', email: 'third105@example.com', password: 'pw-test-123', timezone: 'Asia/Tokyo', password: 'pw-test-123' }), { code: 'code_locked' });
  assert.equal(getCoupleWithMembers(a.coupleId).members.length, 2);
});

test('two people joining at the same moment: only one gets in', async () => {
  freshDatabase();
  const a = await createCouple({ name: 'Ayden', email: 'ayden3@example.com', password: 'pw-ayden-123', timezone: 'America/New_York', password: 'pw-test-123' });
  const results = await Promise.allSettled([
    joinCouple({ code: a.code, name: 'Lynn', email: 'lynn106@example.com', password: 'pw-test-123', timezone: 'America/Los_Angeles', password: 'pw-test-123' }),
    joinCouple({ code: a.code, name: 'Sam', email: 'sam107@example.com', password: 'pw-test-123', timezone: 'America/Chicago', password: 'pw-test-123' }),
  ]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(results.filter((r) => r.status === 'rejected')[0].reason.code, 'code_locked');
  assert.equal(getCoupleWithMembers(a.coupleId).members.length, 2);
});

test('tokens and passwords: the token is stored hashed, and the password is never sent to a phone', async () => {
  const { a } = await makeCouple();
  const row = get('SELECT token_hash, password FROM users WHERE id = ?', a.userId);
  assert.notEqual(row.token_hash, a.token);
  assert.equal(row.token_hash.length, 64);
  assert.equal(row.password, 'pw-test-123'); // stored as typed, by decision
  assert.deepEqual(authenticateToken(a.token), { id: a.userId, coupleId: a.coupleId });
  assert.equal(authenticateToken('x'.repeat(43)), null);
  assert.equal(authenticateToken(undefined), null);
});

test('no day until both have joined; then one shared day with 3 options, created once', async () => {
  freshDatabase();
  const a = await createCouple({ name: 'Ayden', email: 'ayden4@example.com', password: 'pw-ayden-123', timezone: 'America/New_York', password: 'pw-test-123' });
  assert.equal(ensureToday(a.coupleId, NOON), null);
  await joinCouple({ code: a.code, name: 'Lynn', email: 'lynn108@example.com', password: 'pw-test-123', timezone: 'America/Los_Angeles', password: 'pw-test-123' });
  const first = ensureToday(a.coupleId, NOON);
  const second = ensureToday(a.coupleId, NOON);
  assert.equal(first.created, true);
  assert.equal(second.created, false);
  assert.equal(first.daily.id, second.daily.id);
  assert.equal(first.daily.option_ids.length, 3);
  assert.equal(first.daily.day_key, '2026-11-19');
  assert.equal(get('SELECT count(*) AS n FROM daily_questions').n, 1);
});

test('a new day is created at the new date and tells the hook', async () => {
  const { coupleId } = await makeCouple();
  const calls = [];
  setDayCreatedHook((id) => calls.push(id));
  const day1 = ensureToday(coupleId, NOON);
  const day2 = ensureToday(coupleId, NEXT_DAY);
  await new Promise((resolve) => setImmediate(resolve));
  assert.notEqual(day1.daily.id, day2.daily.id);
  assert.equal(day2.daily.day_key, '2026-11-20');
  assert.deepEqual(calls, [coupleId, coupleId]);
  setDayCreatedHook(() => {});
});

test('day follows the EARLIEST time zone: 3 a.m. in New York is still "yesterday" for Los Angeles', async () => {
  const { coupleId } = await makeCouple();
  // 2026-11-20 07:30 UTC = 02:30 New York, 23:30 (Nov 19) Los Angeles
  const day = ensureToday(coupleId, new Date('2026-11-20T07:30:00Z'));
  assert.equal(day.daily.day_key, '2026-11-19');
});

test('first to pick wins; the other gets already_chosen with the winner named', async () => {
  const { a, l, coupleId } = await makeCouple();
  const { daily } = ensureToday(coupleId, NOON);
  const [first, second, third] = daily.option_ids;

  const won = chooseQuestion({ coupleId, userId: a.userId, dailyId: daily.id, questionId: first, now: NOON });
  assert.equal(won.chosen_question_id, first);
  assert.throws(
    () => chooseQuestion({ coupleId, userId: l.userId, dailyId: daily.id, questionId: second, now: NOON }),
    (err) => err.code === 'already_chosen' && err.extra.chosenByName === 'Ayden' && err.extra.resync === true,
  );
  assert.equal(get('SELECT chosen_by FROM daily_questions WHERE id = ?', daily.id).chosen_by, a.userId);
  assert.equal(get('SELECT chosen_question_id AS q FROM daily_questions WHERE id = ?', daily.id).q, first);
  assert.ok(third);
});

test('picking something that is not an option, or on the wrong day, is refused', async () => {
  const { a, coupleId } = await makeCouple();
  const { daily } = ensureToday(coupleId, NOON);
  assert.throws(() => chooseQuestion({ coupleId, userId: a.userId, dailyId: daily.id, questionId: 'nope-000', now: NOON }), { code: 'not_an_option' });
  assert.throws(() => chooseQuestion({ coupleId, userId: a.userId, dailyId: daily.id, questionId: daily.option_ids[0], now: NEXT_DAY }), { code: 'day_changed' });
});

test('HIDDEN ANSWERS: nothing of the partner is in what you receive until you answer', async () => {
  const { a, l, coupleId } = await makeCouple();
  const { daily } = ensureToday(coupleId, NOON);
  chooseQuestion({ coupleId, userId: a.userId, dailyId: daily.id, questionId: daily.option_ids[0], now: NOON });

  insertMessage({ id: crypto.randomUUID(), dailyId: daily.id, userId: l.userId, kind: 'answer', body: 'LYNN-SECRET-ANSWER', now: NOON });
  insertMessage({ id: crypto.randomUUID(), dailyId: daily.id, userId: l.userId, kind: 'chat', body: 'LYNN-SECRET-CHAT', now: NOON });

  const before = JSON.stringify(viewFor(coupleId, a.userId));
  assert.ok(!before.includes('LYNN-SECRET'));
  assert.equal(viewFor(coupleId, a.userId).today.partnerHasAnswered, true);
  assert.equal(viewFor(coupleId, a.userId).today.messages.length, 0);
  assert.equal(viewFor(coupleId, l.userId).today.messages.length, 2); // Lynn sees her own

  insertMessage({ id: crypto.randomUUID(), dailyId: daily.id, userId: a.userId, kind: 'answer', body: 'ayden-answer', now: NOON });
  const after = viewFor(coupleId, a.userId).today;
  assert.equal(after.revealed, true);
  assert.deepEqual(after.messages.map((m) => m.body), ['LYNN-SECRET-ANSWER', 'LYNN-SECRET-CHAT', 'ayden-answer']);
});

test('sending is idempotent (retries are safe) and only one answer per person per day', async () => {
  const { a, coupleId } = await makeCouple();
  const { daily } = ensureToday(coupleId, NOON);
  const id = crypto.randomUUID();
  const one = insertMessage({ id, dailyId: daily.id, userId: a.userId, kind: 'answer', body: 'first', now: NOON });
  const retry = insertMessage({ id, dailyId: daily.id, userId: a.userId, kind: 'answer', body: 'first', now: NOON });
  assert.equal(one.created, true);
  assert.equal(retry.created, false);
  assert.throws(() => insertMessage({ id: crypto.randomUUID(), dailyId: daily.id, userId: a.userId, kind: 'answer', body: 'second', now: NOON }), { code: 'already_answered' });
  assert.equal(getMessagesForDaily(daily.id).length, 1);
});

test('messages come back in the order they were written', async () => {
  const { a, l, coupleId } = await makeCouple();
  const { daily } = ensureToday(coupleId, NOON);
  const bodies = ['one', 'two', 'three', 'four'];
  insertMessage({ id: crypto.randomUUID(), dailyId: daily.id, userId: a.userId, kind: 'answer', body: bodies[0], now: NOON });
  insertMessage({ id: crypto.randomUUID(), dailyId: daily.id, userId: l.userId, kind: 'answer', body: bodies[1], now: NOON });
  insertMessage({ id: crypto.randomUUID(), dailyId: daily.id, userId: a.userId, kind: 'chat', body: bodies[2], now: NOON });
  insertMessage({ id: crypto.randomUUID(), dailyId: daily.id, userId: l.userId, kind: 'chat', body: bodies[3], now: NOON });
  assert.deepEqual(getMessagesForDaily(daily.id).map((m) => m.body), bodies);
});

test('editing: only your own message, stamps edited_at, same text changes nothing', async () => {
  const { a, l, coupleId } = await makeCouple();
  const { daily } = ensureToday(coupleId, NOON);
  const id = crypto.randomUUID();
  insertMessage({ id, dailyId: daily.id, userId: a.userId, kind: 'answer', body: 'draft', now: NOON });
  const limits = { answer: 2000, chat: 1000 };

  assert.throws(() => editMessage({ id, userId: l.userId, coupleId, body: 'hijack', maxLengths: limits }), { code: 'not_found' });
  assert.equal(editMessage({ id, userId: a.userId, coupleId, body: 'draft', maxLengths: limits }).changed, false);
  const edited = editMessage({ id, userId: a.userId, coupleId, body: 'final', maxLengths: limits, now: NEXT_DAY });
  assert.equal(edited.changed, true);
  assert.equal(edited.row.body, 'final');
  assert.equal(edited.row.edited_at, NEXT_DAY.toISOString());
  assert.throws(() => editMessage({ id, userId: a.userId, coupleId, body: 'x'.repeat(2001), maxLengths: limits }), { code: 'bad_request' });
});

test('login: right email and password gives a new token and kills the old one; a wrong password looks the same as an unknown email', async () => {
  const { a, coupleId } = await makeCouple();
  const email = get('SELECT email FROM users WHERE id = ?', a.userId).email;
  await assert.rejects(loginAccount({ email, password: 'wrong-password' }), { code: 'login_failed' });
  await assert.rejects(loginAccount({ email: 'nobody@example.com', password: 'pw-test-123' }), { code: 'login_failed' });
  const back = await loginAccount({ email: email.toUpperCase(), password: 'pw-test-123' }).catch(() => loginAccount({ email, password: 'pw-test-123' }));
  assert.notEqual(back.token, a.token);
  assert.equal(authenticateToken(a.token), null);
  assert.equal(authenticateToken(back.token).id, a.userId);
  assert.equal(back.coupleId, coupleId);
});

test('email is unique across the whole app: a second account with the same email is refused', async () => {
  freshDatabase();
  await createCouple({ name: 'Ayden', email: 'shared@example.com', password: 'pw-test-123', timezone: 'America/New_York' });
  await assert.rejects(createCouple({ name: 'Other', email: 'shared@example.com', password: 'pw-other-123', timezone: 'Asia/Tokyo' }), { code: 'email_taken' });
});

test('changing your name is checked against your partner, case-insensitively', async () => {
  const { a } = await makeCouple();
  assert.throws(() => updateProfile(a.userId, { name: 'LYNN' }), { code: 'name_taken' });
  updateProfile(a.userId, { name: 'Ayd', email: 'ayd5@example.com', password: 'pw-ayd-123', timezone: 'Europe/London' });
  assert.equal(get('SELECT display_name, timezone FROM users WHERE id = ?', a.userId).timezone, 'Europe/London');
});

test('changing time zone can change which day it is for the couple', async () => {
  const { l, coupleId } = await makeCouple();
  assert.equal(ensureToday(coupleId, new Date('2026-11-20T07:30:00Z')).daily.day_key, '2026-11-19'); // LA is the earliest
  updateProfile(l.userId, { timezone: 'America/New_York' }); // now both in New York
  assert.equal(ensureToday(coupleId, new Date('2026-11-20T07:30:00Z')).daily.day_key, '2026-11-20');
});

test('options do not repeat across days until the pool is used up', async () => {
  const { a, coupleId } = await makeCouple();
  const seen = new Set();
  for (let day = 0; day < 8; day++) {
    const now = new Date(Date.UTC(2026, 10, 19 + day, 17));
    const { daily } = ensureToday(coupleId, now);
    const pick = daily.option_ids[0];
    assert.ok(!seen.has(pick), `question ${pick} came back on day ${day}`);
    seen.add(pick);
    chooseQuestion({ coupleId, userId: a.userId, dailyId: daily.id, questionId: pick, now });
  }
  assert.equal(seen.size, 8);
});

test('state view never contains token hashes, emails or passwords', async () => {
  const { a, coupleId } = await makeCouple();
  const sent = JSON.stringify(viewFor(coupleId, a.userId));
  const row = get('SELECT token_hash, email, password FROM users WHERE id = ?', a.userId);
  assert.ok(!sent.includes(row.token_hash));
  assert.ok(!sent.includes(row.email));
  assert.ok(!sent.includes(row.password));
});

test('anniversary: "unknown" (empty) is valid, the first date set wins, and nothing overwrites it', async () => {
  freshDatabase();
  const a = await createCouple({ name: 'Ayden', email: 'ayden6@example.com', password: 'pw-ayden-123', timezone: 'America/New_York', password: 'pw-test-123' }); // creator skips it
  const l = await joinCouple({ code: a.code, name: 'Lynn', email: 'lynn109@example.com', password: 'pw-test-123', timezone: 'America/Los_Angeles', password: 'pw-test-123' });
  assert.equal(getCoupleWithMembers(a.coupleId).couple.anniversary_date, null);
  assert.equal(viewFor(a.coupleId, l.userId).couple.anniversaryDate, null);

  assert.equal(setAnniversaryIfEmpty(a.coupleId, '2024-02-29'), true); // the joiner fills it in
  assert.equal(setAnniversaryIfEmpty(a.coupleId, '2025-01-01'), false); // too late: it is already set
  assert.equal(getCoupleWithMembers(a.coupleId).couple.anniversary_date, '2024-02-29');
  assert.equal(viewFor(a.coupleId, a.userId).couple.anniversaryDate, '2024-02-29');
});

test('anniversary: the creator\'s date is kept even if the joiner sends a different one', async () => {
  freshDatabase();
  const a = await createCouple({ name: 'Ayden', email: 'ayden7@example.com', password: 'pw-ayden-123', timezone: 'America/New_York', password: 'pw-test-123', anniversaryDate: '2023-05-06' });
  await joinCouple({ code: a.code, name: 'Lynn', email: 'lynn110@example.com', password: 'pw-test-123', timezone: 'America/Los_Angeles', password: 'pw-test-123', anniversaryDate: '2020-01-01' });
  assert.equal(getCoupleWithMembers(a.coupleId).couple.anniversary_date, '2023-05-06');
  assert.equal(setAnniversaryIfEmpty(a.coupleId, '2021-01-01'), false);
});

/** Plays one full day: Ayden picks, then each person in `answerers` answers. Returns the day. */
function playDay(coupleId, a, l, now, { answerers = ['a', 'l'] } = {}) {
  const { daily } = ensureToday(coupleId, now);
  chooseQuestion({ coupleId, userId: a.userId, dailyId: daily.id, questionId: daily.option_ids[0], now });
  if (answerers.includes('a')) insertMessage({ id: crypto.randomUUID(), dailyId: daily.id, userId: a.userId, kind: 'answer', body: `A answer ${daily.day_key}`, now });
  if (answerers.includes('l')) insertMessage({ id: crypto.randomUUID(), dailyId: daily.id, userId: l.userId, kind: 'answer', body: `L answer ${daily.day_key}`, now });
  return daily;
}

test('history: past days only, newest first, never today, paged with a cursor', async () => {
  const { a, l, coupleId } = await makeCouple();
  const days = [];
  for (let i = 0; i < 5; i += 1) days.push(playDay(coupleId, a, l, new Date(Date.UTC(2026, 10, 10 + i, 17))));
  const today = new Date(Date.UTC(2026, 10, 15, 17));
  ensureToday(coupleId, today); // today exists but nothing is picked yet

  const page1 = buildHistoryView({ ...loadHistory(coupleId, { now: today, limit: 3 }), viewerId: a.userId });
  assert.equal(page1.days.length, 3);
  assert.equal(page1.hasMore, true);
  assert.deepEqual(page1.days.map((d) => d.dayKey), ['2026-11-14', '2026-11-13', '2026-11-12']);
  assert.equal(page1.next, '2026-11-12');
  assert.ok(!('options' in page1.days[0]));

  const page2 = buildHistoryView({ ...loadHistory(coupleId, { now: today, before: page1.next, limit: 3 }), viewerId: a.userId });
  assert.deepEqual(page2.days.map((d) => d.dayKey), ['2026-11-11', '2026-11-10']);
  assert.equal(page2.hasMore, false);
});

test('history: a day with no chosen question is left out', async () => {
  const { a, l, coupleId } = await makeCouple();
  ensureToday(coupleId, new Date('2026-11-10T17:00:00Z')); // nobody picked
  playDay(coupleId, a, l, new Date('2026-11-11T17:00:00Z'));
  const view = buildHistoryView({ ...loadHistory(coupleId, { now: new Date('2026-11-12T17:00:00Z') }), viewerId: a.userId });
  assert.deepEqual(view.days.map((d) => d.dayKey), ['2026-11-11']);
});

test('HIDDEN ANSWERS stay hidden in history: no answer from you means nothing from your partner, forever', async () => {
  const { a, l, coupleId } = await makeCouple();
  playDay(coupleId, a, l, new Date('2026-11-10T17:00:00Z'), { answerers: ['l'] }); // only Lynn answered
  playDay(coupleId, a, l, new Date('2026-11-11T17:00:00Z')); // both answered
  const later = new Date('2026-11-13T17:00:00Z');
  const forAyden = buildHistoryView({ ...loadHistory(coupleId, { now: later }), viewerId: a.userId });
  const forLynn = buildHistoryView({ ...loadHistory(coupleId, { now: later }), viewerId: l.userId });

  const oldAyden = forAyden.days.find((d) => d.dayKey === '2026-11-10');
  assert.equal(oldAyden.iHaveAnswered, false);
  assert.equal(oldAyden.partnerHasAnswered, true);
  assert.equal(oldAyden.messages.length, 0);
  assert.ok(!JSON.stringify(forAyden).includes('L answer 2026-11-10'));

  const oldLynn = forLynn.days.find((d) => d.dayKey === '2026-11-10');
  assert.equal(oldLynn.messages.length, 1); // Lynn sees her own
  const both = forAyden.days.find((d) => d.dayKey === '2026-11-11');
  assert.equal(both.revealed, true);
  assert.equal(both.messages.length, 2);
});

test('history: before the second person joins there is nothing to show', async () => {
  freshDatabase();
  const a = await createCouple({ name: 'Ayden', email: 'ayden8@example.com', password: 'pw-ayden-123', timezone: 'America/New_York', password: 'pw-test-123' });
  const history = loadHistory(a.coupleId);
  assert.deepEqual(history.days, []);
  assert.equal(history.hasMore, false);
});
