/**
 * public/js/lib/viewport.js
 * Purpose:  Keeps the app exactly as tall as the VISIBLE part of the screen, so the
 *           iPhone keyboard never covers the message box.
 * Used by:  main.js
 * Depends:  nothing.
 *
 * Why: iOS Safari doesn't shrink the page when the keyboard opens. It slides the page up
 * and leaves it behind the keyboard. The visualViewport API tells us the real visible
 * size, so we copy it into CSS variables (--vvh height, --vvt top offset) that the
 * layout uses (see base.css #app).
 */

export function trackViewport() {
  const root = document.documentElement;
  const vv = window.visualViewport;

  function update() {
    const height = vv ? vv.height : window.innerHeight;
    const top = vv ? vv.offsetTop : 0;
    root.style.setProperty('--vvh', `${Math.round(height)}px`);
    root.style.setProperty('--vvt', `${Math.round(top)}px`);
    // Keyboard is "open" when the visible area is much shorter than the full window.
    const keyboardOpen = window.innerHeight - height > 120;
    root.classList.toggle('keyboard-open', keyboardOpen);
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
