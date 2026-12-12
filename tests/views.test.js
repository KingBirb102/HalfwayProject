/**
 * tests/views.test.js
 * Purpose:  Tests THE HIDDEN-ANSWER RULE in server/views.js. This is the most important
 *           test file: it proves a partner's text never appears before you answer.
 * Run with: npm test
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildStateView, buildTodayView, viewMessageFor, canViewerSeeMessage } from '../server/views.js';

const LYNN = 'user-lynn';
const AYDEN = 'user-ayden';
const members = [
  { id: AYDEN, display_name: 'Ayden', timezone: 'America/New_York' },
  { id: LYNN, display_name: 'Lynn', timezone: 'America/Los_Angeles' },
];
const couple = { code: 'ABCD2345', anniversary_date: null };
const question = { id: 'con-001', category: 'connection', text: 'A question?' };

let counter = 0;
function msg(userId, kind, body) {
  counter += 1;
  return { id: `m${counter}`, user_id: userId, kind, body, created_at: new Date(2026, 10, 19, 12, counter), edited_at: null, deleted_at: null };
}

function today(messages, chosen = true) {
  return {
    daily: { id: 'daily-1', day_key: '2026-11-19', chosen_by: AYDEN, chosen_at: new Date(), option_ids: [question.id] },
    options: [question],
    chosenQuestion: chosen ? question : null,
    messages,
  };
}

/** Everything a viewer can learn, flattened to one string, to check secrets don't leak anywhere. */
function everythingSentTo(viewerId, t) {
  return JSON.stringify(buildStateView({ couple, members, today: t, viewerId }));
}

test('rule: you always see your own message', () => {
  assert.equal(canViewerSeeMessage({ user_id: AYDEN }, AYDEN, new Set()), true);
});

test('rule: partner text is hidden until YOU have answered', () => {
  assert.equal(canViewerSeeMessage({ user_id: LYNN }, AYDEN, new Set([LYNN])), false);
  assert.equal(canViewerSeeMessage({ user_id: LYNN }, AYDEN, new Set([LYNN, AYDEN])), true);
});

test('partner answered, I have not: I get only a boolean, no text, no count', () => {
  const t = today([msg(LYNN, 'answer', 'SECRET-ANSWER-TEXT')]);
  const view = buildTodayView({ today: t, members, viewerId: AYDEN });
  assert.equal(view.partnerHasAnswered, true);
  assert.equal(view.iHaveAnswered, false);
  assert.equal(view.revealed, false);
  assert.equal(view.messages.length, 0);
  assert.ok(!everythingSentTo(AYDEN, t).includes('SECRET-ANSWER-TEXT'));
});

test('partner chat messages sent BEFORE I answer are also hidden', () => {
  const t = today([
    msg(LYNN, 'answer', 'lynn-answer'),
    msg(LYNN, 'chat', 'SECRET-CHAT-ONE'),
    msg(LYNN, 'chat', 'SECRET-CHAT-TWO'),
  ]);
  const sent = everythingSentTo(AYDEN, t);
  assert.ok(!sent.includes('SECRET-CHAT-ONE'));
  assert.ok(!sent.includes('SECRET-CHAT-TWO'));
  assert.ok(!sent.includes('lynn-answer'));
  const view = buildTodayView({ today: t, members, viewerId: AYDEN });
  assert.equal(view.messages.length, 0); // not even a count of hidden messages
});

test('the author still sees their own hidden messages', () => {
  const t = today([msg(LYNN, 'answer', 'lynn-answer'), msg(LYNN, 'chat', 'lynn-chat')]);
  const view = buildTodayView({ today: t, members, viewerId: LYNN });
  assert.equal(view.iHaveAnswered, true);
  assert.equal(view.partnerHasAnswered, false);
  assert.equal(view.messages.length, 2);
  assert.ok(view.messages.every((m) => m.mine === true));
});

