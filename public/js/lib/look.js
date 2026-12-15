/**
 * public/js/lib/look.js
 * Purpose:  The app's two looks, and the switch between them.
 *             'new'     the soft violet look from the startup screens (Fraunces, pill buttons, grain)
 *             'classic' the original, darker look (deep purple-black, IM Fell English + Hanken Grotesk)
 *           The choice is stored on THIS phone only (localStorage), like a text-size setting: it never
 *           goes to the server. It is written onto <html data-look="..."> and the stylesheets do the rest
 *           (see css/startup.css for the token swap and css/look-new.css for the per-screen polish).
 *           The startup screens (sign-up, log in, onboarding) always use the new look.
 * Used by:  main.js (applies it at boot), screens/settings.js (the switch)
 * Depends:  storage.js
 */

import { readJson, writeJson } from './storage.js';

export const LOOK_KEY = 'halfway.look';
export const LOOKS = ['new', 'classic'];
export const DEFAULT_LOOK = 'new';

export function getLook() {
  const saved = readJson(LOOK_KEY, null);
  return LOOKS.includes(saved) ? saved : DEFAULT_LOOK;
}

/** Writes the look onto <html>, and keeps the browser's top bar colour in step with it. */
export function applyLook(look = getLook()) {
  document.documentElement.dataset.look = look;
  syncThemeColour();
}

export function setLook(look) {
  if (!LOOKS.includes(look)) return;
  writeJson(LOOK_KEY, look);
  applyLook(look);
}

// The browser paints its status bar / top edge with <meta name="theme-color">. It must match the page,
// or a different-coloured strip shows under the iPhone's Dynamic Island.
const NEW_COLOUR = '#2C2B3B';
export function syncThemeColour(startup = document.getElementById('app')?.classList.contains('is-startup')) {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) return;
  if (!meta.dataset.classicColor) meta.dataset.classicColor = meta.getAttribute('content');
  const useNew = startup || document.documentElement.dataset.look === 'new';
  meta.setAttribute('content', useNew ? NEW_COLOUR : meta.dataset.classicColor);
}
