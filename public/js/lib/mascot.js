/**
 * public/js/lib/mascot.js
 * Purpose:  Draws Pip, the app's companion, as an inline SVG.
 *           The drawing itself lives in lib/pip.js (plain data, so tools/build-pip.mjs can
 *           write the same art to public/assets/pip/*.svg and docs/PIP_CHARACTER_SHEET.html).
 * Used by:  onboarding, wake screen, today screen, depth meter, history.
 * Depends:  dom.js, config.js (MASCOT_IMAGES for artwork swaps), pip.js.
 *
 * EXPRESSIONS: neutral, happy, happier, sleepy, sad, excited, blushing, thinking,
 *   celebrating, sorry. The old names (waiting, curious, shy) still work, see ALIASES in pip.js.
 *
 * SWAPPING IN ART: set a path in MASCOT_IMAGES (config.js) and that image is shown instead.
 * Motion (idle bob, blink) is CSS only, see motion.css. It stops under reduced motion.
 */

import { h, s } from './dom.js';
import { MASCOT_IMAGES } from '../config.js';
import { EXPRESSIONS, pipElements, resolveExpression } from './pip.js';

export { EXPRESSIONS };

/** Turns one art element spec (see pip.js) into a real SVG element. */
function fromSpec(node) {
  const { tag, attrs, children } = node;
  return s(tag, attrs, ...children.map(fromSpec));
}

function buildSvg(expression, { size, idle, label }) {
  const parts = pipElements(expression);
  const svg = s('svg', {
    class: `pip ${idle ? 'pip--idle' : ''} pip--${parts.key}`,
    viewBox: '0 0 188 188',
    width: size,
    height: size,
    role: label ? 'img' : null,
    'aria-label': label || null,
    'aria-hidden': label ? null : 'true',
    focusable: 'false',
  });

  const body = s(
    'g',
    { class: 'pip__body' },
    ...parts.body.map(fromSpec),
    ...parts.halo.map(fromSpec),
    ...parts.cheeks.map(fromSpec),
    s('g', { class: parts.blink ? 'pip__face pip__face--blink' : 'pip__face' }, ...parts.features.map(fromSpec)),
    ...parts.extras.map(fromSpec),
  );
  svg.append(body);
  return svg;
}

/**
 * @param {string} expression one of EXPRESSIONS (old names are accepted too)
 * @param {{size?: number, idle?: boolean, label?: string}} options
 * @returns {Element}
 */
export function renderMascot(expression = 'happy', { size = 96, idle = true, label = '' } = {}) {
  const key = resolveExpression(expression);
  const imagePath = MASCOT_IMAGES[key];
  if (imagePath) {
    return h('img', { class: `pip pip--img ${idle ? 'pip--idle' : ''}`, src: imagePath, width: size, height: size, alt: label });
  }
  return buildSvg(key, { size, idle, label });
}

/**
 * The "halfway" picture for the welcome card: two Pips, one up and one down, with a dotted
 * path between them. Drawn at any size because the box has a fixed shape (CSS in startup.css).
 */
export function renderPipScene() {
  return h(
    'div',
    { class: 'pip-scene', 'aria-hidden': 'true' },
    s(
      'svg',
      { class: 'pip-scene__path', viewBox: '0 0 100 100', preserveAspectRatio: 'none', focusable: 'false' },
      s('path', { d: 'M44 42 C56 44 44 58 58 60', fill: 'none', 'vector-effect': 'non-scaling-stroke' }),
    ),
    h('div', { class: 'pip-scene__pip pip-scene__pip--top' }, renderMascot('sleepy', { size: 96 })),
    h('div', { class: 'pip-scene__pip pip-scene__pip--bottom' }, renderMascot('happy', { size: 96 })),
  );
}

/** Swaps an existing mascot element for a new expression (used by the depth meter). */
export function swapMascot(holder, expression, options) {
  holder.replaceChildren(renderMascot(expression, options));
}
