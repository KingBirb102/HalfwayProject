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
  COUPLE_CODE_LENGTH: 4,
  MAX_COUPLE_MEMBERS: 2,

  // ---- Input limits (keep in sync with public/js/config.js) --------
  NAME_MAX: 24,
  EMAIL_MAX: 254,
  PASSWORD_MIN: 4,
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

  // ---- Push notifications (see docs/PUSH.md) -------------------------
  PUSH_ENDPOINT_HOST_SUFFIXES: [
    // A phone gives us the address to POST to, so we only ever talk to the real push
    // services (otherwise a signed-in person could make our server call any website).
    'fcm.googleapis.com', // Chrome / Android
    'push.apple.com', // Safari / iPhone (web.push.apple.com)
    'push.services.mozilla.com', // Firefox
    'notify.windows.com', // Edge
  ],
  PUSH_MAX_SUBSCRIPTIONS_PER_USER: 5, // phones, tablets, browsers. The oldest is dropped beyond this.
  PUSH_MAX_FAILURES: 8, // delete a subscription after this many failed sends in a row
  PUSH_SWEEP_MS: 5 * 60 * 1000, // how often the Hub wakes to send time-based pushes when nobody is connected
  PUSH_TTL_SECONDS: 4 * 60 * 60, // how long a push service may hold a message for a switched-off phone
  PUSH_SEND_TIMEOUT_MS: 10 * 1000,
  PUSH_RETRY_DELAY_MS: 1500, // one retry after a network error or a 5xx from the push service
  PUSH_SKIP_IF_CONNECTED: false, // true = no push to someone who has the app open right now
  PUSH_REMINDER_AFTER_MS: 3 * 60 * 60 * 1000, // partner answered this long ago and you still haven't: one gentle nudge
  PUSH_REMINDER_FIXED_EXCLUDE_MIN: 30, // the partner-answered reminder stays quiet within this many minutes of 4:00pm or 8:45pm (those two already cover it)
  PUSH_LOG_KEEP_DAYS: 30,
  PUSH_TEST_COOLDOWN_MS: 30 * 1000, // per person, for the "send me a test notification" button

  // ---- Categories ----------------------------------------------------
  // THE ONE PLACE the list of categories lives. The sign-up screen, the Settings toggles and the
  // daily picker are all built from this list (the server sends it to the phones), so to add,
  // rename, reorder or remove a category you only edit it here:
  //   slug   a short id: lowercase letters, digits and dashes. Questions in data/questions.json
  //          point at it, and couples' choices are saved by it. Never reuse a slug for a different idea.
  //   name   what people see.
  //   blurb  (optional) the small line under the name on the toggle.
  // Adding one: add a line here, then add questions with that category to data/questions.json.
  //   (Couples who have EVERYTHING on, including every account made before this feature, get it on
  //   automatically. Couples who switched some categories off get it off until they turn it on in Settings.)
  // Removing one: delete its line. It simply stops being offered; saved choices that mention it are ignored.
  CATEGORIES: [
    { slug: 'basic', name: 'Basic', blurb: 'Learning the small things about your partner <3' },
    { slug: 'connection', name: 'Connection', blurb: 'Learning your partner loves' },
    { slug: 'long-distance', name: 'Long Distance', blurb: 'Questions to help close the distance' },
    { slug: 'random', name: 'Random', blurb: 'Random questions about your partner' },
    { slug: 'future', name: 'Future', blurb: 'Asking where this relationship might lead' },
    { slug: 'communication', name: 'Communication', blurb: 'Learning how to best communicate with your partner' },
    { slug: 'important', name: 'Important', blurb: 'Misc. questions about important parts of your relationship' },
    { slug: 'everyday-life', name: 'Everyday Life', blurb: 'Misc. questions about how you live day-to-day' },
    { slug: 'sex', name: 'Sex & Intimacy', blurb: 'Questions about your partners intimate preferences' }
  ],
};

/** The category list exactly as the phones get it (sign-up screen and Settings are built from this). */
export function availableCategories() {
  return config.CATEGORIES.map(({ slug, name, blurb }) => ({ slug, name, blurb: blurb || '' }));
}

/** Looks up a category's friendly name; falls back to the slug. */
export function categoryName(slug) {
  const found = config.CATEGORIES.find((c) => c.slug === slug);
  return found ? found.name : slug;
}
