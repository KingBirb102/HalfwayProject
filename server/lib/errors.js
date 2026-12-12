/**
 * server/lib/errors.js
 * Purpose:  One error type for "expected" problems we want to show the user
 *           (bad input, wrong password, already chosen...). The WebSocket router turns
 *           these into friendly `error` messages. Anything else becomes a
 *           generic server_error so internals never leak.
 * Used by:  services, ws handlers, ws router.
 * Depends:  nothing.
 */

export class AppError extends Error {
  /**
   * @param {string} code    short machine-readable code, e.g. 'rate_limited'
   * @param {string} message friendly text safe to show the user
   * @param {object} extra   extra fields sent to the client (e.g. retryAfterMs).
   *                         `resync: true` is special: the router also sends a fresh
   *                         `state` after the error, and does not forward the flag.
   */
  constructor(code, message, extra = {}) {
    super(message);
    this.code = code;
    this.extra = extra;
  }
}

/** The error used whenever a limiter says "wait". */
export function rateLimitedError(retryAfterMs) {
  const minutes = Math.max(1, Math.ceil(retryAfterMs / 60000));
  return new AppError(
    'rate_limited',
    `Too many tries. Take a breather and try again in about ${minutes} minute${minutes === 1 ? '' : 's'}.`,
    { retryAfterMs },
  );
}
