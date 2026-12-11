/**
 * server/ws/handlers/recover.js
 * Purpose:  Handles `recover`: sign in on a NEW phone with couple code + name + PIN.
 *           Issues a fresh device token and signs out the old phone.
 * Used by:  ws/router.js
 * Depends:  services/couples.js, lib/validate.js, lib/limiters.js, ws/registry.js
 */

import { recoverAccess } from '../../services/couples.js';
import { cleanCode, cleanName, cleanPin, requireObject } from '../../lib/validate.js';
import { limiters } from '../../lib/limiters.js';
import { AppError, rateLimitedError } from '../../lib/errors.js';
import { loadSnapshot } from '../../services/state.js';
import { stateFor } from '../broadcast.js';
import { closeUserSockets } from '../registry.js';

export const requiresAuth = false;

export async function handle(ctx, rawPayload) {
  const payload = requireObject(rawPayload);

  // Check lockouts BEFORE doing any expensive work.
  const ipGate = limiters.recoverByIp.check(ctx.ip);
  if (!ipGate.allowed) throw rateLimitedError(ipGate.retryAfterMs);

  let code;
  let name;
  let pin;
  try {
    code = cleanCode(payload.code);
    name = cleanName(payload.name);
    pin = cleanPin(payload.pin);
  } catch (err) {
    // Malformed input is a failed guess as far as the limiter is concerned.
    limiters.recoverByIp.fail(ctx.ip);
    throw err;
  }

  const codeGate = limiters.recoverByCode.check(code);
  if (!codeGate.allowed) throw rateLimitedError(codeGate.retryAfterMs);

  let recovered;
  try {
    recovered = await recoverAccess({ code, name, pin });
  } catch (err) {
    if (err instanceof AppError && err.code === 'recover_failed') {
      limiters.recoverByIp.fail(ctx.ip);
      limiters.recoverByCode.fail(code);
    }
    throw err;
  }
  limiters.recoverByIp.reset(ctx.ip);

  closeUserSockets(recovered.userId, ctx.ws); // the old phone's token is dead now
  ctx.bindUser({ id: recovered.userId, coupleId: recovered.coupleId });
  const snapshot = await loadSnapshot(recovered.coupleId);
  return { type: 'auth_ok', payload: { token: recovered.token, state: stateFor(snapshot, recovered.userId) } };
}
