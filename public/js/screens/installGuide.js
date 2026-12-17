/**
 * public/js/screens/installGuide.js
 * Purpose:  The mobile-web "Add to Home Screen" screen in the startup look.
 *           Shows a sliding iPhone / Android toggle so only one set of instructions
 *           is visible at a time, along with an interactive phone illustration.
 * Used by:  main.js (startup overlay on mobile web), screens/onboarding.js (a2hs step)
 * Depends:  dom.js, copy.js, lib/icons.js, lib/install.js
 */

import { h, stagger } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { copy } from '../copy.js';
import { detectMobilePlatform } from '../lib/install.js';

const PLATFORMS = ['iphone', 'android'];

function renderPhoneIllustration(platform) {
  const isAndroid = platform === 'android';
  const info = copy.a2hs.platforms[platform];
  const barIcon = h('span', { class: 'a2hs__share' }, icon(isAndroid ? 'more' : 'share', { size: 18 }));
  const phone = h(
    'div',
    { class: `a2hs__phone ${isAndroid ? 'a2hs__phone--android' : 'a2hs__phone--iphone'}` },
    isAndroid ? h('div', { class: 'a2hs__bar a2hs__bar--top' }, barIcon) : null,
    h('div', { class: 'a2hs__page' }),
    isAndroid ? null : h('div', { class: 'a2hs__bar' }, barIcon),
  );
  const sheet = h(
    'div',
    { class: 'a2hs__sheet' },
    h('span', { class: 'a2hs__row' }, info.sheetPrimary),
    h('span', { class: 'a2hs__row a2hs__row--dim' }, info.sheetSecondary),
  );
  return [phone, sheet];
}

function renderStep(step) {
  if (!Array.isArray(step)) return h('li', {}, step);
  return h(
    'li',
    {},
    ...step.map((part) => (typeof part === 'string' ? part : h('span', { class: 'a2hs__step-icon', 'aria-hidden': 'true' }, icon(part.icon, { size: 16 })))),
  );
}

/** Builds the lede paragraph with an underlined "web version" span. */
export function renderInstallLede() {
  return h(
    'p',
    { class: 'lede' },
    copy.a2hs.ledeBefore,
    h('span', { class: 'lede__underline' }, copy.a2hs.ledeUnderline),
    copy.a2hs.ledeAfter,
  );
}

/**
 * Builds the reusable hero + body (sliding iPhone/Android toggle + single-platform steps)
 * shared by both the mobile-web startup screen and the onboarding `a2hs` step.
 */
export function buildInstallGuideContent({ initialPlatform = detectMobilePlatform() || 'iphone' } = {}) {
  let platform = PLATFORMS.includes(initialPlatform) ? initialPlatform : 'iphone';

  const hero = h('div', { class: 'a2hs', 'aria-hidden': 'true' });
  const thumb = h('span', { class: 'platform-toggle__thumb', 'aria-hidden': 'true' });
  const buttons = new Map();
  const toggle = h('div', { class: 'platform-toggle', role: 'tablist', 'aria-label': copy.a2hs.toggleLabel, dataset: { platform } }, thumb);
  const stepsList = h('ol', { class: 'a2hs__steps', id: 'a2hs-steps-panel', role: 'tabpanel' });

  for (const id of PLATFORMS) {
    const button = h(
      'button',
      {
        class: 'platform-toggle__btn',
        id: `platform-tab-${id}`,
        type: 'button',
        role: 'tab',
        'aria-controls': 'a2hs-steps-panel',
        dataset: { platform: id },
        onClick: () => select(id),
      },
      copy.a2hs.platforms[id].label,
    );
    button.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const next = id === 'iphone' ? 'android' : 'iphone';
      select(next);
      buttons.get(next).focus();
    });
    buttons.set(id, button);
    toggle.append(button);
  }

  function select(next, animate = true) {
    platform = next;
    toggle.dataset.platform = platform;
    for (const [id, btn] of buttons) {
      const active = id === platform;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
      btn.setAttribute('tabindex', active ? '0' : '-1');
    }
    hero.replaceChildren(...renderPhoneIllustration(platform));
    stepsList.setAttribute('aria-labelledby', `platform-tab-${platform}`);
    stepsList.replaceChildren(...copy.a2hs.platforms[platform].steps.map(renderStep));
    if (animate) {
      stepsList.classList.remove('is-fade');
      void stepsList.offsetWidth;
      stepsList.classList.add('is-fade');
    }
  }

  select(platform, false);

  return {
    hero,
    body: [toggle, stepsList],
    getPlatform: () => platform,
    select,
  };
}

/**
 * Full startup-styled screen shown only on mobile browsers (not the installed app).
 * @param {{ onContinue: () => void, initialPlatform?: 'iphone' | 'android' }} options
 */
export function createInstallGuideScreen({ onContinue, initialPlatform } = {}) {
  const { hero, body } = buildInstallGuideContent({ initialPlatform });
  const later = h('button', { class: 'btn btn--quiet btn--wide a2hs__continue', type: 'button', onClick: () => onContinue && onContinue() }, copy.a2hs.next);

  const main = h(
    'div',
    { class: 'ob-main scr scr--phone' },
    h('p', { class: 'logo' }, copy.logo),
    h('div', { class: 'scr__hero' }, hero),
    h('h1', { class: 'title' }, copy.a2hs.title),
    renderInstallLede(),
    h('div', { class: 'scr__body' }, ...body),
    h('div', { class: 'scr__actions' }, later),
  );
  stagger(main);

  return h('main', { class: 'ob ob--install' }, h('div', { class: 'ob-stage' }, h('section', { class: 'ob-step is-fade' }, main)));
}
