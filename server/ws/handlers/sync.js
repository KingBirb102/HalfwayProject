/**
 * server/ws/handlers/sync.js
 * Purpose:  Handles `sync`: "send me a fresh, complete picture". Phones ask on reconnect
 *           and when the app returns to the foreground.
 * Used by:  ws/router.js
 * Depends:  services/state.js, ws/broadcast.js
 */

import { loadSnapshot } from '../../services/state.js';
import { stateFor } from '../broadcast.js';

export const requiresAuth = true;

export async function handle(ctx) {
  const snapshot = await loadSnapshot(ctx.user.coupleId);
  return { type: 'state', payload: stateFor(snapshot, ctx.user.id) };
}
