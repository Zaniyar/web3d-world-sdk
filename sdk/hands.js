// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// Things in the hand. The thing describes itself: where to grip it, which way up, how the arm holds it, when it is out and what
// happens if there is no hand for it. The avatar only brings its body. So one umbrella fits every figure, and one figure every umbrella.
//     const hands = createHands(link, { items: [UMBRELLA], now: () => ({ rain: raining }), can: () => !driving });
// Everyone in this world then holds one while it rains, in the hand that is free, and puts it away to drive. Whoever does not
// want it presses U. It is lent by the world: it stays here when people leave, and nothing about it is kept anywhere.
//
// The description is plain data, no code. It can sit in the glTF file itself, as extras of a node: { "web3d_held": { … } }.
//   v        1
//   id       a short name, lower case
//   name     { en, de, … } for the button
//   hands    the hands it may go into, the preferred one first: ['left', 'right']. Waving and slapping use the right one.
//   grip     { at, up, front } in the space of the model, in metres: the middle of the closed fist, the direction in which the thumb
//            points along the handle, and the side that faces forward. The same idea as gripSpace in WebXR, where the thumb points to -z.
//   pose     'up' (elbow bent, the thing stands over the fist), 'front' (held out, such as a lantern) or 'down' (the arm hangs, such as a bag)
//   over     optional, metres from the grip to the lowest wide part: that part has to stay above the head, so the thing grows with tall people
//   height   metres from the grip to its top, so that the name tag moves out of the way
//   when     optional, a word: it is only out while the world says so in now(), such as 'rain'
//   rest     what needs the hands more: 'car', 'bike', 'horse', 'seat'. It is put away meanwhile.
//   without  'float' (it hovers next to people who have no arm for it) or 'away' (they do not get one)
//   shape    optional, a shape the SDK draws by itself: 'umbrella'
import { joints } from './models.js';
import { posture, turned } from './avatar.js';
import { solid } from './solid.js';

const POSES = { up: [-0.2, 0.02, 1.55], front: [-0.35, 0.05, 1.1], down: [0, 0.12, 0] },
  SIDES = ['left', 'right'],
  RESTS = ['car', 'bike', 'horse', 'seat'],
  KEYS = ['v', 'id', 'name', 'hands', 'grip', 'pose', 'over', 'height', 'when', 'rest', 'without', 'shape'];
const STEPS = 6,
  RAISE = 0.35,
  OPEN = 0.4,
  PUT = 0.45,
  TALL = 1.77,
  clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
  soft = (x) => {
    const k = clamp(x, 0, 1);
    return k * k * (3 - 2 * k);
  },
  mix = (a, b, k) => a + (b - a) * k;
const vec = (v, most) =>
    Array.isArray(v) && v.length === 3 && v.every((x) => Number.isFinite(x) && Math.abs(x) <= most),
  unit = (v) => {
    const l = Math.hypot(...v);
    return l > 1e-6 ? v.map((x) => x / l) : null;
  },
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const word = (s) => typeof s === 'string' && /^[a-z][a-z0-9-]{0,31}$/.test(s),
  list = (a, of) => Array.isArray(a) && new Set(a).size === a.length && a.every((x) => of.includes(x));

/** Checks a description and fills in what may be left out. null if anything is not as described above. */
export function readHeld(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d) || d.v !== 1 || Object.keys(d).some((k) => !KEYS.includes(k)))
    return null;
  const {
    id,
    name = {},
    hands = ['right', 'left'],
    grip = {},
    pose = 'front',
    over = 0,
    height = 0.3,
    when = null,
    rest = ['car', 'bike', 'horse'],
    without = 'away',
    shape = null
  } = d;
  if (
    !word(id) ||
    !name ||
    typeof name !== 'object' ||
    Object.keys(name).length > 40 ||
    !Object.values(name).every((s) => typeof s === 'string' && s.length <= 40) ||
    !list(hands, SIDES) ||
    !hands.length ||
    !Object.hasOwn(POSES, pose) ||
    !list(rest, RESTS)
  )
    return null;
  if (
    !grip ||
    typeof grip !== 'object' ||
    !Number.isFinite(over) ||
    over < 0 ||
    over > 3 ||
    !Number.isFinite(height) ||
    height < 0 ||
    height > 3 ||
    (when !== null && !word(when)) ||
    !['float', 'away'].includes(without) ||
    (shape !== null && !Object.hasOwn(SHAPES, shape))
  )
    return null;
  const { at = [0, 0, 0], up = [0, 1, 0], front = [0, 0, 1] } = grip;
  if (!vec(at, 10) || !vec(up, 10) || !vec(front, 10)) return null;
  const y = unit(up),
    f = unit(front),
    z = y && f && unit(f.map((v, i) => v - dot(f, y) * y[i]));
  if (!z) return null; // front may be a little off, but not along up
  return {
    v: 1,
    id,
    name: { ...name },
    hands: [...hands],
    grip: { at: [...at], up: y, front: z },
    pose,
    over,
    height,
    when,
    rest: [...rest],
    without,
    shape
  };
}
/** The description inside a loaded glTF model (Three.js puts extras into userData), or null. */
export function heldIn(object) {
  let found = null;
  object?.traverse?.((o) => {
    found ??= readHeld(o.userData?.web3d_held);
  });
  return found;
}

