/**
 * public/js/lib/dom.js
 * Purpose:  Tiny helpers for building page elements safely.
 * Used by:  every screen and component.
 * Depends:  nothing.
 *
 * WHY THIS FILE MATTERS (XSS): everything a person types is shown with textContent
 * (here: text nodes), NEVER innerHTML. If we built HTML strings from user text, someone
 * could type <img onerror=...> and run code on the partner's phone. Text nodes can't.
 * The server's Content-Security-Policy is a second safety net, but this is the real fix.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

function appendChildren(parent, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    parent.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

/**
 * h('button', { class: 'btn', onClick: fn }, 'Label')
 * props: class, text, style (object), dataset (object), onClick (any on+Event), or attributes.
 */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  applyProps(el, props);
  appendChildren(el, children);
  return el;
}

/** Same as h() but for SVG elements. */
export function s(tag, props = {}, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  applyProps(el, props);
  appendChildren(el, children);
  return el;
}

function applyProps(el, props) {
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') el.setAttribute('class', value);
    else if (key === 'text') el.textContent = value;
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key === 'style' && typeof value === 'object') {
      // Setting styles through the CSS object model is allowed by our strict CSP.
      for (const [name, v] of Object.entries(value)) el.style.setProperty(name, String(v));
    } else if (key.startsWith('on') && typeof value === 'function') {
      el.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (value === true) el.setAttribute(key, '');
    else el.setAttribute(key, String(value));
  }
}

/** Removes all children of an element. */
export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

/** Sets --i on each child so CSS can stagger their entrance (see motion.css). */
export function stagger(container, startAt = 0) {
  [...container.children].forEach((child, index) => child.style.setProperty('--i', String(index + startAt)));
  container.classList.add('stagger');
  return container;
}

/** Copies text to the clipboard. Returns true if it worked. */
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = h('textarea', { style: { position: 'fixed', opacity: '0' }, 'aria-hidden': 'true' });
      area.value = text;
      document.body.append(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}
