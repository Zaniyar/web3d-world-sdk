// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// Draws what visitors leave between two worlds: the crack where a rift is, the light someone lit, and the passage that stays open for everyone.
// It works with any unlit material the world hands in, so there is no shader of our own. The depth inside a passage is real perspective:
// every layer lies a few metres behind the opening and is moved to where the eye would see it.
import { ring } from './models.js';

const A = 1.12,
  B = 1.6,
  MID = B + 0.16,
  TAU = Math.PI * 2,
  MINT = [0.56, 0.95, 0.89],
  VIOLET = [0.73, 0.65, 1],
  ICE = [0.93, 1, 1],
  FAR = 170;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)),
  mix = (a, b, k) => a + (b - a) * k,
  blend = (p, q, k) => p.map((v, i) => mix(v, q[i], k)),
  smooth = (k) => k * k * (3 - 2 * k),
  chance = (i, n = 0) => {
    const s = Math.sin(i * 127.1 + n * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
const spring = (t) => (t <= 0 ? 0 : 1 - Math.exp(-3.2 * t) * Math.cos(6.5 * t)); // opens, swings a little, stands
const film = (x) => {
  const k = (((x % 1) + 1) % 1) * 3;
  return k < 1
    ? blend(MINT, ICE, smooth(k))
    : k < 2
      ? blend(ICE, VIOLET, smooth(k - 1))
      : blend(VIOLET, MINT, smooth(k - 2));
};
const oval = (t, out = 0) => {
  const x = Math.sin(t),
    y = Math.cos(t),
    nx = x / A,
    ny = y / B,
    l = Math.hypot(nx, ny);
  return [A * x + (nx / l) * out, MID + B * y + (ny / l) * out, nx / l, ny / l];
};

/** Pictures drawn once: a sea of light to look into, a hoop for the tunnel, a soft spot, a beam, a sign for the ground, light that runs along the frame. */
function pictures(THREE) {
  const draw = (w, h, fn, repeat = false) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    fn(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  };
  const cell = (x, y, p) => chance((((x % p) + p) % p) * 17.3 + (((y % p) + p) % p) * 5.1, p),
    noise = (x, y, p) => {
      const i = Math.floor(x),
        j = Math.floor(y),
        u = smooth(x - i),
        v = smooth(y - j);
      return mix(mix(cell(i, j, p), cell(i + 1, j, p), u), mix(cell(i, j + 1, p), cell(i + 1, j + 1, p), u), v);
    },
    cloud = (x, y, p) =>
      noise(x * p, y * p, p) * 0.5 +
      noise(x * p * 2, y * p * 2, p * 2) * 0.27 +
      noise(x * p * 4, y * p * 4, p * 4) * 0.15 +
      noise(x * p * 8, y * p * 8, p * 8) * 0.08;
  const sea = (veins) => (g, w, h) => {
    const d = g.createImageData(w, h);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const x = i / w,
          y = j / h,
          a = cloud(x, y, 3),
          b = cloud(x + 0.37, y + 0.11, 3),
          n = cloud(x + (a - 0.5) * 0.55, y + (b - 0.5) * 0.55, 4),
          v = Math.max(0, 1 - Math.abs(n - 0.5) * 13) ** 2,
          k = (j * w + i) * 4;
        let c;
        if (veins) {
          c = blend(MINT, VIOLET, clamp((b - 0.3) * 2.4));
          d.data.set([c[0] * 255, c[1] * 255, c[2] * 255, 235 * v * clamp((a - 0.32) * 4)], k);
        } else {
          c = blend(
            [0.008, 0.035, 0.075],
            blend([0.02, 0.3, 0.36], [0.24, 0.15, 0.55], clamp((b - 0.35) * 3.2)),
            clamp((n - 0.33) * 2.7)
          );
          c = blend(c, ICE, v * 0.2);
          if (chance(i * 3.7, j) > 0.9985) c = ICE;
          d.data.set([c[0] * 255, c[1] * 255, c[2] * 255, 255], k);
        }
      }
    g.putImageData(d, 0, 0);
  };
  const soft = (g, w, h) => {
    const f = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    f.addColorStop(0, 'rgba(255,255,255,1)');
    f.addColorStop(0.12, 'rgba(255,255,255,.75)');
    f.addColorStop(0.4, 'rgba(255,255,255,.2)');
    f.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = f;
    g.fillRect(0, 0, w, h);
  };
  return {
    sea: draw(256, 256, sea(false), true),
    veins: draw(256, 256, sea(true), true),
    soft: draw(128, 128, soft),
    hoop: draw(256, 256, (g, w) => {
      for (const [s, a] of [
        [26, 0.07],
        [13, 0.2],
        [4, 0.95]
      ]) {
        g.lineWidth = s;
        g.strokeStyle = `rgba(255,255,255,${a})`;
        g.beginPath();
        g.arc(w / 2, w / 2, w * 0.41, 0, 7);
        g.stroke();
      }
    }),
    beam: draw(64, 256, (g, w, h) => {
      const d = g.createImageData(w, h);
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++) {
          const x = Math.abs(i / (w - 1) - 0.5) * 2,
            up = 1 - j / h,
            a =
              (Math.exp(-x * x * 60) * 0.9 + Math.exp(-x * x * 7) * 0.3) *
              (1 - up) ** 1.7 *
              (1 - x ** 4) *
              clamp((1 - x) * 5);
          d.data.set([255, 255, 255, 255 * a], (j * w + i) * 4);
        }
      g.putImageData(d, 0, 0);
    }),
    sign: draw(512, 512, (g, w) => {
      g.translate(w / 2, w / 2);
      g.strokeStyle = g.fillStyle = '#fff';
      const arc = (r, l, a, b, o) => {
        g.globalAlpha = o;
        g.lineWidth = l;
        g.beginPath();
        g.arc(0, 0, r, a, b);
        g.stroke();
      };
      arc(244, 3, 0, 7, 0.8);
      arc(206, 1.6, 0, 7, 0.6);
      for (let i = 0; i < 72; i++) {
        const a = (i / 72) * TAU,
          l = i % 6 ? 9 : 22;
        g.globalAlpha = i % 6 ? 0.45 : 0.9;
        g.save();
        g.rotate(a);
        g.fillRect(-1, 236 - l, 2, l);
        g.restore();
      }
      for (let i = 0; i < 3; i++) {
        arc(178, 7, (i * TAU) / 3, (i * TAU) / 3 + 1.25, 0.9);
        arc(158, 2, (i * TAU) / 3 + 0.6, (i * TAU) / 3 + 1.9, 0.7);
      }
      for (let i = 0; i < 12; i++) {
        const a = ((i + 0.5) / 12) * TAU;
        g.globalAlpha = 0.85;
        g.beginPath();
        g.arc(Math.sin(a) * 220, Math.cos(a) * 220, i % 3 ? 3 : 6, 0, 7);
        g.fill();
      }
    }),
    run: draw(
      256,
      8,
      (g, w, h) => {
        const f = g.createLinearGradient(0, 0, w, 0);
        f.addColorStop(0, '#b9c6cc');
        f.addColorStop(0.62, '#cbd8dd');
        f.addColorStop(0.93, '#fff');
        f.addColorStop(0.97, '#fff');
        f.addColorStop(1, '#b9c6cc');
        g.fillStyle = f;
        g.fillRect(0, 0, w, h);
      },
      true
    )
  };
}

