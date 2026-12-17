/**
 * server/ws/handlers/unsubscribe_push.js
 * Purpose:  Handles `unsubscribe_push`: forgets one of YOUR phones (by its endpoint address).
 *           Call it when the person turns notifications off, then also call
 *           subscription.unsubscribe() in the browser.
 * Used by:  ws/router.js
 * Depends:  services/push.js, lib/validate.js
 */

import { AppError } from '../../lib/errors.js';
import { requireObject } from '../../lib/validate.js';
import { removeSubscription, countSubscriptions } from '../../services/push.js';

export const requiresAuth = true;

export async function handle(ctx, rawPayload) {
  const payload = requireObject(rawPayload);
  if (typeof payload.endpoint !== 'string' || payload.endpoint.length > 1000) {
    throw new AppError('bad_request', 'Missing notification address.', { field: 'endpoint' });
  }
  const removed = removeSubscription(ctx.user.id, payload.endpoint);
  return { type: 'ack', payload: { ok: true, removed, subscriptions: countSubscriptions(ctx.user.id) } };
}
