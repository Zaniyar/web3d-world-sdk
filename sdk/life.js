// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// A figure with a whole skeleton and a face: what avatar.js draws with seven joints, this draws with eighty bones and a mind of its own.
// The travel window hands over three things, see ask('life') in overlay and scene: the body (.w3l), the movements (.w3m), and who it is:
//   { rest, nature: { bold, blink, energy }, habits: [[movement, how often, mood, attention]] }
// Every world that cannot draw it keeps the simpler avatar with the same look.
//
// .w3l, little endian: "W3LV", length of the JSON header, header, then for all n corners position (int16 x4), normal (int8 x3) and kind (0 cloth, 1 skin, 2 loose hair, 3 eye),
// texture (uint16 x2), joints (uint8 x4), weights (uint8 x4), then t triangles (uint16 x3), loose hair last, then the picture and the relief.
import { crown, flattens, REACH, wornOf } from './avatar.js';
import { engine } from './alive.js';
import { strideOf } from './models.js';

const MOST = { corners: 20000, triangles: 30000, bones: 128, picture: 4096 },
  pad = (n) => (n + 3) & ~3,
  no = (why) => {
    throw new Error('life: ' + why);
  };
export function readLife(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes),
    v = new DataView(b.buffer, b.byteOffset, b.length);
  if (b.byteOffset % 4 || b.length < 64 || v.getUint32(0) !== 0x57334c56) no('format');
  const len = v.getUint32(4, true);
  if (len > 40000) no('header');
  const h = JSON.parse(new TextDecoder().decode(b.subarray(8, 8 + len))),
    { n, t, hair, bones, pics } = h;
  if (
    h.v !== 1 ||
    !(n > 2 && n <= MOST.corners) ||
    !(t > 0 && t <= MOST.triangles) ||
    bones.length > MOST.bones ||
    bones.some(([, p], i) => p >= i)
  )
    no('header');
  let o = 8 + len;
  const take = (T, c) => {
      const a = new T(b.buffer, b.byteOffset + o, c);
      o += pad(a.byteLength);
      return a;
    },
    position = take(Int16Array, n * 4),
    normal = take(Int8Array, n * 4),
    uv = take(Uint16Array, n * 2),
    joints = take(Uint8Array, n * 4),
    weights = take(Uint8Array, n * 4),
    index = take(Uint16Array, t * 3);
  for (const i of index) if (i >= n) no('index');
  for (const j of joints) if (j >= bones.length) no('joints');
  const picture = b.subarray(o, o + pics[0]),
    relief = b.subarray(o + pics[0], o + pics[0] + pics[1]);
  const lit = groomed(position, normal, index);
  return { name: h.name, n, t, hair, bones, position, ...lit, uv, joints, weights, picture, relief };
}
/** Strands of loose hair are flat cards facing anywhere. To catch the light like hair, all of them face away from the head. */
function groomed(P, normal, index) {
  const N = normal.slice(),
    I = index.slice(),
    n = N.length / 4;
  let top = -1e9,
    low = 1e9,
    mid = 0,
    c = 0;
  for (let i = 0; i < n; i++)
    if (N[i * 4 + 3] === 3) {
      low = Math.min(low, P[i * 4 + 1]);
      mid += P[i * 4 + 2];
      c++;
    }
  for (let i = 0; i < n; i++) if (N[i * 4 + 3] === 1) top = Math.max(top, P[i * 4 + 1]);
  if (!c) return { normal, index };
  const m = 32767 / REACH,
    z = mid / c - 0.085 * m,
    y = Math.min(top - 0.09 * m, low + 0.03 * m),
    out = (i) => {
      const v = [P[i * 4], P[i * 4 + 1] - Math.min(y, P[i * 4 + 1]), P[i * 4 + 2] - z],
        l = Math.hypot(...v) || 1;
      return v.map((x) => x / l);
    };
  for (let i = 0; i < n; i++)
    if (N[i * 4 + 3] === 2) {
      const o = out(i),
        own = [0, 1, 2].map((k) => N[i * 4 + k] / 127),
        s = own[0] * o[0] + own[1] * o[1] + own[2] * o[2] < 0 ? -0.5 : 0.5,
        v = o.map((x, k) => x + own[k] * s),
        l = Math.hypot(...v) || 1;
      for (let k = 0; k < 3; k++) N[i * 4 + k] = (v[k] / l) * 127;
    }
  for (let i = 0; i < I.length; i += 3)
    if (N[I[i] * 4 + 3] === 2) {
      const [a, b, d] = [0, 1, 2].map((k) => I[i + k] * 4),
        e = [0, 1, 2].map((k) => P[b + k] - P[a + k]),
        f = [0, 1, 2].map((k) => P[d + k] - P[a + k]),
        o = out(I[i]);
      if (
        (e[1] * f[2] - e[2] * f[1]) * o[0] + (e[2] * f[0] - e[0] * f[2]) * o[1] + (e[0] * f[1] - e[1] * f[0]) * o[2] <
        0
      ) {
        const k = I[i + 1];
        I[i + 1] = I[i + 2];
        I[i + 2] = k;
      }
    }
  return { normal: N, index: I };
}
/** The pictures of a body, decoded once: { map, relief } */
export async function picturesOf(life, relief = false) {
  const open = (p) =>
    createImageBitmap(new Blob([p], { type: 'image/webp' }), {
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none'
    });
  const [map, bump] = await Promise.all([open(life.picture), relief ? open(life.relief) : null]);
  return { map, relief: bump };
}
/** A movement that repeats ends exactly where it began: what is missing is spread over the last m keys. */
function close(v, size, c, m) {
  const e = (c - 1) * size;
  let sign = 1;
  if (size === 4) {
    let d = 0;
    for (let j = 0; j < 4; j++) d += v[j] * v[e + j];
    if (d < 0) sign = -1;
  }
  const miss = Array.from({ length: size }, (_, j) => sign * v[j] - v[e + j]);
  for (let i = c - m; i < c; i++) {
    const x = (i - (c - 1 - m)) / m,
      w = x * x * (3 - 2 * x),
      o = i * size;
    let same = 1,
      l = 0;
    if (size === 4) {
      let d = 0;
      for (let j = 0; j < 4; j++) d += v[o + j] * v[e + j];
      if (d < 0) same = -1;
    }
    for (let j = 0; j < size; j++) {
      v[o + j] += same * miss[j] * w;
      l += v[o + j] ** 2;
    }
    if (size === 4) {
      l = Math.sqrt(l);
      for (let j = 0; j < 4; j++) v[o + j] /= l;
    }
  }
}
/** Movements as clips for Three.js. pace: how many metres a second the walking ones cover. */
export function readMoves(THREE, bytes) {
  const buf = bytes instanceof Uint8Array ? bytes.slice().buffer : bytes,
    n = new DataView(buf).getUint32(0, true),
    head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))),
    D = new Int16Array(buf, 4 + n),
    pace = {};
  const clips = head.map(
    (h) =>
      new THREE.AnimationClip(
        h.name,
        h.d,
        h.tr.map(([b, k, o, c]) => {
          const size = k ? 3 : 4,
            v = Float32Array.from(D.subarray(o, o + c * size), (x) => x / (k ? 100 : 32767)),
            times = c === 1 ? [0] : Float32Array.from({ length: c }, (_, i) => Math.min(h.d, (i * h.d) / (h.n - 1))),
            bone = b ? b.slice(1) : 'Root';
          if (!b && k && /walk|run/.test(h.name)) {
            const z = v[v.length - 1];
            pace[h.name] = z / 100 / h.d;
            for (let i = 0; i < c; i++) v[i * 3 + 2] -= (z * i) / (c - 1);
          } // they stay on the spot, the world moves them
          if (c > 3 && /^(walk|run|idle|wait)$/.test(h.name))
            close(v, size, c, Math.max(2, Math.min(c - 1, Math.round((1.5 * (c - 1)) / h.d))));
          return k
            ? new THREE.VectorKeyframeTrack(bone + '.position', times, v)
            : new THREE.QuaternionKeyframeTrack(bone + '.quaternion', times, v);
        })
      )
  );
  return { clips, pace };
}
/** What several people with the same body share. */
export function bodyOf(THREE, life, bitmap) {
  const { n } = life,
    g = new THREE.BufferGeometry(),
    P = new Float32Array(n * 3),
    N = new Float32Array(n * 3),
    C = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const kind = life.normal[i * 4 + 3],
      up = life.normal[i * 4 + 1] / 127,
      front = life.normal[i * 4 + 2] / 127;
    for (let k = 0; k < 3; k++) {
      P[i * 3 + k] = (life.position[i * 4 + k] / 32767) * REACH;
      N[i * 3 + k] = life.normal[i * 4 + k] / 127;
      C[i * 3 + k] =
        Math.min(
          1,
          kind === 3 ? 0.95 : kind === 1 ? 0.93 + 0.06 * up + 0.02 * front : 0.84 + 0.14 * up + 0.05 * front
        ) ** 2.2;
    }
  }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(life.uv), 2, true));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(life.joints), 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(life.weights), 4, true));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(life.index), 1));
  const map = new THREE.Texture(bitmap);
  map.flipY = false;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.needsUpdate = true;
  let tucked = null;
  const body = {
    life,
    geometry: g,
    map,
    /** hair pressed flat under a cap, as in avatar.js */ tuck(d) {
      const c = crown(shell(d));
      if (!c) return g;
      if (!tucked) {
        tucked = g.clone();
        const to = tucked.attributes.position.array;
        for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) to[i * 3 + k] = (c.position[i * 4 + k] / 32767) * REACH;
      }
      return tucked;
    },
    dispose() {
      g.dispose();
      tucked?.dispose();
      map.dispose();
    }
  };
  const head = life.bones.findIndex((b) => b[0] === 'Head'),
    held = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    let w = 0;
    for (let k = 0; k < 4; k++)
      if (life.joints[i * 4 + k] === head || life.bones[life.joints[i * 4 + k]][1] === head)
        w += life.weights[i * 4 + k];
    held.set(w > 90 ? [0, 0, 255, 0] : [1, 1, 255, 0], i * 4);
  }
  let own = null;
  const shell = (d) =>
    (own ??= { n, position: life.position, skin: held, at: d.at, tall: d.tall, marks: { head: d.marks.head } });
  return body;
}
/** A skeleton in its first pose: { root, bones: { Head, LThigh, … }, skeleton } */
export function frameOf(THREE, life) {
  const root = new THREE.Group(),
    inner = new THREE.Group(),
    list = [],
    named = {};
  inner.scale.setScalar(0.01);
  root.add(inner);
  for (const [name, parent, p, q] of life.bones) {
    const b = new THREE.Bone();
    b.name = name;
    b.position.fromArray(p);
    b.quaternion.fromArray(q);
    (parent < 0 ? inner : list[parent]).add(b);
    list.push(b);
    named[name.replace(/_/g, '')] = b;
  }
  root.updateMatrixWorld(true);
  return {
    root,
    bones: named,
    skeleton: new THREE.Skeleton(
      list,
      list.map((b) => b.matrixWorld.clone().invert())
    )
  };
}

