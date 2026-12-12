/**
 * server/ws/handlers/join_couple.js
 * Purpose:  Handles `join_couple`: the second person creates their account (email + password)
 *           and joins with the 8-letter couple code.
 *           Locks the couple, signs this socket in, replies `auth_ok`, and tells the
 *           first person with `partner_joined`.
 * Used by:  ws/router.js
 * Depends:  services/couples.js, lib/validate.js, lib/limiters.js, ws/broadcast.js
 */

import { joinCouple } from '../../services/couples.js';
import {
  cleanCode, cleanName, cleanEmail, cleanPassword, cleanTimeZone, cleanDateOrNull, requireObject,
} from '../../lib/validate.js';
import { limiters } from '../../lib/limiters.js';
import { AppError, rateLimitedError } from '../../lib/errors.js';
import { loadSnapshot } from '../../services/state.js';
import { stateFor, broadcastState } from '../broadcast.js';

export const requiresAuth = false;

export async function handle(ctx, rawPayload) {
  const gate = limiters.joinByIp.check(ctx.ip);
  if (!gate.allowed) throw rateLimitedError(gate.retryAfterMs);

  const payload = requireObject(rawPayload);
  let input;
  try {
    input = {
      code: cleanCode(payload.code),
      name: cleanName(payload.name),
      timezone: cleanTimeZone(payload.timezone),
      email: cleanEmail(payload.email),
      password: cleanPassword(payload.password),
      anniversaryDate: payload.anniversaryDate === undefined ? null : cleanDateOrNull(payload.anniversaryDate),
    };
  } catch (err) {
    if (err instanceof AppError && err.code === 'code_not_found') limiters.joinByIp.fail(ctx.ip); // junk codes count as guesses
    throw err;
  }

  let joined;
  try {
    joined = await joinCouple(input);
  } catch (err) {
    if (err instanceof AppError && (err.code === 'code_not_found' || err.code === 'code_locked')) {
      limiters.joinByIp.fail(ctx.ip);
    }
    throw err;
  }
  limiters.joinByIp.reset(ctx.ip);

  ctx.bindUser({ id: joined.userId, coupleId: joined.coupleId });
  const snapshot = await loadSnapshot(joined.coupleId);

  // Tell the person who was waiting. (The joiner's own socket gets auth_ok below.)
  try {
    broadcastState(joined.coupleId, 'partner_joined', { exceptSocket: ctx.ws });
  } catch (err) {
    // The join itself worked; a failed courtesy message must not undo that.
    console.error('[join] partner_joined broadcast failed:', err.message);
  }

  return { type: 'auth_ok', payload: { token: joined.token, state: stateFor(snapshot, joined.userId) } };
}
