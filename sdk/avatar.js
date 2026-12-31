// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// Avatars that people bring along: a VRM file turned into one small file that every world can draw, with or without Three.js.
// The conversion happens in the browser of whoever uploads it (public/bake.js). What travels is checked here, byte by byte,
// and contains nothing but a mesh, seven joints and one picture: no scripts, no links, no shaders.
//
// Layout, little endian: "W3AV", length of the JSON header, header (padded to 4), then for all n corners position (int16 x4),
// texture (uint16 x2), joints and weights (uint8 x4), light (uint8 x4), then t triangles (uint16 x3, padded to 4), then the picture.
import { joints } from './models.js';

export const MOST = { bytes: 1000000, corners: 30000, triangles: 20000, picture: 1024, near: 12, far: 45 };
/** The joints in the order in which joints() in models.js names them. L is the left side of the figure, +x. */
export const JOINTS = ['trunk', 'thighL', 'shinL', 'armL', 'thighR', 'shinR', 'armR'];
/** Optional points of the standing figure, in metres. Nothing uses them yet: they are there so that a hat or shoes can be put on later. */
export const MARKS = ['head', 'handL', 'handR', 'footL', 'footR'];
const REACH = 2.6,
  HIP = 0.92,
  TYPES = { 'image/webp': 1, 'image/png': 1 };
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

/** For Three.js: a mesh with its skeleton. material is an unlit material of the world, the picture is set here. Several people may share look. */
export function lookFor(THREE, d, bitmap) {
  const g = new THREE.BufferGeometry(),
    n = d.n,
    wide = new Uint8Array(n * 4),
    much = new Uint8Array(n * 4),
    pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) pos[i * 3 + c] = (d.position[i * 4 + c] / 32767) * REACH;
    wide.set([d.skin[i * 4], d.skin[i * 4 + 1]], i * 4);
    much.set([d.skin[i * 4 + 2], d.skin[i * 4 + 3]], i * 4);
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
  return {
    d,
    geometry: g,
    map,
    dispose() {
      g.dispose();
      map.dispose();
    }
  };
}
export function puppet(THREE, look, material) {
  material.map = look.map;
  material.vertexColors = true;
  if (look.d.cut) material.alphaTest = 0.5;
  material.side = THREE.DoubleSide;
  material.needsUpdate = true;
  const object = new THREE.SkinnedMesh(look.geometry, material),
    bones = look.d.at.map(([x, y, z]) => {
      const b = new THREE.Bone();
      b.position.set(x, y, z);
      b.rotation.order = 'XYZ';
      object.add(b);
      return b;
    });
  object.bind(
    new THREE.Skeleton(
      bones,
      look.d.at.map(([x, y, z]) => new THREE.Matrix4().makeTranslation(-x, -y, -z))
    ),
    new THREE.Matrix4()
  );
  object.frustumCulled = false;
  return {
    object,
    pose(js) {
      posture(look.d, js).forEach(([x, y, z, a, b], i) => {
        bones[i].position.set(x, y, z);
        bones[i].rotation.set(a, 0, b);
      });
    },
    dispose() {
      object.skeleton.dispose();
      material.dispose();
    }
  };
}
/** Matrices for the shader in overlay.js, column-major, one after the other. */
export function matrices(d, js, out = new Float32Array(16 * JOINTS.length)) {
  posture(d, js).forEach(([x, y, z, a, b], i) => {
    const c = Math.cos(a),
      s = Math.sin(a),
      e = Math.cos(b),
      f = Math.sin(b),
      r = turned(a, b, d.at[i]);
    out.set([e, c * f, s * f, 0, -f, c * e, s * e, 0, 0, -s, c, 0, x - r[0], y - r[1], z - r[2], 1], i * 16);
  });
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
        x.gone = true;
        this.all.delete(id);
      }
  }
  /** { d, bitmap } as soon as it is there, null before. */
  of(q) {
    if (!q.body || !this.show.has(q)) return null;
    const id = q.body.id;
    let x = this.all.get(id);
    if (x?.state === 'failed' && performance.now() - x.since > 20000) x = null;
    if (x) return x.state === 'here' ? x : null;
    this.all.set(id, (x = { state: 'wait', at: performance.now(), since: performance.now() }));
    this.link
      .ask('avatar', { id })
      .then(async (r) => {
        if (!r?.bytes) throw new Error(r?.error ?? 'missing');
        const d = readAvatar(r.bytes);
        x.d = d;
        x.bitmap = await createImageBitmap(new Blob([d.picture], { type: d.type }), {
          premultiplyAlpha: 'none',
          colorSpaceConversion: 'none'
        });
        x.state = 'here';
      })
      .catch((e) => {
        x.state = 'failed';
        console.warn('[web3d]', e.message);
      });
    return null;
  }
  dispose() {
    for (const x of this.all.values()) {
      x.bitmap?.close();
      x.gone = true;
    }
    this.all.clear();
  }
}