const pickFrom = (list, k) => {
    let sum = 0;
    for (const h of list) sum += h[1];
    let r = k * sum;
    for (const h of list) if ((r -= h[1]) <= 0) return h;
    return list[0];
  },
  dice = (...a) => {
    let h = 2166136261;
    for (const c of a.join('/')) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    h ^= h >>> 15;
    h = Math.imul(h, 2246822507);
    h ^= h >>> 13;
    return (h >>> 0) / 4294967296;
  };
const SLOT = 9; // seconds
/** What someone does while nothing else is going on. The same for everyone who watches: it follows from who they are and the shared clock. */
export function habit(who, id, time) {
  const i = Math.floor(time / SLOT + dice(id)),
    at = ((time / SLOT + dice(id)) % 1) * SLOT;
  return dice(id, i, 'a') > 0.25 + 0.5 * who.nature.energy
    ? null
    : { no: i, at: at - dice(id, i, 'b') * 2, what: pickFrom(who.habits, dice(id, i, 'c')) };
}

/** Someone who lives. Same handling as puppet() in avatar.js, and tick() once per frame.
 *  @param body from bodyOf(), moves from readMoves(), who: see above, d: the simpler avatar of the same person, for what they wear and hold */
export function being(THREE, { body, moves, who, d, material = null, cloth = null }) {
  const Alive = engine(THREE),
    { root, bones, skeleton } = frameOf(THREE, body.life),
    me = new Alive(root, moves.clips, bones);
  me.rest = me.mood = who.rest;
  me.nature = who.nature;
  me.pace = moves.pace;
  if (material) {
    material.map = body.map;
    material.vertexColors = true;
    material.alphaTest = 0.45;
    material.side = THREE.DoubleSide;
    material.needsUpdate = true;
  }
  const object = new THREE.SkinnedMesh(body.geometry, material ?? undefined);
  object.bind(skeleton, new THREE.Matrix4());
  object.frustumCulled = false;
  root.add(object);
  let on = [],
    key = '',
    still = 9,
    wave = false,
    hit = 0,
    slap = 0,
    seen = null,
    air = 0,
    late = 0,
    steps = 0;
  const off = () => {
      for (const m of on) {
        m.removeFromParent();
        m.geometry.dispose();
      }
      on = [];
    },
    eye = new THREE.Vector3(),
    to = new THREE.Vector3(),
    M = new THREE.Matrix4();
  const spot = (p) => {
    if (p.hangs) return 'Spine2';
    /* it lies on the chest, the head turns without it */ let y = 0;
    for (let i = 1; i < p.tri.length; i += 3) y += p.tri[i];
    y /= p.tri.length / 3;
    return p.joint === 2
      ? 'LCalf'
      : p.joint === 5
        ? 'RCalf'
        : y > d.marks.head[1] - 0.03
          ? 'Head'
          : y > d.at[3][1] + 0.01
            ? 'Neck'
            : y > d.at[1][1] + 0.18
              ? 'Spine2'
              : 'Pelvis';
  };
  return {
    object: root,
    mesh: object,
    me,
    skeleton,
    materials: [material, cloth].filter(Boolean),
    wear(cap, things = []) {
      const next = [cap, ...things].join('+');
      if (!cloth || next === key) return;
      key = next;
      off();
      for (const p of wornOf(d, cap, things, true)) {
        const g = new THREE.BufferGeometry(),
          b = bones[spot(p)];
        g.setAttribute('position', new THREE.BufferAttribute(p.tri, 3));
        g.setAttribute('color', new THREE.BufferAttribute(p.shade, 3));
        const m = new THREE.Mesh(g, cloth);
        m.frustumCulled = false;
        m.matrixAutoUpdate = false;
        m.matrix.copy(skeleton.boneInverses[skeleton.bones.indexOf(b)]);
        b.add(m);
        on.push(m);
      }
      object.geometry = flattens(d, cap, things) ? body.tuck(d) : body.geometry;
    },
    /** s: { id, time (shared, seconds), js, walk, pace, back, spin, sit, wave, slap, hit, up, low, hands: ['left'], talk, quiet, unit }. look: where the eyes should go, in the world. */
    tick(dt, s, look) {
      late += dt;
      if (s.skip && late < 0.066) return;
      dt = late;
      late = 0;
      const walking = !s.sit && s.pace > 0.25 && s.walk > 0.1,
        turning =
          (steps = !s.sit && !walking && Math.abs(s.spin ?? 0) > 1.2 ? 0.3 : steps - dt) > 0 &&
          !walking /* small steps on the spot carry a turn */,
        pace = walking ? (s.pace > 2.4 ? 'run' : 'walk') : turning ? 'walk' : null,
        both = s.hands?.length > 0;
      me.unit = s.unit ?? 1;
      if (look) me.look.copy(look);
      if ((pace ?? 'idle') !== me.base) me.walk(pace);
      if (pace) {
        let long = 1;
        for (const n of ['walk', 'run']) {
          const { a } = me.act[n],
            secs = a.getClip().duration,
            v = Math.max(0.4, s.pace),
            far = strideOf(v);
          a.timeScale =
            (s.back ? -1 : 1) * (turning ? 1.1 : (secs * v) / far) /* as many steps as people take at that pace */;
          if (n === pace && !turning)
            long = Math.max(0.75, Math.min(n === 'run' ? 1.2 : 1.45, far / (me.pace[n] * secs)));
        }
        me.long += (long - me.long) * (1 - Math.exp(-dt * 6));
      }
      const busy = s.sit || walking || turning || s.low > 0.02 || s.up > 0.02 || s.slap > 0;
      still = busy || s.wave ? 0 : still + dt;
      if (busy && me.gest && me.gest.n !== 'bye') me.gest.d = Math.min(me.gest.d, me.gest.t + 0.4);
      if (s.wave && !wave) {
        me.feel(who.nature.bold < 0.4 ? 'bashful' : 'happy', 2.6);
        if (!s.sit && !both && !walking) me.play('bye', { att: 0.95, secs: 2.9, fade: 0.22 });
      }
      wave = s.wave;
      if (s.slap > 0 && !slap) me.feel('angry', 0.9);
      slap = s.slap;
      if (Math.abs(s.hit) > 0.02 && !hit) {
        me.poke(1, -0.6);
        setTimeout(() => me.feel('annoyed', 2.2), 500);
      }
      hit = Math.abs(s.hit) > 0.02;
      if (s.up > 0.1 && !air) me.feel('happy', 1.3);
      air = s.up > 0.1;
      if (s.talk) {
        me.chat = (me.chat ?? 0) - dt;
        if (me.chat <= 0) {
          const k = 'aeioulm';
          me.chat = 0.07 + Math.random() * 0.09;
          me.say(k[Math.floor(Math.random() * k.length)], 0.4 + Math.random() * 0.6);
        }
        if (still > 1 && !both && !me.gest)
          me.play('talk', { att: 0.85, secs: 5, from: Math.random() * 5, mood: who.rest });
      } else if (me.talk) {
        me.say(null);
        if (me.gest?.n === 'talk') me.gest.d = Math.min(me.gest.d, me.gest.t + 0.5);
      } else if (!s.quiet && still > 4 && !both && !me.gest && s.time) {
        const h = habit(who, s.id, s.time);
        if (h && h.no !== seen && h.at > 0 && h.at < 1.2) {
          seen = h.no;
          const [n, , mood, att] = h.what;
          if (n === 'wink') {
            me.feel('cheeky', 1.6);
            me.wink();
          } else if (me.act[n]) {
            me.play(n, { mood, att, secs: n === 'dance' ? 7 : 6.5 });
            if (mood === 'laugh') me.laughT = 1;
          }
        }
      }
      const hail = s.wave && (s.sit || both || walking),
        H = (x) => (s.hands?.includes(x) ? 1 : 0);
      me.from = {
        js: s.js,
        sit: s.sit,
        up: s.up,
        low: s.low,
        arms: { L: s.sit || H('left') ? 1 : 0, R: s.sit || hail || s.slap > 0 || H('right') ? 1 : 0 },
        fists: {
          L: H('left') || (s.sit && s.sit !== 'seat') ? 1 : 0,
          R: H('right') || (s.sit && s.sit !== 'seat' && !hail) ? 1 : 0
        }
      };
      me.update(dt);
    },
    /** The bone that carries a piece from wornOf(). */
    boneOf: (p) => skeleton.bones.indexOf(bones[spot(p)]),
    /** Bone matrices in the space of the figure, for renderers with a shader of their own: 16 numbers each. */
    write(out) {
      const inv = M.copy(root.matrixWorld).invert(),
        t = new THREE.Matrix4();
      skeleton.bones.forEach((b, i) => {
        t.multiplyMatrices(inv, b.matrixWorld)
          .multiply(skeleton.boneInverses[i])
          .toArray(out, i * 16);
      });
      return out;
    },
    /** A thing that gripAt() placed for the simpler avatar moves to where the fist really is. */
    grip(m, side) {
      if (!side) return m;
      const p = me.fist(side === 'left' ? 'L' : 'R', to);
      return [...m.slice(0, 12), p.x, p.y, p.z, 1];
    },
    eyes: () => bones.Head.getWorldPosition(eye),
    dispose() {
      off();
      skeleton.dispose();
      me.mix.stopAllAction();
      me.mix.uncacheRoot(root);
      material?.dispose();
      cloth?.dispose();
    }
  };
}
