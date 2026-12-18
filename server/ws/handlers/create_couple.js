/**
 * server/ws/handlers/create_couple.js
 * Purpose:  Handles `create_couple` (name, email, password, timezone, optional anniversaryDate and
 *           categories): makes a new couple + its first member and signs
 *           this socket in. Replies `auth_ok` with the device token (shown to the phone ONCE).
 * Used by:  ws/router.js
 * Depends:  services/couples.js, lib/validate.js, lib/limiters.js, ws/broadcast.js
 */

import { createCouple } from '../../services/couples.js';
import {
  cleanName, cleanEmail, cleanPassword, cleanTimeZone, cleanDateOrNull, cleanCategories, requireObject,
} from '../../lib/validate.js';
import { limiters } from '../../lib/limiters.js';
import { rateLimitedError } from '../../lib/errors.js';
import { loadSnapshot } from '../../services/state.js';
import { stateFor } from '../broadcast.js';

export const requiresAuth = false;

export async function handle(ctx, rawPayload) {
  const gate = limiters.createByIp.check(ctx.ip);
  if (!gate.allowed) throw rateLimitedError(gate.retryAfterMs);

  const payload = requireObject(rawPayload);
  const input = {
    name: cleanName(payload.name),
    timezone: cleanTimeZone(payload.timezone),
    email: cleanEmail(payload.email),
    password: cleanPassword(payload.password),
    anniversaryDate: payload.anniversaryDate === undefined ? null : cleanDateOrNull(payload.anniversaryDate),
    // The creator picks the categories while signing up; leaving it out means every category is on.
    categories: payload.categories === undefined ? undefined : cleanCategories(payload.categories),
  };

  // Every creation counts toward the per-IP limit, so nobody can mass-produce couples.
  limiters.createByIp.fail(ctx.ip);
  const created = await createCouple(input);

  ctx.bindUser({ id: created.userId, coupleId: created.coupleId });
  const snapshot = await loadSnapshot(created.coupleId);
  return { type: 'auth_ok', payload: { token: created.token, state: stateFor(snapshot, created.userId) } };
}
