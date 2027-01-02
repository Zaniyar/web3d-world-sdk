// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// What hangs around a neck has to lie on the body it is worn on: on a bare throat, over a collar, along a bust. Stretching it to the width of the shoulders would
// leave it in the air and turn pearls into eggs. So every small piece keeps its shape and is moved to where it lies on this body, as far above the surface as on our own
// figure. Ribbons and scarves bend along. It works for every body with a neck: our people, avatars from a file, and things from a shop.
import { dress, writeFigure } from './figure.js';
import { solid, turnedBy } from './solid.js';

const SMALL = 0.1,
  STEP = 0.025,
  LAYERS = 0.04,
  RISE = Math.tan(0.6),
  ROUND = 48,
  UP = 0.02;
/** The corners of triangles near the neck, and the way out of them: every distance at which a ray from the inside meets the surface. */
export function hull(tri) {
  return (o, v) => {
    const out = [];
    for (let i = 0; i < tri.length; i += 9) {
      const ax = tri[i],
        ay = tri[i + 1],
        az = tri[i + 2],
        ex = tri[i + 3] - ax,
        ey = tri[i + 4] - ay,
        ez = tri[i + 5] - az,
        fx = tri[i + 6] - ax,
        fy = tri[i + 7] - ay,
        fz = tri[i + 8] - az,
        px = v[1] * fz - v[2] * fy,
        py = v[2] * fx - v[0] * fz,
        pz = v[0] * fy - v[1] * fx,
        det = ex * px + ey * py + ez * pz;
      if (Math.abs(det) < 1e-12) continue;
      const sx = o[0] - ax,
        sy = o[1] - ay,
        sz = o[2] - az,
        a = (sx * px + sy * py + sz * pz) / det;
      if (a < -1e-4 || a > 1.0001) continue;
      const qx = sy * ez - sz * ey,
        qy = sz * ex - sx * ez,
        qz = sx * ey - sy * ex,
        b = (v[0] * qx + v[1] * qy + v[2] * qz) / det;
      if (b < -1e-4 || a + b > 1.0001) continue;
      const t = (fx * qx + fy * qy + fz * qz) / det;
      if (t > 0.01) out.push(t);
    }
    return out.sort((x, y) => x - y);
  };
}
/** How far the surface is from the axis of the neck, along rays that rise a little, so that they meet throat, shoulders and chest alike. Measured where it is asked for, without the odd fold. */
function skinOf({ mid, cast }, s) {
  const raw = new Map(),
    calm = new Map(),
    c = Math.hypot(1, RISE),
    keep = (m, i, j, f) => {
      i = (i + ROUND) % ROUND;
      const k = i + j * ROUND;
      let v = m.get(k);
      if (v === undefined) m.set(k, (v = f(i, j)));
      return v;
    };
  const ray = (i, j) => {
    const w = (i / ROUND) * 2 * Math.PI;
    let t = null;
    for (const h of cast([mid[0], mid[1] + j * UP * s, mid[2]], [Math.sin(w) / c, RISE / c, Math.cos(w) / c]))
      if (t === null || h - t < LAYERS * s) t = h;
      else break;
    return t === null ? null : t / c;
  };
  const even = (i, j) => {
    const l = [];
    for (let x = -1; x < 2; x++)
      for (let y = -1; y < 2; y++) {
        const v = keep(raw, i + x, j + y, ray);
        if (v !== null) l.push(v);
      }
    return l.length > 4 ? l.sort((a, b) => a - b)[l.length >> 1] : null;
  };
  return (w, y) => {
    const a = ((w / 2 / Math.PI + 1) % 1) * ROUND,
      b = y / UP,
      i = Math.floor(a),
      j = Math.floor(b),
      u = a - i,
      v = b - j,
      q = [
        [i, j, (1 - u) * (1 - v)],
        [i + 1, j, u * (1 - v)],
        [i, j + 1, (1 - u) * v],
        [i + 1, j + 1, u * v]
      ];
    let sum = 0,
      all = 0;
    for (const [x, z, k] of q) {
      const r = keep(calm, x, z, even);
      if (r !== null) {
        sum += r * k;
        all += k;
      }
    }
    return all > 0.3 ? sum / all : null;
  };
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** Where the neck rises from the shoulders: { mid, wide, cast }, or null without a neck. */
function neckOf(tri, x, z, shoulders, head) {
  const cast = hull(tri),
    near = (y, v) => cast([x, y, z], v)[0] ?? null;
  if (!(head - shoulders > 0.02)) return null;
  const at = shoulders + (head - shoulders) * 0.7;
  for (let i = 0; i < 2; i++) {
    const f = near(at, [0, 0, 1]),
      b = near(at, [0, 0, -1]);
    if (f === null || b === null) return null;
    z += (f - b) / 2;
  }
  const half = (y) => {
      const l = near(y, [1, 0, 0]),
        r = near(y, [-1, 0, 0]);
      return l === null || r === null ? null : (l + r) / 2;
    },
    wide = half(at);
  if (!wide || wide > 0.2) return null;
  return { mid: [x, shoulders + (head - shoulders) * 0.27, z], wide, cast };
}
let ours = null;
const own = () => {
  if (ours) return ours;
  const all = dress(writeFigure({})).trunk.tri,
    tri = [];
  for (let i = 0; i < all.length; i += 9)
    if (Math.max(all[i + 1], all[i + 4], all[i + 7]) < 1.53) tri.push(...all.slice(i, i + 9));
  return (ours = neckOf(new Float32Array(tri), 0, 0, 1.42, 1.53));
};

/** Where the eyes are in a face, found by its profile: above the nose, where it goes in between the eyes. cast: rays into the head from the inside.
 *  { y, z (between the eyes), half (from the middle to the temple) }, or null. */
function eyesOf(cast, x, z, base, top) {
  const H = top - base,
    n = 40,
    line = Array.from({ length: n }, (_, i) => base + H * (0.02 + (0.68 * i) / n))
      .map((y) => {
        const t = cast([x, y, z], [0, 0, 1])[0];
        return t === undefined ? null : [y, z + t];
      })
      .filter(Boolean);
  if (line.length < n * 0.7) return null;
  const soft = line.map((p, i) => [
      p[0],
      (line[Math.max(0, i - 1)][1] + p[1] * 2 + line[Math.min(line.length - 1, i + 1)][1]) / 4
    ]),
    low = soft.filter((p) => p[0] < base + H * 0.42);
  let k = low.reduce((b, p, i) => (p[1] > low[b][1] ? i : b), 0);
  const tip = soft[k][0];
  while (
    k < soft.length - 2 &&
    (soft[k][0] < tip + H * 0.06 || soft[k + 1][1] < soft[k][1] - H * 0.0008) &&
    soft[k][0] < tip + H * 0.24
  )
    k++;
  const [y, front] = soft[k],
    sides = [1, -1].map((s) => cast([x, y, front - H * 0.24], [s, 0, 0])[0]);
  if (sides.some((t) => t === undefined)) return null;
  return { y, z: front, half: (sides[0] + sides[1]) / 2 };
}
const EYES = { y: 1.66, z: 0.108, half: 0.092 }; // of our own figure, which things are made for
/** Parts made for our face, on the face of this body: in front of the eyes and the nose, as wide as the head there. null if no face is found.
 *  head: { cast, x, z, base, top } */
export function settle(parts, head, lin = false) {
  const e = head.eyes === undefined ? (head.eyes = eyesOf(head.cast, head.x, head.z, head.base, head.top)) : head.eyes;
  if (!e) return null;
  const s = clamp(e.half / EYES.half, 0.5, 2),
    t = solid(parts, { lin }),
    tri = new Float32Array(t.tri.length),
    front = new Map();
  for (let i = 0; i < tri.length; i += 3) {
    const p = [head.x + t.tri[i] * s, e.y + (t.tri[i + 1] - EYES.y) * s, e.z + (t.tri[i + 2] - EYES.z) * s];
    tri.set(p, i);
    if (t.tri[i + 2] > 0.1 && Math.abs(t.tri[i + 1] - EYES.y) < 0.045) {
      const key = `${Math.round(p[0] / s / 0.006)},${Math.round(p[1] / s / 0.006)}`,
        was = front.get(key);
      if (!was || was[2] < p[2]) front.set(key, p);
    }
  }
  let out = 0;
  for (const [x, y, z] of front.values()) {
    let far = null;
    for (const h of head.cast([x, y, head.z], [0, 0, 1]))
      if (far === null || h - far < 0.012 * s) far = h;
      else break;
    if (far !== null) out = Math.max(out, head.z + far + 0.002 - z);
  }
  out = Math.min(out, 0.03 * s);
  for (let i = 2; i < tri.length; i += 3) tri[i] += out;
  return { tri, shade: t.shade };
}
/** How far something on the head floats above it, straight down. For what does not press the hair flat: it rests on the hair. */
export function above(tri, head) {
  let gap = Infinity;
  const low = new Map();
  for (let i = 0; i < tri.length; i += 3) {
    if (
      tri[i + 1] < head.top - (head.top - head.base) * 0.25 ||
      Math.hypot(tri[i] - head.x, tri[i + 2] - head.mid) > (head.top - head.base) * 0.3
    )
      continue;
    const key = `${Math.round(tri[i] / 0.01)},${Math.round(tri[i + 2] / 0.01)}`,
      was = low.get(key);
    if (!was || was[1] > tri[i + 1]) low.set(key, [tri[i], tri[i + 1], tri[i + 2]]);
  }
  const y = (head.top + head.base) / 2;
  for (const p of low.values()) {
    const h = head.cast([p[0], y, p[2]], [0, 1, 0]);
    if (h.length) gap = Math.min(gap, p[1] - y - h.at(-1));
  }
  return gap === Infinity ? 0 : clamp(gap + 0.003, 0, (head.top - head.base) * 0.25);
}
/** Makes a shoe or boot as wide as what is inside it, layer by layer, so that trousers and toes do not come through. Changes tri. leg: triangles of foot and shin, c: [x, z] of the ankle. */
export function widen(tri, leg, c, size) {
  let low = Infinity,
    high = -Infinity;
  for (let i = 1; i < tri.length; i += 3) {
    low = Math.min(low, tri[i]);
    high = Math.max(high, tri[i]);
  }
  const n = Math.max(3, Math.ceil((high - low) / (0.014 * size))),
    step = (high - low) / n,
    inside = hull(leg),
    shoe = hull(tri),
    rows = [];
  const reach = (f, y, x, z, v) => f([x, y, z], v).at(-1) ?? 0,
    off = [],
    near = (l, j, d) => l.slice(Math.max(0, j - d), j + d + 1),
    mean = (l) => l.reduce((p, q) => p + q, 0) / l.length,
    level = (j) => low + step * Math.min(n - 0.1, Math.max(0.1, j));
  for (let j = 0; j <= n; j++)
    off.push(
      [
        [1, 0, 0],
        [0, 0, 1]
      ].map((v) => {
        const w = v.map((q) => -q),
          y = level(j),
          l = [v, w].map((q) => reach(inside, y, ...c, q)),
          s = [v, w].map((q) => reach(shoe, y, ...c, q));
        return l[0] && l[1] && s[0] && s[1] && s[0] + s[1] < 0.2 * size
          ? clamp((l[0] - l[1] - s[0] + s[1]) / 2, -0.03 * size, 0.03 * size)
          : 0;
      })
    ); // trousers do not fall evenly around the ankle
  const move = off.map((_, j) => [0, 1].map((q) => mean(near(off, j, 2).map((o) => o[q]))));
  for (let j = 0; j <= n; j++) {
    const y = level(j),
      [x, z] = move[j];
    let k = 1;
    for (let a = 0; a < 24; a++) {
      const v = [Math.sin((a / 12) * Math.PI), 0, Math.cos((a / 12) * Math.PI)],
        s = reach(shoe, y, ...c, v),
        l = reach(inside, y, c[0] + x, c[1] + z, v);
      if (s > 0.02 * size && l) k = Math.max(k, (l + 0.009 * size) / s);
    }
    rows.push(Math.min(k, 1.6));
  }
  const dx = move.map((m) => m[0]),
    dz = move.map((m) => m[1]),
    even = rows.map((_, j) => Math.max(...near(rows, j, 2))).map((k, j, l) => Math.max(rows[j], mean(near(l, j, 1))));
  for (let i = 0; i < tri.length; i += 3) {
    const b = Math.min(n - 1e-6, Math.max(0, (tri[i + 1] - low) / step)),
      j = Math.floor(b),
      at = (l) => l[j] + (l[j + 1] - l[j]) * (b - j),
      k = at(even);
    tri[i] = c[0] + at(dx) + (tri[i] - c[0]) * k;
    tri[i + 2] = c[1] + at(dz) + (tri[i + 2] - c[1]) * k;
  }
  return tri;
}
/** Triangles of parts made for our neck, lying on another body: { tri, shade }, or null if it has no neck.
 *  body: { tri (corners of its trunk), x, z, shoulders, head } in metres, the standing avatar */
export function drape(parts, body, lin = false) {
  const A = own(),
    B = body.neck === undefined ? (body.neck = neckOf(body.tri, body.x, body.z, body.shoulders, body.head)) : body.neck;
  if (!A || !B) return null;
  const s = clamp(B.wide / A.wide, 0.6, 1.2),
    a = A.mid,
    b = B.mid,
    from = (A.skin ??= skinOf(A, 1)),
    to = (B.skin ??= skinOf(B, s));
  const lay = (p, least = 0.002) => {
    const x = p[0] - a[0],
      z = p[2] - a[2],
      r = Math.hypot(x, z),
      w = Math.atan2(x, z),
      y = p[1] - a[1] - r * RISE,
      f = from(w, y),
      t = to(w, y),
      far = f === null || t === null ? r * s : t + Math.max(least, r - f - gap * (round ? hang(p[1] - a[1]) : 1)) * s;
    return [b[0] + Math.sin(w) * far, b[1] + y * s + far * RISE, b[2] + Math.cos(w) * far];
  };
  const hang = (y) => clamp((-0.04 - y) / 0.08, 0, 1),
    whole = solid(parts, { lin }).tri;
  let gap = 9,
    round = false;
  for (let i = 2; i < whole.length; i += 3)
    if (whole[i] < a[2] - 0.02) {
      round = true;
      break;
    }
  for (const q of parts) {
    const t = solid([q], { lin }).tri;
    for (let i = 0; i < t.length; i += 3) {
      if (round && hang(t[i + 1] - a[1]) < 1) continue;
      const x = t[i] - a[0],
        z = t[i + 2] - a[2],
        r = Math.hypot(x, z),
        f = from(Math.atan2(x, z), t[i + 1] - a[1] - r * RISE);
      if (f !== null) gap = Math.min(gap, r - f);
    }
  }
  gap = gap > 8 ? 0 : clamp(gap - 0.004, 0, 0.05); // what hangs down in front of our flat chest lies close here
  const tri = [],
    shade = [],
    add = (t, f) => {
      for (let i = 0; i < t.tri.length; i += 3) tri.push(...f([t.tri[i], t.tri[i + 1], t.tri[i + 2]]));
      shade.push(...t.shade);
    };
  for (const q of parts)
    for (const mirror of q.twice ? [false, true] : [false]) {
      const one = { ...q, twice: false },
        turn = turnedBy(q.turn),
        put = (p) => {
          const r = turn(p).map((c, i) => c + q.at[i]);
          return mirror ? [-r[0], r[1], r[2]] : r;
        };
      if (q.form === 'tube') {
        // the line bends, its thickness stays
        const line = [];
        q.p.forEach((p, i) => {
          const n = i ? Math.ceil(Math.hypot(...p.map((c, k) => c - q.p[i - 1][k])) / STEP) : 1;
          for (let k = 1; k <= n; k++)
            line.push(i ? p.map((c, j) => q.p[i - 1][j] + ((c - q.p[i - 1][j]) * k) / n) : p);
        });
        add(
          solid([{ ...one, at: [0, 0, 0], turn: [0, 0, 0], p: line.map((p) => lay(put(p), q.r * 0.6)), r: q.r * s }], {
            lin
          }),
          (p) => p
        );
        continue;
      }
      const t = solid([one], { lin }),
        flip = (p) => (mirror ? [-p[0], p[1], p[2]] : p),
        low = [9, 9, 9],
        high = [-9, -9, -9];
      for (let i = 0; i < t.tri.length; i++) {
        low[i % 3] = Math.min(low[i % 3], t.tri[i]);
        high[i % 3] = Math.max(high[i % 3], t.tri[i]);
      }
      if (Math.max(...high.map((v, i) => v - low[i])) < (q.form === 'box' ? SMALL / 2 : SMALL)) {
        const c = flip(low.map((v, i) => (v + high[i]) / 2)),
          at = lay(c, Math.min(...high.map((v, i) => v - low[i])) * 0.35),
          k =
            s *
            clamp(Math.hypot(at[0] - b[0], at[2] - b[2]) / s / (Math.hypot(c[0] - a[0], c[2] - a[2]) || 1), 1, 1.35);
        /* a longer chain has larger pearls, not gaps */ add(t, (p) => flip(p).map((v, i) => at[i] + (v - c[i]) * k));
        continue;
      }
      const fine = { tri: [], shade: [] },
        cut = (P, S, n) => {
          const long = [0, 1, 2].map((i) => Math.hypot(...P[i].map((v, k) => v - P[(i + 1) % 3][k]))),
            i = long.indexOf(Math.max(...long));
          if (n > 9 || long[i] < STEP) {
            fine.tri.push(...P.flat());
            fine.shade.push(...S.flat());
            return;
          }
          const j = (i + 1) % 3,
            k = (i + 2) % 3,
            m = (L) => L[i].map((v, c) => (v + L[j][c]) / 2);
          cut([P[i], m(P), P[k]], [S[i], m(S), S[k]], n + 1);
          cut([m(P), P[j], P[k]], [m(S), S[j], S[k]], n + 1);
        };
      for (let i = 0; i < t.tri.length; i += 9)
        cut(
          [0, 3, 6].map((k) => [...t.tri.slice(i + k, i + k + 3)]),
          [0, 3, 6].map((k) => [...t.shade.slice(i + k, i + k + 3)]),
          0
        );
      const seen = new Map();
      add(fine, (p) => {
        const f = flip(p),
          key = f.map((v) => Math.round(v * 2e4)).join();
        let r = seen.get(key);
        if (!r) seen.set(key, (r = lay(f)));
        return r;
      });
    }
  return { tri: new Float32Array(tri), shade: new Float32Array(shade) };
}
