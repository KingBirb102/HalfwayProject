/**
 * public/js/components/notificationSettings.js
 * Purpose:  The "Notifications" block on the Settings screen: turn them on or off for this
 *           phone, pick which kinds you want, and send yourself a test.
 * Used by:  screens/settings.js
 * Depends:  lib/push.js, toast.js, copy.js, state.js
 *
 * It draws itself after asking the server and the browser what is going on, and redraws
 * after each change. It stays hidden if the server has no push keys (nothing to switch on).
 */

import { h } from '../lib/dom.js';
import { copy, errorText } from '../copy.js';
import { showToast } from './toast.js';
import * as push from '../lib/push.js';
import * as store from '../state.js';

const KIND_ORDER = ['newQuestion', 'questionChosen', 'partnerAnswered', 'partnerMessage', 'reminder'];

export function createNotificationSettings() {
  const body = h('div', { class: 'notify' }, h('p', { class: 'field-note' }, copy.push.loading));
  const block = h('div', { class: 'settings__block', hidden: true }, h('span', { class: 'label' }, copy.push.title), body);
  let destroyed = false;

  function partnerName() {
    const server = store.getState().server;
    return server && server.partner ? server.partner.name : 'Your partner';
  }

  function toggleRow(name, status) {
    const label = copy.push.kinds[name];
    const text = typeof label === 'function' ? label(partnerName()) : label;
    const id = `notify-${name}`;
    const button = h('button', { class: 'switch', type: 'button', role: 'switch', id, 'aria-checked': String(status.config.prefs[name]), 'aria-labelledby': `${id}-label` });
    button.addEventListener('click', async () => {
      const next = button.getAttribute('aria-checked') !== 'true';
      button.setAttribute('aria-checked', String(next)); // show it at once
      try {
        status.config.prefs = await push.setPref(name, next);
      } catch (err) {
        button.setAttribute('aria-checked', String(!next));
        showToast(errorText(err), { tone: 'warn' });
      }
    });
    return h('div', { class: 'switch-row' }, h('span', { class: 'switch-row__label', id: `${id}-label` }, text), button);
  }

  function draw(status) {
    if (destroyed) return;
    block.hidden = !status.config.enabled;
    if (!status.config.enabled) return;

    const parts = [];
    if (status.support === 'unsupported') {
      parts.push(h('p', { class: 'field-note' }, copy.push.unsupported));
    } else if (status.support === 'needs_install') {
      parts.push(h('p', { class: 'field-note' }, copy.push.needsInstall));
    } else if (status.permission === 'denied') {
      parts.push(h('p', { class: 'field-note' }, copy.push.denied));
    } else if (status.subscribed) {
      const off = h('button', { class: 'btn btn--outline btn--small', type: 'button' }, copy.push.turnOff);
      const test = h('button', { class: 'btn btn--quiet btn--small', type: 'button' }, copy.push.test);
      off.addEventListener('click', async () => {
        off.disabled = true;
        try {
          await push.disable();
        } catch (err) {
          showToast(errorText(err), { tone: 'warn' });
        }
        refresh();
      });
      test.addEventListener('click', async () => {
        test.disabled = true;
        try {
          const result = await push.sendTest();
          showToast(result.sent > 0 ? copy.push.testSent : copy.push.testFailed, { tone: result.sent > 0 ? 'good' : 'warn' });
        } catch (err) {
          showToast(errorText(err), { tone: 'warn' });
        }
        test.disabled = false;
      });
      parts.push(
        h('p', { class: 'field-note' }, copy.push.statusOn),
        h('div', { class: 'notify__switches' }, KIND_ORDER.map((name) => toggleRow(name, status))),
        h('p', { class: 'field-note' }, copy.push.quietNote),
        h('div', { class: 'notify__buttons' }, test, off),
      );
    } else {
      const on = h('button', { class: 'btn btn--small', type: 'button' }, copy.push.turnOn);
      // The tap calls push.enable() directly: iPhone only shows the permission question from inside a tap.
      on.addEventListener('click', async () => {
        on.disabled = true;
        try {
          await push.enable();
          showToast(copy.push.nowOn, { tone: 'good' });
        } catch (err) {
          showToast(errorText(err), { tone: 'warn' });
        }
        refresh();
      });
      parts.push(h('p', { class: 'field-note' }, copy.push.nowOff), on);
    }
    body.replaceChildren(...parts);
  }

  async function refresh() {
    try {
      draw(await push.getStatus());
    } catch {
      if (destroyed) return;
      block.hidden = false;
      body.replaceChildren(h('p', { class: 'field-note' }, copy.push.loadFailed));
    }
  }

  refresh();
  block.destroy = () => {
    destroyed = true;
  };
  return block;
}
