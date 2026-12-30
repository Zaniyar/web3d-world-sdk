// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// The race car every version of a place shares: a low open car, made here from a few numbers, without any file. Front is +z, metres, y up.
// Solid in the world its driver is in, a hologram in the versions next door. tri with shade: light baked into the corners, so it needs no lamps.
const shadeOf = (t, k = 1) => {
  const o = new Float32Array(t.length);
  for (let i = 0; i < t.length; i += 9) {
    const a = [t[i + 3] - t[i], t[i + 4] - t[i + 1], t[i + 5] - t[i + 2]],
      b = [t[i + 6] - t[i], t[i + 7] - t[i + 1], t[i + 8] - t[i + 2]],
      n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
      l = Math.hypot(...n) || 1,
      y = Math.abs(n[1] / l),
      z = Math.abs(n[2] / l);
    o.fill(k * (0.42 + 0.5 * y ** 1.5 + 0.16 * z), i, i + 9);
  }
  return o;
};
let cache = null;
/** The paint of one driver: colour, soft light from above and a clean highlight, all baked in. rgb: 0 to 1, linear. */
export function paintOf(t, rgb) {
  const o = new Float32Array(t.length),
    L = [0.32, 0.86, 0.4];
  for (let i = 0; i < t.length; i += 9) {
    const a = [t[i + 3] - t[i], t[i + 4] - t[i + 1], t[i + 5] - t[i + 2]],
      b = [t[i + 6] - t[i], t[i + 7] - t[i + 1], t[i + 8] - t[i + 2]],
      n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
      l = Math.hypot(...n) || 1,
      j = i - (i % 18),
      mid = (k) => {
        let v = 0;
        for (let q = k; q < 18; q += 3) v += t[j + q] ?? 0;
        return v / 6;
      },
      x = mid(0),
      y = mid(1),
      z = mid(2); // two triangles at a time, so that colours end at straight edges
    const d = Math.abs(n[0] * L[0] + n[1] * L[1] + n[2] * L[2]) / l,
      up = Math.abs(n[1]) / l,
      light = (0.16 + 0.84 * d ** 1.4) * (0.55 + 0.45 * Math.min(1, y / 0.5)),
      shine = Math.max(0, (d - 0.9) / 0.1) ** 2 * 0.4,
      wing =
        (z > 1.95 && Math.abs(x) > 0.2) || (z < -1.85 && y > 0.98) ? 0.85 : Math.abs(x) < 0.075 && up > 0.5 ? 0.9 : 0; // white wings and a stripe along the nose
    for (let k = 0; k < 9; k++) {
      const c = rgb[k % 3] + (0.9 - rgb[k % 3]) * wing;
      o[i + k] = c * light + shine * (1 - c * 0.5);
    }
  }
  return o;
}
export function raceCar() {
  if (cache) return cache;
  const body = [],
    dark = [],
    glow = [],
    line = [],
    seg = (a, b) => line.push(...a, ...b);
  const quad = (t, a, b, c, d) => t.push(...a, ...b, ...c, ...a, ...c, ...d),
    box = (t, x0, x1, y0, y1, z0, z1, edges = false) => {
      const c = (i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0];
      for (const [a, b, d, e] of [
        [0, 1, 3, 2],
        [4, 6, 7, 5],
        [0, 4, 5, 1],
        [2, 3, 7, 6],
        [0, 2, 6, 4],
        [1, 5, 7, 3]
      ])
        quad(t, c(a), c(b), c(d), c(e));
      if (edges)
        for (const [a, b] of [
          [0, 1],
          [2, 3],
          [4, 5],
          [6, 7],
          [0, 2],
          [1, 3],
          [4, 6],
          [5, 7]
        ])
          seg(c(a), c(b));
    };
  /** A smooth skin around rings [z, half width, bottom, top, shift to the side]. */
  const hull = (t, keys, { n = 20, e = 0.62, m = 4, edge = false } = {}) => {
    const rings = [];
    keys.forEach((k, i) => {
      if (!i) {
        rings.push(k);
        return;
      }
      const p = keys[i - 1];
      for (let j = 1; j <= m; j++) {
        const u = j / m,
          s = u * u * (3 - 2 * u);
        rings.push(k.map((v, q) => (q ? p[q] + (v - p[q]) * s : p[0] + (v - p[0]) * u)));
      }
    });
    const at = ([z, w, y0, y1, x = 0], k) => {
      const a = (k / n) * 2 * Math.PI,
        c = Math.cos(a),
        d = Math.sin(a);
      return [
        x + Math.sign(d) * Math.abs(d) ** e * w,
        (y0 + y1) / 2 + (Math.sign(c) * Math.abs(c) ** e * (y1 - y0)) / 2,
        z
      ];
    };
    rings.forEach((r, i) => {
      if (!i) return;
      for (let k = 0; k < n; k++) quad(t, at(rings[i - 1], k), at(r, k), at(r, k + 1), at(rings[i - 1], k + 1));
      if (edge) for (const k of [n / 4, (3 * n) / 4, n / 8, (7 * n) / 8]) seg(at(rings[i - 1], k), at(r, k));
    });
    for (const r of [rings[0], rings.at(-1)])
      for (let k = 1; k < n - 1; k++) t.push(...at(r, 0), ...at(r, k), ...at(r, k + 1));
  };
  hull(
    body,
    [
      [-2.05, 0.3, 0.34, 0.6],
      [-1.6, 0.42, 0.2, 0.86],
      [-0.95, 0.44, 0.14, 0.92],
      [-0.62, 0.44, 0.13, 0.62],
      [0.3, 0.42, 0.12, 0.56],
      [1.1, 0.3, 0.13, 0.5],
      [1.8, 0.19, 0.15, 0.36],
      [2.3, 0.1, 0.18, 0.27]
    ],
    { edge: true }
  ); // middle, nose
  for (const s of [-1, 1]) {
    // side pods with their light line, front and rear wing plates, wheels
    hull(
      body,
      [
        [-1.75, 0.16, 0.22, 0.5, s * 0.5],
        [-1.0, 0.27, 0.13, 0.58, s * 0.58],
        [-0.2, 0.3, 0.12, 0.56, s * 0.6],
        [0.45, 0.2, 0.13, 0.46, s * 0.55],
        [0.72, 0.05, 0.16, 0.34, s * 0.46]
      ],
      { n: 14, edge: true }
    );
    box(glow, s * 0.895 - 0.012, s * 0.895 + 0.012, 0.32, 0.36, -0.95, 0.12);
    box(dark, s * 0.9 - 0.02, s * 0.9 + 0.02, 0.1, 0.34, 1.95, 2.4);
    box(body, s * 0.84 - 0.02, s * 0.84 + 0.02, 0.62, 1.06, -2.32, -1.82, true);
    box(dark, s * 0.2 - 0.025, s * 0.2 + 0.025, 0.55, 0.93, -2.16, -2.0);
    box(glow, s * 0.3 - 0.1, s * 0.3 + 0.1, 0.45, 0.5, -2.09, -2.05);
    box(glow, s * 0.55 - 0.13, s * 0.55 + 0.13, 0.205, 0.225, 2.36, 2.385);
    for (const [z, r, w] of [
      [-1.42, 0.36, 0.34],
      [1.38, 0.33, 0.28]
    ]) {
      const x = s * 0.8,
        n = 22,
        p = (k, q, a) => [q, r + Math.cos((k / n) * 2 * Math.PI) * a, z + Math.sin((k / n) * 2 * Math.PI) * a];
      for (let k = 0; k < n; k++) {
        quad(dark, p(k, x - w / 2, r), p(k + 1, x - w / 2, r), p(k + 1, x + w / 2, r), p(k, x + w / 2, r));
        for (const d of [-1, 1]) {
          const q = x + (d * w) / 2;
          quad(dark, p(k, q, r), p(k + 1, q, r), p(k + 1, q, r * 0.7), p(k, q, r * 0.7));
          if (d === s) {
            const g = q + d * 0.004;
            quad(glow, p(k, g, r * 0.7), p(k + 1, g, r * 0.7), p(k + 1, g, r * 0.62), p(k, g, r * 0.62));
            seg(p(k, q, r), p(k + 1, q, r));
          }
          dark.push(q - d * 0.03, r, z, ...p(k, q - d * 0.03, r * 0.7), ...p(k + 1, q - d * 0.03, r * 0.7));
        }
      }
      box(dark, Math.min(s * 0.25, x), Math.max(s * 0.25, x), r - 0.03, r + 0.03, z - 0.04, z + 0.04);
    }
  }
  box(body, -0.86, 0.86, 1.0, 1.045, -2.3, -1.9, true);
  box(glow, -0.8, 0.8, 1.01, 1.035, -2.32, -2.3);
  box(body, -0.9, 0.9, 0.13, 0.165, 1.98, 2.36, true); // wings
  hull(
    dark,
    [
      [-0.72, 0.2, 0.5, 0.8],
      [-0.55, 0.31, 0.45, 0.67],
      [0.1, 0.32, 0.42, 0.63],
      [0.5, 0.2, 0.42, 0.57],
      [0.62, 0.05, 0.45, 0.53]
    ],
    { n: 16 }
  );
  box(dark, -0.16, 0.16, 0.6, 0.64, 0.22, 0.3); // cockpit and wheel
  const F = (a) => new Float32Array(a),
    all = [...body, ...dark];
  return (cache = {
    body: { tri: F(body), shade: shadeOf(body) },
    dark: { tri: F(dark), shade: shadeOf(dark) },
    glow: { tri: F(glow) },
    tri: F(all),
    shade: F([...shadeOf(body), ...shadeOf(dark, 0.4)]),
    line: F(line),
    size: [1.9, 1.05, 4.7]
  });
}
