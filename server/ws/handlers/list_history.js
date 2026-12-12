/**
 * server/ws/handlers/list_history.js
 * Purpose:  Handles `list_history` { before?: "YYYY-MM-DD" }: one page of past days for
 *           the Messages tab. Replies with a `history` envelope.
 * Used by:  ws/router.js
 * Depends:  services/history.js, views.js, lib/validate.js
 *
 * Read-only. Everything goes through buildHistoryView, so the hidden-answer rule applies.
 */

import { loadHistory } from '../../services/history.js';
import { buildHistoryView } from '../../views.js';
import { AppError } from '../../lib/errors.js';
import { requireObject } from '../../lib/validate.js';

export const requiresAuth = true;

export async function handle(ctx, rawPayload) {
  const payload = requireObject(rawPayload ?? {});
  let before = null;
  if (payload.before !== undefined && payload.before !== null) {
    if (typeof payload.before !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(payload.before)) {
      throw new AppError('bad_request', 'That date is invalid.', { field: 'before' });
    }
    before = payload.before;
  }
  const history = loadHistory(ctx.user.coupleId, { before });
  return { type: 'history', payload: buildHistoryView({ ...history, viewerId: ctx.user.id, before }) };
}
