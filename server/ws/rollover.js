/**
 * server/ws/rollover.js
 * Purpose:  "Is it a new day for anyone who is connected right now?"
 * Used by:  hub.js (runs it from an alarm about once a minute while someone is connected)
 * Depends:  services/daily.js (ensureToday), registry.js
 *
 * If a couple's day has changed, ensureToday() creates the new day row, which triggers the
 * "day_rolled" broadcast through the hook set in hub.js. If nothing changed it only does
 * a couple of tiny local reads. (The old Postgres version kept an in-memory cache so it
 * wouldn't wake a remote database every minute; with the database inside the Hub that
 * trick is no longer needed.)
 */

import { ensureToday } from '../services/daily.js';
import { connectedCoupleIds } from './registry.js';

/**
 * `alsoCoupleIds` lets the Hub keep days current for couples who are NOT connected but have
 * subscribed phones, so "new question" pushes can go out at the right moment (see services/push.js).
 */
export function checkRollover(now = new Date(), alsoCoupleIds = []) {
  for (const coupleId of new Set([...connectedCoupleIds(), ...alsoCoupleIds])) {
    try {
      ensureToday(coupleId, now);
    } catch (err) {
      console.error('[rollover] check failed:', err.message);
    }
  }
}
