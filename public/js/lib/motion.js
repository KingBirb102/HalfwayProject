/**
 * public/js/lib/motion.js
 * Purpose:  Motion helpers: reduced-motion check, View Transitions wrapper with a clean
 *           fallback, and the small confetti burst.
 * Used by:  today screen, onboarding, depth meter.
 * Depends:  dom.js, config.js
 *
 * Rule: we only animate transform and opacity (cheap for the phone's graphics chip).
 */

import { h } from './dom.js';

const query = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

export function prefersReducedMotion() {
  return Boolean(query && query.matches);
}

/**
 * Runs `update()` inside a View Transition when the browser supports it (Safari 18+),
 * otherwise just runs it. Returns a promise that resolves when the update has run.
 * With reduced motion we skip the animation entirely.
 */
export async function withViewTransition(update) {
  if (prefersReducedMotion() || typeof document.startViewTransition !== 'function') {
    await update();
    return;
  }
  try {
    const transition = document.startViewTransition(async () => {
      await update();
    });
    await transition.updateCallbackDone;
  } catch {
    // If a transition was skipped or interrupted, the update still ran (or will run on the next render).
  }
}

export function supportsViewTransitions() {
  return !prefersReducedMotion() && typeof document.startViewTransition === 'function';
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * A little burst of confetti squares from a point. Pure transform/opacity animation
 * (see .confetti in motion.css). Skipped with reduced motion.
 */
export function burst(anchor, { count = 12 } = {}) {
  if (prefersReducedMotion() || !anchor) return;
  const rect = anchor.getBoundingClientRect();
  const layer = h('div', { class: 'confetti-layer', 'aria-hidden': 'true' });
  layer.style.setProperty('left', `${rect.left + rect.width / 2}px`);
  layer.style.setProperty('top', `${rect.top + rect.height / 2}px`);
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.6;
    const distance = 46 + Math.random() * 46;
    const piece = h('span', {
      class: `confetti confetti--${i % 2 === 0 ? 'plum' : 'fern'}`,
      style: {
        '--dx': `${Math.cos(angle) * distance}px`,
        '--dy': `${Math.sin(angle) * distance - 20}px`,
        '--rot': `${Math.round((Math.random() - 0.5) * 540)}deg`,
        '--delay': `${Math.round(Math.random() * 90)}ms`,
      },
    });
    layer.append(piece);
  }
  document.body.append(layer);
  setTimeout(() => layer.remove(), 1400);
}
