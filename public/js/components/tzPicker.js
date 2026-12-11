/**
 * public/js/components/tzPicker.js
 * Purpose:  A searchable list of time zones with friendly names ("New York, UTC-5").
 * Used by:  onboarding (time zone step) and settings.
 * Depends:  dom.js, icons.js, lib/tz.js, copy.js
 *
 * Zones come from Intl.supportedValuesOf('timeZone'), so there's no list to maintain.
 */

import { h, clear } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { allTimeZones, cityOf, regionOf, offsetLabel, localTime } from '../lib/tz.js';
import { copy } from '../copy.js';

// Extra words people actually search for, mapped to zones.
const ALIASES = {
  'America/New_York': 'eastern et est edt new york nyc florida georgia ohio',
  'America/Chicago': 'central ct cst cdt texas illinois',
  'America/Denver': 'mountain mt mst mdt colorado utah',
  'America/Phoenix': 'arizona mst',
  'America/Los_Angeles': 'pacific pt pst pdt california seattle oregon',
  'America/Anchorage': 'alaska',
  'Pacific/Honolulu': 'hawaii',
  'Europe/London': 'uk britain england gmt bst',
  'Asia/Kolkata': 'india ist',
  'Asia/Tokyo': 'japan',
  'Asia/Seoul': 'korea',
  'Asia/Shanghai': 'china beijing',
  'Australia/Sydney': 'australia aest',
};

const MAX_ROWS = 40;

/**
 * @param {{value: string, onSelect: (zone: string) => void}} options
 */
export function createTzPicker({ value, onSelect }) {
  const entries = allTimeZones().map((zone) => ({
    zone,
    city: cityOf(zone),
    region: regionOf(zone),
    haystack: `${zone} ${cityOf(zone)} ${ALIASES[zone] || ''}`.toLowerCase().replace(/_/g, ' '),
  }));

  const list = h('ul', { class: 'tz__list', role: 'listbox', 'aria-label': copy.timezone.searchLabel });
  const search = h('input', {
    class: 'input',
    type: 'search',
    id: 'tz-search',
    placeholder: copy.timezone.searchPlaceholder,
    autocomplete: 'off',
    autocapitalize: 'off',
    autocorrect: 'off',
    spellcheck: 'false',
  });
  const el = h(
    'div',
    { class: 'tz' },
    h('label', { class: 'label', for: 'tz-search' }, copy.timezone.searchLabel),
    search,
    list,
  );

  let selected = value;

  function row(entry) {
    const isSelected = entry.zone === selected;
    return h(
      'li',
      { role: 'presentation' },
      h(
        'button',
        {
          class: `tz__row ${isSelected ? 'is-selected' : ''}`,
          type: 'button',
          role: 'option',
          'aria-selected': isSelected ? 'true' : 'false',
          onClick: () => {
            selected = entry.zone;
            onSelect(entry.zone);
            render();
          },
        },
        h('span', { class: 'tz__main' }, h('span', { class: 'tz__city' }, entry.city), h('span', { class: 'tz__meta' }, `${entry.region}, ${offsetLabel(entry.zone)}`)),
        h('span', { class: 'tz__time' }, isSelected ? icon('check', { size: 20 }) : localTime(entry.zone)),
      ),
    );
  }

  function render() {
    const query = search.value.trim().toLowerCase();
    let matches = entries;
    if (query) {
      const words = query.split(/\s+/);
      matches = entries.filter((e) => words.every((w) => e.haystack.includes(w)));
    }
    let shown = matches.slice(0, MAX_ROWS);
    // When not searching, keep the current choice at the top of the list.
    if (!query) {
      const current = entries.find((e) => e.zone === selected);
      if (current) shown = [current, ...shown.filter((e) => e.zone !== selected)];
    }
    const unique = shown;
    clear(list);
    if (unique.length === 0) {
      list.append(h('li', { class: 'tz__empty' }, copy.timezone.noMatches));
      return;
    }
    list.append(...unique.map(row));
  }

  search.addEventListener('input', render);
  render();

  return { el, focus: () => search.focus(), getValue: () => selected };
}
