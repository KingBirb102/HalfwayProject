/**
 * server/ws/handlers/ping.js
 * Purpose:  Handles a JSON `ping` envelope. Replies `pong`. Works before sign-in.
 *           (The phone's regular heartbeat is the plain text "ping", which Cloudflare answers
 *           with "pong" on its own without waking our code; see hub.js. This handler is a
 *           fallback for clients that send the JSON form.)
 * Used by:  ws/router.js
 * Depends:  nothing.
 */

export const requiresAuth = false;

export async function handle() {
  return { type: 'pong', payload: { t: Date.now() } };
}
