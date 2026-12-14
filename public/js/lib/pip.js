/**
 * public/js/lib/pip.js
 * Purpose:  THE ART OF PIP, as plain data. Every expression is a list of SVG element specs,
 *           so the same drawing can be turned into DOM (lib/mascot.js, in the app) or into
 *           SVG text (tools/build-pip.mjs, for public/assets/pip/*.svg and the character sheet).
 * Used by:  lib/mascot.js, tools/build-pip.mjs.
 * Depends:  nothing (no DOM), so the build script can import it in Node.
 *
 * WHAT IS ORIGINAL ARTWORK: the body silhouette, the halo and the cheek ticks come straight from
 * the supplied Pip.svg, unchanged. Only the faces are new, one per emotion. Keep it that way:
 * if Pip's body changes, change it here once.
 *
 * COORDINATES: a 188 x 188 box, same as the supplied file. Faces sit on the anchors
 * LEFT_EYE, RIGHT_EYE and MOUTH below, so every expression lines up with the same head.
 *
 * COLOURS are fixed hex values (not CSS variables), so Pip looks identical on every screen.
 */

export const PIP_COLORS = {
  body: '#7E6E8A', // Pip's body and halo fill
  outline: '#2B2B3B', // the outline (very close to the background on purpose)
  face: '#3C3C52', // eyes, mouth, lids and the halo's inner ring
  blush: '#F2B177', // cheeks
  white: '#FFFFFF', // highlights, sparkles, tears
};

const C = PIP_COLORS;

// Where the features sit (from the supplied drawing).
const LEFT_EYE = { x: 60, y: 121 };
const RIGHT_EYE = { x: 110, y: 117 };
const MOUTH = { x: 83, y: 131 };

/** A small builder so the art reads like the drawing: el('path', {...}). */
export const el = (tag, attrs = {}, children = []) => ({ tag, attrs, children });

// ---- Shared parts (from the supplied Pip.svg) ----------------------------------------------

// Body and tentacles in one silhouette. The outline is a 14px stroke painted UNDER the fill
// (paint-order), so only its outer 7px shows: the same look as the original mask.
const BODY_D =
  'M53.4373 62.9902C56.1877 61.9891 59.229 63.4068 60.2302 66.1572L63.2898 74.5644C71.6717 69.9031 81.7183 67.1874 92.5193 67.1874C109.523 67.1875 124.658 73.9146 134.369 84.3759L141.742 77.5009C143.762 75.618 146.925 75.7286 148.808 77.748L150.513 79.5761C152.397 81.5957 152.286 84.7602 150.266 86.6435L141.566 94.7558C144.153 100.011 145.582 105.771 145.582 111.812C145.582 113.079 145.517 114.333 145.394 115.573V136.662C151.144 139.957 154.288 145.469 152.614 150.067C150.642 155.484 142.734 157.578 134.949 154.745C134.451 154.564 133.966 154.367 133.495 154.155C133.451 154.167 133.407 154.179 133.363 154.19C131.352 158.178 126.927 161.3 121.457 162.069C117.315 162.651 113.377 161.771 110.392 159.887C106.86 163.174 101.093 165.1 94.7283 164.655C89.0769 164.26 84.1516 162.079 80.99 158.972C77.9585 161.392 73.521 162.801 68.6541 162.546C62.5521 162.226 57.3935 159.377 54.9617 155.475C54.2443 155.936 53.4806 156.361 52.6726 156.738C45.6651 160.006 38.069 158.546 35.7058 153.478C33.9028 149.611 35.6688 144.763 39.7195 141.229C39.5873 140.402 39.5193 139.553 39.5193 138.687V114.687C39.5193 114.51 39.5224 114.334 39.5281 114.158C39.4802 113.381 39.4568 112.599 39.4568 111.812C39.4568 100.923 44.0955 90.9458 51.8005 83.1992L47.3103 70.8603C46.3092 68.1098 47.7269 65.0685 50.4773 64.0673L53.4373 62.9902Z';

const HALO = [
  el('ellipse', { cx: 98.8937, cy: 41.8123, rx: 34.875, ry: 17.375, transform: 'rotate(17 98.8937 41.8123)', fill: C.outline }),
  el('ellipse', { cx: 98.8938, cy: 41.8123, rx: 26.1875, ry: 9.9375, transform: 'rotate(17 98.8938 41.8123)', fill: C.body }),
  el('ellipse', { cx: 98.6439, cy: 42.3123, rx: 21.375, ry: 5.5625, transform: 'rotate(15 98.6439 42.3123)', fill: C.face }),
];

