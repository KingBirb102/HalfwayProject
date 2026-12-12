/**
 * public/js/screens/onboarding.js
 * Purpose:  The first-run flow, one real screen per step, with a progress bar, a back
 *           button, and directional slide transitions (back reverses them). Progress is
 *           saved in localStorage so a refresh doesn't restart it (the PIN is NOT saved).
 * Used by:  main.js (route "/welcome")
 * Depends:  dom.js, copy.js, config.js, actions.js, state.js, socket.js, segmentedInput.js,
 *           tzPicker.js, toast.js, lib/mascot.js, lib/motion.js, lib/tz.js, lib/storage.js
 *
 * STEP ORDER
 *   creators: welcome > name > choice > timezone > pin > together > share > [a2hs] > finish
 *   joiners:  welcome > name > choice > code > timezone > pin > [together] > [a2hs] > finish
 *   ([a2hs] only on iPhone Safari. "recover" is a separate screen for a new phone.)
 *
 * WHEN THE ACCOUNT IS CREATED, and why it isn't at "choice":
 * the server needs your time zone and PIN to create you, so we collect everything first
 * and make one request. For creators that is after "together" (their date goes in the
 * same request); for joiners it is right after "pin".
 *
 * THE ANNIVERSARY QUESTION: only the person who creates the couple is asked up front.
 * The joiner is asked only AFTER joining, and only if the creator skipped it (the
 * server never overwrites a date that is already set). Skipping leaves it empty
 * ("unknown"), which is perfectly valid.
 */

import { h, stagger, copyText } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { copy, errorText } from '../copy.js';
import { CODE_ALPHABET, LIMITS, STORAGE_KEYS, TIMING } from '../config.js';
import { renderMascot } from '../lib/mascot.js';
import { burst, prefersReducedMotion } from '../lib/motion.js';
import { readJson, writeJson, remove } from '../lib/storage.js';
import { detectTimeZone, cityOf, longName, offsetLabel, localTime } from '../lib/tz.js';
import { segmentedInput } from '../components/segmentedInput.js';
import { createTzPicker } from '../components/tzPicker.js';
import { showToast } from '../components/toast.js';
import * as actions from '../actions.js';
import * as store from '../state.js';

const PROGRESS_HIDDEN_ON = new Set(['welcome', 'finish', 'recover']);
const NO_BACK_ON = new Set(['welcome', 'share', 'a2hs', 'finish']);

/** True on iPhone/iPad Safari when NOT yet added to the home screen. */
export function shouldShowHomeScreenGuide() {
  const ua = navigator.userAgent || '';
  const isIos = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isOtherBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(ua);
  const standalone = window.navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  return isIos && !isOtherBrowser && !standalone;
}

