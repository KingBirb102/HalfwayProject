/**
 * public/js/screens/today.js
 * Purpose:  The main screen. It draws whichever phase of the day we're in:
 *             waiting_partner  nobody to ask questions with yet (shows the code)
 *             choosing         three options, first tap decides for both
 *             answering        the question, the composer, and the depth meter
 *             sealed           your answer shown, your partner's in a sealed envelope
 *             revealed         both answers as bubbles, then live chat with inline editing
 *           (offline and "waking the server" are handled one level up, in main.js.)
 * Used by:  main.js (route "/")
 * Depends:  dom.js, copy.js, state.js, actions.js, components/*, lib/*, settings.js
 *
 * HOW REDRAWING WORKS
 *   The phase comes from the store (state.js currentPhase). When the "group" of screens
 *   changes (choosing -> answering, a new day...) the content is rebuilt, usually inside
 *   a View Transition. When only the details change (a new bubble, an edit) the message
 *   list is updated in place so nothing flickers and typed text isn't lost.
 *
 * Nothing here decides what a person may see. The server's payload already contains
 * only what this phone is allowed to know (server/views.js); we just draw it.
 */

import { h, stagger } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { copy, errorText } from '../copy.js';
import { renderMascot } from '../lib/mascot.js';
import { prefersReducedMotion, sleep, supportsViewTransitions, withViewTransition } from '../lib/motion.js';
import { TIMING } from '../config.js';
import { createBubble } from '../components/bubble.js';
import { createComposer } from '../components/composer.js';
import { createEnvelope } from '../components/envelope.js';
import { createCodeShare } from '../components/codeShare.js';
import { showToast } from '../components/toast.js';
import { openSettings } from './settings.js';
import * as actions from '../actions.js';
import * as store from '../state.js';

const groupOf = (phase) => (phase === 'sealed' || phase === 'revealed' ? 'conversation' : phase);

