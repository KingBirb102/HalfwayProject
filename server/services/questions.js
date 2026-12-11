/**
 * server/services/questions.js
 * Purpose:  Loads data/questions.json into the `questions` table, and reads questions
 *           back for the daily picker.
 * Used by:  server/hub.js (seed on start), services/daily.js, services/state.js.
 * Depends:  db.js, migrate.js (meta), config.js, data/questions.json (bundled into the
 *           Worker at build time, because a Worker has no disk to read files from)
 *
 * Rules (see docs/QUESTION_BANK.md):
 *   - Upsert by id. Edited text in the file updates the row.
 *   - NEVER delete rows. A question removed from the file becomes active=false,
 *     because past days still point at it.
 */

import { createHash } from 'node:crypto';
import bundledQuestions from '../../data/questions.json' with { type: 'json' };
import { all, run, transaction } from '../db.js';
import { getMeta, setMeta } from '../migrate.js';
import { config } from '../config.js';

/**
 * VALIDATES a question list. Throws a readable error if anything is off, so a typo in
 * the JSON shows up in the build/logs instead of silently breaking things.
 * @returns {{id:string, category:string, text:string}[]}
 */
export function validateQuestions(parsed) {
  if (!Array.isArray(parsed)) throw new Error('questions.json must be a JSON array');

  const knownCategories = new Set(config.CATEGORIES.map((c) => c.slug));
  const seen = new Set();

  parsed.forEach((q, index) => {
    const where = `questions.json item #${index + 1}`;
    if (!q || typeof q !== 'object') throw new Error(`${where} is not an object`);
    if (typeof q.id !== 'string' || !/^[a-z0-9-]{1,40}$/.test(q.id)) throw new Error(`${where} has a bad id`);
    if (seen.has(q.id)) throw new Error(`${where} repeats the id "${q.id}"`);
    seen.add(q.id);
    if (!knownCategories.has(q.category)) throw new Error(`${where} ("${q.id}") has an unknown category "${q.category}"`);
    if (typeof q.text !== 'string' || q.text.trim().length < 5 || q.text.length > 300) {
      throw new Error(`${where} ("${q.id}") has bad text`);
    }
  });

  return parsed.map((q) => ({ id: q.id, category: q.category, text: q.text.trim() }));
}

/** The question file that shipped with this deployment, validated. */
export function loadQuestionFile() {
  return validateQuestions(bundledQuestions);
}

/**
 * Upserts every question and deactivates builtin ones that vanished from the list.
 *
 * It remembers a fingerprint of the list it last loaded and does nothing if the list
 * hasn't changed. (The Hub restarts often; without this every restart would rewrite
 * all the rows, and Cloudflare's free plan limits how many rows you may write per day.)
 *
 * @returns {boolean} true if it wrote anything
 */
export function seedQuestions(list = loadQuestionFile()) {
  const questions = validateQuestions(list);
  const fingerprint = createHash('sha256').update(JSON.stringify(questions)).digest('hex');
  if (getMeta('questions_fingerprint') === fingerprint) return false;

  transaction(() => {
    for (const q of questions) {
      run(
        `INSERT INTO questions (id, category, text, source, active) VALUES (?, ?, ?, 'builtin', 1)
         ON CONFLICT(id) DO UPDATE SET category = excluded.category, text = excluded.text, active = 1
         WHERE questions.source = 'builtin'`,
        q.id, q.category, q.text,
      );
    }
    // json_each turns the JSON list of ids into rows we can compare against.
    run(
      `UPDATE questions SET active = 0
       WHERE source = 'builtin' AND active = 1 AND id NOT IN (SELECT value FROM json_each(?))`,
      JSON.stringify(questions.map((q) => q.id)),
    );
    setMeta('questions_fingerprint', fingerprint);
  });

  console.log(`[questions] loaded ${questions.length} questions`);
  return true;
}

/**
 * Every active question this couple may be offered: built-in ones (couple_id NULL)
 * plus, in phase 2, their own custom ones.
 */
export function getActivePool(coupleId) {
  return all(
    `SELECT id, category, text FROM questions
     WHERE active = 1 AND (couple_id IS NULL OR couple_id = ?)`,
    coupleId,
  );
}

/** Fetches questions by id and returns them in the SAME order as `ids`. */
export function getQuestionsByIds(ids) {
  if (ids.length === 0) return [];
  const rows = all(
    `SELECT id, category, text, source, created_by FROM questions WHERE id IN (SELECT value FROM json_each(?))`,
    JSON.stringify(ids),
  );
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.map((id) => byId.get(id)).filter(Boolean);
}
