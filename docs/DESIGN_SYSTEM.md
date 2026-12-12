# Design system

All values live in `public/css/tokens.css`. Change a token there and the whole app follows.

## The idea: a scrapbook on a dark desk

The app looks like a scrapbook from a wizarding-school world, kept on a dark desk. It borrows
the **mood** (candlelight, old paper, gold ink, wax seals, a little gothic) and none of the
**property**: no characters, faces, crests, house colours or book names. "Medium" gothic:
arched windows, double-ruled borders and a faint grain, but never everywhere. Plenty of empty
desk is left between pieces on purpose.

There are two surfaces:

- **The desk** (the default): plum-black, with cream text.
- **A page** (`class="page"`): aged parchment laid on the desk, with dark ink text. Adding
  `page` to any element swaps the surface tokens for everything inside it, so a button, a line
  of text or a hairline works on both without extra rules.

## Colour

Edit the **PALETTE** block in `tokens.css` to change the mood.

| Token | Hex | Job |
| --- | --- | --- |
| `--desk` | `#18101c` | The desk: app background |
| `--desk-raised` | `#21162a` | Tab bar and composer dock |
| `--desk-inset` | `#110b15` | Text fields on the desk |
| `--cream` | `#f1e6d0` | Main text on the desk |
| `--cream-soft` | `#c3b4c5` | Secondary text on the desk |
| `--gold` | `#d3ad58` | Aged gold: headings, ornaments, the current tab |
| `--parchment` | `#e9dcbc` | A page of the scrapbook |
| `--page-ink` | `#2b2025` | Text on a page |
| `--plum` | `#8c3f7a` | **You**: your bubbles and buttons. Always flat. |
| `--fern` | `#35692f` | **Your partner**: their bubbles, the wax seal, answered states |
| `--oxblood` | `#7a1f2b` | Accent on parchment |
| `--tape` | `#b99a54` | Washi tape |

Components use the *current surface* tokens (`--surface`, `--ink`, `--ink-soft`, `--line`,
`--field`, `--plum-ink`, `--fern-ink`, `--ember`, `--accent`), not the palette directly.

Contrast: every text pairing was calculated against WCAG AA (4.5:1 for text). The lowest is
5.06:1 (soft ink on a pressed page). Plum and fern bubbles carry cream text at 6.1:1 and
5.9:1; the bubbles themselves are not the only cue (they are also aligned left/right and
named). Colour is never the only signal.

**A note on the two palettes you liked ("dark parchment" and "moody but warm"):** this is a
blend. The desk is dark plum, the pieces on it are aged parchment, and the gold is the
shared accent. If you would rather lean one way, change `--desk` / `--parchment` only.

## Type

- **Display:** IM Fell English: an old-book serif for headings, questions and the code.
- **Handwriting:** Caveat: pencil notes only (categories, dates). Never for anything that
  must be read carefully (answers, buttons, errors). Used through the `.hand` class and a few
  component rules, at a larger size because handwriting reads small.
- **Body:** Hanken Grotesk: friendly and legible for messages, buttons and labels.
- Loaded from Google Fonts in `index.html` (allowed by the Content-Security-Policy in
  `public/_headers`). Fallbacks: Iowan Old Style/Georgia, a system script, Helvetica Neue.
- Scale: modular, ratio 1.25 (`--step--1` … `--step-5`). Inputs are always at least 16px.
- Sentence case everywhere. No all-caps labels.

## Scrapbook pieces (and where each is used)

Used with judgement, not sprinkled everywhere:

| Piece | Where |
| --- | --- |
| Parchment page (`.page`) | The question, the three option slips, history entries, the couple-code ticket |
| Arched top (`.page--arch`) | The question page only |
| Double-ruled border (`.page--framed`) | The question page only |
| Washi tape (`.page--taped`) | The question, the code tickets, and every third history entry |
| Torn edges (clip-path) | The three option slips (each different) |
| Wax seal | The sealed envelope, in your partner's green |
| Slight tilts | Option slips, history entries, the envelope |
| Pencil handwriting | Categories, dates, settings labels |
| Grain | One faint overlay on the whole app, and parchment grain on pages |

Messages stay as plain bubbles: reading and writing should be calm.

## Navigation

A bottom tab bar, like a normal app: **Today** (candle), **Messages** (sealed letter),
**Settings** (key). The current tab is gold with a small tab hanging from the rule above it.
It is hidden during onboarding, the waking screen, and while the keyboard is open.

## Space and shape

Spacing is a 4px-based scale (`--sp-1` … `--sp-7`). Radii: paper tag 4, field 10, button 12,
bubble 18, bubble tail 5, pill, plus the arch. The bubble tail is the one sharp corner and
points at the speaker. Paper has near-square corners; things you tap are softer.

## Motion

Tokens: durations `--dur-*`, easings `--ease-*` (including a springy one). Only `transform`
and `opacity` animate. Animations in use:

- Onboarding steps slide in the direction you are travelling
- Staggered entrance of lists
- Buttons depress on press
- Question options enter, and the chosen one expands (View Transitions API, with a plain fade fallback)
- Depth meter fills, and celebrates when full
- Sealed envelope that opens on reveal (the wax seal shrinks away)
- Message bubbles pop in
- Gentle waiting loop for the mascot
- "Waking the server up" screen

`prefers-reduced-motion` replaces all movement with simple fades (block at the end of
`motion.css`).

## Mascot

Pip, an original character drawn in SVG (`public/js/lib/mascot.js`), now a hand-cut paper
sticker (parchment body, a darker offset copy behind it, a thin cut edge). Six expressions:
happy, sleepy, waiting, curious, celebrating, shy. `MASCOT_IMAGES` in `public/js/config.js`
lets you swap any expression for your own image file later without touching screens.

## Icons

A small custom SVG set in `public/js/lib/icons.js`, drawn on one grid with one stroke
weight. No emoji used as icons.

## Layout rules

- Phone first, one column, 44px minimum tap targets (the tab bar is 58px)
- Safe-area insets honoured (notch and home bar); `100dvh` with a fallback
- Keyboard handling uses `visualViewport` so the composer stays above the keyboard
- No rubber-band scrolling on the app shell, no tap highlight flash

## Banned list (checked in the review)

Gradients as decoration; glassmorphism/blur panels; cards inside cards; one radius
everywhere; the same generic grey shadow on everything; emoji as icons; centred hero with a
big number and a gradient; floating blobs; modals for everything (the old Settings bottom
sheet is gone: Settings is a page now); tracked-out ALL-CAPS eyebrow labels;
"WORD — fragment" labels; Inter/Roboto/Arial/system-ui/Poppins/Space Grotesk/Bricolage/DM Sans.
(The grain is a texture, not a gradient. The page edges are cut shapes, not shadows.)

## Copy

All words live in `public/js/copy.js` in a warm, playful voice. Errors say what happened
and what to do, and do not apologise.
