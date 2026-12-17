/**
 * public/sw.js
 * Purpose:  The service worker. It exists for ONE job: showing push notifications and
 *           opening the app when one is tapped. It does NOT cache anything and does not touch
 *           page loads (there is no "fetch" handler), so updates still arrive fresh.
 * Used by:  js/lib/push.js registers it (js/main.js calls that at start-up).
 * Depends:  nothing.
 *
 * What the server sends (see docs/PUSH.md): { title, body, kind, tag, url, ts }. It never
 * contains question, answer or message text.
 *
 * iPhone rule: every push MUST end in a visible notification. If a worker shows nothing,
 * iOS cancels the subscription after a few pushes. So this file always shows one.
 *
 * Note: no 'pushsubscriptionchange' handler on purpose. A worker has no access to the signed-in
 * token, so it could not tell the server about a new subscription. Instead the app re-sends its
 * subscription every time it opens (js/lib/push.js refreshSubscription).
 */

self.addEventListener('install', () => {
  self.skipWaiting(); // a new version of this file takes over at once
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === 'string' && data.title ? data.title : 'Halfway';
  const body = typeof data.body === 'string' && data.body ? data.body : 'Something new is waiting.';
  const tag = typeof data.tag === 'string' && data.tag ? data.tag : undefined;
  const options = {
    body,
    icon: '/assets/icon-192.png',
    data: { url: typeof data.url === 'string' && data.url.startsWith('/') ? data.url : '/' },
  };
  if (tag) {
    options.tag = tag; // the same tag replaces the notification already on screen
    options.renotify = true; // ...but still buzzes for the new one
  }
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => new URL(w.url).origin === self.location.origin);
      if (open && 'focus' in open) return open.focus();
      return self.clients.openWindow(target);
    }),
  );
});
