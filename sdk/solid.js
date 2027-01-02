// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// Turns the parts of a described thing (item.js) into triangles with soft light from above baked into the colours, like the figures in figure.js.
// The page of Web3D.World has a finer version for close up. Here it has to be small and fast, for a crowd and for worlds without Three.js.
import { meshOf } from './mesh.js';
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255),
  linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4),
  TAU = 2 * Math.PI;
const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  unit = (v) => {
    const l = Math.hypot(...v) || 1;
    return v.map((x) => x / l);
  };

/** Every form gives triangles as [a, b, c, na, nb, nc]: corners and the directions they face. */
function grid(rows) {
  // rows of points, joined to a smooth skin
  const m = rows[0].length - 1,
    near = (a, b) => Math.hypot(...minus(a, b)) < 1e-6,
    loop = rows.every((r) => near(r[0], r[m])),
    N = rows.map((r, i) =>
      r.map((_, k) => {
        const a = r[k ? k - 1 : loop ? m - 1 : 0],
          b = r[k < m ? k + 1 : loop ? 1 : m],
          c = rows[Math.max(0, i - 1)][k],
          d = rows[Math.min(rows.length - 1, i + 1)][k];
        return unit(cross(minus(b, a), minus(d, c)));
      })
    ),
    out = [];
  for (let i = 0; i < rows.length - 1; i++)
    for (let k = 0; k < m; k++)
      for (const t of [
        [
          [i, k],
          [i, k + 1],
          [i + 1, k + 1]
        ],
        [
          [i, k],
          [i + 1, k + 1],
          [i + 1, k]
        ]
      ]) {
        const p = t.map(([x, y]) => rows[x][y]);
        if (near(p[0], p[1]) || near(p[1], p[2]) || near(p[0], p[2])) continue;
        const flat = unit(cross(minus(p[1], p[0]), minus(p[2], p[0])));
        out.push([
          ...p,
          ...t.map(([x, y]) => {
            const n = N[x][y];
            return n[0] * flat[0] + n[1] * flat[1] + n[2] * flat[2] < 0.5 ? flat : n;
          })
        ]);
      } // hard edges stay hard
  return out;
}
const round = (n, f) =>
  Array.from({ length: n + 1 }, (_, k) => {
    const a = (k / n) * TAU;
    return f(Math.sin(a), Math.cos(a));
  });
