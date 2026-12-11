/**
 * server/ws/handlers/auth.js
 * Purpose:  Handles `auth`: a phone shows its stored device token to sign this socket in.
 *           Replies `auth_ok` with a full state snapshot.
 * Used by:  ws/router.js
 * Depends:  services/couples.js, lib/limiters.js, ws/broadcast.js
 */

import { authenticateToken } from '../../services/couples.js';
import { requireObject } from '../../lib/validate.js';
import { limiters } from '../../lib/limiters.js';
import { AppError, rateLimitedError } from '../../lib/errors.js';
import { loadSnapshot } from '../../services/state.js';
import { stateFor } from '../broadcast.js';

export const requiresAuth = false;

export async function handle(ctx, rawPayload) {
  const gate = limiters.authByIp.check(ctx.ip);
  if (!gate.allowed) throw rateLimitedError(gate.retryAfterMs);

  const payload = requireObject(rawPayload);
  const user = await authenticateToken(payload.token);
  if (!user) {
    limiters.authByIp.fail(ctx.ip);
    // The phone reacts to this exact code by forgetting its token and restarting onboarding.
    throw new AppError('auth_failed', "This phone isn't signed in any more.");
  }

  ctx.bindUser(user);
  const snapshot = await loadSnapshot(user.coupleId);
  return { type: 'auth_ok', payload: { state: stateFor(snapshot, user.id) } };
}
