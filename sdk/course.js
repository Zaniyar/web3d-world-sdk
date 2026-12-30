// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// A race course: a closed line around real places, with a width. The same code runs on the server and in every world,
// so everybody races on exactly the same ground, whatever their version of the place looks like.
// conf: { line: [[lon, lat], …], width: 9, laps: 2 }. Worlds with the same line, width and laps share one race.
export const COURSE = {
  points: [4, 60],
  width: [6, 24],
  laps: [1, 9],
  length: [150, 4000],
  tight: 7,
  step: 2,
  gap: 34,
  grid: 8,
  speed: 36
};

const spline = (a, b, c, d, t) =>
  0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3);
export class Course {
  /** pts: [[x, z], …] in metres, at least four, in driving order. The first point is the start and finish line. */
  constructor(pts, { width = 9, laps = 1 } = {}) {
    const n = pts.length,
      raw = [];
    for (let i = 0; i < n; i++) {
      const [a, b, c, d] = [pts[(i + n - 1) % n], pts[i], pts[(i + 1) % n], pts[(i + 2) % n]];
      for (let k = 0; k < 24; k++)
        raw.push([spline(a[0], b[0], c[0], d[0], k / 24), spline(a[1], b[1], c[1], d[1], k / 24)]);
    }
    const far = [0];
    for (let i = 0; i < raw.length; i++) {
      const p = raw[i],
        q = raw[(i + 1) % raw.length];
      far.push(far[i] + Math.hypot(q[0] - p[0], q[1] - p[1]));
    }
    const L = far.at(-1),
      N = Math.max(8, Math.round(L / COURSE.step)),
      P = (this.P = []);
    for (let i = 0, j = 0; i < N; i++) {
      const s = (i / N) * L;
      while (far[j + 1] < s) j++;
      const k = (s - far[j]) / (far[j + 1] - far[j] || 1),
        p = raw[j],
        q = raw[(j + 1) % raw.length];
      P.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]);
    }
    this.D = P.map((_, i) => {
      const p = P[(i + N - 1) % N],
        q = P[(i + 1) % N],
        l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      return [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
    });
    Object.assign(this, { length: L, step: L / N, n: N, width, laps, gates: Math.max(4, Math.round(L / COURSE.gap)) });
    this.gap = L / this.gates;
    this.total = L * laps;
    this.last = this.gates * laps;
  }
  /** The point s metres behind the start line, off metres beside the middle: { x, z, dx, dz }. */
  at(s, off = 0) {
    const { P, D, n } = this,
      u = (((s / this.step) % n) + n) % n,
      i = Math.floor(u) % n,
      j = (i + 1) % n,
      k = u - Math.floor(u);
    let dx = D[i][0] + (D[j][0] - D[i][0]) * k,
      dz = D[i][1] + (D[j][1] - D[i][1]) * k;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    return { x: P[i][0] + (P[j][0] - P[i][0]) * k - dz * off, z: P[i][1] + (P[j][1] - P[i][1]) * k + dx * off, dx, dz };
  }
  /** Where a point is along the line. near: the last known s, so that a neighbouring stretch is never mistaken for this one. */
  find(x, z, near = null, reach = 40) {
    const { P, D, n } = this;
    let best = Infinity,
      b = 0;
    const test = (i) => {
      const d = (P[i][0] - x) ** 2 + (P[i][1] - z) ** 2;
      if (d < best) {
        best = d;
        b = i;
      }
    };
    if (near === null) for (let i = 0; i < n; i++) test(i);
    else {
      const c = Math.round(near / this.step),
        r = Math.min(n >> 1, Math.ceil(reach / this.step));
      for (let i = -r; i <= r; i++) test((((c + i) % n) + n) % n);
    }
    const ex = x - P[b][0],
      ez = z - P[b][1],
      s = b * this.step + ex * D[b][0] + ez * D[b][1],
      w = this.at(s);
    return { s: (s + this.length) % this.length, off: (x - w.x) * -w.dz + (z - w.z) * w.dx };
  }
  /** Shortest way from a to b along the line, backwards is negative. */
  between(a, b) {
    const L = this.length;
    return ((((b - a) % L) + L * 1.5) % L) - L / 2;
  }
  /** Metres driven, from the number of gates the server has counted and the place on the line. */
  way(gate, s) {
    const base = gate * this.gap;
    return base + this.between(base, s);
  }
  /** Starting grid: two rows side by side behind the line. */
  slot(i) {
    return this.at(-5 - Math.floor(i / 2) * 7 - (i % 2) * 2.5, (i % 2 ? 1 : -1) * this.width * 0.2);
  }
  /** Radius of the tightest bend in metres. */
  get tightest() {
    let r = Infinity;
    for (let i = 0; i < this.n; i++) {
      const a = this.D[i],
        b = this.D[(i + 2) % this.n],
        t = Math.abs(Math.asin(Math.max(-1, Math.min(1, a[0] * b[1] - a[1] * b[0]))));
      if (t > 1e-6) r = Math.min(r, (2 * this.step) / t);
    }
    return r;
  }
}
/** The course in metres east and south of its first point, as the server measures it. */
export function onEarth(conf) {
  const [lon0, lat0] = conf.line[0],
    ky = 111320,
    kx = ky * Math.cos((lat0 * Math.PI) / 180),
    to = (lat, lon) => [(lon - lon0) * kx, (lat0 - lat) * ky],
    c = new Course(
      conf.line.map(([lon, lat]) => to(lat, lon)),
      conf
    );
  c.to = to;
  c.from = (x, z) => [lat0 - z / ky, lon0 + x / kx];
  return c;
}
/** The same course in a world's own grid, in metres. */
export function inWorld(link, conf) {
  const u = link.frame.unit ?? 1;
  return new Course(
    conf.line.map(([lon, lat]) => link.local(lat, lon).map((v) => v * u)),
    conf
  );
}
/** Races with the same key are one race. */
export const courseKey = (c) =>
  'course:' + JSON.stringify([c.line.map(([a, b]) => [+a.toFixed(6), +b.toFixed(6)]), c.width ?? 9, c.laps ?? 1]);
