// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// Avatars that people bring along: a VRM file turned into one small file that every world can draw, with or without Three.js.
// The conversion happens in the browser of whoever uploads it (public/bake.js). What travels is checked here, byte by byte,
// and contains nothing but a mesh, seven joints and one picture: no scripts, no links, no shaders.
//
// Layout, little endian: "W3AV", length of the JSON header, header (padded to 4), then for all n corners position (int16 x4),
// texture (uint16 x2), joints and weights (uint8 x4), light (uint8 x4), then t triangles (uint16 x3, padded to 4), then the picture.
import { shelf, solid } from './solid.js';
import { joints } from './models.js';
import { piece } from './figure.js';
import { above, drape, hull, settle, widen } from './drape.js';

export const MOST = { bytes: 1000000, corners: 30000, triangles: 20000, picture: 1024, near: 12, far: 45 };
/** The joints in the order in which joints() in models.js names them. L is the left side of the figure, +x. */
export const JOINTS = ['trunk', 'thighL', 'shinL', 'armL', 'thighR', 'shinR', 'armR'];
/** Optional points of the standing figure, in metres. The head is where a cap goes on, see crown(). The others are for later. */
export const MARKS = ['head', 'handL', 'handR', 'footL', 'footR'];
export const REACH = 2.6;
const HIP = 0.92,
  TYPES = { 'image/webp': 1, 'image/png': 1 };
/** What the graphics card moves: the seven joints, and in each arm a forearm and a hand, which are found on the mesh itself. */
export const BONES = 11;
const no = (why) => {
  throw Object.assign(new Error('avatar: ' + why), { code: 'bad_avatar', why });
};
const fits = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi,
  pad = (n) => (n + 3) & ~3;

/** Width and height of a still PNG or WebP picture, read from its first bytes. */
export function pictureSize(b, type) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength),
    word = (i) => String.fromCharCode(...b.subarray(i, i + 4));
  if (b.length < 32) return null;
  if (type === 'image/png') {
    if (v.getUint32(0) !== 0x89504e47 || v.getUint32(4) !== 0x0d0a1a0a || word(12) !== 'IHDR') return null;
    for (let i = 8; i + 12 <= b.length; i += 12 + v.getUint32(i)) {
      const k = word(i + 4);
      if (k === 'acTL') return null;
      if (k === 'IDAT') break;
    }
    return [v.getUint32(16), v.getUint32(20)];
  }
  if (word(0) !== 'RIFF' || word(8) !== 'WEBP') return null;
  const k = word(12);
  if (k === 'VP8X')
    return b[20] & 2 ? null : [1 + (v.getUint32(24, true) & 0xffffff), 1 + (v.getUint32(26, true) >>> 8)];
  if (k === 'VP8L') {
    const n = v.getUint32(21, true);
    return [1 + (n & 0x3fff), 1 + ((n >>> 14) & 0x3fff)];
  }
  return k === 'VP8 ' ? [v.getUint16(26, true) & 0x3fff, v.getUint16(28, true) & 0x3fff] : null;
}