// ---- The umbrella. Grip at the origin, y up. open: 0 shut, 1 open.
function umbrella(open) {
  const N = 8,
    M = 4,
    K = 6,
    top = 1.02,
    cover = [[], []],
    stick = [[], []],
    put = (to, p, c) => {
      to[0].push(...p);
      to[1].push(c, c, c);
    };
  const at = (u, q) => {
    const a = u * 2 * Math.PI,
      v = Math.abs(((((u * N) % 1) + 1) % 1) - 0.5) * 2,
      dip = 1 - v * v,
      wide = ((0.58 * Math.sin(q * 1.12)) / Math.sin(1.12)) * (1 - 0.055 * dip * q),
      low = (0.27 * (1 - Math.cos(q * 1.12))) / (1 - Math.cos(1.12)) - 0.035 * dip * q * q,
      r = mix((0.012 + 0.034 * Math.sin(q * 2.6)) * (1 - 0.35 * dip), wide, open);
    return [Math.sin(a) * r, top - mix(q * 0.6, low, open), Math.cos(a) * r];
  };
  for (let i = 0; i < N * M; i++)
    for (let k = 0; k < K; k++) {
      const [a, b, c, d] = [
          at(i / N / M, k / K),
          at((i + 1) / N / M, k / K),
          at((i + 1) / N / M, (k + 1) / K),
          at(i / N / M, (k + 1) / K)
        ],
        n = unit(
          cross(
            d.map((v, j) => v - b[j]),
            c.map((v, j) => v - a[j])
          )
        ) ?? [0, 1, 0],
        l = clamp(0.7 + 0.26 * Math.abs(n[1]) + 0.1 * n[2] - (Math.floor(i / M) % 2 ? 0.07 : 0), 0.4, 1),
        e = 0.36 + (0.1 * k) / K;
      for (const p of [a, d, c, a, c, b]) put(cover, p, l);
      for (const p of [a, c, d, a, b, c]) put(cover, [p[0] * 0.99, p[1] - 0.004, p[2] * 0.99], e);
    }
  const tube = (points, r, c, n = 7) => {
    for (let i = 0; i < points.length - 1; i++) {
      const p = points[i],
        q = points[i + 1],
        u = unit(q.map((v, j) => v - p[j])),
        s = unit(cross(u, Math.abs(u[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1])),
        t = cross(u, s),
        on = (o, k) => {
          const a = (k / n) * 2 * Math.PI;
          return o.map((v, j) => v + r * (s[j] * Math.cos(a) + t[j] * Math.sin(a)));
        };
      for (let k = 0; k < n; k++)
        for (const x of [on(p, k), on(q, k + 1), on(p, k + 1), on(p, k), on(q, k), on(q, k + 1)])
          put(stick, x, c * (0.8 + 0.25 * Math.cos((k / n) * 2 * Math.PI)));
    }
  };
  tube(
    [
      [0, -0.1, 0],
      [0, top + 0.055, 0]
    ],
    0.0085,
    0.75
  );
  tube(
    [
      [0, 0.07, 0],
      [0, -0.09, 0],
      ...Array.from({ length: 7 }, (_, i) => {
        const a = ((i + 1) / 7) * Math.PI;
        return [0, -0.09 - Math.sin(a) * 0.045, 0.045 - Math.cos(a) * 0.045];
      })
    ],
    0.015,
    0.34
  ); // shaft and crook
  if (open > 0.3)
    for (let i = 0; i < N; i++) {
      const p = at(i / N, 0.62),
        y = mix(0.35, top - 0.3, open);
      tube(
        [
          [0, y, 0],
          [p[0] * 0.985, p[1] - 0.008, p[2] * 0.985]
        ],
        0.0035,
        0.55,
        3
      );
    }
  const pack = ([t, s]) => ({ tri: new Float32Array(t), shade: new Float32Array(s) });
  return { cover: pack(cover), stick: pack(stick) };
}
const SHAPES = { umbrella: { make: umbrella, colors: { stick: () => [0.2, 0.2, 0.22] } } },
  made = new Map();
/** What the SDK draws by itself: parts with triangles, light and colour. The cover takes the colour people have in their passport. */
export function shapeOf(held, open, hue, lin = false) {
  if (held.parts) return [{ part: 'own', d: solid(held.parts, { lin }), rgb: [1, 1, 1] }];
  const s = SHAPES[held.shape];
  if (!s) return [];
  const n = Math.round(clamp(open, 0, 1) * STEPS),
    key = held.shape + n;
  let m = made.get(key);
  if (!m) made.set(key, (m = s.make(n / STEPS)));
  return Object.entries(m).map(([part, d]) => ({ part, d, rgb: s.colors[part]?.() ?? tint(hue) }));
}
const tint = (h) => {
  const f = (n) => {
    const k = (n + (h % 360) / 30) % 12;
    return 0.56 - 0.62 * 0.44 * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0), f(8), f(4)];
};
/** An umbrella, lent while it rains. Also the example for descriptions of your own. */
export const UMBRELLA = readHeld({
  v: 1,
  id: 'umbrella',
  name: { en: 'Umbrella', de: 'Regenschirm', ku: 'Sîwan' },
  hands: ['left', 'right'],
  grip: { at: [0, 0, 0], up: [0, 1, 0], front: [0, 0, 1] },
  pose: 'up',
  over: 0.75,
  height: 1.08,
  when: 'rain',
  rest: ['car', 'bike', 'horse'],
  without: 'float',
  shape: 'umbrella'
});

