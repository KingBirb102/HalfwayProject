/**
 * server/ws/handlers/edit_message.js
 * Purpose:  Handles `edit_message`: change your OWN answer or chat message. Sets
 *           edited_at and broadcasts `message_edited` to whoever may see the message.
 * Used by:  ws/router.js
 * Depends:  services/messages.js, lib/validate.js, config.js, ws/broadcast.js
 */

import { config } from '../../config.js';
import { editMessage } from '../../services/messages.js';
import { cleanBody, cleanUuid, requireObject } from '../../lib/validate.js';
import { broadcastMessage } from '../broadcast.js';

export const requiresAuth = true;

export async function handle(ctx, rawPayload) {
  const payload = requireObject(rawPayload);
  const id = cleanUuid(payload.id, 'id');
  // Use the larger limit for the shape check; the exact per-kind limit is enforced in editMessage.
  const body = cleanBody(payload.body, config.ANSWER_MAX);

  const { row, changed } = await editMessage({
    id,
    userId: ctx.user.id,
    coupleId: ctx.user.coupleId,
    body,
    maxLengths: { answer: config.ANSWER_MAX, chat: config.CHAT_MAX },
  });
  if (changed) await broadcastMessage(ctx.user.coupleId, 'message_edited', row);
  return { type: 'ack', payload: { id: row.id } };
}
