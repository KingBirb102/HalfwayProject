/**
 * server/ws/handlers/submit_answer.js
 * Purpose:  Handles `submit_answer`: saves your ONE answer for today, then tells both
 *           phones with a personalised `daily_updated`. If this was the second answer,
 *           that update is what reveals everything (views.js decides what each sees).
 * Used by:  ws/router.js
 * Depends:  services/daily.js, services/messages.js, lib/validate.js, config.js, ws/broadcast.js
 */

import { config } from '../../config.js';
import { ensureToday } from '../../services/daily.js';
import { insertMessage, getAnsweredUserIds } from '../../services/messages.js';
import { notifyPartner } from '../../services/push.js';
import { AppError } from '../../lib/errors.js';
import { cleanBody, cleanUuid, requireObject } from '../../lib/validate.js';
import { broadcastToday } from '../broadcast.js';

export const requiresAuth = true;

export async function handle(ctx, rawPayload) {
  const payload = requireObject(rawPayload);
  const id = cleanUuid(payload.id, 'id');
  const dailyId = cleanUuid(payload.dailyId, 'dailyId');
  const body = cleanBody(payload.body, config.ANSWER_MAX);

  const today = await ensureToday(ctx.user.coupleId);
  if (!today || today.daily.id !== dailyId) {
    throw new AppError('day_changed', 'A new day just started. Here is the new one.', { resync: true });
  }
  if (!today.daily.chosen_question_id) {
    throw new AppError('not_chosen_yet', 'Pick a question first.', { resync: true });
  }

  const { row, created } = await insertMessage({ id, dailyId, userId: ctx.user.id, kind: 'answer', body });
  if (created) {
    // If the partner had answered already, this answer completes the pair: say "revealed".
    const revealed = getAnsweredUserIds(dailyId).size >= 2;
    notifyPartner({
      coupleId: ctx.user.coupleId, actorUserId: ctx.user.id, dailyId, action: 'answered', revealed,
    });
    await broadcastToday(ctx.user.coupleId);
  }
  return { type: 'ack', payload: { id: row.id, createdAt: new Date(row.created_at).toISOString() } };
}