/** Reads and checks the file. Throws if anything is not exactly as described above. */
export function readAvatar(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b.length < 64 || b.length > MOST.bytes) no('size');
  const buf = b.byteOffset % 4 ? b.slice() : b,
    v = new DataView(buf.buffer, buf.byteOffset, buf.length);
  if (v.getUint32(0) !== 0x57334156) no('format');
  const len = v.getUint32(4, true);
  if (len > 2000 || 8 + len > b.length) no('header');
  let h;
  try {
    h = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buf.subarray(8, 8 + len)));
  } catch {
    no('header');
  }
  if (!h || h.v !== 1 || Object.keys(h).some((k) => !['v', 'n', 't', 'at', 'tall', 'type', 'cut', 'marks'].includes(k)))
    no('header');
  const { n, t, at, tall, type, cut, marks = {} } = h;
  if (
    !Number.isInteger(n) ||
    n < 3 ||
    n > MOST.corners ||
    !Number.isInteger(t) ||
    t < 1 ||
    t > MOST.triangles ||
    !fits(tall, 0.4, REACH) ||
    !Object.hasOwn(TYPES, type) ||
    typeof cut !== 'boolean'
  )
    no('header');
  if (
    !Array.isArray(at) ||
    at.length !== JOINTS.length ||
    !at.every(
      (p) => Array.isArray(p) && p.length === 3 && fits(p[0], -1, 1) && fits(p[1], 0, REACH) && fits(p[2], -1, 1)
    ) ||
    at[0][1] < 0.1
  )
    no('joints');
  if (
    !marks ||
    typeof marks !== 'object' ||
    Array.isArray(marks) ||
    !Object.entries(marks).every(
      ([k, p]) =>
        MARKS.includes(k) &&
        Array.isArray(p) &&
        p.length === 3 &&
        fits(p[0], -REACH, REACH) &&
        fits(p[1], 0, REACH) &&
        fits(p[2], -REACH, REACH)
    )
  )
    no('marks');
  let o = 8 + pad(len);
  const take = (T, count) => {
    const size = count * T.BYTES_PER_ELEMENT;
    if (o + size > b.length) no('length');
    const a = new T(buf.buffer, buf.byteOffset + o, count);
    o += pad(size);
    return a;
  };
  const position = take(Int16Array, n * 4),
    uv = take(Uint16Array, n * 2),
    skin = take(Uint8Array, n * 4),
    light = take(Uint8Array, n * 4),
    index = take(Uint16Array, t * 3),
    picture = buf.subarray(o);
  for (const i of index) if (i >= n) no('index');
  for (let i = 0; i < n; i++)
    if (skin[i * 4] >= JOINTS.length || skin[i * 4 + 1] >= JOINTS.length || skin[i * 4 + 2] + skin[i * 4 + 3] !== 255)
      no('weights');
  const size = pictureSize(picture, type);
  if (!size || size.some((x) => x < 1 || x > MOST.picture)) no('picture');
  return { n, t, at, tall, type, cut, marks, position, uv, skin, light, index, picture, size };
}
/** The other direction, used by the converter. position in metres (x, y, z), uv 0 to 1. */
export function writeAvatar({ at, tall, type, cut = true, marks = {}, position, uv, skin, light, index, picture }) {
  const n = position.length / 3,
    t = index.length / 3,
    round = (x) => Math.round(x * 1e4) / 1e4,
    head = new TextEncoder().encode(
      JSON.stringify({
        v: 1,
        n,
        t,
        at: at.map((p) => p.map(round)),
        tall: round(tall),
        type,
        cut,
        marks: Object.fromEntries(Object.entries(marks).map(([k, p]) => [k, p.map(round)]))
      })
    );
  const parts = [new Int16Array(n * 4), new Uint16Array(n * 2), skin, light, new Uint16Array(index)],
    q = (x) => Math.round(Math.max(-1, Math.min(1, x / REACH)) * 32767);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) parts[0][i * 4 + k] = q(position[i * 3 + k]);
    for (let k = 0; k < 2; k++) parts[1][i * 2 + k] = Math.round(Math.max(0, Math.min(1, uv[i * 2 + k])) * 65535);
  }
  const out = new Uint8Array(8 + pad(head.length) + parts.reduce((s, p) => s + pad(p.byteLength), 0) + picture.length),
    v = new DataView(out.buffer);
  v.setUint32(0, 0x57334156);
  v.setUint32(4, head.length, true);
  out.set(head, 8);
  let o = 8 + pad(head.length);
  for (const p of parts) {
    out.set(new Uint8Array(p.buffer, p.byteOffset, p.byteLength), o);
    o += pad(p.byteLength);
  }
  out.set(picture, o);
  return out;
}

/** Turn about x, then z, as in scene.js and overlay.js. */
export const turned = (a, b, [x, y, z]) => {
  const ca = Math.cos(a),
    sa = Math.sin(a),
    cb = Math.cos(b),
    sb = Math.sin(b),
    u = x * cb - y * sb,
    v = x * sb + y * cb;
  return [u, v * ca - z * sa, v * sa + z * ca];
};
/** Where the joints of this avatar are for the same movement that joints() describes for our own figure: [x, y, z, turn about x, turn about z] each.
 *  Every body keeps its own proportions, and its feet stay on the ground. */
export function posture(d, js) {
  const hip = d.at[0],
    k = hip[1] / HIP,
    lift = (js[1][2] - HIP) * k,
    lean = js[0][4],
    out = [[hip[0], hip[1] + lift, hip[2], lean, 0]],
    from = (i, j) => [0, 1, 2].map((c) => d.at[i][c] - d.at[j][c]),
    add = (p, q) => p.map((x, i) => x + q[i]);
  for (const i of [1, 4]) {
    const [, , , , ta, tb] = js[i],
      [, , , , sa, sb] = js[i + 1],
      [, , , , aa, ab] = js[i + 2],
      thigh = [d.at[i][0], d.at[i][1] + lift, d.at[i][2]];
    out[i] = [...thigh, ta, tb];
    out[i + 1] = [...add(thigh, turned(ta, tb, from(i + 1, i))), sa, sb];
    out[i + 2] = [...add(out[0].slice(0, 3), turned(lean, 0, from(i + 2, 0))), aa, ab];
  }
  return out;
}

// ---- Elbows and wrists. The file knows one joint per arm, so the places are measured on the hanging arm.
const TALL = 1.77,
  soft = (x) => {
    const k = Math.max(0, Math.min(1, x));
    return k * k * (3 - 2 * k);
  },
  arms = new WeakMap();