/** Cuts a flat outline into triangles, one ear after the other. */
function ears(p) {
  const area = p.reduce((s, [x, y], i) => {
      const [u, v] = p[(i + 1) % p.length];
      return s + x * v - u * y;
    }, 0),
    left = area < 0 ? [...p.keys()].reverse() : [...p.keys()],
    out = [],
    turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let guard = 0; left.length > 2 && guard < 200; guard++) {
    let cut = false;
    for (let i = 0; i < left.length; i++) {
      const [a, b, c] = [left.at(i - 1), left[i], left[(i + 1) % left.length]],
        [A, B, C] = [p[a], p[b], p[c]];
      if (
        turn(A, B, C) <= 1e-12 ||
        left.some(
          (q) =>
            q !== a && q !== b && q !== c && turn(A, B, p[q]) >= 0 && turn(B, C, p[q]) >= 0 && turn(C, A, p[q]) >= 0
        )
      )
        continue;
      out.push([a, b, c]);
      left.splice(i, 1);
      cut = true;
      break;
    }
    if (!cut) break;
  }
  return out;
}
const FORM = {
  lathe: ({ p, sides = 14 }) =>
    grid(p.map(([y, w, d = w, z = 0]) => round(Math.min(sides, 16), (s, c) => [s * w, y, z + c * d]))),
  ball: ({ s: [w, h, d] }) => {
    const big = Math.max(w, h, d),
      n = big < 0.02 ? 10 : big < 0.06 ? 12 : 16,
      m = big < 0.02 ? 6 : big < 0.06 ? 8 : 10;
    return grid(
      Array.from({ length: m + 1 }, (_, i) => {
        const a = (i / m - 0.5) * Math.PI,
          q = i % m ? Math.cos(a) : 0;
        return round(n, (s, c) => [s * w * q, Math.sin(a) * h, c * d * q]);
      })
    );
  },
  mesh: ({ d }, far) => {
    const m = meshOf(d);
    return m.faces(far ? m.far : m.index);
  },
  box: ({ s, r = 0 }) => {
    const [w, h, d] = s.map((v) => v / 2),
      e = Math.min(r * 0.6, w, h, d) * 0.98;
    if (e < 0.004)
      return grid(
        [
          [-h, 0],
          [-h, 1],
          [h, 1],
          [h, 0]
        ].map(([y, k]) =>
          [
            [-w, -d],
            [-w, d],
            [w, d],
            [w, -d],
            [-w, -d]
          ].map(([x, z]) => [x * k, y, z * k])
        )
      ); // a rounded edge becomes a slanted one
    const at = (y, k, c) =>
      [
        [-w + c, -d + k],
        [-w + k, -d + c],
        [-w + k, d - c],
        [-w + c, d - k],
        [w - c, d - k],
        [w - k, d - c],
        [w - k, -d + c],
        [w - c, -d + k],
        [-w + c, -d + k]
      ].map(([x, z]) => [x, y, z]);
    return grid([
      at(-h, e, e).map(([, y]) => [0, y, 0]),
      at(-h, e, 1.6 * e < Math.min(w, d) ? 1.6 * e : e),
      at(-h + e, 0, e),
      at(h - e, 0, e),
      at(h, e, 1.6 * e < Math.min(w, d) ? 1.6 * e : e),
      at(h, e, e).map(([, y]) => [0, y, 0])
    ]);
  },
  tube: ({ p, r }) => {
    const closed = p.length > 3 && Math.hypot(...minus(p[0], p.at(-1))) < 1e-3,
      n = r < 0.01 ? 4 : r < 0.03 ? 6 : 8,
      rows = p.map((q, i) => {
        const a = p[i ? i - 1 : closed ? p.length - 2 : 0],
          b = p[i < p.length - 1 ? i + 1 : closed ? 1 : i],
          u = unit(minus(b, a)),
          s = unit(cross(u, Math.abs(u[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0])),
          t = cross(u, s);
        return round(n, (x, y) => q.map((v, j) => v - r * (s[j] * x - t[j] * y)));
      });
    return grid(closed ? rows : [rows[0].map(() => p[0]), ...rows, rows[0].map(() => p.at(-1))]);
  },
  plate: ({ p, d }) => {
    const out = [],
      F = [0, 0, 1],
      B = [0, 0, -1],
      area = p.reduce((s, [x, y], i) => {
        const [u, v] = p[(i + 1) % p.length];
        return s + x * v - u * y;
      }, 0);
    for (const [a, b, c] of ears(p)) {
      const at = (i, z) => [...p[i], z];
      out.push([at(a, d), at(b, d), at(c, d), F, F, F], [at(a, 0), at(c, 0), at(b, 0), B, B, B]);
    }
    p.forEach(([x, y], i) => {
      const [u, v] = p[(i + 1) % p.length],
        n = unit(area > 0 ? [v - y, x - u, 0] : [y - v, u - x, 0]),
        q =
          area > 0
            ? [
                [x, y, 0],
                [u, v, 0],
                [u, v, d],
                [x, y, d]
              ]
            : [
                [u, v, 0],
                [x, y, 0],
                [x, y, d],
                [u, v, d]
              ];
      out.push([q[0], q[1], q[2], n, n, n], [q[0], q[2], q[3], n, n, n]);
    });
    return out;
  }
};
/** Turned like Object3D.rotation.set(x, y, z) in Three.js. */
export function turnedBy([x, y, z]) {
  const a = Math.cos(x),
    b = Math.sin(x),
    c = Math.cos(y),
    d = Math.sin(y),
    e = Math.cos(z),
    f = Math.sin(z);
  return ([u, v, w]) => [
    c * e * u - c * f * v + d * w,
    (a * f + b * e * d) * u + (a * e - b * f * d) * v - b * c * w,
    (b * f - a * e * d) * u + (b * e + a * f * d) * v + a * c * w
  ];
}

const made = new WeakMap();
/** { tri, shade } for a list of parts. flip: mirrored left to right, for the other shoe. lin: colours for engines that calculate in linear light. far: fewer triangles where there is a simpler version. */
export function solid(parts, { flip = false, lin = false, far = false } = {}) {
  let all = made.get(parts);
  if (!all) made.set(parts, (all = {}));
  const key = `${flip}${lin}${far && parts[0].form === 'mesh'}`;
  if (all[key]) return all[key];
  const tri = [],
    shade = [];
  for (const q of parts) {
    const C = rgb(q.c),
      turn = turnedBy(q.turn),
      list = FORM[q.form](q, far);
    for (const mirror of q.twice ? [false, true] : [false]) {
      const M = mirror !== flip,
        side = ([x, y, z]) => (M ? [-x, y, z] : [x, y, z]);
      for (const t of list)
        for (const i of M ? [0, 2, 1] : [0, 1, 2]) {
          const p = turn(t[i]),
            n = side(turn(t[i + 3])),
            k =
              q.m === 'glow'
                ? 1
                : Math.min(
                    1,
                    0.74 +
                      0.22 * n[1] +
                      0.09 * n[2] +
                      (q.m === 'metal' || q.m === 'plastic' ? 0.1 * Math.max(0, n[1]) ** 3 : 0)
                  );
          tri.push(...side(p.map((v, j) => v + q.at[j])));
          shade.push(...(t[6]?.[i] ?? C).map((v) => (lin ? linear(Math.min(1, v * k)) : Math.min(1, v * k))));
        }
    }
  }
  return (all[key] = { tri: new Float32Array(tri), shade: new Float32Array(shade) });
}

/** The descriptions this page has read so far, by the id they travel under. cast.js fills it, figure.js and hands.js look things up. */
export const shelf = new Map();
