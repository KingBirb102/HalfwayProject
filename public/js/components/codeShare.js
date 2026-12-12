/**
 * public/js/components/codeShare.js
 * Purpose:  The big couple code with "Copy" and "Share" buttons.
 * Used by:  onboarding (share step) and the Today screen's "waiting for partner" state.
 * Depends:  dom.js, icons.js, toast.js, copy.js
 *
 * Share uses the phone's native share sheet (Web Share API) when it exists.
 */

import { h, copyText } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { copy } from '../copy.js';
import { showToast } from './toast.js';

export function createCodeShare(code) {
  const display = h('p', { class: 'code-display', 'aria-label': code.split('').join(' ') }, code);
  const copyButton = h('button', { class: 'btn btn--small', type: 'button' }, icon('copy', { size: 18 }), copy.share.copy);
  copyButton.addEventListener('click', async () => {
    const ok = await copyText(code);
    showToast(ok ? copy.share.copied : copy.error.generic, { tone: ok ? 'good' : 'warn' });
  });
  const row = h('div', { class: 'share__actions' }, copyButton);
  if (navigator.share) {
    const shareButton = h('button', { class: 'btn btn--small btn--quiet', type: 'button' }, icon('share', { size: 18 }), copy.share.share);
    shareButton.addEventListener('click', async () => {
      try {
        await navigator.share({ text: copy.share.shareText(code) });
      } catch {
        // the person closed the share sheet; nothing to do
      }
    });
    row.append(shareButton);
  }
  return h('div', { class: 'share' }, h('span', { class: 'label' }, copy.share.codeLabel), h('div', { class: 'ticket page page--taped' }, display), row);
}
