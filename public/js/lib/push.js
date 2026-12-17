/**
 * public/js/lib/push.js
 * Purpose:  The phone's side of push notifications: is this phone able to get them, ask
 *           permission, subscribe (and tell the server), switch them off, change which kinds
 *           you want, and re-send the subscription each time the app opens.
 * Used by:  main.js, components/pushPrompt.js, components/notificationSettings.js, screens/settings.js
 * Depends:  socket.js, config.js, lib/storage.js
 *
 * THE iPHONE RULES (this is why the code looks the way it does)
 *   - Web push works only in the app added to the Home Screen (iOS 16.4+). In a normal Safari
 *     tab the push API does not exist at all, so support() says 'needs_install' there.
 *   - The permission question can only be asked from a tap, and the call to
 *     Notification.requestPermission() must come BEFORE any other `await` in that tap.
 *     That is why enable() asks first and does everything else after.
 *
 * Protocol: docs/PUSH.md and docs/PROTOCOL.md (get_push_config, subscribe_push, ...).
 */

import * as socket from '../socket.js';
import { STORAGE_KEYS } from '../config.js';
import { readText, writeText, remove } from './storage.js';

const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
const isIos = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}

/**
 * 'ok'            this browser can get notifications
 * 'needs_install' iPhone/iPad in a Safari tab: add it to the Home Screen first
 * 'unsupported'   nothing we can do here
 */
export function support() {
  if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) return 'ok';
  if (isIos && !isStandalone()) return 'needs_install';
  return 'unsupported';
}

/** 'default' (not asked yet) | 'granted' | 'denied' | 'unsupported' */
export function permission() {
  return 'Notification' in window ? Notification.permission : 'unsupported';
}

// ---- service worker --------------------------------------------------------------------
/** Registers /sw.js. Called once at start-up. Never throws (the app works fine without it). */
export function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('/sw.js').catch((err) => console.error('service worker failed:', err && err.message));
}

function withTimeout(promise, ms, code) {
  return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject({ code, message: 'Timed out.' }), ms))]);
}

const registration = () => withTimeout(navigator.serviceWorker.ready, 8000, 'timeout');

function keyBytes(base64url) {
  const padded = base64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (base64url.length % 4)) % 4);
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

function sameKey(subscription, publicKey) {
  const current = subscription.options && subscription.options.applicationServerKey;
  if (!current) return true; // can't tell; keep it
  const a = new Uint8Array(current);
  const b = keyBytes(publicKey);
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

// ---- talking to the server ----------------------------------------------------------------
/** { enabled, publicKey, prefs, subscriptions } */
export async function getConfig() {
  return (await socket.request('get_push_config')).payload;
}

/** Switches one kind on or off. Resolves with all current settings. */
export async function setPref(name, value) {
  return (await socket.request('update_notification_prefs', { [name]: value })).payload.prefs;
}

/** Sends a test notification to all of this person's phones. Resolves { ok, sent, failed, ... }. */
export async function sendTest() {
  return (await socket.request('send_test_push')).payload;
}

// ---- turning on / off -----------------------------------------------------------------------
export const hasOptedOut = () => readText(STORAGE_KEYS.PUSH_OPTOUT) === '1';

async function subscribeAndSave() {
  const config = await getConfig();
  if (!config.enabled) throw { code: 'push_unavailable', message: 'Notifications are not set up on the server yet.' };
  const reg = await registration();
  let subscription = await reg.pushManager.getSubscription();
  if (subscription && !sameKey(subscription, config.publicKey)) {
    await subscription.unsubscribe(); // the server's key changed: the old subscription can never work
    subscription = null;
  }
  if (!subscription) {
    subscription = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(config.publicKey) });
  }
  await socket.request('subscribe_push', { subscription: subscription.toJSON(), userAgent: ua.slice(0, 200) });
}

/**
 * Asks permission (if needed), subscribes, and tells the server.
 * MUST be called straight from a tap handler (see the iPhone rules above).
 * Rejects with { code: 'push_unsupported' | 'push_denied' | 'push_unavailable' | ... }.
 */
export async function enable() {
  if (support() !== 'ok') throw { code: 'push_unsupported', message: 'This phone cannot get notifications here.' };
  let result = Notification.permission;
  if (result === 'default') result = await Notification.requestPermission(); // first await, on purpose
  if (result !== 'granted') throw { code: 'push_denied', message: 'Notifications are blocked.' };
  remove(STORAGE_KEYS.PUSH_OPTOUT);
  await subscribeAndSave();
}

/** Turns notifications off for THIS phone (other phones of yours keep theirs). */
export async function disable() {
  writeText(STORAGE_KEYS.PUSH_OPTOUT, '1'); // so the app doesn't quietly turn them back on at next start
  if (support() !== 'ok') return;
  const reg = await registration();
  const subscription = await reg.pushManager.getSubscription();
  if (!subscription) return;
  try {
    await socket.request('unsubscribe_push', { endpoint: subscription.endpoint });
  } finally {
    await subscription.unsubscribe();
  }
}

/** Tells the server to stop notifying this phone (used when logging out). Never throws. */
export async function forgetThisPhone() {
  try {
    if (support() !== 'ok') return;
    const reg = await withTimeout(navigator.serviceWorker.ready, 2000, 'timeout');
    const subscription = await reg.pushManager.getSubscription();
    if (subscription) await withTimeout(socket.request('unsubscribe_push', { endpoint: subscription.endpoint }), 3000, 'timeout');
  } catch {
    // logging out must never get stuck on this
  }
}

/**
 * Runs every time the app signs in. If notifications were allowed on this phone before,
 * quietly re-sends the subscription (this keeps the server's copy fresh, and fixes it if the
 * browser handed out a new address). Does nothing if the person turned them off.
 */
export async function refreshSubscription() {
  try {
    if (support() !== 'ok' || permission() !== 'granted' || hasOptedOut()) return;
    await subscribeAndSave();
  } catch (err) {
    console.error('push refresh failed:', err && (err.message || err.code));
  }
}

/**
 * Everything the Settings screen needs to draw itself.
 * { support, permission, config, subscribed }   (`subscribed` = this phone is signed up, on the server too)
 */
export async function getStatus() {
  const config = await getConfig();
  const sup = support();
  let subscribed = false;
  if (sup === 'ok' && permission() === 'granted' && !hasOptedOut()) {
    try {
      const reg = await registration();
      subscribed = Boolean(await reg.pushManager.getSubscription()) && config.subscriptions > 0;
    } catch {
      subscribed = false;
    }
  }
  return { support: sup, permission: permission(), config, subscribed };
}