// ---- The body. Our figures have no elbow, so the lower half of the arm is bent here, in the mesh. The same works for avatars people brought along.
const KIT = { hand: [0, -0.655, 0.04], elbow: [0, -0.3, 0], tall: TALL },
  arms = new WeakMap();
/** An arm hanging from its shoulder: where the elbow and the middle of the fist are, from the shoulder in metres. null: this avatar has none to hold with. */
export function armOf(d, side) {
  if (!d) return KIT;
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
    if (w > 128) own.push([0, 1, 2].map((c) => (d.position[i * 4 + c] / 32767) * 2.6 - o[c]));
  }
  if (own.length < 12) return null;
  const low = Math.min(...own.map((p) => p[1])),
    len = -low;
  if (len < 0.18 * d.tall || Math.max(...own.map((p) => Math.abs(p[0]))) > len) return null; // a stump, or it does not hang
  const mark = d.marks[side === 'left' ? 'handL' : 'handR'],
    w = mark && mark.map((v, i) => v - o[i]);
  let hand;
  if (w && w[1] < -0.3 * len) {
    const u = unit(w);
    hand = w.map((v, i) => v + u[i] * 0.045 * d.tall);
    if (hand[1] < low) hand = null;
  } // the mark is the wrist, the fist sits a little further on
  if (!hand) {
    const tip = own.filter((p) => p[1] < low * 0.8),
      mid = (c) => tip.reduce((s, p) => s + p[c], 0) / tip.length;
    hand = [mid(0), low * 0.88, mid(2)];
  }
  return (a[side] = { hand, elbow: hand.map((v) => v * 0.46), tall: d.tall });
}
/** Bends a point of the arm at the elbow, by so much. */
function folded([x, y, z], arm, by) {
  const [, ey, ez] = arm.elbow,
    r = -arm.hand[1] * 0.11,
    a = -by * soft((ey + r - y) / (2 * r)),
    c = Math.cos(a),
    s = Math.sin(a),
    v = y - ey,
    w = z - ez;
  return [x, ey + v * c - w * s, ez + v * s + w * c];
}
const bends = new WeakMap(),
  kept = (key, step, make) => {
    let m = bends.get(key);
    if (!m) bends.set(key, (m = []));
    return (m[step] ??= make());
  };
const stepOf = (h) => Math.round(h.up * STEPS),
  angle = (h, step = stepOf(h)) => (POSES[h.held.pose][2] * step) / STEPS;
