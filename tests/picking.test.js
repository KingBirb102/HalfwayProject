/**
 * tests/picking.test.js
 * Purpose:  Tests how the 3 daily options are picked.
 * Run with: npm test
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickOptions } from '../server/services/picking.js';

const categories = ['a', 'b', 'c', 'd'];
const pool = [];
for (const c of categories) for (let i = 1; i <= 3; i++) pool.push({ id: `${c}-${i}`, category: c, text: `q ${c}${i}` });
const categoryOf = (id) => pool.find((q) => q.id === id).category;

// A repeatable fake "random" so tests don't flake.
function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

test('returns 3 distinct questions', () => {
  for (let seed = 1; seed <= 50; seed++) {
    const ids = pickOptions({ pool, chosenIds: [], randomFloat: seeded(seed) });
    assert.equal(ids.length, 3);
    assert.equal(new Set(ids).size, 3);
  }
});

test('prefers 3 different categories', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const ids = pickOptions({ pool, chosenIds: [], randomFloat: seeded(seed) });
    assert.equal(new Set(ids.map(categoryOf)).size, 3);
  }
});

test('never offers a question already chosen before', () => {
  const chosenIds = ['a-1', 'a-2', 'b-1', 'c-3'];
  for (let seed = 1; seed <= 100; seed++) {
    const ids = pickOptions({ pool, chosenIds, randomFloat: seeded(seed) });
    for (const id of ids) assert.ok(!chosenIds.includes(id), `${id} was already chosen`);
  }
});

test('when fewer than 3 categories have fresh questions, still returns 3 distinct fresh ones', () => {
  // Only categories "a" and "b" have unchosen questions left.
  const chosenIds = pool.filter((q) => q.category === 'c' || q.category === 'd').map((q) => q.id);
  const ids = pickOptions({ pool, chosenIds, randomFloat: seeded(7) });
  assert.equal(new Set(ids).size, 3);
  for (const id of ids) assert.ok(['a', 'b'].includes(categoryOf(id)));
});

test('when the fresh pool runs out, repeats are allowed but never twice in one day', () => {
  const chosenIds = pool.map((q) => q.id); // everything used
  for (let seed = 1; seed <= 30; seed++) {
    const ids = pickOptions({ pool, chosenIds, randomFloat: seeded(seed) });
    assert.equal(ids.length, 3);
    assert.equal(new Set(ids).size, 3);
  }
});

test('with only 1 fresh question left, offers it and fills the rest with repeats', () => {
  const chosenIds = pool.filter((q) => q.id !== 'd-3').map((q) => q.id);
  const ids = pickOptions({ pool, chosenIds, randomFloat: seeded(3) });
  assert.equal(ids.length, 3);
  assert.equal(new Set(ids).size, 3);
  assert.ok(ids.includes('d-3'));
});

test('a pool smaller than 3 returns what exists', () => {
  const tiny = pool.slice(0, 2);
  const ids = pickOptions({ pool: tiny, chosenIds: [], randomFloat: seeded(1) });
  assert.equal(ids.length, 2);
});

test('category weights change the odds (phase 2 hook)', () => {
  let countA = 0;
  const trials = 400;
  const rand = seeded(99);
  for (let i = 0; i < trials; i++) {
    const [first] = pickOptions({ pool, chosenIds: [], weights: { a: 50, b: 1, c: 1, d: 1 }, randomFloat: rand, count: 1 });
    if (categoryOf(first) === 'a') countA++;
  }
  assert.ok(countA > trials * 0.8, `category a came up ${countA}/${trials}`);
});

test('a weight of 0 means never picked (while other categories exist)', () => {
  const rand = seeded(5);
  for (let i = 0; i < 100; i++) {
    const [first] = pickOptions({ pool, chosenIds: [], weights: { a: 0, b: 1, c: 1, d: 1 }, randomFloat: rand, count: 1 });
    assert.notEqual(categoryOf(first), 'a');
  }
});

test('uses real crypto randomness by default and still returns valid results', () => {
  const ids = pickOptions({ pool, chosenIds: [] });
  assert.equal(new Set(ids).size, 3);
});
