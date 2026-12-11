/**
 * server/ws/handlers/set_anniversary.js
 * Purpose:  Handles `set_anniversary` { date: "YYYY-MM-DD" }. Used by the second person
 *           after joining, and only when the first person skipped the question. It can
 *           never replace a date that is already set. (Skipping the question entirely
 *           sends nothing: "unknown" is just an empty value.)
 * Used by:  ws/router.js
 * Depends:  services/couples.js, lib/validate.js, ws/broadcast.js
 */

import { setAnniversaryIfEmpty } from '../../services/couples.js';
import { AppError } from '../../lib/errors.js';
import { cleanDateOrNull, requireObject } from '../../lib/validate.js';
import { broadcastState } from '../broadcast.js';

export const requiresAuth = true;

export async function handle(ctx, rawPayload) {
  const payload = requireObject(rawPayload);
  const date = cleanDateOrNull(payload.date);
  if (date === null) throw new AppError('bad_request', 'Pick a date, or skip this question.', { field: 'date' });

  const saved = setAnniversaryIfEmpty(ctx.user.coupleId, date);
  if (saved) broadcastState(ctx.user.coupleId, 'state');
  return { type: 'ack', payload: { ok: true, saved } };
}