/** The arm of our own figure: elbow and middle of the fist, from the shoulder in metres. */
export const KIT = { hand: [0, -0.655, 0.04], elbow: [0, -0.3, 0], tall: TALL };
/** An arm hanging from its shoulder: where the elbow and the middle of the fist are, from the shoulder in metres. null: this avatar has none to hold with. */
export function armOf(d, side) {
  if (!d || d.kit) return KIT;
  let a = arms.get(d);
  if (!a) arms.set(d, (a = {}));
  if (side in a) return a[side];
  const j = side === 'left' ? 3 : 6,
    o = d.at[j],
    own = [];
  a[side] = null;
  for (let i = 0; i < d.n; i++) {
    const s = d.skin,
      w = (s[i * 4] === j ? s[i * 4 + 2] : 0) + (s[i * 4 + 1] === j ? s[i * 4 + 3] : 0);
    if (w > 128) own.push([0, 1, 2].map((c) => (d.position[i * 4 + c] / 32767) * REACH - o[c]));
  }
  if (own.length < 12) return null;
  const low = own.reduce((m, p) => Math.min(m, p[1]), 0),
    len = -low;
  if (len < 0.18 * d.tall || own.some((p) => Math.abs(p[0]) > len)) return null; // a stump, or it does not hang
  const mark = d.marks[side === 'left' ? 'handL' : 'handR'],
    w = mark && mark.map((v, i) => v - o[i]);
  let hand;
  if (w && w[1] < -0.3 * len) {
    const l = Math.hypot(...w);
    hand = w.map((v) => v + (v / l) * 0.045 * d.tall);
    if (hand[1] < low) hand = null;
  } // the mark is the wrist, the fist sits a little further on
  if (!hand) {
    const tip = own.filter((p) => p[1] < low * 0.8),
      mid = (c) => tip.reduce((s, p) => s + p[c], 0) / tip.length;
    hand = [mid(0), low * 0.88, mid(2)];
  }
  return (a[side] = { hand, elbow: hand.map((v) => v * 0.46), tall: d.tall });
}
/** How much a point at this height of the hanging arm belongs to the forearm and, of that, to the hand. */
export const below = (y, arm) => {
  const len = -arm.hand[1],
    at = (c, r) => soft((-c * len + r * len - y) / (2 * r * len));
  return [at(0.46, 0.13), at(0.86, 0.06)];
};
/** Joints and weights for the graphics card, uint8 x4 as in the file, with forearms and hands: 7 and 8 on the left, 9 and 10 on the right. */
export function bonesOf(d) {
  if (d.bones) return d.bones;
  const out = (d.bones = d.skin.slice()),
    put = (i, a, b, w) => {
      const v = Math.round(w * 255);
      out.set([a, b, 255 - v, v], i * 4);
    };
  for (const [side, j, f] of [
    ['left', 3, 7],
    ['right', 6, 9]
  ]) {
    const arm = armOf(d, side);
    if (!arm) continue;
    for (let i = 0; i < d.n; i++) {
      const s = d.skin.subarray(i * 4, i * 4 + 4),
        a = s[0] === j ? 0 : s[1] === j ? 1 : -1;
      if (a < 0 || !s[2 + a]) continue;
      const [e, h] = below((d.position[i * 4 + 1] / 32767) * REACH - d.at[j][1], arm);
      if (!e) continue;
      if (s[2 + a] > 240 || s[0] === s[1]) {
        if (h) put(i, f, f + 1, h);
        else put(i, j, f, e);
      } else if (e > 0.5) out[i * 4 + a] = h > 0.5 ? f + 1 : f;
    }
  }
  return out;
}
const mul3 = (a, b) => {
    const o = [];
    for (let c = 0; c < 3; c++)
      for (let r = 0; r < 3; r++) o.push(a[r] * b[c * 3] + a[r + 3] * b[c * 3 + 1] + a[r + 6] * b[c * 3 + 2]);
    return o;
  },
  on3 = (m, p) => [0, 1, 2].map((r) => m[r] * p[0] + m[r + 3] * p[1] + m[r + 6] * p[2]);
