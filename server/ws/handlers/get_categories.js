/**
 * server/ws/handlers/get_categories.js
 * Purpose:  Handles `get_categories` (no sign-in needed): sends the category list from
 *           server/config.js so the sign-up screen can build its toggles before an account exists.
 * Used by:  ws/router.js
 * Depends:  config.js
 */

import { availableCategories } from '../../config.js';

export const requiresAuth = false;

export async function handle() {
  return { type: 'categories', payload: { categories: availableCategories() } };
}