/** The arm of our own figure, bent for what it holds. d: { tri, shade } as in models.js and figure.js */
export function bentArm(d, h) {
  const n = stepOf(h);
  if (!n || !POSES[h.held.pose][2]) return d;
  return kept(d.tri, h.held.pose + n, () => {
    const tri = new Float32Array(d.tri.length);
    for (let i = 0; i < tri.length; i += 3) tri.set(folded(d.tri.subarray(i, i + 3), KIT, angle(h, n)), i);
    return { tri, shade: d.shade };
  });
}
/** The corners of an avatar with that arm bent, int16 x4 as in the file, or null if nothing changes. from: other positions of the same corners, such as those under a cap. */
export function bentAvatar(d, h, from = d.position) {
  const n = stepOf(h),
    arm = h.side && armOf(d, h.side);
  if (!arm || !n || !POSES[h.held.pose][2]) return null;
  const j = h.side === 'left' ? 3 : 6,
    o = d.at[j];
  return kept(from, h.side + h.held.pose + n, () => {
    const out = from.slice();
    for (let i = 0; i < d.n; i++) {
      const s = d.skin,
        w = ((s[i * 4] === j ? s[i * 4 + 2] : 0) + (s[i * 4 + 1] === j ? s[i * 4 + 3] : 0)) / 255;
      if (!w) continue;
      const p = [0, 1, 2].map((c) => (from[i * 4 + c] / 32767) * 2.6 - o[c]),
        q = folded(p, arm, angle(h, n) * w);
      for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.round(clamp((q[c] + o[c]) / 2.6, -1, 1) * 32767);
    }
    return out;
  });
}
/** The same for everything in both hands. */
export const bentBoth = (d, hs, from = d.position) => hs.reduce((p, h) => (h.side && bentAvatar(d, h, p)) || p, from);
/** Moves the arm in the list of joints() so that it holds the thing. */
export function lift(js, h) {
  if (!h.side) return js;
  const i = h.side === 'left' ? 3 : 6,
    s = i === 3 ? 1 : -1,
    [a, b] = POSES[h.held.pose],
    k = stepOf(h) / STEPS,
    j = js[i];
  if (h.held.pose === 'down') return js;
  j[4] = mix(j[4], a, k);
  j[5] = mix(j[5], b * s, k);
  return js;
}

/** Where the thing is, as a column-major 4x4 matrix in the space of the figure: metres, feet at the origin, front +z. js as changed by lift(), d: the avatar or null. */
export function gripAt(js, h, d = null) {
  const list_ = d ? posture(d, js) : js.map((j) => j.slice(1)),
    [tx, ty, tz, lean] = list_[0],
    tall = d?.tall ?? TALL,
    base = d ? d.at[0] : [0, 0, 0],
    head = turned(lean, 0, [0, tall - base[1], 0]).map((v, i) => v + [tx, ty, tz][i]),
    arm = h.side && armOf(d, h.side),
    wanted = h.held.over;
  let at,
    up = [0, 1, 0],
    size = clamp(tall / TALL, 0.4, 1.8);
  if (arm) {
    const i = h.side === 'left' ? 3 : 6,
      [x, y, z, a, b] = list_[i];
    at = turned(a, b, folded(arm.hand, arm, angle(h))).map((v, c) => v + [x, y, z][c]);
    if (h.held.pose === 'up') {
      const rest = turned(POSES.up[0], POSES.up[1], folded(arm.hand, arm, POSES.up[2]))[1] + (d ? d.at[i][1] : 1.42),
        need = (tall + 0.1 - rest) / (0.92 * wanted || 1e9);
      size = clamp(Math.max(size, need), 0.4, 1.8);
      const to = unit([head[0] - at[0], Math.max(0.5 * size, head[1] + 0.32 * size - at[1]), head[2] + 0.04 - at[2]]);
      up = unit([to[0] * 0.75, to[1], to[2] * 0.75]);
    }
  } else {
    at = [0.36 * size, tall * 0.7, 0.12];
    size = Math.max(size, wanted ? (tall * 0.3 + 0.1) / wanted : 0);
    up = unit([-0.2, 1, -0.06]);
    size = clamp(size, 0.4, 1.8);
    at = at.map((v, c) => v + [head[0], head[1] - tall, head[2]][c]);
  } // hovers next to them, tilted over the head
  const x = unit(cross(up, [0, 0, 1])),
    z = cross(x, up);
  return [...x.map((v) => v * size), 0, ...up.map((v) => v * size), 0, ...z.map((v) => v * size), 0, ...at, 1];
}
/** How much higher the name goes while something stands over the head. */
export const over = (hs) =>
  hs.reduce((m, h) => (h.held.pose === 'up' ? Math.max(m, (h.held.height - 0.62) * soft(h.up)) : m), 0);
