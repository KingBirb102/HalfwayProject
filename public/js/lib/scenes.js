/**
 * public/js/lib/scenes.js
 * Purpose:  The big hero pictures for the startup screens. Each one is Pip (see lib/mascot.js)
 *           plus a few simple props drawn as SVG: a clock, an envelope, a ticket, a calendar,
 *           confetti. Each scene is a square box that the CSS sizes (startup.css, .scene).
 * Used by:  screens/onboarding.js, screens/wake.js.
 * Depends:  dom.js, mascot.js (renderMascot, renderPipScene).
 *
 * COLOURS are the startup palette, written out here so the pictures never depend on theme tokens:
 *   background #2C2B3B, raised card #37364B, Pip #7E6E89, button #74647F, blush #F2B177, white.
 *
 * Every scene uses a 200 x 200 drawing box for its props. Pip is placed with CSS classes
 * (.scene__pip--a, --b, --c) so a scene can change where he sits without touching the drawing.
 */

import { h, s } from './dom.js';
import { renderMascot, renderPipScene } from './mascot.js';

const C = {
  raised: '#37364B',
  line: '#7E6E89',
  button: '#74647F',
  blush: '#F2B177',
  white: '#FFFFFF',
  ink: '#3C3C52',
};

/** A square box with a prop drawing and any number of Pips placed on top of it. */
function scene({ size = 'lg', pips = [], art }, ...extra) {
  return h(
    'div',
    { class: `scene scene--${size}`, 'aria-hidden': 'true' },
    art ? svgArt(art) : null,
    ...pips.map(({ expression, place, px = 44, w = null }) =>
      // `w` = Pip's width as a percent of the picture; he then scales with it (see .scene__pip--fluid).
      h('div', { class: `scene__pip scene__pip--${place}${w ? ' scene__pip--fluid' : ''}`, style: w ? { width: `${w}%` } : null }, renderMascot(expression, { size: px }))),
    ...extra,
  );
}

function svgArt(children) {
  return s('svg', { class: 'scene__art', viewBox: '0 0 200 200', focusable: 'false' }, ...children);
}

const el = (tag, attrs, ...children) => s(tag, attrs, ...children);

// ---- The props -----------------------------------------------------------------------------

/** A clock face, with the hands in white and a blush second hand. */
function clockArt() {
  const ticks = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const r1 = i % 3 === 0 ? 68 : 74;
    ticks.push(
      el('line', {
        x1: 100 + Math.sin(a) * r1, y1: 100 - Math.cos(a) * r1,
        x2: 100 + Math.sin(a) * 82, y2: 100 - Math.cos(a) * 82,
        stroke: C.white, 'stroke-width': i % 3 === 0 ? 4 : 2, 'stroke-linecap': 'round', opacity: 0.7,
      }),
    );
  }
  return [
    el('circle', { cx: 100, cy: 100, r: 90, fill: C.raised, stroke: C.line, 'stroke-width': 6 }),
    ...ticks,
    el('line', { x1: 100, y1: 100, x2: 100, y2: 46, stroke: C.white, 'stroke-width': 6, 'stroke-linecap': 'round' }),
    el('line', { x1: 100, y1: 100, x2: 142, y2: 116, stroke: C.white, 'stroke-width': 6, 'stroke-linecap': 'round' }),
    el('line', { x1: 100, y1: 100, x2: 124, y2: 64, stroke: C.blush, 'stroke-width': 3, 'stroke-linecap': 'round' }),
    el('circle', { cx: 100, cy: 100, r: 7, fill: C.blush }),
  ];
}

function envelopeArt() {
  return [
    el('rect', { x: 26, y: 58, width: 148, height: 98, rx: 14, fill: C.white, opacity: 0.95 }),
    el('path', { d: 'M26 74 L100 124 L174 74', fill: 'none', stroke: C.line, 'stroke-width': 5, 'stroke-linejoin': 'round' }),
    el('path', { d: 'M100 52 C88 40 76 52 100 66 C124 52 112 40 100 52 Z', fill: C.blush }),
  ];
}

function ticketArt() {
  return [
    el('path', {
      d: 'M24 62 Q24 54 32 54 L168 54 Q176 54 176 62 L176 88 Q166 88 166 100 Q166 112 176 112 L176 138 Q176 146 168 146 L32 146 Q24 146 24 138 L24 112 Q34 112 34 100 Q34 88 24 88 Z',
      fill: C.button,
    }),
    el('line', { x1: 130, y1: 60, x2: 130, y2: 140, stroke: C.white, 'stroke-width': 3, 'stroke-dasharray': '4 6', opacity: 0.6 }),
  ];
}

