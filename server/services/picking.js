/**
 * server/services/picking.js
 * Purpose:  PICKING THE 3 OPTIONS (pure logic, no database).
 * Used by:  services/daily.js, tests/picking.test.js.
 * Depends:  lib/security.js (default randomness only).
 *
 * Rules:
 *   1. Never offer a question the couple already chose, until the pool is used up.
 *   2. Prefer 3 different categories.
 *   3. Random choice is cryptographically random (injectable for tests).
 *   4. Categories are weighted by `weights` (EXTENSION POINT phase 2: "bump").
 */

import { randomFloat as cryptoRandomFloat } from '../lib/security.js';

/**
 * Picks one item. First chooses a CATEGORY (weighted), then a random question
 * inside it, so a category with 30 questions is not 10x more likely than one with 3.
 */
function drawOne(candidates, weights, randomFloat) {
  const byCategory = new Map();
  for (const q of candidates) {
    if (!byCategory.has(q.category)) byCategory.set(q.category, []);
    byCategory.get(q.category).push(q);
  }

  const categories = [...byCategory.keys()];
  const categoryWeights = categories.map((c) => Math.max(0, Number(weights[c] ?? 1)));
  const total = categoryWeights.reduce((sum, w) => sum + w, 0);

  let chosenCategory;
  if (total <= 0) {
    chosenCategory = categories[Math.floor(randomFloat() * categories.length)];
  } else {
    let target = randomFloat() * total;
    chosenCategory = categories[categories.length - 1];
    for (let i = 0; i < categories.length; i++) {
      if (target < categoryWeights[i]) {
        chosenCategory = categories[i];
        break;
      }
      target -= categoryWeights[i];
    }
  }

  const pool = byCategory.get(chosenCategory);
  return pool[Math.floor(randomFloat() * pool.length)];
}

/**
 * @param {object}   args
 * @param {{id:string, category:string}[]} args.pool  all active questions available to the couple
 * @param {string[]} args.chosenIds   ids the couple has chosen on past days
 * @param {Object<string, number>} [args.weights]  category slug -> weight (default 1)
 * @param {() => number} [args.randomFloat]        returns [0,1)
 * @param {number}   [args.count]     how many options (default 3)
 * @returns {string[]} question ids
 */
export function pickOptions({ pool, chosenIds, weights = {}, randomFloat = cryptoRandomFloat, count = 3 }) {
  const alreadyChosen = new Set(chosenIds);
  let candidates = pool.filter((q) => !alreadyChosen.has(q.id));
  const picked = [];

  while (picked.length < count) {
    let available = candidates.filter((q) => !picked.some((p) => p.id === q.id));

    if (available.length === 0) {
      // Fresh questions ran out: allow repeats of old ones, but never within the same day.
      candidates = pool;
      available = pool.filter((q) => !picked.some((p) => p.id === q.id));
      if (available.length === 0) break; // fewer than `count` questions exist at all
    }

    const usedCategories = new Set(picked.map((p) => p.category));
    const differentCategory = available.filter((q) => !usedCategories.has(q.category));
    const source = differentCategory.length > 0 ? differentCategory : available;

    picked.push(drawOne(source, weights, randomFloat));
  }

  return picked.map((q) => q.id);
}
