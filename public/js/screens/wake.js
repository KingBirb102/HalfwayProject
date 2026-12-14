/**
 * public/js/screens/wake.js
 * Purpose:  The two "not ready yet" screens:
 *             - splash:  a quick "one sec..." while we first connect
 *             - wake:    the friendly "waking the server up" screen. It shows when the phone
 *                        can't reach the server yet (bad signal, or the server is restarting).
 *                        It retries by itself; nothing for the person to do.
 *           If the server reports that it could not set up its database, wake shows that instead.
 * Used by:  main.js
 * Depends:  dom.js, copy.js, state.js, lib/mascot.js
 */

import { h } from '../lib/dom.js';
import { copy } from '../copy.js';
import { renderMascot } from '../lib/mascot.js';
import * as store from '../state.js';

export function createSplash() {
  return h(
    'div',
    { class: 'wake wake--splash', role: 'status' },
    h('div', { class: 'wake__pip' }, renderMascot('happy', { size: 200 })),
    h('p', { class: 'wake__logo' }, copy.logo),
    h('p', { class: 'wake__line' }, copy.splash),
  );
}

export function createWakeScreen() {
  const zs = h('div', { class: 'wake__zs', 'aria-hidden': 'true' }, h('span', { class: 'wake__z' }, 'z'), h('span', { class: 'wake__z' }, 'z'), h('span', { class: 'wake__z' }, 'z'));
  const title = h('h1', { class: 'title wake__title' }, copy.wake.title);
  const line = h('p', { class: 'wake__line', 'aria-live': 'polite' }, copy.wake.lines[0]);
  const tries = h('p', { class: 'wake__tries' }, copy.wake.tries(1));
  const hint = h('p', { class: 'wake__hint', hidden: true });
  const pip = h('div', { class: 'wake__pip' }, renderMascot('sleepy', { size: 220 }), zs);
  const el = h('div', { class: 'wake', role: 'status' }, pip, title, line, tries, hint);

  let lineIndex = 0;
  const rotate = setInterval(() => {
    lineIndex = (lineIndex + 1) % copy.wake.lines.length;
    line.textContent = copy.wake.lines[lineIndex];
  }, 4200);

  // While waiting, quietly ask /healthz whether the server hit a startup error (e.g. wrong DATABASE_URL).
  async function checkHealth() {
    try {
      const response = await fetch('/healthz', { cache: 'no-store' });
      const body = await response.json();
      if (body.startupError) store.setState({ startupError: body.startupError });
    } catch {
      // the server isn't answering yet; that's what this screen is for
    }
  }
  checkHealth();
  const health = setInterval(checkHealth, 6000);

  const unsubscribe = store.subscribe((state) => {
    tries.textContent = copy.wake.tries(state.attempts || 1);
    if (state.startupError) {
      title.textContent = copy.error.title;
      line.textContent = copy.error.startup;
      hint.hidden = false;
      hint.textContent = `${copy.error.startupHint} (${state.startupError})`;
      pip.replaceChildren(renderMascot('sorry', { size: 220 }));
      clearInterval(rotate);
    }
  });

  el.destroy = () => {
    clearInterval(rotate);
    clearInterval(health);
    unsubscribe();
  };
  return el;
}
