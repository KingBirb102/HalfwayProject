/**
 * server/services/push.js
 * Purpose:  Everything about push notifications that is NOT encryption: who is subscribed,
 *           what each person wants to hear about, which notifications to send and when, and
 *           the actual delivery (with retries and clean-up of dead phones).
 * Used by:  ws handlers (subscribe, prefs, test), the game handlers (choose/answer/chat),
 *           hub.js (flush after each message, the time-based sweep from the alarm).
 * Depends:  db.js, config.js, lib/webpush.js, services/time.js
 *
 * THE TWO KINDS OF NOTIFICATION (each can be switched off per person in notification_prefs)
 *   partner_message   your partner picked today's question, answered it, or sent a chat message.
 *                     Event-based, to the partner only, every single time -- no quiet hours, no
 *                     "only once". A new one replaces an older one still on screen.
 *   reminder          you have not finished (answered) today's question yet. Time-based, from the
 *                     Hub's alarm, at up to three points in your day (see sweepCouple below).
 *                     Nothing about quiet hours here: the three times are themselves chosen to be
 *                     reasonable hours, and they can each fire independently, same day.
 *
 * PRIVACY: a push passes through Apple's / Google's servers (encrypted, but they see that it
 * exists and when). We never put a question, answer or message in it, only "Lynn answered".
 *
 * HOW SENDING WORKS (and why there is an "outbox")
 *   Game code calls notifyXxx(...), which only WRITES A NOTE into an in-memory outbox (fast,
 *   synchronous, cannot fail the request). hub.js then calls flushPushOutbox() right after the
 *   phone's own reply has gone out, so a slow push service never slows the person who tapped.
 *   Time-based notifications come from sweepPushes(), which the Hub's alarm runs.
 *   "Have I already told them?" is answered by the push_log table (one row per person, kind and
 *   thing), so nothing is ever sent twice, even across Hub restarts.
 */

import {
  all, get, run, transaction, nowIso, newId,
} from '../db.js';
import { config } from '../config.js';
import { AppError } from '../lib/errors.js';
import { b64urlDecode, isValidPublicKey, sendWebPush } from '../lib/webpush.js';
import { localMinutesOfDay } from './time.js';

// ---------- Runtime settings (filled in by hub.js from Cloudflare variables/secrets) ----------

let runtime = {
  enabled: false, publicKey: null, privateKey: null, subject: null,
};
let transport = defaultTransport;
let connectedUsersSource = () => new Set();
const outbox = [];
const testCooldown = new Map();
const warned = new Set();

/**
 * Turns push on if all three settings are present and sane; otherwise leaves it off
 * (the rest of the app is unaffected). Returns a short reason when it stays off.
 */
export function configurePush({ publicKey, privateKey, subject } = {}) {
  runtime = {
    enabled: false, publicKey: null, privateKey: null, subject: null,
  };
  if (!publicKey || !privateKey || !subject) return { enabled: false, reason: 'VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT are not all set.' };
  if (!isValidPublicKey(publicKey)) return { enabled: false, reason: 'VAPID_PUBLIC_KEY is not a valid key.' };
  if (!/^(mailto:|https:\/\/)/.test(subject)) return { enabled: false, reason: 'VAPID_SUBJECT must start with mailto: or https://' };
  runtime = {
    enabled: true, publicKey, privateKey, subject,
  };
  return { enabled: true };
}

/** For tests: replace the function that actually talks to the push services. */
export function setPushTransport(fn) {
  transport = fn || defaultTransport;
}

/** hub.js tells us how to find "people who have the app open right now" (a Set of user ids). */
export function setConnectedUsersSource(fn) {
  connectedUsersSource = fn;
}

export function pushStatus() {
  return { enabled: runtime.enabled, publicKey: runtime.enabled ? runtime.publicKey : null };
}

function defaultTransport(subscription, payload, options) {
  return sendWebPush(subscription, payload, {
    ...options,
    vapid: { subject: runtime.subject, publicKey: runtime.publicKey, privateKey: runtime.privateKey },
    timeoutMs: config.PUSH_SEND_TIMEOUT_MS,
  });
}

