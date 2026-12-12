# Halfway design guidelines

Halfway should feel like **a cozy, personal journal for two people who are far apart**: a small
private space that belongs to two people. This document says how it looks, why, and how to
extend it. The startup (sign-up, log in, the first steps) is the first place this is applied.

The code lives in:

- `public/css/tokens.css`: the shared palette, type, spacing, radii and motion values (the whole app).
- `public/css/startup.css`: the startup palette and components, scoped to `.ob` (startup only).
- `public/css/motion.css`: motion, including Pip's idle movement and reduced motion.
- `public/js/lib/mascot.js`: Pip, the mascot, drawn in code.
- `public/js/copy.js`: every word.

## 1. Philosophy

- **Cozy and intimate, not corporate.** Soft shapes, warm text, a friendly voice.
- **Calm.** Few elements per screen. Negative space is part of the design, not leftover room.
- **Whimsical, lightly.** One small companion (Pip) and the occasional playful line. Nothing more.
- **Two people.** Purple is "you", green is "your person", and Pip is split between them.

Avoid: generic SaaS looks, gradients and glass, bright or neon colours, borders around everything,
cards inside cards, decorative clutter, template-style onboarding.

Inspiration: the composition and calm of Hush's journaling onboarding (content up top, actions
low, lots of air, roomy rounded buttons). The principles are borrowed, not copied.

## 2. Colour

### Palette (CSS variables, set on `.ob` in `startup.css`)

| Token | Hex | Role | Contrast on the surface |
| --- | --- | --- | --- |
| `--surface` | `#17131b` | Background | - |
| `--surface-raised` | `#211a26` | A lifted panel (the code panel), fields | - |
| `--surface-elevated` | `#2b2231` | Pressed rows, disabled buttons, progress track | - |
| `--ink` | `#eee5dc` | Primary text (warm cream, never pure white) | 14.7:1 |
| `--ink-soft` | `#bdb0be` | Secondary text | 8.8:1 |
| `--ink-muted` | `#897f8d` | Hints and disabled text only | 4.8:1 |
| `--plum` | `#805080` | Primary buttons, progress, "you" | button text `--on-plum` 5.0:1 |
| `--plum-deep` | `#624267` | Pressed plum | button text 6.8:1 |
| `--plum-ink` | `#d6a8d0` | Small plum text (links, quiet accents) | 9.0:1 |
| `--fern` | `#344c3c` | Dark green fills, "your person" | `--on-fern` 7.5:1 |
| `--fern-ink` | `#a9c4a2` | Small green text, icons | 9.7:1 |
| `--green-accent` | `#536d54` | Secondary green: rules and Pip's right half | decorative |
| `--line-strong` | `#918299` | Field borders | 4.7:1 (3:1 is the minimum for a control) |
| `--accent` | `#a9c4a2` | Focus rings | 9.7:1 |
| `--ember` | `#f0a39a` | Error text | 9.1:1 |

Rules:

- **Purple dominates.** Green is a secondary accent: rules, the partner's side, illustration.
- Prefer dark, muted greens and purples. Never neon.
- Components read the semantic names above, never the raw hex. Change the palette in one place.
- Colour is never the only signal: errors also say what went wrong; "you" and "your person"
  are also labelled by name.
- All text pairings are at least 4.5:1 (WCAG AA). Non-text controls are at least 3:1.

### Relation to the main app

The app's shared palette (`tokens.css`, the "desk and parchment" look) is still in place outside
the startup. The startup palette is only defined on `.ob`. When the design is extended to the main
app, move these values into `:root` in `tokens.css` and retire the old ones.

## 3. Typography

- **Display (serif):** IM Fell English, for titles, the couple code and questions. Weight 400.
- **Body (sans):** Hanken Grotesk, for ledes, labels, buttons and everything that is read or pressed.
- **Handwriting:** Caveat, only for small pencil notes in the main app. Not used in the startup.

Scale (startup):

| Use | Size | Line height | Notes |
| --- | --- | --- | --- |
| Welcome title | `clamp(2.6rem, 12vw, 3.4rem)` | 1.02 | tight tracking (-0.015em) |
| Screen title (`h1`) | `clamp(2rem, 8vw, 2.5rem)` | 1.12 | `text-wrap: balance` |
| Lede | 17px | 1.55 | secondary colour, max about 30 characters wide |
| Label | 13px, semibold | - | secondary colour |
| Button | 17px, semibold | 1 | 0.01em tracking |
| Code | `--step-4` | 1.1 | 0.14em tracking, serif |

Inputs are always at least 16px, so iOS Safari never zooms in.

## 4. Layout and spacing

- **Shape of a screen:** content high and centred, a generous gap, then actions low. Users look at the
  middle and top to understand the screen, then at the bottom to act.
- **Margins:** 24px on both sides of every step (`--sp-5`). Nothing sits closer to the edge.
- **Vertical space:** the top padding of content uses `clamp(24px, 9svh, 48px)`, so it adapts to short
  and tall phones. Nothing is pinned to a pixel position.
- **Safe areas:** the top bar uses `env(safe-area-inset-top)`, and the action bar uses
  `env(safe-area-inset-bottom)`. Test in both orientations of a tall phone and a short one.
- **Spacing scale:** the 4px-based scale in `tokens.css` (`--sp-1` … `--sp-7`). Use it. Do not invent values.
- **Dividers:** hairlines (`--line`) separate choices. Use them sparingly; spacing does most of the work.

## 5. Buttons

