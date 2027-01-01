// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// The map of a world that is larger than a city. Every engine and every national survey flattens the round Earth in its own way, and over a whole
// country no single scale fits. The creator therefore lists points of their own map, [lat, lon, x, z], and we work out the smooth formula that runs
// through them. It does not matter which map projection the world uses. The result is a polynomial in latitude and longitude, exact to a few centimetres.
// grid: { c: [lat, lon] in the middle, s: [lat, lon] half the size in degrees, n: degree, x: [...], z: [...] }
export const GRID = { points: [16, 200], degree: 7, off: 10 };
const count = (n) => ((n + 1) * (n + 2)) / 2;

/** Powers u^i v^j up to degree n, always in the same order, with their derivatives by u and v. */
function terms(n, u, v) {
  const U = [1],
    V = [1],
    t = [],
    tu = [],
    tv = [];
  for (let i = 1; i <= n; i++) {
    U[i] = U[i - 1] * u;
    V[i] = V[i - 1] * v;
  }
  for (let d = 0; d <= n; d++)
    for (let j = 0; j <= d; j++) {
      const i = d - j;
      t.push(U[i] * V[j]);
      tu.push(i ? i * U[i - 1] * V[j] : 0);
      tv.push(j ? j * U[i] * V[j - 1] : 0);
    }
  return [t, tu, tv];
}
const sum = (a, b) => {
    let s = 0;
    for (let i = 0; i < a.length; i++) s += a[i] * b[i];
    return s;
  },
  clamp = (x) => Math.max(-1, Math.min(1, x));

/** [x, z, dx/dlat, dx/dlon, dz/dlat, dz/dlon]. Outside the listed points it goes straight on, so that nobody is thrown across the map. */
export function gridAt(g, lat, lon) {
  const u = (lat - g.c[0]) / g.s[0],
    v = (lon - g.c[1]) / g.s[1],
    a = clamp(u),
    b = clamp(v),
    [t, tu, tv] = terms(g.n, a, b),
    xu = sum(g.x, tu),
    xv = sum(g.x, tv),
    zu = sum(g.z, tu),
    zv = sum(g.z, tv);
  return [
    sum(g.x, t) + xu * (u - a) + xv * (v - b),
    sum(g.z, t) + zu * (u - a) + zv * (v - b),
    xu / g.s[0],
    xv / g.s[1],
    zu / g.s[0],
    zv / g.s[1]
  ];
}
/** The way back, [lat, lon]: a few steps of Newton's method. */
export function gridBack(g, x, z) {
  let [lat, lon] = g.c;
  for (let i = 0; i < 20; i++) {
    const [X, Z, a, b, c, d] = gridAt(g, lat, lon),
      q = a * d - b * c,
      ex = x - X,
      ez = z - Z,
      p = (ex * d - ez * b) / q,
      r = (ez * a - ex * c) / q;
    if (!Number.isFinite(p + r)) break;
    lat += p;
    lon += r;
    if (Math.abs(p) + Math.abs(r) < 1e-11) break;
  }
  return [lat, lon];
}
/** Fits the formula to points [lat, lon, x, z]. Returns { grid, off, worst }: how far, in the world's own units, the formula built from all other points misses each one. Or null if the points do not span an area. */
export function fitGrid(points) {
  const mid = (i) => {
      const l = points.map((p) => p[i]),
        a = Math.min(...l),
        b = Math.max(...l);
      return [(a + b) / 2, (b - a) / 2];
    },
    [cu, su] = mid(0),
    [cv, sv] = mid(1);
  if (!(su > 0 && sv > 0)) return null;
  let n = GRID.degree;
  while (n > 1 && count(n) * 1.5 > points.length) n--;
  for (; n; n--) {
    const r = solveAt(n);
    if (r) return r;
  }
  return null; // fewer rows or columns than usual: a simpler formula
  function solveAt(n) {
    const rows = points.map((p) => terms(n, (p[0] - cu) / su, (p[1] - cv) / sv)[0]),
      m = count(n);
    // Orthogonal columns (Gram-Schmidt, twice for accuracy), then solve backwards
    const Q = Array.from({ length: m }, (_, k) => rows.map((r) => r[k])),
      R = Q.map(() => new Array(m).fill(0));
    for (let k = 0; k < m; k++) {
      const size = Math.sqrt(sum(Q[k], Q[k]));
      for (let twice = 0; twice < 2; twice++)
        for (let j = 0; j < k; j++) {
          const s = sum(Q[j], Q[k]);
          R[j][k] += s;
          Q[k] = Q[k].map((v, i) => v - s * Q[j][i]);
        }
      const l = Math.sqrt(sum(Q[k], Q[k]));
      if (l < size * 1e-7) return null;
      R[k][k] = l;
      Q[k] = Q[k].map((v) => v / l);
    }
    const solve = (y) => {
      const c = Q.map((q) => sum(q, y));
      for (let k = m - 1; k >= 0; k--) {
        for (let j = k + 1; j < m; j++) c[k] -= R[k][j] * c[j];
        c[k] /= R[k][k];
      }
      return c;
    };
    const grid = { c: [cu, cv], s: [su, sv], n, x: solve(points.map((p) => p[2])), z: solve(points.map((p) => p[3])) };
    let off = 0,
      worst = 0;
    points.forEach((p, i) => {
      const [x, z] = gridAt(grid, p[0], p[1]),
        h = Q.reduce((s, q) => s + q[i] * q[i], 0),
        e = Math.hypot(x - p[2], z - p[3]) / Math.max(1e-6, 1 - h);
      if (e > off) {
        off = e;
        worst = i;
      }
    });
    return { grid, off, worst };
  }
}
