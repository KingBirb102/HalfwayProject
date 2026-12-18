# The question bank

Questions live in `data/questions.json`: a list of `{ "id", "category", "text" }`.
Phase 1 ships 24 (3 in each of 8 categories). Add as many as you like.

## Adding or changing questions

1. Edit `data/questions.json` (on GitHub, click the file, then the pencil icon).
2. Give each new question a **unique, permanent id**, like `con-004`. Pattern: three
   letters for the category + a number. Never reuse or renumber an id: past days point at it.
3. `category` must be one of the slugs in `CATEGORIES` in `server/config.js` (the one place categories are defined; the sign-up screen and Settings toggles are built from it). Today that is: `getting-to-know-you`, `connection`, `long-distance`,
   `fun-random`, `future`, `communication`, `important`, `everyday-life`.
4. Commit the change. Cloudflare redeploys, and when the Hub next starts it **upserts** the
   file: new ids are added, changed text is updated. (The list is built into the deployed
   app, so a change only takes effect after a deploy.)
5. To retire a question, delete it from the file. It is not deleted from the database; it
   is set inactive so it never gets offered again but old days still show it.

If the file has a mistake (duplicate id, unknown category, empty text), the server refuses
to load it: `/healthz` shows a `startupError` and the Cloudflare logs say exactly which entry is wrong. Valid JSON needs commas
between entries and no comma after the last one.

## How questions are picked

Each day the server offers 3 options (`OPTIONS_PER_DAY` in `server/config.js`):

- Questions your couple already had are skipped until all have been used, then the cycle restarts.
- It prefers 3 different categories.
- Randomness comes from Node's `crypto`, not `Math.random`.
- `getCategoryWeight` in `server/services/daily.js` lets phase 2 favour some categories.

Tune the picking in `server/services/picking.js` (tested in `tests/picking.test.js`).