/** Turns a model so that its grip is at the origin, its thumb side up and its front forward: the inverse of the grip as a column-major matrix. */
export function gripOf({ grip: { at, up, front } }) {
  const x = cross(up, front);
  return [
    x[0],
    up[0],
    front[0],
    0,
    x[1],
    up[1],
    front[1],
    0,
    x[2],
    up[2],
    front[2],
    0,
    -dot(x, at),
    -dot(up, at),
    -dot(front, at),
    1
  ];
}

/** The same thing for this body: without a hand if there is no arm for it, null if it then stays away. bodyless: a figure of the world's own, whose arms we do not know. */
export const fit = (h, d = null, bodyless = false) =>
  !bodyless && armOf(d, h.side) ? h : h.held.without === 'float' ? { ...h, side: null } : null;
/** For Three.js, used by scene.js: bent arms and the things themselves. */
export function carrier({ THREE, basic }) {
  const all = new Set(),
    cut = new WeakMap(),
    shapes = new Map(),
    keep = (g) => {
      all.add(g);
      return g;
    };
  const variant = (source, key, make) => {
    let m = cut.get(source);
    if (!m) {
      cut.set(source, (m = new Map()));
      source.addEventListener('dispose', () => {
        for (const g of m.values()) {
          all.delete(g);
          g.dispose();
        }
        m.clear();
        cut.delete(source);
      });
    }
    let g = m.get(key);
    if (!g) {
      g = keep(new THREE.BufferGeometry());
      for (const [k, a] of Object.entries(source.attributes)) if (k !== 'position') g.setAttribute(k, a);
      g.setIndex(source.index);
      g.setAttribute('position', new THREE.BufferAttribute(make(), 3));
      m.set(key, g);
    }
    return g;
  };
  const solid = (d) => {
    let g = shapes.get(d);
    if (!g) {
      shapes.set(d, (g = keep(new THREE.BufferGeometry())));
      g.setAttribute('position', new THREE.BufferAttribute(d.tri, 3));
      g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(d.shade), 3));
    }
    return g;
  };
  const build = (h) => {
      const g = new THREE.Group(),
        t = { g, parts: [], mats: [] };
      g.matrixAutoUpdate = false;
      if (h.model) {
        const o = h.model.clone(true),
          i = new THREE.Group();
        i.matrixAutoUpdate = false;
        i.matrix.fromArray(gripOf(h.held));
        i.add(o);
        g.add(i);
      }
      g.traverse((x) => {
        x.frustumCulled = false;
      });
      return t;
    },
    drop = (t) => {
      t.g.removeFromParent();
      for (const m of t.mats) m.dispose();
    };
  return {
    /** The arm mesh of our figure, bent or as it was. */
    arm: (source, h) => {
      const a = source.attributes,
        d = { tri: a.position.array, shade: null },
        b = bentArm(d, h);
      return b === d ? source : variant(source, h.held.pose + stepOf(h), () => b.tri);
    },
    avatar: (source, d, hs, from) => {
      const p = bentBoth(d, hs, from);
      return p !== from
        ? variant(
            source,
            hs
              .filter((h) => h.side)
              .map((h) => h.side + h.held.pose + stepOf(h))
              .sort()
              .join(),
            () => {
              const out = new Float32Array(d.n * 3);
              for (let i = 0; i < d.n; i++) for (let c = 0; c < 3; c++) out[i * 3 + c] = (p[i * 4 + c] / 32767) * 2.6;
              return out;
            }
          )
        : source;
    },
    /** Puts the things on. bag: a Map that belongs to the person, where(h): { on: Object3D, m: 16 numbers or null }, or null to hide it */
    equip(bag, hs, hue, show, where) {
      for (const h of hs) {
        let t = bag.get(h.held.id);
        if (!t) bag.set(h.held.id, (t = build(h)));
        const w = where(h);
        t.g.visible = !!w && h.up > 0.05;
        if (!w) continue;
        if (t.g.parent !== w.on) w.on.add(t.g);
        if (w.m) t.g.matrix.fromArray(w.m);
        else t.g.matrix.identity();
        t.g.matrixWorldNeedsUpdate = true;
        if (!h.model)
          shapeOf(h.held, h.open, hue, true).forEach(({ d, rgb }, i) => {
            let m = t.parts[i];
            if (!m) {
              const x = basic({ color: new THREE.Color() });
              x.vertexColors = true;
              if (h.own) x.side = THREE.DoubleSide;
              t.mats.push(x);
              m = t.parts[i] = new THREE.Mesh(solid(d), x);
              m.frustumCulled = false;
              t.g.add(m);
            }
            m.geometry = solid(d);
            m.material.color.setRGB(...rgb, THREE.SRGBColorSpace);
            if (m.material.opacity !== show) {
              m.material.transparent = show < 1;
              m.material.opacity = show;
            }
          });
      }
      for (const [k, t] of bag)
        if (!hs.some((h) => h.held.id === k)) {
          drop(t);
          bag.delete(k);
        }
    },
    strip(bag) {
      for (const t of bag.values()) drop(t);
      bag.clear();
    },
    dispose() {
      for (const g of all) g.dispose();
      all.clear();
      shapes.clear();
    }
  };
}

