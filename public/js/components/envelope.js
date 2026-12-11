/**
 * public/js/components/envelope.js
 * Purpose:  The sealed envelope that stands in for your partner's hidden answer. It bobs
 *           gently while you wait, and open() plays the flap-and-letter opening animation
 *           when their answer unlocks.
 * Used by:  screens/today.js
 * Depends:  dom.js, lib/motion.js, config.js
 *
 * IMPORTANT: this is only a picture. It holds no text from the partner (the server never
 * sends any until you've answered, see server/views.js).
 */

import { h } from '../lib/dom.js';
import { prefersReducedMotion, sleep } from '../lib/motion.js';
import { TIMING } from '../config.js';

export function createEnvelope({ title, line }) {
  const flap = h('div', { class: 'envelope__flap' });
  const seal = h('div', { class: 'envelope__seal' }, h('span', { class: 'envelope__leaf' }));
  const letter = h(
    'div',
    { class: 'envelope__letter', 'aria-hidden': 'true' },
    h('span', { class: 'envelope__line' }),
    h('span', { class: 'envelope__line envelope__line--short' }),
    h('span', { class: 'envelope__line' }),
  );
  const art = h('div', { class: 'envelope', 'aria-hidden': 'true' }, h('div', { class: 'envelope__back' }), letter, h('div', { class: 'envelope__pocket' }), flap, seal);

  const titleEl = h('p', { class: 'sealed__title' }, title);
  const lineEl = h('p', { class: 'sealed__line' }, line);
  const el = h('div', { class: 'sealed', role: 'group', 'aria-label': title }, art, h('div', { class: 'sealed__text' }, titleEl, lineEl));

  return {
    el,
    setText(nextTitle, nextLine) {
      titleEl.textContent = nextTitle;
      lineEl.textContent = nextLine;
    },
    /** Plays the opening animation. Resolves when it's done. */
    async open() {
      el.classList.add('is-open');
      await sleep(prefersReducedMotion() ? TIMING.UNLOCK_REDUCED_MS : TIMING.UNLOCK_MS);
    },
  };
}
