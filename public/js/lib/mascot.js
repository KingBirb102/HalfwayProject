/**
 * public/js/lib/mascot.js
 * Purpose:  Draws the app's companion. TEMPORARY: this is an original, Takodachi-inspired
 *           stand-in (a round dark octopus with five tentacles and expressive eyes), drawn
 *           here so the app can run before final artwork exists. Its name in the app is
 *           still Pip, for now. The design doc asks for an original character, not a copy,
 *           so swap real artwork in via MASCOT_IMAGES (config.js) once it is cleared to use.
 * Used by:  onboarding, wake screen, today screen, depth meter, history.
 * Depends:  dom.js, config.js (MASCOT_IMAGES for artwork swaps).
 *
 * COLOURS come from CSS variables so the companion follows the palette of its surface:
 *   --pip-a     body and tentacles (default: --plum)
 *   --pip-b     the tentacle tips and the inner ring (default: --green-accent)
 *   --pip-face  eyes and mouth
 *   --pip-body  eye highlights
 *
 * SWAPPING IN ART: set a path in MASCOT_IMAGES for an expression and that image is shown.
 * Expressions: happy, sleepy, waiting, curious, celebrating, shy.
 * Motion (idle bob, tentacle sway, blink) is CSS only, see motion.css. It stops under reduced motion.
 */

import { h, s } from './dom.js';
import { MASCOT_IMAGES } from '../config.js';

export const EXPRESSIONS = ['happy', 'sleepy', 'waiting', 'curious', 'celebrating', 'shy'];

// The body: a round head, slightly wider than tall, sitting on the tentacles.
const BODY = 'M22 60 C22 32 39 18 60 18 C81 18 98 32 98 60 C98 80 84 92 60 92 C36 92 22 80 22 60 Z';

// Five tentacles, drawn as thick round-capped strokes that curl out from under the body.
const TENTACLES = [
  'M30 84 C20 96 28 104 20 114',
  'M42 90 C36 102 44 108 40 116',
  'M60 92 C56 104 64 108 60 117',
  'M78 90 C84 102 76 108 80 116',
  'M90 84 C100 96 92 104 100 114',
];

const stroke = (d, extra = {}) =>
  s('path', { d, fill: 'none', stroke: 'var(--pip-face)', 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...extra });

// A large eye with a highlight, so it reads as alive. Rounded ovals, slightly taller than wide.
const eye = (cx, cy, rx = 6.5, ry = 8) => [
  s('ellipse', { cx, cy, rx, ry, fill: 'var(--pip-face)' }),
  s('circle', { cx: cx + rx * 0.35, cy: cy - ry * 0.35, r: rx * 0.32, fill: 'var(--pip-body)' }),
];

/** One entry per expression: head tilt, cheek strength, blink, and the face pieces. */
const FACES = {
  happy: {
    tilt: 0, cheek: 0.35, blink: true,
    face: () => [...eye(44, 56), ...eye(76, 56), stroke('M50 72 Q60 81 70 72')],
  },
  sleepy: {
    tilt: 3, cheek: 0.3, blink: false,
    face: () => [stroke('M37 60 Q44 65 51 60'), stroke('M69 60 Q76 65 83 60'), stroke('M57 74 Q60 76 63 74', { 'stroke-width': 2.4 })],
  },
  waiting: {
    tilt: 0, cheek: 0.3, blink: true,
    face: () => [...eye(44, 56, 6, 7.5), ...eye(76, 56, 6, 7.5), stroke('M54 76 H66', { 'stroke-width': 2.6 })],
  },
  curious: {
    tilt: -5, cheek: 0.3, blink: true,
    face: () => [...eye(44, 56, 5.6, 7), ...eye(76, 55, 7.6, 9.4), s('circle', { cx: 60, cy: 74, r: 2.8, fill: 'none', stroke: 'var(--pip-face)', 'stroke-width': 2.6 })],
  },
  celebrating: {
    tilt: 0, cheek: 0.5, blink: false,
    face: () => [
      stroke('M37 60 Q44 50 51 60'),
      stroke('M69 60 Q76 50 83 60'),
      s('path', { d: 'M50 68 Q60 88 70 68 Z', fill: 'var(--pip-face)' }),
    ],
    extras: () => [
      stroke('M8 44 L2 40', { stroke: 'var(--pip-body)', 'stroke-width': 2.4 }),
      stroke('M112 44 L118 40', { stroke: 'var(--pip-body)', 'stroke-width': 2.4 }),
      stroke('M60 8 L60 0', { stroke: 'var(--pip-body)', 'stroke-width': 2.4 }),
    ],
  },
  shy: {
    tilt: 4, cheek: 0.7, blink: true,
    face: () => [...eye(42, 60, 5.6, 6.8), ...eye(76, 60, 5.6, 6.8), stroke('M55 74 Q60 77 65 72', { 'stroke-width': 2.6 })],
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
  const tilt = s('g', { transform: `rotate(${spec.tilt} 60 60)` });

  tilt.append(
    // Tentacles sway as one group when idle (motion.css). The tips take the second colour.
    s(
      'g', { class: 'pip__feet' },
      ...TENTACLES.map((d, i) =>
        s('path', { d, fill: 'none', stroke: i % 2 ? 'var(--pip-b)' : 'var(--pip-a)', 'stroke-width': 8, 'stroke-linecap': 'round' }),
      ),
    ),
    s('path', { d: BODY, fill: 'var(--pip-a)' }),
    // A soft highlight on the upper left, so the head reads as round.
    s('path', { d: 'M34 40 Q38 30 50 26', fill: 'none', stroke: 'var(--pip-body)', 'stroke-width': 3, 'stroke-linecap': 'round', opacity: 0.22 }),
    s('ellipse', { cx: 32, cy: 70, rx: 6, ry: 4, fill: 'var(--pip-cheek)', opacity: spec.cheek }),
    s('ellipse', { cx: 88, cy: 70, rx: 6, ry: 4, fill: 'var(--pip-cheek)', opacity: spec.cheek }),
    s('g', { class: spec.blink ? 'pip__face pip__face--blink' : 'pip__face' }, spec.face()),
  );
  if (spec.extras) tilt.append(...spec.extras());
  bodyGroup.append(tilt);

  svg.append(s('ellipse', { cx: 60, cy: 117, rx: 26, ry: 2.6, fill: '#000', opacity: 0.3 }), bodyGroup);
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
