/**
 * server/migrations/003_short_codes.js
 * Couple codes went from 8 characters to 4 (this is a small private app). New couples get a
 * 4-character code from the code in services/couples.js; this migration gives every EXISTING
 * couple a new 4-character code too, so nobody is left with a code the app no longer accepts.
 *
 * Each character is picked at random from the same look-alike-free alphabet the app uses
 * (config.COUPLE_CODE_ALPHABET). The old codes stop working: they were only ever needed to
 * pair the second person, and the app never shows a code again after that.
 */

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // 31 characters, keep in sync with server/config.js
const pick = `substr('${ALPHABET}', 1 + abs(random()) % ${ALPHABET.length}, 1)`;

export const migration = {
  id: '003_short_codes',
  statements: [
    `UPDATE couples SET code = ${pick} || ${pick} || ${pick} || ${pick} WHERE length(code) <> 4`,
  ],
};
