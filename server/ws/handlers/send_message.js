/**
 * server/ws/handlers/send_message.js
 * Purpose:  Handles `send_message`: a chat message. There is NO limit before your partner
 *           answers. You must have answered yourself first (the answer comes first; chat
 *           follows). Delivery to the partner is decided per person by views.js, so a
 *           partner who hasn't answered yet receives nothing.
 * Used by:  ws/router.js
 * Depends:  services/daily.js, services/messages.js, lib/validate.js, config.js, ws/broadcast.js
 */

import { config } from '../../config.js';
import { ensureToday } from '../../services/daily.js';
import { insertMessage, getAnsweredUserIds } from '../../services/messages.js';
import { AppError } from '../../lib/errors.js';
import { cleanBody, cleanUuid, requireObject } from '../../lib/validate.js';
import { notifyPartner } from '../../services/push.js';
import { broadcastMessage } from '../broadcast.js';

export const requiresAuth = true;

export async function handle(ctx, rawPayload) {
  const payload = requireObject(rawPayload);
  const id = cleanUuid(payload.id, 'id');
  const dailyId = cleanUuid(payload.dailyId, 'dailyId');
  const body = cleanBody(payload.body, config.CHAT_MAX);

  const today = await ensureToday(ctx.user.coupleId);
  if (!today || today.daily.id !== dailyId) {
    throw new AppError('day_changed', 'A new day just started. Here is the new one.', { resync: true });
  }
  if (!today.daily.chosen_question_id) {
    throw new AppError('not_chosen_yet', 'Pick a question first.', { resync: true });
  }
  const answered = await getAnsweredUserIds(dailyId);
  if (!answered.has(ctx.user.id)) {
    throw new AppError('answer_first', 'Write your answer first, then you can chat.');
  }

  const { row, created } = await insertMessage({ id, dailyId, userId: ctx.user.id, kind: 'chat', body });
  if (created) {
    notifyPartner({
      coupleId: ctx.user.coupleId, actorUserId: ctx.user.id, dailyId, action: 'message',
    });
    await broadcastMessage(ctx.user.coupleId, 'message_new', row);
  }
  return { type: 'ack', payload: { id: row.id, createdAt: new Date(row.created_at).toISOString() } };
}
