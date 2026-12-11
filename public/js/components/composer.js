/**
 * public/js/components/composer.js
 * Purpose:  The message box docked at the bottom. Two modes:
 *             'answer': your one answer to today's question (with the depth meter)
 *             'chat':   follow-up messages (no limit, even before your partner answers)
 * Used by:  screens/today.js
 * Depends:  dom.js, icons.js, depthMeter.js, copy.js, config.js, lib/storage.js
 *
 * Unsent text is saved as a draft on this phone, so a refresh doesn't lose it.
 * The send button never steals focus, so the keyboard stays open between messages.
 */

import { h } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { copy } from '../copy.js';
import { LIMITS, STORAGE_KEYS } from '../config.js';
import { readText, writeText, remove } from '../lib/storage.js';
import { createDepthMeter } from './depthMeter.js';

const MAX_HEIGHT_PX = 150;

/** @param {{onSend: (mode: string, text: string) => Promise<void>}} options */
export function createComposer({ onSend }) {
  const meter = createDepthMeter();
  const meterSlot = h('div', { class: 'composer__meter' }, meter.el);
  const note = h('p', { class: 'composer__note' });
  const count = h('p', { class: 'composer__count', 'aria-live': 'off' });
  const area = h('textarea', { class: 'composer__input', rows: '1', enterkeyhint: 'enter', autocomplete: 'off', autocapitalize: 'sentences' });
  const sendButton = h('button', { class: 'composer__send', type: 'submit', 'aria-label': copy.today.send, disabled: true }, icon('send', { size: 22 }));
  const el = h('form', { class: 'composer', novalidate: true }, meterSlot, note, h('div', { class: 'composer__row' }, area, sendButton), count);

  let mode = 'chat';
  let dailyId = null;
  let saveTimer = null;

  const draftKey = () => `${STORAGE_KEYS.DRAFT_PREFIX}${dailyId}.${mode}`;
  const maxLength = () => (mode === 'answer' ? LIMITS.ANSWER_MAX : LIMITS.CHAT_MAX);

  function grow() {
    area.style.setProperty('height', 'auto');
    area.style.setProperty('height', `${Math.min(area.scrollHeight, MAX_HEIGHT_PX)}px`);
  }

  function refresh() {
    const length = area.value.trim().length;
    sendButton.disabled = length === 0 || area.value.length > maxLength();
    if (mode === 'answer') meter.update(area.value.trim().length);
    const remaining = maxLength() - area.value.length;
    count.textContent = remaining <= 120 ? `${remaining}` : '';
    count.classList.toggle('is-over', remaining < 0);
    grow();
  }

  area.addEventListener('input', () => {
    refresh();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      if (area.value) writeText(draftKey(), area.value);
      else remove(draftKey());
    }, 300);
  });

  // Keep the keyboard open when tapping send.
  sendButton.addEventListener('pointerdown', (event) => event.preventDefault());

  el.addEventListener('submit', async (event) => {
    event.preventDefault();
    const text = area.value.replace(/\r\n/g, '\n').trim();
    if (!text || text.length > maxLength()) return;
    const sentMode = mode;
    const sentKey = draftKey();
    area.value = '';
    remove(sentKey);
    refresh();
    area.focus();
    try {
      await onSend(sentMode, text);
    } catch {
      // actions.js handles failures by marking the bubble "failed", so nothing to do here.
    }
  });

  return {
    el,
    /**
     * @param {{mode: 'answer'|'chat', dailyId: string, note?: string}} next
     */
    setMode(next) {
      const changed = next.mode !== mode || next.dailyId !== dailyId;
      mode = next.mode;
      dailyId = next.dailyId;
      el.dataset.mode = mode;
      meterSlot.hidden = mode !== 'answer';
      note.textContent = next.note || '';
      note.hidden = !next.note;
      area.placeholder = mode === 'answer' ? copy.today.composerAnswer : copy.today.composerChat;
      area.setAttribute('aria-label', area.placeholder);
      area.maxLength = maxLength() + 200; // our own counter explains the limit; this is just a backstop
      if (changed) {
        area.value = readText(draftKey()) || '';
        refresh();
      }
    },
    focus: () => area.focus(),
  };
}
