/**
 * public/js/lib/icons.js
 * Purpose:  The app's own small icon set, drawn by hand as SVG paths (no icon library).
 *           All icons share one drawing style: 24px grid, 1.9px round strokes, and a
 *           slightly rounded-square feel. Colour follows the text colour (currentColor).
 * Used by:  buttons across all screens.
 * Depends:  dom.js
 */

import { s } from './dom.js';

const PATHS = {
  back: ['M15.5 5.5 L8.5 12 L15.5 18.5'],
  close: ['M6.5 6.5 L17.5 17.5', 'M17.5 6.5 L6.5 17.5'],
  copy: ['M9.5 8.5 h8 a2 2 0 0 1 2 2 v8 a2 2 0 0 1 -2 2 h-8 a2 2 0 0 1 -2 -2 v-8 a2 2 0 0 1 2 -2 z', 'M5 15.5 v-9 a2 2 0 0 1 2 -2 h8.5'],
  share: ['M12 15 V4.5', 'M8 8.2 L12 4.2 L16 8.2', 'M6 12 v6 a2 2 0 0 0 2 2 h8 a2 2 0 0 0 2 -2 v-6'],
  edit: ['M5 19 l.9 -3.8 L16.3 4.8 a1.6 1.6 0 0 1 2.3 0 l.6 .6 a1.6 1.6 0 0 1 0 2.3 L8.8 18.1 Z', 'M14.3 6.8 l2.9 2.9'],
  send: ['M12 19.5 V5.8', 'M6.2 11.4 L12 5.6 L17.8 11.4'],
  check: ['M5 12.6 L9.8 17 L19 7.2'],
  sliders: ['M4 8 h8.5', 'M17.5 8 H20', 'M4 16 h2.5', 'M11.5 16 H20'],
  // Tab bar icons: a candle (Today), a sealed letter (Messages), a key (Settings).
  candle: ['M12 2.6 C14.3 5.2 14.9 6.9 12 9 C9.1 6.9 9.7 5.2 12 2.6 Z', 'M8.6 11.5 h6.8 v8.2 h-6.8 z', 'M6.5 20.6 h11'],
  letter: ['M3.8 6 h16.4 v12 h-16.4 z', 'M4.2 6.6 L12 13 L19.8 6.6'],
  key: ['M11.4 12 H20.2', 'M17.2 12 v3.2', 'M20.2 12 v2.4'],
  retry: ['M19 12 a7 7 0 1 1 -2.1 -5', 'M19 4.8 v4.6 h-4.6'],
  menu: ['M4.5 7 h15', 'M4.5 12 h15', 'M4.5 17 h15'],
  more: [],
};

const EXTRAS = {
  key: () => [s('circle', { cx: 7.8, cy: 12, r: 3.6 })],
  sliders: () => [s('circle', { cx: 15, cy: 8, r: 2.3 }), s('circle', { cx: 9, cy: 16, r: 2.3 })],
  more: () => [
    s('circle', { cx: 12, cy: 5.5, r: 1.4, fill: 'currentColor', stroke: 'none' }),
    s('circle', { cx: 12, cy: 12, r: 1.4, fill: 'currentColor', stroke: 'none' }),
    s('circle', { cx: 12, cy: 18.5, r: 1.4, fill: 'currentColor', stroke: 'none' }),
  ],
};

/**
 * @param {string} name icon name (see PATHS)
 * @param {{size?: number}} options
 */
export function icon(name, { size = 22 } = {}) {
  const svg = s('svg', {
    class: `icon icon--${name}`,
    viewBox: '0 0 24 24',
    width: size,
    height: size,
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 1.9,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  for (const d of PATHS[name] || []) svg.append(s('path', { d }));
  if (EXTRAS[name]) svg.append(...EXTRAS[name]());
  return svg;
}