function warnOnce(key, message) {
  if (warned.has(key)) return;
  warned.add(key);
  console.error(message);
}

// ---------- Subscriptions -----------------------------------------------------------------

function badRequest(message, field) {
  return new AppError('bad_request', message, { field });
}

/** Checks a subscription object from the phone (PushSubscription.toJSON()). Returns clean values or throws. */
export function cleanSubscription(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw badRequest('Missing subscription.', 'subscription');
  const { endpoint, keys } = raw;
  if (typeof endpoint !== 'string' || endpoint.length > 1000) throw badRequest('Bad notification address.', 'endpoint');
  let url;
  try {
    url = new URL(endpoint);
  } catch {
    throw badRequest('Bad notification address.', 'endpoint');
  }
  const host = url.hostname.toLowerCase();
  const knownService = config.PUSH_ENDPOINT_HOST_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
  if (url.protocol !== 'https:' || url.username || url.password || url.port || !knownService) {
    throw badRequest("That notification service isn't supported.", 'endpoint');
  }
  if (!keys || typeof keys !== 'object') throw badRequest('Missing subscription keys.', 'keys');
  try {
    const p256dh = b64urlDecode(keys.p256dh);
    const auth = b64urlDecode(keys.auth);
    if (p256dh.length !== 65 || p256dh[0] !== 0x04 || auth.length !== 16) throw new Error('wrong size');
  } catch {
    throw badRequest('Bad subscription keys.', 'keys');
  }
  return { endpoint: url.toString(), p256dh: keys.p256dh, auth: keys.auth };
}

/**
 * Saves (or refreshes) a phone's subscription. The same endpoint always means the same
 * install, so subscribing again just refreshes it, and if someone else signs in on that
 * phone it moves to them. A person keeps at most PUSH_MAX_SUBSCRIPTIONS_PER_USER; the oldest go first.
 */
export function saveSubscription(userId, cleaned, userAgent = null, now = new Date()) {
  const agent = typeof userAgent === 'string' ? userAgent.slice(0, 200) : null;
  transaction(() => {
    run(
      `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, user_agent, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (endpoint) DO UPDATE SET
         user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
         user_agent = excluded.user_agent, failure_count = 0`,
      newId(), userId, cleaned.endpoint, cleaned.p256dh, cleaned.auth, agent, nowIso(now),
    );
    run(
      `DELETE FROM push_subscriptions WHERE user_id = ? AND id NOT IN (
         SELECT id FROM push_subscriptions WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?
       )`,
      userId, userId, config.PUSH_MAX_SUBSCRIPTIONS_PER_USER,
    );
  });
  return countSubscriptions(userId);
}

/** Removes one of YOUR subscriptions. Returns true if something was removed. */
export function removeSubscription(userId, endpoint) {
  return Boolean(get('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ? RETURNING id', userId, endpoint));
}

export function countSubscriptions(userId) {
  return get('SELECT count(*) AS n FROM push_subscriptions WHERE user_id = ?', userId).n;
}

function listSubscriptions(userId) {
  return all('SELECT id, endpoint, p256dh, auth, failure_count, last_success_at FROM push_subscriptions WHERE user_id = ?', userId);
}

// ---------- Preferences -------------------------------------------------------------------

const PREF_COLUMNS = {
  partnerMessage: 'partner_message',
  reminder: 'reminder',
};
const KIND_TO_PREF = {
  partner_message: 'partnerMessage',
  reminder: 'reminder',
};

export const PREF_NAMES = Object.keys(PREF_COLUMNS);

/** { newQuestion, questionChosen, ... } as true/false; everything is on until switched off. */
export function getPrefs(userId) {
  const row = get('SELECT * FROM notification_prefs WHERE user_id = ?', userId);
  const prefs = {};
  for (const [name, column] of Object.entries(PREF_COLUMNS)) prefs[name] = row ? row[column] === 1 : true;
  return prefs;
}

