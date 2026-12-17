/**
 * public/js/lib/install.js
 * Purpose:  Detects whether Halfway is running on a mobile browser (the website) rather
 *           than as an installed home-screen app (standalone) or on a desktop browser,
 *           and remembers per-session dismissal of the Add-to-Home-Screen guide.
 * Used by:  main.js, screens/installGuide.js, screens/onboarding.js
 * Depends:  config.js
 */

import { STORAGE_KEYS } from '../config.js';

let dismissedInMemory = false;

/**
 * True when launched from an installed home-screen icon / PWA shell rather than a browser tab.
 */
export function isStandaloneApp(win = typeof window === 'undefined' ? null : window, nav = typeof navigator === 'undefined' ? null : navigator, doc = typeof document === 'undefined' ? null : document) {
  if (!win) return false;
  const match = typeof win.matchMedia === 'function' ? win.matchMedia.bind(win) : null;
  const standaloneMedia = Boolean(
    match && (match('(display-mode: standalone)').matches || match('(display-mode: fullscreen)').matches),
  );
  const iosStandalone = Boolean(nav && nav.standalone === true);
  const androidTwa = Boolean(doc && typeof doc.referrer === 'string' && doc.referrer.startsWith('android-app://'));
  return standaloneMedia || iosStandalone || androidTwa;
}

/**
 * Returns 'iphone' | 'android' for mobile browsers, or null on desktop/non-mobile browsers.
 */
export function detectMobilePlatform({
  userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '',
  platform = typeof navigator !== 'undefined' ? navigator.platform : '',
  maxTouchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0,
} = {}) {
  const ua = userAgent || '';
  const isIos = /iPhone|iPad|iPod/i.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1);
  if (isIos) return 'iphone';
  if (/Android/i.test(ua)) return 'android';
  if (/Mobi|Mobile/i.test(ua)) return 'iphone';
  return null;
}

/** True only on a mobile browser tab (not installed home-screen app, not desktop). */
export function isMobileWeb(env) {
  if (env && 'standalone' in env) {
    return detectMobilePlatform(env) !== null && !env.standalone;
  }
  return detectMobilePlatform(env) !== null && !isStandaloneApp();
}

export function isInstallGuideDismissed(storage = typeof window !== 'undefined' ? window.sessionStorage : null) {
  if (dismissedInMemory) return true;
  try {
    return Boolean(storage && storage.getItem(STORAGE_KEYS.INSTALL_DISMISSED) === '1');
  } catch {
    return dismissedInMemory;
  }
}

export function dismissInstallGuide(storage = typeof window !== 'undefined' ? window.sessionStorage : null) {
  dismissedInMemory = true;
  try {
    if (storage) storage.setItem(STORAGE_KEYS.INSTALL_DISMISSED, '1');
  } catch {
    // Private browsing or blocked storage: memory flag still covers this page load.
  }
}

export function resetInstallGuideDismissedForTests() {
  dismissedInMemory = false;
}

export function shouldShowInstallGuide(env) {
  return isMobileWeb(env) && !isInstallGuideDismissed();
}
