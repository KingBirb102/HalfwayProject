/**
 * server/status.js
 * Purpose:  A tiny shared flag: has the Hub finished setting up its database (migrations
 *           run, questions loaded)? If setup failed, `startupError` says why so /healthz
 *           and the logs can show it instead of the app just breaking.
 * Used by:  hub.js (sets it), worker.js via hub.health() (/healthz), ws/router.js
 *           (refuses requests until ready).
 * Depends:  nothing.
 */

export const status = {
  ready: false,
  startupError: null, // string message if startup failed, otherwise null
};
