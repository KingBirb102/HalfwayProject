# Halfway design guidelines

Source: the design doc supplied with the redo. These rules replace the earlier "scrapbook" rules
and the first startup pass. Where this file and the code disagree, fix the code.

## The feeling

Halfway is a cozy, personal journal for two people who are far apart. It should feel like a
small room with one lamp on, not a dashboard. Calm, warm, a little private. Never corporate,
never a SaaS product, never loud.

## Colour

Dark, and genuinely dark (not grey-dark). Purple is dominant, deep green is secondary.

| Token | Hex | Use |
| --- | --- | --- |
| `--night` | `#17131B` | background |
| `--night-raised` | `#211A26` | lifted areas, bars, the code panel, fields |
| `--night-elevated` | `#2B2231` | pressed rows, tracks, disabled things |
| `--plum` | `#805080` | main colour: your bubbles, primary actions |
| `--plum-deep` | `#624267` | pressed plum |
| `--green` | `#344C3C` | second colour: your partner's bubbles, badges |
| `--green-accent` | `#536D54` | rules and illustration accents |
| `--cream` | `#EEE5DC` | primary text |
| `--mauve` | `#BDB0BE` | secondary text |
| `--mauve-muted` | `#897F8D` | hints only, never anything essential |

Rules:
- Text meets WCAG AA (4.5:1 small text, 3:1 large text and field borders). Checked values are in the token comments.
- No gradients, no glass, no glow, no pure white or pure black.
- Colour is never the only cue (an error also has words and an icon).

## Typography

- Headings: IM Fell English (serif). Body, labels, buttons and answers: Hanken Grotesk (sans).
- Handwriting is gone. Notes use the sans, smaller and calmer.
- Body text is 16px minimum (also stops iOS zooming into inputs).
- Line length stays readable (about 60 to 70 characters on wide screens).

## Composition

- The content is high and central. Titles and answers come first.
- Calls to action sit lower, with negative space between the content and the button.
- Buttons are roomy and rounded (`--r-button`, 16px, 56px tall on the start flow).
- One primary action per screen. Secondary actions are plain text links.
- Avoid borders around everything, cards inside cards, and boxes inside boxes. Separate things with space first; a hairline only where a list needs it.
- Everything works at phone width with a 16px side gutter, and nothing scrolls sideways.

## Shape and space

- Radii come from the scale in `tokens.css`: 8 (tags), 14 (fields), 16 (buttons), 22 (bubbles), 24 (sheets), 999 (pills).
- Spacing uses the 4px-based `--sp-*` scale. Generous by default.

## The companion

- One recurring companion appears on screens, with one expression per screen.
- Pip is the app's companion, drawn from the supplied artwork (`Pip.svg`). The body, halo and cheek ticks are unchanged. Only the faces are new.
- Ten faces: neutral (calm), happy, happier, sleepy, sad, excited, blushing, thinking, celebrating, sorry. The full set, with what each one is for and the SVG code, is in `docs/PIP_CHARACTER_SHEET.html`.
- The art is data in `public/js/lib/pip.js`. Change it there, then run `node tools/build-pip.mjs` to refresh the SVG files in `public/assets/pip/` and the character sheet.
- Pip's colours are fixed hex values (not theme tokens), so he looks the same on every screen.
- Real artwork for one face can still be swapped in through `MASCOT_IMAGES` (`config.js`).

## Motion

- Subtle and purposeful: fades, small rises and the question expanding. Nothing bounces for its own sake.
- Idle motion (companion bob, tentacle sway, blink) is CSS only in `motion.css`.
- Everything respects `prefers-reduced-motion`: animations stop, and the state they showed is still clear.

## Accessibility

- Visible focus ring on every control (`--accent`, 3px).
- Touch targets are at least 44px.
- Every mascot has an `aria-hidden` label unless it carries meaning, in which case it is labelled.
- Errors are words, linked to their field, and announced politely.

## Words

- Warm, short sentences, calm rather than playful-loud. Copy lives in `copy.js` only.
- Never write user text through `innerHTML`. It always goes through `textContent`.