/** `changes` is an object of known names to booleans. Unknown names are an error. */
export function setPrefs(userId, changes, now = new Date()) {
  const entries = Object.entries(changes);
  if (entries.length === 0) throw badRequest('Nothing to change.');
  for (const [name, value] of entries) {
    if (!PREF_COLUMNS[name]) throw badRequest(`Unknown setting "${name}".`, name);
    if (typeof value !== 'boolean') throw badRequest('Settings must be on or off.', name);
  }
  const merged = { ...getPrefs(userId), ...changes };
  const columns = Object.values(PREF_COLUMNS);
  const values = Object.keys(PREF_COLUMNS).map((name) => (merged[name] ? 1 : 0));
  run(
    `INSERT INTO notification_prefs (user_id, ${columns.join(', ')}, updated_at)
     VALUES (?, ${columns.map(() => '?').join(', ')}, ?)
     ON CONFLICT (user_id) DO UPDATE SET ${columns.map((c) => `${c} = excluded.${c}`).join(', ')}, updated_at = excluded.updated_at`,
    userId, ...values, nowIso(now),
  );
  return merged;
}

function wants(userId, kind) {
  return getPrefs(userId)[KIND_TO_PREF[kind]];
}

// ---------- Deciding what to say ------------------------------------------------------------

function message(kind, { partnerName, action, revealed }) {
  const who = partnerName || 'Your partner';
  switch (kind) {
    case 'partner_message':
      if (action === 'chosen') return `${who} picked today's question.`;
      if (action === 'answered') return revealed ? `${who} answered. Your answers are revealed!` : `${who} answered. Your turn.`;
      return `${who} sent you a message.`;
    case 'reminder': return "You haven't answered today's question yet.";
    case 'test': return 'Notifications are working on this phone.';
    default: return 'Something new is waiting.';
  }
}

/** What the service worker receives. NEVER add question, answer or message text here. */
function buildPayload(kind, details, now) {
  return {
    title: config.APP_NAME,
    body: message(kind, details),
    kind,
    tag: kind === 'partner_message' ? 'halfway-chat' : `halfway-${kind}`, // same tag = replaces the one on screen
    url: '/',
    ts: now.getTime(),
  };
}

const URGENCY = { partner_message: 'high', reminder: 'low', test: 'high' };

/** "Have we dealt with this one yet?" Claims it in one statement; true only for the first caller. */
function claim(userId, kind, ref, now) {
  return Boolean(get(
    'INSERT INTO push_log (user_id, kind, ref, created_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING user_id',
    userId, kind, ref, nowIso(now),
  ));
}

function queue(userId, kind, payload) {
  outbox.push({ userId, kind, payload, urgency: URGENCY[kind] || 'normal', topic: kind });
}

function partnersOf(coupleId, actorUserId) {
  return all('SELECT id, display_name FROM users WHERE couple_id = ? AND id <> ?', coupleId, actorUserId);
}

function actorName(userId) {
  const row = get('SELECT display_name FROM users WHERE id = ?', userId);
  return row ? row.display_name : null;
}

// ---------- Event-based notification (called by the game handlers) --------------------------
// Only queues a note; nothing here waits, throws, or touches the network. Always sent (no
// quiet hours, no "only once"): a pick, an answer and a chat message are each their own moment.

/**
 * @param {{coupleId, actorUserId, dailyId, action: 'chosen'|'answered'|'message', revealed?: boolean}} args
 *   `action` only changes the wording; `revealed` only applies to 'answered' (the partner had
 *   already answered too, so both can now read each other's answers).
 */
export function notifyPartner({
  coupleId, actorUserId, action, revealed = false,
}, now = new Date()) {
  if (!runtime.enabled) return;
  try {
    const name = actorName(actorUserId);
    for (const partner of partnersOf(coupleId, actorUserId)) {
      if (countSubscriptions(partner.id) === 0 || !wants(partner.id, 'partner_message')) continue;
      queue(partner.id, 'partner_message', buildPayload('partner_message', { partnerName: name, action, revealed }, now));
    }
  } catch (err) {
    console.error('[push] could not queue partner_message:', err.message);
  }
}

// ---------- Time-based notifications (called from the Hub's alarm) --------------------------

/** Couples where at least one person has a subscribed phone. The alarm keeps their day current. */
export function couplesWithSubscribers() {
  return all(
    `SELECT DISTINCT u.couple_id AS couple_id FROM push_subscriptions s JOIN users u ON u.id = s.user_id`,
  ).map((r) => r.couple_id);
}

