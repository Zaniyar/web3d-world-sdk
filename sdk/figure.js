// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// The figure a traveller has chosen in the passport: skin, hair, clothes and extras. The same one appears in every world that uses createPresence()
// or createOverlay(). It travels as a short code such as "1a0342b10321", never as a file: nothing to download, nothing a stranger could hide in it.
// Everything is made here from a few numbers, in the same parts as the plain figure in models.js, so every movement works with every figure.
import { BODY, joints } from './models.js';
import { shelf, solid } from './solid.js';
import { beanie, print, readLook } from './worn.js';

/** What can be chosen, in the order of the code. Only ever add at the end of a list or a new field at the end: codes that exist have to keep their meaning. */
export const CHOICES = {
  skin: ['#f6d7c3', '#eabf9f', '#d8a27c', '#bd8059', '#99603f', '#774630', '#573224', '#3b231b'],
  hair: ['short', 'side', 'curls', 'afro', 'bob', 'long', 'tail', 'bun', 'none', 'wavy', 'buzz'],
  hairColor: [
    '#17120f',
    '#3a261b',
    '#6b452c',
    '#a0703f',
    '#d9b877',
    '#a63f22',
    '#8f9296',
    '#eceae4',
    '#2f7f86',
    '#c65b9a',
    '#6c5bd0'
  ],
  top: ['tee', 'sweater', 'hoodie', 'jacket', 'vest'],
  topColor: [
    '#f1efe8',
    '#22262d',
    '#2f6f8f',
    '#1fae9f',
    '#3e7a4d',
    '#7a5bc4',
    '#c2477a',
    '#b3323c',
    '#e2c24d',
    '#7b8794',
    '#23386b',
    '#a9d6e8'
  ],
  legs: ['trousers', 'shorts', 'skirt'],
  legsColor: ['#2b3a55', '#20242a', '#60666c', '#8d8268', '#3d4b3d', '#d3cdbd', '#6d2f45', '#1fae9f'],
  shoes: ['#f3f2ee', '#1c1e22', '#7a4b30', '#c2477a', '#2f6f8f', '#e2c24d'],
  extra: ['none', 'glasses', 'cap', 'hat', 'headphones', 'backpack'],
  build: ['slim', 'middle', 'wide'],
  face: ['mei', 'isaac', 'helen', 'tomas', 'rosa', 'nico', 'clara', 'samuel'],
  real: ['none', 'lena', 'nico', 'malik', 'yuna', 'amara', 'iris', 'freya', 'kofi', 'ren', 'otto'],
  // What is changed about someone realistic. 'own' is always the way they came.
  outfit: ['own', 'lena', 'nico', 'malik', 'yuna', 'amara', 'iris', 'freya', 'kofi', 'ren', 'otto'],
  tone: ['own', '#dba88c', '#d09673', '#c08058', '#a86a45', '#8a5235', '#6e3f29', '#553020', '#3d2218'],
  mane: [
    'own',
    '#17120f',
    '#3a261b',
    '#6b452c',
    '#a0703f',
    '#d9b877',
    '#a63f22',
    '#8f9296',
    '#eceae4',
    '#2f7f86',
    '#c65b9a',
    '#6c5bd0'
  ],
  iris: ['own', '#4a2c18', '#8a6a3c', '#4d7a4a', '#3f86b8', '#7d8a94', '#2f8f86'],
  upper: [
    'own',
    '#f1efe8',
    '#22262d',
    '#2f6f8f',
    '#1fae9f',
    '#3e7a4d',
    '#7a5bc4',
    '#c2477a',
    '#b3323c',
    '#e2c24d',
    '#7b8794',
    '#23386b',
    '#a9d6e8'
  ],
  lower: ['own', '#2b3a55', '#20242a', '#60666c', '#8d8268', '#3d4b3d', '#d3cdbd', '#6d2f45', '#1fae9f'],
  sole: ['own', '#f3f2ee', '#1c1e22', '#7a4b30', '#c2477a', '#2f6f8f', '#e2c24d'],
  gear: ['none', 'glasses', 'cap', 'hat', 'headphones', 'backpack'],
  frame: ['own', 'slim', 'wide']
};
/** The fields of someone realistic, from real on. */
const LIVING = Object.keys(CHOICES).slice(Object.keys(CHOICES).indexOf('real'));
/** Someone realistic instead: a whole person with a character of their own, see life.js. What was put together before stays in the code underneath. */
export const PEOPLE = CHOICES.real.slice(1);
/** The simple figure that looks most like them, for far away, while loading, and for worlds that dress figures of their own. */
const LIKE = {
  lena: '114036001006',
  nico: '13002a010211',
  malik: '16a032000017',
  yuna: '106121101000',
  amara: '143001112004',
  iris: '11521a211002',
  freya: '107437031006',
  kofi: '153021030017',
  ren: '116001022013',
  otto: '110639011013'
};
/** The faces of the detailed figure, all invented people. The simple figure below has only one. */
export const FACES = CHOICES.face;
const FIELDS = Object.keys(CHOICES),
  VERSION = '1',
  FIRST = 10,
  PATTERN = new RegExp(`^${VERSION}[0-9a-z]{${FIRST},${FIELDS.length}}$`); // the first codes had ten fields
/** A face for codes from before there were faces, close to the chosen skin and hair. */
const faceFor = (f) => {
  const long = ['bob', 'long', 'tail', 'bun'].includes(CHOICES.hair[f.hair]) || CHOICES.legs[f.legs] === 'skirt';
  return (long ? [6, 0, 4, 2] : [3, 5, 7, 1])[Math.min(3, f.skin >> 1)];
};

