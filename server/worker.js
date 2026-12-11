/**
 * server/worker.js
 * Purpose:  The front door. Cloudflare runs this for the few web addresses that are not
 *           plain files:
 *             /ws         the live connection from a phone (handed to the Hub)
 *             /healthz    "is it alive?" (add ?db=1 to also test the database)
 *             /admin/...  private maintenance links, only if you set ADMIN_TOKEN
 *           Everything else (the pages, styles, scripts, icons in public/) is served by
 *           Cloudflare directly and never reaches this file. See "assets" in wrangler.jsonc.
 * Used by:  Cloudflare (wrangler.jsonc: "main")
 * Depends:  hub.js, lib/security.js
 */

import { Hub } from './hub.js';
import { hashToken, safeEqualHex } from './lib/security.js';

// Cloudflare needs the Durable Object class exported from the main file.
export { Hub };

const ADMIN_MIN_TOKEN_LENGTH = 16;

/** There is only ever one Hub. `locationHint` asks Cloudflare to create it on the US East side. */
function getHub(env) {
  return env.HUB.get(env.HUB.idFromName('hub'), { locationHint: 'enam' });
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function plain(text, status) {
  return new Response(text, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

/** Passes a phone's WebSocket request to the Hub, after a few sanity checks. */
function handleSocket(request, env, url) {
  if (request.headers.get('Upgrade') !== 'websocket') return plain('Expected a WebSocket connection.', 426);

  // Only pages served from this very site may open a socket (blocks other websites from
  // trying to connect to us from a visitor's browser).
  const origin = request.headers.get('Origin');
  if (origin) {
    let originHost = null;
    try {
      originHost = new URL(origin).host;
    } catch {
      originHost = null;
    }
    if (originHost !== url.host) return plain('Forbidden.', 403);
  }

  // Tell the Hub the visitor's real IP (Cloudflare puts it in CF-Connecting-IP). Used only
  // for rate limiting. We build new headers so a visitor can't fake x-client-ip themselves.
  const headers = new Headers(request.headers);
  headers.set('x-client-ip', request.headers.get('CF-Connecting-IP') || 'unknown');
  return getHub(env).fetch(new Request(request, { headers }));
}

/** Admin links need ADMIN_TOKEN to be set (as a Secret in the Cloudflare dashboard) and given in ?token= */
function isAdmin(url, env) {
  const expected = env.ADMIN_TOKEN;
  if (typeof expected !== 'string' || expected.length < ADMIN_MIN_TOKEN_LENGTH) return false;
  const given = url.searchParams.get('token') || '';
  return safeEqualHex(hashToken(given), hashToken(expected));
}

async function handleAdmin(url, env) {
  // If no ADMIN_TOKEN is set, these addresses simply don't exist.
  if (!env.ADMIN_TOKEN) return plain('Not found', 404);
  if (!isAdmin(url, env)) return plain('Forbidden.', 403);

  if (url.pathname === '/admin/status') return json(await getHub(env).adminStatus());
  if (url.pathname === '/admin/reset') {
    if (url.searchParams.get('confirm') !== 'wipe-everything') {
      return plain('This deletes ALL couples and messages. To go ahead, add &confirm=wipe-everything to the address.', 400);
    }
    return json(await getHub(env).adminReset());
  }
  return plain('Not found', 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/ws') return handleSocket(request, env, url);

    if (url.pathname === '/healthz') {
      try {
        return json(await getHub(env).health(url.searchParams.get('db') === '1'));
      } catch (err) {
        // The Hub itself would not start (for example a broken deploy): say so plainly.
        console.error('[worker] health check failed:', err && err.message);
        return json({ ok: false, ready: false, startupError: 'The Hub did not respond.' }, 503);
      }
    }

    if (url.pathname.startsWith('/admin/')) return handleAdmin(url, env);

    return plain('Not found', 404);
  },
};
