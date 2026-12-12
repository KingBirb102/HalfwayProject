/**
 * server/ws/handlers/login.js
 * Purpose:  Handles `login`: sign in with email + password, on any phone. Issues a fresh
 *           device token and signs out the phone that was signed in before.
 * Used by:  ws/router.js
 * Depends:  services/couples.js, lib/validate.js, lib/limiters.js, ws/registry.js
 */

import { loginAccount } from '../../services/couples.js';
import { cleanEmail, requireObject } from '../../lib/validate.js';
import { limiters } from '../../lib/limiters.js';
import { AppError, rateLimitedError } from '../../lib/errors.js';
import { loadSnapshot } from '../../services/state.js';
import { stateFor } from '../broadcast.js';
import { closeUserSockets } from '../registry.js';

export const requiresAuth = false;

export async function handle(ctx, rawPayload) {
  const payload = requireObject(rawPayload);

  // Check lockouts BEFORE doing any expensive work.
  const ipGate = limiters.loginByIp.check(ctx.ip);
  if (!ipGate.allowed) throw rateLimitedError(ipGate.retryAfterMs);

  let email;
  let password;
  try {
    email = cleanEmail(payload.email);
    // Only check the shape here; a wrong password is reported the same way as an unknown email.
    if (typeof payload.password !== 'string' || payload.password.length === 0 || payload.password.length > 200) {
      throw new AppError('login_failed', "That email and password don't match. Check both and try again.");
    }
    password = payload.password;
  } catch (err) {
    // Malformed input is a failed guess as far as the limiter is concerned.
    limiters.loginByIp.fail(ctx.ip);
    throw err;
  }

  const emailGate = limiters.loginByEmail.check(email);
  if (!emailGate.allowed) throw rateLimitedError(emailGate.retryAfterMs);

  let loggedIn;
  try {
    loggedIn = await loginAccount({ email, password });
  } catch (err) {
    if (err instanceof AppError && err.code === 'login_failed') {
      limiters.loginByIp.fail(ctx.ip);
      limiters.loginByEmail.fail(email);
    }
    throw err;
  }
  limiters.loginByIp.reset(ctx.ip);

  closeUserSockets(loggedIn.userId, ctx.ws); // the other phone's token is dead now
  ctx.bindUser({ id: loggedIn.userId, coupleId: loggedIn.coupleId });
  const snapshot = await loadSnapshot(loggedIn.coupleId);
  return { type: 'auth_ok', payload: { token: loggedIn.token, state: stateFor(snapshot, loggedIn.userId) } };
}
