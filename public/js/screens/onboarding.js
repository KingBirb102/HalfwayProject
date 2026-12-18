/**
 * public/js/screens/onboarding.js
 * Purpose:  The first-run flow, one real screen per step, with a progress bar, a back
 *           button, and directional slide transitions (back reverses them). Progress is
 *           saved in localStorage so a refresh doesn't restart it (the password is NOT saved).
 *           Also holds the separate "log in" screen for an existing account.
 * Used by:  main.js (route "/welcome")
 * Depends:  dom.js, copy.js, config.js, actions.js, state.js, socket.js, segmentedInput.js,
 *           tzPicker.js, toast.js, lib/mascot.js, lib/scenes.js, lib/motion.js, lib/tz.js, lib/storage.js
 *
 * THE LAYOUT (every step): a picture, then the words, then the buttons. Each step has its own
 * `variant` (a class on the step, see startup.css), so the pictures, sizes and alignment change
 * from screen to screen instead of repeating one template.
 *
 * STEP ORDER
 *   sign up, creator: welcome > name > choice > timezone > account > categories > together > share > [a2hs] > finish
 *   sign up, joiner:  welcome > name > choice > code > timezone > account > [together] > categories > [a2hs] > finish
 *   log in:           welcome > login   (a separate path for someone who already has an account)
 *   ([a2hs] only on iPhone Safari.)
 *
 * WHEN THE ACCOUNT IS CREATED, and why it isn't at "choice":
 * the server needs your email, password and time zone to create you, so we collect everything
 * first and make one request. For creators that is after "together" (their date goes in the
 * same request); for joiners it is right after "account".
 *
 * THE CATEGORIES STEP: the person who creates the couple chooses which question categories are on
 * (it goes in with the account, like their date). The joiner is only SHOWN that choice, read-only, after
 * joining; they can change it later in Settings. The list of categories is never written here: it
 * comes from the server's config (get_categories before an account exists, the state afterwards).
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
import { sceneWelcome, sceneThink, sceneClock, sceneHappyPip, sceneTicket, sceneCalendar, sceneEnvelope, sceneConfetti, sceneDuo, miniPip } from '../lib/scenes.js';
import { burst, prefersReducedMotion } from '../lib/motion.js';
import { readJson, writeJson, remove } from '../lib/storage.js';
import { detectTimeZone, cityOf, longName, offsetLabel, localTime } from '../lib/tz.js';
import { segmentedInput } from '../components/segmentedInput.js';
import { createTzPicker } from '../components/tzPicker.js';
import { createCategoryPicker } from '../components/categoryPicker.js';
import { showToast } from '../components/toast.js';
import * as actions from '../actions.js';
import * as store from '../state.js';

const PROGRESS_HIDDEN_ON = new Set(['welcome', 'finish', 'login']);
const NO_BACK_ON = new Set(['welcome', 'a2hs', 'finish']);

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
    categories: null, // creators: the slugs they switched on (null until they have seen the step)
    accountCreated: false,
    askTogether: false, // joiners only: true if the creator skipped the date, so we ask now
    email: '',
    password: '', // memory only, never saved
    codeError: '',
    nameError: '',
    emailError: '',
    ...saved,
  };
  ob.password = '';

  // If we think the account exists but this phone isn't signed in, start over.
  if (ob.accountCreated && store.getState().auth !== 'signed_in') {
    Object.assign(ob, { step: 'welcome', accountCreated: false, path: null, code: '' });
  }

  function stepsFor() {
    const steps = ['welcome', 'name', 'choice'];
    if (ob.path === 'join') steps.push('code');
    steps.push('timezone', 'account');
    if (ob.path === 'create') steps.push('categories'); // the creator chooses before the account is made
    if (ob.path === 'create' || ob.askTogether) steps.push('together');
    if (ob.path === 'create') steps.push('share');
    if (ob.path === 'join') steps.push('categories'); // the joiner is shown the creator's choice
    if (shouldShowHomeScreenGuide()) steps.push('a2hs');
    steps.push('finish');
    return steps;
  }

  // Restore position safely.
  (function fixRestoredStep() {
    const steps = stepsFor();
    if (ob.step === 'login') return;
    if (!steps.includes(ob.step)) ob.step = 'welcome';
    const index = steps.indexOf(ob.step);
    if (!ob.accountCreated && index > steps.indexOf('account')) ob.step = 'account'; // the password isn't saved, so ask again
    // Once the account exists, never go back to the steps that collect its details.
    const lastDetailsStep = steps.indexOf(ob.path === 'create' ? 'together' : 'account');
    // (The creator's "together" step stays reachable from the share screen: going back there just moves on.)
    const creatorTogether = ob.path === 'create' && ob.step === 'together';
    if (ob.accountCreated && index <= lastDetailsStep && !creatorTogether) {
      ob.step = steps[Math.min(lastDetailsStep + 1, steps.length - 1)];
    }
  })();

  function persist() {
    const { password, codeError, nameError, emailError, ...rest } = ob; // never save the password or error text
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
    // A joiner's "together" and "categories" steps come after their account exists, so there is no going back from them.
    const joinerAfterAccount = (ob.step === 'together' || ob.step === 'categories') && ob.path === 'join';
    const showBack = ob.step === 'login' || (!NO_BACK_ON.has(ob.step) && !joinerAfterAccount);
    backButton.style.setProperty('visibility', showBack ? 'visible' : 'hidden');
  }

  function show(stepId, direction = 'forward') {
    if (destroyed) return;
    ob.step = stepId;
    persist();
    updateChrome();
    el.dataset.step = stepId; // lets the CSS treat the first screen differently (no top bar)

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
    if (ob.step === 'login') return show('welcome', 'back');
    // The creator's account already exists once they have seen the share screen, so the steps that
    // collect its details (name, time zone, login) can't be redone. Back goes to the share screen.
    if (ob.step === 'together' && ob.path === 'create' && ob.accountCreated) return show('share', 'back');
    const steps = stepsFor();
    const index = steps.indexOf(ob.step);
    if (index > 0) show(steps[index - 1], 'back');
  }

  /**
   * "Never mind, my partner has a code instead." The creator had already made a space, so we sign
   * this phone out of it and send them to the code step as a joiner (their name and time zone are kept).
   * Note: the server has no "leave this space" yet, so the old space and its email stay on the server.
   */
  function switchToJoining() {
    Object.assign(ob, { path: 'join', accountCreated: false, code: '', codeError: '', askTogether: false, together: null, email: '', password: '', emailError: '' });
    persist(); // before signing out, so nothing restarts the flow from the wrong place
    actions.signOutLocally();
    show('code', 'back');
  }

  // ---- building blocks -------------------------------------------------
  /**
   * One step: a picture (`hero`), then the words (`title`, `lede`), then the body (inputs or
   * choices), then the buttons pinned to the bottom. `variant` picks the composition (startup.css).
   * `top` sits above everything (the small logo or a small Pip). Its `h1` is the step heading.
   */
  function layout({ variant = 'default', top = null, hero = null, title, titleClass = 'title', lede, body = [], actions: actionList = [] }) {
    const main = h(
      'div',
      { class: `ob-main scr scr--${variant}` },
      top,
      hero ? h('div', { class: 'scr__hero' }, hero) : null,
      title ? h('h1', { class: titleClass }, title) : null,
      lede ? h('p', { class: 'lede' }, lede) : null,
      body.length ? h('div', { class: 'scr__body' }, ...body) : null,
      actionList.length ? h('div', { class: 'scr__actions' }, ...actionList) : null,
    );
    stagger(main);
    return h('section', {}, main);
  }

  const primary = (label, onClick, extra = {}) => h('button', { class: 'btn btn--wide', type: 'button', onClick, ...extra }, label);
  const outline = (label, onClick) => h('button', { class: 'btn btn--outline btn--wide', type: 'button', onClick }, label);
  const quiet = (label, onClick) => h('button', { class: 'btn btn--quiet btn--wide', type: 'button', onClick }, label);
  const errorLine = () => h('p', { class: 'field-error', role: 'alert' });

  function showError(node, message) {
    node.textContent = message || '';
    node.hidden = !message;
  }

  /**
   * Creates the account on the server. Returns true on success.
   * If the server says the code, name or email is a problem, it sends the person back to
   * that step; any other problem goes to `onError(message)` so the current step can show it.
   */
  async function createAccount(date, onError) {
    try {
      const base = { name: ob.name, email: ob.email, password: ob.password, timezone: ob.timezone };
      if (ob.path === 'create') {
        if (date) base.anniversaryDate = date;
        if (Array.isArray(ob.categories) && ob.categories.length > 0) base.categories = ob.categories;
        await actions.createCouple(base);
      } else {
        await actions.joinCouple({ ...base, code: ob.code });
        // Ask about the date only if the creator left it empty.
        const server = store.getState().server;
        ob.askTogether = !(server && server.couple && server.couple.anniversaryDate);
      }
      ob.password = '';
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
      } else if (err.code === 'email_taken') {
        ob.emailError = errorText(err);
        ob.password = '';
        show('account', 'back');
      } else {
        onError(errorText(err));
      }
      return false;
    }
  }

  // ---- the steps -------------------------------------------------------
  const builders = {
    // Picture: two Pips and the path between them. Words: the tagline, big. Buttons: sign up, then log in.
    welcome() {
      return {
        el: layout({
          variant: 'welcome',
          top: h('p', { class: 'logo' }, copy.logo),
          hero: sceneWelcome(),
          title: copy.welcome.line,
          titleClass: 'headline',
          actions: [primary(copy.welcome.start, next), quiet(copy.welcome.login, () => show('login', 'forward'))],
        }),
      };
    },

    // Picture: Pip thinking, with a question bubble. Words centred. One big input, centred.
    name() {
      const input = h('input', { class: 'input input--centre', id: 'ob-name', type: 'text', maxlength: String(LIMITS.NAME_MAX), autocomplete: 'nickname', enterkeyhint: 'next', placeholder: copy.name.label });
      input.value = ob.name;
      const error = errorLine();
      showError(error, ob.nameError);
      const form = h('form', { class: 'ob-form', novalidate: true }, h('label', { class: 'label sr-only', for: 'ob-name' }, copy.name.label), input, error);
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
          variant: 'focus',
          hero: sceneThink(),
          title: copy.name.title,
          lede: copy.name.lede,
          body: [form],
          actions: [primary(copy.name.next, submit)],
        }),
      };
    },

    // Picture: two Pips and a heart. Words: centred. Two big cards low on the screen, each with a small Pip.
    choice() {
      const option = (title, line, path, expression) => {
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
          miniPip(expression, 76),
          h('span', { class: 'choice__text' }, h('span', { class: 'choice__title' }, title), h('span', { class: 'choice__line' }, line)),
          arrow,
        );
      };
      const list = h('div', { class: 'choices' }, option(copy.choice.createTitle, copy.choice.createLine, 'create', 'happy'), option(copy.choice.joinTitle, copy.choice.joinLine, 'join', 'blushing'));
      return { el: layout({ variant: 'choice', hero: sceneDuo(), title: copy.choice.title, body: [list] }) };
    },

    // Picture: a ticket, Pip blushing. Words centred. Four big code boxes.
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
          variant: 'code',
          hero: sceneTicket(),
          title: copy.code.title,
          lede: copy.code.lede,
          body: [h('div', { class: 'ob-form' }, h('span', { class: 'label label--centre' }, copy.code.label), input.el, error)],
          actions: [button],
        }),
      };
    },

    // Picture: a clock with Pip. Words: the city, big and centred. A rule card below. Two buttons.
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
            variant: 'clock',
            hero: sceneClock(),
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
            variant: 'list',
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

    // Picture: a small Pip at the top. Words: left, large. Three underlined-style fields.
    account() {
      const error = errorLine();
      const email = h('input', {
        class: 'input', id: 'ob-email', type: 'email', autocomplete: 'email', autocapitalize: 'none',
        spellcheck: 'false', inputmode: 'email', enterkeyhint: 'next', maxlength: String(LIMITS.EMAIL_MAX),
      });
      email.value = ob.email || '';
      const password = h('input', {
        class: 'input', id: 'ob-password', type: 'password', autocomplete: 'new-password',
        minlength: String(LIMITS.PASSWORD_MIN), maxlength: String(LIMITS.PASSWORD_MAX), enterkeyhint: 'next',
      });
      const confirm = h('input', {
        class: 'input', id: 'ob-password2', type: 'password', autocomplete: 'new-password',
        maxlength: String(LIMITS.PASSWORD_MAX),
      });
      const button = primary(copy.account.next, submit, { disabled: true });
      // Shown under the button while it is switched off, so nobody wonders why nothing happens.
      const hint = h('p', { class: 'account-hint', role: 'status' }, copy.account.hint);

      function check() {
        const e = email.value.trim();
        const p = password.value;
        const c = confirm.value;
        const emailLooksRight = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
        const passwordLongEnough = p.length >= LIMITS.PASSWORD_MIN;
        const matches = passwordLongEnough && p === c;
        button.disabled = !(emailLooksRight && matches);
        hint.hidden = !button.disabled;
        // Only complain about the second box once it is as long as the first and still different.
        confirm.setAttribute('aria-invalid', String(c.length >= p.length && c !== p && c.length > 0));
        showError(error, c.length > 0 && c.length >= p.length && c !== p ? copy.account.mismatch : '');
      }
      [email, password, confirm].forEach((input) => input.addEventListener('input', check));

      async function submit() {
        if (button.disabled) return undefined;
        button.disabled = true;
        showError(error, '');
        ob.email = email.value.trim();
        ob.password = password.value; // kept in memory only, never saved
        persist();
        if (ob.path !== 'join') return next(); // creators make their account after the next step
        const ok = await createAccount(null, (message) => {
          button.disabled = false;
          showError(error, message);
        });
        if (ok) next();
        return undefined;
      }

      check();
      // Shown after check(), which would otherwise clear it. Set when the server said this email is taken.
      showError(error, ob.emailError);
      ob.emailError = '';
      return {
        el: layout({
          variant: 'form',
          top: miniPip('neutral', 84),
          title: copy.account.title,
          lede: copy.account.lede,
          body: [
            h(
              'div',
              { class: 'ob-form' },
              h('label', { class: 'label', for: 'ob-email' }, copy.account.emailLabel),
              email,
              h('label', { class: 'label', for: 'ob-password' }, copy.account.passwordLabel),
              password,
              h('label', { class: 'label', for: 'ob-password2' }, copy.account.confirmLabel),
              confirm,
              error,
            ),
          ],
          actions: [hint, button],
        }),
      };
    },

    // Picture: a small Pip. Words: left. One toggle per category. The creator chooses; the joiner sees the
    // creator's choice read-only. The categories themselves come from the server's config.
    categories() {
      const joiner = ob.path === 'join';
      const root = h('section', {});
      let destroyed = false;

      const screen = ({ lede, body, actionList }) => {
        const built = layout({ variant: 'form', top: miniPip('happy', 84), title: copy.categories.title, lede, body, actions: actionList });
        root.replaceChildren(...built.childNodes);
      };

      function showReady(available, selected) {
        const server = store.getState().server;
        const chooser = (server && server.categories && server.categories.chosenBy && server.categories.chosenBy.name)
          || (server && server.partner && server.partner.name);
        const picker = createCategoryPicker({ available, selected, readOnly: joiner, onChange: () => { button.disabled = !picker.isValid(); } });
        const go = () => {
          if (!picker.isValid()) return;
          if (!joiner) {
            ob.categories = picker.getSelected();
            persist();
          }
          next();
        };
        const button = primary(joiner ? copy.categories.nextJoiner : copy.categories.next, go, { disabled: !picker.isValid() });
        screen({
          lede: joiner ? (chooser ? copy.categories.ledeJoiner(chooser) : copy.categories.ledeJoinerAlone) : copy.categories.lede,
          body: [picker.el],
          actionList: [button],
        });
      }

      function showMessage(text, retry) {
        screen({
          lede: copy.categories.lede,
          body: [h('p', { class: retry ? 'field-error' : 'field-note', role: retry ? 'alert' : 'status' }, text)],
          actionList: retry ? [primary(copy.categories.retry, retry)] : [],
        });
      }

      async function loadForCreator() {
        showMessage(copy.categories.loading, null);
        try {
          const available = await actions.fetchCategories();
          if (destroyed) return;
          const known = new Set(available.map((c) => c.slug));
          const kept = Array.isArray(ob.categories) ? ob.categories.filter((slug) => known.has(slug)) : [];
          showReady(available, kept.length > 0 ? kept : available.map((c) => c.slug)); // everything on to begin with
        } catch {
          if (!destroyed) showMessage(copy.categories.loadFailed, loadForCreator);
        }
      }

      if (joiner) {
        const info = store.getState().server && store.getState().server.categories;
        showReady(info ? info.available : [], info ? info.current : []);
      } else {
        loadForCreator();
      }
      return { el: root, destroy: () => { destroyed = true; } };
    },

    // Picture: a calendar with Pip excited. Words: centred. One date field.
    together() {
      const input = h('input', { class: 'input input--centre', id: 'ob-date', type: 'date', max: new Date().toISOString().slice(0, 10) });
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

        if (ob.path === 'create' && ob.accountCreated) {
          // Came back from the share screen: the account already exists, so only save a date if there is one.
          try {
            if (date) await actions.setAnniversary(date);
            next();
          } catch (err) {
            failed(errorText(err));
          }
          return;
        }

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
          variant: 'date',
          hero: sceneCalendar(),
          title: copy.together.title,
          lede: ob.path === 'join' ? copy.together.ledeJoiner : copy.together.lede,
          body: [h('div', { class: 'ob-form' }, h('label', { class: 'label label--centre', for: 'ob-date' }, copy.together.label), input, error)],
          actions: [go, skip],
        }),
      };
    },

    // Picture: an envelope with Pip waiting, which becomes confetti and Pip celebrating when the
    // partner joins. Words: centred. A ticket card with the code. Copy and share buttons.
    share() {
      const snapshot = () => store.getState().server;
      const code = (snapshot() && snapshot().couple.code) || '';
      const status = h('p', { class: 'share__status', role: 'status', 'aria-live': 'polite' });
      const heroSlot = h('div', { class: 'share__hero' }, sceneEnvelope());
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
          heroSlot.replaceChildren(sceneConfetti());
          status.textContent = `${copy.share.joined(partner.name)} ${copy.share.joinedLine}`;
          status.classList.add('is-joined');
          burst(heroSlot);
          timer = setTimeout(() => next(), prefersReducedMotion() ? 800 : TIMING.PARTNER_JOINED_PAUSE_MS);
        } else if (!partner && !joined) {
          status.textContent = copy.share.waiting;
        }
      }
      render();
      const unsubscribe = store.subscribe(render);

      return {
        el: layout({
          variant: 'share',
          hero: heroSlot,
          title: copy.share.title,
          lede: copy.share.lede,
          body: [h('div', { class: 'ticket-card' }, h('span', { class: 'label label--centre' }, copy.share.codeLabel), codeEl), actionsRow, status],
          // Back and "wait inside" share one row, so this screen needs no scrolling on a phone.
          actions: [
            h(
              'div',
              { class: 'ob-linkrow' },
              h('button', { class: 'btn btn--quiet', type: 'button', onClick: () => back() }, copy.share.back),
              h('button', { class: 'btn btn--quiet', type: 'button', onClick: () => next() }, copy.share.insideInstead),
            ),
            h('button', { class: 'btn btn--quiet ob-neverminds', type: 'button', onClick: () => switchToJoining() }, copy.share.partnerHasCode),
          ],
        }),
        destroy: () => {
          clearTimeout(timer);
          unsubscribe();
        },
      };
    },

    // Picture: a phone with the "Add to Home Screen" sheet. Words: left. Numbered steps.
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
          variant: 'phone',
          hero: phone,
          title: copy.a2hs.title,
          lede: copy.a2hs.lede,
          body: [steps],
          actions: [primary(copy.a2hs.done, next), quiet(copy.a2hs.next, next)],
        }),
      };
    },

    // Picture: confetti with Pip celebrating, large. Words: centred and big.
    finish() {
      let timer = null;
      const go = () => {
        clearTimeout(timer);
        finishOnboarding();
      };
      timer = setTimeout(go, prefersReducedMotion() ? 1400 : TIMING.FINISH_AUTO_MS);
      return {
        el: layout({
          variant: 'celebrate',
          hero: sceneConfetti(200),
          title: copy.finish.title(ob.name || store.getState().server?.me?.name || ''),
          titleClass: 'display',
          lede: copy.finish.lede,
          actions: [primary(copy.finish.go, go)],
        }),
        destroy: () => clearTimeout(timer),
      };
    },

    // Picture: a big excited Pip at the top. Words: left. Two fields. Log in button.
    login() {
      const error = errorLine();
      const email = h('input', {
        class: 'input', id: 'login-email', type: 'email', autocomplete: 'email', autocapitalize: 'none',
        spellcheck: 'false', inputmode: 'email', enterkeyhint: 'next', maxlength: String(LIMITS.EMAIL_MAX),
      });
      const password = h('input', {
        class: 'input', id: 'login-password', type: 'password', autocomplete: 'current-password',
        maxlength: String(LIMITS.PASSWORD_MAX), enterkeyhint: 'go',
      });
      const button = primary(copy.login.next, submit, { disabled: true });
      email.addEventListener('input', refresh);
      password.addEventListener('input', refresh);
      password.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && !button.disabled) submit();
      });

      function refresh() {
        button.disabled = !(email.value.trim() && password.value);
        showError(error, '');
      }
      async function submit() {
        if (button.disabled) return;
        button.disabled = true;
        try {
          await actions.login({ email: email.value.trim(), password: password.value });
          password.value = '';
          finishOnboarding();
        } catch (err) {
          password.value = ''; // retype it; the email stays
          refresh(); // clears the error line, so the message is set after it
          showError(error, errorText(err));
        }
      }
      showError(error, '');
      return {
        el: layout({
          variant: 'login',
          hero: sceneHappyPip(190, 'excited'),
          title: copy.login.title,
          lede: copy.login.lede,
          body: [
            h(
              'div',
              { class: 'ob-form' },
              h('label', { class: 'label', for: 'login-email' }, copy.login.emailLabel),
              email,
              h('label', { class: 'label', for: 'login-password' }, copy.login.passwordLabel),
              password,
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
