/**
 * server/ws/router.js
 * Purpose:  Takes one raw WebSocket message and turns it into a handler call.
 *           Checks: valid JSON, valid envelope shape, known type, rate limit,
 *           signed-in when required, server ready. Turns errors into friendly replies.
 * Used by:  hub.js
 * Depends:  the handler files, lib/limiters.js, lib/errors.js, lib/validate.js, status.js, registry.js
 *
 * Envelope shapes (see docs/PROTOCOL.md):
 *   client -> server: { type, id?, payload? }
 *   server -> client: { type, id?, payload }
 */

import { config } from '../config.js';
import { status } from '../status.js';
import { AppError } from '../lib/errors.js';
import { createRateLimiter } from '../lib/limiters.js';
import { send, sendStateTo } from './broadcast.js';
import { attachmentOf, bindUserToSocket } from './registry.js';

import * as createCouple from './handlers/create_couple.js';
import * as joinCouple from './handlers/join_couple.js';
import * as login from './handlers/login.js';
import * as auth from './handlers/auth.js';
import * as sync from './handlers/sync.js';
import * as chooseQuestion from './handlers/choose_question.js';
import * as submitAnswer from './handlers/submit_answer.js';
import * as sendMessage from './handlers/send_message.js';
import * as editMessage from './handlers/edit_message.js';
import * as updateProfile from './handlers/update_profile.js';
import * as setAnniversary from './handlers/set_anniversary.js';
import * as listHistory from './handlers/list_history.js';
import * as getPushConfig from './handlers/get_push_config.js';
import * as subscribePush from './handlers/subscribe_push.js';
import * as unsubscribePush from './handlers/unsubscribe_push.js';
import * as updateNotificationPrefs from './handlers/update_notification_prefs.js';
import * as sendTestPush from './handlers/send_test_push.js';
import * as getCategories from './handlers/get_categories.js';
import * as updateCategories from './handlers/update_categories.js';
import * as reshuffleOptions from './handlers/reshuffle_options.js';
import * as ping from './handlers/ping.js';

// A Map (not a plain object) so odd type names like "__proto__" can never match.
// EXTENSION POINT (phases 2-5): add new message types by writing a handler file and
// adding one line here.
const handlers = new Map([
  ['create_couple', createCouple],
  ['join_couple', joinCouple],
  ['login', login],
  ['auth', auth],
  ['sync', sync],
  ['choose_question', chooseQuestion],
  ['submit_answer', submitAnswer],
  ['send_message', sendMessage],
  ['edit_message', editMessage],
  ['update_profile', updateProfile],
  ['set_anniversary', setAnniversary],
  ['list_history', listHistory],
  ['get_push_config', getPushConfig],
  ['subscribe_push', subscribePush],
  ['unsubscribe_push', unsubscribePush],
  ['update_notification_prefs', updateNotificationPrefs],
  ['send_test_push', sendTestPush],
  ['get_categories', getCategories],
  ['update_categories', updateCategories],
  ['reshuffle_options', reshuffleOptions],
  ['ping', ping],
]);

// Per-socket helpers that only need to live as long as the Hub is awake. (If the Hub
// hibernates, a socket's 10-second message window and its queue are empty anyway.)
const limiterBySocket = new WeakMap();
const queueBySocket = new WeakMap();

/**
 * Builds the context object that handlers receive, fresh for each message, from the
 * note saved on the socket (who they are, their IP).
 */
export function createContext(ws) {
  const saved = attachmentOf(ws);
  if (!limiterBySocket.has(ws)) limiterBySocket.set(ws, createRateLimiter(config.SOCKET_RATE));
  const ctx = {
    ws,
    ip: saved.ip || 'unknown',
    user: saved.user || null, // { id, coupleId } once signed in
    limiter: limiterBySocket.get(ws),
    /** Marks this socket as belonging to a person (saved on the socket, so it survives hibernation). */
    bindUser(user) {
      ctx.user = { id: user.id, coupleId: user.coupleId };
      bindUserToSocket(ws, ctx.user);
    },
  };
  return ctx;
}

/** Sends an `error` envelope. */
function sendError(ws, id, code, message, extra = {}) {
  send(ws, 'error', { code, message, ...extra }, id);
}

/** Parses and validates the outer envelope. Returns null (after replying) if it's bad. */
function parseEnvelope(ws, raw) {
  let envelope;
  try {
    envelope = JSON.parse(raw);
  } catch {
    sendError(ws, undefined, 'bad_request', 'Messages must be JSON.');
    return null;
  }
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) {
    sendError(ws, undefined, 'bad_request', 'Message must be an object.');
    return null;
  }
  const { type, id, payload } = envelope;
  if (typeof type !== 'string' || type.length > 40) {
    sendError(ws, undefined, 'bad_request', 'Missing message type.');
    return null;
  }
  if (id !== undefined && (typeof id !== 'string' || id.length > 64)) {
    sendError(ws, undefined, 'bad_request', 'Bad message id.');
    return null;
  }
  if (payload !== undefined && (payload === null || typeof payload !== 'object' || Array.isArray(payload))) {
    sendError(ws, id, 'bad_request', 'Payload must be an object.');
    return null;
  }
  return { type, id, payload };
}

async function processMessage(ws, raw) {
  const ctx = createContext(ws);
  const envelope = parseEnvelope(ws, raw);
  if (!envelope) return;
  const { type, id, payload } = envelope;

  const handler = handlers.get(type);
  if (!handler) {
    sendError(ws, id, 'unknown_type', 'Unknown message type.');
    return;
  }
  if (!ctx.limiter.allow()) {
    sendError(ws, id, 'rate_limited', "Slow down a little. You're sending too fast.");
    return;
  }
  if (!status.ready && type !== 'ping') {
    sendError(ws, id, 'server_starting', 'The server is still waking up.');
    return;
  }
  if (handler.requiresAuth && !ctx.user) {
    sendError(ws, id, 'not_signed_in', 'Please sign in first.');
    return;
  }

  try {
    const reply = await handler.handle(ctx, payload);
    if (reply) send(ws, reply.type, reply.payload, id);
  } catch (err) {
    if (err instanceof AppError) {
      const { resync, ...clientExtra } = err.extra;
      sendError(ws, id, err.code, err.message, clientExtra);
      if (resync && ctx.user) {
        // Show the phone the truth so its screen catches up (e.g. who picked first).
        try {
          sendStateTo(ws);
        } catch (e) {
          console.error('[ws] resync failed:', e.message);
        }
      }
    } else {
      // Unexpected problem: log the type and error only (never the payload), tell the phone something vague.
      console.error(`[ws] handler "${type}" failed:`, err && err.message);
      sendError(ws, id, 'server_error', 'Something went wrong on our side. Try again in a moment.');
    }
  }
}

/**
 * Entry point called for every raw text message. Messages from one socket are queued so
 * they run one at a time, in the order they arrived (a slow login check must not let a
 * later message overtake it). Returns a promise that finishes when this message is done.
 */
export function handleRawMessage(ws, raw) {
  const previous = queueBySocket.get(ws) || Promise.resolve();
  const next = previous.then(() => processMessage(ws, raw)).catch((err) => {
    console.error('[ws] unexpected router error:', err && err.message);
  });
  queueBySocket.set(ws, next);
  return next;
}