export function createToday() {
  // ---- fixed chrome ----------------------------------------------------
  const chipText = h('span', { class: 'chip__text' });
  const chip = h('span', { class: 'chip', role: 'status' }, h('span', { class: 'chip__dot', 'aria-hidden': 'true' }), chipText);
  const settingsButton = h('button', { class: 'icon-btn', type: 'button', 'aria-label': copy.settings.open, onClick: () => openSettings() }, icon('sliders'));
  const header = h('header', { class: 'today-head' }, h('span', { class: 'today-brand' }, copy.appName), h('div', { class: 'today-head__right' }, chip, settingsButton));

  const content = h('div', { class: 'today-content' });
  const scroller = h('div', { class: 'today-scroll' }, content);

  const composer = createComposer({
    onSend: (mode, text) => actions.sendNew(mode === 'answer' ? 'answer' : 'chat', text),
  });
  const dock = h('div', { class: 'dock', hidden: true }, composer.el);
  const el = h('main', { class: 'today' }, header, scroller, dock);

  // ---- bookkeeping -----------------------------------------------------
  let lastGroup = null;
  let lastDailyId = null;
  let lastPhase = null;
  let threadEl = null;
  let nodes = new Map(); // key -> { el, update }
  let envelope = null;
  let unlocking = false;
  let renderAgain = false;
  let loadingTimer = null;
  let destroyed = false;

  // ---- small helpers ---------------------------------------------------
  const partnerName = (server) => (server && server.partner ? server.partner.name : copy.partnerFallback);

  function nearBottom() {
    return scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 140;
  }
  function scrollToBottom(smooth = true) {
    scroller.scrollTo({ top: scroller.scrollHeight, behavior: smooth && !prefersReducedMotion() ? 'smooth' : 'auto' });
  }

  function updateChip(server, phase) {
    let text = copy.chip.alone;
    let good = false;
    if (server && server.partner) {
      const name = server.partner.name;
      const today = server.today;
      if (phase === 'choosing') text = copy.chip.notPicked(name);
      else if (phase === 'answering') {
        good = Boolean(today && today.partnerHasAnswered);
        text = good ? copy.chip.answered(name) : copy.chip.thinking(name);
      } else if (phase === 'sealed') text = copy.chip.thinking(name);
      else if (phase === 'revealed') {
        good = true;
        text = copy.chip.inChat(name);
      } else text = copy.chip.alone;
    }
    chipText.textContent = text;
    chip.classList.toggle('chip--good', good);
  }

  function questionHead(today, server) {
    const chosen = today.chosen;
    const picked = chosen.byMe ? copy.today.pickedByMe : copy.today.pickedBy(chosen.byName || partnerName(server));
    const title = h('h1', { class: 'qhead__text' }, chosen.text);
    title.dataset.vtName = 'question'; // the View Transition name is applied only while animating
    return h('div', { class: 'qhead' }, h('p', { class: 'qhead__meta' }, chosen.categoryName), title, h('p', { class: 'qhead__meta qhead__meta--soft' }, picked));
  }

  // ---- group builders --------------------------------------------------
  function buildLoading() {
    const retry = h('button', { class: 'btn btn--quiet btn--small', type: 'button', hidden: true, onClick: () => import('../socket.js').then((s) => s.request('sync', {}).catch(() => {})) }, copy.error.retry);
    clearTimeout(loadingTimer);
    loadingTimer = setTimeout(() => {
      retry.hidden = false;
    }, 8000);
    return h('div', { class: 'panel' }, renderMascot('waiting', { size: 96 }), h('p', { class: 'lede' }, copy.today.loading), retry);
  }

  function buildWaitingPartner(server) {
    const panel = h(
      'div',
      { class: 'panel' },
      h('div', { class: 'panel__pip' }, renderMascot('waiting', { size: 108 })),
      h('h1', { class: 'title' }, copy.today.waitingTitle),
      h('p', { class: 'lede' }, copy.today.waitingLede),
      createCodeShare(server.couple.code),
    );
    return stagger(panel);
  }

  function buildChoosing(today) {
    const list = h('ul', { class: 'options' });
    today.options.forEach((option) => {
      const row = h(
        'button',
        { class: 'option', type: 'button', dataset: { id: option.id } },
        h('span', { class: 'option__category' }, option.categoryName),
        h('span', { class: 'option__text' }, option.text),
      );
      row.addEventListener('click', () => pick(option.id, row, list, today.dailyId));
      list.append(h('li', {}, row));
    });
    const panel = h('div', { class: 'panel panel--top' }, h('h1', { class: 'title' }, copy.today.choosingTitle), h('p', { class: 'lede' }, copy.today.choosingLede), list);
    return stagger(panel);
  }

  async function pick(questionId, row, list, dailyId) {
    if (list.classList.contains('is-picking')) return;
    list.classList.add('is-picking');
    row.classList.add('is-picked');
    row.setAttribute('aria-busy', 'true');
    try {
      await actions.chooseQuestion(dailyId, questionId);
    } catch (err) {
      showToast(err.code === 'already_chosen' ? err.message : errorText(err), { tone: 'warn' });
    } finally {
      list.classList.remove('is-picking');
      row.classList.remove('is-picked');
      row.removeAttribute('aria-busy');
    }
  }

  function buildAnswering(today, server) {
    const panel = h(
      'div',
      { class: 'panel panel--top' },
      questionHead(today, server),
      h('div', { class: 'hint' }, renderMascot('curious', { size: 64 }), h('p', {}, copy.today.answeringLede(partnerName(server)))),
    );
    return stagger(panel);
  }

  function buildConversation(today, server) {
    threadEl = h('div', { class: 'thread', role: 'log', 'aria-live': 'polite', 'aria-relevant': 'additions' });
    nodes = new Map();
    envelope = null;
    return h('div', { class: 'panel panel--top panel--thread' }, questionHead(today, server), threadEl);
  }

  // ---- the message list ------------------------------------------------
  /** The ordered things to draw in the thread, for sealed or revealed. */
  function threadItems(phase, server) {
    const messages = store.displayMessages();
    const items = [];
    if (phase === 'revealed') {
      // Both answers first, then a divider, then the chat, so the "reveal" reads cleanly.
      messages.filter((m) => m.kind === 'answer').forEach((m) => items.push({ key: `m:${m.id}`, message: m }));
      items.push({ key: 'divider', type: 'divider' });
      messages.filter((m) => m.kind === 'chat').forEach((m) => items.push({ key: `m:${m.id}`, message: m }));
    } else {
      const sealedName = partnerName(server);
      messages.forEach((m) => {
        items.push({ key: `m:${m.id}`, message: m });
        if (m.kind === 'answer' && m.mine) items.push({ key: 'envelope', type: 'envelope', name: sealedName });
      });
    }
    return items;
  }

  function createNode(item, index) {
    if (item.type === 'divider') {
      return { el: h('div', { class: 'thread__divider' }, h('span', {}, copy.today.chatDivider)), update() {} };
    }
    if (item.type === 'envelope') {
      envelope = createEnvelope({ title: copy.today.sealedTitle(item.name), line: copy.today.sealedLine(item.name) });
      return { el: envelope.el, update() {} };
    }
    const bubble = createBubble(item.message, { animate: true, onEdit: (id, body) => actions.editMessage(id, body), onRetry: (id) => actions.retry(id) });
    bubble.el.style.setProperty('--i', String(Math.min(index, 8)));
    return bubble;
  }

  function syncThread(items) {
    const wasNear = nearBottom();
    const hadNew = items.some((item) => !nodes.has(item.key));
    const addedMine = items.some((item) => !nodes.has(item.key) && item.message && item.message.mine);

    const wanted = new Set(items.map((item) => item.key));
    for (const [key, node] of nodes) {
      if (!wanted.has(key)) {
        node.el.remove();
        nodes.delete(key);
        if (key === 'envelope') envelope = null;
      }
    }
    items.forEach((item, index) => {
      let node = nodes.get(item.key);
      if (!node) {
        node = createNode(item, index);
        nodes.set(item.key, node);
      } else if (item.message) node.update(item.message);
      const atIndex = threadEl.children[index];
      if (atIndex !== node.el) threadEl.insertBefore(node.el, atIndex || null);
    });
    if (hadNew && (wasNear || addedMine)) requestAnimationFrame(() => scrollToBottom());
  }

  // ---- composer config -------------------------------------------------
  function configureDock(phase, today, server) {
    const show = phase === 'answering' || phase === 'sealed' || phase === 'revealed';
    dock.hidden = !show;
    if (!show) return;
    if (phase === 'answering') composer.setMode({ mode: 'answer', dailyId: today.dailyId });
    else if (phase === 'sealed') composer.setMode({ mode: 'chat', dailyId: today.dailyId, note: copy.today.sealedChatNote(partnerName(server)) });
    else composer.setMode({ mode: 'chat', dailyId: today.dailyId });
  }

  // ---- rebuilding / transitions ---------------------------------------
  function mountGroup(group, state) {
    const server = state.server;
    const today = server && server.today;
    clearTimeout(loadingTimer);
    let next;
    if (group === 'waiting_partner') next = buildWaitingPartner(server);
    else if (group === 'choosing') next = buildChoosing(today);
    else if (group === 'answering') next = buildAnswering(today, server);
    else if (group === 'conversation') next = buildConversation(today, server);
    else next = buildLoading();
    content.replaceChildren(next);
    scroller.scrollTop = 0;
  }

  async function rebuild(state, phase) {
    const server = state.server;
    const group = groupOf(phase);
    const today = server && server.today;
    const sameDay = today && today.dailyId === lastDailyId;

    // The tapped option "expands" into the question heading: a shared View Transition name.
    const choosingToQuestion = lastGroup === 'choosing' && (group === 'answering' || group === 'conversation') && sameDay && today.chosen;
    if (choosingToQuestion) {
      const chosenRow = content.querySelector(`.option[data-id="${CSS.escape(today.chosen.id)}"]`);
      if (supportsViewTransitions()) {
        if (chosenRow) chosenRow.style.setProperty('view-transition-name', 'question');
        await withViewTransition(() => {
          mountGroup(group, state);
          const heading = content.querySelector('.qhead__text');
          if (heading) heading.style.setProperty('view-transition-name', 'question');
        });
        const heading = content.querySelector('.qhead__text');
        if (heading) heading.style.removeProperty('view-transition-name');
      } else {
        // No View Transitions (older iOS): fade the other options away, then swap.
        content.querySelectorAll('.option').forEach((row) => {
          if (row !== chosenRow) row.classList.add('is-leaving');
        });
        await sleep(prefersReducedMotion() ? 60 : TIMING.CHOOSE_FALLBACK_MS);
        mountGroup(group, state);
      }
    } else {
      mountGroup(group, state);
    }
  }

  async function render() {
    if (destroyed) return;
    if (unlocking) {
      renderAgain = true;
      return;
    }
    const state = store.getState();
    const server = state.server;
    const phase = store.currentPhase();
    const today = server && server.today;
    updateChip(server, phase);

    const group = groupOf(phase);
    const dailyId = today ? today.dailyId : null;
    const needsRebuild = group !== lastGroup || dailyId !== lastDailyId;

    if (needsRebuild) {
      unlocking = true; // reuse the guard so overlapping renders wait their turn
      try {
        await rebuild(state, phase);
      } finally {
        unlocking = false;
      }
      lastGroup = group;
      lastDailyId = dailyId;
    } else if (group === 'conversation' && lastPhase === 'sealed' && phase === 'revealed' && envelope) {
      // Your partner's answer just unlocked: open the envelope, then let their bubbles pop in.
      unlocking = true;
      try {
        await envelope.open();
      } finally {
        unlocking = false;
      }
    }

    // Always bring the details up to date (messages, envelope text, composer).
    const freshServer = store.getState().server;
    const freshPhase = store.currentPhase();
    if (groupOf(freshPhase) === 'conversation' && threadEl) syncThread(threadItems(freshPhase, freshServer));
    configureDock(freshPhase, freshServer && freshServer.today, freshServer);
    updateChip(freshServer, freshPhase);
    lastPhase = freshPhase;

    if (renderAgain) {
      renderAgain = false;
      render();
    }
  }

  // ---- live events -----------------------------------------------------
  const offJoined = store.on('partner_joined', (snapshot) => {
    if (snapshot.partner) showToast(copy.today.partnerJoined(snapshot.partner.name), { tone: 'good' });
  });
  const offRolled = store.on('day_rolled', () => showToast(copy.today.dayRolled));
  const offRejected = store.on('send_rejected', (err) => showToast(errorText(err), { tone: 'warn' }));
  const unsubscribe = store.subscribe(render);

  // When the keyboard opens, keep the newest message in view.
  el.addEventListener('focusin', (event) => {
    if (event.target && event.target.closest && event.target.closest('.composer')) setTimeout(() => scrollToBottom(false), 280);
  });

  render();

  el.destroy = () => {
    destroyed = true;
    clearTimeout(loadingTimer);
    unsubscribe();
    offJoined();
    offRolled();
    offRejected();
  };
  return el;
}
