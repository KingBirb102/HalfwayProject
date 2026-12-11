/**
 * server/ws/handlers/update_profile.js
 * Purpose:  Handles `update_profile`: change your name and/or time zone. Both phones get
 *           a fresh `state` (a new time zone can change which day it is for the couple).
 * Used by:  ws/router.js
 * Depends:  services/couples.js, lib/validate.js, ws/broadcast.js
 */

import { updateProfile } from '../../services/couples.js';
import { AppError } from '../../lib/errors.js';
import { cleanName, cleanTimeZone, requireObject } from '../../lib/validate.js';
import { broadcastState } from '../broadcast.js';

export const requiresAuth = true;

export async function handle(ctx, rawPayload) {
  const payload = requireObject(rawPayload);
  const changes = {};
  if (payload.name !== undefined) changes.name = cleanName(payload.name);
  if (payload.timezone !== undefined) changes.timezone = cleanTimeZone(payload.timezone);
  if (Object.keys(changes).length === 0) throw new AppError('bad_request', 'Nothing to change.');

  await updateProfile(ctx.user.id, changes);
  await broadcastState(ctx.user.coupleId, 'state');
  return { type: 'ack', payload: { ok: true } };
}