// Little blush ticks flanking the mouth, from the original. They appear on every face.
const BLUSH_TICKS = [
  [52.2487, 127.447, 5.1875], [55.6428, 128.071, 4.3125], [59.1731, 128.15, 4.5625],
  [108.624, 128.572, 5.1875], [112.018, 129.196, 4.3125], [115.548, 129.275, 4.5625],
].map(([x, y, h]) => el('rect', { x, y, width: 1.85, height: h, rx: 0.74, ry: 0.74, transform: `rotate(14 ${x} ${y})`, fill: C.blush }));

const stroke = (d, extra = {}) => el('path', { d, fill: 'none', stroke: C.face, 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...extra });
const dot = (cx, cy, rx, ry) => el('ellipse', { cx, cy, rx, ry, fill: C.face });
const shine = (cx, cy, r = 1.6) => el('circle', { cx, cy, r, fill: C.white });
const sparkle = (d) => el('path', { d, fill: 'none', stroke: C.white, 'stroke-width': 2.4, 'stroke-linecap': 'round' });

// Eyes drawn as arcs. "^" is a happy closed eye, "u" a soft downcast one.
const archEyes = (up = true) => [
  stroke(up ? 'M52 122 Q60 112 68 122' : 'M52 121 Q60 125 68 121'),
  stroke(up ? 'M102 118 Q110 108 118 118' : 'M102 117 Q110 121 118 117'),
];

// The lids from the original drawing: "content and sleepy".
const SLEEPY_EYES = [
  el('rect', { x: 50.8569, y: 120.602, width: 18.875, height: 4.75, rx: 1.5, ry: 1.5, transform: 'rotate(-21 50.8569 120.602)', fill: C.face }),
  el('rect', { x: 98.1021, y: 114.372, width: 23.875, height: 5.125, rx: 1.2, transform: 'rotate(17 98.1021 114.372)', fill: C.face }),
];

// ---- The faces ------------------------------------------------------------------------------
// Each entry: `face` (the features), optional `extras` (sparkles, tears, thought dots),
// `blink` (does the idle blink apply), and `blush` (extra cheek strength, 0 to 1).

export const EXPRESSIONS = {
  neutral: {
    label: 'Neutral / calm',
    use: 'Default. Waiting, quiet moments, "nothing new yet".',
    blink: true, blush: 0,
    face: [dot(LEFT_EYE.x, LEFT_EYE.y, 3.4, 4.4), dot(RIGHT_EYE.x, RIGHT_EYE.y, 3.4, 4.4), stroke('M76 133 H90', { 'stroke-width': 2.4 })],
  },
  happy: {
    label: 'Happy',
    use: 'Something nice happened, a friendly hello.',
    blink: false, blush: 0.25,
    face: [...archEyes(true), stroke('M75 129 Q83 137 91 129')],
  },
  happier: {
    label: 'Happier',
    use: 'Bigger than happy: a good answer, a win, "yay".',
    blink: false, blush: 0.45,
    face: [...archEyes(true), el('path', { d: 'M74 128 Q83 129 92 128 Q90 141 83 141 Q76 141 74 128 Z', fill: C.face })],
  },
  sleepy: {
    label: 'Sleepy',
    use: 'Sleeping: the server is waking up, the app is idle, late night. This is the supplied artwork, exactly.',
    blink: false, blush: 0,
    face: [...SLEEPY_EYES, stroke('M72.2688 129.27C74.7688 132.145 78.0188 130.27 79.8938 129.145C82.1438 127.52 83.7688 127.895 86.0188 129.145C89.0188 130.895 91.5188 132.02 93.8938 129.895', { 'stroke-width': 1 })],
  },
  sad: {
    label: 'Sad',
    use: 'Something hurt, a sad answer, "I miss you".',
    blink: false, blush: 0,
    face: [
      dot(LEFT_EYE.x, LEFT_EYE.y + 1, 3.4, 4.6),
      dot(RIGHT_EYE.x, RIGHT_EYE.y - 2, 3.4, 4.6),
      stroke('M52 115 L67 110'), // left brow, inner end higher
      stroke('M102 108 L117 113'), // right brow, inner end higher
      stroke('M76 139 Q83 131 90 139'), // downturned mouth
    ],
    extras: [el('path', { d: 'M118 126 Q121.5 131.5 118 134 Q114.5 131.5 118 126 Z', fill: C.white, opacity: 0.85 })],
  },
  excited: {
    label: 'Excited',
    use: 'Big news, "ooh", a new question just arrived.',
    blink: true, blush: 0.4,
    face: [
      el('circle', { cx: LEFT_EYE.x, cy: LEFT_EYE.y - 1, r: 5.6, fill: C.face }), shine(LEFT_EYE.x + 1.6, LEFT_EYE.y - 3),
      el('circle', { cx: RIGHT_EYE.x, cy: RIGHT_EYE.y - 1, r: 6, fill: C.face }), shine(RIGHT_EYE.x + 1.7, RIGHT_EYE.y - 3),
      el('ellipse', { cx: 84, cy: 134, rx: 5.5, ry: 6.5, fill: C.face }),
    ],
    extras: [sparkle('M22 92 L16 86'), sparkle('M16 110 L9 110'), sparkle('M154 92 L160 86')],
  },
  blushing: {
    label: 'Blushing (shy)',
    use: 'Shy, flustered, a compliment, "eek".',
    blink: false, blush: 0.95,
    face: [...archEyes(false), stroke('M80 133 Q84 135 88 133', { 'stroke-width': 2.4 })],
    extras: [
      el('ellipse', { cx: 46, cy: 129, rx: 7, ry: 4.5, fill: C.blush, opacity: 0.55 }),
      el('ellipse', { cx: 128, cy: 125, rx: 7, ry: 4.5, fill: C.blush, opacity: 0.55 }),
    ],
  },
  thinking: {
    label: 'Thinking',
    use: 'Working something out, a question, "hmm".',
    blink: true, blush: 0,
    face: [
      dot(LEFT_EYE.x + 1, LEFT_EYE.y - 4, 3.2, 4.2),
      dot(RIGHT_EYE.x + 1, RIGHT_EYE.y - 4, 3.2, 4.2),
      stroke('M77 134 Q82 130 87 134 Q91 138 95 134', { 'stroke-width': 2.4 }),
    ],
    extras: [el('circle', { cx: 160, cy: 58, r: 2.2, fill: C.white, opacity: 0.8 }), el('circle', { cx: 168, cy: 46, r: 3, fill: C.white, opacity: 0.8 }), el('circle', { cx: 177, cy: 33, r: 4, fill: C.white, opacity: 0.8 })],
  },
  celebrating: {
    label: 'Celebrating',
    use: 'Both answered, the day is revealed, a partner joined.',
    blink: false, blush: 0.5,
    face: [...archEyes(true), el('path', { d: 'M76 128 Q83 140 90 128 Z', fill: C.face })],
    extras: [sparkle('M22 92 L16 86'), sparkle('M16 110 L9 110'), sparkle('M154 92 L160 86'), sparkle('M83 16 L83 8'), sparkle('M118 22 L124 16')],
  },
  sorry: {
    label: 'Sorry',
    use: 'Apologising, something went wrong on our side, "oops".',
    blink: false, blush: 0.5,
    face: [...archEyes(false), stroke('M76 134 Q80 130 83 134 Q87 138 90 134', { 'stroke-width': 2.4 })],
    extras: [el('path', { d: 'M156 96 Q160 102 160 106 Q160 110 156 110 Q152 110 152 106 Q152 102 156 96 Z', fill: C.white, opacity: 0.85 })],
  },
};

