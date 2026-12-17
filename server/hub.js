/**
 * server/hub.js
 * Purpose:  THE HUB. A Cloudflare "Durable Object": one small always-addressable program
 *           that is the whole back end. It owns:
 *             - the database (SQLite stored inside it, so no separate database service),
 *             - every open WebSocket from the two phones,
 *             - the once-a-minute "is it a new day?" alarm.
 *           There is exactly ONE Hub for the whole app (worker.js always asks for the one
 *           named "hub"). For one couple that is all we need, and it keeps everything simple:
 *           anything that happens in the app happens one step at a time.
 * Used by:  server/worker.js
 * Depends:  db.js, migrate.js, ws/*, services/*, lib/limiters.js, status.js
 *
 * HIBERNATION (important to understand)
 *   When the phones are idle, Cloudflare unloads the Hub from memory but keeps their
 *   WebSockets connected. A message wakes the Hub: the constructor below runs again, then
 *   webSocketMessage() runs. So the constructor must be cheap, and anything that has to be
 *   remembered must live in the database or a socket's attachment, not in a variable.
 */

import { DurableObject } from 'cloudflare:workers';
import { config } from './config.js';
import { status } from './status.js';
import { bindDatabase, all, get, run, transaction } from './db.js';
import { runMigrations, getMeta, setMeta } from './migrate.js';
import { seedQuestions } from './services/questions.js';
import { setDayCreatedHook } from './services/daily.js';
import { loadLimiterState, takeLimiterStateIfChanged } from './lib/limiters.js';
import { handleRawMessage } from './ws/router.js';
import { setSocketSource, allSockets, connectedCoupleIds, userOf } from './ws/registry.js';
import { broadcastState } from './ws/broadcast.js';
import { checkRollover } from './ws/rollover.js';
import {
  configurePush, setConnectedUsersSource, sweepCouple, sweepPushes, flushPushOutbox,
  couplesWithSubscribers, hasAnySubscribers, pushStatus, pushCounts,
} from './services/push.js';

const LIMITERS_KEY = 'limiters';

