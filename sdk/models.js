// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// Neutral shapes for what people drive, ride or fly. Made here from a few numbers: no files, no code from anyone else's world.
// Metres, y up, front is +z as in glTF, origin on the ground in the middle. tri: triangles, line: pairs of points for the bright edges.
import { raceCar } from './racecar.js';
export const SIZES = {
  car: [1.8, 1.5, 4.4],
  bike: [0.5, 1.1, 1.8],
  horse: [0.6, 1.7, 2.3],
  bus: [2.5, 3.1, 12],
  truck: [2.5, 3.4, 9],
  tram: [2.4, 3.5, 24],
  train: [2.9, 4.1, 26],
  boat: [2.4, 1.6, 7],
  plane: [11, 2.8, 8.5],
  helicopter: [2.2, 3, 9],
  lift: [1.8, 2.4, 1.8],
  other: [1.6, 1.5, 3]
};
const LIMIT = [40, 12, 45]; // nothing from another world may fill the screen
const SIDES = {
  // outline seen from the side: [z, y], both 0 to 1 of the size, z from -0.5 (back) to 0.5 (front)
  car: [
    [-0.5, 0.2],
    [-0.5, 0.56],
    [-0.37, 0.63],
    [-0.23, 0.95],
    [-0.15, 1],
    [0.05, 1],
    [0.13, 0.95],
    [0.27, 0.64],
    [0.46, 0.53],
    [0.5, 0.44],
    [0.5, 0.2]
  ],
  truck: [
    [-0.5, 0.2],
    [-0.5, 1],
    [0.2, 1],
    [0.21, 0.78],
    [0.38, 0.78],
    [0.49, 0.45],
    [0.5, 0.2]
  ],
  long: [
    [-0.5, 0.1],
    [-0.5, 0.82],
    [-0.47, 0.97],
    [-0.44, 1],
    [0.44, 1],
    [0.47, 0.96],
    [0.5, 0.5],
    [0.5, 0.1]
  ],
  boat: [
    [-0.5, 0.55],
    [-0.46, 0],
    [0.25, 0],
    [0.5, 0.7]
  ],
  other: [
    [-0.5, 0.15],
    [-0.5, 0.75],
    [-0.38, 1],
    [0.38, 1],
    [0.5, 0.75],
    [0.5, 0.15]
  ],
  lift: [
    [-0.5, 0],
    [-0.5, 1],
    [0.5, 1],
    [0.5, 0]
  ],
  body: [
    [-0.5, 0.62],
    [-0.46, 0.74],
    [-0.1, 0.8],
    [0.12, 0.95],
    [0.3, 0.8],
    [0.47, 0.55],
    [0.5, 0.45],
    [0.42, 0.3],
    [0.05, 0.25]
  ],
  horse: [
    [-0.4, 0.5],
    [-0.42, 0.78],
    [0.12, 0.8],
    [0.3, 1],
    [0.5, 0.86],
    [0.46, 0.76],
    [0.32, 0.8],
    [0.22, 0.5]
  ]
};
const SHAPE = { bus: 'long', tram: 'long', train: 'long', plane: 'body', helicopter: 'body' };
const cache = new Map();
/** Light baked into the corners, so that shapes keep their form in unlit materials: grey values as r, g, b. */
function shadeOf(t) {
  const out = new Float32Array(t.length);
  for (let i = 0; i < t.length; i += 9) {
    const a = [t[i + 3] - t[i], t[i + 4] - t[i + 1], t[i + 5] - t[i + 2]],
      b = [t[i + 6] - t[i], t[i + 7] - t[i + 1], t[i + 8] - t[i + 2]],
      n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
      l = Math.hypot(...n) || 1;
    out.fill(0.55 + 0.35 * Math.abs(n[1] / l) + 0.1 * Math.abs(n[2] / l), i, i + 9);
  }
  return out;
}

