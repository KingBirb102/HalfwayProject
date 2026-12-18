/**
 * server/ws/handlers/reshuffle_options.js
 * Purpose:  Handles `reshuffle_options` { dailyId }: draws a new set of today's options from the
 *           newest category selection. No limit on how often. Refused once today's question has
 *           been picked. Both phones get the new options (`daily_updated`).
 * Used by:  ws/router.js
 * Depends:  services/daily.js, lib/validate.js, ws/broadcast.js
 */

import { reshuffleToday } from '../../services/daily.js';
import { cleanUuid, requireObject } from '../../lib/validate.js';
import { broadcastToday } from '../broadcast.js';

export const requiresAuth = true;

export async function handle(ctx, rawPayload) {
  const payload = requireObject(rawPayload);
  const dailyId = cleanUuid(payload.dailyId, 'dailyId');

  reshuffleToday({ coupleId: ctx.user.coupleId, dailyId });
  broadcastToday(ctx.user.coupleId);
  return { type: 'ack', payload: { ok: true } };
}
