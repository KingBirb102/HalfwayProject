/**
 * server/config.js
 * Purpose:  Every tunable number and name for the SERVER lives here.
 * Used by:  nearly every server file.
 * Depends:  nothing (only reads environment variables).
 *
 * Secrets (like ADMIN_TOKEN) come from Cloudflare's dashboard, never from code or GitHub.
 * Cloudflare settings (names, bindings) live in wrangler.jsonc at the project root.
 */

export const config = {
  // ---- Basics -------------------------------------------------------
  APP_NAME: 'Halfway', // placeholder name; the frontend has its own copy in public/js/config.js

  // ---- Couples ------------------------------------------------------
  // No 0/O/1/I/L so codes are easy to read out loud. 31 characters.
  COUPLE_CODE_ALPHABET: 'ABCDEFGHJKMNPQRSTUVWXYZ23456789',
  COUPLE_CODE_LENGTH: 8,
  MAX_COUPLE_MEMBERS: 2,

  // ---- Input limits (keep in sync with public/js/config.js) --------
  NAME_MAX: 24,
  EMAIL_MAX: 254,
  PASSWORD_MIN: 8,
  PASSWORD_MAX: 200,
  ANSWER_MAX: 2000,
  CHAT_MAX: 1000,

  // ---- Daily question -----------------------------------------------
  OPTIONS_PER_DAY: 3,
  ROLLOVER_CHECK_MS: 60 * 1000, // how often the Hub's alarm looks for a new day (only while someone is connected)

  // ---- Rate limits --------------------------------------------------
  SOCKET_RATE: { max: 20, windowMs: 10 * 1000 }, // messages per socket
  CREATE_LIMIT: { maxFailures: 5, windowMs: 60 * 60 * 1000, lockoutMs: 60 * 60 * 1000 }, // couples created per IP
  JOIN_LIMIT: { maxFailures: 8, windowMs: 10 * 60 * 1000, lockoutMs: 15 * 60 * 1000 }, // bad join tries per IP
  LOGIN_IP_LIMIT: { maxFailures: 8, windowMs: 10 * 60 * 1000, lockoutMs: 15 * 60 * 1000 }, // bad logins per IP
  LOGIN_EMAIL_LIMIT: { maxFailures: 10, windowMs: 60 * 60 * 1000, lockoutMs: 60 * 60 * 1000 }, // bad logins per email address
  AUTH_LIMIT: { maxFailures: 20, windowMs: 10 * 60 * 1000, lockoutMs: 10 * 60 * 1000 },

  // ---- WebSocket ----------------------------------------------------
  MAX_WS_PAYLOAD_BYTES: 16 * 1024, // bigger messages are refused and the socket is closed

  // ---- Categories (slug -> display name) ----------------------------
  CATEGORIES: [
    { slug: 'getting-to-know-you', name: 'Getting to Know You Better' },
    { slug: 'connection', name: 'Connection' },
    { slug: 'long-distance', name: 'Long Distance' },
    { slug: 'fun-random', name: 'Fun & Random' },
    { slug: 'future', name: 'Future' },
    { slug: 'communication', name: 'Communication' },
    { slug: 'important', name: 'Important' },
    { slug: 'everyday-life', name: 'Everyday Life' },
  ],
};

/** Looks up a category's friendly name; falls back to the slug. */
export function categoryName(slug) {
  const found = config.CATEGORIES.find((c) => c.slug === slug);
  return found ? found.name : slug;
}
