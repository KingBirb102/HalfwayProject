/**
 * public/js/lib/tz.js
 * Purpose:  Time zone helpers for the phone: detect the zone, list zones, friendly names.
 * Used by:  tz picker component, onboarding, settings.
 * Depends:  nothing (Intl is built into the browser).
 */

const FALLBACK_ZONES = [
  'Pacific/Honolulu', 'America/Anchorage', 'America/Los_Angeles', 'America/Denver', 'America/Phoenix',
  'America/Chicago', 'America/New_York', 'America/Halifax', 'America/Sao_Paulo', 'Europe/London',
  'Europe/Paris', 'Europe/Berlin', 'Europe/Athens', 'Africa/Johannesburg', 'Asia/Dubai', 'Asia/Kolkata',
  'Asia/Bangkok', 'Asia/Shanghai', 'Asia/Tokyo', 'Australia/Sydney', 'Pacific/Auckland',
];

/** The phone's own time zone, e.g. "America/New_York". */
export function detectTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/** Every zone the browser knows about (Safari 15.4+), or a short fallback list. */
export function allTimeZones() {
  try {
    if (typeof Intl.supportedValuesOf === 'function') return Intl.supportedValuesOf('timeZone');
  } catch {
    // fall through
  }
  return FALLBACK_ZONES;
}

/** "America/Argentina/Buenos_Aires" -> "Buenos Aires" */
export function cityOf(zone) {
  const last = String(zone).split('/').pop() || zone;
  return last.replace(/_/g, ' ');
}

/** "America/Argentina/Buenos_Aires" -> "America" */
export function regionOf(zone) {
  return String(zone).split('/')[0] || '';
}

function namePart(zone, style) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: style }).formatToParts(new Date());
    const part = parts.find((p) => p.type === 'timeZoneName');
    return part ? part.value : '';
  } catch {
    return '';
  }
}

/** "GMT-5" style offset, right now (so daylight saving is correct). */
export function offsetLabel(zone) {
  return namePart(zone, 'shortOffset').replace('GMT', 'UTC') || 'UTC';
}

/** "Eastern Standard Time" style name, right now. */
export function longName(zone) {
  return namePart(zone, 'long');
}

/** What time is it there right now, e.g. "3:42 PM". */
export function localTime(zone) {
  try {
    return new Intl.DateTimeFormat([], { timeZone: zone, hour: 'numeric', minute: '2-digit' }).format(new Date());
  } catch {
    return '';
  }
}
