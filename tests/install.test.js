/**
 * tests/install.test.js
 * Purpose:  Tests mobile-web vs app/desktop detection and the iPhone/Android sliding toggle
 *           on the Add-to-Home-Screen guide screen.
 * Run with: node --test tests/install.test.js
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  detectMobilePlatform,
  dismissInstallGuide,
  isInstallGuideDismissed,
  isMobileWeb,
  isStandaloneApp,
  resetInstallGuideDismissedForTests,
  shouldShowInstallGuide,
} from '../public/js/lib/install.js';
import { copy } from '../public/js/copy.js';

function createFakeDom() {
  class FakeNode {
    constructor(tag) {
      this.tagName = tag;
      this.children = [];
      this.attrs = new Map();
      this.dataset = {};
      this.style = { setProperty: () => {} };
      this.listeners = new Map();
      this._text = '';
      this.classList = {
        add: (...names) => {
          const set = new Set((this.attrs.get('class') || '').split(/\s+/).filter(Boolean));
          names.forEach((n) => set.add(n));
          this.attrs.set('class', [...set].join(' '));
        },
        remove: (...names) => {
          const set = new Set((this.attrs.get('class') || '').split(/\s+/).filter(Boolean));
          names.forEach((n) => set.delete(n));
          this.attrs.set('class', [...set].join(' '));
        },
        toggle: (name, force) => {
          const set = new Set((this.attrs.get('class') || '').split(/\s+/).filter(Boolean));
          const shouldAdd = force === undefined ? !set.has(name) : Boolean(force);
          if (shouldAdd) set.add(name);
          else set.delete(name);
          this.attrs.set('class', [...set].join(' '));
        },
        contains: (name) => (this.attrs.get('class') || '').split(/\s+/).includes(name),
      };
    }
    setAttribute(k, v) { this.attrs.set(k, String(v)); }
    getAttribute(k) { return this.attrs.get(k) ?? null; }
    append(...nodes) {
      for (const n of nodes) {
        if (typeof n === 'string') this.children.push({ textContent: n });
        else this.children.push(n);
      }
    }
    replaceChildren(...nodes) {
      this.children = [];
      this.append(...nodes);
    }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }
    click() {
      for (const fn of this.listeners.get('click') || []) fn({ target: this });
    }
    get textContent() {
      if (this._text) return this._text;
      return this.children.map((c) => c.textContent || '').join('');
    }
    set textContent(v) { this._text = String(v); }
    get offsetWidth() { return 100; }
  }

  return {
    FakeNode,
    doc: {
      createElement: (tag) => new FakeNode(tag),
      createElementNS: (_ns, tag) => new FakeNode(tag),
      createTextNode: (text) => ({ textContent: String(text) }),
    },
  };
}

function findAll(node, predicate, results = []) {
  if (!node) return results;
  if (predicate(node)) results.push(node);
  for (const child of node.children || []) findAll(child, predicate, results);
  return results;
}

test('detectMobilePlatform identifies iPhone/iPad, Android, and desktop correctly', () => {
  assert.equal(detectMobilePlatform({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1' }), 'iphone');
  assert.equal(detectMobilePlatform({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 5 }), 'iphone');
  assert.equal(detectMobilePlatform({ userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/123.0 Mobile Safari/537.36' }), 'android');
  assert.equal(detectMobilePlatform({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/123.0 Safari/537.36' }), null);
  assert.equal(detectMobilePlatform({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15', platform: 'MacIntel', maxTouchPoints: 0 }), null);
});

test('isStandaloneApp detects installed PWA modes on iOS and Android', () => {
  assert.equal(isStandaloneApp({ matchMedia: (q) => ({ matches: q === '(display-mode: standalone)' }) }, {}), true);
  assert.equal(isStandaloneApp({ matchMedia: () => ({ matches: false }) }, { standalone: true }), true);
  assert.equal(isStandaloneApp({ matchMedia: () => ({ matches: false }) }, {}, { referrer: 'android-app://com.example' }), true);
  assert.equal(isStandaloneApp({ matchMedia: () => ({ matches: false }) }, { standalone: false }, { referrer: '' }), false);
});

test('isMobileWeb and shouldShowInstallGuide only show on mobile browser, not app or desktop', () => {
  resetInstallGuideDismissedForTests();
  const iphoneWeb = { userAgent: 'iPhone Safari', standalone: false };
  const iphoneApp = { userAgent: 'iPhone Safari', standalone: true };
  const androidWeb = { userAgent: 'Android Chrome Mobile', standalone: false };
  const androidApp = { userAgent: 'Android Chrome Mobile', standalone: true };
  const desktop = { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', standalone: false };

  assert.equal(isMobileWeb(iphoneWeb), true);
  assert.equal(isMobileWeb(androidWeb), true);
  assert.equal(isMobileWeb(iphoneApp), false);
  assert.equal(isMobileWeb(androidApp), false);
  assert.equal(isMobileWeb(desktop), false);

  assert.equal(shouldShowInstallGuide(iphoneWeb), true);
  assert.equal(shouldShowInstallGuide(androidWeb), true);
  assert.equal(shouldShowInstallGuide(iphoneApp), false);
  assert.equal(shouldShowInstallGuide(desktop), false);

  const mem = new Map();
  const fakeStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  dismissInstallGuide(fakeStorage);
  assert.equal(isInstallGuideDismissed(fakeStorage), true);
  assert.equal(shouldShowInstallGuide(iphoneWeb), false);
  resetInstallGuideDismissedForTests();
});

test('installGuide renders only one platform at a time and slides between iPhone and Android', async () => {
  const { FakeNode, doc } = createFakeDom();
  const prevDoc = globalThis.document;
  const prevNode = globalThis.Node;
  globalThis.document = doc;
  globalThis.Node = FakeNode;
  try {
    const { createInstallGuideScreen } = await import('../public/js/screens/installGuide.js');
    let continued = 0;
    const screen = createInstallGuideScreen({
      initialPlatform: 'iphone',
      onContinue: () => { continued += 1; },
    });

    const toggle = findAll(screen, (n) => n.classList?.contains('platform-toggle'))[0];
    const tabs = findAll(screen, (n) => n.classList?.contains('platform-toggle__btn'));
    const stepsList = findAll(screen, (n) => n.classList?.contains('a2hs__steps'))[0];
    assert.equal(tabs.length, 2);
    assert.equal(toggle.dataset.platform, 'iphone');
    assert.equal(tabs[0].getAttribute('aria-selected'), 'true');
    assert.equal(tabs[1].getAttribute('aria-selected'), 'false');

    // Only iPhone instructions are shown initially (4 steps, with inline menu/share icons).
    const iphoneText = stepsList.children.map((li) => li.textContent);
    assert.deepEqual(iphoneText, [
      'Open this page in Safari and tap the 3 lines  to the left of the URL',
      'Click "Share" ',
      'Scroll down and choose "Add to Home Screen"',
      'Click "Add"',
    ]);
    assert.ok(findAll(stepsList.children[0], (n) => n.classList?.contains('icon--menu')).length === 1);
    assert.ok(findAll(stepsList.children[1], (n) => n.classList?.contains('icon--share')).length === 1);
    assert.ok(!iphoneText.join(' ').includes('Chrome'));

    // Click Android tab -> slides toggle and swaps to Android-only instructions.
    tabs[1].click();
    assert.equal(toggle.dataset.platform, 'android');
    assert.equal(tabs[0].getAttribute('aria-selected'), 'false');
    assert.equal(tabs[1].getAttribute('aria-selected'), 'true');
    const androidText = stepsList.children.map((li) => li.textContent);
    assert.deepEqual(androidText, copy.a2hs.platforms.android.steps);
    assert.ok(!androidText.join(' ').includes('Safari'));

    // Only the "This is a computer - Continue" button exists and triggers onContinue.
    const continueBtn = findAll(screen, (n) => n.tagName === 'button' && n.textContent === copy.a2hs.next)[0];
    assert.ok(continueBtn);
    assert.equal(findAll(screen, (n) => n.tagName === 'button' && n.textContent === 'Done, continue').length, 0);
    continueBtn.click();
    assert.equal(continued, 1);
  } finally {
    globalThis.document = prevDoc;
    globalThis.Node = prevNode;
  }
});
