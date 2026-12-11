/**
 * tests/time.test.js
 * Purpose:  Tests THE DAY-KEY RULE: the couple's "today" follows the EARLIEST time zone.
 * Run with: npm test
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeDayKey, getOffsetMinutes, dateKeyInZone, isValidTimeZone } from '../server/services/time.js';

const NY = 'America/New_York';
const LA = 'America/Los_Angeles';

test('offsets follow daylight saving (never hard-coded)', () => {
  assert.equal(getOffsetMinutes(NY, new Date('2026-01-15T12:00:00Z')), -300); // EST
  assert.equal(getOffsetMinutes(NY, new Date('2026-07-15T12:00:00Z')), -240); // EDT
  assert.equal(getOffsetMinutes(LA, new Date('2026-01-15T12:00:00Z')), -480); // PST
  assert.equal(getOffsetMinutes('Asia/Kolkata', new Date('2026-01-15T12:00:00Z')), 330);
});

test('NY + LA: the day does NOT change at midnight Eastern, only at midnight Pacific (3 AM Eastern)', () => {
  // 11:59 PM Pacific on Nov 18 = 02:59 AM Eastern on Nov 19. Pacific is still on the 18th.
  assert.equal(computeDayKey([NY, LA], new Date('2026-11-19T07:59:00Z')), '2026-11-18');
  // Midnight Pacific = 03:00 Eastern. The day flips for both.
  assert.equal(computeDayKey([NY, LA], new Date('2026-11-19T08:00:00Z')), '2026-11-19');
  // Midnight Eastern (05:00Z) is NOT enough.
  assert.equal(computeDayKey([NY, LA], new Date('2026-11-19T05:00:00Z')), '2026-11-18');
});

test('order of the zones in the list does not matter', () => {
  const now = new Date('2026-11-19T06:00:00Z');
  assert.equal(computeDayKey([NY, LA], now), computeDayKey([LA, NY], now));
});

test('works across daylight saving where only one place has changed', () => {
  // 2026-03-15 is just after US DST begins, but London has not changed yet.
  const now = new Date('2026-03-15T23:30:00Z');
  const london = 'Europe/London'; // UTC+0 now
  assert.equal(computeDayKey([NY, london], now), dateKeyInZone(NY, now)); // NY (UTC-4) is earlier than London (UTC+0)
});

test('a single member uses their own zone', () => {
  const now = new Date('2026-11-19T04:00:00Z');
  assert.equal(computeDayKey([NY], now), '2026-11-18'); // 11 PM Nov 18 in New York
  assert.equal(computeDayKey(['Asia/Tokyo'], now), '2026-11-19');
});

test('empty or invalid zone lists fall back to UTC', () => {
  const now = new Date('2026-11-19T04:00:00Z');
  assert.equal(computeDayKey([], now), '2026-11-19');
  assert.equal(computeDayKey(['Not/AZone'], now), '2026-11-19');
  assert.equal(computeDayKey(['Not/AZone', NY], now), '2026-11-18'); // ignores the bad one
});

test('month and year boundaries', () => {
  assert.equal(computeDayKey([NY, LA], new Date('2026-12-31T20:00:00Z')), '2026-12-31'); // noon Pacific
  assert.equal(computeDayKey([NY, LA], new Date('2027-01-01T07:59:00Z')), '2026-12-31'); // 11:59 PM Pacific
  assert.equal(computeDayKey([NY, LA], new Date('2027-01-01T08:00:00Z')), '2027-01-01');
});

test('isValidTimeZone', () => {
  assert.equal(isValidTimeZone('America/New_York'), true);
  assert.equal(isValidTimeZone('Nope/Nope'), false);
  assert.equal(isValidTimeZone(''), false);
  assert.equal(isValidTimeZone(42), false);
});
