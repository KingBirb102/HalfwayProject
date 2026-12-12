/**
 * public/js/lib/mascot.js
 * Purpose:  Draws "Pip", the app's original mascot: a small hand-cut paper sticker (a round pebble-bean) with two
 *           leaf-shaped ears (plum on the left, fern on the right, the two partners' colours).
 *           renderMascot(expression) returns a ready element.
 * Used by:  onboarding, wake screen, today screen, depth meter.
 * Depends:  dom.js, config.js (MASCOT_IMAGES for artwork swaps).
 *
 * SWAPPING IN YOUR OWN ART: set a path in MASCOT_IMAGES (config.js). If a path is set for an
 * expression, that image is shown instead of the SVG. No other code changes needed.
 *
 * Expressions: happy, sleepy, waiting, curious, celebrating, shy.
 * The idle motion (a gentle bob and a blink) is CSS only, see motion.css.
 */

import { h, s } from './dom.js';
import { MASCOT_IMAGES } from '../config.js';

export const EXPRESSIONS = ['happy', 'sleepy', 'waiting', 'curious', 'celebrating', 'shy'];

// Slightly uneven on purpose: Pip is a hand-cut paper sticker, not a perfect shape.
const BODY_PATH = 'M60 20 C86 19 107 40 104 70 C101 97 85 111 60 109 C35 111 17 96 15 69 C13 42 33 21 60 20 Z';
const EAR_LEFT = 'M42 28 C34 12 18 12 14 22 C24 34 34 36 42 28 Z';
const EAR_RIGHT = 'M78 28 C86 12 102 12 106 22 C96 34 86 36 78 28 Z';

const stroke = (d, extra = {}) =>
  s('path', { d, fill: 'none', stroke: 'var(--pip-line)', 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...extra });

const dot = (cx, cy, r = 4.4) => s('circle', { cx, cy, r, fill: 'var(--pip-line)' });

/** One entry per expression: ear tilts, head tilt, cheek strength, and the face pieces. */
const FACES = {
  happy: {
    earL: 0, earR: 0, tilt: 0, cheek: 0.22, blink: true,
    face: () => [dot(44, 64), dot(76, 64), stroke('M52 76 Q60 85 68 76')],
  },
  sleepy: {
    earL: -22, earR: 22, tilt: 3, cheek: 0.2, blink: false,
    face: () => [stroke('M39 65 Q44 70 49 65'), stroke('M71 65 Q76 70 81 65'), stroke('M56 79 Q60 82 64 79')],
  },
  waiting: {
    earL: -4, earR: 8, tilt: 0, cheek: 0.2, blink: true,
    face: () => [dot(46, 61), dot(78, 61), stroke('M54 78 H66')],
  },
  curious: {
    earL: 6, earR: -12, tilt: -5, cheek: 0.2, blink: true,
    face: () => [dot(44, 64, 4.2), dot(76, 63, 5.6), stroke('M69 53 Q77 48 84 53', { 'stroke-width': 2.4 }), s('circle', { cx: 60, cy: 79, r: 2.8, fill: 'none', stroke: 'var(--pip-line)', 'stroke-width': 2.6 })],
  },
  celebrating: {
    earL: -14, earR: 14, tilt: 0, cheek: 0.3, blink: false,
    face: () => [
      stroke('M39 67 Q44 58 49 67'),
      stroke('M71 67 Q76 58 81 67'),
      s('path', { d: 'M50 74 Q60 92 70 74 Z', fill: 'var(--pip-line)' }),
      s('path', { d: 'M55 82 Q60 78 65 82 Q60 88 55 82 Z', fill: 'var(--plum)', opacity: 0.85 }),
    ],
    extras: () => [stroke('M12 52 L5 48', { stroke: 'var(--gold)', 'stroke-width': 2.4 }), stroke('M108 52 L115 48', { stroke: 'var(--gold)', 'stroke-width': 2.4 }), stroke('M60 14 L60 6', { stroke: 'var(--gold)', 'stroke-width': 2.4 })],
  },
  shy: {
    earL: 4, earR: -2, tilt: 4, cheek: 0.48, blink: true,
    face: () => [dot(42, 68, 4), dot(74, 68, 4), stroke('M55 80 Q60 83 65 78', { 'stroke-width': 2.6 })],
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
    s('g', { transform: `rotate(${spec.earL} 42 28)` }, s('path', { d: EAR_LEFT, fill: 'var(--plum)' }), stroke('M38 27 C31 23 25 21 20 22', { stroke: 'var(--pip-body)', 'stroke-width': 2, opacity: 0.5 })),
    s('g', { transform: `rotate(${spec.earR} 78 28)` }, s('path', { d: EAR_RIGHT, fill: 'var(--fern)' }), stroke('M82 27 C89 23 95 21 100 22', { stroke: 'var(--pip-body)', 'stroke-width': 2, opacity: 0.5 })),
    // The paper-sticker look: a darker copy offset behind the body, then a thin cut edge.
    s('path', { d: BODY_PATH, fill: 'var(--parchment-deep)', transform: 'translate(2.5 3.2)' }),
    s('path', { d: BODY_PATH, fill: 'var(--pip-body)', stroke: 'var(--page-line-strong)', 'stroke-width': 1.5, 'stroke-linejoin': 'round' }),
    s('ellipse', { cx: 36, cy: 79, rx: 7.5, ry: 4.8, fill: 'var(--plum)', opacity: spec.cheek }),
    s('ellipse', { cx: 84, cy: 79, rx: 7.5, ry: 4.8, fill: 'var(--plum)', opacity: spec.cheek }),
    s('g', { class: spec.blink ? 'pip__face pip__face--blink' : 'pip__face' }, spec.face()),
  );
  if (spec.extras) tilt.append(...spec.extras());
  bodyGroup.append(tilt);

  svg.append(s('ellipse', { cx: 60, cy: 114, rx: 26, ry: 3.4, fill: '#000', opacity: 0.35 }), bodyGroup);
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
