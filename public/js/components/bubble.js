/**
 * public/js/components/bubble.js
 * Purpose:  One text-message-style bubble. YOURS are violet and on the right; your
 *           PARTNER's are green and on the left (same colours on both phones).
 *           Your own bubbles can be edited in place.
 * Used by:  screens/today.js
 * Depends:  dom.js, icons.js, copy.js, config.js
 *
 * Everything typed by a person is placed with textContent (via text nodes), never innerHTML.
 */

import { h } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { copy, errorText } from '../copy.js';
import { LIMITS } from '../config.js';
import { showToast } from './toast.js';

/**
 * @param {object} message { id, kind, body, mine, editedAt, status }
 * @param {{animate?: boolean, onEdit: (id: string, body: string) => Promise<void>, onRetry: (id: string) => void}} handlers
 */
export function createBubble(message, { animate = false, onEdit, onRetry }) {
  let current = message;
  let editing = false;

  const text = h('p', { class: 'bubble__text' });
  const bubble = h('div', { class: 'bubble' }, text);
  const meta = h('div', { class: 'msg__meta' });
  const el = h('div', { class: `msg msg--${message.mine ? 'mine' : 'theirs'} msg--${message.kind} ${animate ? 'is-new' : ''}`, dataset: { id: message.id } }, bubble, meta);

  function renderMeta() {
    meta.replaceChildren();
    if (editing) return;
    if (current.status === 'sending') meta.append(h('span', { class: 'msg__status' }, copy.today.sending));
    else if (current.status === 'queued') meta.append(h('span', { class: 'msg__status' }, copy.today.queued));
    else if (current.status === 'failed') {
      meta.append(
        h('button', { class: 'msg__retry', type: 'button', onClick: () => onRetry(current.id) }, icon('retry', { size: 16 }), copy.today.failed),
      );
    } else {
      if (current.editedAt) meta.append(h('span', { class: 'msg__status' }, copy.today.edited));
      if (current.mine) {
        meta.append(
          h('button', { class: 'msg__edit', type: 'button', 'aria-label': copy.today.editLabel, onClick: startEdit }, icon('edit', { size: 16 }), copy.today.edit),
        );
      }
    }
  }

  function startEdit() {
    editing = true;
    el.classList.add('is-editing');
    const max = current.kind === 'answer' ? LIMITS.ANSWER_MAX : LIMITS.CHAT_MAX;
    const area = h('textarea', { class: 'bubble__edit', rows: '3', maxlength: String(max), 'aria-label': copy.today.editLabel });
    area.value = current.body;
    const saveButton = h('button', { class: 'btn btn--small', type: 'button' }, copy.today.save);
    const cancelButton = h('button', { class: 'btn btn--quiet btn--small', type: 'button', onClick: stopEdit }, copy.today.cancel);

    saveButton.addEventListener('click', async () => {
      const body = area.value.replace(/\r\n/g, '\n').trim();
      if (!body) return;
      if (body === current.body) return stopEdit();
      saveButton.disabled = true;
      try {
        await onEdit(current.id, body);
        stopEdit();
      } catch (err) {
        saveButton.disabled = false;
        showToast(errorText(err), { tone: 'warn' });
      }
    });

    const grow = () => {
      area.style.setProperty('height', 'auto');
      area.style.setProperty('height', `${Math.min(area.scrollHeight, 240)}px`);
    };
    area.addEventListener('input', grow);
    bubble.replaceChildren(area);
    meta.replaceChildren(h('div', { class: 'msg__edit-actions' }, cancelButton, saveButton));
    area.focus();
    area.setSelectionRange(area.value.length, area.value.length);
    grow();
  }

  function stopEdit() {
    editing = false;
    el.classList.remove('is-editing');
    bubble.replaceChildren(text);
    text.textContent = current.body;
    renderMeta();
  }

  function update(next) {
    current = next;
    el.dataset.status = next.status || 'sent';
    if (!editing) {
      text.textContent = next.body; // textContent: never HTML
      renderMeta();
    }
  }

  update(message);
  return { el, update, id: message.id };
}
