/**
 * public/js/components/categorySettings.js
 * Purpose:  The "Question categories" block on the Settings screen: switch categories on or off,
 *           save (the change starts tomorrow and the partner is told), and "Reshuffle" today's options.
 * Used by:  screens/settings.js
 * Depends:  categoryPicker.js, toast.js, actions.js, state.js, copy.js
 *
 * The toggles are built from the category list in the server's state (which the server takes from
 * server/config.js), so this file never names a category. It shows the NEWEST selection: a change
 * that is waiting for tomorrow if there is one, otherwise what is in effect now. When the partner
 * changes something and you haven't touched the toggles, they update on their own.
 */

import { h } from '../lib/dom.js';
import { copy, errorText } from '../copy.js';
import { createCategoryPicker } from './categoryPicker.js';
import { showToast } from './toast.js';
import * as actions from '../actions.js';
import * as store from '../state.js';

const keyOf = (slugs) => [...slugs].sort().join('|');

export function createCategorySettings() {
  const block = h('div', { class: 'settings__block cat-settings' });
  const cats = () => {
    const server = store.getState().server;
    return server ? server.categories : null;
  };
  const newest = (c) => (c.next ? c.next.categories : c.current);
  const partnerName = () => {
    const server = store.getState().server;
    return server && server.partner ? server.partner.name : null;
  };

  const first = cats();
  if (!first) return block;

  const note = h('p', { class: 'field-note' });
  const waiting = h('div', { class: 'cat-waiting', hidden: true });
  const status = h('p', { class: 'field-note', role: 'status' });
  const save = h('button', { class: 'btn btn--small', type: 'button' }, copy.categories.save);
  const reshuffle = h('button', { class: 'btn btn--quiet btn--small cat-reshuffle', type: 'button' }, copy.categories.reshuffle);
  const reshuffleNote = h('p', { class: 'field-note' });

  const picker = createCategoryPicker({
    available: first.available,
    selected: newest(first),
    onChange: () => {
      status.textContent = '';
      sync();
    },
  });
  let busy = false;

  const isDirty = () => {
    const c = cats();
    return Boolean(c) && keyOf(picker.getSelected()) !== keyOf(newest(c));
  };

  /** Redraws everything except the toggles from the latest state. */
  function sync() {
    const c = cats();
    if (!c) return;
    const dirty = isDirty();
    const name = partnerName();
    note.textContent = name ? copy.categories.note(name) : copy.categories.noteAlone;

    if (c.next) {
      const names = c.current.map((slug) => (c.available.find((a) => a.slug === slug) || { name: slug }).name).join(', ');
      waiting.replaceChildren(
        h('p', { class: 'field-note cat-waiting__line' }, c.next.byMe ? copy.categories.waitingMine : copy.categories.waitingTheirs(c.next.byName || 'Your partner')),
        h('p', { class: 'field-note' }, copy.categories.todayUses(names)),
      );
      waiting.hidden = false;
    } else {
      waiting.hidden = true;
    }

    save.disabled = busy || !dirty || !picker.isValid();

    const today = store.getState().server && store.getState().server.today;
    let hint = copy.categories.reshuffleNote;
    if (!today) hint = copy.categories.reshuffleNoDay;
    else if (today.chosen) hint = copy.categories.reshuffleLocked;
    else if (dirty) hint = copy.categories.reshuffleDirty;
    reshuffle.disabled = busy || !today || Boolean(today.chosen) || dirty;
    reshuffleNote.textContent = hint;
  }

  save.addEventListener('click', async () => {
    if (!picker.isValid() || !isDirty()) return;
    busy = true;
    sync();
    try {
      const result = await actions.updateCategories(picker.getSelected());
      status.textContent = '';
      if (result.changed) showToast(copy.categories.saved, { tone: 'good' });
    } catch (err) {
      status.textContent = errorText(err);
    } finally {
      busy = false;
      sync();
    }
  });

  reshuffle.addEventListener('click', async () => {
    const today = store.getState().server && store.getState().server.today;
    if (!today || busy) return;
    busy = true;
    sync();
    try {
      await actions.reshuffleOptions(today.dailyId);
      showToast(copy.categories.reshuffleDone, { tone: 'good' });
    } catch (err) {
      showToast(errorText(err), { tone: 'warn' });
    } finally {
      busy = false;
      sync();
    }
  });

  const stop = store.subscribe(() => {
    const c = cats();
    if (!c) return;
    // Follow along with a change from the partner, unless this person is in the middle of editing.
    if (!isDirty() && keyOf(picker.getSelected()) !== keyOf(newest(c))) picker.setSelected(newest(c));
    sync();
  });

  block.append(h('span', { class: 'label' }, copy.categories.label), note, picker.el, waiting, h('div', { class: 'cat-actions' }, save), status, reshuffle, reshuffleNote);
  block.destroy = stop;
  sync();
  return block;
}
