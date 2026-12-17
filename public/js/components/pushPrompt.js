/**
 * public/js/components/pushPrompt.js
 * Purpose:  The one-time "turn on notifications?" sheet. It slides up over the Today screen
 *           the first time someone gets there after creating their account (actions.js leaves a
 *           'pending' note when sign-up succeeds). Whatever they answer, we don't ask again;
 *           Settings has the switch for later.
 * Used by:  main.js
 * Depends:  sheet.js, toast.js, lib/push.js, lib/mascot.js, copy.js, state.js
 *
 * What it does for each kind of phone:
 *   - server has no push keys, or this browser can't do push -> quietly marks itself done
 *   - notifications already allowed                           -> signs the phone up silently
 *   - notifications blocked                                   -> nothing (Settings explains how to unblock)
 *   - iPhone in a Safari tab                                  -> shows how to add the app to the Home Screen
 *   - everything else                                         -> shows the question; the button tap asks the browser
 */

import { h } from '../lib/dom.js';
import { copy, errorText } from '../copy.js';
import { STORAGE_KEYS } from '../config.js';
import { readText, writeText } from '../lib/storage.js';
import { renderMascot } from '../lib/mascot.js';
import { openSheet } from './sheet.js';
import { showToast } from './toast.js';
import * as push from '../lib/push.js';
import * as store from '../state.js';

const SHOW_DELAY_MS = 1200; // let the Today screen settle first, so the sheet feels like a follow-up
let timer = null;
let running = false;

const markDone = () => writeText(STORAGE_KEYS.PUSH_PROMPT, 'done');

/**
 * Call whenever the app might be on the Today screen. Does nothing unless the sign-up note is
 * 'pending' and `isReady()` says the person really is looking at Today (not still in onboarding).
 */
export function schedulePushPrompt(isReady) {
  if (running || timer || readText(STORAGE_KEYS.PUSH_PROMPT) !== 'pending') return;
  timer = setTimeout(() => {
    timer = null;
    if (readText(STORAGE_KEYS.PUSH_PROMPT) === 'pending' && isReady()) run();
  }, SHOW_DELAY_MS);
}

async function run() {
  running = true;
  try {
    let config;
    try {
      config = await push.getConfig();
    } catch {
      return; // no connection right now: stay 'pending' and try again next time
    }
    if (!config.enabled) return markDone();

    const support = push.support();
    const permission = push.permission();
    if (support === 'unsupported' || permission === 'denied') return markDone();
    if (support === 'ok' && permission === 'granted') {
      markDone();
      await push.refreshSubscription(); // already allowed on this phone: just sign it up
      return;
    }
    if (support === 'needs_install') {
      markDone();
      showInstallHelp();
      return;
    }
    showQuestion();
  } finally {
    running = false;
  }
}

function partnerName() {
  const server = store.getState().server;
  return server && server.partner ? server.partner.name : null;
}

function showQuestion() {
  const name = partnerName();
  const turnOn = h('button', { class: 'btn btn--wide', type: 'button' }, copy.push.turnOn);
  const notNow = h('button', { class: 'btn btn--quiet btn--wide', type: 'button' }, copy.push.notNow);
  const content = h(
    'div',
    { class: 'push-prompt' },
    h('div', { class: 'push-prompt__pip', 'aria-hidden': 'true' }, renderMascot('excited', { size: 88 })),
    h('p', { class: 'lede' }, name ? copy.push.promptLede(name) : copy.push.promptLedeAlone),
    turnOn,
    notNow,
  );
  const sheet = openSheet({ title: copy.push.promptTitle, content });
  markDone(); // asked once, whatever happens next

  notNow.addEventListener('click', () => sheet.close());
  // The tap handler calls push.enable() straight away: iPhone only allows the permission
  // question from inside a tap, with no awaiting before it.
  turnOn.addEventListener('click', async () => {
    turnOn.disabled = true;
    notNow.disabled = true;
    turnOn.textContent = copy.push.working;
    try {
      await push.enable();
      showToast(copy.push.nowOn, { tone: 'good' });
    } catch (err) {
      if (err.code !== 'push_denied') showToast(errorText(err), { tone: 'warn' });
    }
    sheet.close();
  });
}

function showInstallHelp() {
  const done = h('button', { class: 'btn btn--wide', type: 'button' }, copy.push.gotIt);
  const content = h(
    'div',
    { class: 'push-prompt' },
    h('div', { class: 'push-prompt__pip', 'aria-hidden': 'true' }, renderMascot('thinking', { size: 88 })),
    h('p', { class: 'lede' }, copy.push.installLede),
    h('ol', { class: 'push-prompt__steps' }, copy.push.installSteps.map((step) => h('li', {}, step))),
    done,
  );
  const sheet = openSheet({ title: copy.push.installTitle, content });
  done.addEventListener('click', () => sheet.close());
}
