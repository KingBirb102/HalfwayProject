/**
 * server/lib/webpush.js
 * Purpose:  Sends ONE Web Push message to ONE browser subscription (iPhone Safari home-screen
 *           apps, Android Chrome, desktop browsers). No libraries: only the Web Crypto API and
 *           fetch, so it runs inside a Cloudflare Worker (the popular `web-push` npm package
 *           needs Node-only modules and does not).
 * Used by:  services/push.js, tools/generate-vapid-keys.mjs
 * Depends:  globalThis.crypto (Web Crypto), fetch. Nothing else.
 *
 * The three standards in play (the numbers are the RFCs, handy for searching):
 *   - RFC 8030  Web Push protocol: POST an encrypted body to the subscription's endpoint URL.
 *   - RFC 8291  Message encryption (aes128gcm): only the phone can read the text, the push
 *               service (Google / Apple / Mozilla) that relays it cannot.
 *   - RFC 8292  VAPID: a signed token proving the message comes from OUR server.
 *
 * Keys: a VAPID key pair is a P-256 elliptic-curve pair. Both halves are stored as base64url text:
 *   public  = the 65-byte uncompressed point (this same string goes to the phone's
 *             pushManager.subscribe({ applicationServerKey }) call)
 *   private = the 32-byte secret scalar (keep it in a Cloudflare Secret, never in code)
 */

const encoder = new TextEncoder();

// ---------- base64url helpers ----------------------------------------------

export function b64urlEncode(bytes) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = '';
  for (let i = 0; i < data.length; i += 0x8000) binary += String.fromCharCode(...data.subarray(i, i + 0x8000));
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function b64urlDecode(text) {
  if (typeof text !== 'string' || !/^[A-Za-z0-9_-]*$/.test(text)) throw new Error('Not base64url text');
  const padded = text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function concat(...parts) {
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

// ---------- VAPID keys ---------------------------------------------------------

/** Makes a brand-new VAPID key pair (used once, by tools/generate-vapid-keys.mjs). */
export async function generateVapidKeys() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  const publicRaw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  return { publicKey: b64urlEncode(publicRaw), privateKey: jwk.d };
}

/** Does this look like a usable VAPID public key (65-byte uncompressed P-256 point)? */
export function isValidPublicKey(text) {
  try {
    const bytes = b64urlDecode(text);
    return bytes.length === 65 && bytes[0] === 0x04;
  } catch {
    return false;
  }
}

async function importSigningKey(publicKey, privateKey) {
  const point = b64urlDecode(publicKey);
  if (point.length !== 65 || point[0] !== 0x04) throw new Error('VAPID public key is not a 65-byte P-256 point');
  return crypto.subtle.importKey(
    'jwk',
    {
      kty: 'EC',
      crv: 'P-256',
      x: b64urlEncode(point.slice(1, 33)),
      y: b64urlEncode(point.slice(33, 65)),
      d: privateKey,
      ext: true,
    },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
}

/**
 * The `Authorization` header value that proves the message is from us (RFC 8292).
 * `audience` is the push service's origin (e.g. https://fcm.googleapis.com).
 * Apple insists on a valid `subject` (a mailto: or https: address), and on an expiry
 * of at most 24 hours; we use 12.
 */
export async function createVapidHeader({
  audience, subject, publicKey, privateKey, now = Date.now(),
}) {
  const header = b64urlEncode(encoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64urlEncode(encoder.encode(JSON.stringify({
    aud: audience,
    exp: Math.floor(now / 1000) + 12 * 3600,
    sub: subject,
  })));
  const unsigned = `${header}.${claims}`;
  const key = await importSigningKey(publicKey, privateKey);
  // Web Crypto returns the signature as r||s (64 bytes), exactly what a JWT's ES256 wants.
  const signature = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, encoder.encode(unsigned)));
  return `vapid t=${unsigned}.${b64urlEncode(signature)}, k=${publicKey}`;
}

// ---------- Message encryption (RFC 8291, "aes128gcm") -----------------------------

async function hkdf(salt, ikm, info, lengthBytes) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, lengthBytes * 8);
  return new Uint8Array(bits);
}

