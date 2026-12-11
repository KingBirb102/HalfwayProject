/**
 * public/js/state.js
 * Purpose:  The app's single store: connection status, sign-in status, the latest picture
 *           of the world from the server, and messages that are still being sent.
 *           Screens subscribe and redraw when it changes. Also a tiny event bus.
 * Used by:  socket.js, actions.js, main.js, all screens.
 * Depends:  nothing.
 *
 * The server's snapshot (`server`) is the source of truth for what exists. The phone
 * only adds `pending`: messages the person typed that the server hasn't confirmed yet.
 */

const listeners = new Set();
const events = new Map();

let state = {
  connection: 'connecting', // connecting | online | offline | waking
  everConnected: false,
  auth: 'unknown', // unknown | signed_out | signed_in
  server: null, // the personalised snapshot from the server (see docs/PROTOCOL.md)
  pending: [], // [{ id, kind, body, dailyId, createdAt, status: 'sending'|'queued'|'failed' }]
  onboardingActive: false,
  notice: null, // a one-off message to show, e.g. "signed out on another phone"
  startupError: null,
};

export function getState() {
  return state;
}

/** Shallow-merge a change and tell every subscriber. */
export function setState(patch) {
  state = { ...state, ...patch };
  for (const listener of [...listeners]) {
    try {
      listener(state);
    } catch (err) {
      console.error('subscriber failed:', err);
    }
  }
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Event bus: on('partner_joined', fn) / emit('partner_joined', payload). */
export function on(name, fn) {
  if (!events.has(name)) events.set(name, new Set());
  events.get(name).add(fn);
  return () => events.get(name).delete(fn);
}

export function emit(name, payload) {
  for (const fn of [...(events.get(name) || [])]) {
    try {
      fn(payload);
    } catch (err) {
      console.error('event handler failed:', err);
    }
  }
}

/** Which "phase" of the day should the Today screen show? */
export function currentPhase(snapshot = state.server, pending = state.pending) {
  if (!snapshot) return 'loading';
  if (!snapshot.partner) return 'waiting_partner';
  const today = snapshot.today;
  if (!today) return 'loading';
  if (!today.chosen) return 'choosing';

  // An answer that's still being sent counts as answered, so the screen moves on immediately.
  const sendingAnswer = pending.some((p) => p.kind === 'answer' && p.dailyId === today.dailyId);
  if (!today.iHaveAnswered && !sendingAnswer) return 'answering';
  if (!today.partnerHasAnswered) return 'sealed';
  return 'revealed';
}

/** Server messages plus not-yet-confirmed ones, ready to draw. */
export function displayMessages(snapshot = state.server, pending = state.pending) {
  if (!snapshot || !snapshot.today) return [];
  const today = snapshot.today;
  const known = new Set(today.messages.map((m) => m.id));
  const extra = pending
    .filter((p) => p.dailyId === today.dailyId && !known.has(p.id))
    .map((p) => ({
      id: p.id,
      kind: p.kind,
      body: p.body,
      mine: true,
      createdAt: p.createdAt,
      editedAt: null,
      status: p.status,
    }));
  return [...today.messages.map((m) => ({ ...m, status: 'sent' })), ...extra];
}

/** Drops pending entries the server has now confirmed. Called after every server update. */
export function prunePending() {
  const server = state.server;
  if (!server || !server.today) return;
  const known = new Set(server.today.messages.map((m) => m.id));
  const kept = state.pending.filter((p) => !known.has(p.id));
  if (kept.length !== state.pending.length) setState({ pending: kept });
}

export function updatePending(id, patch) {
  setState({ pending: state.pending.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
}

export function removePending(id) {
  setState({ pending: state.pending.filter((p) => p.id !== id) });
}
