// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// Single pieces that people wear on top of their figure, such as a cap they bought in a shop. Like the figure itself they travel as a short code,
// never as a file: "beanie.<colour>.<thread>" plus, if the maker wants, ".<width>.<pixels>" for something stitched on the front, and ".<x>_<y>_<size>" for where on the chest it is.
// Everything is made here from that code. A code this version does not know is simply not drawn.

/** Which shape goes where on the body. Only ever add. */
export const SHAPES = { beanie: 'head', shirt: 'top', sweater: 'top', hoodie: 'top' };
export const STITCH = { width: 96, height: 48 },
  WIDEST = 192; // STITCH: what the page for shops draws. A long line of letters may be up to WIDEST pixels wide.
const CODE =
    /^([a-z]{2,16})\.([0-9a-f]{6})\.([0-9a-f]{6})(?:\.(\d{1,3})\.([\w-]{1,800})(?:\.(-?\d{1,3})_(\d{1,3})_(\d{1,3}))?)?$/,
  ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** The code as { shape, slot, color, thread, stitch }, or null if it is not one of ours. stitch: { w, h, on(x, y) }, y from the top, and at: null for the middle of the chest, large, or { x, y, size }
 *  in millimetres on our figure: x from the middle to the wearer's left, y from the collar down to the middle of the picture, size its width. Only tops have a place. */
export function readLook(code) {
  const m = typeof code === 'string' ? CODE.exec(code) : null;
  if (!m || !Object.hasOwn(SHAPES, m[1])) return null;
  let stitch = null;
  if (m[4]) {
    const w = Number(m[4]),
      h = Math.floor((m[5].length * 6) / w);
    if (w < 8 || w > WIDEST || h < 1 || h > STITCH.height) return null;
    const on = (x, y) => {
      const i = y * w + x;
      return x >= 0 && x < w && y >= 0 && y < h && !!((ABC.indexOf(m[5][Math.floor(i / 6)]) >> (5 - (i % 6))) & 1);
    };
    stitch = { w, h, on, at: null };
    if (m[6]) {
      const [x, y, size] = [m[6], m[7], m[8]].map(Number),
        tall = (size / w) * h;
      if (SHAPES[m[1]] !== 'top' || size < 20 || Math.abs(x) + size / 2 > 140 || y - tall / 2 < 0 || y + tall / 2 > 350)
        return null;
      stitch.at = { x, y, size };
    }
  }
  return { shape: m[1], slot: SHAPES[m[1]], color: '#' + m[2], thread: '#' + m[3], stitch };
}
/** The other direction. stitch: { w, pixels, at } with the pixels packed row by row, six in each letter of base64url. Returns null when something does not fit. */
export function writeLook({ shape, color, thread, stitch = null }) {
  const hex = (c) => String(c).replace(/^#/, '').toLowerCase(),
    code = [
      shape,
      hex(color),
      hex(thread),
      ...(stitch
        ? [stitch.w, stitch.pixels, ...(stitch.at ? [[stitch.at.x, stitch.at.y, stitch.at.size].join('_')] : [])]
        : [])
    ].join('.');
  return readLook(code) ? code : null;
}

/** The same piece without what is stitched on it, for worlds that keep shops out: only clothing is left, no name. */
export const plainLook = (code) => {
  const l = readLook(code);
  return l && writeLook({ shape: l.shape, color: l.color, thread: l.thread });
};

const TAU = 2 * Math.PI,
  rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255),
  dark = (c, k) => c.map((v) => v * k);