/** Checks what a creator wrote. Returns { race } or { say, fix }. */
export function readRace(r) {
  const no = (say, fix) => ({ say, fix }),
    num = (v, [lo, hi]) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
  if (!r || typeof r !== 'object' || Array.isArray(r))
    return no(
      'must be an object.',
      'For example { "name": "Around the square", "line": [[lon, lat], …], "width": 9, "laps": 2 }.'
    );
  if (
    !Array.isArray(r.line) ||
    r.line.length < COURSE.points[0] ||
    r.line.length > COURSE.points[1] ||
    !r.line.every((q) => Array.isArray(q) && num(q[0], [-180, 180]) && num(q[1], [-85, 85]))
  )
    return no(
      `needs a line of ${COURSE.points[0]} to ${COURSE.points[1]} points [longitude, latitude].`,
      'List the points in driving order. The first is the start line. Do not repeat it at the end.'
    );
  const width = r.width ?? 9,
    laps = r.laps ?? 1;
  if (!num(width, COURSE.width))
    return no(
      `needs a width from ${COURSE.width[0]} to ${COURSE.width[1]} metres.`,
      'The whole width must be free of walls and steps.'
    );
  if (!num(laps, COURSE.laps) || !Number.isInteger(laps))
    return no(`needs 1 to ${COURSE.laps[1]} laps.`, 'For example 2.');
  const line = r.line.map(([a, b]) => [+a.toFixed(6), +b.toFixed(6)]),
    c = onEarth({ line, width, laps });
  if (!num(c.length, COURSE.length))
    return no(
      `is ${Math.round(c.length)} m long, ${COURSE.length[0]} to ${COURSE.length[1]} m are allowed.`,
      'Move the points.'
    );
  if (c.tightest < Math.max(COURSE.tight, width / 2 + 1))
    return no(
      `has a bend with a radius of ${Math.round(c.tightest)} m, which is too tight.`,
      'Spread the points around the bend.'
    );
  return { race: { id: 'race', rule: 'race', line, width, laps }, course: c };
}
