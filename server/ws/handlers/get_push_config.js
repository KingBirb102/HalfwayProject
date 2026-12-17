/**
 * server/ws/handlers/get_push_config.js
 * Purpose:  Handles `get_push_config`: tells the phone whether notifications are set up on the
 *           server, gives it the public key it needs to subscribe, and says which kinds of
 *           notification this person has switched on, and how many phones they have signed up.
 * Used by:  ws/router.js
 * Depends:  services/push.js
 */

import { pushStatus, getPrefs, countSubscriptions } from '../../services/push.js';

export const requiresAuth = true;

export async function handle(ctx) {
  const { enabled, publicKey } = pushStatus();
  return {
    type: 'push_config',
    payload: {
      enabled,
      publicKey,
      prefs: getPrefs(ctx.user.id),
      subscriptions: countSubscriptions(ctx.user.id),
    },
  };
}
