/**
 * tests/categories.test.js
 * Purpose:  Tests the "which categories do we want" feature against a real in-memory database:
 *           the creator's choice at sign-up, accounts with no saved choice, changes that wait for
 *           the next day, the at-least-one rule, telling the partner, reshuffle, and that the list
 *           really comes from server/config.js.
 * Run with: npm test
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDatabase } from './helpers/test-db.js';
import { all, get, run } from '../server/db.js';
import { config } from '../server/config.js';
import { seedQuestions, loadQuestionFile } from '../server/services/questions.js';
import { createCouple, joinCouple } from '../server/services/couples.js';
import { ensureToday, chooseQuestion, reshuffleToday } from '../server/services/daily.js';
import { requestCategoryChange, checkSelection } from '../server/services/categories.js';
import { loadSnapshot } from '../server/services/state.js';
import { buildStateView } from '../server/views.js';
import { cleanCategories } from '../server/lib/validate.js';

const NOON = new Date('2026-11-19T17:00:00Z'); // noon in New York, 9am in Los Angeles
const NEXT_DAY = new Date('2026-11-20T17:00:00Z');
const ALL = config.CATEGORIES.map((c) => c.slug);

async function makeCouple(categories) {
  freshDatabase();
  const a = await createCouple({
    name: 'Ayden', email: 'ayden1@example.com', password: 'pw-test-123', timezone: 'America/New_York', categories,
  });
  const l = await joinCouple({ code: a.code, name: 'Lynn', email: 'lynn101@example.com', password: 'pw-test-123', timezone: 'America/Los_Angeles' });
  return { a, l, coupleId: a.coupleId };
}

const view = (coupleId, viewerId, now = NOON) => buildStateView({ ...loadSnapshot(coupleId, now), viewerId, serverNow: now });
const categoryOf = (id) => get('SELECT category FROM questions WHERE id = ?', id).category;
const optionCategories = (daily) => new Set(daily.option_ids.map(categoryOf));

test('a couple with no saved choice (every account from before the feature) has every category on', async () => {
  const { a, coupleId } = await makeCouple(undefined);
  assert.equal(get('SELECT count(*) AS n FROM couple_categories').n, 0);
  const v = view(coupleId, a.userId);
  assert.deepEqual(v.categories.current, ALL);
  assert.deepEqual(v.categories.available.map((c) => c.slug), ALL); // the phones get the config list
  assert.equal(v.categories.next, null);
  assert.equal(v.categories.chosenBy, null);
});

test("the creator's choice at sign-up is used straight away, and the partner can see who chose", async () => {
  const { a, l, coupleId } = await makeCouple(['connection', 'future']);
  const { daily } = ensureToday(coupleId, NOON);
  for (const category of optionCategories(daily)) assert.ok(['connection', 'future'].includes(category));

  const partnerView = view(coupleId, l.userId);
  assert.deepEqual(partnerView.categories.current, ['connection', 'future']);
  assert.deepEqual(partnerView.categories.chosenBy, { byMe: false, name: 'Ayden' });
  assert.equal(view(coupleId, a.userId).categories.chosenBy.byMe, true);
});

test('choosing every category is saved as "everything", so categories added to the config later switch on by themselves', async () => {
  const { coupleId } = await makeCouple(ALL);
  assert.equal(get('SELECT enabled FROM couple_categories WHERE couple_id = ?', coupleId).enabled, null);
});

test('a change in Settings waits for the next day, and the partner is told', async () => {
  const { a, l, coupleId } = await makeCouple(ALL);
  const today = ensureToday(coupleId, NOON).daily;

  const result = requestCategoryChange({ coupleId, userId: a.userId, slugs: ['important'], now: NOON });
  assert.deepEqual({ changed: result.changed, notify: result.notify }, { changed: true, notify: true });
  assert.equal(result.startsOn, '2026-11-20');

  // Today is untouched.
  assert.deepEqual(ensureToday(coupleId, NOON).daily.option_ids, today.option_ids);
  assert.deepEqual(view(coupleId, a.userId).categories.current, ALL);

  // What each person sees: Lynn is told Ayden changed it; Ayden sees it is his own change.
  const forLynn = view(coupleId, l.userId).categories.next;
  assert.deepEqual({ ...forLynn, at: undefined }, { categories: ['important'], startsOn: '2026-11-20', byMe: false, byName: 'Ayden', at: undefined });
  assert.equal(view(coupleId, a.userId).categories.next.byMe, true);

  // Tomorrow's draw uses the new set, and the change stops being "waiting".
  const tomorrow = ensureToday(coupleId, NEXT_DAY).daily;
  assert.notEqual(tomorrow.id, today.id);
  assert.deepEqual([...optionCategories(tomorrow)], ['important']);
  const after = view(coupleId, l.userId, NEXT_DAY).categories;
  assert.deepEqual(after.current, ['important']);
  assert.equal(after.next, null);
});

test('at least one category must stay on, and it must have questions', async () => {
  const { a, coupleId } = await makeCouple(ALL);
  assert.throws(() => cleanCategories([]), (e) => e.code === 'no_categories');
  assert.throws(() => cleanCategories(['not-a-category']), (e) => e.code === 'no_categories'); // nothing valid left
  assert.throws(() => cleanCategories('connection'), (e) => e.code === 'bad_request');
  assert.throws(() => requestCategoryChange({ coupleId, userId: a.userId, slugs: [], now: NOON }), (e) => e.code === 'no_categories');
  assert.deepEqual(cleanCategories(['future', 'connection', 'connection', 'bogus']), ['connection', 'future']); // config order, no repeats, unknown dropped

  // A category in the config that has no questions yet can't be the only one on.
  config.CATEGORIES.push({ slug: 'brand-new', name: 'Brand New', blurb: '' });
  try {
    assert.throws(() => checkSelection(coupleId, ['brand-new']), (e) => e.code === 'categories_empty');
    assert.deepEqual(checkSelection(coupleId, ['brand-new', 'future']), ['future', 'brand-new']);
  } finally {
    config.CATEGORIES.pop();
  }
  assert.equal(get('SELECT count(*) AS n FROM couple_categories WHERE pending IS NOT NULL').n, 0); // nothing got saved
});

test('going back to what is already in effect cancels the waiting change quietly; repeating it does nothing', async () => {
  const { a, coupleId } = await makeCouple(['connection', 'future']);
  ensureToday(coupleId, NOON);

  assert.equal(requestCategoryChange({ coupleId, userId: a.userId, slugs: ['connection', 'future'], now: NOON }).changed, false);
  assert.equal(requestCategoryChange({ coupleId, userId: a.userId, slugs: ['future'], now: NOON }).notify, true);
  const again = requestCategoryChange({ coupleId, userId: a.userId, slugs: ['future'], now: NOON });
  assert.deepEqual({ changed: again.changed, notify: again.notify }, { changed: false, notify: false });

  const cancel = requestCategoryChange({ coupleId, userId: a.userId, slugs: ['future', 'connection'], now: NOON });
  assert.deepEqual({ changed: cancel.changed, notify: cancel.notify }, { changed: true, notify: false });
  assert.equal(view(coupleId, a.userId).categories.next, null);
  for (const category of optionCategories(ensureToday(coupleId, NEXT_DAY).daily)) assert.ok(['connection', 'future'].includes(category));
});

test('reshuffle draws new options from the newest selection, as often as you like, until a question is picked', async () => {
  const { a, l, coupleId } = await makeCouple(ALL);
  const first = ensureToday(coupleId, NOON).daily;
  requestCategoryChange({ coupleId, userId: a.userId, slugs: ['communication', 'everyday-life'], now: NOON }); // still waiting for tomorrow

  let previous = first.option_ids;
  for (let i = 0; i < 15; i++) {
    const next = reshuffleToday({ coupleId, dailyId: first.id, now: NOON });
    assert.equal(next.option_ids.length, config.OPTIONS_PER_DAY);
    for (const category of optionCategories(next)) assert.ok(['communication', 'everyday-life'].includes(category), 'uses the waiting selection');
    assert.equal(next.option_ids.some((id) => previous.includes(id)), false, 'steers away from the options it replaces');
    previous = next.option_ids;
  }
  // Both phones read the same new options from the database.
  assert.deepEqual(view(coupleId, l.userId).today.options.map((o) => o.id), previous);

  assert.throws(() => reshuffleToday({ coupleId, dailyId: 'not-today', now: NOON }), (e) => e.code === 'day_changed');
  chooseQuestion({ coupleId, userId: l.userId, dailyId: first.id, questionId: previous[0], now: NOON });
  assert.throws(() => reshuffleToday({ coupleId, dailyId: first.id, now: NOON }), (e) => e.code === 'reshuffle_locked');
  assert.deepEqual(get('SELECT option_ids FROM daily_questions WHERE id = ?', first.id).option_ids, JSON.stringify(previous));
});

test('the category list comes from the config: added ones appear, removed ones are ignored, and an empty result falls back to everything', async () => {
  const { a, coupleId } = await makeCouple(['connection', 'future']);
  ensureToday(coupleId, NOON);

  // Add a category (with a question) to the config.
  config.CATEGORIES.push({ slug: 'spicy', name: 'Spicy', blurb: 'Turn up the heat' });
  seedQuestions([...loadQuestionFile(), { id: 'spc-001', category: 'spicy', text: 'What is your guilty pleasure snack?' }]);
  try {
    const v = view(coupleId, a.userId);
    assert.ok(v.categories.available.some((c) => c.slug === 'spicy' && c.blurb === 'Turn up the heat'));
    assert.ok(!v.categories.current.includes('spicy'), 'a couple who switched some off does not get new ones automatically');
    assert.deepEqual(checkSelection(coupleId, ['spicy']), ['spicy']);

    // Remove the added category again and an old one that this couple had on.
    config.CATEGORIES.pop();
    const removed = config.CATEGORIES.splice(config.CATEGORIES.findIndex((c) => c.slug === 'connection'), 1)[0];
    try {
      assert.deepEqual(view(coupleId, a.userId).categories.current, ['future']); // 'connection' is simply ignored
      // Remove the last one they had on: nothing usable is left, so everything counts as on.
      const future = config.CATEGORIES.splice(config.CATEGORIES.findIndex((c) => c.slug === 'future'), 1)[0];
      try {
        assert.deepEqual(view(coupleId, a.userId).categories.current, config.CATEGORIES.map((c) => c.slug));
      } finally {
        config.CATEGORIES.push(future);
      }
    } finally {
      config.CATEGORIES.push(removed);
    }
  } finally {
    if (config.CATEGORIES.at(-1).slug === 'spicy') config.CATEGORIES.pop();
    seedQuestions(loadQuestionFile());
  }
});

test('deleting the couple removes its category row', async () => {
  const { coupleId } = await makeCouple(['future']);
  assert.equal(all('SELECT * FROM couple_categories').length, 1);
  run('DELETE FROM couples WHERE id = ?', coupleId);
  assert.equal(all('SELECT * FROM couple_categories').length, 0);
});