export function sizeOf(what) {
  const base = SIZES[what?.type] ?? SIZES.other,
    s = Array.isArray(what?.size) ? what.size : base;
  return base.map((v, i) => (Number.isFinite(s[i]) && s[i] > 0.05 ? Math.min(LIMIT[i], s[i]) : v));
}
/** Where someone sits, from the middle of the thing: [x, y, z] in metres. x points left, as seen from the seat. */
export function seatAt(what, i) {
  const a = what?.seats?.[i]?.at;
  if (Array.isArray(a) && a.length === 3 && a.every((v) => Number.isFinite(v) && Math.abs(v) < 50)) return a;
  const [w, h, l] = sizeOf(what),
    t = what?.type;
  if (t === 'bike' || t === 'horse') return [0, h * (t === 'horse' ? 0.72 : 0.72), -0.12 * l - i * 0.5];
  if (t === 'seat') return [0, 0.45, 0];
  return [w * (i % 2 ? -0.21 : 0.21), h * 0.22, -l * 0.03 - Math.floor(i / 2) * 0.85];
}
export function model(what) {
  if (what?.shape === 'race') return raceCar();
  const type = Object.hasOwn(SIZES, what?.type) ? what.type : 'other',
    [W, H, L] = sizeOf(what),
    key = [type, W, H, L].join();
  let m = cache.get(key);
  if (m) return m;
  const tri = [],
    line = [],
    wing = type === 'plane',
    bw = wing ? L * 0.16 : W,
    out = SIDES[SHAPE[type] ?? type] ?? SIDES.other;
  const half = (y, z) =>
    (bw / 2) *
    (type === 'car'
      ? 1 - 0.2 * Math.max(0, (y - 0.6) / 0.4)
      : type === 'boat'
        ? Math.max(0.04, 1 - Math.max(0, (z - 0.05) / 0.45) ** 2) * (0.7 + 0.3 * y)
        : SHAPE[type] === 'body'
          ? Math.max(0.12, 1 - (Math.abs(z - 0.18) / 0.72) ** 1.6)
          : type === 'horse'
            ? 0.7
            : 1);
  const seg = (a, b) => line.push(...a, ...b),
    box = (x0, x1, y0, y1, z0, z1) => {
      const c = (i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0];
      for (const [a, b, d, e] of [
        [0, 1, 3, 2],
        [4, 6, 7, 5],
        [0, 4, 5, 1],
        [2, 3, 7, 6],
        [0, 2, 6, 4],
        [1, 5, 7, 3]
      ])
        tri.push(...c(a), ...c(b), ...c(d), ...c(a), ...c(d), ...c(e));
      for (const [a, b] of [
        [0, 1],
        [1, 3],
        [3, 2],
        [2, 0],
        [4, 5],
        [5, 7],
        [7, 6],
        [6, 4],
        [0, 4],
        [1, 5],
        [2, 6],
        [3, 7]
      ])
        seg(c(a), c(b));
    };
  const ring = (x, y, z, r, axis = 0, n = 20) => {
    for (let i = 0; i < n; i++) {
      const p = (k) => {
        const a = (k / n) * 2 * Math.PI,
          u = Math.sin(a) * r,
          v = Math.cos(a) * r;
        return axis ? [x + u, y, z + v] : [x, y + u, z + v];
      };
      seg(p(i), p(i + 1));
      if (!axis) tri.push(x, y, z, ...p(i), ...p(i + 1));
    }
  };
  if (type === 'car') {
    // lower body and cabin as smooth skins, lines only where a real car has edges
    const hull = (rings, n = 28) => {
      const at = (r, k) => {
        const a = (k / n) * 2 * Math.PI,
          c = Math.cos(a),
          d = Math.sin(a),
          e = r.e ?? 0.45;
        return [
          (Math.sign(d) * Math.abs(d) ** e * r.w * W) / 2,
          ((r.y0 + r.y1) / 2) * H + ((Math.sign(c) * Math.abs(c) ** e * (r.y1 - r.y0)) / 2) * H,
          r.z * L
        ];
      };
      rings.forEach((r, i) => {
        for (let k = 0; k < n; k++) {
          if (i) {
            const q = rings[i - 1];
            tri.push(...at(q, k), ...at(r, k), ...at(r, k + 1), ...at(q, k), ...at(r, k + 1), ...at(q, k + 1));
          }
          if (r.edge) seg(at(r, k), at(r, k + 1));
        }
      });
      return at;
    };
    const smooth = (keys, m = 30) =>
      Array.from({ length: m + 1 }, (_, i) => {
        const z = keys[0][0] + ((keys.at(-1)[0] - keys[0][0]) * i) / m,
          j = Math.min(
            keys.length - 2,
            Math.max(
              0,
              keys.findIndex((k, x) => keys[x + 1] && keys[x + 1][0] >= z)
            )
          ),
          a = keys[j],
          b = keys[j + 1],
          u = (z - a[0]) / (b[0] - a[0]),
          t = u * u * (3 - 2 * u);
        return { z, w: a[1] + (b[1] - a[1]) * t, y0: a[2] + (b[2] - a[2]) * t, y1: a[3] + (b[3] - a[3]) * t };
      });
    const low = smooth([
        [-0.5, 0.72, 0.3, 0.5],
        [-0.46, 0.92, 0.2, 0.62],
        [-0.3, 1, 0.13, 0.66],
        [0, 1, 0.13, 0.64],
        [0.28, 0.98, 0.13, 0.58],
        [0.45, 0.88, 0.17, 0.48],
        [0.5, 0.66, 0.26, 0.4]
      ]),
      top = smooth(
        [
          [-0.44, 0.66, 0.55, 0.62],
          [-0.3, 0.8, 0.58, 0.92],
          [-0.12, 0.82, 0.58, 1],
          [0.04, 0.8, 0.58, 0.97],
          [0.26, 0.72, 0.52, 0.6]
        ],
        24
      );
    hull(low);
    hull(top);
    const trail = (rows, f) =>
      rows.forEach((r, i) => {
        if (i)
          for (const x of [-1, 1]) {
            const a = f(rows[i - 1]),
              b = f(r);
            seg([a[0] * x, a[1], a[2]], [b[0] * x, b[1], b[2]]);
          }
      });
    trail(low, (r) => [(r.w * W) / 2, ((r.y0 + r.y1) / 2) * H + 0.12 * H, r.z * L]);
    trail(low, (r) => [r.w * W * 0.44, r.y0 * H + 0.02, r.z * L]);
    trail(top, (r) => [r.w * W * 0.43, r.y1 * H - 0.03, r.z * L]);
    trail(top, (r) => [(r.w * W) / 2, 0.62 * H, r.z * L]);
    for (const [r, k] of [
      [low[0], 1],
      [low.at(-1), 1],
      [top[3], 0],
      [top[15], 0],
      [top[23], 0]
    ]) {
      const y = k ? ((r.y0 + r.y1) / 2) * H + 0.12 * H * 0.4 : r.y1 * H - 0.02;
      seg([-r.w * W * 0.42, y, r.z * L], [r.w * W * 0.42, y, r.z * L]);
    }
    for (const x of [-1, 1]) {
      const m = top[12];
      seg([x * m.w * W * 0.43, m.y1 * H - 0.03, m.z * L], [(x * W) / 2, 0.2 * H, m.z * L]);
    }
  } else if (type !== 'bike') {
    // pull the outline apart to the left and right and close it
    const P = out.map(([z, y]) => [half(y, z), y * H, z * L]),
      my = P.reduce((s, p) => s + p[1], 0) / P.length,
      mid = [half(my / H, 0), my, 0];
    P.forEach((a, i) => {
      const b = P[(i + 1) % P.length],
        A = [-a[0], a[1], a[2]],
        B = [-b[0], b[1], b[2]];
      tri.push(...mid, ...a, ...b, -mid[0], mid[1], mid[2], ...B, ...A, ...a, ...A, ...B, ...a, ...B, ...b);
      seg(a, b);
      seg(A, B);
      if (type !== 'horse') seg(a, A);
    });
  }
  if (['car', 'bus', 'truck'].includes(type)) {
    const r = type === 'car' ? H * 0.22 : 0.5;
    for (const z of [-0.3, 0.31])
      for (const x of [-1, 1]) {
        ring(x * (W / 2 + 0.01), r, z * L, r, 0, 28);
        ring(x * (W / 2 + 0.02), r, z * L, r * 0.6, 0, 20);
      }
  }
  if (type === 'bike') {
    const r = L * 0.19;
    ring(0, r, -L * 0.3, r);
    ring(0, r, L * 0.3, r);
    const s = [0, H * 0.78, -L * 0.13],
      c = [0, r * 1.1, -L * 0.04],
      f = [0, H * 0.72, L * 0.19],
      b = [0, H, L * 0.16];
    for (const [p, q] of [
      [[0, r, -L * 0.3], s],
      [[0, r, -L * 0.3], c],
      [s, c],
      [c, f],
      [s, f],
      [f, [0, r, L * 0.3]],
      [f, b],
      [
        [-W / 2, H, L * 0.14],
        [W / 2, H, L * 0.14]
      ]
    ])
      seg(p, q);
  }
  if (type === 'horse')
    for (const z of [-0.36, 0.2])
      for (const x of [-1, 1]) box(x * W * 0.2 - 0.05, x * W * 0.2 + 0.05, 0, H * 0.52, z * L - 0.06, z * L + 0.06);
  if (wing) {
    box(-W / 2, W / 2, H * 0.62, H * 0.66, -L * 0.02, L * 0.17);
    box(-W * 0.17, W * 0.17, H * 0.66, H * 0.69, -L * 0.5, -L * 0.4);
    box(-0.04, 0.04, H * 0.66, H, -L * 0.5, -L * 0.38);
  }
  if (type === 'helicopter') ring(0, H, L * 0.1, L * 0.45, 1, 36);
  if (type === 'bus' || type === 'tram' || type === 'train')
    for (const x of [-1, 1])
      for (const y of [0.45, 0.8]) seg([(x * W) / 2, y * H, -L * 0.47], [(x * W) / 2, y * H, L * 0.47]);
  m = { tri: new Float32Array(tri), shade: shadeOf(tri), line: new Float32Array(line), size: [W, H, L] };
  if (cache.size > 60) cache.clear();
  cache.set(key, m);
  return m;
}

