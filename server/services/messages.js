/**
 * server/services/messages.js
 * Purpose:  Reading and writing message rows (answers and chat) in the database.
 * Used by:  ws handlers, services/state.js, ws/broadcast.js.
 * Depends:  db.js, lib/errors.js
 *
 * IMPORTANT: functions here return RAW rows including bodies. They must never be sent
 * to a phone directly. Everything that leaves the server goes through server/views.js,
 * which enforces the hidden-answer rule.
 */

import {
  all, get, nowIso,
} from '../db.js';
import { AppError } from '../lib/errors.js';

const COLUMNS = 'id, daily_question_id, user_id, kind, body, created_at, edited_at, deleted_at';

/** All messages for a day in the order they were written (rowid counts up as rows are added). */
export function getMessagesForDaily(dailyId) {
  return all(
    `SELECT ${COLUMNS} FROM messages WHERE daily_question_id = ? AND deleted_at IS NULL ORDER BY rowid`,
    dailyId,
  );
}

/** The set of user ids who have submitted their answer for a day. */
export function getAnsweredUserIds(dailyId) {
  const rows = all(
    `SELECT user_id FROM messages WHERE daily_question_id = ? AND kind = 'answer' AND deleted_at IS NULL`,
    dailyId,
  );
  return new Set(rows.map((r) => r.user_id));
}

/**
 * Saves a message. The phone makes up the message id (a UUID), so if the phone retries
 * after a flaky connection we recognise the duplicate and do NOT save it twice.
 *
 * @returns {{row: object, created: boolean}}
 * @throws AppError already_answered | bad_request
 */
export function insertMessage({
  id, dailyId, userId, kind, body, now = new Date(),
}) {
  // No conflict target on purpose: this also covers the partial unique index
  // "one answer per user per day", not only a repeated id.
  const inserted = get(
    `INSERT INTO messages (id, daily_question_id, user_id, kind, body, created_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT DO NOTHING
     RETURNING ${COLUMNS}`,
    id, dailyId, userId, kind, body, nowIso(now),
  );
  if (inserted) return { row: inserted, created: true };

  // Nothing inserted. Either this id already exists (a retry), or this is a second answer.
  const existing = get(`SELECT ${COLUMNS} FROM messages WHERE id = ?`, id);
  if (existing && existing.user_id === userId && existing.daily_question_id === dailyId) {
    return { row: existing, created: false };
  }
  if (existing) throw new AppError('bad_request', 'That message id is already used.');
  throw new AppError('already_answered', "You've already answered today. You can edit your answer instead.");
}

/**
 * Edits the body of YOUR OWN message and stamps edited_at.
 * @returns {{row: object, changed: boolean}}
 * @throws AppError not_found
 */
export function editMessage({
  id, userId, coupleId, body, maxLengths, now = new Date(),
}) {
  const current = get(
    `SELECT m.id, m.daily_question_id, m.user_id, m.kind, m.body, m.created_at, m.edited_at, m.deleted_at, d.couple_id
     FROM messages m JOIN daily_questions d ON d.id = m.daily_question_id
     WHERE m.id = ? AND m.deleted_at IS NULL`,
    id,
  );
  // Same error whether it doesn't exist or belongs to someone else: no peeking.
  if (!current || current.user_id !== userId || current.couple_id !== coupleId) {
    throw new AppError('not_found', "We couldn't find that message.");
  }
  if (body.length > maxLengths[current.kind]) {
    throw new AppError('bad_request', `That's too long (max ${maxLengths[current.kind]} characters).`, { field: 'body' });
  }
  if (body === current.body) return { row: current, changed: false };

  const updated = get(
    `UPDATE messages SET body = ?, edited_at = ? WHERE id = ? AND user_id = ? RETURNING ${COLUMNS}`,
    body, nowIso(now), id, userId,
  );
  return { row: updated, changed: true };
}