/**
 * Encrypts `plaintext` (bytes) for one subscription.
 * @param {{p256dh: string, auth: string}} keys  from the phone's subscription (base64url)
 * @param {object} [testing]  { ephemeralKeyPair, salt }: ONLY for the RFC test vector
 * @returns {Promise<Uint8Array>} the full request body
 */
export async function encryptPayload(plaintext, keys, testing = {}) {
  const uaPublic = b64urlDecode(keys.p256dh);
  const authSecret = b64urlDecode(keys.auth);
  if (uaPublic.length !== 65 || uaPublic[0] !== 0x04) throw new Error('Bad p256dh key');
  if (authSecret.length !== 16) throw new Error('Bad auth secret');
  if (plaintext.length > 3993) throw new Error('Payload too large for one record'); // 4096 - 86 header - 17 tag

  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ephemeral = testing.ephemeralKeyPair
    || await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', ephemeral.publicKey));
  const sharedSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, ephemeral.privateKey, 256));

  const salt = testing.salt || crypto.getRandomValues(new Uint8Array(16));
  const keyInfo = concat(encoder.encode('WebPush: info\0'), uaPublic, asPublic);
  const ikm = await hkdf(authSecret, sharedSecret, keyInfo, 32);
  const cek = await hkdf(salt, ikm, encoder.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, encoder.encode('Content-Encoding: nonce\0'), 12);

  // One record: the text followed by the 0x02 "this is the last record" marker.
  const padded = concat(plaintext, new Uint8Array([2]));
  const aesKey = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aesKey, padded));

  const recordSize = new Uint8Array([0, 0, 0x10, 0]); // 4096, big-endian
  return concat(salt, recordSize, new Uint8Array([asPublic.length]), asPublic, ciphertext);
}

// ---------- Sending ---------------------------------------------------------------

/**
 * Sends one push message.
 *
 * @param {{endpoint: string, p256dh: string, auth: string}} subscription
 * @param {object|string} payload  what the service worker receives (JSON-encoded if an object)
 * @param {object} options
 *   vapid: { subject, publicKey, privateKey }
 *   ttl: seconds the push service may hold it while the phone is off (default 4 hours)
 *   urgency: 'very-low' | 'low' | 'normal' | 'high'
 *   topic: a new message with the same topic REPLACES one still waiting (max 32 URL-safe chars)
 *   timeoutMs, fetchImpl: for tests
 * @returns {Promise<{status: number, ok: boolean, gone: boolean, retryAfterSeconds: number|null, error?: string}>}
 *   `gone` is true when the subscription no longer exists (404/410): delete it.
 *   Network failures are returned (status 0), not thrown.
 */
export async function sendWebPush(subscription, payload, options) {
  const {
    vapid, ttl = 4 * 3600, urgency = 'normal', topic, timeoutMs = 10000, fetchImpl = fetch,
  } = options;
  try {
    const text = typeof payload === 'string' ? payload : JSON.stringify(payload);
    const body = await encryptPayload(encoder.encode(text), { p256dh: subscription.p256dh, auth: subscription.auth });
    const audience = new URL(subscription.endpoint).origin;
    const headers = {
      Authorization: await createVapidHeader({ audience, ...vapid }),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(Math.max(0, Math.floor(ttl))),
      Urgency: urgency,
    };
    if (topic) headers.Topic = topic;

    const response = await fetchImpl(subscription.endpoint, {
      method: 'POST',
      headers,
      body,
      signal: AbortSignal.timeout(timeoutMs),
    });
    // We never need the body, but reading it frees the connection.
    try {
      await response.arrayBuffer();
    } catch {
      // ignore
    }
    const retryAfter = Number(response.headers.get('Retry-After'));
    return {
      status: response.status,
      ok: response.status >= 200 && response.status < 300,
      gone: response.status === 404 || response.status === 410,
      retryAfterSeconds: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null,
    };
  } catch (err) {
    return {
      status: 0, ok: false, gone: false, retryAfterSeconds: null, error: err && err.message ? err.message : String(err),
    };
  }
}
