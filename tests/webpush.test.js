/**
 * tests/webpush.test.js
 * Purpose:  Tests server/lib/webpush.js (encryption, VAPID signing, sending) without any network.
 *           The encryption is checked against the official example in RFC 8291 section 5, so we
 *           know a real iPhone or Android phone can decrypt what we produce.
 * Run with: npm test
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  b64urlDecode, b64urlEncode, createVapidHeader, encryptPayload, generateVapidKeys, isValidPublicKey, sendWebPush,
} from '../server/lib/webpush.js';

// ---- The example from RFC 8291, section 5 ----
const RFC = {
  plaintext: 'When I grow up, I want to be a watermelon',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  asPublic: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  uaPublic: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  body: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
};

async function rfcEphemeralPair() {
  const pub = b64urlDecode(RFC.asPublic);
  const privateKey = await crypto.subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', d: RFC.asPrivate, x: b64urlEncode(pub.slice(1, 33)), y: b64urlEncode(pub.slice(33)), ext: true },
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits'],
  );
  const publicKey = await crypto.subtle.importKey('raw', pub, { name: 'ECDH', namedCurve: 'P-256' }, true, []);
  return { privateKey, publicKey };
}

/** A fake phone: a real key pair, so we can also decrypt in tests. */
async function fakePhone() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const p256dh = b64urlEncode(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)));
  const auth = b64urlEncode(crypto.getRandomValues(new Uint8Array(16)));
  return { pair, p256dh, auth };
}

test('base64url round trips and refuses odd characters', () => {
  const bytes = new Uint8Array([0, 250, 251, 252, 253, 254, 255, 1, 2]);
  assert.deepEqual([...b64urlDecode(b64urlEncode(bytes))], [...bytes]);
  assert.throws(() => b64urlDecode('not valid!'));
});

test('encryption matches the RFC 8291 example byte for byte', async () => {
  const body = await encryptPayload(
    new TextEncoder().encode(RFC.plaintext),
    { p256dh: RFC.uaPublic, auth: RFC.auth },
    { ephemeralKeyPair: await rfcEphemeralPair(), salt: b64urlDecode(RFC.salt) },
  );
  assert.equal(b64urlEncode(body), RFC.body);
});

test('a phone can decrypt what we encrypt (random keys)', async () => {
  const phone = await fakePhone();
  const message = JSON.stringify({ title: 'Halfway', body: 'Lynn answered. Your turn.' });
  const body = await encryptPayload(new TextEncoder().encode(message), { p256dh: phone.p256dh, auth: phone.auth });

  // Decrypt the way a browser does (RFC 8188 + 8291).
  const salt = body.slice(0, 16);
  const idLen = body[20];
  const asPublic = body.slice(21, 21 + idLen);
  const ciphertext = body.slice(21 + idLen);
  const uaPublic = b64urlDecode(phone.p256dh);
  const asKey = await crypto.subtle.importKey('raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey }, phone.pair.privateKey, 256));
  const hkdf = async (s, ikm, info, n) => new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: s, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8,
  ));
  const enc = new TextEncoder();
  const keyInfo = new Uint8Array([...enc.encode('WebPush: info\0'), ...uaPublic, ...asPublic]);
  const ikm = await hkdf(b64urlDecode(phone.auth), secret, keyInfo, 32);
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const plain = new Uint8Array(await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: nonce }, await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']), ciphertext,
  ));
  assert.equal(plain.at(-1), 2); // the "last record" marker
  assert.equal(new TextDecoder().decode(plain.slice(0, -1)), message);
});

test('encryption rejects bad keys and oversized payloads', async () => {
  const phone = await fakePhone();
  await assert.rejects(() => encryptPayload(new Uint8Array(3), { p256dh: 'AAAA', auth: phone.auth }));
  await assert.rejects(() => encryptPayload(new Uint8Array(3), { p256dh: phone.p256dh, auth: 'AAAA' }));
  await assert.rejects(() => encryptPayload(new Uint8Array(4000), { p256dh: phone.p256dh, auth: phone.auth }), /too large/);
});

test('generated VAPID keys are valid, and the signed header verifies with the public key', async () => {
  const keys = await generateVapidKeys();
  assert.ok(isValidPublicKey(keys.publicKey));
  assert.equal(b64urlDecode(keys.privateKey).length, 32);
  assert.equal(isValidPublicKey('nope'), false);

  const now = Date.UTC(2026, 11, 15, 12, 0, 0);
  const header = await createVapidHeader({
    audience: 'https://fcm.googleapis.com', subject: 'mailto:test@example.com', ...keys, now,
  });
  const match = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(header);
  assert.ok(match, 'header has the vapid t=..., k=... shape');
  const [, h, c, sig, k] = match;
  assert.equal(k, keys.publicKey);
  assert.deepEqual(JSON.parse(new TextDecoder().decode(b64urlDecode(h))), { typ: 'JWT', alg: 'ES256' });
  const claims = JSON.parse(new TextDecoder().decode(b64urlDecode(c)));
  assert.equal(claims.aud, 'https://fcm.googleapis.com');
  assert.equal(claims.sub, 'mailto:test@example.com');
  assert.equal(claims.exp, Math.floor(now / 1000) + 12 * 3600);

  const verifyKey = await crypto.subtle.importKey('raw', b64urlDecode(keys.publicKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const valid = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, verifyKey, b64urlDecode(sig), new TextEncoder().encode(`${h}.${c}`));
  assert.equal(valid, true);
});

test('sendWebPush sends the right headers and reports what the push service said', async () => {
  const vapid = { subject: 'mailto:test@example.com', ...(await generateVapidKeys()) };
  const phone = await fakePhone();
  const subscription = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', p256dh: phone.p256dh, auth: phone.auth };

  let seen;
  const reply = (status, headers = {}) => async (url, init) => {
    seen = { url, init };
    return new Response(null, { status, headers });
  };

  const ok = await sendWebPush(subscription, { hello: 'world' }, {
    vapid, ttl: 600, urgency: 'high', topic: 'chat', fetchImpl: reply(201),
  });
  assert.deepEqual({ ok: ok.ok, status: ok.status, gone: ok.gone }, { ok: true, status: 201, gone: false });
  assert.equal(seen.url, subscription.endpoint);
  assert.equal(seen.init.method, 'POST');
  assert.equal(seen.init.headers['Content-Encoding'], 'aes128gcm');
  assert.equal(seen.init.headers.TTL, '600');
  assert.equal(seen.init.headers.Urgency, 'high');
  assert.equal(seen.init.headers.Topic, 'chat');
  assert.match(seen.init.headers.Authorization, /^vapid t=.+, k=.+$/);
  assert.ok(seen.init.body.length > 86 + 17);

  const gone = await sendWebPush(subscription, 'x', { vapid, fetchImpl: reply(410) });
  assert.equal(gone.gone, true);
  assert.equal((await sendWebPush(subscription, 'x', { vapid, fetchImpl: reply(404) })).gone, true);

  const limited = await sendWebPush(subscription, 'x', { vapid, fetchImpl: reply(429, { 'Retry-After': '7' }) });
  assert.equal(limited.retryAfterSeconds, 7);
  assert.equal(limited.ok, false);

  const down = await sendWebPush(subscription, 'x', { vapid, fetchImpl: async () => { throw new Error('offline'); } });
  assert.deepEqual({ status: down.status, ok: down.ok, error: down.error }, { status: 0, ok: false, error: 'offline' });
});
