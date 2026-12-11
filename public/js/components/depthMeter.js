/**
 * public/js/components/depthMeter.js
 * Purpose:  The "depth meter" under the answer box. It fills as you write more
 *           (4 levels, thresholds in config.js DEPTH_LEVELS), with a playful label that
 *           nudges you to write a bit more, and a small celebration at the top level.
 * Used by:  components/composer.js
 * Depends:  dom.js, config.js, copy.js, lib/mascot.js, lib/motion.js
 *
 * The fill is ONE element scaled with transform (cheap and smooth). The label is a
 * polite live region, updated only when the LEVEL changes (not on every keystroke) so
 * screen readers aren't flooded.
 */

import { h } from '../lib/dom.js';
import { DEPTH_LEVELS } from '../config.js';
import { copy } from '../copy.js';
import { renderMascot } from '../lib/mascot.js';
import { burst } from '../lib/motion.js';

const LEVEL_COUNT = DEPTH_LEVELS.length;

/** Which level (0-3) does this many characters reach? */
export function levelFor(length) {
  let level = 0;
  DEPTH_LEVELS.forEach((minimum, index) => {
    if (length >= minimum) level = index;
  });
  return level;
}

/** How full the bar is (0 to 1): each level owns an equal quarter, filled smoothly inside it. */
export function progressFor(length) {
  if (length <= 0) return 0;
  const level = levelFor(length);
  if (level >= LEVEL_COUNT - 1) return 1;
  const start = DEPTH_LEVELS[level];
  const end = DEPTH_LEVELS[level + 1];
  const within = (length - start) / (end - start);
  return Math.max(0.04, (level + within) / LEVEL_COUNT);
}

export function createDepthMeter() {
  const fill = h('div', { class: 'meter__fill' });
  const ticks = Array.from({ length: LEVEL_COUNT - 1 }, (_, i) => h('span', { class: 'meter__tick', style: { '--at': `${((i + 1) / LEVEL_COUNT) * 100}%` } }));
  const track = h('div', { class: 'meter__track' }, fill, ticks);
  const label = h('span', { class: 'meter__label', 'aria-live': 'polite' });
  const nudge = h('span', { class: 'meter__nudge' });
  const pip = h('div', { class: 'meter__pip' });
  const el = h('div', { class: 'meter', role: 'group', 'aria-label': 'How much you have written' }, pip, h('div', { class: 'meter__body' }, label, track, nudge));

  let currentLevel = -1;

  function showLevel(level) {
    label.textContent = copy.depth[level].label;
    nudge.textContent = copy.depthNudges[level];
    pip.replaceChildren(renderMascot(copy.depth[level].pip, { size: 44 }));
    el.dataset.level = String(level);
  }

  showLevel(0);
  currentLevel = 0;

  return {
    el,
    update(length) {
      fill.style.setProperty('--p', String(progressFor(length)));
      const level = levelFor(length);
      if (level === currentLevel) return;
      const wasBelowTop = currentLevel < LEVEL_COUNT - 1;
      currentLevel = level;
      showLevel(level);
      if (level === LEVEL_COUNT - 1 && wasBelowTop) burst(pip); // small celebration at the top
    },
  };
}
