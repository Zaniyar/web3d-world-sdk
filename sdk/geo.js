// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// Conversion between real coordinates and the local metre grid of a world.
// frame: { lat0, lon0, kx, ky, ax:[xEast, xNorth], az:[zEast, zNorth], ox, oz }
//   kx, ky  metres per degree of longitude and latitude at the origin
//   ax, az  how the world's x and z axes map to east and north
//   ox, oz  where the origin (lat0, lon0) lies in the world
//   grid    only for worlds larger than a city: the Earth is round there, so one scale is not enough, see grid.js. The values above then hold at the origin.
import { gridAt, gridBack } from './grid.js';
export function toLocal(f, lat, lon) {
  if (f.grid) return gridAt(f.grid, lat, lon).slice(0, 2);
  const e = (lon - f.lon0) * f.kx,
    n = (lat - f.lat0) * f.ky;
  return [f.ax[0] * e + f.ax[1] * n + f.ox, f.az[0] * e + f.az[1] * n + f.oz];
}
/** x, z: where in the world this direction is meant. In a world larger than a city, north is not the same everywhere on the map. Without it, the origin counts. */
export function dirToEN(f, dx, dz, x, z) {
  f = axesAt(f, x, z);
  const d = f.ax[0] * f.az[1] - f.ax[1] * f.az[0];
  return [(dx * f.az[1] - dz * f.ax[1]) / d, (dz * f.ax[0] - dx * f.az[0]) / d];
}
export function toGeo(f, x, z) {
  if (f.grid) return gridBack(f.grid, x, z);
  const [e, n] = dirToEN(f, x - f.ox, z - f.oz);
  return [f.lat0 + n / f.ky, f.lon0 + e / f.kx];
}
function axesAt(f, x, z) {
  if (!f.grid || !Number.isFinite(x) || !Number.isFinite(z)) return f;
  const [lat, lon] = gridBack(f.grid, x, z),
    g = gridAt(f.grid, lat, lon),
    c = Math.cos((lat * Math.PI) / 180) || 1e-9;
  return { ax: [g[3] / c, g[2]], az: [g[5] / c, g[4]] }; // only the directions count, not the length
}
/** Compass bearing in degrees (0 = north, 90 = east) of a local direction vector. */
export function bearingOf(f, dx, dz, x, z) {
  const [e, n] = dirToEN(f, dx, dz, x, z);
  return ((Math.atan2(e, n) * 180) / Math.PI + 360) % 360;
}
/** Local unit vector of a compass bearing. */
export function dirOf(f, bearing, x, z) {
  f = axesAt(f, x, z);
  const a = (bearing * Math.PI) / 180,
    e = Math.sin(a),
    n = Math.cos(a);
  const dx = f.ax[0] * e + f.ax[1] * n,
    dz = f.az[0] * e + f.az[1] * n,
    l = Math.hypot(dx, dz) || 1;
  return [dx / l, dz / l];
}
/** Distance in metres, accurate enough up to a few dozen kilometres. */
export function distance(lat1, lon1, lat2, lon2) {
  const k = 111320,
    c = Math.cos(((lat1 + lat2) * Math.PI) / 360);
  return Math.hypot((lat2 - lat1) * k, (((lon2 - lon1 + 540) % 360) - 180) * k * c);
}
/** Where someone comes out of a passage: a step in front of the light, on the side from which the first person came, looking away from it. */
export function exitOf({ lat, lon, bearing }, step = 1.4) {
  const b = (bearing + 180) % 360,
    a = (b * Math.PI) / 180;
  return {
    lat: lat + (Math.cos(a) * step) / 111320,
    lon: lon + (Math.sin(a) * step) / (111320 * Math.cos((lat * Math.PI) / 180)),
    bearing: b
  };
}
/** Compass direction from one point to another, 0 north, 90 east. Good for short distances. */
export function heading(lat1, lon1, lat2, lon2) {
  return ((Math.atan2((lon2 - lon1) * Math.cos((lat1 * Math.PI) / 180), lat2 - lat1) * 180) / Math.PI + 360) % 360;
}
