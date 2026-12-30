// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// How the ring menu looks over your world, and the menu inside the headset. You choose from fixed lists, so it stays readable and works the same everywhere.
// world.json or web3d.json: "look": { "material": "paper", "shape": "round", "font": "hand", "colors": ["#ffd27a", "#ff7ac8"] }. Everything is optional.
// What you leave out follows from your style. No imports, runs anywhere.
export const MATERIALS = ['glass', 'metal', 'paper', 'pixel', 'neon', 'clay', 'facet'];
export const SHAPES = ['liquid', 'round', 'angular'];
export const FONTS = {
  sans: '',
  serif: 'Georgia, "Noto Serif", "Times New Roman", serif',
  mono: 'ui-monospace, "Cascadia Mono", "Roboto Mono", Menlo, Consolas, monospace',
  rounded: 'ui-rounded, "SF Pro Rounded", "Varela Round", Quicksand, "Arial Rounded MT Bold", system-ui, sans-serif',
  hand: '"Segoe Print", "Bradley Hand", "Noteworthy", "Comic Neue", cursive'
};
const BY_STYLE = {
  realistic: ['glass', 'liquid', 'sans'],
  stylized: ['clay', 'round', 'rounded'],
  'low-poly': ['facet', 'angular', 'sans'],
  'pixel-art': ['pixel', 'round', 'mono'],
  voxel: ['pixel', 'angular', 'mono'],
  'hand-drawn': ['paper', 'round', 'hand'],
  cyberpunk: ['neon', 'angular', 'mono', ['#38e8ff', '#ff5fc4']],
  other: ['glass', 'liquid', 'sans']
};
const HEX = /^#[0-9a-f]{6}$/i,
  rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255),
  hex = (c) =>
    '#' +
    c
      .map((v) =>
        Math.round(v * 255)
          .toString(16)
          .padStart(2, '0')
      )
      .join('');
const light = (c) =>
  c.reduce((s, v, i) => s + [0.2126, 0.7152, 0.0722][i] * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), 0);
/** Dark colours are lifted until dark writing can be read on them: at least 4.5 to 1. */
export function lift(h) {
  let c = rgb(h);
  for (let i = 0; i < 40 && light(c) < 0.24; i++) c = c.map((v) => v + (1 - v) * 0.08);
  return hex(c);
}
/** The complete look of a world: { material, shape, font, colors, own }. own says whether the colours are the creator's. */
export function lookOf(w) {
  const l = w?.look && typeof w.look === 'object' ? w.look : {},
    [material, shape, font, tint] = BY_STYLE[[].concat(w?.style ?? [])[0]] ?? BY_STYLE.other,
    c = Array.isArray(l.colors) ? l.colors.filter((x) => HEX.test(x)).slice(0, 2) : [],
    own = c.length ? c : tint;
  return {
    material: MATERIALS.includes(l.material) ? l.material : material,
    shape: SHAPES.includes(l.shape) ? l.shape : shape,
    font: Object.hasOwn(FONTS, l.font ?? '') ? l.font : font,
    colors: own ? [lift(own[0]), lift(own[1] ?? own[0])] : ['#8ff3e4', '#b9b0ff'],
    own: !!own
  };
}
/** What is wrong with a look, as plain sentences. Nothing here stops a world: a wrong entry is ignored. */
export function checkLook(w) {
  const l = w.look,
    bad = [];
  if (l === undefined) return bad;
  if (!l || typeof l !== 'object' || Array.isArray(l))
    return ['look: an object, for example { "material": "paper", "colors": ["#ffd27a"] }'];
  if (l.material !== undefined && !MATERIALS.includes(l.material))
    bad.push(`look.material: one of ${MATERIALS.join(', ')}`);
  if (l.shape !== undefined && !SHAPES.includes(l.shape)) bad.push(`look.shape: one of ${SHAPES.join(', ')}`);
  if (l.font !== undefined && !Object.hasOwn(FONTS, l.font))
    bad.push(`look.font: one of ${Object.keys(FONTS).join(', ')}`);
  if (
    l.colors !== undefined &&
    !(Array.isArray(l.colors) && l.colors.length >= 1 && l.colors.length <= 2 && l.colors.every((c) => HEX.test(c)))
  )
    bad.push('look.colors: one or two colours like "#ffd27a"');
  return bad;
}