/** @param {{onDone: () => void}} options */
export function createOnboarding({ onDone }) {
  const saved = readJson(STORAGE_KEYS.ONBOARDING, null) || {};
  const ob = {
    step: 'welcome',
    name: '',
    path: null, // 'create' | 'join'
    code: '',
    timezone: detectTimeZone(),
    together: null,
    accountCreated: false,
    askTogether: false, // joiners only: true if the creator skipped the date, so we ask now
    pin: '', // memory only
    codeError: '',
    nameError: '',
    ...saved,
  };
  ob.pin = '';

  // If we think the account exists but this phone isn't signed in, start over.
  if (ob.accountCreated && store.getState().auth !== 'signed_in') {
    Object.assign(ob, { step: 'welcome', accountCreated: false, path: null, code: '' });
  }

  function stepsFor() {
    const steps = ['welcome', 'name', 'choice'];
    if (ob.path === 'join') steps.push('code');
    steps.push('timezone', 'pin');
    if (ob.path === 'create' || ob.askTogether) steps.push('together');
    if (ob.path === 'create') steps.push('share');
    if (shouldShowHomeScreenGuide()) steps.push('a2hs');
    steps.push('finish');
    return steps;
  }

  // Restore position safely.
  (function fixRestoredStep() {
    const steps = stepsFor();
    if (ob.step === 'recover') return;
    if (!steps.includes(ob.step)) ob.step = 'welcome';
    const index = steps.indexOf(ob.step);
    if (!ob.accountCreated && index > steps.indexOf('pin')) ob.step = 'pin'; // the PIN isn't saved, so ask again
    // Once the account exists, never go back to the steps that collect its details.
    const lastDetailsStep = steps.indexOf(ob.path === 'create' ? 'together' : 'pin');
    if (ob.accountCreated && index <= lastDetailsStep) {
      ob.step = steps[Math.min(lastDetailsStep + 1, steps.length - 1)];
    }
  })();

  function persist() {
    const { pin, codeError, nameError, ...rest } = ob; // never save the PIN or error text
    writeJson(STORAGE_KEYS.ONBOARDING, rest);
  }

  // ---- shell: back button, progress, stage -----------------------------
  const backButton = h('button', { class: 'icon-btn ob-back', type: 'button', 'aria-label': 'Back', onClick: () => back() }, icon('back'));
  const progress = h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100' });
  const topbar = h('div', { class: 'ob-top' }, backButton, progress);
  const stage = h('div', { class: 'ob-stage' });
  const el = h('main', { class: 'ob' }, topbar, stage);

  let currentEl = null;
  let currentDestroy = null;
  let destroyed = false;

  function updateChrome() {
    const steps = stepsFor();
    const visible = !PROGRESS_HIDDEN_ON.has(ob.step);
    const track = steps.filter((id) => !PROGRESS_HIDDEN_ON.has(id));
    const position = Math.max(0, track.indexOf(ob.step)) + 1;
    topbar.classList.toggle('is-quiet', !visible);
    // Reuse the same segments between steps so the fill can animate instead of being redrawn.
    if (progress.children.length !== track.length) progress.replaceChildren(...track.map(() => h('span', { class: 'progress__seg' })));
    [...progress.children].forEach((seg, i) => seg.classList.toggle('is-done', i < position));
    progress.setAttribute('aria-valuenow', String(Math.round((position / track.length) * 100)));
    progress.setAttribute('aria-label', `Step ${position} of ${track.length}`);
    // A joiner's "together" step comes after their account exists, so there is no going back from it.
    const joinerAfterAccount = ob.step === 'together' && ob.path === 'join';
    const showBack = ob.step === 'recover' || (!NO_BACK_ON.has(ob.step) && !joinerAfterAccount);
    backButton.style.setProperty('visibility', showBack ? 'visible' : 'hidden');
  }

  function show(stepId, direction = 'forward') {
    if (destroyed) return;
    ob.step = stepId;
    persist();
    updateChrome();

    const builder = builders[stepId];
    const built = builder();
    const next = built.el;
    next.classList.add('ob-step', direction === 'none' ? 'is-fade' : `is-enter-${direction}`);

    if (currentEl) {
      const old = currentEl;
      if (currentDestroy) currentDestroy();
      old.classList.add(direction === 'back' ? 'is-leave-back' : 'is-leave-forward');
      old.setAttribute('aria-hidden', 'true');
      setTimeout(() => old.remove(), TIMING.STEP_ANIM_MS + 60);
    }
    stage.append(next);
    currentEl = next;
    currentDestroy = built.destroy || null;
    const heading = next.querySelector('h1');
    if (heading) {
      heading.setAttribute('tabindex', '-1');
      heading.focus({ preventScroll: true });
    }
  }

  function next() {
    const steps = stepsFor();
    const index = steps.indexOf(ob.step);
    show(steps[Math.min(index + 1, steps.length - 1)], 'forward');
  }

  function back() {
    if (ob.step === 'recover') return show('welcome', 'back');
    const steps = stepsFor();
    const index = steps.indexOf(ob.step);
    if (index > 0) show(steps[index - 1], 'back');
  }

  // ---- building blocks -------------------------------------------------
  function layout({ mascot, title, titleClass = 'title', lede, body = [], actions: actionList = [] }) {
    const main = h('div', { class: 'ob-main' }, mascot || null, h('h1', { class: titleClass }, title), lede ? h('p', { class: 'lede' }, lede) : null, ...body);
    stagger(main);
    const actionBar = actionList.length ? h('div', { class: 'ob-actions' }, ...actionList) : null;
    if (actionBar) actionBar.style.setProperty('--i', String(main.children.length));
    if (actionBar) actionBar.classList.add('stagger');
    return h('section', {}, main, actionBar);
  }

  const primary = (label, onClick, extra = {}) => h('button', { class: 'btn btn--wide', type: 'button', onClick, ...extra }, label);
  const quiet = (label, onClick) => h('button', { class: 'btn btn--quiet btn--wide', type: 'button', onClick }, label);
  const errorLine = () => h('p', { class: 'field-error', role: 'alert' });

  function showError(node, message) {
    node.textContent = message || '';
    node.hidden = !message;
  }

  /**
   * Creates the account on the server. Returns true on success.
   * If the server says the code or name is a problem, it sends the person back to that
   * step; any other problem goes to `onError(message)` so the current step can show it.
   */
  async function createAccount(date, onError) {
    try {
      const base = { name: ob.name, timezone: ob.timezone, pin: ob.pin };
      if (ob.path === 'create') {
        if (date) base.anniversaryDate = date;
        await actions.createCouple(base);
      } else {
        await actions.joinCouple({ ...base, code: ob.code });
        // Ask about the date only if the creator left it empty.
        const server = store.getState().server;
        ob.askTogether = !(server && server.couple && server.couple.anniversaryDate);
      }
      ob.pin = '';
      ob.accountCreated = true;
      persist();
      return true;
    } catch (err) {
      if (err.code === 'code_not_found' || err.code === 'code_locked') {
        ob.codeError = errorText(err);
        show('code', 'back');
      } else if (err.code === 'name_taken') {
        ob.nameError = errorText(err);
        show('name', 'back');
      } else {
        onError(errorText(err));
      }
      return false;
    }
  }

  // ---- the steps -------------------------------------------------------
  const builders = {
    welcome() {
      return {
        el: layout({
          mascot: h('div', { class: 'ob-pip ob-pip--big' }, renderMascot('happy', { size: 148 })),
          title: copy.appName,
          titleClass: 'display',
          lede: copy.welcome.line,
          actions: [primary(copy.welcome.start, next), quiet(copy.welcome.recover, () => show('recover', 'forward'))],
        }),
      };
    },

    name() {
      const input = h('input', { class: 'input', id: 'ob-name', type: 'text', maxlength: String(LIMITS.NAME_MAX), autocomplete: 'nickname', enterkeyhint: 'next', placeholder: copy.name.label });
      input.value = ob.name;
      const error = errorLine();
      showError(error, ob.nameError);
      const form = h('form', { class: 'ob-form', novalidate: true }, h('label', { class: 'label', for: 'ob-name' }, copy.name.label), input, error);
      const submit = () => {
        const name = input.value.replace(/\s+/g, ' ').trim();
        if (!name) return showError(error, copy.name.errorEmpty);
        ob.name = name;
        ob.nameError = '';
        persist();
        next();
      };
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        submit();
      });
      return {
        el: layout({
          mascot: h('div', { class: 'ob-pip' }, renderMascot('curious', { size: 84 })),
          title: copy.name.title,
          lede: copy.name.lede,
          body: [form],
          actions: [primary(copy.name.next, submit)],
        }),
      };
    },

    choice() {
      const option = (title, line, path) => {
        // The "back" arrow, flipped by CSS (.icon--flip) so it points forward.
        const arrow = icon('back', { size: 22 });
        arrow.classList.add('icon--flip');
        return h(
          'button',
          {
            class: 'choice',
            type: 'button',
            onClick: () => {
              ob.path = path;
              persist();
              next();
            },
          },
          h('span', { class: 'choice__text' }, h('span', { class: 'choice__title' }, title), h('span', { class: 'choice__line' }, line)),
          arrow,
        );
      };
      const list = h('div', { class: 'choices' }, option(copy.choice.createTitle, copy.choice.createLine, 'create'), option(copy.choice.joinTitle, copy.choice.joinLine, 'join'));
      return { el: layout({ title: copy.choice.title, body: [list] }) };
    },

    code() {
      const error = errorLine();
      showError(error, ob.codeError);
      const input = segmentedInput({
        length: LIMITS.CODE_LENGTH,
        alphabet: CODE_ALPHABET,
        label: copy.code.label,
        onChange: (value) => {
          button.disabled = value.length !== LIMITS.CODE_LENGTH;
          if (value.length === LIMITS.CODE_LENGTH) showError(error, '');
          input.setError(false);
        },
      });
      input.setValue(ob.code);
      const go = () => {
        if (input.getValue().length !== LIMITS.CODE_LENGTH) {
          input.setError(true);
          return showError(error, copy.code.errorShort);
        }
        ob.code = input.getValue();
        ob.codeError = '';
        persist();
        next();
      };
      const button = primary(copy.code.next, go, { disabled: input.getValue().length !== LIMITS.CODE_LENGTH });
      if (ob.codeError) input.setError(true);
      return {
        el: layout({
          mascot: h('div', { class: 'ob-pip' }, renderMascot('shy', { size: 84 })),
          title: copy.code.title,
          lede: copy.code.lede,
          body: [h('div', { class: 'ob-form' }, h('span', { class: 'label' }, copy.code.label), input.el, error)],
          actions: [button],
        }),
      };
    },

    timezone() {
      let picking = false;
      const root = h('section', {});
      const destroy = () => {};

      function render() {
        root.replaceChildren();
        const zone = ob.timezone;
        let built;
        if (!picking) {
          const info = h(
            'div',
            { class: 'tz-card' },
            h('p', { class: 'tz-card__city' }, cityOf(zone)),
            h('p', { class: 'tz-card__meta' }, `${longName(zone)}, ${offsetLabel(zone)}`),
            h('p', { class: 'tz-card__meta' }, `It's ${localTime(zone)} there right now.`),
          );
          const rule = h('div', { class: 'rule' }, h('h2', { class: 'rule__title' }, copy.timezone.ruleTitle), h('p', {}, copy.timezone.ruleBody));
          built = layout({
            title: copy.timezone.title(cityOf(zone)),
            body: [info, rule],
            actions: [
              primary(copy.timezone.yes, () => {
                persist();
                next();
              }),
              quiet(copy.timezone.change, () => {
                picking = true;
                render();
              }),
            ],
          });
        } else {
          const picker = createTzPicker({
            value: zone,
            onSelect: (chosen) => {
              ob.timezone = chosen;
              persist();
              picking = false;
              render();
            },
          });
          built = layout({
            title: copy.timezone.titleFallback,
            body: [picker.el],
            actions: [
              quiet(copy.timezone.back, () => {
                picking = false;
                render();
              }),
            ],
          });
        }
        root.append(...built.childNodes);
      }
      render();
      return { el: root, destroy };
    },

    pin() {
      const error = errorLine();
      const first = segmentedInput({ length: LIMITS.PIN_LENGTH, mask: true, label: copy.pin.label, onComplete: () => second.focus(), onChange: check });
      const second = segmentedInput({ length: LIMITS.PIN_LENGTH, mask: true, label: copy.pin.confirmLabel, onChange: check });
      const button = primary(copy.pin.next, () => finish(), { disabled: true });

      function check() {
        const a = first.getValue();
        const b = second.getValue();
        const complete = a.length === LIMITS.PIN_LENGTH && b.length === LIMITS.PIN_LENGTH;
        const matches = complete && a === b;
        button.disabled = !matches;
        second.setError(complete && !matches);
        showError(error, complete && !matches ? copy.pin.mismatch : '');
      }
      async function finish() {
        ob.pin = first.getValue(); // kept in memory only, never saved
        if (ob.path !== 'join') return next(); // creators make their account after the next step
        button.disabled = true;
        showError(error, '');
        const ok = await createAccount(null, (message) => {
          button.disabled = false;
          showError(error, message);
        });
        if (ok) next();
        return undefined;
      }
      showError(error, '');
      return {
        el: layout({
          title: copy.pin.title,
          lede: copy.pin.lede,
          body: [
            h('div', { class: 'ob-form' }, h('span', { class: 'label' }, copy.pin.label), first.el, h('span', { class: 'label' }, copy.pin.confirmLabel), second.el, error),
          ],
          actions: [button],
        }),
      };
    },

    together() {
      const input = h('input', { class: 'input', id: 'ob-date', type: 'date', max: new Date().toISOString().slice(0, 10) });
      if (ob.together) input.value = ob.together;
      const error = errorLine();
      showError(error, '');
      const buttons = [];

      async function submit(date) {
        ob.together = date || null;
        persist();
        buttons.forEach((b) => (b.disabled = true));
        showError(error, '');
        const failed = (message) => {
          buttons.forEach((b) => (b.disabled = false));
          showError(error, message);
        };

        if (ob.path === 'create') {
          // The creator's date goes in with the account.
          const ok = await createAccount(date, failed);
          if (ok) next();
          else buttons.forEach((b) => (b.disabled = false));
          return;
        }

        // A joiner already has an account. Save the date if they gave one (the server
        // only accepts it if the couple still has none).
        try {
          if (date) await actions.setAnniversary(date);
          next();
        } catch (err) {
          failed(errorText(err));
        }
      }

      const go = primary(copy.together.next, () => submit(input.value));
      const skip = quiet(copy.together.skip, () => submit(null));
      buttons.push(go, skip);
      return {
        el: layout({
          title: copy.together.title,
          lede: ob.path === 'join' ? copy.together.ledeJoiner : copy.together.lede,
          body: [h('div', { class: 'ob-form' }, h('label', { class: 'label', for: 'ob-date' }, copy.together.label), input, error)],
          actions: [go, skip],
        }),
      };
    },

    share() {
      const snapshot = () => store.getState().server;
      const code = (snapshot() && snapshot().couple.code) || '';
      const status = h('p', { class: 'share__status', role: 'status', 'aria-live': 'polite' });
      const pipHolder = h('div', { class: 'ob-pip' });
      const codeEl = h('p', { class: 'code-display', 'aria-label': code.split('').join(' ') }, code);
      const copyButton = h('button', { class: 'btn btn--small', type: 'button' }, icon('copy', { size: 18 }), copy.share.copy);
      copyButton.addEventListener('click', async () => {
        const ok = await copyText(code);
        showToast(ok ? copy.share.copied : copy.error.generic, { tone: ok ? 'good' : 'warn' });
      });
      const actionsRow = h('div', { class: 'share__actions' }, copyButton);
      if (navigator.share) {
        const shareButton = h('button', { class: 'btn btn--small btn--quiet', type: 'button' }, icon('share', { size: 18 }), copy.share.share);
        shareButton.addEventListener('click', async () => {
          try {
            await navigator.share({ text: copy.share.shareText(code) });
          } catch {
            // cancelled; nothing to do
          }
        });
        actionsRow.append(shareButton);
      }

      let timer = null;
      let joined = false;
      function render() {
        const partner = snapshot() && snapshot().partner;
        if (partner && !joined) {
          joined = true;
          pipHolder.replaceChildren(renderMascot('celebrating', { size: 96 }));
          status.textContent = `${copy.share.joined(partner.name)} ${copy.share.joinedLine}`;
          status.classList.add('is-joined');
          burst(pipHolder);
          timer = setTimeout(() => next(), prefersReducedMotion() ? 800 : TIMING.PARTNER_JOINED_PAUSE_MS);
        } else if (!partner && !joined) {
          pipHolder.replaceChildren(renderMascot('waiting', { size: 96 }));
          status.textContent = copy.share.waiting;
        }
      }
      render();
      const unsubscribe = store.subscribe(render);

      return {
        el: layout({
          mascot: pipHolder,
          title: copy.share.title,
          lede: copy.share.lede,
          body: [h('div', { class: 'share' }, h('span', { class: 'label' }, copy.share.codeLabel), h('div', { class: 'ticket page page--taped' }, codeEl), actionsRow, status)],
          actions: [quiet(copy.share.insideInstead, () => next())],
        }),
        destroy: () => {
          clearTimeout(timer);
          unsubscribe();
        },
      };
    },

    a2hs() {
      const phone = h(
        'div',
        { class: 'a2hs', 'aria-hidden': 'true' },
        h('div', { class: 'a2hs__phone' }, h('div', { class: 'a2hs__page' }), h('div', { class: 'a2hs__bar' }, h('span', { class: 'a2hs__share' }, icon('share', { size: 20 })))),
        h('div', { class: 'a2hs__sheet' }, h('span', { class: 'a2hs__row' }, 'Add to Home Screen'), h('span', { class: 'a2hs__row a2hs__row--dim' }, 'Add Bookmark')),
      );
      const steps = h('ol', { class: 'a2hs__steps' }, h('li', {}, copy.a2hs.step1), h('li', {}, copy.a2hs.step2));
      return {
        el: layout({
          title: copy.a2hs.title,
          lede: copy.a2hs.lede,
          body: [phone, steps],
          actions: [primary(copy.a2hs.done, next), quiet(copy.a2hs.next, next)],
        }),
      };
    },

    finish() {
      let timer = null;
      const go = () => {
        clearTimeout(timer);
        finishOnboarding();
      };
      timer = setTimeout(go, prefersReducedMotion() ? 1400 : TIMING.FINISH_AUTO_MS);
      return {
        el: layout({
          mascot: h('div', { class: 'ob-pip ob-pip--big' }, renderMascot('celebrating', { size: 148 })),
          title: copy.finish.title(ob.name || store.getState().server?.me?.name || ''),
          titleClass: 'display',
          lede: copy.finish.lede,
          actions: [primary(copy.finish.go, go)],
        }),
        destroy: () => clearTimeout(timer),
      };
    },

    recover() {
      const error = errorLine();
      const code = segmentedInput({ length: LIMITS.CODE_LENGTH, alphabet: CODE_ALPHABET, label: copy.code.label, onChange: refresh });
      const name = h('input', { class: 'input', id: 'rec-name', type: 'text', maxlength: String(LIMITS.NAME_MAX), autocomplete: 'nickname', placeholder: copy.recover.nameLabel });
      const pin = segmentedInput({ length: LIMITS.PIN_LENGTH, mask: true, label: copy.pin.label, onChange: refresh });
      const button = primary(copy.recover.next, submit, { disabled: true });
      name.addEventListener('input', refresh);
      code.setValue(ob.code);

      function refresh() {
        button.disabled = !(code.getValue().length === LIMITS.CODE_LENGTH && name.value.trim() && pin.getValue().length === LIMITS.PIN_LENGTH);
        showError(error, '');
      }
      async function submit() {
        button.disabled = true;
        try {
          await actions.recover({ code: code.getValue(), name: name.value.replace(/\s+/g, ' ').trim(), pin: pin.getValue() });
          finishOnboarding();
        } catch (err) {
          showError(error, errorText(err));
          button.disabled = false;
        }
      }
      showError(error, '');
      refresh();
      return {
        el: layout({
          mascot: h('div', { class: 'ob-pip' }, renderMascot('happy', { size: 84 })),
          title: copy.recover.title,
          lede: copy.recover.lede,
          body: [
            h(
              'div',
              { class: 'ob-form' },
              h('span', { class: 'label' }, copy.code.label),
              code.el,
              h('label', { class: 'label', for: 'rec-name' }, copy.recover.nameLabel),
              name,
              h('span', { class: 'label' }, copy.pin.label),
              pin.el,
              error,
            ),
          ],
          actions: [button],
        }),
      };
    },
  };

  function finishOnboarding() {
    remove(STORAGE_KEYS.ONBOARDING);
    store.setState({ onboardingActive: false });
    onDone();
  }

  store.setState({ onboardingActive: true });
  show(ob.step, 'none');

  el.destroy = () => {
    destroyed = true;
    if (currentDestroy) currentDestroy();
  };
  return el;
}
