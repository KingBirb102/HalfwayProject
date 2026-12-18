/**
 * public/js/actions.js
 * Purpose:  Everything a person can DO, as plain functions the screens call:
 *           sign up (create/join), log in, choose a question, choose categories, reshuffle, send/edit messages, change profile.
 *           Handles optimistic sending ("sending / failed / retry") and resending after
 *           a reconnect.
 * Used by:  screens and components.
 * Depends:  socket.js, state.js, lib/uuid.js
 */

import * as socket from './socket.js';
import * as store from './state.js';
import { newId } from './lib/uuid.js';
import { writeText } from './lib/storage.js';
import { STORAGE_KEYS } from './config.js';

// ---- account --------------------------------------------------------
export async function createCouple(input) {
  await socket.request('create_couple', input); // auth_ok handled inside socket.js
  writeText(STORAGE_KEYS.PUSH_PROMPT, 'pending'); // components/pushPrompt.js asks about notifications on the Today screen
}

export async function joinCouple(input) {
  await socket.request('join_couple', input);
  writeText(STORAGE_KEYS.PUSH_PROMPT, 'pending');
}

/** Log in on this phone with email + password. Signs out the phone that was signed in before. */
export async function login(input) {
  await socket.request('login', input);
}

export async function updateProfile(changes) {
  await socket.request('update_profile', changes);
}

/** Saves the anniversary, only if the couple doesn't have one yet (the server enforces that). */
export async function setAnniversary(date) {
  await socket.request('set_anniversary', { date });
}

/**
 * Asks for one page of past days (the Messages tab). `before` is a day key like
 * "2026-11-19": only days earlier than it come back. Resolves with { days, hasMore, next }.
 */
export async function loadHistory(before = null) {
  const reply = await socket.request('list_history', before ? { before } : {});
  return reply.payload;
}

export function signOutLocally() {
  socket.clearToken();
  store.setState({ auth: 'signed_out', server: null, pending: [] });
}

// ---- categories -----------------------------------------------------
/** The category list from the server's config, for the sign-up screen (no account needed yet). */
export async function fetchCategories() {
  const reply = await socket.request('get_categories', {});
  return reply.payload.categories;
}

/** Saves which categories the couple wants. The change starts on the couple's next day. */
export async function updateCategories(categories) {
  const reply = await socket.request('update_categories', { categories });
  return reply.payload; // { ok, changed, startsOn }
}

/** Draws new options for today from the newest selection. */
export async function reshuffleOptions(dailyId) {
  await socket.request('reshuffle_options', { dailyId });
}

// ---- picking --------------------------------------------------------
export async function chooseQuestion(dailyId, questionId) {
  await socket.request('choose_question', { dailyId, questionId });
}

// ---- sending (optimistic) ------------------------------------------
/**
 * Shows the message at once as "sending", then asks the server. The id is made on the
 * phone, so if we have to retry, the server recognises it and never saves a duplicate.
 */
export async function sendNew(kind, body) {
  const server = store.getState().server;
  const today = server && server.today;
  if (!today) return null;

  const entry = { id: newId(), kind, body, dailyId: today.dailyId, createdAt: new Date().toISOString(), status: 'sending' };
  store.setState({ pending: [...store.getState().pending, entry] });
  await deliver(entry.id);
  return entry.id;
}

async function deliver(id) {
  const entry = store.getState().pending.find((p) => p.id === id);
  if (!entry) return;
  store.updatePending(id, { status: 'sending' });
  const type = entry.kind === 'answer' ? 'submit_answer' : 'send_message';
  try {
    await socket.request(type, { id: entry.id, dailyId: entry.dailyId, body: entry.body });
    // Confirmed. The server's own message arrives separately and prunePending removes this entry.
    store.updatePending(id, { status: 'sent' });
  } catch (err) {
    if (err.code === 'offline') {
      store.updatePending(id, { status: 'queued' }); // will be resent when we reconnect
    } else if (err.code === 'already_answered' || err.code === 'day_changed') {
      store.removePending(id); // the truth is arriving in a state update
      store.emit('send_rejected', err);
    } else {
      store.updatePending(id, { status: 'failed', error: err });
      store.emit('send_rejected', err);
    }
  }
}

export function retry(id) {
  return deliver(id);
}

/** After reconnecting, resend anything that was waiting for the connection. */
export function flushQueued() {
  for (const entry of store.getState().pending) {
    if (entry.status === 'queued' || entry.status === 'sending') deliver(entry.id);
  }
}
store.on('authenticated', flushQueued);

// ---- editing --------------------------------------------------------
/** Edits your own message: shows the new text at once, restores the old one if the server says no. */
export async function editMessage(id, body) {
  const state = store.getState();
  const today = state.server && state.server.today;
  const original = today && today.messages.find((m) => m.id === id);
  if (original) patchMessage(id, { body, editedAt: new Date().toISOString() });
  try {
    await socket.request('edit_message', { id, body });
  } catch (err) {
    if (original) patchMessage(id, { body: original.body, editedAt: original.editedAt });
    throw err;
  }
}

function patchMessage(id, patch) {
  const state = store.getState();
  const today = state.server && state.server.today;
  if (!today) return;
  const messages = today.messages.map((m) => (m.id === id ? { ...m, ...patch } : m));
  store.setState({ server: { ...state.server, today: { ...today, messages } } });
}
