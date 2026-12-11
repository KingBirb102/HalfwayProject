/**
 * public/js/socket.js
 * Purpose:  The phone's connection to the server. Opens the WebSocket, signs in with the
 *           stored device token, keeps it alive (a text "ping" every ~25s), reconnects with
 *           backoff, re-syncs when the app comes back to the foreground, and turns
 *           server messages into store updates.
 * Used by:  main.js, actions.js.
 * Depends:  state.js, config.js, lib/storage.js, lib/uuid.js
 *
 * Protocol reference: docs/PROTOCOL.md
 */

import { SOCKET, STORAGE_KEYS } from './config.js';
import * as store from './state.js';
import { readText, writeText, remove } from './lib/storage.js';
import { newId } from './lib/uuid.js';

let ws = null;
let attempts = 0;
let reconnectTimer = null;
let wakingTimer = null;
let heartbeatTimer = null;
let pongTimer = null;
let authRetryTimer = null;
const waiters = new Map(); // request id -> { resolve, reject, timer }

// ---- token ----------------------------------------------------------
export const getToken = () => readText(STORAGE_KEYS.TOKEN);
export const saveToken = (token) => writeText(STORAGE_KEYS.TOKEN, token);
export const clearToken = () => remove(STORAGE_KEYS.TOKEN);

function socketUrl() {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

export function isOpen() {
  return Boolean(ws && ws.readyState === WebSocket.OPEN);
}

// ---- connecting -----------------------------------------------------
export function start() {
  connect();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') onForeground();
  });
  window.addEventListener('online', reconnectNow);
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) onForeground(); // restored from the iOS back/forward cache
  });
}

function connect() {
  clearTimeout(reconnectTimer);
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;

  // If we haven't managed to connect for a few seconds, show the friendly "waking up" screen.
  clearTimeout(wakingTimer);
  if (!store.getState().everConnected) {
    wakingTimer = setTimeout(() => {
      if (!isOpen()) store.setState({ connection: 'waking' });
    }, SOCKET.WAKING_AFTER_MS);
  }

  let socket;
  try {
    socket = new WebSocket(socketUrl());
  } catch {
    scheduleReconnect();
    return;
  }
  ws = socket;
  socket.onopen = () => onOpen(socket);
  socket.onmessage = (event) => onMessage(event);
  socket.onclose = (event) => onClose(socket, event);
  socket.onerror = () => {}; // onclose always follows; it does the real work
}

function onOpen() {
  attempts = 0;
  clearTimeout(wakingTimer);
  store.setState({ connection: 'online', everConnected: true });
  startHeartbeat();
  authenticate();
}

function onClose(socket, event) {
  if (socket !== ws) return;
  stopHeartbeat();
  rejectAllWaiters({ code: 'offline', message: 'Connection lost.' });

  if (event && event.code === 4001) {
    // The server closed us because this person signed in on another phone.
    clearToken();
    store.setState({ auth: 'signed_out', server: null, notice: 'signed_in_elsewhere' });
  }
  const { everConnected, connection } = store.getState();
  store.setState({ connection: everConnected ? 'offline' : connection === 'waking' ? 'waking' : 'connecting' });
  scheduleReconnect();
}

function scheduleReconnect() {
  clearTimeout(reconnectTimer);
  const delay = SOCKET.BACKOFF_MS[Math.min(attempts, SOCKET.BACKOFF_MS.length - 1)];
  attempts += 1;
  store.setState({ attempts });
  reconnectTimer = setTimeout(connect, delay);
}

/** Try right now (used when the phone comes back online or into the foreground). */
export function reconnectNow() {
  attempts = 0;
  if (isOpen()) return;
  if (ws && ws.readyState === WebSocket.CONNECTING) return;
  connect();
}

function onForeground() {
  if (!isOpen()) {
    reconnectNow();
    return;
  }
  // Still open: make sure it's really alive and get a fresh picture.
  sendPing();
  if (store.getState().auth === 'signed_in') request('sync', {}).catch(() => {});
}

// ---- heartbeat ------------------------------------------------------
function startHeartbeat() {
  stopHeartbeat();
  heartbeatTimer = setInterval(() => {
    if (!isOpen()) return;
    sendPing();
  }, SOCKET.HEARTBEAT_MS);
}

/**
 * The heartbeat is the plain text "ping" (not a JSON envelope). Cloudflare answers it with
 * the plain text "pong" by itself, without waking our server code, so it costs nothing.
 */
function sendPing() {
  if (!isOpen()) return;
  ws.send('ping');
  armPongTimer();
}

function stopHeartbeat() {
  clearInterval(heartbeatTimer);
  clearTimeout(pongTimer);
}

