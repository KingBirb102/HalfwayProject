/**
 * public/js/screens/settings.js
 * Purpose:  The Settings tab: a full page (it used to be a bottom sheet). For now it has:
 *           change name, change time zone, view the couple code. Nothing else, on purpose.
 * Used by:  main.js (route "/settings")
 * Depends:  dom.js, tzPicker.js, toast.js, actions.js, state.js, copy.js
 *
 * EXTENSION POINT (phase 3/4/5): new settings rows (notifications, mood, important days)
 * get added to the `blocks` list at the bottom of createSettings().
 */

import { h } from '../lib/dom.js';
import { copyText } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { copy, errorText } from '../copy.js';
import { LIMITS } from '../config.js';
import { createTzPicker } from '../components/tzPicker.js';
import { showToast } from '../components/toast.js';
import * as actions from '../actions.js';
import * as store from '../state.js';
import { cityOf, offsetLabel, longName } from '../lib/tz.js';

export function createSettings() {
  const snapshot = store.getState().server;
  if (!snapshot) return h('main', { class: 'screen' }); // not signed in yet: main.js will redirect

  // ---- name ----------------------------------------------------------
  const nameInput = h('input', { class: 'input', id: 'settings-name', type: 'text', maxlength: String(LIMITS.NAME_MAX), autocomplete: 'nickname' });
  nameInput.value = snapshot.me.name;
  const nameStatus = h('p', { class: 'field-note', role: 'status' });
  const saveName = h('button', { class: 'btn btn--small', type: 'submit' }, copy.settings.saveName);
  const nameForm = h(
    'form',
    { class: 'settings__block', novalidate: true },
    h('label', { class: 'label', for: 'settings-name' }, copy.settings.name),
    h('div', { class: 'settings__inline' }, nameInput, saveName),
    nameStatus,
    h('p', { class: 'field-note' }, copy.settings.nameNote),
  );
  nameForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = nameInput.value.replace(/\s+/g, ' ').trim();
    if (!name || name === snapshot.me.name) return;
    saveName.disabled = true;
    try {
      await actions.updateProfile({ name });
      nameStatus.textContent = copy.settings.nameSaved;
    } catch (err) {
      nameStatus.textContent = errorText(err);
    } finally {
      saveName.disabled = false;
    }
  });

  // ---- time zone ------------------------------------------------------
  const zoneHolder = h('div', { class: 'settings__block' });
  function renderZone(picking) {
    zoneHolder.replaceChildren();
    const zone = store.getState().server.me.timezone;
    zoneHolder.append(h('span', { class: 'label' }, copy.settings.timezone));
    if (!picking) {
      zoneHolder.append(
        h(
          'div',
          { class: 'settings__zone' },
          h('div', {}, h('p', { class: 'settings__zone-city' }, cityOf(zone)), h('p', { class: 'field-note' }, `${longName(zone)}, ${offsetLabel(zone)}`)),
          h('button', { class: 'btn btn--quiet btn--small', type: 'button', onClick: () => renderZone(true) }, copy.settings.changeZone),
        ),
      );
      return;
    }
    const picker = createTzPicker({
      value: zone,
      onSelect: async (next) => {
        try {
          await actions.updateProfile({ timezone: next });
          showToast(copy.settings.zoneSaved, { tone: 'good' });
          renderZone(false);
        } catch (err) {
          showToast(errorText(err), { tone: 'warn' });
        }
      },
    });
    zoneHolder.append(picker.el);
  }
  renderZone(false);

  // ---- couple code ----------------------------------------------------
  const code = snapshot.couple.code;
  const codeBlock = h(
    'div',
    { class: 'settings__block' },
    h('span', { class: 'label' }, copy.settings.code),
    h(
      'div',
      { class: 'settings__code-row' },
      h('div', { class: 'ticket page page--taped' }, h('p', { class: 'settings__code', 'aria-label': code.split('').join(' ') }, code)),
      h(
        'button',
        {
          class: 'icon-btn',
          type: 'button',
          'aria-label': copy.share.copy,
          onClick: async () => showToast((await copyText(code)) ? copy.share.copied : copy.error.generic, { tone: 'good' }),
        },
        icon('copy'),
      ),
    ),
  );

  const blocks = [nameForm, zoneHolder, codeBlock];
  return h(
    'main',
    { class: 'screen' },
    h('header', { class: 'screen-head' }, h('h1', { class: 'screen-title' }, copy.settings.title), h('p', { class: 'lede' }, copy.settings.lede)),
    h('div', { class: 'screen-scroll' }, h('div', { class: 'settings settings--page' }, blocks)),
  );
}
