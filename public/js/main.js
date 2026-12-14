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
import { readJson } from './lib/storage.js';
import { STORAGE_KEYS } from './config.js';
import { copy, errorText } from './copy.js';
import * as store from './state.js';
import * as socket from './socket.js';
import { defineRoute, mountRouter, navigate, resolve, registerTab, currentRoute } from './router.js';
import { mountToastRoot, showToast } from './components/toast.js';
import { createSplash, createWakeScreen } from './screens/wake.js';
import { createOnboarding } from './screens/onboarding.js';
import { createToday } from './screens/today.js';
import { createHistory } from './screens/history.js';
import { createSettings } from './screens/settings.js';

// ---- the page shell --------------------------------------------------
const app = document.getElementById('app');
const outlet = h('div', { class: 'outlet' });
const tabbar = h('nav', { class: 'tabbar', hidden: true, 'aria-label': copy.tabs.label });
const connPill = h('div', { class: 'conn-pill', role: 'status', 'aria-live': 'polite', hidden: true });
const overlay = h('div', { class: 'overlay', hidden: true });
app.append(outlet, tabbar, connPill, overlay);
mountToastRoot(document.body);
trackViewport();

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
}

// ---- overlays (splash / waking) ----------------------------------------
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
  overlayEl = kind === 'wake' ? createWakeScreen() : createSplash();
  overlay.append(overlayEl);
}

// ---- deciding what to show ---------------------------------------------
let lastNotice = null;

function onState(state) {
  // 0. The look. The startup screens (signed out, the first steps, splash, waking) get their own
  //    palette and fonts (see css/startup.css). The main tabs keep the main look.
  const unfinishedSignUp = readJson(STORAGE_KEYS.ONBOARDING, null)?.accountCreated === true;
  const startup = state.auth !== 'signed_in' || state.onboardingActive === true || unfinishedSignUp;
  app.classList.toggle('is-startup', startup);
  // The browser paints its status bar / top edge with the theme colour. Match it to the screen, or a
  // different-coloured strip shows under the iPhone's Dynamic Island.
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    if (!themeMeta.dataset.mainColor) themeMeta.dataset.mainColor = themeMeta.getAttribute('content');
    themeMeta.setAttribute('content', startup ? '#2C2B3B' : themeMeta.dataset.mainColor);
  }

  // 1. Overlays. The waking screen wins; the splash only shows before we know anything.
  if (state.connection === 'waking' && !state.server) setOverlay('wake');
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

  // 4. One-off notices.
  if (state.notice && state.notice !== lastNotice) {
    lastNotice = state.notice;
    showToast(errorText({ code: state.notice }), { tone: 'warn' });
  }
}

store.subscribe(onState);
store.on('server_error', (payload) => {
  if (payload && payload.code && payload.code !== 'server_starting') showToast(errorText(payload), { tone: 'warn' });
});

resolve();
onState(store.getState());
socket.start();