/** The code as { skin: 0, hair: 3, … }, or null if it is not one of ours. */
export function readFigure(code) {
  if (typeof code !== 'string' || !PATTERN.test(code)) return null;
  const f = {};
  for (const [i, k] of FIELDS.entries()) {
    if (i + 1 >= code.length) {
      f[k] = k === 'face' ? faceFor(f) : 0;
      continue;
    }
    f[k] = parseInt(code[i + 1], 36);
    if (f[k] >= CHOICES[k].length) return null;
  }
  return f;
}
export const writeFigure = (f) => {
  const last = f.real ? LIVING.findLastIndex((k) => f[k]) : -1;
  return (
    VERSION +
    FIELDS.filter((k) => !LIVING.includes(k) || LIVING.indexOf(k) <= last)
      .map((k) => (f[k] ?? 0).toString(36))
      .join('')
  );
};
/** Which realistic person a code or the id of an avatar stands for, or null. */
export const personOf = (code) => {
  const f = typeof code === 'string' ? readFigure(code.replace(/^kit-/, '').split('+')[0]) : null;
  return f?.real ? CHOICES.real[f.real] : null;
};
const alike = (code) => {
  const who = personOf(code);
  if (!who) return code;
  const f = readFigure(code),
    g = readFigure(LIKE[who]),
    body = f.outfit ? readFigure(LIKE[CHOICES.outfit[f.outfit]]) : g,
    pick = (k, from) => {
      if (f[from]) g[k] = f[from] - 1;
    };
  for (const k of ['top', 'topColor', 'legs', 'legsColor', 'shoes']) g[k] = body[k];
  pick('skin', 'tone');
  pick('hairColor', 'mane');
  pick('topColor', 'upper');
  pick('legsColor', 'lower');
  pick('shoes', 'sole');
  if (f.gear) g.extra = f.gear;
  if (f.frame) g.build = f.frame === 1 ? 0 : 2;
  return writeFigure(g);
};
/** What makes up someone realistic, by name: { head, wear, skin, hair, eyes, top, legs, shoes, extra, build }, or null. Missing: as they came. */
export const livingOf = (code) => {
  const who = personOf(code);
  if (!who) return null;
  const f = readFigure(code.replace(/^kit-/, '').split('+')[0]),
    is = (k) => (f[k] ? CHOICES[k][f[k]] : undefined);
  return {
    head: who,
    wear: is('outfit') ?? who,
    skin: is('tone'),
    hair: is('mane'),
    eyes: is('iris'),
    top: is('upper'),
    legs: is('lower'),
    shoes: is('sole'),
    extra: is('gear'),
    build: [0, -1, 1][f.frame]
  };
};
/** The code without the fields that came later, for copies of this file that do not know them. */
export const shortFigure = (code) => (readFigure(code) ? alike(code).slice(0, 1 + FIRST) : code);
/** Any figure at all, for the button with the dice. */
export const anyFigure = (random = Math.random) =>
  writeFigure(
    Object.fromEntries(
      FIELDS.filter((k) => !LIVING.includes(k)).map((k) => [k, Math.floor(random() * CHOICES[k].length)])
    )
  );
/** The chosen words and colours, for worlds that dress figures of their own: { skin: '#…', hair: 'bob', hairColor: '#…', … } */
export const describeFigure = (code) => {
  const f = readFigure(alike(code));
  return f && Object.fromEntries(FIELDS.slice(0, FIRST).map((k) => [k, CHOICES[k][f[k]]]));
};

// ---- Shapes. Metres, y up, front is +z. Every corner carries its colour with soft light from above baked in.
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255),
  dark = (c, k) => c.map((v) => v * k),
  linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4),
  TAU = 2 * Math.PI;