// ---- People: a calm figure without face or clothes, in parts that move at hip, knee and shoulder. 1.75 m tall, front is +z.
const HIP = 0.92,
  THIGH = 0.43,
  SHOULDER = 1.42;
/** Rings [y, half width, half depth, z] joined to a smooth skin, lit softly from above. */
function skin(rings, n = 12) {
  const tri = [],
    col = [],
    at = (r, k) => {
      const a = (k / n) * 2 * Math.PI;
      return [Math.sin(a) * r[1], r[0], Math.cos(a) * r[2] + (r[3] ?? 0)];
    },
    light = (i, k) => {
      const p = rings[Math.max(0, i - 1)],
        q = rings[Math.min(rings.length - 1, i + 1)],
        up = (Math.atan2(p[1] - q[1], q[0] - p[0]) / (Math.PI / 2)) * Math.sign(q[0] - p[0] || 1);
      return Math.max(0.42, Math.min(1, 0.72 + 0.3 * up + 0.1 * Math.cos((k / n) * 2 * Math.PI)));
    };
  for (let i = 0; i < rings.length - 1; i++)
    for (let k = 0; k < n; k++)
      for (const [r, s] of [
        [0, 0],
        [0, 1],
        [1, 1],
        [0, 0],
        [1, 1],
        [1, 0]
      ]) {
        tri.push(...at(rings[i + r], k + s));
        const c = light(i + r, k + s);
        col.push(c, c, c);
      }
  return { tri: new Float32Array(tri), shade: new Float32Array(col) };
}
export const BODY = {
  trunk: skin([
    [0.84, 0, 0],
    [0.86, 0.12, 0.09],
    [0.94, 0.165, 0.115],
    [1.06, 0.145, 0.1],
    [1.2, 0.165, 0.112],
    [1.34, 0.19, 0.115],
    [1.43, 0.17, 0.095],
    [1.475, 0.075, 0.065],
    [1.53, 0.055, 0.06, 0.005],
    [1.56, 0.07, 0.085, 0.012],
    [1.62, 0.085, 0.105, 0.012],
    [1.69, 0.085, 0.108, 0.006],
    [1.74, 0.062, 0.08, 0],
    [1.765, 0.025, 0.035, 0],
    [1.77, 0, 0, 0]
  ]),
  thigh: skin(
    [
      [0.04, 0, 0],
      [0.02, 0.07, 0.075],
      [-0.1, 0.085, 0.09],
      [-0.32, 0.06, 0.065],
      [-0.43, 0.054, 0.058],
      [-0.47, 0.03, 0.035],
      [-0.485, 0, 0]
    ],
    10
  ),
  shin: skin(
    [
      [0.04, 0, 0],
      [0.02, 0.045, 0.05],
      [-0.12, 0.056, 0.064, -0.008],
      [-0.36, 0.036, 0.042],
      [-0.42, 0.045, 0.1, 0.045],
      [-0.47, 0.05, 0.135, 0.06],
      [-0.485, 0, 0, 0.06]
    ],
    10
  ),
  arm: skin(
    [
      [0.05, 0, 0],
      [0.03, 0.045, 0.05],
      [-0.06, 0.05, 0.055],
      [-0.28, 0.038, 0.042],
      [-0.32, 0.036, 0.04, 0.006],
      [-0.55, 0.026, 0.032, 0.03],
      [-0.62, 0.028, 0.045, 0.035],
      [-0.71, 0.018, 0.03, 0.045],
      [-0.73, 0, 0, 0.045]
    ],
    10
  )
};
/** How far someone is into waving, 0 to 1: the arm goes up and comes down softly. until: when the wave ends, both times as from performance.now(). */
export const waving = (until, now, long = 2600) => {
  const soft = (x) => {
    const k = Math.max(0, Math.min(1, x));
    return k * k * (3 - 2 * k);
  };
  return until > now ? soft((now - until + long) / 320) * soft((until - now) / 380) : 0;
};
/** One step pair of real people who walk and run, averaged from motion capture (Microsoft Rocketbox, MIT), with the long calm steps of a brisk walk: mean, then cosine and sine of the first three harmonics, in radians. hip: forward,
 *  knee: bent, arm: back, ex and ez: the elbow. The left side; the right one is half a turn later. */