/** Old names still used on the main screens, mapped to the new faces. */
export const ALIASES = { calm: 'neutral', waiting: 'neutral', curious: 'thinking', shy: 'blushing' };

/** Resolves a name (new or old) to a known expression. Unknown names fall back to happy. */
export function resolveExpression(name) {
  const key = ALIASES[name] || name;
  return EXPRESSIONS[key] ? key : 'happy';
}

/** The element list for one expression, in drawing order. */
export function pipElements(name) {
  const key = resolveExpression(name);
  const spec = EXPRESSIONS[key];
  const blushOpacity = spec.blush;
  const cheeks = blushOpacity > 0
    ? [
        el('ellipse', { cx: 47, cy: 128, rx: 6, ry: 4, fill: C.blush, opacity: blushOpacity * 0.6 }),
        el('ellipse', { cx: 127, cy: 124, rx: 6, ry: 4, fill: C.blush, opacity: blushOpacity * 0.6 }),
      ]
    : [];
  // Drawing order matches the original: body, then halo, then the face.
  return {
    key,
    body: [el('path', { d: BODY_D, fill: C.body, stroke: C.outline, 'stroke-width': 14, 'stroke-linejoin': 'round', 'paint-order': 'stroke' })],
    halo: HALO,
    cheeks,
    features: [...BLUSH_TICKS, ...spec.face],
    extras: spec.extras || [],
    blink: spec.blink,
  };
}

/** Plain SVG markup for one expression (used by the build script; the app builds DOM instead). */
export function pipMarkup(name, { title = '' } = {}) {
  const parts = pipElements(name);
  const toMarkup = (node) => {
    const attrs = Object.entries(node.attrs)
      .map(([k, v]) => `${k}="${String(v).replace(/"/g, '&quot;')}"`)
      .join(' ');
    return `<${node.tag}${attrs ? ` ${attrs}` : ''}${node.children.length ? `>${node.children.map(toMarkup).join('')}</${node.tag}>` : '/>'}`;
  };
  const all = [...parts.body, ...parts.halo, ...parts.cheeks, ...parts.features, ...parts.extras];
  const head = title ? `<title>${title}</title>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="188" height="188" viewBox="0 0 188 188" fill="none">${head}${all.map(toMarkup).join('')}</svg>\n`;
}
