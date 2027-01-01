// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// The part of the Earth a world covers. The same code runs on the server, on our pages and in the tests.
// Stored as a list of polygons, each a list of closed rings of [lon, lat]: the outline first, then its holes. This is GeoJSON's MultiPolygon.
// reach: metres from the map point, for a city and for worlds that describe their map with connect.map.points (sdk/grid.js), such as a whole country.
export const AREA = { points: 500, reach: 25000, far: 2500000, least: 400 };
/** Degrees of latitude, about 130 km. Whatever is larger than a metropolitan region counts as a wide world. */
export const SPAN = 1.2;
export const isWide = (b) =>
  !!b && (b.north - b.south > SPAN || (b.east - b.west) * cosOf((b.north + b.south) / 2) > SPAN);
const K = 111320,
  cosOf = (lat) => Math.cos((lat * Math.PI) / 180);

const inRing = (r, x, y) => {
  let hit = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i],
      [xj, yj] = r[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
};
export const inArea = (area, lat, lon) =>
  area.some(([out, ...holes]) => inRing(out, lon, lat) && !holes.some((h) => inRing(h, lon, lat)));
/** Is this world built at this spot? Worlds without an outline count with their rectangle. */
export function covers(w, lat, lon) {
  const b = w.bounds;
  return (
    !!b && lat >= b.south && lat <= b.north && lon >= b.west && lon <= b.east && (!w.area || inArea(w.area, lat, lon))
  );
}
export function boundsOf(area) {
  const b = { south: 90, west: 180, north: -90, east: -180 };
  for (const [out] of area)
    for (const [x, y] of out) {
      b.south = Math.min(b.south, y);
      b.north = Math.max(b.north, y);
      b.west = Math.min(b.west, x);
      b.east = Math.max(b.east, x);
    }
  return b;
}
// Measured on a map where every area has its true size, so that it also holds for a country
const up = (lat) => (Math.sin((lat * Math.PI) / 180) * 180) / Math.PI;
const ringSize = (r) => {
  const [x0, y] = r[0],
    y0 = up(y);
  let s = 0;
  for (let i = 0; i < r.length - 1; i++)
    s += (r[i][0] - x0) * (up(r[i + 1][1]) - y0) - (r[i + 1][0] - x0) * (up(r[i][1]) - y0);
  return Math.abs(s / 2) * K * K;
};
/** Square metres. */
export const sizeOf = (area) =>
  area.reduce((s, [out, ...holes]) => s + ringSize(out) - holes.reduce((a, h) => a + ringSize(h), 0), 0);
export function circle(lat, lon, radius, n = 48) {
  const c = cosOf(lat),
    r = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * 2 * Math.PI;
      return [+(lon + (Math.sin(a) * radius) / (K * c)).toFixed(6), +(lat + (Math.cos(a) * radius) / K).toFixed(6)];
    });
  return [[[...r, r[0]]]];
}

const side = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])),
  within = (a, b, p) =>
    Math.min(a[0], b[0]) <= p[0] &&
    p[0] <= Math.max(a[0], b[0]) &&
    Math.min(a[1], b[1]) <= p[1] &&
    p[1] <= Math.max(a[1], b[1]);
const cross = (a, b, c, d) => {
  const p = side(a, b, c),
    q = side(a, b, d),
    r = side(c, d, a),
    s = side(c, d, b);
  return (
    (p !== q && r !== s) ||
    (!p && within(a, b, c)) ||
    (!q && within(a, b, d)) ||
    (!r && within(c, d, a)) ||
    (!s && within(c, d, b))
  );
};
/** Reads a GeoJSON Polygon or MultiPolygon. Returns { area } or { say, fix }. */
export function readArea(g) {
  const no = (say, fix) => ({ say, fix }),
    raw = g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : null,
    sample = 'For example { "type": "Polygon", "coordinates": [[[lon, lat], [lon, lat], [lon, lat], [lon, lat]]] }.';
  if (!Array.isArray(raw) || !raw.length || !raw.every((p) => Array.isArray(p) && p.length && p.every(Array.isArray)))
    return no('must be a GeoJSON Polygon or MultiPolygon.', sample);
  if (raw.flat().reduce((n, r) => n + r.length, 0) > AREA.points)
    return no(`has more than ${AREA.points} points.`, 'Simplify the outline. A few dozen points are usually enough.');
  const area = [];
  for (const p of raw) {
    const rings = [];
    for (const r of p) {
      if (
        !r.every(
          (q) =>
            Array.isArray(q) &&
            q.length >= 2 &&
            Number.isFinite(q[0]) &&
            Number.isFinite(q[1]) &&
            Math.abs(q[0]) <= 180 &&
            Math.abs(q[1]) <= 85
        )
      )
        return no(
          'contains a point that is not [longitude, latitude] in degrees.',
          'GeoJSON puts the longitude first, for example [-9.1300, 38.7118].'
        );
      const ring = [];
      for (const q of r) {
        const v = [+q[0].toFixed(6), +q[1].toFixed(6)],
          l = ring.at(-1);
        if (!l || l[0] !== v[0] || l[1] !== v[1]) ring.push(v);
      }
      if (ring.length < 4 || ring[0][0] !== ring.at(-1)[0] || ring[0][1] !== ring.at(-1)[1])
        return no(
          'has a ring that is not closed or has fewer than three corners.',
          'Repeat the first point at the end.'
        );
      rings.push(ring);
    }
    area.push(rings);
  }
  const b = boundsOf(area);
  if (b.east - b.west > 180)
    return no('crosses the date line, which is not supported.', 'Choose an area on one side of it.');
  // No edge may touch another one, except neighbours at their shared corner
  const edges = area.flat().flatMap((r, k) => r.slice(1).map((q, i) => ({ a: r[i], b: q, k, i, n: r.length - 1 })));
  for (let i = 0; i < edges.length; i++)
    for (let j = i + 1; j < edges.length; j++) {
      const e = edges[i],
        f = edges[j];
      if (e.k === f.k && (f.i - e.i === 1 || (e.i === 0 && f.i === e.n - 1))) {
        const [p, m, q] = f.i - e.i === 1 ? [e.a, e.b, f.b] : [f.a, f.b, e.b];
        if (e.n > 2 && !side(p, m, q) && (p[0] - m[0]) * (q[0] - m[0]) + (p[1] - m[1]) * (q[1] - m[1]) > 0)
          return no(`folds back on itself near [${m}].`, 'Remove that corner.');
        continue;
      }
      if (cross(e.a, e.b, f.a, f.b))
        return no(
          `crosses or touches itself near [${f.a}].`,
          'The outline must be simple: list the corners in order around the area. Parts of a MultiPolygon must not overlap.'
        );
    }
  for (const [out, ...holes] of area)
    if (holes.some((h) => !inRing(out, ...h[0])))
      return no('has a hole outside its outline.', 'The first ring is the outline, the others are holes in it.');
  if (sizeOf(area) < AREA.least)
    return no(`covers only ${Math.round(sizeOf(area))} m².`, `The smallest area is ${AREA.least} m².`);
  return { area };
}
export const toGeoJSON = (area) =>
  area.length === 1 ? { type: 'Polygon', coordinates: area[0] } : { type: 'MultiPolygon', coordinates: area };
