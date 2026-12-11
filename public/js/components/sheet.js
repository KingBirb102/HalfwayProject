/**
 * public/js/components/sheet.js
 * Purpose:  A bottom sheet: a panel that slides up from the bottom (used for Settings).
 *           Closes with the close button, tapping outside, or the Escape key.
 * Used by:  screens/settings.js
 * Depends:  dom.js, icons.js
 *
 * Accessibility: role="dialog", labelled by its title, focus moves inside when opened and
 * returns to the button that opened it when closed.
 */

import { h } from '../lib/dom.js';
import { icon } from '../lib/icons.js';

/**
 * @param {{title: string, content: Element, closeLabel?: string, onClose?: () => void}} options
 * @returns {{close: () => void, el: Element}}
 */
export function openSheet({ title, content, closeLabel = 'Close', onClose }) {
  const opener = document.activeElement;
  const titleId = `sheet-title-${Math.random().toString(36).slice(2, 7)}`;

  const closeButton = h('button', { class: 'icon-btn', type: 'button', 'aria-label': closeLabel, onClick: close }, icon('close'));
  const panel = h(
    'div',
    { class: 'sheet__panel', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, tabindex: '-1' },
    h('div', { class: 'sheet__head' }, h('h2', { class: 'sheet__title', id: titleId }, title), closeButton),
    h('div', { class: 'sheet__body' }, content),
  );
  const backdrop = h('div', { class: 'sheet__backdrop', onClick: close });
  const el = h('div', { class: 'sheet' }, backdrop, panel);

  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey);
    el.classList.add('is-closing');
    setTimeout(() => {
      el.remove();
      if (opener && typeof opener.focus === 'function') opener.focus();
      if (onClose) onClose();
    }, 260);
  }

  function onKey(event) {
    if (event.key === 'Escape') close();
  }

  document.addEventListener('keydown', onKey);
  document.body.append(el);
  requestAnimationFrame(() => {
    el.classList.add('is-open');
    panel.focus({ preventScroll: true });
  });
  return { close, el };
}