const euler = (x, y, z) => {
  const a = Math.cos(x),
    b = Math.sin(x),
    c = Math.cos(y),
    d = Math.sin(y),
    e = Math.cos(z),
    f = Math.sin(z);
  return mul3([a * 0 + 1, 0, 0, 0, a, b, 0, -b, a], mul3([e, f, 0, -f, e, 0, 0, 0, 1], [c, 0, -d, 0, 1, 0, d, 0, c]));
}; // about its own axis first, then z, then x
/** Forearm and hand as [turn (3x3, column-major), shift], for points measured from the shoulder of the hanging arm, before the arm itself turns. */
export function crook(arm, e) {
  if (!e) return null;
  const wrist = arm.hand.map((v) => v * 0.86),
    R = euler(e.x, e.y, e.z),
    H = mul3(R, euler(e.hx, e.hy, e.hz)),
    p = on3(R, arm.elbow),
    fore = [R, arm.elbow.map((v, i) => v - p[i])],
    w = on3(R, wrist).map((v, i) => v + fore[1][i]),
    q = on3(H, wrist);
  return [fore, [H, w.map((v, i) => v - q[i])]];
}
/** The corners of an arm in our own parts, bent at elbow and wrist. */
export function crooked(tri, e, arm = KIT) {
  const [f, h] = crook(arm, e),
    out = new Float32Array(tri.length);
  for (let i = 0; i < tri.length; i += 3) {
    const p = [tri[i], tri[i + 1], tri[i + 2]],
      [u, v] = below(p[1], arm);
    if (!u) {
      out.set(p, i);
      continue;
    }
    const a = on3(f[0], p),
      b = on3(h[0], p);
    for (let k = 0; k < 3; k++) {
      const low = (a[k] + f[1][k]) * (1 - v) + (b[k] + h[1][k]) * v;
      out[i + k] = p[k] * (1 - u) + low * u;
    }
  }
  return out;
}

/** Where a cap sits on this head, and the corners of the avatar with the hair tucked in under it: { at, size, position }, or null if there is no head to find.
 *  Heads and hair come in every size, so it is measured on the mesh itself: in thin slices, from the outermost point on each side. Counting points instead would let
 *  dense hair at the back outweigh a forehead made of a few triangles. The middle slice decides, so a loose strand does not. */
export function crown(d) {
  if (d.crown !== undefined) return d.crown;
  d.crown = null;
  const u = REACH / 32767,
    p = d.position,
    base = d.marks.head?.[1] ?? d.tall * 0.865,
    cx = d.marks.head?.[0] ?? d.at[0][0],
    own = [];
  let top = 0;
  for (let i = 0; i < d.n; i++)
    if (
      p[i * 4 + 1] * u > base &&
      [0, 1].reduce((s, k) => s + (d.skin[i * 4 + k] ? 0 : d.skin[i * 4 + 2 + k]), 0) > 127
    ) {
      own.push(i);
      if (Math.abs(p[i * 4] * u - cx) < (d.tall - base) * 0.3) top = Math.max(top, p[i * 4 + 1] * u);
    }
  const H = top - base;
  if (own.length < 12 || !(H > 0.06 && H < 0.9)) return null;
  const Y = top - 0.4 * H,
    band = own.filter((i) => p[i * 4 + 1] * u > Y - 0.05 * H && p[i * 4 + 1] * u < Y + 0.25 * H);
  if (band.length < 6) return null;
  const at = (list, q) => list.sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * q))],
    rows = Array.from({ length: 6 }, () => []);
  for (const i of band) rows[Math.min(5, Math.floor((p[i * 4 + 1] * u - Y + 0.05 * H) / (0.05 * H)))].push(i);
  const edge = (k, side, near = () => true) => {
      const l = rows
        .map((r) => r.filter(near).map((i) => p[i * 4 + k] * u * side))
        .filter((r) => r.length)
        .map((r) => r.reduce((a, b) => Math.max(a, b)));
      return l.length ? at(l, 0.5) * side : null;
    },
    mid = (i) => Math.abs(p[i * 4] * u - cx) < 0.22 * H;
  const front = edge(2, 1, mid) ?? edge(2, 1),
    back = edge(2, -1, mid) ?? edge(2, -1),
    cz = (front + back) / 2,
    within = (v, lo, hi) => Math.max(lo * H, Math.min(hi * H, v));
  const size = [
    (within(Math.max(edge(0, 1) - cx, cx - edge(0, -1)), 0.3, 0.56) * 1.06) / 0.109,
    H / 0.222,
    (within((front - back) / 2, 0.34, 0.62) * 1.06) / 0.126
  ];
  size[0] = Math.min(size[0], size[2] * 1.2);
  /* bows and pigtails at the sides are not the head */ const position = d.position.slice();
  for (const i of own) {
    const x = p[i * 4] * u - cx,
      z = p[i * 4 + 2] * u - cz,
      y = (p[i * 4 + 1] * u - Y) / size[1];
    if (y < 0.004) continue;
    const s = Math.min(1, Math.max(0, (y - 0.03) / 0.138)) ** (1 / 0.95),
      room = 0.92 * Math.cos(Math.asin(s)) ** 0.6,
      far = Math.hypot(x / (0.109 * size[0]), z / (0.126 * size[2])),
      k = far > room ? room / far : 1;
    position[i * 4] = Math.round((cx + x * k) / u);
    position[i * 4 + 1] = Math.round((Y + Math.min(y, 0.15) * size[1]) / u);
    position[i * 4 + 2] = Math.round((cz + z * k) / u);
  }
  return (d.crown = { at: [cx, Y, cz], size, position });
}
/** The cap for this head, in the coordinates of the standing avatar: { tri, shade }, or null. Kept with the avatar. */
export function capOf(d, code, lin = false) {
  if (!code) return null;
  const all = (d.caps ??= new Map()),
    key = code + lin;
  if (all.has(key)) return all.get(key);
  const c = crown(d),
    p = c && piece(code, lin);
  let cap = null;
  if (p) {
    const tri = new Float32Array(p.tri.length);
    for (let i = 0; i < tri.length; i += 3) {
      tri[i] = c.at[0] + p.tri[i] * c.size[0];
      tri[i + 1] = c.at[1] + (p.tri[i + 1] - 1.688) * c.size[1];
      tri[i + 2] = c.at[2] + (p.tri[i + 2] + 0.004) * c.size[2];
    }
    cap = { tri, shade: p.shade };
  }
  if (all.size >= 12) all.delete(all.keys().next().value);
  all.set(key, cap);
  return cap;
}

