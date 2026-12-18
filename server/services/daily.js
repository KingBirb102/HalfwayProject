/**
 * server/services/daily.js
 * Purpose:  The couple's daily question row: creating today's (idempotently, from the categories
 *           the couple has on), the first-to-pick race, and "reshuffle".
 * Used by:  services/state.js, ws handlers, hub.js (rollover alarm).
 * Depends:  db.js, services/time.js, services/picking.js, services/questions.js, services/categories.js
 */

import {
  all, get, run, nowIso, newId, isUniqueViolation,
} from '../db.js';
import { config } from '../config.js';
import { AppError } from '../lib/errors.js';
import { computeDayKey } from './time.js';
import { pickOptions } from './picking.js';
import { getActivePool } from './questions.js';
import { resolveEnabled, newestSelection } from './categories.js';

/**
 * EXTENSION POINT (phase 2): "bump" categories or questions so they show up more often.
 * Today every category weighs the same (1). Phase 2 will read a couple_category_weights
 * table here; nothing else in the picker has to change.
 */
export function getCategoryWeight(coupleId, category) {
  return 1;
}

// A function the Hub plugs in, called whenever a NEW day row is created so both phones
// hear about it ("day_rolled"). Kept as a hook so this file never imports the websocket
// code (which would make a circular dependency).
let dayCreatedHook = () => {};
export function setDayCreatedHook(fn) {
  dayCreatedHook = fn;
}

/** Turns a database row into the shape the rest of the server uses (option_ids as a real list). */
function toDaily(row) {
  return row ? { ...row, option_ids: JSON.parse(row.option_ids) } : null;
}

/**
 * Picks the day's options from the given categories. If those categories somehow have no active
 * questions (a category emptied out of the question file), it falls back to every category rather
 * than failing, so a day can always be created.
 * `avoidIds` are questions to steer away from (the current options, when reshuffling).
 */
function drawOptions(coupleId, slugs, avoidIds = []) {
  const everything = getActivePool(coupleId);
  const wanted = new Set(slugs);
  const inCategories = everything.filter((q) => wanted.has(q.category));
  const pool = inCategories.length > 0 ? inCategories : everything;
  const chosen = all(
    'SELECT chosen_question_id FROM daily_questions WHERE couple_id = ? AND chosen_question_id IS NOT NULL',
    coupleId,
  );
  const weights = {};
  for (const category of new Set(pool.map((q) => q.category))) {
    weights[category] = getCategoryWeight(coupleId, category);
  }
  return pickOptions({
    pool,
    chosenIds: [...chosen.map((r) => r.chosen_question_id), ...avoidIds],
    weights,
    count: config.OPTIONS_PER_DAY,
  });
}

/**
 * Makes sure today's row exists for this couple and returns it.
 * Returns null if the couple doesn't have two members yet (no questions until both join).
 *
 * Idempotent and safe if both phones ask at once: the INSERT uses
 * ON CONFLICT DO NOTHING on UNIQUE (couple_id, day_key), then we SELECT the winner.
 *
 * @returns {{daily: object, created: boolean} | null}
 */
export function ensureToday(coupleId, now = new Date()) {
  const members = all('SELECT timezone FROM users WHERE couple_id = ?', coupleId);
  if (members.length < config.MAX_COUPLE_MEMBERS) return null;

  const timeZones = members.map((m) => m.timezone);
  const dayKey = computeDayKey(timeZones, now); // THE DAY-KEY RULE lives in services/time.js

  const existing = get('SELECT * FROM daily_questions WHERE couple_id = ? AND day_key = ?', coupleId, dayKey);
  if (existing) return { daily: toDaily(existing), created: false };

  // Pick 3 options for both phones to share, from the categories the couple has switched on
  // (a change they made earlier takes over here, on the first draw of its start day).
  const optionIds = drawOptions(coupleId, resolveEnabled(coupleId, dayKey));
  if (optionIds.length === 0) throw new Error('No active questions available to offer');

  const inserted = get(
    `INSERT INTO daily_questions (id, couple_id, day_key, option_ids, created_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (couple_id, day_key) DO NOTHING RETURNING *`,
    newId(), coupleId, dayKey, JSON.stringify(optionIds), nowIso(now),
  );
  if (inserted) {
    Promise.resolve()
      .then(() => dayCreatedHook(coupleId))
      .catch((err) => console.error('[daily] day-created hook failed:', err.message));
    return { daily: toDaily(inserted), created: true };
  }

  // Someone else created it a moment ago; read theirs.
  const winner = get('SELECT * FROM daily_questions WHERE couple_id = ? AND day_key = ?', coupleId, dayKey);
  return { daily: toDaily(winner), created: false };
}

/**
 * FIRST TO PICK WINS.
 * The whole race is decided by ONE statement: "set the choice, but only if nobody has
 * chosen yet". It either changes the row (you won) or changes nothing (somebody was
 * faster). We never "check then update" in two steps, because both phones could pass
 * the check. (On Cloudflare each request runs one at a time anyway, so this is belt and braces.)
 *
 * @throws AppError day_changed | not_an_option | already_chosen (with resync:true)
 */
export function chooseQuestion({ coupleId, userId, dailyId, questionId, now = new Date() }) {
  const today = ensureToday(coupleId, now);
  if (!today || today.daily.id !== dailyId) {
    throw new AppError('day_changed', 'A new day just started. Here is the new one.', { resync: true });
  }
  if (!today.daily.option_ids.includes(questionId)) {
    throw new AppError('not_an_option', "That question isn't one of today's choices.", { resync: true });
  }

  const won = get(
    `UPDATE daily_questions
     SET chosen_question_id = ?, chosen_by = ?, chosen_at = ?
     WHERE id = ? AND chosen_question_id IS NULL
     RETURNING *`,
    questionId, userId, nowIso(now), dailyId,
  );
  if (won) return toDaily(won);

  // Nothing changed: somebody else was faster. Find out who, for a friendly message.
  const who = get(
    `SELECT u.display_name FROM daily_questions d LEFT JOIN users u ON u.id = d.chosen_by WHERE d.id = ?`,
    dailyId,
  );
  const name = who && who.display_name;
  throw new AppError('already_chosen', name ? `${name} already picked today's question.` : "Today's question was already picked.", {
    resync: true,
    chosenByName: name || null,
  });
}

/**
 * RESHUFFLE: draws a fresh set of options for today from the NEWEST category selection (a change
 * that is still waiting for tomorrow counts). There is no limit on how often. It only works while
 * nobody has picked today's question yet; the update itself checks that, so a pick that lands at
 * the same moment wins and the reshuffle is refused.
 *
 * @throws AppError day_changed | reshuffle_locked (both with resync:true)
 */
export function reshuffleToday({ coupleId, dailyId, now = new Date() }) {
  const today = ensureToday(coupleId, now);
  if (!today || today.daily.id !== dailyId) {
    throw new AppError('day_changed', 'A new day just started. Here is the new one.', { resync: true });
  }
  const locked = () => new AppError('reshuffle_locked', "Today's question is already picked, so there's nothing to reshuffle.", { resync: true });
  if (today.daily.chosen_question_id) throw locked();

  const optionIds = drawOptions(coupleId, newestSelection(coupleId), today.daily.option_ids);
  if (optionIds.length === 0) throw new Error('No active questions available to offer');
  const updated = get(
    'UPDATE daily_questions SET option_ids = ? WHERE id = ? AND chosen_question_id IS NULL RETURNING *',
    JSON.stringify(optionIds), dailyId,
  );
  if (!updated) throw locked();
  return toDaily(updated);
}
