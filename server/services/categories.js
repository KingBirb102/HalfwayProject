/**
 * server/services/categories.js
 * Purpose:  Which question categories a couple wants, and when a change takes effect.
 * Used by:  services/daily.js (the daily draw), services/couples.js (sign-up), services/state.js,
 *           ws handlers (update_categories).
 * Depends:  db.js, config.js (THE category list), lib/errors.js, services/time.js, services/questions.js
 *
 * THE RULES
 *   - The list of categories comes ONLY from server/config.js. Nothing here (or in the phone code)
 *     copies it, so adding or removing a category there is the only edit needed.
 *   - No saved row (or a saved "everything") = every category in the config is on. That is how all
 *     accounts that existed before the feature behave, and new categories reach those couples at once.
 *   - The person who creates the couple chooses at sign-up; that takes effect straight away.
 *   - A change made later in Settings is stored as `pending` and takes effect on the couple's NEXT
 *     day (see nextDayKey in time.js). The new day's draw promotes it (resolveEnabled).
 *   - At least one category must be on, and at least one of them must have questions.
 *   - Saved slugs that are no longer in the config are ignored. If that leaves nothing, every
 *     category counts as on, so a couple can never end up with an empty draw.
 */

import { all, get, run, nowIso } from '../db.js';
import { config } from '../config.js';
import { AppError } from '../lib/errors.js';
import { computeDayKey, nextDayKey } from './time.js';
import { getActivePool } from './questions.js';

const allSlugs = () => config.CATEGORIES.map((c) => c.slug);

/** Keeps only slugs that exist in the config, in the config's order, without repeats. */
function tidy(list) {
  const wanted = new Set(Array.isArray(list) ? list : []);
  return allSlugs().filter((slug) => wanted.has(slug));
}

function parse(json) {
  if (json === null || json === undefined) return null;
  try {
    return JSON.parse(json);
  } catch {
    return null;
  }
}

const sameSet = (a, b) => a.length === b.length && a.every((slug) => b.includes(slug));

/** What gets saved as `enabled`: NULL when everything is on, so categories added to the config later switch on by themselves. */
const storable = (list) => (sameSet(list, allSlugs()) ? null : JSON.stringify(list));

function readRow(coupleId) {
  return get('SELECT * FROM couple_categories WHERE couple_id = ?', coupleId) || null;
}

/** Slugs in effect from the row alone (NULL or nothing usable = every category). */
function enabledFromRow(row) {
  const list = row ? tidy(parse(row.enabled)) : [];
  return row && row.enabled !== null && list.length > 0 ? list : allSlugs();
}

function pendingFromRow(row) {
  if (!row || row.pending === null) return null;
  const list = tidy(parse(row.pending));
  return list.length > 0 ? list : null;
}

/**
 * Called when the creator signs up (inside the same transaction that makes the couple).
 * @param {string[]} slugs already cleaned (see validate.js cleanCategories)
 */
export function saveInitialCategories(coupleId, userId, slugs, now = new Date()) {
  run(
    `INSERT INTO couple_categories (couple_id, enabled, chosen_by, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(couple_id) DO NOTHING`,
    coupleId, storable(tidy(slugs)), userId, nowIso(now),
  );
}

/**
 * The categories to draw from for a day that is about to be created. If a waiting change is due
 * (its start day has come), it becomes the real setting here.
 * @returns {string[]}
 */
export function resolveEnabled(coupleId, dayKey) {
  const row = readRow(coupleId);
  if (!row) return allSlugs();
  const waiting = pendingFromRow(row);
  if (waiting && row.pending_from && row.pending_from <= dayKey) {
    run(
      `UPDATE couple_categories
       SET enabled = ?, pending = NULL, pending_from = NULL, pending_by = NULL, pending_at = NULL, updated_at = ?
       WHERE couple_id = ?`,
      storable(waiting), nowIso(), coupleId,
    );
    return waiting;
  }
  return enabledFromRow(row);
}

/** The newest selection: the waiting change if there is one, otherwise what is in effect. Used by "reshuffle". */
export function newestSelection(coupleId) {
  const row = readRow(coupleId);
  return pendingFromRow(row) || enabledFromRow(row);
}

/**
 * The raw facts views.js turns into what a phone sees.
 * @returns {{enabled:string[], pending:string[]|null, pendingFrom:string|null, pendingBy:string|null, pendingAt:string|null, chosenBy:string|null}}
 */
export function getCategoryState(coupleId) {
  const row = readRow(coupleId);
  const pending = pendingFromRow(row);
  return {
    enabled: enabledFromRow(row),
    pending,
    pendingFrom: pending ? row.pending_from : null,
    pendingBy: pending ? row.pending_by : null,
    pendingAt: pending ? row.pending_at : null,
    chosenBy: row ? row.chosen_by : null,
  };
}

/** Throws the friendly errors for a selection that can't work. Returns the tidied list. */
export function checkSelection(coupleId, slugs) {
  const chosen = tidy(slugs);
  if (chosen.length === 0) throw new AppError('no_categories', 'Keep at least one category turned on.', { field: 'categories' });
  const hasQuestions = getActivePool(coupleId).some((q) => chosen.includes(q.category));
  if (!hasQuestions) {
    throw new AppError('categories_empty', "Those categories don't have any questions yet. Turn on at least one that does.", { field: 'categories' });
  }
  return chosen;
}

/**
 * A change from Settings. It waits for the couple's next day.
 * @returns {{changed:boolean, notify:boolean, startsOn:string|null}}
 *   `notify` is true when there is now a new waiting change the partner should hear about.
 */
export function requestCategoryChange({ coupleId, userId, slugs, now = new Date() }) {
  const chosen = checkSelection(coupleId, slugs);
  const members = all('SELECT timezone FROM users WHERE couple_id = ?', coupleId);
  const dayKey = computeDayKey(members.map((m) => m.timezone), now);
  const current = resolveEnabled(coupleId, dayKey);
  const row = readRow(coupleId);
  const waiting = pendingFromRow(row);

  if (sameSet(chosen, current)) {
    // Back to what is already in effect: drop any waiting change quietly.
    if (!waiting) return { changed: false, notify: false, startsOn: null };
    run(
      `UPDATE couple_categories SET pending = NULL, pending_from = NULL, pending_by = NULL, pending_at = NULL, updated_at = ?
       WHERE couple_id = ?`,
      nowIso(now), coupleId,
    );
    return { changed: true, notify: false, startsOn: null };
  }
  if (waiting && sameSet(chosen, waiting)) return { changed: false, notify: false, startsOn: row.pending_from };

  const startsOn = nextDayKey(dayKey);
  run(
    `INSERT INTO couple_categories (couple_id, enabled, pending, pending_from, pending_by, pending_at, updated_at)
     VALUES (?, NULL, ?, ?, ?, ?, ?)
     ON CONFLICT(couple_id) DO UPDATE SET
       pending = excluded.pending, pending_from = excluded.pending_from,
       pending_by = excluded.pending_by, pending_at = excluded.pending_at, updated_at = excluded.updated_at`,
    coupleId, JSON.stringify(chosen), startsOn, userId, nowIso(now), nowIso(now),
  );
  return { changed: true, notify: true, startsOn };
}