/** Our own figure at the places where things are worn: [middle height, half width, half depth, middle in depth]. */
const OURS = { neck: [1.46, 0.08, 0.082, 0], back: [1.25, 0.18, 0.115, 0], waist: [0.985, 0.165, 0.116, 0] },
  KNEE = { left: 2, right: 5 },
  HIPS = 0.92,
  SHOULDERS = 1.42;
/** How a thing made for our figure has to be moved and stretched for this body: { joint, at, from, size }, or null when the body has no such place. */
export function fitOf(d, place, side = 'left') {
  const all = (d.places ??= {}),
    key = place === 'feet' ? place + side : place;
  if (key in all) return all[key];
  all[key] = null;
  const u = REACH / 32767,
    p = d.position,
    mid = (l, q) => l.sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * q))],
    held = (i, j) =>
      (d.skin[i * 4] === j ? d.skin[i * 4 + 2] : 0) + (d.skin[i * 4 + 1] === j ? d.skin[i * 4 + 3] : 0) > 127,
    limit = (v) => Math.max(0.35, Math.min(3, v));
  if (place === 'head' || place === 'face') {
    const c = crown(d);
    return (all[key] = c && {
      joint: 0,
      at: c.at,
      from: [0, 1.688, -0.004],
      size: c.size.map((v, i) => (i === 1 ? v : v * 0.98))
    });
  }
  if (place === 'feet') {
    const j = KNEE[side],
      own = [];
    let low = Infinity;
    for (let i = 0; i < d.n; i++)
      if (held(i, j)) {
        own.push(i);
        low = Math.min(low, p[i * 4 + 1] * u);
      }
    const foot = own.filter((i) => p[i * 4 + 1] * u < low + 0.045 * d.tall);
    if (foot.length < 6 || !(d.at[j][1] - low > 0.08 * d.tall)) return null; // a foot of its own is needed, a stump or a long gown has none
    const xs = foot.map((i) => p[i * 4] * u),
      zs = foot.map((i) => p[i * 4 + 2] * u),
      half = (l) => (Math.max(...l) - Math.min(...l)) / 2,
      at = (l) => (Math.max(...l) + Math.min(...l)) / 2;
    return (all[key] = {
      joint: j,
      at: [at(xs), low, at(zs)],
      from: [0, -0.487, 0.05],
      size: [limit((half(xs) * 1.1) / 0.05), limit((d.at[j][1] - low) / 0.487), limit((half(zs) * 1.06) / 0.132)]
    });
  }
  const o = OURS[place];
  if (!o) return null;
  const hips = d.at[1][1],
    tall = (d.at[3][1] - hips) / (SHOULDERS - HIPS);
  if (!(tall > 0.15 && tall < 3)) return null;
  const y = hips + (o[0] - HIPS) * tall,
    band = [];
  for (let i = 0; i < d.n; i++)
    if (held(i, 0) && Math.abs(p[i * 4 + 1] * u - y) < 0.035 * tall * (place === 'back' ? 3 : 1)) band.push(i);
  if (band.length < 6) return null;
  const zs = band.map((i) => p[i * 4 + 2] * u),
    back = mid([...zs], 0.08),
    front = mid([...zs], 0.92),
    cx = d.at[0][0],
    wide = limit(
      (mid(
        band.map((i) => Math.abs(p[i * 4] * u - cx)),
        0.92
      ) *
        1.06) /
        o[1]
    ),
    deep = limit((((front - back) / 2) * 1.08) / o[2]);
  return (all[key] = { joint: 0, at: [cx, hips, (front + back) / 2], from: [0, HIPS, o[3]], size: [wide, tall, deep] });
}
/** The trunk from the chest to the head as plain triangles, for what hangs around the neck. */
function bust(d) {
  if (d.bust) return d.bust;
  const u = REACH / 32767,
    p = d.position,
    s = d.at[3][1],
    head = d.marks.head?.[1] ?? d.tall * 0.865,
    low = s - 0.3 * d.tall,
    high = head,
    tri = [],
    on = (i) => (d.skin[i * 4] ? 0 : d.skin[i * 4 + 2]) + (d.skin[i * 4 + 1] ? 0 : d.skin[i * 4 + 3]) > 60;
  for (let i = 0; i < d.index.length; i += 3) {
    const c = [d.index[i], d.index[i + 1], d.index[i + 2]],
      ys = c.map((j) => p[j * 4 + 1] * u);
    if (Math.max(...ys) < low || Math.max(...ys) > high || /* chin and jaw are not the neck */ !c.some(on)) continue;
    for (const j of c) tri.push(p[j * 4] * u, p[j * 4 + 1] * u, p[j * 4 + 2] * u);
  }
  return (d.bust = {
    tri: new Float32Array(tri),
    x: d.at[0][0],
    z: d.marks.head?.[2] ?? d.at[3][2],
    shoulders: s,
    head
  });
}
/** The head as plain triangles, with its hair, for what is worn in the face and on the hair. null without a head. */
function skull(d) {
  if (d.skull !== undefined) return d.skull;
  const c = crown(d);
  if (!c) return (d.skull = null);
  const u = REACH / 32767,
    p = d.position,
    base = d.marks.head?.[1] ?? d.tall * 0.865,
    tri = [],
    on = (i) => (d.skin[i * 4] ? 0 : d.skin[i * 4 + 2]) + (d.skin[i * 4 + 1] ? 0 : d.skin[i * 4 + 3]) > 127;
  for (let i = 0; i < d.index.length; i += 3) {
    const t = [d.index[i], d.index[i + 1], d.index[i + 2]];
    if (t.every(on) && t.some((j) => p[j * 4 + 1] * u > base - 0.02))
      for (const j of t) tri.push(p[j * 4] * u, p[j * 4 + 1] * u, p[j * 4 + 2] * u);
  }
  return (d.skull = { cast: hull(tri), x: c.at[0], z: c.at[2], mid: c.at[2], base, top: base + c.size[1] * 0.222 });
}
/** Foot and shin as plain triangles. */
function shank(d, j) {
  const all = (d.shanks ??= {});
  if (all[j]) return all[j];
  const u = REACH / 32767,
    p = d.position,
    on = (i) => (d.skin[i * 4] === j ? d.skin[i * 4 + 2] : 0) + (d.skin[i * 4 + 1] === j ? d.skin[i * 4 + 3] : 0) > 127,
    tri = [];
  for (let i = 0; i < d.index.length; i += 3) {
    const t = [d.index[i], d.index[i + 1], d.index[i + 2]];
    if (t.every(on)) for (const k of t) tri.push(p[k * 4] * u, p[k * 4 + 1] * u, p[k * 4 + 2] * u);
  }
  return (all[j] = tri);
}
/** Everything worn on this body, in the coordinates of the standing avatar: [{ joint, tri, shade }]. cap: a code for the head, things: codes of described things. Kept with the avatar. */
export function wornOf(d, cap, things = [], lin = false) {
  if (!cap && !things.length) return [];
  const all = (d.worn ??= new Map()),
    key = [cap, ...things, lin].join('+');
  if (all.has(key)) return all.get(key);
  const out = [],
    c = capOf(d, cap, lin);
  if (c) out.push({ joint: 0, tri: c.tri, shade: c.shade });
  for (const code of things) {
    const t = shelf.get(code.slice(6));
    if (!t?.parts || t.held) continue;
    if (t.place === 'neck') {
      const s = drape(t.parts, bust(d), lin);
      if (s) {
        out.push({ joint: 0, hangs: true, ...s });
        continue;
      }
    }
    if (t.place === 'face') {
      const h = skull(d),
        s = h && settle(t.parts, h, lin);
      if (s) {
        out.push({ joint: 0, ...s });
        continue;
      }
    }
    for (const side of t.place === 'feet' ? ['left', 'right'] : ['left']) {
      const f = fitOf(d, t.place, side);
      if (!f) continue;
      const s = solid(t.parts, { flip: side === 'right', lin }),
        tri = new Float32Array(s.tri.length);
      for (let i = 0; i < tri.length; i++) {
        const k = i % 3;
        tri[i] = f.at[k] + (s.tri[i] - f.from[k]) * f.size[k];
      }
      if (t.place === 'head' && !t.covers.includes('hair')) {
        const h = skull(d),
          less = h ? above(tri, h) : 0;
        for (let i = 1; i < tri.length; i += 3) tri[i] -= less;
      }
      if (t.place === 'feet')
        widen(tri, shank(d, f.joint), [f.at[0] - f.from[0] * f.size[0], f.at[2] - f.from[2] * f.size[2]], f.size[1]);
      out.push({ joint: f.joint, tri, shade: s.shade });
    }
  }
  if (all.size >= 12) all.delete(all.keys().next().value);
  all.set(key, out);
  return out;
}
/** Does something worn press the hair flat? */
export const flattens = (d, cap, things = []) =>
  !!crown(d) && ((!!cap && !!capOf(d, cap)) || things.some((c) => shelf.get(c.slice(6))?.covers.includes('hair')));