/** o.cast: where rifts, lights and passages are, see cast.js. Returns update(pt, now, eye), called once per frame by scene.js. */
export function createPassages({ THREE, root, basic, cast }) {
  const S = cast.S,
    trash = new Set(),
    keep = (x) => {
      trash.add(x);
      return x;
    },
    shown = new Map();
  let pic = null,
    forms = null,
    crack = null;
  const eye = new THREE.Vector3(),
    M = new THREE.Matrix4();
  const geo = (p, { c = null, n = 3, uv = null, idx = null } = {}) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3));
    if (c) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(c), n));
    if (uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
    if (idx) g.setIndex(idx);
    return g;
  };
  /** A strip of light between two rows of points: [x, y, z, r, g, b, a, u, v] each. */
  const strip = (rows) => {
    const p = [],
      c = [],
      uv = [],
      idx = [];
    rows.forEach((r, i) => {
      for (const q of r) {
        p.push(q[0], q[1], q[2]);
        c.push(q[3], q[4], q[5], q[6]);
        uv.push(q[7] ?? 0, q[8] ?? 0);
      }
      if (i)
        for (let k = 0, w = r.length; k < w - 1; k++) {
          const a = (i - 1) * w + k,
            b = i * w + k;
          idx.push(a, b, b + 1, a, b + 1, a + 1);
        }
    });
    return geo(p, { c, n: 4, uv, idx });
  };
  const plane = (w, h, y = 0) =>
    geo([-w / 2, y - h / 2, 0, w / 2, y - h / 2, 0, w / 2, y + h / 2, 0, -w / 2, y + h / 2, 0], {
      uv: [0, 0, 1, 0, 1, 1, 0, 1],
      idx: [0, 1, 2, 0, 2, 3]
    });

  function build() {
    pic = pictures(THREE);
    Object.values(pic).forEach(keep);
    const N = 96,
      disc = (() => {
        const p = [0, MID, 0],
          uv = [0, 0],
          idx = [];
        for (let i = 0; i < N; i++) {
          const [x, y] = oval((i / N) * TAU);
          p.push(x, y, 0);
          uv.push(x, y - MID);
          idx.push(0, i + 1, ((i + 1) % N) + 1);
        }
        return geo(p, { uv, idx });
      })();
    const braid = (() => {
      const p = [],
        c = [],
        uv = [],
        idx = [],
        n = 260,
        m = 7,
        at = (j, i) => {
          const t = (i / n) * TAU,
            f = 5 * t + (j * TAU) / 3,
            [x, y, nx, ny] = oval(t, 0.02),
            r = 0.06 + 0.035 * Math.sin(t * 3 + j);
          return [x + nx * r * Math.cos(f), y + ny * r * Math.cos(f), r * Math.sin(f)];
        };
      for (let j = 0; j < 3; j++)
        for (let i = 0; i <= n; i++) {
          const o = at(j, i),
            q = at(j, i + 0.5),
            d = q.map((v, k) => v - o[k]),
            l = Math.hypot(...d),
            T = d.map((v) => v / l),
            sx = -T[1],
            sy = T[0],
            sl = Math.hypot(sx, sy) || 1,
            U = [sx / sl, sy / sl, 0],
            W = [T[1] * U[2] - T[2] * U[1], T[2] * U[0] - T[0] * U[2], T[0] * U[1] - T[1] * U[0]],
            col = film((i / n) * 3 + j / 3);
          for (let k = 0; k <= m; k++) {
            const a = (k / m) * TAU,
              u = Math.cos(a),
              v = Math.sin(a),
              e = U.map((x, z) => x * u + W[z] * v),
              li = 0.74 + 0.2 * e[1] + 0.3 * Math.abs(e[2]) ** 4,
              w = 0.026 + 0.012 * Math.sin((i / n) * TAU * 5 + j * 2);
            p.push(...o.map((x, z) => x + e[z] * w));
            c.push(
              ...col.map((x) => Math.min(1, x ** (3 - li) * Math.min(1, li + 0.12) + Math.max(0, li - 0.92) * 1.1))
            );
            uv.push((i / n) * 5 + j / 3, 0.5);
            if (i && k) {
              const w = m + 1,
                b = (j * (n + 1) + i) * w + k;
              idx.push(b - 1, b, b - w, b - 1, b - w, b - w - 1);
            }
          }
        }
      return geo(p, { c, uv, idx });
    })();
    const halo = strip(
      Array.from({ length: N + 1 }, (_, i) => {
        const t = (i / N) * TAU,
          c = blend(MINT, VIOLET, 0.5 - 0.5 * Math.cos(t));
        return [
          [-0.42, 0],
          [-0.02, 0.62],
          [0.1, 0.5],
          [0.3, 0.14],
          [0.8, 0]
        ].map(([o, a]) => {
          const [x, y] = oval(t, o);
          return [x, y, 0, ...c, a];
        });
      })
    );
    const gem = (() => {
      const p = [],
        c = [],
        n = 6;
      for (let k = 0; k < n; k++)
        for (const s of [1, -1]) {
          const a = (k / n) * TAU,
            b = ((k + 1) / n) * TAU,
            t = [
              [0, s * 0.42, 0],
              [Math.sin(a) * 0.15, s * 0.1, Math.cos(a) * 0.15],
              [Math.sin(b) * 0.15, s * 0.1, Math.cos(b) * 0.15]
            ];
          p.push(...t.flat());
          const l = 0.72 + 0.28 * chance(k, s + 3);
          c.push(1, 1, 1, l, l, l, l, l, l);
          const u = [
            [Math.sin(a) * 0.15, 0.1, Math.cos(a) * 0.15],
            [Math.sin(a) * 0.15, -0.1, Math.cos(a) * 0.15],
            [Math.sin(b) * 0.15, 0.1, Math.cos(b) * 0.15],
            [Math.sin(b) * 0.15, -0.1, Math.cos(b) * 0.15]
          ];
          if (s > 0) {
            p.push(...u[0], ...u[1], ...u[3], ...u[0], ...u[3], ...u[2]);
            for (let q = 0; q < 6; q++) c.push(l * 0.9, l * 0.9, l * 0.9);
          }
        }
      return geo(p, { c });
    })();
    // The crack: a jagged line that runs from the ground up into the air and gapes in the middle
    const J = 17,
      line = Array.from({ length: J }, (_, i) => {
        const u = i / (J - 1),
          w = 0.2 * Math.sin(Math.PI * u) ** 0.8 * (0.55 + 0.9 * chance(i, 2));
        return [(chance(i, 5) - 0.5) * 0.34 * Math.sin(Math.PI * u) + (i % 2 ? 0.05 : -0.05), 0.15 + u * 2.75, w];
      });
    const hole = geo(
      line.flatMap(([x, y, w]) => [x - w, y, 0, x + w, y, 0]),
      {
        uv: line.flatMap(([x, y, w]) => [x - w, y - MID, x + w, y - MID]),
        idx: line.slice(1).flatMap((_, i) => {
          const a = i * 2;
          return [a, a + 1, a + 3, a, a + 3, a + 2];
        })
      }
    );
    const rim = (thin) => {
      const parts = [];
      for (const s of [-1, 1])
        parts.push(
          strip(
            line.map(([x, y, w], i) => {
              const c = film((i / J) * 1.2 + (s > 0 ? 0.4 : 0)),
                e = x + s * w,
                q = Math.min(1, 1.6 * Math.sin((Math.PI * i) / (J - 1)) ** 0.7);
              return thin
                ? [
                    [e - s * 0.004, y, 0.002, ...ICE, 1],
                    [e + s * (0.012 + 0.03 * Math.sin((Math.PI * i) / (J - 1))), y, 0.002, ...c, 1]
                  ]
                : [
                    [e - s * 0.12 * q, y, 0, ...c, 0],
                    [e, y, 0, ...c, 0.7 * q],
                    [e + s * 0.1 * q, y, 0, ...c, 0.22 * q],
                    [e + s * 0.42 * q, y, 0, ...c, 0]
                  ];
            })
          )
        );
      return parts;
    };
    const veins = [3, 6, 8, 11, 13].map((i, k) => {
      const s = k % 2 ? 1 : -1,
        [x, y, w] = line[i];
      let px = x + s * w,
        py = y;
      return strip(
        Array.from({ length: 5 }, (_, j) => {
          const r = [
            [px, py + 0.018 * (1 - j / 4), 0.001, ...film(k / 5), 1 - j / 5],
            [px, py - 0.018 * (1 - j / 4), 0.001, ...film(k / 5), 1 - j / 5]
          ];
          px += s * (0.07 + 0.1 * chance(j, k));
          py += (chance(j, k + 9) - 0.42) * 0.2;
          return r;
        })
      );
    });
    const circle = (r, w) => {
      const d = ring(r, w, false, 48, 5);
      return geo(d.tri ?? d);
    };
    forms = {
      disc,
      braid,
      halo,
      gem,
      hole,
      thin: rim(true),
      wide: rim(false),
      veins,
      spot: plane(1, 1),
      flat: plane(1, 1),
      beam: plane(1.5, 9, 4.5),
      loop: circle(0.42, 0.008),
      loop2: circle(0.55, 0.006)
    };
    forms.flat.rotateX(-Math.PI / 2);
    Object.values(forms).flat().forEach(keep);
  }
  const mat = (own, { map = null, color = [1, 1, 1], glow = false, solid = false, points = false, opacity = 1 }) => {
    const m = basic({ color: new THREE.Color().setRGB(...color, THREE.SRGBColorSpace) });
    if (map) {
      m.map = map.clone();
      m.map.needsUpdate = true;
      own.push(m.map);
    }
    m.side = THREE.DoubleSide;
    m.vertexColors = points;
    m.opacity = opacity;
    if (!solid) {
      m.transparent = true;
      m.depthWrite = false;
    }
    if (glow) m.blending = THREE.AdditiveBlending;
    own.push(m);
    return m;
  };
  const mesh = (into, g, m, order) => {
    const o = new THREE.Mesh(g, m);
    o.frustumCulled = false;
    o.renderOrder = order;
    into.add(o);
    return o;
  };
  /** Looks through the opening at a picture that lies `deep` metres behind it. size: metres it covers. */
  function lookInto(map, deep, w, h, turn = 0, dx = 0, dy = 0) {
    const z = Math.max(0.45, Math.abs(eye.z)),
      k = deep / z,
      a = 1 + k,
      c = Math.cos(turn),
      s = Math.sin(turn),
      ox = -eye.x * k,
      oy = -(eye.y - MID) * k;
    map.matrixAutoUpdate = false;
    map.matrix.set(
      (a * c) / w,
      (-a * s) / w,
      (ox * c - oy * s) / w + 0.5 + dx,
      (a * s) / h,
      (a * c) / h,
      (ox * s + oy * c) / h + 0.5 + dy,
      0,
      0,
      1
    );
  }
  /** Splinters and sparks: small enough to work out anew in every frame, from the shared clock, so everyone sees the same. */
  function swarm(into, own, n, corners) {
    const v = corners === 4 ? 6 : 12,
      p = new Float32Array(n * v * 3),
      c = new Float32Array(n * v * 4),
      g = geo([], {});
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('color', new THREE.BufferAttribute(c, 4));
    own.push(g);
    const m = mat(own, { points: true }),
      o = mesh(into, g, m, 9);
    return { p, c, g, m, o, n };
  }
  function splinters(s, pt, at, k) {
    let i = 0,
      q = 0;
    for (let j = 0; j < s.n; j++) {
      const [x, y, z] = at(j, pt),
        r = (0.03 + 0.06 * chance(j, 4)) * k,
        a = pt * (0.5 + chance(j, 6)) + j,
        b = pt * 0.7 + j * 2,
        ca = Math.cos(a),
        sa = Math.sin(a),
        cb = Math.cos(b),
        sb = Math.sin(b),
        col = film(chance(j, 7) + pt * 0.05),
        v = [
          [0, r * 2.1, 0],
          [r, 0, r * 0.4],
          [-r * 0.9, 0, r * 0.5],
          [0, -r * 0.5, -r]
        ].map(([u, w, t]) => {
          const e = u * ca - w * sa,
            f = u * sa + w * ca;
          return [x + e * cb + t * sb, y + f, z - e * sb + t * cb];
        });
      [
        [0, 1, 2],
        [0, 2, 3],
        [0, 3, 1],
        [1, 3, 2]
      ].forEach((f, n) => {
        const l = [1, 0.82, 0.92, 0.7][n];
        for (const e of f) {
          s.p.set(v[e], i);
          i += 3;
          s.c.set([col[0] * l, col[1] * l, col[2] * l, 0.96], q);
          q += 4;
        }
      });
    }
    s.g.attributes.position.needsUpdate = s.g.attributes.color.needsUpdate = true;
  }
  function sparks(s, pt, at) {
    const l = Math.hypot(eye.x, eye.z) || 1,
      rx = eye.z / l,
      rz = -eye.x / l;
    let i = 0,
      q = 0;
    for (let j = 0; j < s.n; j++) {
      const [x, y, z, size, a, col] = at(j, pt);
      for (const [u, v] of [
        [0, 1.6],
        [-1, 0],
        [1, 0],
        [0, -1.6],
        [1, 0],
        [-1, 0]
      ]) {
        s.p.set([x + rx * u * size, y + v * size, z + rz * u * size], i);
        i += 3;
        s.c.set([...col, a], q);
        q += 4;
      }
    }
    s.g.attributes.position.needsUpdate = s.g.attributes.color.needsUpdate = true;
  }

  /** A light that waits for its other half, and the passage it turns into. Both share the ground, the beam and the sparks. */
  function raise(p) {
    const g = new THREE.Group(),
      own = [],
      hue = p.side ? VIOLET : MINT,
      lamp = new THREE.Group(),
      gate = new THREE.Group();
    g.add(lamp, gate);
    g.scale.setScalar(S);
    g.rotation.order = 'YXZ';
    root.add(g);
    const x = {
      g,
      own,
      hue,
      lamp,
      gate,
      open: false,
      sign: mesh(g, forms.flat, mat(own, { map: pic.sign, color: hue }), 3),
      pool: mesh(g, forms.flat, mat(own, { map: pic.soft, color: hue, glow: true, opacity: 0.55 }), 2),
      wave: mesh(g, forms.flat, mat(own, { map: pic.hoop, color: ICE }), 4),
      beam: mesh(g, forms.beam, mat(own, { map: pic.beam, color: hue }), 5),
      dust: swarm(g, own, 34, 4)
    };
    x.gem = mesh(lamp, forms.gem, mat(own, { color: blend(hue, ICE, 0.35), solid: true, points: true }), 6);
    x.core = mesh(lamp, forms.spot, mat(own, { map: pic.soft, color: hue, glow: true }), 8);
    x.l1 = mesh(lamp, forms.loop, mat(own, { color: ICE, solid: true }), 6);
    x.l2 = mesh(lamp, forms.loop2, mat(own, { color: hue, solid: true }), 6);
    lamp.position.y = 1.45;
    x.sea = mesh(gate, forms.disc, mat(own, { map: pic.sea, solid: true }), 6);
    x.veil = [
      mesh(gate, forms.disc, mat(own, { map: pic.veins, glow: true, opacity: 0.8 }), 7),
      mesh(gate, forms.disc, mat(own, { map: pic.veins, glow: true, opacity: 0.55 }), 7)
    ];
    x.hoops = [0, 1, 2, 3, 4].map((i) =>
      mesh(gate, forms.disc, mat(own, { map: pic.hoop, color: i % 2 ? VIOLET : MINT, glow: true }), 7)
    );
    x.end = mesh(gate, forms.disc, mat(own, { map: pic.soft, color: ICE, glow: true }), 7);
    x.halo = mesh(gate, forms.halo, mat(own, { points: true, glow: true }), 8);
    x.frame = mesh(gate, forms.braid, mat(own, { map: pic.run, points: true, solid: true }), 6);
    x.bits = swarm(gate, own, 16, 3);
    return x;
  }
  const drop = (x) => {
    root.remove(x.g);
    for (const o of x.own) o.dispose();
  };

  function tend(p, x, pt, now) {
    const age = (now - p.born) / 1000,
      lit = p.fresh ? clamp(age / 1.4) : 1,
      wake = p.openAt === null ? 0 : p.openAt === 0 ? 1 : spring((now - p.openAt) / 1000 - 0.25),
      breath = Math.sin(pt * 1.3 + p.side) * 0.5 + 0.5,
      since = p.openAt ? (now - p.openAt) / 1000 : p.fresh ? age : 99;
    x.g.position.set(p.x, p.y, p.z);
    x.g.rotation.y = Math.atan2(p.nx, p.nz);
    x.g.updateMatrixWorld(true);
    x.g.worldToLocal(eye.copy(x.eye));
    const wide = mix(1.9, 3.5, clamp(wake)) * smooth(lit);
    x.sign.scale.set(wide, 1, wide);
    x.sign.position.y = 0.045;
    x.sign.rotation.y = pt * 0.12;
    x.pool.scale.set(wide * 1.7, 1, wide * 1.7);
    x.pool.position.y = 0.03;
    x.pool.material.opacity = (0.34 + 0.16 * breath) * lit;
    x.wave.visible = since < 1.8;
    if (x.wave.visible) {
      const k = since / 1.8,
        r = 1 + 13 * (1 - (1 - k) ** 3);
      x.wave.scale.set(r, 1, r);
      x.wave.position.y = 0.08;
      x.wave.material.opacity = (1 - k) ** 1.5;
    }
    const flash = Math.exp(-since * 1.6);
    const el = Math.hypot(eye.x, eye.z) || 1;
    x.beam.position.set((-eye.x / el) * 0.45, 0, (-eye.z / el) * 0.45);
    x.beam.rotation.y = Math.atan2(eye.x, eye.z); // behind the light, never through the opening x.beam.scale.set(1 + flash * 1.6, smooth(clamp(lit * 1.3)) * (1 + 0.6 * flash), 1); x.beam.material.opacity = clamp(mix(0.72, 0.3, clamp(wake)) * (0.82 + 0.18 * breath) + flash * 0.6);
    sparks(x.dust, pt, (j, t) => {
      const life = (t * (0.07 + 0.05 * chance(j, 1)) + chance(j, 2)) % 1,
        a = j * 2.4 + t * 0.35,
        r = mix(0.5 + 0.35 * chance(j, 3), 1.5 + 0.4 * chance(j, 3), clamp(wake)) * (1 - 0.35 * life);
      return [
        Math.sin(a) * r,
        life * mix(3.6, 4.4, clamp(wake)),
        Math.cos(a) * r * mix(1, 0.6, clamp(wake)),
        0.012 + 0.016 * chance(j, 4),
        Math.sin(Math.PI * life) * lit,
        film(chance(j, 5))
      ];
    });
    const still = 1 - clamp(wake * 1.4);
    x.lamp.visible = still > 0.01;
    if (x.lamp.visible) {
      x.lamp.position.y = 1.45 + 0.07 * Math.sin(pt * 1.1) + (1 - smooth(lit)) * -1.2;
      x.lamp.scale.setScalar(still * (0.25 + 0.75 * spring(lit * 1.6)) * 1.15);
      x.gem.rotation.y = pt * 0.6;
      x.l1.rotation.set(pt * 0.7, pt * 0.31, 0);
      x.l2.rotation.set(1 + pt * 0.43, -pt * 0.5, 0);
      x.core.rotation.y = Math.atan2(eye.x, eye.z);
      x.core.scale.setScalar(1.9 + 0.35 * breath + flash * 2);
    }
    x.gate.visible = wake > 0;
    if (!x.gate.visible) return;
    x.gate.scale.set(Math.max(0.02, wake), mix(0.6, 1, clamp(wake * 1.5)), 1);
    // A camera that follows its person would stare at the back of the opening once they have come through: then only the frame stays, and one looks through it.
    const mine = (x.me.x - p.x) * p.nx + (x.me.z - p.z) * p.nz,
      clear = mine * eye.z < 0 && Math.hypot(x.me.x - p.x, x.me.z - p.z) < 9 * S;
    for (const o of [x.sea, x.end, ...x.veil, ...x.hoops]) o.visible = !clear;
    const T = pt * 0.02,
      urge = p.busy ? 2.6 : 1;
    x.pull = (x.pull ?? 0) + (urge - 1 - (x.pull ?? 0)) * 0.05;
    lookInto(x.sea.material.map, 7, 9, 9, T * 1.5, 0, T);
    lookInto(x.veil[0].material.map, 3.4, 5.2, 5.2, -T * 2.4, T, 0);
    lookInto(x.veil[1].material.map, 1.3, 3.6, 3.6, T * 3, 0, -T * 1.7);
    x.way = (x.way ?? pt * 0.14) + Math.min(0.1, Math.max(0, pt - (x.pt ?? pt))) * 0.14 * (1 + x.pull * 2.4);
    x.pt = pt;
    x.hoops.forEach((h, i) => {
      const f = (((i / 5 - x.way) % 1) + 1) % 1;
      lookInto(h.material.map, 0.25 + f * f * 13, 2.75, 3.95, i * 0.6 + pt * 0.1);
      h.material.opacity = clamp(f * 9) * (1 - f) ** 1.3 * 0.95;
    });
    lookInto(x.end.material.map, 11, 5.4 + breath + x.pull * 3, 7.2 + breath + x.pull * 3);
    x.end.material.opacity = clamp(0.62 + 0.14 * breath + 0.2 * x.pull);
    x.halo.position.z = eye.z < 0 ? -0.03 : 0.03;
    x.halo.material.opacity = clamp(0.52 + 0.2 * breath + flash);
    x.frame.material.map.offset.x = -pt * 0.11;
    splinters(
      x.bits,
      pt,
      (j, t) => {
        const a = (j / 16) * TAU + t * 0.09,
          [u, v] = oval(a, 0.34 + 0.16 * Math.sin(t * 0.8 + j * 1.7));
        return [u, Math.max(0.1, v), 0.22 * Math.sin(t * 0.6 + j * 2.6)];
      },
      clamp(wake)
    );
  }

  function gape(r, pt, now, at) {
    if (crack && crack.r !== r) {
      drop(crack);
      crack = null;
    }
    if (!r) return;
    if (!crack) {
      const g = new THREE.Group(),
        own = [];
      g.scale.setScalar(S);
      root.add(g);
      crack = {
        r,
        g,
        own,
        hole: mesh(g, forms.hole, mat(own, { map: pic.sea, solid: true }), 6),
        deep: mesh(g, forms.hole, mat(own, { map: pic.veins, glow: true }), 7),
        wide: forms.wide.map((f) => mesh(g, f, mat(own, { points: true, glow: true }), 8)),
        thin: [...forms.thin, ...forms.veins].map((f) => mesh(g, f, mat(own, { points: true }), 9)),
        bits: swarm(g, own, 14, 3),
        pool: mesh(g, forms.flat, mat(own, { map: pic.soft, color: MINT, glow: true }), 2)
      };
    }
    const c = crack,
      k = spring(((now - r.born) / 1000) * 0.9),
      beat = 1 + 0.16 * Math.sin(pt * 2.1) + 0.07 * Math.sin(pt * 5.3);
    c.g.position.set(r.x, r.y, r.z);
    c.g.rotation.y = Math.atan2(r.nx, r.nz);
    c.g.updateMatrixWorld(true);
    c.g.worldToLocal(eye.copy(at));
    c.g.scale.set(S * Math.max(0.02, k) * beat, S * mix(0.5, 1, clamp(k)), S);
    lookInto(c.hole.material.map, 3, 4, 4, 0, 0, pt * 0.03);
    lookInto(c.deep.material.map, 1, 2.4, 2.4, 0.4, pt * 0.05, 0);
    for (const w of [...c.wide, ...c.thin]) w.position.z = eye.z < 0 ? -0.02 : 0.02;
    for (const w of c.wide) w.material.opacity = 0.55 + 0.35 * Math.sin(pt * 3.1) ** 2;
    c.pool.scale.set(2.6, 1, 2.6);
    c.pool.position.y = 0.03;
    c.pool.material.opacity = 0.4 * clamp(k);
    splinters(
      c.bits,
      pt,
      (j, t) => {
        const a = j * 2.4 + t * 0.4,
          q = 0.3 + 0.4 * chance(j, 8);
        return [Math.sin(a) * q, 0.4 + 2.4 * chance(j, 9) + 0.1 * Math.sin(t + j), Math.cos(a) * q * 0.6];
      },
      clamp(k) * 0.75
    );
  }

  return {
    update(pt, now, at, me = at) {
      if (!cast.passages.size && !cast.rift && !crack) return;
      if (!pic) build();
      for (const p of cast.passages.values()) {
        let x = shown.get(p);
        const near = Math.hypot(p.x - at.x, p.z - at.z) < FAR * S;
        if (!x) {
          if (!near) continue;
          shown.set(p, (x = raise(p)));
        }
        x.g.visible = near;
        if (near) {
          x.eye = at;
          x.me = me;
          tend(p, x, pt, now);
        }
      }
      for (const [p, x] of shown)
        if (cast.passages.get(p.id) !== p) {
          drop(x);
          shown.delete(p);
        }
      gape(cast.rift && !cast.rift.mine && !cast.rift.lit ? cast.rift : null, pt, now, at);
    },
    dispose() {
      for (const x of shown.values()) drop(x);
      if (crack) drop(crack);
      shown.clear();
      crack = null;
      for (const x of trash) x.dispose();
    }
  };
}
