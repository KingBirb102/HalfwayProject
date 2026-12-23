/**
 * public/js/main.js
 * Purpose:  The app's entry point. Builds the page shell, starts the connection, and
 *           decides which screen to show based on the store:
 *             - still connecting for the first time  -> splash
 *             - server asleep / starting             -> "waking the server up" screen
 *             - not signed in                        -> onboarding ("/welcome")
 *             - signed in                            -> the tabs: Today ("/"), Messages ("/history"), Settings ("/settings")
 *           Also shows the small "reconnecting" banner and handles "signed out elsewhere".
 * Used by:  index.html (as a module)
 * Depends:  everything else in public/js.
 */

import { h } from './lib/dom.js';
import { trackViewport } from './lib/viewport.js';
import { withViewTransition } from './lib/motion.js';
import { readJson, readText, writeText } from './lib/storage.js';
import { applyLook, syncThemeColour } from './lib/look.js';
import { STORAGE_KEYS } from './config.js';
import { copy, errorText } from './copy.js';
import * as store from './state.js';
import * as socket from './socket.js';
import { defineRoute, mountRouter, navigate, resolve, registerTab, currentRoute } from './router.js';
import { mountToastRoot, showToast } from './components/toast.js';
import { createSplash, createWakeScreen } from './screens/wake.js';
import { createInstallGuideScreen } from './screens/installGuide.js';
import { createOnboarding } from './screens/onboarding.js';
import { dismissInstallGuide, shouldShowInstallGuide } from './lib/install.js';
import { createToday } from './screens/today.js';
import { createHistory } from './screens/history.js';
import { createSettings } from './screens/settings.js';
import { registerServiceWorker, refreshSubscription } from './lib/push.js';
import { schedulePushPrompt } from './components/pushPrompt.js';

// ---- the page shell --------------------------------------------------
const app = document.getElementById('app');
const outlet = h('div', { class: 'outlet' });
const tabbar = h('nav', { class: 'tabbar', hidden: true, 'aria-label': copy.tabs.label });
const connPill = h('div', { class: 'conn-pill', role: 'status', 'aria-live': 'polite', hidden: true });
const overlay = h('div', { class: 'overlay', hidden: true });
app.append(outlet, tabbar, connPill, overlay);
mountToastRoot(document.body);
trackViewport();
applyLook(); // the saved look (new or classic) goes onto <html> before anything is drawn

// ---- routes ----------------------------------------------------------
defineRoute('/', () => createToday());
defineRoute('/history', () => createHistory());
defineRoute('/settings', () => createSettings());
defineRoute('/welcome', () => createOnboarding({ onDone: () => goToToday() }));
// The bottom tab bar, in order. The bar hides itself on /welcome (see router.js).
registerTab({ path: '/', label: copy.tabs.today, icon: 'candle' });
registerTab({ path: '/history', label: copy.tabs.messages, icon: 'letter' });
registerTab({ path: '/settings', label: copy.tabs.settings, icon: 'key' });
mountRouter({ outletEl: outlet, tabbarEl: tabbar });

/** Leaves onboarding and slides into the first question. */
async function goToToday() {
  await withViewTransition(() => navigate('/', { replace: true }));
  schedulePushPrompt(readyForPushPrompt); // the "turn on notifications?" sheet follows a moment later
}

/** True when the person is really looking at the Today screen (not in onboarding, not on another tab). */
function readyForPushPrompt() {
  const state = store.getState();
  const unfinishedSignUp = readJson(STORAGE_KEYS.ONBOARDING, null)?.accountCreated === true;
  return !overlayKind && state.auth === 'signed_in' && Boolean(state.server) && !state.onboardingActive && !unfinishedSignUp && currentRoute() === '/';
}

// ---- overlays (splash / waking / mobile-web install guide) -------------
let overlayKind = null;
let overlayEl = null;