export function hasAnySubscribers() {
  return Boolean(get('SELECT 1 AS yes FROM push_subscriptions LIMIT 1'));
}

// The reminder's three trigger points, as minutes since local midnight.
const REMINDER_FIXED_TIMES = [
  { ref: '1600', minutes: 16 * 60 }, // 4:00pm
  { ref: '2045', minutes: 20 * 60 + 45 }, // 8:45pm
];
/** True if `minutes` (local minutes since midnight) falls within 30 minutes of a fixed reminder time. */
function nearAFixedReminderTime(minutes) {
  return REMINDER_FIXED_TIMES.some(({ minutes: at }) => Math.abs(minutes - at) < config.PUSH_REMINDER_FIXED_EXCLUDE_MIN);
}

/**
 * Looks at one couple's latest day and queues whatever reminder is due. Three independent
 * triggers, each its own push_log ref so each can fire at most once per day, and firing one
 * doesn't stop another later the same day:
 *   1. it is 4:00pm (or later) your local time and you have not answered
 *   2. it is 8:45pm (or later) your local time and you have not answered
 *   3. your partner answered 3+ hours ago, you have not, and we are NOT within 30 minutes of
 *      either fixed time above (those cover that window on their own)
 * Safe to call as often as you like: push_log stops repeats.
 */
export function sweepCouple(coupleId, now = new Date()) {
  const members = all('SELECT id, display_name, timezone FROM users WHERE couple_id = ?', coupleId);
  if (members.length < config.MAX_COUPLE_MEMBERS) return 0;
  const daily = get('SELECT * FROM daily_questions WHERE couple_id = ? ORDER BY day_key DESC LIMIT 1', coupleId);
  if (!daily || !daily.chosen_question_id) return 0;
  const before = outbox.length;

  const answers = all(
    `SELECT user_id, created_at FROM messages WHERE daily_question_id = ? AND kind = 'answer' AND deleted_at IS NULL`,
    daily.id,
  );
  const answeredIds = new Set(answers.map((a) => a.user_id));

  for (const member of members) {
    if (answeredIds.has(member.id)) continue; // already finished today's question: nothing to remind them about
    if (countSubscriptions(member.id) === 0 || !wants(member.id, 'reminder')) continue;
    const minutes = localMinutesOfDay(member.timezone, now);

    for (const { ref, minutes: at } of REMINDER_FIXED_TIMES) {
      if (minutes >= at && claim(member.id, 'reminder', `${daily.id}:${ref}`, now)) {
        queue(member.id, 'reminder', buildPayload('reminder', {}, now));
      }
    }

    const partnerAnswer = answers.find((a) => a.user_id !== member.id);
    if (partnerAnswer) {
      const sinceMs = now.getTime() - new Date(partnerAnswer.created_at).getTime();
      if (sinceMs >= config.PUSH_REMINDER_AFTER_MS && !nearAFixedReminderTime(minutes)
        && claim(member.id, 'reminder', `${daily.id}:partner3h`, now)) {
        queue(member.id, 'reminder', buildPayload('reminder', {}, now));
      }
    }
  }
  return outbox.length - before;
}

/** The whole time-based pass over every couple that has a subscribed phone. Also tidies old log rows. */
export function sweepPushes(now = new Date()) {
  if (!runtime.enabled) return 0;
  let queued = 0;
  for (const coupleId of couplesWithSubscribers()) {
    try {
      queued += sweepCouple(coupleId, now);
    } catch (err) {
      console.error('[push] sweep failed:', err.message);
    }
  }
  const cutoff = new Date(now.getTime() - config.PUSH_LOG_KEEP_DAYS * 24 * 3600 * 1000);
  run('DELETE FROM push_log WHERE created_at < ?', nowIso(cutoff));
  return queued;
}

// ---------- Delivery -------------------------------------------------------------------------

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function sendWithRetry(subscription, payload, options) {
  let result = await transport(subscription, payload, options);
  const retryable = !result.ok && !result.gone && (result.status === 0 || result.status >= 500 || result.status === 429);
  if (retryable) {
    const wait = result.retryAfterSeconds ? Math.min(result.retryAfterSeconds * 1000, 5000) : config.PUSH_RETRY_DELAY_MS;
    await sleep(wait);
    result = await transport(subscription, payload, options);
  }
  return result;
}

