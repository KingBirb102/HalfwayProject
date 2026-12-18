/**
 * server/views.js
 * Purpose:  THE ONLY PLACE that turns database rows into payloads for a phone.
 *           It enforces THE HIDDEN-ANSWER RULE.
 * Used by:  services/state.js, ws/broadcast.js, tests/views.test.js.
 * Depends:  config.js (category names). No database, so it is easy to test.
 *
 * THE HIDDEN-ANSWER RULE
 * ----------------------
 * A message written by person X is visible to person Y only if Y has already
 * submitted their OWN 'answer' for that daily question. This covers X's answer AND
 * any chat messages X sends before Y has answered. Until then Y only learns a
 * boolean, `partnerHasAnswered`: no text, no length, no count of messages.
 *
 * Why it lives only here: if every payload is built in this one file, there is one
 * place to audit. No other file may put a message body into anything it sends.
 * The rule is checked on the server because anything sent to a phone can be read
 * by a curious person with the browser's developer tools, even if the screen hides it.
 */

import { categoryName, availableCategories } from './config.js';

/**
 * The rule itself, in one small function.
 * @param {{user_id: string}} message
 * @param {string} viewerId  who is asking
 * @param {Set<string>} answeredUserIds  everyone who has submitted an answer for this day
 */
export function canViewerSeeMessage(message, viewerId, answeredUserIds) {
  if (message.user_id === viewerId) return true; // you always see your own words
  return answeredUserIds.has(viewerId); // the partner's words need YOUR answer first
}

/** Collects who has answered from a list of message rows. */
export function collectAnsweredUserIds(messages) {
  const ids = new Set();
  for (const m of messages) {
    if (m.kind === 'answer' && !m.deleted_at) ids.add(m.user_id);
  }
  return ids;
}

const toIso = (value) => (value ? new Date(value).toISOString() : null);

/**
 * One message as the viewer should see it, or null if the viewer may not see it yet.
 * `mine` lets the phone colour bubbles (yours violet, partner's green) with no ids.
 */
export function viewMessageFor({ message, viewerId, answeredUserIds }) {
  if (message.deleted_at) return null;
  if (!canViewerSeeMessage(message, viewerId, answeredUserIds)) return null;
  return {
    id: message.id,
    kind: message.kind,
    body: message.body,
    mine: message.user_id === viewerId,
    createdAt: toIso(message.created_at),
    editedAt: toIso(message.edited_at),
  };
}

function viewQuestion(question) {
  return {
    id: question.id,
    category: question.category,
    categoryName: categoryName(question.category),
    text: question.text,
    // EXTENSION POINT (phase 2): custom questions add `fromName` here (the small "from <name>" tag).
  };
}

/**
 * Today's day as one viewer sees it.
 * @param {object} args
 * @param {{daily:object, options:object[], chosenQuestion:object|null, messages:object[]}} args.today
 * @param {{id:string, display_name:string}[]} args.members
 * @param {string} args.viewerId
 */
export function buildTodayView({ today, members, viewerId }) {
  const { daily, options, chosenQuestion, messages } = today;
  const partner = members.find((m) => m.id !== viewerId) || null;

  const answeredUserIds = collectAnsweredUserIds(messages);
  const iHaveAnswered = answeredUserIds.has(viewerId);
  const partnerHasAnswered = partner ? answeredUserIds.has(partner.id) : false;

  let chosen = null;
  if (chosenQuestion) {
    const chooser = members.find((m) => m.id === daily.chosen_by) || null;
    chosen = {
      ...viewQuestion(chosenQuestion),
      byMe: daily.chosen_by === viewerId,
      byName: chooser ? chooser.display_name : null,
      at: toIso(daily.chosen_at),
    };
  }

  // The filter below is where hidden messages are dropped.
  const visibleMessages = [];
  for (const message of messages) {
    const view = viewMessageFor({ message, viewerId, answeredUserIds });
    if (view) visibleMessages.push(view);
  }

  return {
    dailyId: daily.id,
    dayKey: typeof daily.day_key === 'string' ? daily.day_key : String(daily.day_key),
    options: options.map(viewQuestion),
    chosen,
    iHaveAnswered,
    partnerHasAnswered,
    revealed: iHaveAnswered && partnerHasAnswered,
    messages: visibleMessages,
  };
}

