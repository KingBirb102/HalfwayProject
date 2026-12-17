/**
 * server/ws/handlers/choose_question.js
 * Purpose:  Handles `choose_question`: tap one of the 3 options. FIRST TAP WINS (the
 *           race is decided inside services/daily.js chooseQuestion).
 *           The loser gets an `error` (already_chosen) followed by a fresh `state`.
 * Used by:  ws/router.js
 * Depends:  services/daily.js, lib/validate.js, ws/broadcast.js
 */

import { chooseQuestion } from '../../services/daily.js';
import { cleanUuid, cleanQuestionId, requireObject } from '../../lib/validate.js';
import { notifyPartner } from '../../services/push.js';
import { broadcastToday } from '../broadcast.js';

export const requiresAuth = true;

export async function handle(ctx, rawPayload) {
  const payload = requireObject(rawPayload);
  const dailyId = cleanUuid(payload.dailyId, 'dailyId');
  await chooseQuestion({
    coupleId: ctx.user.coupleId,
    userId: ctx.user.id,
    dailyId,
    questionId: cleanQuestionId(payload.questionId),
  });
  notifyPartner({
    coupleId: ctx.user.coupleId, actorUserId: ctx.user.id, dailyId, action: 'chosen',
  }); // push, sent after the reply (hub.js)
  await broadcastToday(ctx.user.coupleId); // both phones update live
  return { type: 'ack', payload: { ok: true } };
}