function calendarArt() {
  return [
    el('rect', { x: 28, y: 46, width: 144, height: 124, rx: 18, fill: C.raised, stroke: C.line, 'stroke-width': 5 }),
    el('path', { d: 'M28 64 Q28 46 46 46 L154 46 Q172 46 172 64 L172 84 L28 84 Z', fill: C.button }),
    el('rect', { x: 60, y: 34, width: 8, height: 22, rx: 4, fill: C.white }),
    el('rect', { x: 132, y: 34, width: 8, height: 22, rx: 4, fill: C.white }),
    ...[0, 1, 2].flatMap((row) => [0, 1, 2].map((col) => el('circle', { cx: 56 + col * 44, cy: 110 + row * 26, r: 6, fill: row === 1 && col === 1 ? C.blush : C.white, opacity: row === 1 && col === 1 ? 1 : 0.55 }))),
  ];
}

function heartArt() {
  return [el('path', { d: 'M100 166 C30 118 22 84 40 62 C58 40 90 44 100 72 C110 44 142 40 160 62 C178 84 170 118 100 166 Z', fill: C.blush })];
}

function confettiArt() {
  const bits = [
    ['rect', { x: 30, y: 40, width: 10, height: 18, rx: 3, transform: 'rotate(-30 35 49)', fill: C.blush }],
    ['rect', { x: 150, y: 30, width: 10, height: 18, rx: 3, transform: 'rotate(25 155 39)', fill: C.white }],
    ['circle', { cx: 170, cy: 110, r: 6, fill: C.blush }],
    ['circle', { cx: 24, cy: 120, r: 5, fill: C.white }],
    ['rect', { x: 46, y: 160, width: 9, height: 16, rx: 3, transform: 'rotate(40 50 168)', fill: C.white }],
    ['rect', { x: 140, y: 168, width: 9, height: 16, rx: 3, transform: 'rotate(-20 145 176)', fill: C.blush }],
    ['circle', { cx: 100, cy: 22, r: 4, fill: C.white }],
  ];
  return bits.map(([tag, attrs]) => el(tag, attrs));
}

function speechArt() {
  return [
    // A clean rounded bubble with a tail, in the button violet (not white: it must not out-shine the heading).
    el('path', { d: 'M136 8 H170 Q186 8 186 24 V42 Q186 58 170 58 H152 L132 74 L136 58 Q118 58 118 42 V24 Q118 8 136 8 Z', fill: C.button }),
    el('text', { x: 152, y: 46, 'text-anchor': 'middle', 'font-size': 34, 'font-weight': 600, 'font-family': 'Fraunces, Georgia, serif', fill: C.white }, '?'),
  ];
}

// ---- The scenes ----------------------------------------------------------------------------

/** Welcome: two Pips and the dotted path between them. */
export function sceneWelcome() {
  return h('div', { class: 'scene scene--xl', 'aria-hidden': 'true' }, renderPipScene());
}

/** Name: Pip thinking, with a question bubble. */
export function sceneThink() {
  return scene({ size: 'focus', art: speechArt(), pips: [{ expression: 'thinking', place: 'c', px: 150, w: 70 }] });
}

/** Time zone: a clock, with Pip leaning on it. */
export function sceneClock() {
  return scene({ size: 'xl', art: clockArt(), pips: [{ expression: 'happy', place: 'b', px: 96 }] });
}

/** Log in: Pip, happy, no props. Used as a small header picture. */
export function sceneHappyPip(px = 120, expression = 'happy') {
  return h('div', { class: 'scene scene--hero', 'aria-hidden': 'true' }, renderMascot(expression, { size: px }));
}

/** Code (joining): Pip blushing, with a ticket. */
export function sceneTicket() {
  return scene({ size: 'md', art: ticketArt(), pips: [{ expression: 'blushing', place: 'b', px: 130, w: 48 }] });
}

/** Together (date): a calendar with Pip excited on top. */
export function sceneCalendar() {
  return scene({ size: 'lg', art: calendarArt(), pips: [{ expression: 'excited', place: 'a', px: 84 }] });
}

/** Share (waiting for partner): an envelope, Pip waiting. */
export function sceneEnvelope() {
  return scene({ size: 'lg', art: envelopeArt(), pips: [{ expression: 'neutral', place: 'b', px: 92 }] });
}

/** Finish, and the partner-joined moment: confetti with Pip celebrating. */
export function sceneConfetti(px = 170) {
  return scene({ size: 'xl', art: confettiArt(), pips: [{ expression: 'celebrating', place: 'c', px }] });
}

/** Together, when a heart is the picture (used on the date step for joiners). */
export function sceneHeart() {
  return scene({ size: 'md', art: heartArt(), pips: [{ expression: 'happier', place: 'c', px: 80 }] });
}

/** Choice: two Pips with a small heart between them ("starting" and "joining"). */
export function sceneDuo() {
  const heart = el('g', { transform: 'translate(76 40) scale(0.24)' }, ...heartArt());
  return scene({
    size: 'md',
    art: [heart],
    pips: [
      { expression: 'happy', place: 'd', px: 140, w: 52 },
      { expression: 'blushing', place: 'b', px: 140, w: 52 },
    ],
  });
}

/** A small Pip for the choice rows. */
export function miniPip(expression, px = 72) {
  return h('div', { class: 'choice__art', 'aria-hidden': 'true' }, renderMascot(expression, { size: px }));
}
