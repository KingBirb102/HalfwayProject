# Design system

All values live in `public/css/tokens.css`. Change a token there and the whole app follows.
Light theme only (a deliberate phase 1 choice).

## Colour

| Token | Hex | Job |
| --- | --- | --- |
| `--paper` | `#fbf8f4` | The page surface |
| `--ink` | `#2a2230` | Text |
| `--plum` | `#8c3f7a` | **You**: your bubbles, buttons, accents. Always flat. |
| `--fern` | `#3e7a3f` | **Your partner**: their bubbles, "answered" and success states |
| `--mist` | `#e9e3ea` | Tracks, chips, disabled |
| `--ember` | `#b3261e` | Errors only |

Plus supporting shades (`--plum-deep`, `--plum-wash`, `--fern-deep`, `--fern-wash`,
`--ink-soft`, `--line`, `--line-strong`, `--pip-body`). Pairings that carry text were
checked against WCAG AA contrast (20 pairs, all pass). Colour is never the only cue:
your bubbles are also right-aligned, and the partner's are left-aligned with a name.

## Type

- **Display:** Young Serif (headings, the couple code, the wordmark). A warm, slightly
  old-fashioned serif with character at large sizes.
- **Body:** Hanken Grotesk. Friendly, legible, not one of the overused defaults.
- Loaded from Google Fonts in `index.html`. Fallbacks: Iowan Old Style/Georgia and Helvetica Neue.
- Scale: modular, ratio 1.25 (`--step--1` … `--step-5`). Inputs are always at least 16px
  so iOS does not zoom the page when you tap one.
- Sentence case everywhere. No all-caps labels.

## Space and shape

Spacing is a 4px-based scale (`--sp-1` … `--sp-7`). Radii are a scale where each size has a
job (tag 6, field 12, button 14, bubble 20, bubble tail 6, sheet 28, pill). The bubble tail
is the one sharp corner and points at the speaker.

## Motion

Tokens: durations `--dur-*`, easings `--ease-*` (including a springy one). Only `transform`
and `opacity` animate. Animations in use:

- Onboarding steps slide in the direction you are travelling
- Staggered entrance of lists
- Buttons depress on press
- Question options enter, and the chosen one expands (View Transitions API, with a plain fade fallback)
- Depth meter fills, and celebrates when full
- Sealed envelope that opens on reveal
- Message bubbles pop in
- Gentle waiting loop for the mascot
- "Waking the server up" screen

`prefers-reduced-motion` replaces all movement with simple fades (block at the end of
`motion.css`).

## Mascot

Pip, an original character drawn in SVG (`public/js/lib/mascot.js`) with six expressions:
happy, sleepy, waiting, curious, celebrating, shy. `renderMascot(expression)` draws it.
`MASCOT_IMAGES` in `public/js/config.js` lets you swap any expression for your own image
file later without touching screens.

## Icons

A small custom SVG set in `public/js/lib/icons.js`, drawn on one grid with one stroke
weight. No emoji used as icons.

## Layout rules

- Phone first, one column, 44px minimum tap targets
- Safe-area insets honoured (notch and home bar); `100dvh` with a fallback
- Keyboard handling uses `visualViewport` so the composer stays above the keyboard
- No rubber-band scrolling on the app shell, no tap highlight flash

## Banned list (checked in the stage 4 review)

Gradients as decoration; glassmorphism/blur panels; cards inside cards; one radius
everywhere; the same generic grey shadow on everything; emoji as icons; centred hero with a
big number and a gradient; floating blobs; modals for everything (we use a bottom sheet
only for Settings and the time zone picker); tracked-out ALL-CAPS eyebrow labels;
"WORD — fragment" labels; Inter/Roboto/Arial/system-ui/Poppins/Space Grotesk/Bricolage/DM Sans.

## Copy

All words live in `public/js/copy.js` in a warm, playful voice. Errors say what happened
and what to do, and do not apologise.