export const STEP = {
  walk: {
    hip: [0.17, 0.0, 0.53, 0.051, 0.072, 0.028, 0.03],
    knee: [0.53, 0.378, 0.026, 0.288, 0.011, 0.088, 0.069],
    arm: [0.05, -0.055, 0.31, 0.011, -0.008, 0.002, 0.0],
    ex: [-0.312, -0.044, 0.114, 0.033, 0.012, 0.005, -0.001],
    ez: [-0.027, -0.002, 0.05, 0.004, 0.004, 0.007, 0.003]
  },
  run: {
    hip: [0.308, 0.0, 0.639, 0.14, 0.132, -0.045, -0.052],
    knee: [1.057, 0.759, 0.159, 0.387, 0.236, -0.079, -0.105],
    arm: [0.503, 0.083, 0.485, 0.097, -0.052, 0.023, 0.011],
    ex: [-1.698, 0.127, 0.526, 0.179, 0.037, 0.013, -0.006],
    ez: [-0.085, -0.199, 0.272, 0.035, 0.106, 0.029, 0.03]
  }
};
const at = (c, p) =>
    c[0] +
    c[1] * Math.cos(p) +
    c[2] * Math.sin(p) +
    c[3] * Math.cos(2 * p) +
    c[4] * Math.sin(2 * p) +
    c[5] * Math.cos(3 * p) +
    c[6] * Math.sin(3 * p),
  SHIN = 0.45;
