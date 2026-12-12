/**
 * server/services/history.js
 * Purpose:  Loads PAST days for the Messages tab: every earlier day that had a question
 *           picked, newest first, a page at a time.
 * Used by:  ws/handlers/list_history.js
 * Depends:  db.js, services/couples.js, daily.js, questions.js, messages.js
 *
 * Like state.js, the result is RAW (it includes message bodies) and must only be passed
 * to views.js (buildHistoryView), which applies the hidden-answer rule. That rule holds
 * for old days too: if you never answered a day, your partner's words from that day stay
 * hidden for good.
 */

import { all } from '../db.js';
import { getCoupleWithMembers } from './couples.js';
import { ensureToday } from './daily.js';
import { getQuestionsByIds } from './questions.js';
import { getMessagesForDaily } from './messages.js';

export const HISTORY_PAGE_SIZE = 20;

/**
 * @param {string} coupleId
 * @param {{before?: string|null, limit?: number, now?: Date}} options
 *        `before` is a day key ("YYYY-MM-DD"): only days earlier than it are returned.
 * @returns {{members: object[], days: {daily: object, chosenQuestion: object, messages: object[]}[], hasMore: boolean}}
 */
export function loadHistory(coupleId, { before = null, limit = HISTORY_PAGE_SIZE, now = new Date() } = {}) {
  const { members } = getCoupleWithMembers(coupleId);
  const ensured = ensureToday(coupleId, now);
  if (!ensured) return { members, days: [], hasMore: false };

  // "Past" means strictly before today's day key. Today lives on the Today tab.
  const upper = before && before < ensured.daily.day_key ? before : ensured.daily.day_key;
  const pageSize = Math.max(1, Math.min(limit, 50));

  // Ask for one extra row so we know whether another page exists.
  const rows = all(
    `SELECT * FROM daily_questions
     WHERE couple_id = ? AND day_key < ? AND chosen_question_id IS NOT NULL
     ORDER BY day_key DESC
     LIMIT ?`,
    coupleId, upper, pageSize + 1,
  );
  const hasMore = rows.length > pageSize;
  const pageRows = rows.slice(0, pageSize);

  const questions = getQuestionsByIds(pageRows.map((r) => r.chosen_question_id));
  const byId = new Map(questions.map((q) => [q.id, q]));

  const days = pageRows
    .map((row) => ({
      daily: { ...row, option_ids: [] }, // option lists are not needed for history
      chosenQuestion: byId.get(row.chosen_question_id) || null,
      messages: getMessagesForDaily(row.id),
    }))
    .filter((d) => d.chosenQuestion);

  return { members, days, hasMore };
}
