/**
 * server/ws/handlers/update_notification_prefs.js
 * Purpose:  Handles `update_notification_prefs`: switch kinds of notification on or off.
 *           Payload: any of { newQuestion, questionChosen, partnerAnswered, partnerMessage,
 *           reminder } as true/false. Replies with all the current settings.
 * Used by:  ws/router.js
 * Depends:  services/push.js, lib/validate.js
 */

import { requireObject } from '../../lib/validate.js';
import { setPrefs } from '../../services/push.js';

export const requiresAuth = true;

export async function handle(ctx, rawPayload) {
  const payload = requireObject(rawPayload);
  const prefs = setPrefs(ctx.user.id, payload);
  return { type: 'ack', payload: { ok: true, prefs } };
}
