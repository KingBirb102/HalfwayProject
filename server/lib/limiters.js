/**
 * server/lib/limiters.js
 * Purpose:  Rate limiting. Two kinds:
 *             - createRateLimiter: "at most N events per window" (messages per socket)
 *             - createAttemptLimiter: "too many FAILURES => temporary lockout" (join/recover)
 * Used by:  ws/router.js, the ws handlers, hub.js
 * Depends:  server/config.js
 *
 * IMPORTANT (Cloudflare): the Hub "hibernates" (is unloaded from memory) whenever it is
 * idle for a few seconds. Anything kept only in memory is forgotten at that moment. For
 * the per-socket message limiter that is fine (its window is 10 seconds). But a LOCKOUT
 * that lasts 15 minutes must survive, or someone could just wait for the Hub to go to
 * sleep to clear it. So the attempt limiters can export their state; hub.js saves it to
 * the database after changes and loads it again at start-up.
 */

import { config } from '../config.js';

/** Sliding-window limiter for a single owner (e.g. one socket). */
export function createRateLimiter({ max, windowMs }) {
  const stamps = [];
  return {
    /** Returns true if this event is allowed, false if the limit is hit. */
    allow(now = Date.now()) {
      while (stamps.length && stamps[0] <= now - windowMs) stamps.shift();
      if (stamps.length >= max) return false;
      stamps.push(now);
      return true;
    },
  };
}

/**
 * Failure counter per key with a temporary lockout.
 * `onChange` (optional) is called whenever the stored state changes, so the caller knows
 * it should save it.
 */
export function createAttemptLimiter({ maxFailures, windowMs, lockoutMs }, onChange = () => {}) {
  const entries = new Map(); // key -> { fails: number[], lockedUntil: number }

  function getEntry(key) {
    if (!entries.has(key)) entries.set(key, { fails: [], lockedUntil: 0 });
    return entries.get(key);
  }

  return {
    /** @returns {{allowed: boolean, retryAfterMs: number}} */
    check(key, now = Date.now()) {
      const entry = entries.get(key);
      if (entry && entry.lockedUntil > now) {
        return { allowed: false, retryAfterMs: entry.lockedUntil - now };
      }
      return { allowed: true, retryAfterMs: 0 };
    },
    /** Records one failure; locks the key if it hit the limit. */
    fail(key, now = Date.now()) {
      const entry = getEntry(key);
      entry.fails = entry.fails.filter((t) => t > now - windowMs);
      entry.fails.push(now);
      if (entry.fails.length >= maxFailures) {
        entry.lockedUntil = now + lockoutMs;
        entry.fails = [];
      }
      onChange();
    },
    /** Forget a key (called after a success). */
    reset(key) {
      if (entries.delete(key)) onChange();
    },
    /** Drops stale entries so memory doesn't grow forever. */
    sweep(now = Date.now()) {
      for (const [key, entry] of entries) {
        const recent = entry.fails.some((t) => t > now - windowMs);
        if (!recent && entry.lockedUntil <= now) entries.delete(key);
      }
    },
    /** A plain-object copy of everything worth remembering (stale entries left out). */
    exportState(now = Date.now()) {
      this.sweep(now);
      return Object.fromEntries(entries);
    },
    /** Restores what exportState produced. */
    importState(saved) {
      entries.clear();
      if (!saved || typeof saved !== 'object') return;
      for (const [key, entry] of Object.entries(saved)) {
        if (entry && Array.isArray(entry.fails) && typeof entry.lockedUntil === 'number') {
          entries.set(key, { fails: entry.fails.filter((t) => typeof t === 'number'), lockedUntil: entry.lockedUntil });
        }
      }
    },
  };
}

// ---- The shared limiter instances -----------------------------------
let dirty = false;
const markDirty = () => {
  dirty = true;
};

export const limiters = {
  createByIp: createAttemptLimiter(config.CREATE_LIMIT, markDirty),
  joinByIp: createAttemptLimiter(config.JOIN_LIMIT, markDirty),
  recoverByIp: createAttemptLimiter(config.RECOVER_IP_LIMIT, markDirty),
  recoverByCode: createAttemptLimiter(config.RECOVER_CODE_LIMIT, markDirty),
  authByIp: createAttemptLimiter(config.AUTH_LIMIT, markDirty),
};

/** Loads saved state (the JSON text from the database, or null) into the shared limiters. */
export function loadLimiterState(json) {
  let saved = {};
  try {
    saved = json ? JSON.parse(json) : {};
  } catch {
    saved = {}; // a damaged save is not worth crashing over
  }
  for (const [name, limiter] of Object.entries(limiters)) limiter.importState(saved[name]);
  dirty = false;
}

/** If anything changed since the last save, returns the JSON text to save; otherwise null. */
export function takeLimiterStateIfChanged(now = Date.now()) {
  if (!dirty) return null;
  dirty = false;
  return JSON.stringify(Object.fromEntries(Object.entries(limiters).map(([name, l]) => [name, l.exportState(now)])));
}
