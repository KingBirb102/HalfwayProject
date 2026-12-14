/**
 * tests/security.test.js
 * Purpose:  Tests the small security helpers: token hashing, rate limiters,
 *           input cleaners, couple codes, and the question-file loader.
 * Run with: npm test
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newDeviceToken, hashToken, safeEqualHex } from '../server/lib/security.js';
import { createRateLimiter, createAttemptLimiter } from '../server/lib/limiters.js';
import { cleanName, cleanEmail, cleanPassword, cleanCode, cleanBody, cleanUuid, cleanDateOrNull, cleanTimeZone } from '../server/lib/validate.js';
import { generateCoupleCode } from '../server/services/couples.js';
import { loadQuestionFile } from '../server/services/questions.js';
import { config } from '../server/config.js';

test('device tokens are long, unique, and only their hash is compared', () => {
  const t1 = newDeviceToken();
  const t2 = newDeviceToken();
  assert.notEqual(t1, t2);
  assert.ok(t1.length >= 43);
  assert.equal(hashToken(t1).length, 64);
  assert.equal(safeEqualHex(hashToken(t1), hashToken(t1)), true);
  assert.equal(safeEqualHex(hashToken(t1), hashToken(t2)), false);
  assert.equal(safeEqualHex('abcd', 'abcdef'), false); // different lengths: false, never a crash
  assert.equal(typeof safeEqualHex('not-hex', 'not-hex'), 'boolean'); // odd input must not throw
});

test('message rate limiter allows N per window then blocks, then recovers', () => {
  const limiter = createRateLimiter({ max: 3, windowMs: 1000 });
  assert.equal(limiter.allow(0), true);
  assert.equal(limiter.allow(100), true);
  assert.equal(limiter.allow(200), true);
  assert.equal(limiter.allow(300), false);
  assert.equal(limiter.allow(1201), true);
});

test('attempt limiter locks after repeated failures and unlocks after the lockout', () => {
  const limiter = createAttemptLimiter({ maxFailures: 3, windowMs: 10000, lockoutMs: 5000 });
  assert.equal(limiter.check('ip', 0).allowed, true);
  limiter.fail('ip', 0);
  limiter.fail('ip', 1);
  assert.equal(limiter.check('ip', 2).allowed, true);
  limiter.fail('ip', 2);
  const locked = limiter.check('ip', 3);
  assert.equal(locked.allowed, false);
  assert.ok(locked.retryAfterMs > 0 && locked.retryAfterMs <= 5000);
  assert.equal(limiter.check('other-ip', 3).allowed, true);
  assert.equal(limiter.check('ip', 5003).allowed, true);
});

test('attempt limiter forgets old failures and resets on success', () => {
  const limiter = createAttemptLimiter({ maxFailures: 2, windowMs: 1000, lockoutMs: 5000 });
  limiter.fail('ip', 0);
  limiter.fail('ip', 5000); // first one is outside the window
  assert.equal(limiter.check('ip', 5001).allowed, true);
  limiter.fail('ip', 5002);
  limiter.reset('ip');
  assert.equal(limiter.check('ip', 5003).allowed, true);
});

test('cleaners accept good input and reject bad input', () => {
  assert.equal(cleanName('  Lynn   B  '), 'Lynn B');
  assert.throws(() => cleanName(''), { code: 'bad_request' });
  assert.throws(() => cleanName('x'.repeat(config.NAME_MAX + 1)), { code: 'bad_request' });
  assert.throws(() => cleanName('bad\u0000name'), { code: 'bad_request' });
  assert.throws(() => cleanName(42), { code: 'bad_request' });

  assert.equal(cleanEmail('  Ayden@Example.COM '), 'ayden@example.com');
  assert.throws(() => cleanEmail('no-at-sign.com'), { code: 'bad_request' });
  assert.throws(() => cleanEmail('two@@example.com'), { code: 'bad_request' });
  assert.throws(() => cleanEmail('spaces in@example.com'), { code: 'bad_request' });
  assert.throws(() => cleanEmail('x'.repeat(250) + '@a.co'), { code: 'bad_request' });
  assert.throws(() => cleanEmail(undefined), { code: 'bad_request' });

  assert.equal(cleanPassword('correct horse'), 'correct horse'); // kept exactly as typed, spaces and all
  assert.throws(() => cleanPassword('abc'), { code: 'bad_request' }); // 3 characters
  assert.equal(cleanPassword('abcd'), 'abcd'); // 4 is enough
  assert.throws(() => cleanPassword('p'.repeat(config.PASSWORD_MAX + 1)), { code: 'bad_request' });
  assert.throws(() => cleanPassword(1234), { code: 'bad_request' });

  assert.equal(cleanCode('k7m2'), 'K7M2'); // case does not matter
  assert.equal(cleanCode(' k7-m2 '), 'K7M2');
  assert.throws(() => cleanCode('K7M'), { code: 'code_not_found' }); // too short
  assert.throws(() => cleanCode('K7M2QXD4'), { code: 'code_not_found' }); // an old 8-character code
  assert.throws(() => cleanCode('0000'), { code: 'code_not_found' }); // 0 is not in the alphabet

  assert.equal(cleanBody('  hi\r\nthere ', 100), 'hi\nthere');
  assert.throws(() => cleanBody('   ', 100));
  assert.throws(() => cleanBody('x'.repeat(101), 100));

  assert.equal(cleanUuid('123E4567-E89B-12D3-A456-426614174000'), '123e4567-e89b-12d3-a456-426614174000');
  assert.throws(() => cleanUuid('nope'));

  assert.equal(cleanDateOrNull(null), null);
  assert.equal(cleanDateOrNull('2024-02-29'), '2024-02-29');
  assert.throws(() => cleanDateOrNull('2023-02-29'));
  assert.throws(() => cleanDateOrNull('2999-01-01'));
  assert.throws(() => cleanDateOrNull('1850-01-01'));

  assert.equal(cleanTimeZone('America/New_York'), 'America/New_York');
  assert.throws(() => cleanTimeZone('Mars/Base'));
});

test('couple codes: right length, right alphabet, no look-alikes, varied', () => {
  const seen = new Set();
  for (let i = 0; i < 300; i++) {
    const code = generateCoupleCode();
    assert.equal(code.length, 4);
    assert.match(code, /^[A-HJKMNP-Z2-9]{4}$/);
    assert.ok(!/[01OIL]/.test(code));
    seen.add(code);
  }
  assert.ok(seen.size > 295);
});

test('the real data/questions.json is valid, has 24 questions, 3 per category', () => {
  const questions = loadQuestionFile();
  assert.equal(questions.length, 24);
  for (const category of config.CATEGORIES) {
    assert.equal(questions.filter((q) => q.category === category.slug).length, 3, category.slug);
  }
});
