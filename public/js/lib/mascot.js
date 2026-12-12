/**
 * public/js/lib/mascot.js
 * Purpose:  Draws "Pip", Halfway's mascot. Pip is an original little companion: a round,
 *           soft body split down the middle into two halves (plum for you, green for your
 *           partner, because Halfway is about the halfway point between two people), three
 *           small feet, and a sprout on top. The face is simple and does all the talking.
 *           renderMascot(expression) returns a ready element.
 * Used by:  onboarding, wake screen, today screen, depth meter.
 * Depends:  dom.js, config.js (MASCOT_IMAGES for artwork swaps).
 *
 * COLOURS come from CSS variables, so Pip follows the palette of wherever it sits:
 *   --pip-a     left half   (default: --plum)      --pip-b  right half and sprout (default: --fern)
 *   --pip-face  eyes and mouth (default: --page-ink on parchment, set per surface in CSS)
 * See docs/design-guidelines.md, section "Mascot".
 *
 * SWAPPING IN YOUR OWN ART: set a path in MASCOT_IMAGES (config.js). If a path is set for an
 * expression, that image is shown instead of the SVG. No other code changes needed.
 *
 * Expressions: happy, sleepy, waiting, curious, celebrating, shy.
 * Motion (idle bob, feet wiggle, blink) is CSS only, see motion.css. It all stops under reduced motion.
 */

import { h, s } from './dom.js';
import { MASCOT_IMAGES } from '../config.js';

export const EXPRESSIONS = ['happy', 'sleepy', 'waiting', 'curious', 'celebrating', 'shy'];

// Two halves of one round body, meeting on a vertical line at x = 60.
const BODY_LEFT = 'M60 20 C30 20 15 43 17 69 C19 95 36 105 60 105 Z';
const BODY_RIGHT = 'M60 20 C90 20 105 43 103 69 C101 95 84 105 60 105 Z';
const SPROUT = 'M60 21 C56 10 63 2 75 3 C77 14 69 21 60 21 Z';

const stroke = (d, extra = {}) =>
  s('path', { d, fill: 'none', stroke: 'var(--pip-face)', 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...extra });

// A dot eye with a tiny highlight, so it looks alive.
const eye = (cx, cy, r = 4.4) => [
  s('circle', { cx, cy, r, fill: 'var(--pip-face)' }),
  s('circle', { cx: cx + r * 0.35, cy: cy - r * 0.35, r: r * 0.3, fill: 'var(--pip-body)' }),
];

/** One entry per expression: sprout and head tilt, cheek strength, blink, and the face pieces. */
const FACES = {
  happy: {
    tilt: 0, sprout: 0, cheek: 0.35, blink: true,
    face: () => [...eye(44, 62), ...eye(76, 62), stroke('M50 76 Q60 85 70 76')],
  },
  sleepy: {
    tilt: 3, sprout: -14, cheek: 0.3, blink: false,
    face: () => [stroke('M38 64 Q44 69 50 64'), stroke('M70 64 Q76 69 82 64'), stroke('M56 80 Q60 82 64 80', { 'stroke-width': 2.4 })],
  },
  waiting: {
    tilt: 0, sprout: 8, cheek: 0.3, blink: true,
    face: () => [...eye(44, 60), ...eye(76, 60), stroke('M54 80 H66', { 'stroke-width': 2.6 })],
  },
  curious: {
    tilt: -5, sprout: -10, cheek: 0.3, blink: true,
    face: () => [...eye(44, 62, 4), ...eye(76, 61, 5.6), s('circle', { cx: 60, cy: 80, r: 2.8, fill: 'none', stroke: 'var(--pip-face)', 'stroke-width': 2.6 })],
  },
  celebrating: {
    tilt: 0, sprout: 16, cheek: 0.5, blink: false,
    face: () => [
      stroke('M38 67 Q44 57 50 67'),
      stroke('M70 67 Q76 57 82 67'),
      s('path', { d: 'M50 75 Q60 94 70 75 Z', fill: 'var(--pip-face)' }),
      s('path', { d: 'M55 84 Q60 80 65 84 Q60 89 55 84 Z', fill: 'var(--pip-a)' }),
    ],
    extras: () => [
      stroke('M10 46 L4 42', { stroke: 'var(--pip-body)', 'stroke-width': 2.4 }),
      stroke('M110 46 L116 42', { stroke: 'var(--pip-body)', 'stroke-width': 2.4 }),
      stroke('M60 8 L60 0', { stroke: 'var(--pip-body)', 'stroke-width': 2.4 }),
    ],
  },
  shy: {
    tilt: 4, sprout: -4, cheek: 0.7, blink: true,
    face: () => [...eye(42, 67, 4), ...eye(76, 67, 4), stroke('M55 81 Q60 84 65 79', { 'stroke-width': 2.6 })],
  },
};