/** Who gets which hand: every thing the first free one of those it names. body(side) says whether there is an arm. */
export function share(items, busy = []) {
  const taken = new Set(busy),
    out = [];
  for (const held of items) {
    const side = held.hands.find((s) => !taken.has(s));
    if (!side) continue;
    taken.add(side);
    out.push({ held, side });
  }
  return out;
}

/** The right arm is waving or slapping, so nothing holds it up. */
export const busyArm = (q, now = performance.now()) => q.move?.w > 0 || now < q.wave;

/** What someone brought along in their own hands: raised and lowered smoothly, out of the way in a car, while waving and while the hands are to be empty. q keeps the state, own: [{ held, side }] */
export function brought(q, own, dt) {
  const all = (q.grips ??= new Map()),
    first = !q.gripped;
  q.gripped = true;
  for (const h of own) {
    const s = all.get(h.held.id);
    if (!s) all.set(h.held.id, { ...h, v: first ? 1 : 0 });
    else if (s.side !== h.side || s.held !== h.held) Object.assign(s, h, { v: 0 });
  }
  const out = [];
  for (const [k, s] of all) {
    const here = own.some((h) => h.held.id === k),
      go = here && !q.bare && !(q.sit && s.held.rest.includes(q.sit));
    s.v = clamp(s.v + (go ? dt / RAISE : -dt / PUT), 0, 1);
    if (!here && !s.v) {
      all.delete(k);
      continue;
    }
    const busy = s.side === 'right' && !q.sit && busyArm(q);
    if (s.v > 0) out.push({ held: s.held, side: s.side, up: busy ? 0 : soft(s.v), open: 1, model: null, own: true });
  }
  return out;
}

const LABEL = {
  take: { en: 'Take: {x}', de: '{x} nehmen', ku: '{x} bistîne' },
  leave: { en: 'Put away: {x}', de: '{x} weglegen', ku: '{x} deyne' }
};
/** @param o.items  descriptions, or loaded glTF models that carry one. One thing at a time per hand, the first one first.
 *  @param o.now    () => ({ rain: true }): which of the words in "when" are true right now. Take it from the shared clock or a shared thing, then it is the same for everyone.
 *  @param o.can    () => false while the visitor needs their own hands, for example to drive. For others the SDK knows it from where they sit.
 *  @param o.busy   (person) => ['right']: hands that already hold something of yours. person is null for the visitor.
 *  @param o.key    the key to put it away and take it again, null if you call take() yourself */
