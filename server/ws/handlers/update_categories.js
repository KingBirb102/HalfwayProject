/**
 * server/ws/handlers/update_categories.js
 * Purpose:  Handles `update_categories` { categories: ["slug", ...] }: change which categories
 *           the couple gets. The change starts on the couple's next day (the person who created
 *           the couple chose theirs while signing up, which started at once). Both phones get a
 *           fresh `state`; the state's `categories.next` is how the partner is told (the phone
 *           shows it once as a message, and Settings keeps showing it until the day it starts).
 *           Replies { ok, changed, startsOn }.
 * Used by:  ws/router.js
 * Depends:  services/categories.js, lib/validate.js, ws/broadcast.js
 */

import { requestCategoryChange } from '../../services/categories.js';
import { cleanCategories, requireObject } from '../../lib/validate.js';
import { broadcastState } from '../broadcast.js';

export const requiresAuth = true;

export async function handle(ctx, rawPayload) {
  const payload = requireObject(rawPayload);
  const slugs = cleanCategories(payload.categories);

  const result = requestCategoryChange({ coupleId: ctx.user.coupleId, userId: ctx.user.id, slugs });
  if (result.changed) broadcastState(ctx.user.coupleId, 'state');
  return { type: 'ack', payload: { ok: true, changed: result.changed, startsOn: result.startsOn } };
}