function buildSvg(expression, { size, idle, label }) {
  const spec = FACES[expression] || FACES.happy;
  const svg = s('svg', {
    class: `pip ${idle ? 'pip--idle' : ''} pip--${expression}`,
    viewBox: '0 0 120 120',
    width: size,
    height: size,
    role: label ? 'img' : null,
    'aria-label': label || null,
    'aria-hidden': label ? null : 'true',
    focusable: 'false',
  });

  const bodyGroup = s('g', { class: 'pip__body' });
  const tilt = s('g', { transform: `rotate(${spec.tilt} 60 70)` });

  tilt.append(
    // Three little feet behind the body. They wiggle when Pip is idle (motion.css).
    s(
      'g', { class: 'pip__feet' },
      s('ellipse', { cx: 40, cy: 104, rx: 6, ry: 8, fill: 'var(--pip-a)' }),
      s('ellipse', { cx: 60, cy: 107, rx: 5.2, ry: 7, fill: 'var(--pip-feet-mid)' }),
      s('ellipse', { cx: 80, cy: 104, rx: 6, ry: 8, fill: 'var(--pip-b)' }),
    ),
    s('path', { d: BODY_LEFT, fill: 'var(--pip-a)' }),
    s('path', { d: BODY_RIGHT, fill: 'var(--pip-b)' }),
    // Sprout on top, leaning a little differently in each expression.
    s('path', { d: SPROUT, fill: 'var(--pip-b)', transform: `rotate(${spec.sprout} 60 21)` }),
    // A soft highlight on the upper left, so the body reads as round.
    s('path', { d: 'M32 40 Q36 30 48 27', fill: 'none', stroke: 'var(--pip-body)', 'stroke-width': 3, 'stroke-linecap': 'round', opacity: 0.25 }),
    s('ellipse', { cx: 34, cy: 76, rx: 7, ry: 4.6, fill: 'var(--pip-cheek)', opacity: spec.cheek }),
    s('ellipse', { cx: 86, cy: 76, rx: 7, ry: 4.6, fill: 'var(--pip-cheek)', opacity: spec.cheek }),
    s('g', { class: spec.blink ? 'pip__face pip__face--blink' : 'pip__face' }, spec.face()),
  );
  if (spec.extras) tilt.append(...spec.extras());
  bodyGroup.append(tilt);

  svg.append(s('ellipse', { cx: 60, cy: 116, rx: 24, ry: 3.2, fill: '#000', opacity: 0.3 }), bodyGroup);
  return svg;
}

/**
 * @param {string} expression one of EXPRESSIONS
 * @param {{size?: number, idle?: boolean, label?: string}} options
 * @returns {Element}
 */
export function renderMascot(expression = 'happy', { size = 96, idle = true, label = '' } = {}) {
  const imagePath = MASCOT_IMAGES[expression];
  if (imagePath) {
    return h('img', { class: `pip pip--img ${idle ? 'pip--idle' : ''}`, src: imagePath, width: size, height: size, alt: label });
  }
  return buildSvg(expression, { size, idle, label });
}

/** Swaps an existing mascot element for a new expression (used by the depth meter). */
export function swapMascot(holder, expression, options) {
  holder.replaceChildren(renderMascot(expression, options));
}