let rough = false; // true while the simple version for figures far away is made
const sides = (n) => (rough ? Math.max(5, Math.ceil(n * 0.45)) : n);
function kit() {
  const tri = [],
    col = [],
    put = (p, n, c) => {
      const l = Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) || 1,
        k = Math.min(1, 0.74 + (0.22 * n[1]) / l + (0.09 * n[2]) / l);
      tri.push(p[0], p[1], p[2]);
      col.push(c[0] * k, c[1] * k, c[2] * k);
    };
  /** A grid of points joined to a smooth skin; the light follows the real surface. */
  const mesh = (rows, color) => {
    const at = (i, k) => rows[Math.max(0, Math.min(rows.length - 1, i))][k],
      m = rows[0].length - 1,
      N = rows.map((r, i) =>
        r.map((_, k) => {
          const a = at(i, k ? k - 1 : m - 1),
            b = at(i, k < m ? k + 1 : 1),
            c = at(i - 1, k),
            d = at(i + 1, k),
            u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
            v = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
          return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        })
      );
    for (let i = 0; i < rows.length - 1; i++)
      for (let k = 0; k < m; k++) {
        const c = typeof color === 'function' ? color(i, k) : color;
        if (c)
          for (const [r, s] of [
            [0, 0],
            [0, 1],
            [1, 1],
            [0, 0],
            [1, 1],
            [1, 0]
          ])
            put(rows[i + r][k + s], N[i + r][k + s], c);
      }
  };
  /** Rings [y, half width, half depth, z] from bottom to top. */
  const lathe = (rings, color, n = 14, x = 0) => {
    n = sides(n);
    mesh(
      rings.map(([y, w, d, z = 0]) =>
        Array.from({ length: n + 1 }, (_, k) => {
          const a = (k / n) * TAU;
          return [x + Math.sin(a) * w, y, z + Math.cos(a) * d];
        })
      ),
      typeof color === 'function' ? (i, k) => color((rings[i][0] + rings[i + 1][0]) / 2, ((k + 0.5) / n) * TAU) : color
    );
  };
  const ball = (x, y, z, w, h, d, color, n = 10, m = 6) => {
    if (rough) {
      if (w < 0.03) return;
      m = 4;
    }
    lathe(
      Array.from({ length: m + 1 }, (_, i) => {
        const a = (i / m - 0.5) * Math.PI;
        return [y + Math.sin(a) * h, Math.cos(a) * w, Math.cos(a) * d, z];
      }),
      color,
      n,
      x
    );
  };
  const tube = (points, r, color, n = 6) => {
    if (rough && r < 0.008) return;
    n = sides(n);
    for (let i = 0; i < points.length - 1; i++) {
      const p = points[i],
        q = points[i + 1],
        d = q.map((v, j) => v - p[j]),
        l = Math.hypot(...d) || 1,
        u = d.map((v) => v / l),
        a = Math.abs(u[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0],
        s = [u[1] * a[2] - u[2] * a[1], u[2] * a[0] - u[0] * a[2], u[0] * a[1] - u[1] * a[0]],
        sl = Math.hypot(...s),
        S = s.map((v) => v / sl),
        T = [u[1] * S[2] - u[2] * S[1], u[2] * S[0] - u[0] * S[2], u[0] * S[1] - u[1] * S[0]];
      mesh(
        [p, q].map((o) =>
          Array.from({ length: n + 1 }, (_, k) => {
            const b = (-k / n) * TAU;
            return o.map((v, j) => v + r * (S[j] * Math.cos(b) + T[j] * Math.sin(b)));
          })
        ),
        color
      );
    }
  };
  return {
    mesh,
    lathe,
    ball,
    tube,
    done: (lin) => ({ tri: new Float32Array(tri), shade: Float32Array.from(col, lin ? linear : (v) => v) })
  };
}
/** More rings in between, on a smooth curve. */
function fine(rings, m = 2) {
  if (rough) m = 1;
  const out = [],
    at = (i, j) => rings[Math.max(0, Math.min(rings.length - 1, i))][j] ?? 0;
  for (let i = 0; i < rings.length - 1; i++)
    for (let s = 0; s < m; s++) {
      const t = s / m;
      out.push(
        [0, 1, 2, 3].map((j) => {
          const a = at(i - 1, j),
            b = at(i, j),
            c = at(i + 1, j),
            d = at(i + 2, j),
            v = 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
          return j ? (j < 3 ? Math.max(0, Math.min(Math.max(b, c) * 1.03, v)) : v) : b + (c - b) * t;
        })
      );
    }
  out.push([0, 1, 2, 3].map((j) => at(rings.length - 1, j)));
  return out;
}
const HEAD = [
  [1.535, 0.03, 0.035, 0.03],
  [1.55, 0.052, 0.062, 0.028],
  [1.575, 0.068, 0.08, 0.022],
  [1.61, 0.079, 0.093, 0.014],
  [1.65, 0.085, 0.1, 0.008],
  [1.69, 0.085, 0.102, 0.002],
  [1.725, 0.077, 0.094, -0.002],
  [1.752, 0.057, 0.071, -0.004],
  [1.767, 0.03, 0.038, -0.004],
  [1.772, 0, 0, -0.004]
];
/** Half width and depth of the head at a height, to lay hair and glasses on it. */
const headAt = (y) => {
  const j = Math.max(
      1,
      HEAD.findIndex((r) => r[0] >= y)
    ),
    a = HEAD[j - 1],
    b = HEAD[j] ?? a,
    t = b[0] > a[0] ? Math.max(0, Math.min(1, (y - a[0]) / (b[0] - a[0]))) : 0;
  return [1, 2, 3].map((i) => a[i] + (b[i] - a[i]) * t);
};

