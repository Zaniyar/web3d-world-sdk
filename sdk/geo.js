// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// Conversion between real coordinates and the local metre grid of a world.
// frame: { lat0, lon0, kx, ky, ax:[xEast, xNorth], az:[zEast, zNorth], ox, oz }
//   kx, ky  metres per degree of longitude and latitude at the origin
//   ax, az  how the world's x and z axes map to east and north
//   ox, oz  where the origin (lat0, lon0) lies in the world
export function toLocal(f, lat, lon) {
  const e = (lon - f.lon0) * f.kx,
    n = (lat - f.lat0) * f.ky;
  return [f.ax[0] * e + f.ax[1] * n + f.ox, f.az[0] * e + f.az[1] * n + f.oz];
}
export function dirToEN(f, dx, dz) {
  const d = f.ax[0] * f.az[1] - f.ax[1] * f.az[0];
  return [(dx * f.az[1] - dz * f.ax[1]) / d, (dz * f.ax[0] - dx * f.az[0]) / d];
}
export function toGeo(f, x, z) {
  const [e, n] = dirToEN(f, x - f.ox, z - f.oz);
  return [f.lat0 + n / f.ky, f.lon0 + e / f.kx];
}
/** Compass bearing in degrees (0 = north, 90 = east) of a local direction vector. */
export function bearingOf(f, dx, dz) {
  const [e, n] = dirToEN(f, dx, dz);
  return ((Math.atan2(e, n) * 180) / Math.PI + 360) % 360;
}
/** Local unit vector of a compass bearing. */
export function dirOf(f, bearing) {
  const a = (bearing * Math.PI) / 180,
    e = Math.sin(a),
    n = Math.cos(a);
  const x = f.ax[0] * e + f.ax[1] * n,
    z = f.az[0] * e + f.az[1] * n,
    l = Math.hypot(x, z) || 1;
  return [x / l, z / l];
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
