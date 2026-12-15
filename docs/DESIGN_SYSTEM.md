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

## Startup look (sign-up, log in, splash, waking)

The startup screens use their own palette and fonts. The main tabs keep the look above until they are redone.

- **Palette:** background `#2C2B3B` with a faint matte grain (an SVG noise tile, so there is no image file), Pip `#7E6E89`, buttons `#74647F`, Pip's blush `#F2B177` for small accents, text `#FFFFFF`.
- **Fonts:** Architects Daughter for the "HalfWay" logo, Fraunces for everything else.
- **Buttons:** pill-shaped. The "I already have an account" style is an underlined link.
- **Scope:** every rule sits under `#app.is-startup`. `main.js` adds that class while the startup screens show, and removes it on the main tabs. Overrides live in `public/css/startup.css`.
- **Pip:** see `docs/PIP_CHARACTER_SHEET.html`.
- **Layout:** every step is a picture, then the words, then the buttons (buttons pinned to the bottom and kept on screen with a sticky bar if the step is tall). `layout()` in `screens/onboarding.js` builds it, and each step picks a `variant` so no two steps look alike:

  | Step | Variant | Picture | Words |
  |---|---|---|---|
  | welcome | `welcome` | two Pips and a dotted path, in a card | big tagline, centred |
  | name | `focus` | Pip thinking, with a bubble | centred, one big underlined field |
  | choice | `choice` | two Pips and a heart | centred, two cards low on the screen |
  | code | `code` | a ticket and Pip | centred, four big boxes |
  | timezone | `clock` | a clock and Pip | the city, centred, then a rule card |
  | account | `form` | small Pip, top left | left-aligned, pill fields |
  | together | `date` | a calendar and Pip | centred, one date field |
  | share | `share` | an envelope and Pip (confetti when they join) | centred, a dashed ticket with the code |
  | a2hs | `phone` | the phone drawing | left-aligned, numbered cards |
  | finish | `celebrate` | confetti and Pip celebrating | centred, large |
  | login | `login` | Pip, happy | centred, pill fields |

- **Pictures:** `public/js/lib/scenes.js` (Pip plus simple props). Sizes are set by `.scene--*` in `startup.css`; on phones shorter than 780px they shrink so the buttons always fit.

## Where the values live

- Colours, type, space, radii and motion: `public/css/tokens.css` (one palette block).
- Onboarding layout and type: `public/css/startup.css` (scoped under `.ob`).
- Shared components and screens: `components.css`, `screens.css`.
- Motion and reduced-motion overrides: `motion.css`.
- The companion: `public/js/lib/mascot.js` draws Pip from `public/js/lib/pip.js` (the supplied artwork). Real art for one face can be set in `MASCOT_IMAGES`.

## Accessibility checks

Contrast was checked against the surface values. Text is at least 4.5:1 (AA). Field borders
and focus rings are at least 3:1. The results are noted beside the tokens.


## Two looks (new and classic)
`<html data-look="new|classic">` (default `new`, set by `lib/look.js` from Settings). The new look = the startup palette and fonts applied to the whole app through the token block in `startup.css` (`html[data-look='new'] #app`), plus the shape changes in `look-new.css`. The classic look is simply the original tokens in `tokens.css` with none of the new rules matching. To change a colour for the new look, edit the token block; to change how a piece is shaped, edit `look-new.css`. Never hard-code a look in a component's own stylesheet.
