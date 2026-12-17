/**
 * tools/generate-vapid-keys.mjs
 * Purpose:  Makes the one-time VAPID key pair that identifies your server to the phones'
 *           push services. Run:  node tools/generate-vapid-keys.mjs
 *           Then follow the printed steps (docs/PUSH.md has the same steps with pictures in words).
 * Needs:    Node 22 or newer. No install.
 */

import { generateVapidKeys } from '../server/lib/webpush.js';

const { publicKey, privateKey } = await generateVapidKeys();

console.log(`
Your new VAPID keys
-------------------
Public key  (safe to share; goes in wrangler.jsonc "vars" as VAPID_PUBLIC_KEY, or as a Text variable):
${publicKey}

Private key (SECRET. Never put it in GitHub. Add it in Cloudflare as a *Secret* named VAPID_PRIVATE_KEY):
${privateKey}

Also set VAPID_SUBJECT to a contact address, for example  mailto:you@example.com
(Apple refuses pushes without one.)

Keep these keys forever: if you replace them, every phone has to subscribe again.
For local testing, put them in a file named .dev.vars next to wrangler.jsonc:
  VAPID_PUBLIC_KEY=...
  VAPID_PRIVATE_KEY=...
  VAPID_SUBJECT=mailto:you@example.com
`);
