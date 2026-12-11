/**
 * server/ws/registry.js
 * Purpose:  Knows which sockets are connected and who each one belongs to.
 * Used by:  ws/broadcast.js, ws/router.js, hub.js, auth-type handlers.
 * Depends:  nothing.
 *
 * HOW SOCKETS WORK ON CLOUDFLARE
 *   The Hub uses "hibernating" WebSockets: Cloudflare keeps the phone's connection open
 *   but can unload our code from memory while nothing is happening. When a message
 *   arrives, our code is loaded again. So we cannot keep our own list of sockets in a
 *   variable (it would be lost). Instead:
 *     - Cloudflare keeps the list:   ctx.getWebSockets()   (hub.js hands it to us below)
 *     - each socket carries a small saved note, its "attachment", that survives
 *       hibernation:  { sid, ip, user: {id, coupleId} | null }
 */

let socketSource = () => [];

/** hub.js calls this once: "here is how to list every open socket". */
export function setSocketSource(fn) {
  socketSource = fn;
}

/** The note saved on a socket (always an object). */
export function attachmentOf(ws) {
  try {
    return ws.deserializeAttachment() || {};
  } catch {
    return {};
  }
}

export function userOf(ws) {
  return attachmentOf(ws).user || null;
}

/** A random id for a socket, so we can tell sockets apart ("everyone except this one"). */
export function sidOf(ws) {
  return attachmentOf(ws).sid || null;
}

/** Saves "this socket belongs to this person" so it survives hibernation. */
export function bindUserToSocket(ws, user) {
  ws.serializeAttachment({ ...attachmentOf(ws), user: { id: user.id, coupleId: user.coupleId } });
}

export function allSockets() {
  return socketSource();
}

/** Every signed-in socket belonging to a couple (usually 0 to 4). */
export function socketsForCouple(coupleId) {
  return allSockets().filter((ws) => {
    const user = userOf(ws);
    return user && user.coupleId === coupleId;
  });
}

/** Couple ids that currently have at least one signed-in socket. */
export function connectedCoupleIds() {
  const ids = new Set();
  for (const ws of allSockets()) {
    const user = userOf(ws);
    if (user) ids.add(user.coupleId);
  }
  return ids;
}

/** Closes a person's other sockets (used after recovery replaces their device token). */
export function closeUserSockets(userId, exceptSocket, code = 4001, reason = 'signed_in_elsewhere') {
  const exceptSid = exceptSocket ? sidOf(exceptSocket) : null;
  for (const ws of allSockets()) {
    const user = userOf(ws);
    if (user && user.id === userId && sidOf(ws) !== exceptSid) {
      try {
        ws.close(code, reason);
      } catch {
        // already closing
      }
    }
  }
}