function head(k, f, look) {
  const S = rgb(CHOICES.skin[f.skin]),
    H = rgb(CHOICES.hairColor[f.hairColor]),
    style = CHOICES.hair[f.hair],
    extra = look && ['cap', 'hat', 'headphones'].includes(CHOICES.extra[f.extra]) ? 'none' : CHOICES.extra[f.extra],
    covered = !!look || extra === 'cap' || extra === 'hat';
  k.lathe(
    fine(
      [
        [1.44, 0.062, 0.062, -0.005],
        [1.49, 0.051, 0.054, 0],
        [1.56, 0.05, 0.054, 0.006]
      ],
      2
    ),
    dark(S, 0.9)
  );
  k.lathe(fine(HEAD), S, 20);
  for (const s of [-1, 1]) {
    k.ball(s * 0.085, 1.645, -0.004, 0.012, 0.026, 0.017, dark(S, 0.93), 8, 5);
    k.ball(s * 0.034, 1.66, 0.0925, 0.0155, 0.0105, 0.008, [0.97, 0.97, 0.97], 10, 6);
    k.ball(s * 0.033, 1.66, 0.0985, 0.0072, 0.0082, 0.005, [0.12, 0.09, 0.08], 8, 5);
    k.tube(
      [
        [s * 0.016, 1.681, 0.1035],
        [s * 0.034, 1.687, 0.0985],
        [s * 0.052, 1.681, 0.0865]
      ],
      0.0042,
      style === 'none' ? dark(S, 0.45) : dark(H, 0.75),
      5
    );
  }
  k.ball(0, 1.634, 0.107, 0.0105, 0.018, 0.012, S, 8, 6);
  k.ball(0, 1.6, 0.1025, 0.0215, 0.006, 0.0065, [S[0] * 0.8, S[1] * 0.58, S[2] * 0.58], 10, 5);
  // Hair is a shell over the head: it starts at a hairline that runs high over the forehead and low at the neck.
  const flat = covered ? 0.55 : 1,
    shell = (thick, front, side, back, curl = 0) => {
      const n = sides(24),
        m = rough ? 4 : 8,
        rows = [];
      for (let i = 0; i <= m; i++)
        rows.push(
          Array.from({ length: n + 1 }, (_, j) => {
            const a = (j / n) * TAU,
              c = Math.cos(a),
              line = c > 0 ? side + (front - side) * c ** 0.7 : side + (back - side) * (-c) ** 0.8,
              t = i / m,
              y = line + (1.768 - line) * Math.sin((t * Math.PI) / 2),
              [w, d, z] = headAt(y),
              g =
                thick *
                flat *
                (0.12 + 0.88 * Math.sin((Math.min(1, t * 2.6) * Math.PI) / 2)) *
                (1 + curl * Math.sin(j * 5.1 + i * 2.3) * Math.sin(i * 1.7 + j)),
              r = i === m ? 0 : 1;
            return [Math.sin(a) * (w + g) * r, y + g * t * t * 1.15, z + c * (d + g) * r];
          })
        );
      k.mesh(rows, (i, j) => dark(H, 0.93 + 0.1 * Math.sin(j * 2.6 + i * 0.4)));
    };
  if (style === 'buzz') shell(0.006, 1.72, 1.675, 1.61);
  else if (style === 'short') shell(0.014, 1.715, 1.672, 1.6);
  else if (style === 'side') {
    shell(0.02, 1.708, 1.668, 1.595);
    if (!covered) k.ball(0.028, 1.742, 0.062, 0.062, 0.028, 0.044, H, 12, 6);
  } else if (style === 'curls') {
    shell(0.026, 1.71, 1.655, 1.595, 0.35);
    if (!covered)
      for (let i = 0; i < 22; i++) {
        const a = i * 2.4,
          t = i / 22,
          y = 1.7 + 0.075 * (1 - t),
          [w, d, z] = headAt(y);
        if (Math.cos(a) > 0.6 && y < 1.725) continue;
        k.ball(
          Math.sin(a) * (w + 0.016),
          y + 0.012,
          z + Math.cos(a) * (d + 0.014),
          0.025,
          0.024,
          0.025,
          dark(H, 0.9 + (0.16 * ((i * 7) % 5)) / 5),
          7,
          5
        );
      }
  } else if (style === 'afro') {
    if (covered) shell(0.05, 1.71, 1.64, 1.56, 0.1);
    else shell(0.068, 1.706, 1.632, 1.59, 0.07);
  } else if (style !== 'none') {
    shell(style === 'tail' || style === 'bun' ? 0.013 : 0.02, 1.712, 1.655, 1.56);
    const drop = style === 'bob' ? 1.565 : style === 'long' || style === 'wavy' ? 1.335 : 0;
    if (drop) {
      const n = sides(18),
        rows = [];
      for (let i = 0; i <= 6; i++) {
        const y = drop + ((1.7 - drop) * i) / 6,
          [w, d, z] = headAt(Math.max(1.6, y)),
          low = 1 - i / 6;
        rows.push(
          Array.from({ length: n + 1 }, (_, j) => {
            const a = 0.86 + ((TAU - 1.72) * j) / n,
              g = 0.021 + 0.014 * Math.sin(low * 2.6),
              back = style === 'long' || style === 'wavy' ? 0.022 * low * Math.max(0, -Math.cos(a)) : 0;
            return [Math.sin(a) * (w + g), y, z + Math.cos(a) * (d + g) - back, Math.sin(a), Math.cos(a)];
          })
        );
      }
      const inner = rows.map((r) => r.map(([x, y, z, sx, cz]) => [x - sx * 0.013, y, z - cz * 0.013]));
      k.mesh(rows, (i, j) => dark(H, 0.9 + 0.12 * Math.sin(j * 2.6)));
      k.mesh([...inner].reverse(), dark(H, 0.6));
      k.mesh([inner[0], rows[0]], dark(H, 0.62));
      for (const j of [0, n]) {
        const e = [inner.map((r) => r[j]), rows.map((r) => r[j])];
        k.mesh(j ? e : e.reverse(), dark(H, 0.75));
      }
    }
    if (style === 'tail') {
      k.ball(0, 1.7, -0.118, 0.022, 0.022, 0.016, dark(H, 0.55), 8, 5);
      k.lathe(
        fine([
          [1.4, 0, 0, -0.165],
          [1.44, 0.018, 0.016, -0.17],
          [1.54, 0.036, 0.029, -0.165],
          [1.65, 0.034, 0.03, -0.15],
          [1.705, 0.017, 0.018, -0.128],
          [1.72, 0, 0, -0.12]
        ]),
        H,
        10
      );
    }
    if (style === 'bun') k.ball(0, covered ? 1.62 : 1.768, covered ? -0.125 : -0.062, 0.046, 0.042, 0.046, H, 12, 8);
  }
  extras(k, f, extra, look, covered);
}
/** What sits on the head or face. */
function extras(k, f, extra, look, covered) {
  const T = rgb(CHOICES.topColor[f.topColor]),
    ink = [0.1, 0.11, 0.13],
    accent = Math.max(...T) > 0.5 ? dark(T, 0.55) : T.map((v) => 0.45 + v * 0.55);
  if (extra === 'glasses')
    for (const s of [-1, 1]) {
      const ring = Array.from({ length: 15 }, (_, i) => {
        const a = (i / 14) * TAU;
        return [
          s * 0.036 + Math.sin(a) * 0.024,
          1.66 + Math.cos(a) * 0.02,
          0.111 - Math.abs(s * 0.036 + Math.sin(a) * 0.024) * 0.17
        ];
      });
      k.tube(ring, 0.0028, ink, 5);
      k.tube(
        [
          [s * 0.06, 1.664, 0.1],
          [s * 0.09, 1.664, 0.06],
          [s * 0.095, 1.66, -0.004]
        ],
        0.0028,
        ink,
        5
      );
      if (s > 0)
        k.tube(
          [
            [-0.013, 1.664, 0.11],
            [0.013, 1.664, 0.11]
          ],
          0.0028,
          ink,
          5
        );
    }
  if (look) beanie(k, look, rough);
  else if (covered) {
    const wide = extra === 'hat',
      base = 1.705,
      rim = wide ? 0.168 : 0,
      g = 0.02,
      [w, d] = headAt(base);
    k.lathe(
      fine(
        wide
          ? [
              [base, w + g, d + g],
              [base + 0.05, w + g * 0.9, d + g * 0.8],
              [base + 0.088, w * 0.88, d * 0.88],
              [base + 0.1, w * 0.55, d * 0.55],
              [base + 0.1, 0, 0]
            ]
          : [
              [base - 0.012, w + g, d + g],
              [base + 0.035, w + g * 0.9, d + g * 0.8],
              [base + 0.068, w * 0.78, d * 0.78],
              [base + 0.085, w * 0.4, d * 0.4],
              [base + 0.088, 0, 0]
            ]
      ),
      (y) => (wide && y < base + 0.024 ? ink : accent),
      20
    );
    const brim = (y0, r0, r1, a0, a1, dip) => {
        const n = sides(20),
          at = (r, up) =>
            Array.from({ length: n + 1 }, (_, j) => {
              const a = a0 + ((a1 - a0) * j) / n;
              return [Math.sin(a) * r(a)[0], y0 + up - dip * (r === r1 ? 1 : 0), Math.cos(a) * r(a)[1]];
            });
        k.mesh([at(r1, 0.004), at(r0, 0.007)], accent);
        k.mesh([at(r0, -0.003), at(r1, -0.002)], dark(accent, 0.65));
        k.mesh([at(r1, -0.002), at(r1, 0.004)], dark(accent, 0.85));
      },
      inner = () => [w + g * 0.8, d + g * 0.8];
    if (wide) brim(base, inner, () => [rim, rim + 0.012], 0, TAU, 0.008);
    else
      brim(
        base - 0.008,
        inner,
        (a) => [w + g + 0.012, d + g + 0.085 * Math.max(0, Math.cos(a)) ** 0.6],
        -1.25,
        1.25,
        0.014
      );
  }
  if (extra === 'headphones') {
    k.tube(
      Array.from({ length: 15 }, (_, i) => {
        const a = -1.5 + (3 * i) / 14;
        return [Math.sin(a) * 0.113, 1.665 + Math.cos(a) * 0.132, -0.004];
      }),
      0.008,
      ink,
      7
    );
    for (const s of [-1, 1]) {
      k.ball(s * 0.108, 1.65, -0.002, 0.02, 0.037, 0.034, accent, 12, 7);
    }
  }
}
function backpack(k, T, b, loose, straps = true) {
  const A = Math.max(...T) > 0.5 ? dark(T, 0.5) : T.map((v) => 0.4 + v * 0.5),
    z = -0.105 * b;
  k.lathe(
    fine([
      [1.02, 0, 0, z - 0.06],
      [1.03, 0.1, 0.055, z - 0.06],
      [1.1, 0.125, 0.078, z - 0.06],
      [1.3, 0.122, 0.074, z - 0.055],
      [1.4, 0.09, 0.052, z - 0.045],
      [1.425, 0, 0, z - 0.04]
    ]),
    A,
    18
  );
  k.lathe(
    fine(
      [
        [1.06, 0, 0, z - 0.125],
        [1.07, 0.075, 0.025, z - 0.125],
        [1.19, 0.075, 0.025, z - 0.125],
        [1.2, 0, 0, z - 0.125]
      ],
      2
    ),
    dark(A, 0.8),
    14
  );
  if (straps)
    for (const s of [-1, 1])
      k.tube(
        [
          [0.1, 1.36, z - 0.01],
          [0.104, 1.445, -0.03],
          [0.108, 1.452, 0.045],
          [0.112, 1.36, 0.112 * b + loose],
          [0.118, 1.22, 0.113 * b + loose],
          [0.146, 1.165, 0.092 * b + loose],
          [0.176, 1.115, 0.02],
          [0.15, 1.08, z]
        ].map(([x, y, q]) => [s * x * b, y, q]),
        0.012,
        dark(A, 0.75),
        6
      );
}
/** Which cut of ours a piece for the upper body has. */
const CUT = { shirt: 'tee', sweater: 'sweater', hoodie: 'hoodie' };
function trunk(f, { head: hat, top: shirtLook }) {
  const k = kit(),
    T = rgb(shirtLook?.color ?? CHOICES.topColor[f.topColor]),
    L = rgb(CHOICES.legsColor[f.legsColor]),
    S = rgb(CHOICES.skin[f.skin]),
    top = shirtLook ? CUT[shirtLook.shape] : CHOICES.top[f.top],
    b = 0.93 + 0.085 * f.build,
    loose = top === 'tee' || top === 'vest' ? 0 : top === 'hoodie' ? 0.014 : 0.008,
    R = (rows, g = 0) => fine(rows.map(([y, w, d, z]) => [y, w ? w * b + g : 0, d ? d * b + g : 0, z ?? 0]));
  k.lathe(
    R([
      [0.83, 0, 0],
      [0.845, 0.1, 0.085],
      [0.9, 0.152, 0.108],
      [0.96, 0.158, 0.11],
      [1.02, 0.148, 0.103]
    ]),
    L,
    18
  ); // hips
  const shirt = [
      [0.945, 0.155, 0.11],
      [0.965, 0.164, 0.116],
      [1.06, 0.15, 0.105],
      [1.2, 0.165, 0.113],
      [1.33, 0.188, 0.114],
      [1.395, 0.212, 0.102],
      [1.428, 0.19, 0.084],
      [1.455, 0.115, 0.074],
      [1.478, 0.06, 0.06]
    ],
    under = dark(T, Math.max(...T) > 0.4 ? 0.3 : 1).map((v) => (Math.max(...T) > 0.4 ? v : 0.86));
  k.lathe(
    R(shirt, loose),
    top === 'jacket'
      ? (y, a) => (Math.min(a, TAU - a) < 0.3 + Math.max(0, y - 1.25) * 0.9 ? under : T)
      : top === 'vest'
        ? T
        : (y) => (loose && y < 0.99 ? dark(T, 0.84) : T),
    24
  );
  if (shirtLook) print(k, shirtLook, R(shirt, loose), rough);
  if (top === 'tee' || top === 'sweater')
    k.lathe(
      [
        [1.462, 0.074, 0.074, 0.002],
        [1.482, 0.066, 0.068, 0.004],
        [1.486, 0.054, 0.056, 0.004]
      ],
      dark(T, 0.82),
      16
    );
  if (top === 'hoodie') {
    k.lathe(
      fine([
        [1.44, 0.1, 0.085, -0.02],
        [1.475, 0.108, 0.1, -0.03],
        [1.51, 0.092, 0.092, -0.032],
        [1.525, 0.074, 0.078, -0.022],
        [1.49, 0.056, 0.058, -0.004]
      ]),
      dark(T, 0.93),
      18
    );
    if (!shirtLook)
      for (const s of [-1, 1])
        k.tube(
          [
            [s * 0.03, 1.462, 0.083],
            [s * 0.034, 1.4, 0.123 * b],
            [s * 0.032, 1.33, 0.132 * b]
          ],
          0.0038,
          [0.95, 0.95, 0.93],
          5
        );
    k.lathe(
      fine(
        [
          [1.03, 0.0, 0.0, 0.09],
          [1.035, 0.085, 0.036, 0.09],
          [1.12, 0.072, 0.036, 0.094],
          [1.125, 0, 0, 0.094]
        ],
        2
      ),
      dark(T, 0.86),
      14
    );
  }
  if (top === 'jacket')
    k.lathe(
      [
        [1.455, 0.088, 0.078, -0.002],
        [1.51, 0.076, 0.076, -0.008],
        [1.505, 0.062, 0.062, -0.006]
      ],
      (y, a) => (Math.min(a, TAU - a) < 0.42 ? null : dark(T, 0.8)),
      20
    );
  if (top === 'vest')
    k.lathe(
      [
        [1.462, 0.082, 0.074, 0.004],
        [1.476, 0.07, 0.066, 0.004]
      ],
      S,
      16
    );
  if (CHOICES.legs[f.legs] === 'skirt')
    k.lathe(
      R([
        [0.79, 0.186, 0.142],
        [0.86, 0.178, 0.132],
        [0.95, 0.162, 0.115],
        [1, 0.15, 0.106]
      ]),
      L,
      20
    );
  if (CHOICES.extra[f.extra] === 'backpack') backpack(k, T, b, loose);
  head(k, f, hat);
  return k;
}
/** A limb hangs down from its joint: rings from the top, coloured in stretches [down to y, colour, how much wider]. */
function limb(rings, parts, b, n = 12) {
  const k = kit(),
    R = fine(rings, 2);
  let from = 1;
  for (const [to, color, g = 0] of parts) {
    const cut = R.filter(([y]) => y <= from + 1e-6 && y >= to - 1e-6),
      edge = (y) => {
        const j = R.findIndex((r) => r[0] <= y);
        if (j < 1) return null;
        const p = R[j - 1],
          q = R[j],
          t = (p[0] - y) / (p[0] - q[0] || 1);
        return p.map((v, i) => v + (q[i] - v) * t);
      };
    const rows = [edge(from), ...cut, edge(to)]
      .filter(Boolean)
      .filter((r, i, l) => !i || r[0] < l[i - 1][0] - 1e-6)
      .map(([y, w, d, z = 0]) => [y, w ? w * b + g : 0, d ? d * b + g : 0, z]);
    if (g && rows.length)
      rows.push([rows.at(-1)[0] + 0.004, rows.at(-1)[1] - g - 0.002, rows.at(-1)[2] - g - 0.002, rows.at(-1)[3]]);
    k.lathe(rows.reverse(), color, n);
    from = to;
  }
  return k;
}
function limbs(f, shirtLook) {
  const S = rgb(CHOICES.skin[f.skin]),
    T = rgb(shirtLook?.color ?? CHOICES.topColor[f.topColor]),
    L = rgb(CHOICES.legsColor[f.legsColor]),
    F = rgb(CHOICES.shoes[f.shoes]),
    top = shirtLook ? CUT[shirtLook.shape] : CHOICES.top[f.top],
    legs = CHOICES.legs[f.legs],
    b = 0.94 + 0.07 * f.build;
  const thigh = [
      [0.05, 0, 0],
      [0.035, 0.05, 0.055],
      [0, 0.076, 0.082],
      [-0.1, 0.081, 0.087],
      [-0.3, 0.061, 0.066],
      [-0.43, 0.052, 0.056],
      [-0.465, 0.034, 0.038],
      [-0.485, 0, 0]
    ],
    long = legs === 'trousers';
  const T1 = limb(
    thigh,
    long
      ? [[-1, L, 0.004]]
      : legs === 'shorts'
        ? [
            [-0.3, L, 0.014],
            [-1, S]
          ]
        : [[-1, S]],
    b
  );
  if (legs === 'skirt')
    (T1.lathe(
      [
        [-0.33, 0.128 * b, 0.146 * b],
        [-0.26, 0.122 * b, 0.138 * b],
        [-0.12, 0.106 * b, 0.12 * b],
        [0, 0.085 * b, 0.1 * b],
        [0.05, 0.05, 0.06]
      ],
      L,
      16
    ),
      T1.lathe(
        [
          [-0.27, 0.1 * b, 0.115 * b],
          [-0.33, 0.128 * b, 0.146 * b]
        ],
        dark(L, 0.6),
        16
      ));
  const shin = limb(
    [
      [0.04, 0, 0],
      [0.02, 0.04, 0.045],
      [-0.04, 0.05, 0.056],
      [-0.13, 0.053, 0.062, -0.008],
      [-0.3, 0.037, 0.042, -0.002],
      [-0.4, 0.033, 0.038, 0]
    ],
    long
      ? [
          [-0.385, L, 0.009],
          [-1, dark(F, 0.9)]
        ]
      : [
          [-0.34, S],
          [-1, [0.93, 0.93, 0.92], 0.003]
        ],
    b
  );
  // Shoe: sole, upper and toe. The ankle is 7 cm above the ground.
  shin.lathe(
    [
      [-0.487, 0.044, 0.122, 0.05],
      [-0.484, 0.05, 0.132, 0.05],
      [-0.462, 0.05, 0.131, 0.05]
    ],
    Math.max(...F) > 0.8 ? [0.72, 0.74, 0.76] : [0.95, 0.95, 0.94],
    18
  );
  shin.lathe(
    fine(
      [
        [-0.462, 0.048, 0.128, 0.05],
        [-0.44, 0.047, 0.118, 0.044],
        [-0.415, 0.043, 0.082, 0.02],
        [-0.385, 0.041, 0.055, 0.002],
        [-0.375, 0.034, 0.045, 0]
      ],
      2
    ),
    F,
    18
  );
  for (let i = 0; i < 3; i++)
    shin.tube(
      [
        [-0.02, -0.408 - i * 0.012, 0.078 + i * 0.022],
        [0.02, -0.408 - i * 0.012, 0.078 + i * 0.022]
      ],
      0.0035,
      Math.max(...F) > 0.8 ? [0.6, 0.62, 0.65] : [0.95, 0.95, 0.94],
      4
    );
  const arm = (s) => {
    const rings = [
        [0.004, 0, 0],
        [-0.002, 0.022, 0.034],
        [-0.03, 0.04, 0.05],
        [-0.09, 0.046, 0.052],
        [-0.26, 0.038, 0.042, 0],
        [-0.33, 0.036, 0.04, 0.008],
        [-0.42, 0.034, 0.037, 0.018],
        [-0.56, 0.024, 0.027, 0.032]
      ],
      parts =
        top === 'tee'
          ? [
              [-0.19, T, 0.011],
              [-1, S]
            ]
          : top === 'vest'
            ? [[-1, S]]
            : [
                [-0.5, T, top === 'sweater' ? 0.007 : 0.012],
                [-0.535, dark(T, 0.8), 0.006],
                [-1, S]
              ],
      k = limb(rings, parts, b);
    k.lathe(
      fine(
        [
          [-0.668, 0.012, 0.03, 0.046],
          [-0.655, 0.0165, 0.038, 0.045],
          [-0.61, 0.018, 0.041, 0.04],
          [-0.565, 0.019, 0.028, 0.033],
          [-0.545, 0.02, 0.024, 0.031]
        ],
        2
      ),
      S,
      12
    );
    for (let i = 0; i < 4; i++) {
      const z = 0.017 + i * 0.0185,
        l = [0.05, 0.068, 0.073, 0.062][i];
      k.tube(
        [
          [0, -0.655, z],
          [-s * 0.006, -0.655 - l * 0.55, z + 0.003],
          [-s * 0.02, -0.655 - l, z + 0.004]
        ],
        0.0092,
        S,
        6
      );
      k.ball(-s * 0.02, -0.655 - l, z + 0.004, 0.009, 0.009, 0.009, S, 6, 4);
    }
    k.tube(
      [
        [-s * 0.004, -0.585, 0.068],
        [-s * 0.016, -0.625, 0.09],
        [-s * 0.022, -0.662, 0.094]
      ],
      0.0098,
      S,
      6
    );
    k.ball(-s * 0.022, -0.662, 0.094, 0.0098, 0.0098, 0.0098, S, 6, 4);
    return k;
  };
  return { thigh: T1, shin, left: arm(1), right: arm(-1) };
}