export function createHands(
  link,
  { items = [UMBRELLA], now = () => ({}), can = () => true, busy = () => [], key = 'KeyU' } = {}
) {
  const models = new Map(),
    all = items
      .map((x) => {
        const d = x?.isObject3D ? heldIn(x) : readHeld(x);
        if (!d) {
          console.warn('[web3d] createHands(): this thing has no valid description', x);
          return null;
        }
        if (x.isObject3D) models.set(d.id, x);
        return d;
      })
      .filter(Boolean),
    people = new Map();
  let bare = false,
    told = null,
    told2 = null,
    first = true;
  const calm = globalThis.matchMedia?.('(prefers-reduced-motion:reduce)');
  /** v runs from 0 (put away) over 1 (arm raised) to 2 (open) and back */
  const step = (id, sit, no, taken, dt, sure, own = []) => {
    // whoever brought something of their own for this keeps that, and the world lends only what still has a hand
    const on = now() ?? {},
      has = (d) => !!d.when && own.some((h) => h.held.when === d.when);
    taken = [...taken, ...own.map((h) => h.side)];
    const want = no
        ? []
        : share(
            all.filter((d) => !has(d) && (!d.when || on[d.when]) && !(sit && d.rest.includes(sit))),
            taken
          ),
      mine = people.get(id) ?? people.set(id, new Map()).get(id);
    for (const { held, side } of want) {
      const s = mine.get(held.id);
      if (!s) mine.set(held.id, { held, side, v: sure || calm?.matches ? 2 : 0, on: true });
      else {
        s.on = true;
        if (s.side !== side && s.v <= 0.02) s.side = side;
      }
    }
    for (const [k, s] of mine) {
      const go = want.some((w) => w.held.id === k);
      s.on = go;
      s.v = calm?.matches ? (go ? 2 : 0) : clamp(s.v + (go ? dt / (s.v < 1 ? RAISE : OPEN) : (-2 * dt) / PUT), 0, 2);
      if (sit && s.held.rest.includes(sit)) s.v = 0;
      if (!go && !s.v) mine.delete(k);
    }
    return [...mine.values()]
      .filter((s) => s.v > 0)
      .map((s) => ({
        held: s.held,
        side: s.side,
        up: soft(s.v),
        open: soft(s.v - 1),
        model: models.get(s.held.id) ?? null
      }));
  };
  const say = () => link.port.postMessage({ type: 'bare', on: bare }),
    label = (k, d) => {
      const l = link.pass?.lang,
        n = d.name[l] ?? d.name.en ?? d.id;
      return (LABEL[k][l] ?? LABEL[k].en).replace('{x}', n);
    };
  const H = {
    /** What the visitor holds right now: [{ held, side, up, open }]. Empty while nothing is out. */
    mine: [],
    get offered() {
      const on = now() ?? {};
      return all.filter((d) => !d.when || on[d.when]);
    },
    get refused() {
      return bare;
    },
    /** Is the visitor free to hold something? */ get free() {
      return !!can();
    },
    /** take(false): no, thank you. Everyone sees it, it holds until take() or until the visitor leaves. */
    take(yes = true) {
      if (bare === !yes) return;
      bare = !yes;
      say();
      lay();
    },
    /** Called by createPresence() and createOverlay() once per frame. */
    step(dt, list_) {
      for (const q of list_)
        q.held = q.foreign
          ? []
          : step(q.id, q.sit, q.bare, busy(q), dt, !people.has(q.id), q.own).map((h) =>
              h.side === 'right' && !q.sit && busyArm(q) ? { ...h, up: 0 } : h
            ); // the arm that waves or slaps moves freely
      const here = new Set(list_.map((q) => q.id));
      for (const id of people.keys()) if (id !== 'me' && !here.has(id)) people.delete(id);
      H.mine = step('me', can() ? null : 'car', bare, busy(null), dt, first, link.own?.own);
      first = false;
      lay();
      const w = JSON.stringify(now() ?? {});
      if (w !== told2) {
        told2 = w;
        link.suits?.(now() ?? {});
      }
    },
    dispose() {
      removeEventListener('keydown', down);
      link.off('room', back);
      bare = false;
      say();
      link.pad.add([], 'hands');
      quiet();
      for (const q of people.keys()) people.delete(q);
      link.hands = null;
    }
  };
  const lay = () => {
    const d = H.offered[0],
      text = d && can() ? label(bare ? 'take' : 'leave', d) : '';
    if (text === told) return;
    told = text;
    link.pad.add(text ? [{ id: 'hands', label: text }] : [], 'hands');
  };
  const down = (e) => {
    if (
      e.code !== key ||
      e.repeat ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      e.target.closest?.('input,textarea,select,button,[contenteditable]') ||
      !can() ||
      !H.offered.length
    )
      return;
    H.take(bare);
  };
  if (key) addEventListener('keydown', down);
  const back = () => {
    if (bare) say();
  };
  link.on('room', back); // a new room does not know yet
  const quiet = link.pad.hear((what, id) => {
    if (what === 'down' && id === 'hands') H.take(bare);
  });
  link.hands = H;
  return H;
}