function recordResult(subscription, result, now) {
  if (result.ok) {
    const recent = subscription.last_success_at && now.getTime() - new Date(subscription.last_success_at).getTime() < 24 * 3600 * 1000;
    // Keep database writes down: only note a success if it changes something.
    if (subscription.failure_count > 0 || !recent) {
      run('UPDATE push_subscriptions SET last_success_at = ?, failure_count = 0 WHERE id = ?', nowIso(now), subscription.id);
    }
    return 'sent';
  }
  if (result.gone) {
    run('DELETE FROM push_subscriptions WHERE id = ?', subscription.id);
    return 'removed';
  }
  if (result.status === 401 || result.status === 403) {
    warnOnce(`auth-${result.status}`, `[push] the push service refused our credentials (HTTP ${result.status}). Check VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT.`);
  }
  const failures = subscription.failure_count + 1;
  if (failures >= config.PUSH_MAX_FAILURES) {
    run('DELETE FROM push_subscriptions WHERE id = ?', subscription.id);
    return 'removed';
  }
  run('UPDATE push_subscriptions SET failure_count = ? WHERE id = ?', failures, subscription.id);
  return 'failed';
}

/** Sends one notification to every phone a person has subscribed. Never throws. */
async function deliverToUser(userId, { payload, urgency, topic }, { force = false, now = new Date() } = {}) {
  const tally = {
    sent: 0, failed: 0, removed: 0, skipped: 0,
  };
  try {
    if (!force && config.PUSH_SKIP_IF_CONNECTED && connectedUsersSource().has(userId)) {
      tally.skipped = 1;
      return tally;
    }
    const subscriptions = listSubscriptions(userId);
    const outcomes = await Promise.allSettled(subscriptions.map(async (subscription) => {
      const result = await sendWithRetry(subscription, payload, { ttl: config.PUSH_TTL_SECONDS, urgency, topic });
      return recordResult(subscription, result, now);
    }));
    for (const outcome of outcomes) {
      if (outcome.status === 'fulfilled') tally[outcome.value] += 1;
      else {
        tally.failed += 1;
        console.error('[push] delivery error:', outcome.reason && outcome.reason.message);
      }
    }
  } catch (err) {
    console.error('[push] deliver failed:', err.message);
  }
  return tally;
}

/** Sends everything waiting in the outbox. hub.js calls this after each message and each alarm. Never throws. */
export async function flushPushOutbox(now = new Date()) {
  if (outbox.length === 0) return 0;
  const batch = outbox.splice(0, outbox.length);
  await Promise.allSettled(batch.map((item) => deliverToUser(item.userId, item, { now })));
  return batch.length;
}

/** For tests and diagnostics. */
export function pendingPushCount() {
  return outbox.length;
}

export function clearPushOutbox() {
  outbox.length = 0;
}

/**
 * "Send me a test notification": goes straight to ALL of YOUR phones, ignoring your settings,
 * and tells you how it went. One per 30 seconds per person.
 */
export async function sendTestPush(userId, now = new Date()) {
  if (!runtime.enabled) throw new AppError('push_unavailable', 'Notifications are not set up on the server yet.');
  const last = testCooldown.get(userId) || 0;
  if (now.getTime() - last < config.PUSH_TEST_COOLDOWN_MS) {
    throw new AppError('rate_limited', 'Give it a few seconds before sending another test.');
  }
  if (countSubscriptions(userId) === 0) throw new AppError('not_subscribed', 'This phone is not signed up for notifications yet.');
  testCooldown.set(userId, now.getTime());
  return deliverToUser(userId, {
    payload: buildPayload('test', {}, now), urgency: 'high', topic: 'test',
  }, { force: true, now });
}

/** Counts only (for /admin/status). */
export function pushCounts() {
  return {
    enabled: runtime.enabled,
    subscriptions: get('SELECT count(*) AS n FROM push_subscriptions').n,
    subscribedPeople: get('SELECT count(DISTINCT user_id) AS n FROM push_subscriptions').n,
  };
}
