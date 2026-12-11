/**
 * public/js/components/toast.js
 * Purpose:  Small text-only messages near the bottom of the screen ("Copied", errors).
 *           Not a modal: it never blocks anything and goes away by itself.
 * Used by:  most screens.
 * Depends:  dom.js, config.js
 */

import { h } from '../lib/dom.js';
import { TIMING } from '../config.js';

let root = null;

export function mountToastRoot(parent) {
  root = h('div', { class: 'toast-root', role: 'status', 'aria-live': 'polite' });
  parent.append(root);
}

/** @param {string} message @param {{tone?: 'plain'|'warn'|'good'}} [options] */
export function showToast(message, { tone = 'plain' } = {}) {
  if (!root || !message) return;
  const toast = h('div', { class: `toast toast--${tone}` }, message);
  root.replaceChildren(toast); // one at a time keeps it calm
  setTimeout(() => {
    toast.classList.add('is-leaving');
    setTimeout(() => toast.remove(), 260);
  }, TIMING.TOAST_MS);
}
