/**
 * public/js/router.js
 * Purpose:  A tiny client-side router using the URL hash (#/ and #/welcome). Hash routes
 *           need no server setup and survive refreshes on a static host.
 *           Also owns the (future) tab bar: it stays hidden until there are 2+ tabs.
 * Used by:  main.js
 * Depends:  dom.js
 *
 * EXTENSION POINT (phase 2+): register more routes with defineRoute(), and more tabs
 * with registerTab() (e.g. Questions, History, Days). With only Today registered the tab
 * bar is not shown, so there are no dead tabs.
 */

import { h } from './lib/dom.js';

const routes = new Map(); // path -> () => element (may have .destroy())
const tabs = []; // { path, label, icon }

let outlet = null;
let tabbar = null;
let currentPath = null;
let currentEl = null;

export function defineRoute(path, factory) {
  routes.set(path, factory);
}

/** Adds a tab. The tab bar only appears once two or more exist. */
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
  tabbar.hidden = tabs.length < 2;
  if (tabs.length < 2) return;
  for (const tab of tabs) {
    tabbar.append(
      h('a', { class: `tabbar__tab ${currentPath === tab.path ? 'is-current' : ''}`, href: `#${tab.path}`, 'aria-current': currentPath === tab.path ? 'page' : null }, tab.label),
    );
  }
}
