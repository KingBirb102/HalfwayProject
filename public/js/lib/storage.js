/**
 * public/js/lib/storage.js
 * Purpose:  localStorage that never crashes. On iPhone, localStorage can throw or come
 *           back empty (private browsing, cleared site data), so every access is wrapped
 *           in try/catch, with an in-memory fallback so the app still works that session.
 * Used by:  socket.js, onboarding, composer drafts.
 * Depends:  nothing.
 */

const memory = new Map();

export function readText(key) {
  try {
    const value = window.localStorage.getItem(key);
    return value === null ? memory.get(key) ?? null : value;
  } catch {
    return memory.get(key) ?? null;
  }
}

export function writeText(key, value) {
  memory.set(key, value);
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage blocked or full: the in-memory copy still works until the page closes.
  }
}

export function remove(key) {
  memory.delete(key);
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export function readJson(key, fallback = null) {
  const text = readText(key);
  if (text === null) return fallback;
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

export function writeJson(key, value) {
  writeText(key, JSON.stringify(value));
}
