/**
 * server/ws/broadcast.js
 * Purpose:  Sending envelopes to phones. Every payload that contains questions or
 *           messages is built by server/views.js, personalised for each recipient.
 * Used by:  ws handlers, hub.js.
 * Depends:  views.js, services/state.js, services/messages.js, registry.js
 *
 * Nothing in this file decides what a person may see; it only asks views.js.
 */

import { loadSnapshot } from '../services/state.js';
import { getAnsweredUserIds } from '../services/messages.js';
import { buildStateView, buildTodayView, viewMessageFor } from '../views.js';
import { socketsForCouple, userOf, sidOf } from './registry.js';

const SOCKET_OPEN = 1; // WebSocket.OPEN

/** Sends one envelope if the socket is open. Never throws. */
export function send(ws, type, payload = {}, id) {
  if (ws.readyState !== SOCKET_OPEN) return;
  const envelope = id ? { type, id, payload } : { type, payload };
  try {
    ws.send(JSON.stringify(envelope));
  } catch (err) {
    console.error('[ws] send failed:', err.message);
  }
}

/** The personalised full snapshot for one user, built from an already loaded snapshot. */
export function stateFor(snapshot, viewerId) {
  return buildStateView({ ...snapshot, viewerId });
}

/** Loads a fresh snapshot and sends it to ONE socket as `type` (default 'state'). */
export function sendStateTo(ws, type = 'state', id) {
  const user = userOf(ws);
  if (!user) return;
  const snapshot = loadSnapshot(user.coupleId);
  send(ws, type, stateFor(snapshot, user.id), id);
}

/** Loads one snapshot and sends each member THEIR version of it (full state). */
export function broadcastState(coupleId, type = 'state', { exceptSocket = null } = {}) {
  const exceptSid = exceptSocket ? sidOf(exceptSocket) : null;
  const sockets = socketsForCouple(coupleId).filter((ws) => sidOf(ws) !== exceptSid);
  if (sockets.length === 0) return;
  const snapshot = loadSnapshot(coupleId);
  for (const ws of sockets) send(ws, type, stateFor(snapshot, userOf(ws).id));
}

/** Sends `daily_updated` ({today}) to everyone in the couple, personalised. */
export function broadcastToday(coupleId) {
  const sockets = socketsForCouple(coupleId);
  if (sockets.length === 0) return;
  const snapshot = loadSnapshot(coupleId);
  for (const ws of sockets) {
    const viewerId = userOf(ws).id;
    const today = snapshot.today ? buildTodayView({ today: snapshot.today, members: snapshot.members, viewerId }) : null;
    send(ws, 'daily_updated', { today });
  }
}

/**
 * Sends `message_new` or `message_edited` to each person who is ALLOWED to see it.
 * Recipients who may not see it yet (partner hasn't answered) get nothing at all.
 * @param {string} type 'message_new' | 'message_edited'
 * @param {object} row  the raw message row
 */
export function broadcastMessage(coupleId, type, row) {
  const sockets = socketsForCouple(coupleId);
  if (sockets.length === 0) return;
  const answeredUserIds = getAnsweredUserIds(row.daily_question_id);
  for (const ws of sockets) {
    const message = viewMessageFor({ message: row, viewerId: userOf(ws).id, answeredUserIds });
    if (message) send(ws, type, { dailyId: row.daily_question_id, message });
  }
}
