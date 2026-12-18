/**
 * server/services/state.js
 * Purpose:  Loads everything needed to describe a couple's current situation (couple,
 *           members, today's day, today's questions and messages) in ONE snapshot.
 *           The snapshot is RAW (includes message bodies) and is only ever passed to
 *           views.js, which personalises it per person.
 * Used by:  ws/broadcast.js, ws handlers
 * Depends:  services/couples.js, daily.js, questions.js, messages.js
 */

import { getCoupleWithMembers } from './couples.js';
import { ensureToday } from './daily.js';
import { getQuestionsByIds } from './questions.js';
import { getMessagesForDaily } from './messages.js';
import { getCategoryState } from './categories.js';

/**
 * @returns {{couple: object, members: object[], today: object|null, categories: object}}
 */
export function loadSnapshot(coupleId, now = new Date()) {
  const { couple, members } = getCoupleWithMembers(coupleId);
  if (!couple) throw new Error('couple not found');

  const ensured = ensureToday(coupleId, now); // lazy day check on every load (may start a waiting category change)
  const categories = getCategoryState(coupleId); // after ensureToday, so a change that just came due is included
  if (!ensured) return { couple, members, today: null, categories };

  const { daily } = ensured;
  const questionIds = [...daily.option_ids];
  if (daily.chosen_question_id && !questionIds.includes(daily.chosen_question_id)) {
    questionIds.push(daily.chosen_question_id);
  }
  const questions = getQuestionsByIds(questionIds);
  const byId = new Map(questions.map((q) => [q.id, q]));

  const options = daily.option_ids.map((id) => byId.get(id)).filter(Boolean);
  const chosenQuestion = daily.chosen_question_id ? byId.get(daily.chosen_question_id) || null : null;
  const messages = chosenQuestion ? getMessagesForDaily(daily.id) : [];

  return { couple, members, today: { daily, options, chosenQuestion, messages }, categories };
}