const limb = (k, p, walk) => {
  const a = Math.min(1, walk),
    r = Math.max(0, Math.min(1, walk - 1));
  return at(STEP.walk[k], p) * a * (1 - r) + at(STEP.run[k], p) * r;
};
/** Metres for one step pair at a pace in metres a second: people walk up to about 2.4, then they run. gaitAt: 0 stands, 1 walks, 2 runs. */
export const strideOf = (v) => {
  const r = Math.max(0, Math.min(1, (v - 2.4) / 0.9));
  return (1 + 0.5 * Math.min(v, 2.6)) * (1 - r) + (1.3 + 0.43 * v) * r;
};
export const gaitAt = (v) =>
  v < 0.12 ? 0 : v < 2.4 ? Math.min(1, (v / 1.9) ** 0.6) : 1 + Math.min(1, (v - 2.4) / 0.9);
/** Where the parts go right now: [part, x, y, z, turn about x, turn about z]. Arms have a seventh entry where the elbow bends: { x, z, y, hx, hz, hy }, the turns of the
 *  forearm about x (negative: forward), z and its own axis, then those of the hand. hi: how far the waving arm is up, see waving(). walk: 0 stands, 1 walks, up to 2 runs. phase: one step pair is 2π. w, th: the arm of a slap, down: how low the hips are when ducking, see moves.js. */