- **Primary:** full width, 56px tall, 16px corner radius, plum fill, cream text. Flat, no shadow.
  Pressing scales it to 97% and deepens the colour.
- **Secondary (quiet):** 48px, no fill, soft-cream text. It is accessible but does not compete.
- **Disabled:** elevated surface fill and muted text. Still readable, clearly off.
- **Never:** tiny buttons (under 44px tall), pill shapes by default, bright CTAs, heavy shadows,
  two primary buttons on one screen.

Shared classes (`.btn`, `.btn--wide`, `.btn--quiet`) are used everywhere. The startup only
changes their size and radius inside `.ob`.

## 6. Inputs and choices

- Fields: 56px tall, 14px radius, a 1px field border in `--line-strong`, a 2px green focus ring.
- The couple code and similar boxes: 60px tall, 14px radius.
- Choices (create or join): hairline rows with a serif title, a soft line, and a green arrow. No boxes.
- Errors appear under the field that caused them, in `--ember`, and are written in plain words.

## 7. Pip, the mascot

Pip is Halfway's companion. It appears in the startup on most screens and stays recognisable
everywhere it shows up.

### Design

- **Shape:** a round, soft body, the way a small companion should look.
- **Split body:** the left half is plum (you) and the right half is green (your person). Pip is what
  "halfway" looks like. Keep this split in any new artwork.
- **Appendages:** three small feet under the body (plum, a middle cream-grey, green). They wiggle
  gently when idle. A sprout on top leans differently for each expression.
- **Face:** two dot eyes with a small highlight, a simple mouth, and soft blush. Faces carry the
  emotion; do not add more detail.
- **Colours** come from `--pip-a`, `--pip-b`, `--pip-face`, `--pip-cheek` and `--pip-body`.

It is an original character. Its inspiration is the broad appeal of soft, rounded, expressive
companions (such as Takodachi from Hololive), but it reproduces none of that character.

### Expressions

`happy` (welcome, finish), `curious` (asking for a name), `waiting` (waiting for a partner),
`shy` (asking for the code), `sleepy` (quiet moments), `celebrating` (finish, partner joined).
Add a new expression by adding one entry to `FACES` in `mascot.js`.

### Use

- Pip is the one illustration in the startup. Its size is 84px in a step header, 96px while waiting,
  and 148px on the welcome and finish screens.
- Keep Pip at the top, left-aligned with the title, so it reads as a companion, not a sticker.
- Pip should never be a random decoration: the expression should match what the screen is about.
- Custom artwork: set a path in `MASCOT_IMAGES` in `config.js`. The same expression names apply.

### Motion

- Idle: a slow bob of the body (3.4s), a feet wiggle (2.6s), and a blink every few seconds.
- Celebrating: a short hop.
- All of this stops under `prefers-reduced-motion`.

## 8. Illustration

- Flat fills, no outlines heavier than 3 units (in the 120-unit artboard), no gradients.
- Round shapes and one soft highlight. Keep the artboard at 120 × 120 with the feet inside it.
- Shadows are a single flat ellipse under the figure, at low opacity.
- Use the palette tokens. An illustration should look right in the startup's colours without edits.

## 9. Motion

- **Purposeful:** a screen moves in to show that it changed (slide forward and back), and a
  progress segment fills as you advance. That is the whole list for the startup.
- **Quick and soft:** 120ms for press feedback, 200 to 320ms for screen parts, 520ms for
  progress. Easing: `--ease-out` for arrivals, `--ease-in-out` for leaving.
- **Continuity:** Pip keeps the same place from step to step, and its expression changes with the
  screen. Do not force more transitions than that.
- **Reduced motion:** all movement becomes a short fade. Pip stops moving. Nothing essential
  depends on animation.

## 10. Components (startup)

| Component | Where | Notes |
| --- | --- | --- |
| Progress bar | top of each step | Hidden on welcome, login and finish |
| Back button | top left | Hidden where going back would be wrong (after the account exists) |
| Primary and quiet buttons | bottom of each step | Sticky, with safe-area padding |
| Choice rows | create or join | Hairline rows |
| Time zone card | time zone step | Serif city, small detail lines, and a green-ruled note |
| Code panel (`.ticket`) | share step | Raised panel, large serif code, copy and share buttons below |
| Mascot (Pip) | most steps | See section 7 |

## 11. Accessibility

- Text contrast: 4.5:1 minimum (the table above). Controls: 3:1 minimum.
- Touch targets: at least 44px tall. Primary buttons are 56px.
- Focus: a visible 2px green ring on every control.
- Motion: respects `prefers-reduced-motion`.
- Words over icons: every icon button has a label (`aria-label`), and every field has a visible label.

## 12. Extending the design to the main app

Before moving this look to the rest of Halfway, consider:

1. **Pip is shared.** `renderMascot` is used on Today, the wake screen and the depth meter, so the new
   drawing already appears there. Check those screens when you next look at them.
2. **Two palettes exist.** The main app still uses the parchment and desk palette from `tokens.css`.
   Choose one, and merge the startup values into `:root`.
3. **The startup has no parchment.** Its pieces are raised panels on the surface. Decide whether the
   main app's "page" pieces should change to match.
4. **Fonts:** IM Fell English, Hanken Grotesk and Caveat are loaded from Google Fonts. Check that the
   Content-Security-Policy in `public/_headers` still allows them.
5. **Test on a real iPhone.** The layout was checked in a headless browser at 375 × 667 and
   430 × 932. Safe areas and the keyboard need a real device.
