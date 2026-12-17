/**
 * server/ws/handlers/subscribe_push.js
 * Purpose:  Handles `subscribe_push`: saves this phone's push subscription (what the browser
 *           returns from pushManager.subscribe(), as JSON) so we can notify it later.
 *           Subscribing twice from the same phone is fine (it refreshes the row).
 * Used by:  ws/router.js
 * Depends:  services/push.js, lib/validate.js
 */

import { AppError } from '../../lib/errors.js';
import { requireObject } from '../../lib/validate.js';
import { cleanSubscription, pushStatus, saveSubscription } from '../../services/push.js';

export const requiresAuth = true;

export async function handle(ctx, rawPayload) {
  const payload = requireObject(rawPayload);
  if (!pushStatus().enabled) throw new AppError('push_unavailable', 'Notifications are not set up on the server yet.');
  const subscription = cleanSubscription(payload.subscription);
  const subscriptions = saveSubscription(ctx.user.id, subscription, payload.userAgent);
  return { type: 'ack', payload: { ok: true, subscriptions } };
}