/** For Three.js: a mesh with its skeleton. material is an unlit material of the world, the picture is set here. Several people may share look. */
export function lookFor(THREE, d, bitmap) {
  const g = new THREE.BufferGeometry(),
    n = d.n,
    wide = new Uint8Array(n * 4),
    much = new Uint8Array(n * 4),
    pos = new Float32Array(n * 3),
    bones = bonesOf(d);
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) pos[i * 3 + c] = (d.position[i * 4 + c] / 32767) * REACH;
    wide.set([bones[i * 4], bones[i * 4 + 1]], i * 4);
    much.set([bones[i * 4 + 2], bones[i * 4 + 3]], i * 4);
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(d.uv), 2, true));
  g.setAttribute(
    'color',
    new THREE.BufferAttribute(
      Float32Array.from(d.light, (x, i) => (i % 4 === 3 ? 1 : (x / 255) ** 2.2)),
      4
    )
  );
  g.setAttribute('skinIndex', new THREE.BufferAttribute(wide, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(much, 4, true));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(d.index), 1));
  const map = new THREE.Texture(bitmap);
  map.flipY = false;
  map.colorSpace = THREE.SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.needsUpdate = true;
  let tucked = null;
  return {
    d,
    geometry: g,
    map,
    /** the same mesh with the hair under the cap */ get tucked() {
      if (!tucked) {
        tucked = new THREE.BufferGeometry();
        for (const [k, a] of Object.entries(g.attributes)) tucked.setAttribute(k, a);
        tucked.setIndex(g.index);
        const p = crown(d).position,
          to = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) to[i * 3 + c] = (p[i * 4 + c] / 32767) * REACH;
        tucked.setAttribute('position', new THREE.BufferAttribute(to, 3));
      }
      return tucked;
    },
    dispose() {
      g.dispose();
      tucked?.dispose();
      map.dispose();
    }
  };
}
/** cloth: a second unlit material of the world for what the avatar wears, white, with vertex colours. */
export function puppet(THREE, look, material, cloth = null) {
  material.map = look.map;
  material.vertexColors = true;
  if (look.d.cut) material.alphaTest = 0.5;
  material.side = THREE.DoubleSide;
  material.needsUpdate = true;
  const object = new THREE.SkinnedMesh(look.geometry, material),
    bones = Array.from({ length: BONES }, () => {
      const b = new THREE.Bone();
      b.matrixAutoUpdate = false;
      object.add(b);
      return b;
    }),
    M = new Float32Array(16 * BONES);
  object.bind(
    new THREE.Skeleton(
      bones,
      bones.map(() => new THREE.Matrix4())
    ),
    new THREE.Matrix4()
  );
  object.frustumCulled = false;
  let on = [],
    key = '',
    flat = false;
  const off = () => {
    for (const m of on) {
      m.removeFromParent();
      m.geometry.dispose();
    }
    on = [];
    flat = false;
    object.geometry = look.geometry;
  };
  return {
    object,
    materials: cloth ? [material, cloth] : [material],
    /** The mesh without anything in the hands, and its corners as in the file. */
    get shape() {
      return flat
        ? { geometry: look.tucked, position: crown(look.d).position }
        : { geometry: look.geometry, position: look.d.position };
    },
    /** Puts on a cap (a code of worn.js or null) and described things, instead of what was on before. */
    wear(cap, things = []) {
      const next = [cap, ...things].join('+');
      if (!cloth || next === key) return;
      key = next;
      off();
      for (const p of wornOf(look.d, cap, things, true)) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(p.tri, 3));
        g.setAttribute('color', new THREE.BufferAttribute(p.shade, 3));
        const m = new THREE.Mesh(g, cloth);
        m.frustumCulled = false;
        bones[p.joint].add(m);
        on.push(m);
      }
      flat = flattens(look.d, cap, things);
      if (flat) object.geometry = look.tucked;
    },
    pose(js) {
      matrices(look.d, js, M);
      bones.forEach((b, i) => {
        b.matrix.fromArray(M, i * 16);
        b.matrixWorldNeedsUpdate = true;
      });
    },
    dispose() {
      off();
      object.skeleton.dispose();
      material.dispose();
      cloth?.dispose();
    }
  };
}
/** Matrices for the shader in overlay.js, column-major, one after the other. */
export function matrices(d, js, out = new Float32Array(16 * BONES)) {
  posture(d, js).forEach(([x, y, z, a, b], i) => {
    const c = Math.cos(a),
      s = Math.sin(a),
      e = Math.cos(b),
      f = Math.sin(b),
      r = turned(a, b, d.at[i]);
    out.set([e, c * f, s * f, 0, -f, c * e, s * e, 0, 0, -s, c, 0, x - r[0], y - r[1], z - r[2], 1], i * 16);
  });
  for (const [side, j, f] of [
    ['left', 3, 7],
    ['right', 6, 9]
  ]) {
    const arm = js[j][6] && armOf(d, side),
      c = arm && crook(arm, js[j][6]),
      A = out.subarray(j * 16, j * 16 + 16),
      o = d.at[j],
      a3 = [A[0], A[1], A[2], A[4], A[5], A[6], A[8], A[9], A[10]];
    for (const k of [0, 1]) {
      if (!c) {
        out.set(A, (f + k) * 16);
        continue;
      }
      const [R, s] = c[k],
        m = mul3(a3, R),
        q = on3(R, o),
        t = on3(
          a3,
          o.map((v, i) => v + s[i] - q[i])
        );
      out.set(
        [m[0], m[1], m[2], 0, m[3], m[4], m[5], 0, m[6], m[7], m[8], 0, t[0] + A[12], t[1] + A[13], t[2] + A[14], 1],
        (f + k) * 16
      );
    }
  }
  return out;
}
export const standing = () => joints();

