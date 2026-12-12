# Design system: why Halfway looks the way it does

Halfway is a cozy, personal journal for two people far apart. The look is one lamp in a
dark room. The full rules are in `docs/design-guidelines.md`. This file records the reasoning
and the decisions that should not be revisited casually.

## Decisions

- **Dark, genuinely dark.** The background is deep purple-black, not grey. Cream text, never pure white.
- **Purple leads, green supports.** Purple is "you" and the main action. Deep green is "your partner" and the second accent.
- **Serif for headings, sans for everything else.** IM Fell English gives warmth to titles. Hanken Grotesk keeps answers and buttons easy to read.
- **No handwriting.** It was removed because the answers and notes must be easy to read.
- **Content first, actions low.** The question and answers sit high. Buttons come after negative space.
- **Roomy and rounded, not heavy.** Buttons, fields and bubbles have generous radii and space.
- **No decoration for its own sake.** No gradients, glass, textures, tape, arches or wax seals. A border or rule only where it helps a list.
- **One companion, one expression per screen.** The companion reacts to the moment without interrupting it.
- **Motion that means something.** Everything respects reduced motion.

## Where the values live

- Colours, type, space, radii and motion: `public/css/tokens.css` (one palette block).
- Onboarding layout and type: `public/css/startup.css` (scoped under `.ob`).
- Shared components and screens: `components.css`, `screens.css`.
- Motion and reduced-motion overrides: `motion.css`.
- The companion: `public/js/lib/mascot.js` (temporary stand-in), with real art set in `MASCOT_IMAGES`.

## Accessibility checks

Contrast was checked against the surface values. Text is at least 4.5:1 (AA). Field borders
and focus rings are at least 3:1. The results are noted beside the tokens.
