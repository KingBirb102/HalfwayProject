/**
 * public/js/screens/history.js
 * Purpose:  The Messages tab: every PAST day, newest first. Each day is a parchment page
 *           showing the question, both answers (when you are allowed to see them), and the
 *           chat from that day tucked behind a "read more" button.
 * Used by:  main.js (route "/history")
 * Depends:  dom.js, copy.js, state.js, actions.js, lib/mascot.js
 *
 * Nothing here decides what a person may see. The server only sends what this phone is
 * allowed to read (server/views.js, the hidden-answer rule applies to old days too), so
 * if you skipped a day, your partner's words from it simply aren't in the data.
 *
 * Today's question is NOT listed here (it lives on the Today tab). It joins this list
 * once the day has rolled over.
 *
 * EXTENSION POINT (phase 2+): search, filter by category, "favourite" a day.
 */

import { h } from '../lib/dom.js';
import { copy } from '../copy.js';
import { renderMascot } from '../lib/mascot.js';
import * as actions from '../actions.js';
import * as store from '../state.js';

/** "2026-11-19" -> "Thursday, November 19" (adds the year when it isn't this year). */
function prettyDate(dayKey) {
  const [year, month, day] = dayKey.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  const options = { weekday: 'long', month: 'long', day: 'numeric' };
  if (year !== new Date().getFullYear()) options.year = 'numeric';
  return date.toLocaleDateString(undefined, options);
}

/** A read-only chat bubble (no edit button: past days can't be changed). */
function plainBubble(message) {
  return h(
    'div',
    { class: `msg msg--${message.mine ? 'mine' : 'theirs'}` },
    h('div', { class: 'bubble' }, h('p', { class: 'bubble__text' }, message.body)),
  );
}

export function createHistory() {
  const list = h('ol', { class: 'entries' });
  const footer = h('div', { class: 'more' });
  const body = h('div', { class: 'history-body' });
  const scroller = h('div', { class: 'screen-scroll' }, body);
  const el = h(
    'main',
    { class: 'screen' },
    h('header', { class: 'screen-head' }, h('h1', { class: 'screen-title' }, copy.history.title), h('p', { class: 'lede' }, copy.history.lede)),
    scroller,
  );

  let days = []; // the days loaded so far, newest first
  let next = null; // the cursor for the next (older) page
  let hasMore = false;
  let status = 'loading'; // loading | ready | error
  let loadingMore = false;
  let destroyed = false;
  let lastDayKey = null;
  let requestNumber = 0; // so a slow, old answer can never overwrite a newer one

  const partnerName = () => {
    const server = store.getState().server;
    return server && server.partner ? server.partner.name : copy.partnerFallback;
  };

  // ---- drawing ----------------------------------------------------------
  function buildEntry(day, index) {
    const name = partnerName();
    const answers = day.messages.filter((m) => m.kind === 'answer');
    const chat = day.messages.filter((m) => m.kind === 'chat');

    const entry = h(
      'article',
      { class: `entry page ${index % 3 === 0 ? 'page--taped' : ''}` },
      h('p', { class: 'entry__date' }, prettyDate(day.dayKey)),
      h('h2', { class: 'entry__question' }, day.chosen.text),
    );

    if (answers.length > 0) {
      entry.append(
        h(
          'div',
          { class: 'quotes' },
          answers.map((m) =>
            h('div', { class: `quote quote--${m.mine ? 'mine' : 'theirs'}` }, h('span', { class: 'quote__who' }, m.mine ? copy.history.you : name), h('p', { class: 'quote__body' }, m.body)),
          ),
        ),
      );
    }

    // One short sentence for the days that weren't a full exchange.
    let note = null;
    if (!day.iHaveAnswered && day.partnerHasAnswered) note = copy.history.sealedTheirs(name);
    else if (!day.iHaveAnswered) note = copy.history.noneAnswered;
    else if (!day.partnerHasAnswered) note = copy.history.waitedTheirs(name);
    if (note) entry.append(h('p', { class: 'entry__note' }, note));

    if (chat.length > 0) {
      const thread = h('div', { class: 'entry__chat', hidden: true }, chat.map(plainBubble));
      const toggle = h('button', { class: 'btn btn--quiet btn--small entry__toggle', type: 'button', 'aria-expanded': 'false' }, copy.history.showChat(chat.length));
      toggle.addEventListener('click', () => {
        const open = thread.hidden;
        thread.hidden = !open;
        toggle.setAttribute('aria-expanded', String(open));
        toggle.textContent = open ? copy.history.hideChat : copy.history.showChat(chat.length);
      });
      entry.append(toggle, thread);
    }
    return h('li', {}, entry);
  }

  function emptyState() {
    return h(
      'div',
      { class: 'empty' },
      renderMascot('sleepy', { size: 104 }),
      h('h2', { class: 'title' }, copy.history.emptyTitle),
      h('p', { class: 'lede' }, copy.history.emptyLine),
    );
  }

  function render() {
    if (destroyed) return;
    body.replaceChildren();
    if (status === 'loading' && days.length === 0) {
      body.append(h('div', { class: 'empty' }, renderMascot('waiting', { size: 88 }), h('p', { class: 'lede' }, copy.history.loading)));
      return;
    }
    if (status === 'error' && days.length === 0) {
      body.append(
        h(
          'div',
          { class: 'empty' },
          h('p', { class: 'lede' }, copy.history.failed),
          h('button', { class: 'btn btn--small', type: 'button', onClick: () => load(true) }, copy.history.retry),
        ),
      );
      return;
    }
    if (days.length === 0) {
      body.append(emptyState());
      return;
    }
    list.replaceChildren(...days.map(buildEntry));
    footer.replaceChildren();
    if (hasMore) {
      const more = h('button', { class: 'btn btn--quiet', type: 'button', onClick: loadOlder }, copy.history.older);
      if (loadingMore) {
        more.disabled = true;
        more.textContent = copy.history.loading;
      }
      footer.append(more);
    }
    body.append(list, footer);
  }

  // ---- loading ----------------------------------------------------------
  async function load(fresh) {
    const mine = ++requestNumber;
    if (fresh) {
      status = 'loading';
      render();
    }
    try {
      const page = await actions.loadHistory(null);
      if (destroyed || mine !== requestNumber) return;
      days = page.days;
      next = page.next;
      hasMore = page.hasMore;
      status = 'ready';
    } catch {
      if (destroyed || mine !== requestNumber) return;
      status = 'error';
    }
    render();
  }

  async function loadOlder() {
    if (loadingMore || !hasMore || !next) return;
    loadingMore = true;
    render();
    try {
      const page = await actions.loadHistory(next);
      if (destroyed) return;
      days = [...days, ...page.days];
      next = page.next;
      hasMore = page.hasMore;
    } catch {
      // Keep what we have; the button comes back so they can try again.
    } finally {
      loadingMore = false;
      render();
    }
  }

  // Reload when a new day starts (yesterday's page should now appear), and once we're
  // connected if we opened this tab while offline.
  const unsubscribe = store.subscribe((state) => {
    const dayKey = state.server && state.server.today ? state.server.today.dayKey : null;
    const cameOnline = state.connection === 'online' && status === 'error';
    if ((dayKey && lastDayKey && dayKey !== lastDayKey) || cameOnline) load(false);
    if (dayKey) lastDayKey = dayKey;
  });
  const server = store.getState().server;
  lastDayKey = server && server.today ? server.today.dayKey : null;

  render();
  load(false);

  el.destroy = () => {
    destroyed = true;
    unsubscribe();
  };
  return el;
}