function setOverlay(kind) {
  if (kind === overlayKind) return;
  if (overlayEl && typeof overlayEl.destroy === 'function') overlayEl.destroy();
  overlay.replaceChildren();
  overlayKind = kind;
  overlayEl = null;
  overlay.hidden = !kind;
  app.classList.toggle('has-overlay', Boolean(kind)); // startup.css hides the screen underneath
  if (!kind) return;
  if (kind === 'wake') overlayEl = createWakeScreen();
  else if (kind === 'install') {
    overlayEl = createInstallGuideScreen({
      onContinue: () => {
        dismissInstallGuide();
        onState(store.getState());
      },
    });
  } else overlayEl = createSplash();
  overlay.append(overlayEl);
}

// ---- deciding what to show ---------------------------------------------
let lastNotice = null;

function onState(state) {
  // 0. The look. The startup screens (signed out, the first steps, splash, waking, install guide) get
  //    their own palette and fonts (see css/startup.css). The main tabs keep the main look.
  const waking = state.connection === 'waking' && !state.server;
  const showInstall = !waking && shouldShowInstallGuide();
  const unfinishedSignUp = readJson(STORAGE_KEYS.ONBOARDING, null)?.accountCreated === true;
  const startup = state.auth !== 'signed_in' || state.onboardingActive === true || unfinishedSignUp || showInstall;
  app.classList.toggle('is-startup', startup);
  syncThemeColour(startup); // the browser's top bar matches the screen (see lib/look.js)

  // 1. Overlays. Waking wins; mobile-web install guide shows before entering the app; splash covers unknown auth.
  if (waking) setOverlay('wake');
  else if (showInstall) setOverlay('install');
  else if (state.auth === 'unknown') setOverlay('splash');
  else setOverlay(null);

  // 2. Reconnecting banner (only once we've been connected before).
  const offline = state.everConnected && state.connection !== 'online';
  connPill.hidden = !offline;
  if (offline) connPill.textContent = copy.conn.reconnecting;

  // 3. Which screen? Onboarding keeps control while it is running.
  if (state.auth === 'signed_out') {
    navigate('/welcome', { replace: true });
  } else if (state.auth === 'signed_in') {
    const resume = readJson(STORAGE_KEYS.ONBOARDING, null);
    const unfinished = resume && resume.accountCreated;
    if (!state.onboardingActive && unfinished) navigate('/welcome', { replace: true });
    // Only leave /welcome (or an unknown address). Never yank someone off the tab they chose.
    else if (!state.onboardingActive && currentRoute() === '/welcome') navigate('/', { replace: true });
  }

  // 3b. A brand-new account gets asked about notifications once, when it reaches Today.
  if (state.auth === 'signed_in' && state.server) schedulePushPrompt(readyForPushPrompt);

  // 3c. Tell this person once when their partner changes the question categories.
  tellAboutCategoryChange(state, unfinishedSignUp);

  // 4. One-off notices.
  if (state.notice && state.notice !== lastNotice) {
    lastNotice = state.notice;
    showToast(errorText({ code: state.notice }), { tone: 'warn' });
  }
}

/**
 * Your partner changed the categories in Settings: show a message once per change. It works the same
 * whether the app was open when it happened or this phone opens it later (the server keeps the waiting
 * change in the state until the day it starts), so nothing is missed.
 */
function tellAboutCategoryChange(state, unfinishedSignUp) {
  const next = state.server && state.server.categories && state.server.categories.next;
  if (state.auth !== 'signed_in' || state.onboardingActive || unfinishedSignUp) return;
  if (!next || next.byMe || !next.at) return;
  if (readText(STORAGE_KEYS.CATEGORIES_SEEN) === next.at) return;
  writeText(STORAGE_KEYS.CATEGORIES_SEEN, next.at);
  showToast(copy.categories.changedToast(next.byName || 'Your partner'), { tone: 'good' });
}

store.subscribe(onState);
store.on('server_error', (payload) => {
  if (payload && payload.code && payload.code !== 'server_starting') showToast(errorText(payload), { tone: 'warn' });
});

// Notifications: register the service worker, and each time we sign in, quietly refresh this
// phone's subscription (only if the person already allowed notifications and hasn't turned them off).
registerServiceWorker();
store.on('authenticated', refreshSubscription);

resolve();
onState(store.getState());
socket.start();
