// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// A model that someone made themselves, as one part of a described thing (item.js): { form: 'mesh', c, m, d }. d is a small file in base64, made in the browser of
// whoever brings the model (public/model.js). Our server never takes a foreign format, only this one, and every byte is checked here.
//   4 bytes 'W3M1', then uint16: corners, triangles, triangles for far away, 0
//   6 float32: the smallest corner of the box around it, then its size, in metres
//   corners * 3 uint16 positions inside the box, corners * 3 uint8 colours (sRGB), triangles * 3 uint16, the same for far away
export const MESH = { corners: 9000, triangles: 8000, far: 700, size: 2.5 };
const HEAD = 36,
  ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/',
  BACK = new Uint8Array(128).fill(255);
[...ABC].forEach((c, i) => {
  BACK[c.charCodeAt(0)] = i;
});
const space = (n, t, f) => HEAD + n * 9 + (t + f) * 6;
/** The longest text a model may have. */
export const LONGEST = Math.ceil(space(MESH.corners, MESH.triangles, MESH.far) / 3) * 4;

function bytesOf(s) {
  if (typeof s !== 'string' || s.length > LONGEST || s.length % 4 || s.length < 48) return null;
  const pad = s.endsWith('==') ? 2 : s.endsWith('=') ? 1 : 0,
    n = (s.length / 4) * 3 - pad,
    out = new Uint8Array(n);
  let o = 0;
  for (let i = 0; i < s.length; i += 4) {
    let v = 0;
    for (let k = 0; k < 4; k++) {
      const c = s.charCodeAt(i + k),
        b = i + k >= s.length - pad ? 0 : c < 128 ? BACK[c] : 255;
      if (b === 255) return null;
      v = v * 64 + b;
    }
    for (const b of [v >> 16, (v >> 8) & 255, v & 255])
      if (o < n) out[o++] = b;
      else if (b) return null;
  }
  return out;
}
const textOf = (b) => {
  let s = '';
  for (let i = 0; i < b.length; i += 3) {
    const l = b.length - i,
      v = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    s += ABC[v >> 18] + ABC[(v >> 12) & 63] + (l > 1 ? ABC[(v >> 6) & 63] : '=') + (l > 2 ? ABC[v & 63] : '=');
  }
  return s;
};

/** { low, size, position, color, index, far } or null if anything is not as described above. */
export function readMesh(text) {
  const b = bytesOf(text);
  if (!b || b.length < HEAD || b[0] !== 87 || b[1] !== 51 || b[2] !== 77 || b[3] !== 49) return null;
  const v = new DataView(b.buffer),
    [n, t, f, zero] = [4, 6, 8, 10].map((i) => v.getUint16(i, true));
  if (
    zero ||
    n < 3 ||
    n > MESH.corners ||
    !t ||
    t > MESH.triangles ||
    !f ||
    f > MESH.far ||
    b.length !== space(n, t, f)
  )
    return null;
  const box = [0, 1, 2, 3, 4, 5].map((i) => v.getFloat32(12 + i * 4, true)),
    low = box.slice(0, 3),
    size = box.slice(3);
  if (
    !low.every((x) => Math.abs(x) <= 3) ||
    !size.every((x) => x >= 0 && x <= MESH.size) ||
    !(Math.max(...size) >= 0.005)
  )
    return null;
  const position = new Float32Array(n * 3),
    color = new Uint8Array(b.buffer, HEAD + n * 6, n * 3);
  for (let i = 0; i < n * 3; i++) position[i] = low[i % 3] + (v.getUint16(HEAD + i * 2, true) / 65535) * size[i % 3];
  const list = (at, m) => {
      const out = new Uint16Array(m * 3);
      for (let i = 0; i < out.length; i++) if ((out[i] = v.getUint16(at + i * 2, true)) >= n) return null;
      return out;
    },
    at = HEAD + n * 9,
    index = list(at, t),
    far = list(at + t * 6, f);
  return index && far && { low, size, position, color, index, far };
}
export function writeMesh({ position, color, index, far }) {
  const n = position.length / 3,
    t = index.length / 3,
    f = far.length / 3,
    low = [Infinity, Infinity, Infinity],
    high = [-Infinity, -Infinity, -Infinity];
  position.forEach((x, i) => {
    low[i % 3] = Math.min(low[i % 3], x);
    high[i % 3] = Math.max(high[i % 3], x);
  });
  const b = new Uint8Array(space(n, t, f)),
    v = new DataView(b.buffer),
    size = high.map((h, i) => h - low[i]);
  b.set([87, 51, 77, 49]);
  [n, t, f].forEach((x, i) => v.setUint16(4 + i * 2, x, true));
  [...low, ...size].forEach((x, i) => v.setFloat32(12 + i * 4, x, true));
  for (let i = 0; i < n * 3; i++)
    v.setUint16(HEAD + i * 2, size[i % 3] ? Math.round(((position[i] - low[i % 3]) / size[i % 3]) * 65535) : 0, true);
  b.set(color, HEAD + n * 6);
  [...index, ...far].forEach((x, i) => v.setUint16(HEAD + n * 9 + i * 2, x, true));
  return textOf(b);
}

const made = new Map();
/** Checked and ready to draw, each model once: { position, color, index, far, normal } with soft light where the surface is smooth. */
export function meshOf(text) {
  if (made.has(text)) return made.get(text);
  const d = readMesh(text);
  if (d) d.faces = (index) => corners(d, index);
  if (made.size >= 60) made.delete(made.keys().next().value);
  made.set(text, d);
  return d;
}
/** Every triangle as [a, b, c, na, nb, nc, colours]: corners, the directions they face, and sRGB from 0 to 1. Corners in the same place share their light, except at hard edges. */
function corners({ position: p, color: c }, index) {
  const at = (i) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]],
    tone = (i) => [c[i * 3] / 255, c[i * 3 + 1] / 255, c[i * 3 + 2] / 255],
    key = (i) => `${Math.round(p[i * 3] * 5000)},${Math.round(p[i * 3 + 1] * 5000)},${Math.round(p[i * 3 + 2] * 5000)}`,
    sum = new Map(),
    out = [],
    flat = [];
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, d] = [at(index[i]), at(index[i + 1]), at(index[i + 2])],
      u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]],
      n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    flat.push(n);
    for (let k = 0; k < 3; k++) {
      const q = key(index[i + k]),
        s = sum.get(q);
      if (s) {
        s[0] += n[0];
        s[1] += n[1];
        s[2] += n[2];
      } else sum.set(q, [...n]);
    }
    out.push([a, b, d]);
  }
  const unit = (v) => {
    const l = Math.hypot(...v);
    return l ? [v[0] / l, v[1] / l, v[2] / l] : [0, 1, 0];
  };
  return out.map((t, j) => {
    const f = unit(flat[j]),
      ids = [index[j * 3], index[j * 3 + 1], index[j * 3 + 2]],
      ns = ids.map((i) => {
        const n = unit(sum.get(key(i)));
        return n[0] * f[0] + n[1] * f[1] + n[2] * f[2] < 0.5 ? f : n;
      });
    return [...t, ...ns, ids.map(tone)];
  });
}
