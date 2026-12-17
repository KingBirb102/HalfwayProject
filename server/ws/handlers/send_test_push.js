/**
 * server/ws/handlers/send_test_push.js
 * Purpose:  Handles `send_test_push`: sends a "notifications are working" push to all of the
 *           signed-in person's own phones, and reports how many got it. For a Settings button.
 * Used by:  ws/router.js
 * Depends:  services/push.js
 */

import { sendTestPush } from '../../services/push.js';

export const requiresAuth = true;

export async function handle(ctx) {
  const result = await sendTestPush(ctx.user.id);
  return { type: 'ack', payload: { ok: result.sent > 0, ...result } };
}