/**
 * One page of past days for the Messages tab, as one viewer should see it.
 * Each day goes through buildTodayView, so the hidden-answer rule is applied exactly
 * the same way as for today: no answer from you, nothing from your partner.
 * @param {{members: object[], days: object[], hasMore: boolean, viewerId: string, before?: string|null}} args
 */
export function buildHistoryView({ members, days, hasMore, viewerId, before = null }) {
  const views = days.map(({ daily, chosenQuestion, messages }) => {
    const view = buildTodayView({ today: { daily, options: [], chosenQuestion, messages }, members, viewerId });
    const { options, ...day } = view; // options are only for choosing, not for the past
    return day;
  });
  return {
    before,
    days: views,
    hasMore,
    // The cursor for the next page: the oldest day returned.
    next: views.length > 0 ? views[views.length - 1].dayKey : null,
  };
}

/**
 * The couple's category settings as one viewer sees them.
 *   available  the list from server/config.js (the phones build every toggle from this)
 *   current    slugs in effect today
 *   next       a change that starts on a later day (or null): { categories, startsOn, byMe, byName, at }
 *   chosenBy   who picked at sign-up (or null for accounts older than the feature): { byMe, name }
 * With no saved settings every category is on.
 * @param {{enabled:string[], pending:string[]|null, pendingFrom:string|null, pendingBy:string|null, pendingAt:string|null, chosenBy:string|null}} [raw]
 */
export function buildCategoriesView({ raw, members, viewerId }) {
  const available = availableCategories();
  const person = (id) => (id ? members.find((m) => m.id === id) || null : null);
  const current = raw ? raw.enabled : available.map((c) => c.slug);
  const waitingBy = raw && raw.pending ? person(raw.pendingBy) : null;
  const chooser = raw ? person(raw.chosenBy) : null;
  return {
    available,
    current,
    next: raw && raw.pending
      ? {
        categories: raw.pending,
        startsOn: raw.pendingFrom,
        byMe: Boolean(waitingBy) && waitingBy.id === viewerId,
        byName: waitingBy ? waitingBy.display_name : null,
        at: toIso(raw.pendingAt),
      }
      : null,
    chosenBy: chooser ? { byMe: chooser.id === viewerId, name: chooser.display_name } : null,
  };
}

/**
 * The full snapshot for one viewer (sent as `state`, and inside `auth_ok`).
 * @param {object} args
 * @param {{code:string, anniversary_date:string|null}} args.couple
 * @param {{id:string, display_name:string, timezone:string}[]} args.members
 * @param {object|null} args.today  null until both people have joined
 * @param {object} [args.categories]  raw category settings (see buildCategoriesView)
 * @param {string} args.viewerId
 * @param {Date} [args.serverNow]
 */
export function buildStateView({
  couple, members, today, categories, viewerId, serverNow = new Date(),
}) {
  const me = members.find((m) => m.id === viewerId);
  const partner = members.find((m) => m.id !== viewerId) || null;
  if (!me) throw new Error('viewer is not a member of this couple');

  return {
    serverTime: serverNow.toISOString(),
    couple: {
      code: couple.code,
      memberCount: members.length,
      locked: members.length >= 2,
      anniversaryDate: couple.anniversary_date || null, // EXTENSION POINT (phase 3): important days
    },
    me: { id: me.id, name: me.display_name, timezone: me.timezone },
    partner: partner ? { id: partner.id, name: partner.display_name, timezone: partner.timezone } : null,
    today: today ? buildTodayView({ today, members, viewerId }) : null,
    categories: buildCategoriesView({ raw: categories, members, viewerId }),
    // EXTENSION POINT (phase 4): partner mood goes here, e.g. `partnerMood`.
  };
}