const made = new Map(),
  MOST = 10; // pieces on one body
const thingOf = (code) => (code.startsWith('thing.') ? shelf.get(code.slice(6)) : null),
  EXTRA = { glasses: 'face', cap: 'head', hat: 'head', headphones: 'head', backpack: 'back' };
/** The figure under what is worn: an extra that would be in the way comes off, high hair lies flat. places: what is taken, and 'hair'. */
export function under(code, places) {
  const f = readFigure(code);
  if (!f) return code;
  if (places.has(EXTRA[CHOICES.extra[f.extra]])) f.extra = 0;
  if (places.has('hair') && ['side', 'curls', 'afro', 'bun'].includes(CHOICES.hair[f.hair]))
    f.hair = CHOICES.hair.indexOf('short');
  return writeFigure(f);
}
const join = (a, b) => {
    const o = new Float32Array(a.length + b.length);
    o.set(a);
    o.set(b, a.length);
    return o;
  },
  more = (d, p) => ({ tri: join(d.tri, p.tri), shade: join(d.shade, p.shade) });
/** The code for drawing: the figure, or the plain one in the person's colour, and the pieces they wear, one for each place. Without a piece it is just the figure. */
export function outfit(figure, hue, ...looks) {
  const on = {};
  for (const l of looks) {
    const r = typeof l === 'string' && (readLook(l) ?? (thingOf(l) && { slot: thingOf(l).place }));
    if (r) on[r.slot] ??= l;
  }
  const all = Object.keys(on)
    .sort()
    .map((s) => on[s]);
  return all.length ? [readFigure(figure) ? figure : 'h' + (Math.round(hue) % 360), ...all].join('+') : figure;
}
const CHEST = [
  [0.94, 0.165, 0.115],
  [1.06, 0.145, 0.1],
  [1.2, 0.165, 0.112],
  [1.34, 0.19, 0.115],
  [1.43, 0.17, 0.095]
]; // where the plain figure of models.js wears a shirt
/** The plain figure of models.js in someone's colour, with what they wear. */
function plain(hue, { head: hat, top: shirt }, lin) {
  const c = [0, 8, 4].map((n) => {
      const k = (n + hue / 30) % 12,
        v = 0.66 - 0.272 * Math.max(-1, Math.min(k - 3, 9 - k, 1));
      return lin ? linear(v) : v;
    }),
    C = shirt && rgb(shirt.color).map((v) => (lin ? linear(v) : v)),
    k = kit();
  if (hat) beanie(k, hat, rough);
  if (shirt) print(k, shirt, CHEST, rough);
  const tint = (p, from = 9, to = 9) => ({
    tri: p.tri,
    shade: p.shade.map((v, i) => {
      const t = i - (i % 9),
        y = C ? (p.tri[t + 1] + p.tri[t + 4] + p.tri[t + 7]) / 3 : 0;
      return v * (C && y > from && y < to ? C : c)[i % 3];
    })
  });
  const extra = k.done(lin),
    body = tint(BODY.trunk, 0.94, 1.47),
    arm = tint(BODY.arm, shirt && shirt.shape !== 'shirt' ? -0.55 : -0.27, 1);
  return {
    trunk: { tri: join(body.tri, extra.tri), shade: join(body.shade, extra.shade) },
    thigh: tint(BODY.thigh),
    shin: tint(BODY.shin),
    arm,
    arm2: arm
  };
}
/** One piece for the head alone, where our own figure would wear it, for bodies that are not made here. See avatar.js. */
export function piece(code, lin = false) {
  const l = readLook(code);
  if (l?.shape !== 'beanie') return null;
  const k = kit();
  beanie(k, l, false);
  return k.done(lin);
}
/** The extra of a figure alone, for the detailed figure (public/tailor.js): { place, flat, tri, shade }, or null. Glasses are not made here. */
export function accessory(code) {
  const f = readFigure(personOf(code) ? alike(code) : code),
    extra = f && CHOICES.extra[f.extra],
    k = kit();
  if (!f || extra === 'none' || extra === 'glasses') return null;
  const covered = extra === 'cap' || extra === 'hat';
  if (extra === 'backpack') backpack(k, rgb(CHOICES.topColor[f.topColor]), 1, 0.01, false);
  else extras(k, f, extra, null, covered);
  return { place: EXTRA[extra], flat: covered, ...k.done(false) };
}
/** What is printed on a shirt of worn.js, on the chest of our simple figure: { tri, shade }, or null. */
export function printOf(look) {
  if (!look?.stitch) return null;
  const k = kit();
  print(k, look, CHEST, false);
  return k.done(false);
}
/** The detailed figure as an avatar: the id under which the travel window makes its file, see public/tailor.js. null: nothing was chosen. */
export function kitOf(figure, wears) {
  if (!readFigure(figure)) return null;
  const looks = Object.values(wears ?? {})
      .map((w) => w?.look)
      .filter((l) => typeof l === 'string'),
    places = new Set(
      looks.flatMap((l) => {
        const t = thingOf(l);
        return t ? [t.place, ...t.covers] : [readLook(l)?.slot];
      })
    );
  places.delete('hair');
  const top = looks.find((l) => readLook(l)?.slot === 'top');
  if (personOf(figure)) {
    const f = readFigure(figure);
    if (places.has(EXTRA[CHOICES.gear[f.gear]])) f.gear = 0;
    const shirt = CUT[readLook(top)?.shape] ? '+' + top : '';
    return { id: 'kit-' + writeFigure(Object.fromEntries(LIVING.map((k) => [k, f[k]]))) + shirt };
  } // the same for everyone who chose the same
  return { id: 'kit-' + under(writeFigure(readFigure(figure)), places) + (top ? '+' + top : '') };
}
/** The parts of a figure as { trunk, thigh, shin, arm, arm2, far }, each { tri, shade } like BODY in models.js, or null for the plain figure. arm2 is the right arm.
 *  lin: colours for engines that calculate in linear light, such as Three.js. */
