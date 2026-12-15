/**
 * public/js/lib/viewport.js
 * Purpose:  While the keyboard is open, keeps the app as tall as the VISIBLE part of the screen
 *           so the keyboard never covers the message box. With no keyboard, the app uses the
 *           full screen (see base.css #app).
 * Used by:  main.js
 * Depends:  nothing.
 *
 * Why: iOS Safari doesn't shrink the page when the keyboard opens. It slides the page up
 * and leaves it behind the keyboard. The visualViewport API tells us the real visible
 * size, so we copy it into CSS variables (--vvh height, --vvt top offset) that the
 * layout uses (see base.css #app).
 */

/**
 * Stops double-tap zoom. iOS Safari zooms on a quick second tap; we cancel that second tap's
 * default, except inside text fields (so the cursor still moves where you tap).
 */
function blockDoubleTapZoom() {
  let lastTouchEnd = 0;
  document.addEventListener(
    'touchend',
    (event) => {
      const now = Date.now();
      const editing = event.target instanceof Element && event.target.closest('input, textarea, [contenteditable]');
      if (now - lastTouchEnd <= 350 && !editing) event.preventDefault();
      lastTouchEnd = now;
    },
    { passive: false },
  );
  document.addEventListener('dblclick', (event) => event.preventDefault());
}

export function trackViewport() {
  const root = document.documentElement;
  const vv = window.visualViewport;
  blockDoubleTapZoom();

  // Safari in a browser tab shows its bottom toolbar over the page. On the home screen it doesn't.
  const standalone = window.navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  root.classList.toggle('in-browser', !standalone);

  // Safari in a browser tab shows its bottom toolbar over the page. On the home screen it doesn't.
  const standalone = window.navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  root.classList.toggle('in-browser', !standalone);

  function update() {
    const height = vv ? vv.height : window.innerHeight;
    const top = vv ? vv.offsetTop : 0;
    // Keyboard is "open" when the visible area is much shorter than the full window.
    const keyboardOpen = window.innerHeight - height > 120;
    root.classList.toggle('keyboard-open', keyboardOpen);
    if (keyboardOpen) {
      root.style.setProperty('--vvh', `${Math.round(height)}px`);
      root.style.setProperty('--vvt', `${Math.round(top)}px`);
    } else {
      // Keyboard closed: use the full screen (100vh = the large viewport on iPhone Safari),
      // so content runs down to the bottom edge instead of stopping above the Safari bar.
      root.style.removeProperty('--vvh');
      root.style.removeProperty('--vvt');
    }
    // iOS may scroll the page itself to reveal the focused field. Undo that; we move #app instead.
    if (keyboardOpen && (window.scrollY !== 0 || document.body.scrollTop !== 0)) window.scrollTo(0, 0);
  }

  update();
  if (vv) {
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
  }
  window.addEventListener('resize', update);
  window.addEventListener('orientationchange', () => setTimeout(update, 250));
}
