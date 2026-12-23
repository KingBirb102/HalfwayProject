/**
 * public/js/screens/settings.js
 * Purpose:  The Settings tab: a full page (it used to be a bottom sheet). It has: change name, change
 *           time zone, notifications, question categories (with reshuffle), the look, and the couple code.
 * Used by:  main.js (route "/settings")
 * Depends:  dom.js, tzPicker.js, toast.js, actions.js, state.js, copy.js
 *
 * (Notifications live in components/notificationSettings.js.)
 * EXTENSION POINT (phase 3/4): new settings rows (mood, important days)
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
import { getLook, setLook } from '../lib/look.js';
import { renderMascot } from '../lib/mascot.js';
import { clearToken } from '../socket.js';
import { remove } from '../lib/storage.js';
import { STORAGE_KEYS } from '../config.js';
import { createNotificationSettings } from '../components/notificationSettings.js';
import { createCategorySettings } from '../components/categorySettings.js';
import { forgetThisPhone } from '../lib/push.js';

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
      h('div', { class: 'ticket' }, h('p', { class: 'settings__code', 'aria-label': code.split('').join(' ') }, code)),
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

  // ---- look (this phone only: lib/look.js) ---------------------------------
  const looks = [
    { id: 'new', title: copy.settings.lookNew, line: copy.settings.lookNewLine },
    { id: 'classic', title: copy.settings.lookClassic, line: copy.settings.lookClassicLine },
  ];
  const lookButtons = looks.map(({ id, title, line }) =>
    h(
      'button',
      { class: `look-option look-option--${id}`, type: 'button', role: 'radio', 'aria-checked': 'false', dataset: { look: id } },
      h('span', { class: 'look-option__swatch', 'aria-hidden': 'true' }, h('span', {}), h('span', {})),
      h('span', { class: 'look-option__title' }, title),
      h('span', { class: 'look-option__line' }, line),
    ),
  );
  const markLook = () => lookButtons.forEach((b) => {
    const on = b.dataset.look === getLook();
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-checked', String(on));
  });
  lookButtons.forEach((b) => b.addEventListener('click', () => { setLook(b.dataset.look); markLook(); }));
  markLook();
  const lookBlock = h(
    'div',
    { class: 'settings__block' },
    h('span', { class: 'label', id: 'settings-look' }, copy.settings.look),
    h('div', { class: 'look-switch', role: 'radiogroup', 'aria-labelledby': 'settings-look' }, lookButtons),
    h('p', { class: 'field-note' }, copy.settings.lookNote),
  );

  // ---- log out (this phone only: forget the sign-in, then start again from the welcome screen)
  const logOutButton = h(
    'button',
    {
      class: 'btn btn--outline btn--wide settings__logout',
      type: 'button',
      onClick: async () => {
        logOutButton.disabled = true;
        await forgetThisPhone(); // stop notifications for this account on this phone (does not wait long)
        clearToken();
        remove(STORAGE_KEYS.ONBOARDING);
        window.location.reload();
      },
    },
    copy.settings.logOut,
  );
  const logOutBlock = h('div', { class: 'settings__block' }, logOutButton);

  // ---- category section
  const categoryBlock = createCategorySettings();
  const blocks = [nameForm, zoneHolder, createNotificationSettings(), categoryBlock, lookBlock, codeBlock, logOutBlock];
  const screen = h(
    'main',
    { class: 'screen' },
    h(
      'header',
      { class: 'screen-head screen-head--row' },
      h('div', { class: 'screen-head__pip', 'aria-hidden': 'true' }, renderMascot('happy', { size: 40 })),
      h('div', {}, h('h1', { class: 'screen-title' }, copy.settings.title), h('p', { class: 'lede' }, copy.settings.lede)),
    ),
    h('div', { class: 'screen-scroll' }, h('div', { class: 'settings settings--page' }, blocks)),
  );
  screen.destroy = () => {
    if (categoryBlock.destroy) categoryBlock.destroy(); // stop listening for changes once you leave Settings
  };
  return screen;
}