export class Hub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);

    // 1. Give our database code the SQLite that lives inside this Hub.
    bindDatabase({
      exec: (sqlText, ...params) => ctx.storage.sql.exec(sqlText, ...params),
      transaction: (fn) => ctx.storage.transactionSync(fn),
    });

    // 2. Tell the websocket code how to list open sockets, and what to do on a new day.
    setSocketSource(() => ctx.getWebSockets());
    setDayCreatedHook((coupleId) => {
      broadcastState(coupleId, 'day_rolled');
      sweepCouple(coupleId); // a new day: queue the "new question" push (held back during quiet hours)
    });

    // 2b. Push notifications switch on only if the three VAPID settings exist (docs/PUSH.md).
    //     Without them the app works exactly as before and just never sends a push.
    const pushSetup = configurePush({
      publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.VAPID_SUBJECT,
    });
    if (!pushSetup.enabled) console.log(`[hub] push notifications are off: ${pushSetup.reason}`);
    setConnectedUsersSource(() => new Set(allSockets().map((ws) => userOf(ws)).filter(Boolean).map((u) => u.id)));

    // 3. Cloudflare answers the phone's plain-text "ping" with "pong" by itself, WITHOUT
    //    waking this code. That keeps the heartbeat free and lets the Hub sleep.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));

    // 4. Get the database ready. If this fails we stay up but report the problem
    //    (visible at /healthz and in the logs) instead of crashing in a loop.
    try {
      runMigrations();
      seedQuestions();
      loadLimiterState(getMeta(LIMITERS_KEY));
      status.ready = true;
      status.startupError = null;
    } catch (err) {
      status.ready = false;
      status.startupError = err.message;
      console.error('[hub] STARTUP FAILED:', err.message);
    }
  }

  // ---- A phone connects -----------------------------------------------
  /** worker.js forwards WebSocket upgrade requests here. `x-client-ip` is set by worker.js. */
  async fetch(request) {
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    // acceptWebSocket (not server.accept) is what enables hibernation.
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({
      sid: crypto.randomUUID(),
      ip: request.headers.get('x-client-ip') || 'unknown',
      user: null,
    });

    await this.scheduleAlarmIfNeeded();
    return new Response(null, { status: 101, webSocket: client });
  }

  // ---- Cloudflare calls these for every socket event ----------------------
  async webSocketMessage(ws, message) {
    if (typeof message !== 'string') return; // we only speak JSON text
    if (message.length > config.MAX_WS_PAYLOAD_BYTES) {
      ws.close(1009, 'Message too big');
      return;
    }
    await handleRawMessage(ws, message);
    this.saveLimitersIfChanged();
    // The phone already has its reply. Only now do we talk to Apple/Google (slow), so
    // nobody waits on a push service.
    await flushPushOutbox();
    await this.scheduleAlarmIfNeeded(); // e.g. someone just subscribed: make sure the alarm will run
  }

  async webSocketClose(ws, code) {
    // Reserved codes (1005/1006) can't be sent back; 1000 is a normal goodbye.
    const safeCode = code && code !== 1005 && code !== 1006 && code !== 1015 ? code : 1000;
    try {
      ws.close(safeCode, 'closing');
    } catch {
      // already closed
    }
  }

  async webSocketError(ws, error) {
    console.error('[ws] socket error:', error && error.message);
  }

  // ---- The alarm ---------------------------------------------------------------
  /**
   * One alarm does two jobs: "is it a new day?" and "is any push notification due?".
   * It repeats about every minute while a phone is connected, and every few minutes
   * (config.PUSH_SWEEP_MS) while nobody is connected but someone has notifications on.
   * With neither, it stops, and costs nothing.
   */
  nextAlarmDelayMs() {
    if (allSockets().length > 0) return config.ROLLOVER_CHECK_MS;
    if (pushStatus().enabled && hasAnySubscribers()) return config.PUSH_SWEEP_MS;
    return null;
  }

  /** Makes sure an alarm is waiting (and not later than it should be). */
  async scheduleAlarmIfNeeded() {
    const delay = this.nextAlarmDelayMs();
    if (delay === null) return;
    const existing = await this.ctx.storage.getAlarm();
    if (existing === null || existing > Date.now() + delay) await this.ctx.storage.setAlarm(Date.now() + delay);
  }

  /** Cloudflare calls this when the alarm time arrives. */
  async alarm() {
    const subscribed = pushStatus().enabled ? couplesWithSubscribers() : [];
    checkRollover(new Date(), subscribed); // new day rows (connected couples, and subscribed ones)
    if (pushStatus().enabled) {
      await Promise.resolve(); // let the new-day hooks finish first
      sweepPushes(); // reminders, and any "new question" that was waiting for quiet hours to end
      await flushPushOutbox();
    }
    const delay = this.nextAlarmDelayMs();
    if (delay !== null) await this.ctx.storage.setAlarm(Date.now() + delay);
  }

  // ---- Saving the rate-limit lockouts --------------------------------------
  saveLimitersIfChanged() {
    const json = takeLimiterStateIfChanged();
    if (json !== null) setMeta(LIMITERS_KEY, json);
  }

  // ---- Methods worker.js can call directly (Cloudflare "RPC") ---------------
  /** For /healthz. Pass checkDb=true to also run a tiny database query. */
  health(checkDb = false) {
    const body = { ok: true, ready: status.ready, startupError: status.startupError };
    if (checkDb) {
      try {
        get('SELECT 1 AS one');
        body.db = 'up';
      } catch {
        body.db = 'down';
      }
    }
    return body;
  }

  /** For /admin/status: counts only, never any message text, codes or names. */
  adminStatus() {
    const count = (table) => get(`SELECT count(*) AS n FROM ${table}`).n;
    return {
      couples: count('couples'),
      users: count('users'),
      days: count('daily_questions'),
      messages: count('messages'),
      questions: count('questions'),
      migrations: all('SELECT id FROM schema_migrations ORDER BY id').map((r) => r.id),
      push: pushCounts(),
      openSockets: allSockets().length,
      connectedCouples: connectedCoupleIds().size,
    };
  }

  /**
   * For /admin/reset: deletes every couple, person, day and message. The question bank
   * is kept. Phones that were signed in find out on their next connection and go back to
   * the welcome screen.
   */
  adminReset() {
    transaction(() => {
      run('DELETE FROM push_log');
      run('DELETE FROM push_subscriptions');
      run('DELETE FROM notification_prefs');
      run('DELETE FROM messages');
      run('DELETE FROM daily_questions');
      run('DELETE FROM users');
      run('DELETE FROM couples');
      run('DELETE FROM meta WHERE key = ?', LIMITERS_KEY);
    });
    loadLimiterState(null);
    for (const ws of allSockets()) {
      try {
        ws.close(4000, 'reset');
      } catch {
        // already closed
      }
    }
    return { reset: true };
  }
}
