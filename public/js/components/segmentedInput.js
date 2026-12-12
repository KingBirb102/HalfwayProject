/**
 * public/js/components/segmentedInput.js
 * Purpose:  The boxed input used for the couple code (8 characters).
 * Used by:  onboarding (the couple code step).
 * Depends:  dom.js
 *
 * How it works: ONE real (invisible) text input sits on top of N drawn boxes. The real
 * input gives us everything for free: the keyboard, paste, autofill, and accessibility.
 * We just copy its (cleaned) text into the boxes. It's 16px so iOS never zooms in.
 */

import { h } from '../lib/dom.js';

/**
 * @param {object} options
 * @param {number} options.length        how many boxes
 * @param {string} [options.alphabet]    allowed characters (uppercase). Omit for digits only.
 * @param {boolean} [options.mask]       show dots instead of characters (no longer used by the app)
 * @param {string} options.label         accessible name
 * @param {(value: string) => void} [options.onChange]
 * @param {(value: string) => void} [options.onComplete]  fires when the last box is filled
 */
export function segmentedInput({ length, alphabet = null, mask = false, label, onChange, onComplete }) {
  const allowed = alphabet ? new Set(alphabet) : null;
  const boxes = Array.from({ length }, () => h('span', { class: 'seg__box', 'aria-hidden': 'true' }));

  const input = h('input', {
    class: 'seg__input',
    type: 'text',
    inputmode: alphabet ? 'text' : 'numeric',
    pattern: alphabet ? null : '[0-9]*',
    autocomplete: 'off',
    autocapitalize: alphabet ? 'characters' : 'off',
    autocorrect: 'off',
    spellcheck: 'false',
    'aria-label': label,
    maxlength: 40, // generous so a pasted "K7M2-QXD4" isn't cut off before we clean it
  });

  const el = h('div', { class: `seg ${mask ? 'seg--mask' : ''}` }, h('div', { class: 'seg__boxes' }, boxes), input);

  /** Keeps only allowed characters, uppercases, and trims to the length. */
  function clean(raw) {
    let text = String(raw);
    if (alphabet) text = text.toUpperCase();
    const kept = [...text].filter((ch) => (allowed ? allowed.has(ch) : /[0-9]/.test(ch)));
    return kept.slice(0, length).join('');
  }

  function paint() {
    const value = input.value;
    const focused = document.activeElement === input;
    boxes.forEach((box, index) => {
      const ch = value[index];
      box.textContent = ch ? (mask ? '•' : ch) : '';
      box.classList.toggle('is-filled', Boolean(ch));
      box.classList.toggle('is-active', focused && index === Math.min(value.length, length - 1));
    });
  }

  let lastValue = '';
  input.addEventListener('input', () => {
    input.value = clean(input.value);
    paint();
    if (input.value !== lastValue) {
      lastValue = input.value;
      if (onChange) onChange(input.value);
      if (input.value.length === length && onComplete) onComplete(input.value);
    }
  });
  input.addEventListener('focus', paint);
  input.addEventListener('blur', paint);

  paint();

  return {
    el,
    input,
    getValue: () => input.value,
    setValue(value) {
      input.value = clean(value);
      lastValue = input.value;
      paint();
    },
    focus: () => input.focus(),
    setError(isError) {
      el.classList.toggle('seg--error', Boolean(isError));
      input.setAttribute('aria-invalid', isError ? 'true' : 'false');
    },
  };
}
