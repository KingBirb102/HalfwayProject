/**
 * public/js/router.js
 * Purpose:  A tiny client-side router using the URL hash (#/ and #/welcome). Hash routes
 *           need no server setup and survive refreshes on a static host.
 *           Also owns the bottom tab bar. It shows only while you are on a tab's page,
 *           so onboarding (/welcome) never has it.
 * Used by:  main.js
 * Depends:  dom.js
 *
 * EXTENSION POINT (phase 2+): register more routes with defineRoute(), and more tabs
 * with registerTab({ path, label, icon }) (e.g. Questions, Days).
 */

import { h } from './lib/dom.js';
import { icon } from './lib/icons.js';

const routes = new Map(); // path -> () => element (may have .destroy())
const tabs = []; // { path, label, icon }

let outlet = null;
let tabbar = null;
let currentPath = null;
let currentEl = null;

export function defineRoute(path, factory) {
  routes.set(path, factory);
}

/** Adds a tab: { path, label, icon }. Tabs appear in the order they are added. */
export function registerTab(tab) {
  tabs.push(tab);
  renderTabs();
}

export function mountRouter({ outletEl, tabbarEl }) {
  outlet = outletEl;
  tabbar = tabbarEl;
  window.addEventListener('hashchange', () => resolve());
  renderTabs();
}

export function currentRoute() {
  return currentPath;
}

function pathFromHash() {
  const hash = window.location.hash.replace(/^#/, '');
  return hash === '' ? '/' : hash;
}

/** Go to a route. `replace` avoids adding a history entry. */
export function navigate(path, { replace = false } = {}) {
  if (pathFromHash() === path && currentPath === path) return;
  if (replace) window.history.replaceState(null, '', `#${path}`);
  else window.history.pushState(null, '', `#${path}`);
  resolve();
}

/** Draws the route that matches the URL, replacing the previous screen. */
export function resolve() {
  const path = routes.has(pathFromHash()) ? pathFromHash() : '/';
  if (path === currentPath && currentEl) return;
  if (currentEl) {
    if (typeof currentEl.destroy === 'function') currentEl.destroy();
    currentEl.remove();
  }
  currentPath = path;
  currentEl = routes.get(path)();
  currentEl.classList.add('route', 'route--enter');
  outlet.append(currentEl);
  renderTabs();
}

function renderTabs() {
  if (!tabbar) return;
  tabbar.replaceChildren();
  // Only show the bar on a tab's own page (never on onboarding).
  const onTab = tabs.some((tab) => tab.path === currentPath);
  tabbar.hidden = !onTab;
  if (!onTab) return;
  for (const tab of tabs) {
    const current = currentPath === tab.path;
    tabbar.append(
      h(
        'a',
        { class: `tabbar__tab ${current ? 'is-current' : ''}`, href: `#${tab.path}`, 'aria-current': current ? 'page' : null },
        tab.icon ? icon(tab.icon, { size: 24 }) : null,
        h('span', {}, tab.label),
      ),
    );
  }
}