/** A knitted beanie with a turned-up cuff on the head of our figure. k: the kit of figure.js. simple: for figures far away. */
export function beanie(k, look, simple) {
  const C = rgb(look.color),
    ribs = simple ? 5 : 32,
    n = simple ? 10 : ribs * 3,
    Y = 1.688,
    Z = -0.004,
    W = 0.109,
    D = 0.126;
  // Three steps for each rib: one down in the valley, two on top
  const ring = (y, r, deep) =>
    Array.from({ length: n + 1 }, (_, j) => {
      const a = (j / n) * TAU,
        g = simple ? 0 : j % 3 ? deep : -deep,
        x = Math.sin(a) * (W * r + g),
        z = Math.cos(a) * (D * r + g);
      return [x, Y + y + 0.05 * z, Z + z];
    });
  const knit = (l) => (i, j) => dark(C, simple ? l : j % 3 === 1 ? l : l * 0.74),
    rows = simple ? 4 : 10;
  k.mesh(
    Array.from({ length: rows + 1 }, (_, i) => {
      const a = ((i / rows) * Math.PI) / 2,
        c = i === rows ? 0 : Math.cos(a) ** 0.6;
      return ring(0.03 + 0.138 * Math.sin(a) ** 0.95, c * 0.985, 0.0026 * Math.min(1, Math.cos(a) * 2.2));
    }),
    knit(0.94)
  );
  k.mesh(
    (simple
      ? [
          [-0.002, 1],
          [0.004, 1.055],
          [0.054, 1.055],
          [0.061, 0.98]
        ]
      : [
          [0.002, 0.97],
          [-0.002, 1.02],
          [0.003, 1.052],
          [0.018, 1.06],
          [0.04, 1.06],
          [0.054, 1.052],
          [0.061, 1.02],
          [0.058, 0.97]
        ]
    ).map(([y, r]) => ring(y, r, 0.0026)),
    knit(1)
  );
  if (simple || !look.stitch) return;
  // Stitched on the cuff
  const { w, h } = look.stitch,
    arc = Math.min(0.86, ((0.05 / h) * w) / 0.13),
    step = arc / w,
    up = (arc * 0.13) / w,
    at = (px, py) => {
      const a = (px - w / 2) * step,
        z = Math.cos(a) * (D * 1.06 + 0.0048);
      return [Math.sin(a) * (W * 1.06 + 0.0048), Y + 0.03 + (h / 2 - py) * up + 0.05 * z, Z + z];
    };
  stitched(k, look, at);
}
/** Neighbouring stitches of a row become one. at(px, py): where a corner of a stitch is. */
function stitched(k, look, at) {
  const T = rgb(look.thread),
    { w, h, on } = look.stitch;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!on(x, y)) continue;
      let e = x + 1;
      while (e < w && e - x < 9 && on(e, y)) e++;
      k.mesh(
        [
          [at(x, y + 1), at(e, y + 1)],
          [at(x, y), at(e, y)]
        ],
        T
      );
      x = e - 1;
    }
}
const COLLAR = 1.43;
/** The picture on the chest of a shirt. rows: the rings of the shirt from bottom to top, [y, half width, half depth, z]. */
export function print(k, look, rows, simple) {
  if (simple || !look.stitch) return;
  const { w, h, at } = look.stitch,
    step = at ? at.size / 1000 / w : Math.min(0.2 / w, 0.13 / h),
    mid = at ? at.x / 1000 : 0,
    top = at ? COLLAR - at.y / 1000 + (h / 2) * step : 1.36;
  const ring = (y) => {
    const j = Math.max(
        1,
        rows.findIndex((r) => r[0] >= y)
      ),
      a = rows[j - 1],
      b = rows[j],
      t = Math.max(0, Math.min(1, (y - a[0]) / (b[0] - a[0] || 1)));
    return [1, 2, 3].map((i) => (a[i] ?? 0) + ((b[i] ?? 0) - (a[i] ?? 0)) * t);
  };
  stitched(k, look, (px, py) => {
    const x = mid + (px - w / 2) * step,
      y = top - py * step,
      [W, D, Z] = ring(y),
      a = Math.asin(Math.max(-1, Math.min(1, x / W)));
    return [x, y, Math.cos(a) * D + Z + 0.004];
  });
}