/** Keeps the avatars of the people around, loads what is missing through the travel window and forgets what nobody wears any more. */
export class Rack {
  constructor(link) {
    this.link = link;
    this.all = new Map();
    this.show = new Set();
    this.next = 0;
  }
  /** Who is drawn with their avatar right now: the nearest ones. Everyone else keeps the simple figure, so that a crowd stays fast. */
  choose(people, far, now) {
    if (now < this.next) return;
    this.next = now + 400;
    this.show = new Set(
      people
        .filter((q) => q.body && far(q) < MOST.far)
        .sort((a, b) => far(a) - far(b))
        .slice(0, MOST.near)
    );
    const used = new Set([...this.show].map((q) => q.body.id));
    for (const [id, x] of this.all)
      if (used.has(id)) x.at = now;
      else if (now - x.at > 30000 && x.state !== 'wait') {
        x.bitmap?.close();
        x.soul?.bitmap.close();
        x.gone = true;
        this.all.delete(id);
      }
  }
  /** { d, bitmap } as soon as it is there, null before. */
  of(q) {
    if (!q.body || !this.show.has(q)) return null;
    const id = q.body.id;
    let x = this.all.get(id);
    if (x?.state === 'failed' && performance.now() - x.since > x.rest) x = null;
    if (x) return x.state === 'here' ? x : null;
    this.all.set(id, (x = { state: 'wait', at: performance.now(), since: performance.now() }));
    this.link
      .ask('avatar', { id })
      .then(async (r) => {
        if (!r?.bytes) throw new Error(r?.error ?? 'missing');
        const d = readAvatar(r.bytes);
        x.d = d;
        x.alive = !!r.alive;
        x.bitmap = await createImageBitmap(new Blob([d.picture], { type: d.type }), {
          premultiplyAlpha: 'none',
          colorSpaceConversion: 'none'
        });
        x.state = 'here';
      })
      .catch((e) => {
        const early = e.message === 'not_there';
        /* the world is still arriving: ask again soon */ Object.assign(x, {
          state: 'failed',
          since: performance.now(),
          rest: early ? 700 : 20000
        });
        if (!early) console.warn('[web3d]', e.message);
      });
    return null;
  }
  /** The living version of an avatar that has one, see life.js: { life, bitmap, moves, who }, or null while it loads and if it does not come. */
  life(q, x) {
    if (!x.alive) return null;
    if (x.soul !== undefined) return x.soul;
    x.soul = null;
    this.link
      .ask('life', { id: q.body.id })
      .then(async (r) => {
        if (!r?.life || !r.moves || !r.who) throw new Error(r?.error ?? 'missing');
        const kit = await import('./life.js'),
          { readLife, picturesOf } = kit,
          life = readLife(r.life),
          { map } = await picturesOf(life);
        if (x.gone) return map.close();
        x.soul = { life, bitmap: map, moves: r.moves, who: r.who, kit };
      })
      .catch((e) => console.warn('[web3d] life:', e.message));
    return null;
  }
  dispose() {
    for (const x of this.all.values()) {
      x.bitmap?.close();
      x.soul?.bitmap.close();
      x.gone = true;
    }
    this.all.clear();
  }
}