export function dress(code, lin = false) {
  if (typeof code !== 'string') return null;
  const [base, ...worn] = code.split('+', 1 + MOST),
    looks = {},
    things = worn.map(thingOf).filter((t) => t?.parts && t.place !== 'hand'),
    full = new Set(things.flatMap((t) => [t.place, ...t.covers]));
  for (const w of worn) {
    const l = readLook(w);
    if (l && !full.has(l.slot)) looks[l.slot] ??= l;
  }
  const f = readFigure(things.length ? under(alike(base), full) : alike(base)),
    hue = !f && (things.length || Object.keys(looks).length) ? /^h(\d{1,3})$/.exec(base) : null;
  if (!f && !hue) return null;
  const key = code + lin;
  let d = made.get(key);
  if (d) return d;
  const all = () => {
      if (hue) return plain(Number(hue[1]), looks, lin);
      const l = limbs(f, looks.top);
      return {
        trunk: trunk(f, looks).done(lin),
        thigh: l.thigh.done(lin),
        shin: l.shin.done(lin),
        arm: l.left.done(lin),
        arm2: l.right.done(lin)
      };
    },
    dressed = () => {
      const d = all();
      for (const t of things)
        if (t.place === 'feet') {
          d.shin2 = more(d.shin2 ?? d.shin, solid(t.parts, { flip: true, lin, far: rough }));
          d.shin = more(d.shin, solid(t.parts, { lin, far: rough }));
        } else d.trunk = more(d.trunk, solid(t.parts, { lin, far: rough }));
      return d;
    };
  let far = null;
  d = {
    ...dressed(),
    get far() {
      if (!far) {
        rough = true;
        try {
          far = whole(dressed());
        } finally {
          rough = false;
        }
      }
      return far;
    }
  };
  if (made.size >= 80) made.delete(made.keys().next().value);
  made.set(key, d);
  return d;
}
/** Which part belongs to which entry of joints(): trunk, then left and right with thigh, shin and arm. */
export const partOf = (d, part, i) =>
  part === 'arm' && i > 3 && d.arm2 ? d.arm2 : part === 'shin' && i > 3 && d.shin2 ? d.shin2 : d[part];
/** Standing still in one piece, for figures far away. */
function whole(d) {
  const n = joints().reduce((s, [p], i) => s + partOf(d, p, i).tri.length, 0),
    tri = new Float32Array(n),
    shade = new Float32Array(n);
  let o = 0;
  joints().forEach(([part, x, y, z, a, b], i) => {
    const p = partOf(d, part, i),
      ca = Math.cos(a),
      sa = Math.sin(a),
      cb = Math.cos(b),
      sb = Math.sin(b);
    for (let j = 0; j < p.tri.length; j += 3) {
      const u = p.tri[j],
        v = p.tri[j + 1],
        w = p.tri[j + 2],
        X = u * cb - v * sb,
        Y = u * sb + v * cb;
      tri[o + j] = X + x;
      tri[o + j + 1] = Y * ca - w * sa + y;
      tri[o + j + 2] = Y * sa + w * ca + z;
    }
    shade.set(p.shade, o);
    o += p.tri.length;
  });
  return { tri, shade };
}