export function joints({ walk = 0, phase = 0, sit = null, wave = 0, w = 0, th = 0, down = 0, hi = 1 } = {}) {
  if (sit) down = 0;
  const fold = down > 0 ? Math.acos(1 - down / (2 * THIGH)) : 0;
  const out = [],
    run = Math.max(0, walk - 1),
    low = sit ? HIP : 0,
    leg = (p) => {
      const a = limb('hip', p, walk);
      return THIGH * Math.cos(a) + SHIN * Math.cos(a - limb('knee', p, walk));
    },
    lift = sit
      ? -low
      : Math.max(leg(phase), leg(phase + Math.PI)) -
        THIGH -
        SHIN /* one foot is on the ground */ +
        run * 0.11 * Math.max(0, 0.1 - Math.cos(2 * phase - 0.2)) /* and when running none */ -
        0.73 * down,
    lean = sit ? (sit === 'bike' ? 0.45 : sit === 'car' ? -0.28 : -0.1) : 0.03 * walk + 0.09 * run + down * 0.7;
  out.push(['trunk', 0, lift + HIP * (1 - Math.cos(lean)), -HIP * Math.sin(lean), lean, 0]);
  for (const s of [1, -1]) {
    const p = phase + (s > 0 ? 0 : Math.PI),
      swing = sit
        ? sit === 'bike'
          ? 0.95 + 0.35 * Math.sin(p)
          : sit === 'horse'
            ? 0.9
            : sit === 'car'
              ? 1.62
              : 1.4
        : limb('hip', p, walk) * (1 - down) + fold,
      bend = sit
        ? sit === 'bike'
          ? 1.1 + 0.4 * Math.cos(p)
          : sit === 'car'
            ? 0.75
            : 1.25
        : Math.max(0, limb('knee', p, walk)) * (1 - down) + 2 * fold;
    const y = HIP + lift,
      side = s * (sit === 'horse' ? 0.2 : 0.095);
    out.push(
      ['thigh', side, y, 0, -swing, sit === 'horse' ? s * 0.45 : 0],
      ['shin', side, y - Math.cos(swing) * THIGH, Math.sin(swing) * THIGH, bend - swing, 0]
    );
    const up = wave > 0 && s < 0,
      step = Math.min(1, walk),
      reach = sit ? (sit === 'seat' ? 0.5 : sit === 'car' ? 1.0 : 1.05) : -limb('arm', p, walk),
      sy = HIP + lift + (SHOULDER - HIP) * Math.cos(lean),
      sz =
        (SHOULDER - HIP) * Math.sin(lean) - (sit ? 0 : 0.03 * step * Math.sin(p)); /* shoulders turn against the hips */
    out.push(
      up && sit === 'car'
        ? [
            'arm',
            s * 0.215,
            sy,
            sz,
            -1.9,
            0.36 + Math.sin(wave * 9) * 0.36
          ] /* under the roof, and away from the door */
        : hail(up ? hi : 0, wave, [
            'arm',
            s * 0.215,
            sy,
            sz,
            ...(w > 0 && s < 0 && !sit
              ? aim(w, th, -reach, s * 0.09)
              : [-reach, s * (0.09 - 0.025 * step * (0.5 - 0.5 * Math.sin(p)) + 0.07 * run)]),
            sit || (w > 0 && s < 0)
              ? null
              : {
                  x: -0.16 * (1 - step) + limb('ex', p, walk),
                  z: s * limb('ez', p, walk),
                  y: 0,
                  hx: 0.1 * step * (1 - run) * Math.sin(p - 1.3),
                  hz: 0,
                  hy: 0
                }
          ])
    );
  }
  return out;
}
/** The right arm waves: the upper arm goes out to the side, the elbow bends, the palm turns to the front, and the hand follows the forearm a little late. */
function hail(k, t, j) {
  if (!k) return j;
  const m = (a, b) => a + (b - a) * k,
    e = j[6] ?? { x: 0, z: 0, y: 0, hx: 0, hz: 0, hy: 0 },
    s = Math.sin(t * 9),
    late = Math.sin(t * 9 - 1.1);
  return [
    j[0],
    j[1] + 0.012 * k,
    j[2] + 0.022 * k,
    j[3],
    m(j[4], -0.3),
    m(j[5], -0.98 - 0.05 * s),
    { x: m(e.x, -0.12), z: -k * (1.86 + 0.27 * s), y: -0.75 * k, hx: 0, hz: -0.3 * late * k, hy: -0.8 * k }
  ];
}
/** The right arm on its way from where it hangs to the swing, as turns about x and z. */
function aim(w, th, a, b) {
  const p = [-Math.cos(th), 0.12, Math.sin(th)],
    q = [Math.sin(b), -Math.cos(b) * Math.cos(a), -Math.cos(b) * Math.sin(a)],
    v = p.map((x, i) => x * w + q[i] * (1 - w)),
    l = Math.hypot(...v) || 1;
  return [Math.atan2(-v[2], -v[1]), Math.asin(Math.max(-1, Math.min(1, v[0] / l)))];
}
/** A small star, for whoever was slapped. */
export const STAR = (() => {
  const t = [],
    c = [];
  for (const z of [1, -1])
    for (let i = 0; i < 10; i++) {
      const p = (k) => {
        const a = (k / 10) * 2 * Math.PI,
          r = k % 2 ? 0.42 : 1;
        return [Math.sin(a) * r, Math.cos(a) * r, 0];
      };
      t.push(0, 0, z * 0.25, ...p(z > 0 ? i + 1 : i), ...p(z > 0 ? i : i + 1));
      for (const v of [1, 0.78, 0.78]) c.push(v, v, v);
    }
  return { tri: new Float32Array(t), shade: new Float32Array(c) };
})();
/** Everything in one piece, for figures far away. */
export const FAR = (() => {
  const tri = [],
    shade = [];
  for (const [part, x, y, z, a, b] of joints()) {
    const p = BODY[part],
      ca = Math.cos(a),
      sa = Math.sin(a),
      cb = Math.cos(b),
      sb = Math.sin(b);
    for (let i = 0; i < p.tri.length; i += 3) {
      const [u, v, w] = p.tri.subarray(i, i + 3),
        X = u * cb - v * sb,
        Y = u * sb + v * cb;
      tri.push(X + x, Y * ca - w * sa + y, Y * sa + w * ca + z);
    }
    shade.push(...p.shade);
  }
  return { tri: new Float32Array(tri), shade: new Float32Array(shade) };
})();
/** A ring to walk through or to drive over: radius, thickness, lying flat or standing. */
export function ring(R, r, flat = false, n = 72, m = 10) {
  const tri = [],
    at = (i, k) => {
      const a = (i / n) * 2 * Math.PI,
        b = (k / m) * 2 * Math.PI,
        q = R + r * Math.cos(b),
        u = Math.cos(a) * q,
        v = Math.sin(a) * q,
        w = Math.sin(b) * r;
      return flat ? [u, w, v] : [u, v, w];
    };
  for (let i = 0; i < n; i++)
    for (let k = 0; k < m; k++)
      tri.push(...at(i, k), ...at(i + 1, k), ...at(i + 1, k + 1), ...at(i, k), ...at(i + 1, k + 1), ...at(i, k + 1));
  return { tri: new Float32Array(tri), shade: new Float32Array(tri.length).fill(1) };
}