function armPongTimer() {
  clearTimeout(pongTimer);
  pongTimer = setTimeout(() => {
    // No pong: the connection is dead even though the phone thinks it's open.
    if (ws) ws.close();
  }, SOCKET.PONG_TIMEOUT_MS);
}

// ---- sending --------------------------------------------------------
function sendRaw(type, payload, id) {
  if (!isOpen()) return false;
  ws.send(JSON.stringify(id ? { type, id, payload } : { type, payload }));
  return true;
}

/**
 * Sends a request and waits for the reply. Resolves with the reply envelope.
 * Rejects with { code, message } for server errors, 'offline' and 'timeout'.
 */
export function request(type, payload = {}) {
  return new Promise((resolve, reject) => {
    const id = newId();
    const timer = setTimeout(() => {
      waiters.delete(id);
      reject({ code: 'timeout', message: 'That took too long.' });
    }, SOCKET.REQUEST_TIMEOUT_MS);
    waiters.set(id, { resolve, reject, timer });
    if (!sendRaw(type, payload, id)) {
      clearTimeout(timer);
      waiters.delete(id);
      reject({ code: 'offline', message: 'No connection.' });
    }
  });
}

function rejectAllWaiters(error) {
  for (const [id, waiter] of waiters) {
    clearTimeout(waiter.timer);
    waiter.reject(error);
    waiters.delete(id);
  }
}

// ---- signing in -----------------------------------------------------
async function authenticate() {
  clearTimeout(authRetryTimer);
  const token = getToken();
  if (!token) {
    store.setState({ auth: 'signed_out' });
    return;
  }
  try {
    await request('auth', { token }); // the auth_ok reply is applied in onMessage
    store.emit('authenticated', null);
  } catch (err) {
    if (err.code === 'auth_failed') {
      clearToken();
      store.setState({ auth: 'signed_out', server: null });
    } else if (err.code === 'server_starting') {
      // The server is up but still getting its database ready. Keep the waking screen and try again.
      store.setState({ connection: 'waking' });
      authRetryTimer = setTimeout(authenticate, SOCKET.AUTH_RETRY_MS);
    } else if (err.code === 'rate_limited') {
      store.setState({ auth: 'signed_out' });
    } else {
      authRetryTimer = setTimeout(authenticate, SOCKET.AUTH_RETRY_MS);
    }
  }
}

// ---- receiving ------------------------------------------------------
function onMessage(event) {
  if (event.data === 'pong') {
    clearTimeout(pongTimer);
    return;
  }
  let envelope;
  try {
    envelope = JSON.parse(event.data);
  } catch {
    return;
  }
  const { type, id, payload } = envelope;

  if (type === 'pong') {
    clearTimeout(pongTimer);
    return;
  }

  applyServerEvent(type, payload || {});

  if (id && waiters.has(id)) {
    const waiter = waiters.get(id);
    waiters.delete(id);
    clearTimeout(waiter.timer);
    if (type === 'error') waiter.reject({ code: payload.code, message: payload.message, ...payload });
    else waiter.resolve(envelope);
  } else if (type === 'error') {
    store.emit('server_error', payload);
  }
}

/** Turns one server message into store updates. */
function applyServerEvent(type, payload) {
  const state = store.getState();
  switch (type) {
    case 'auth_ok':
      if (payload.token) saveToken(payload.token);
      store.setState({ auth: 'signed_in', server: payload.state, connection: 'online', notice: null });
      store.prunePending();
      break;
    case 'state':
      store.setState({ server: payload });
      store.prunePending();
      break;
    case 'partner_joined':
      store.setState({ server: payload });
      store.emit('partner_joined', payload);
      break;
    case 'day_rolled':
      store.setState({ server: payload });
      store.prunePending();
      store.emit('day_rolled', payload);
      break;
    case 'daily_updated':
      if (state.server) store.setState({ server: { ...state.server, today: payload.today } });
      store.prunePending();
      break;
    case 'message_new': {
      const today = state.server && state.server.today;
      if (!today || today.dailyId !== payload.dailyId) break;
      if (today.messages.some((m) => m.id === payload.message.id)) break; // duplicate: ignore
      const next = { ...today, messages: [...today.messages, payload.message] };
      store.setState({ server: { ...state.server, today: next } });
      store.prunePending();
      break;
    }
    case 'message_edited': {
      const today = state.server && state.server.today;
      if (!today || today.dailyId !== payload.dailyId) break;
      const messages = today.messages.map((m) => (m.id === payload.message.id ? payload.message : m));
      store.setState({ server: { ...state.server, today: { ...today, messages } } });
      break;
    }
    default:
      break;
  }
}
