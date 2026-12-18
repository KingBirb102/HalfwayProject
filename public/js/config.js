/**
 * public/js/config.js
 * Purpose:  Every tunable value for the PHONE side lives here: app name, limits,
 *           depth-meter thresholds, mascot images, timings, storage keys.
 * Used by:  nearly every file in public/js.
 * Depends:  nothing.
 *
 * Limits must match server/config.js (the server is the one that really enforces them).
 */

// The app name is a placeholder constant: change it here (and in index.html / manifest).
export const APP_NAME = 'Halfway';

export const LIMITS = {
  NAME_MAX: 24,
  EMAIL_MAX: 254,
  PASSWORD_MIN: 4, // keep in sync with server/config.js
  PASSWORD_MAX: 200,
  CODE_LENGTH: 4,
  ANSWER_MAX: 2000,
  CHAT_MAX: 1000,
};

// Same alphabet as the server: no 0/O/1/I/L so codes are easy to read out loud.
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

// DEPTH METER: the minimum number of characters for each level (level 1 starts at 0).
// Level 2 begins at 40, level 3 at 120, level 4 at 300.
export const DEPTH_LEVELS = [0, 40, 120, 300];

// MASCOT: to use your own artwork for one face, put an image in public/assets/ and set its path
// here, e.g. happy: '/assets/pip/happy-custom.png'. Leave null to use the built-in SVG (lib/pip.js).
// Keys are the expressions in lib/pip.js (see docs/PIP_CHARACTER_SHEET.html).
export const MASCOT_IMAGES = {
  neutral: null,
  happy: null,
  happier: null,
  sleepy: null,
  sad: null,
  excited: null,
  blushing: null,
  thinking: null,
  celebrating: null,
  sorry: null,
};

export const SOCKET = {
  HEARTBEAT_MS: 25 * 1000, // how often we ping the server
  PONG_TIMEOUT_MS: 10 * 1000, // how long we wait for the pong before reconnecting
  BACKOFF_MS: [1000, 2000, 4000, 8000, 10000], // wait times between reconnect attempts
  WAKING_AFTER_MS: 3500, // show the "waking the server" screen if not connected by then
  REQUEST_TIMEOUT_MS: 15 * 1000,
  AUTH_RETRY_MS: 2000, // when the server says "still starting"
};

export const TIMING = {
  TOAST_MS: 3800,
  UNLOCK_MS: 900, // envelope opening animation
  UNLOCK_REDUCED_MS: 160,
  CHOOSE_FALLBACK_MS: 240, // fade-out before view transitions exist
  PARTNER_JOINED_PAUSE_MS: 2000,
  FINISH_AUTO_MS: 2600,
  STEP_ANIM_MS: 380,
};

export const STORAGE_KEYS = {
  TOKEN: 'halfway.token',
  ONBOARDING: 'halfway.onboarding',
  DRAFT_PREFIX: 'halfway.draft.',
  PUSH_PROMPT: 'halfway.pushPrompt', // 'pending' right after sign-up, 'done' once we have asked (or no need to)
  PUSH_OPTOUT: 'halfway.pushOptOut', // '1' if this phone's notifications were switched off in Settings
  CATEGORIES_SEEN: 'halfway.categoriesSeen', // the timestamp of the last category change by the partner we told this phone about
};