test('once I answer, everything (including earlier chat) unlocks, in order', () => {
  const t = today([
    msg(LYNN, 'answer', 'lynn-answer'),
    msg(LYNN, 'chat', 'lynn-chat-early'),
    msg(AYDEN, 'answer', 'ayden-answer'),
  ]);
  const view = buildTodayView({ today: t, members, viewerId: AYDEN });
  assert.equal(view.revealed, true);
  assert.deepEqual(view.messages.map((m) => m.body), ['lynn-answer', 'lynn-chat-early', 'ayden-answer']);
  assert.deepEqual(view.messages.map((m) => m.mine), [false, false, true]);
});

test('mine flag is relative to the viewer (violet/green colouring on both phones)', () => {
  const t = today([msg(LYNN, 'answer', 'l'), msg(AYDEN, 'answer', 'a')]);
  const ayden = buildTodayView({ today: t, members, viewerId: AYDEN }).messages;
  const lynn = buildTodayView({ today: t, members, viewerId: LYNN }).messages;
  assert.deepEqual(ayden.map((m) => m.mine), [false, true]);
  assert.deepEqual(lynn.map((m) => m.mine), [true, false]);
});

test('viewMessageFor returns null for a hidden message (used for live broadcasts)', () => {
  const row = msg(LYNN, 'chat', 'SECRET');
  assert.equal(viewMessageFor({ message: row, viewerId: AYDEN, answeredUserIds: new Set([LYNN]) }), null);
  assert.equal(viewMessageFor({ message: row, viewerId: LYNN, answeredUserIds: new Set([LYNN]) }).body, 'SECRET');
  assert.equal(viewMessageFor({ message: row, viewerId: AYDEN, answeredUserIds: new Set([LYNN, AYDEN]) }).body, 'SECRET');
});

test('message views carry no user ids', () => {
  const t = today([msg(LYNN, 'answer', 'x'), msg(AYDEN, 'answer', 'y')]);
  const view = buildTodayView({ today: t, members, viewerId: AYDEN });
  for (const m of view.messages) assert.deepEqual(Object.keys(m).sort(), ['body', 'createdAt', 'editedAt', 'id', 'kind', 'mine']);
});

test('edited messages carry editedAt', () => {
  const row = msg(AYDEN, 'answer', 'new text');
  row.edited_at = new Date('2026-11-19T12:00:00Z');
  const view = viewMessageFor({ message: row, viewerId: AYDEN, answeredUserIds: new Set([AYDEN]) });
  assert.equal(view.editedAt, '2026-11-19T12:00:00.000Z');
});

test('deleted messages never appear (reserved column)', () => {
  const row = msg(AYDEN, 'chat', 'gone');
  row.deleted_at = new Date();
  assert.equal(viewMessageFor({ message: row, viewerId: AYDEN, answeredUserIds: new Set([AYDEN]) }), null);
});

test('no chosen question means no messages at all', () => {
  const view = buildTodayView({ today: today([], false), members, viewerId: AYDEN });
  assert.equal(view.chosen, null);
  assert.deepEqual(view.messages, []);
  assert.equal(view.options.length, 1);
});

test('chosen info: who chose, from each side', () => {
  const t = today([]);
  assert.equal(buildTodayView({ today: t, members, viewerId: AYDEN }).chosen.byMe, true);
  const lynnView = buildTodayView({ today: t, members, viewerId: LYNN });
  assert.equal(lynnView.chosen.byMe, false);
  assert.equal(lynnView.chosen.byName, 'Ayden');
  assert.equal(lynnView.chosen.categoryName, 'Connection');
});

test('state: before the partner joins there is no day and no partner', () => {
  const state = buildStateView({ couple, members: [members[0]], today: null, viewerId: AYDEN });
  assert.equal(state.partner, null);
  assert.equal(state.today, null);
  assert.equal(state.couple.locked, false);
  assert.equal(state.couple.memberCount, 1);
});

test('state never contains token hash, email or password fields', () => {
  const dirtyMembers = members.map((m) => ({ ...m, token_hash: 'TOKENHASH', recovery_pin_hash: 'PINHASH' }));
  const sent = JSON.stringify(buildStateView({ couple, members: dirtyMembers, today: today([]), viewerId: AYDEN }));
  assert.ok(!sent.includes('TOKENHASH'));
  assert.ok(!sent.includes('PINHASH'));
});
