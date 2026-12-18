/**
 * public/js/components/categoryPicker.js
 * Purpose:  The list of category toggles, used by the sign-up step and by Settings. It draws one
 *           row per category it is GIVEN (the server sends the list from server/config.js, so
 *           nothing here names a category), keeps track of which are on, and shows the
 *           "keep at least one on" message when everything has been switched off.
 * Used by:  screens/onboarding.js, screens/settings.js
 * Depends:  dom.js, copy.js
 *
 *   createCategoryPicker({ available, selected, onChange, readOnly })
 *     available  [{ slug, name, blurb }]
 *     selected   slugs that start switched on
 *     onChange   called with the list of slugs that are on, every time a switch is flipped
 *     readOnly   true shows the choices without letting them be changed (the partner's view)
 *   returns { el, getSelected(), setSelected(slugs), isValid() }
 */

import { h } from '../lib/dom.js';
import { copy } from '../copy.js';

let pickerCount = 0;

export function createCategoryPicker({
  available, selected, onChange = () => {}, readOnly = false,
}) {
  const prefix = `cat${pickerCount++}`;
  const on = new Set(selected.filter((slug) => available.some((c) => c.slug === slug)));
  const switches = new Map();
  const rows = new Map();
  const error = h('p', { class: 'field-error cat-error', role: 'alert', hidden: true }, copy.categories.needOne);

  const list = h(
    'div',
    { class: `cat-list ${readOnly ? 'is-readonly' : ''}`, role: 'group' },
    available.map(({ slug, name, blurb }) => {
      const id = `${prefix}-${slug}`;
      const button = h('button', {
        class: 'switch', type: 'button', role: 'switch', id, 'aria-checked': String(on.has(slug)), 'aria-labelledby': `${id}-label`,
        disabled: readOnly,
      });
      switches.set(slug, button);
      if (!readOnly) {
        button.addEventListener('click', () => {
          if (on.has(slug)) on.delete(slug);
          else on.add(slug);
          button.setAttribute('aria-checked', String(on.has(slug)));
          refresh();
          onChange(getSelected());
        });
      }
      const row = h(
        'div',
        { class: 'cat-row' },
        h('div', { class: 'cat-row__text', id: `${id}-label` }, h('span', { class: 'cat-row__name' }, name), blurb ? h('span', { class: 'cat-row__blurb' }, blurb) : null),
        button,
      );
      rows.set(slug, row);
      return row;
    }),
  );
  const el = h('div', { class: 'cat-picker' }, list, error);

  /** The slugs that are on, in the order the server listed them. */
  function getSelected() {
    return available.map((c) => c.slug).filter((slug) => on.has(slug));
  }

  function refresh() {
    error.hidden = readOnly || on.size > 0;
    list.classList.toggle('has-error', !error.hidden);
    for (const [slug, row] of rows) row.classList.toggle('is-off', !on.has(slug));
  }

  function setSelected(slugs) {
    on.clear();
    for (const slug of slugs) if (switches.has(slug)) on.add(slug);
    for (const [slug, button] of switches) button.setAttribute('aria-checked', String(on.has(slug)));
    refresh();
  }

  refresh();
  return { el, getSelected, setSelected, isValid: () => readOnly || on.size > 0 };
}
