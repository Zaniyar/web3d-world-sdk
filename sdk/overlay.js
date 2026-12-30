// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// The same as scene.js for worlds without Three.js: people, vehicles from other versions of this place and the portal on a clear layer over the world.
// The world only says where its camera is. The layer cannot see the world's depth, so walls hide nobody unless the world answers "hidden".
import { Cast } from './cast.js';
import { BODY, FAR, joints, model, ring } from './models.js';

const VS = `#version 300 es
in vec3 p; in vec3 c; uniform mat4 M, VP; out vec3 v; void main() { v = c; gl_Position = VP * M * vec4(p, 1.0); }`;
const FS = `#version 300 es
precision mediump float; in vec3 v; uniform vec4 k; uniform float lit; out vec4 o; void main() { vec3 q = k.rgb * mix(vec3(1.0), v, lit); o = vec4(q * k.a, k.a); }`;
const hsl = (h, s, l) => {
  const f = (n) => {
    const k = (n + (h % 360) / 30) % 12;
    return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0), f(8), f(4)];
};
const mul = (a, b) => {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
};
/** Move, turn by yaw, pitch and roll (Y, X, Z), scale. */
const place = (x, y, z, yaw, pitch, roll, sx, sy = sx, sz = sx) => {
  const a = Math.cos(pitch),
    b = Math.sin(pitch),
    c = Math.cos(yaw),
    d = Math.sin(yaw),
    e = Math.cos(roll),
    f = Math.sin(roll);
  return [
    (c * e + d * f * b) * sx,
    a * f * sx,
    (c * f * b - d * e) * sx,
    0,
    (d * e * b - c * f) * sy,
    a * e * sy,
    (d * f + c * e * b) * sy,
    0,
    a * d * sz,
    -b * sz,
    a * c * sz,
    0,
    x,
    y,
    z,
    1
  ];
};
const limb = (x, y, z, a, b) => {
  const c = Math.cos(a),
    d = Math.sin(a),
    e = Math.cos(b),
    f = Math.sin(b);
  return [e, c * f, d * f, 0, -f, c * e, d * e, 0, 0, -d, c, 0, x, y, z, 1];
}; // first about z, then about x, as in scene.js

/**
 * @param opts.camera    () => { eye: [x, y, z], dir: [x, y, z], fov } with fov top to bottom in degrees, or { view, projection } as column-major 4x4 matrices
 * @param opts.ground    (x, z, h) => ground height in the world
 * @param opts.hidden    (x, y, z) => true when something of the world stands in front of this point (optional)
 * @param opts.visitors  'all' (default), 'people', 'own' or 'none'. Own models need scene.js, so 'own' shows people only here.
 */
export function createOverlay(link, { camera, ground, hidden = () => false, visitors }) {
  const cast = new Cast(link, { ground, visitors }),
    S = cast.S,
    canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:39';
  document.body.append(canvas);
  let gl, prog, at, shapes;
  const make = (t, s) => {
    const x = gl.createShader(t);
    gl.shaderSource(x, s);
    gl.compileShader(x);
    gl.attachShader(prog, x);
  };
  function start() {
    gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true });
    if (!gl) return;
    prog = gl.createProgram();
    make(gl.VERTEX_SHADER, VS);
    make(gl.FRAGMENT_SHADER, FS);
    gl.bindAttribLocation(prog, 0, 'p');
    gl.bindAttribLocation(prog, 1, 'c');
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.warn('[web3d] overlay', gl.getProgramInfoLog(prog));
      gl = null;
      return;
    }
    at = Object.fromEntries(['M', 'VP', 'k', 'lit'].map((n) => [n, gl.getUniformLocation(prog, n)]));
    shapes = new Map();
    gl.enable(gl.DEPTH_TEST);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.BLEND);
  }
  start();
  const lost = (e) => {
    e.preventDefault();
    gl = null;
  };
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('webglcontextrestored', start);
  const shape = (d, line = false) => {
    const key = line ? d.line : d.tri;
    let s = shapes.get(key);
    if (s) return s;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    [key, line ? null : d.shade].forEach((a, i) => {
      if (!a) {
        gl.vertexAttrib3f(i, 1, 1, 1);
        return;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 0, 0);
    });
    shapes.set(key, (s = { vao, n: key.length / 3, line }));
    return s;
  };
  const draw = (s, M, rgb, a = 1, lit = 1) => {
    gl.bindVertexArray(s.vao);
    gl.uniformMatrix4fv(at.M, false, M);
    gl.uniform4f(at.k, ...rgb, a);
    gl.uniform1f(at.lit, s.line ? 0 : lit);
    gl.drawArrays(s.line ? gl.LINES : gl.TRIANGLES, 0, s.n);
  };
  /** Eye point and a matrix that looks from there. Everything is drawn relative to the eye, so far-off coordinates stay exact. */
  function look() {
    const c = camera();
    if (c.view) {
      const v = c.view,
        t = [v[12], v[13], v[14]],
        eye = [0, 1, 2].map((i) => -(v[i * 4] * t[0] + v[i * 4 + 1] * t[1] + v[i * 4 + 2] * t[2])),
        r = [...v];
      r[12] = r[13] = r[14] = 0;
      return [eye, mul(c.projection, r)];
    }
    const l = Math.hypot(...c.dir) || 1,
      f = c.dir.map((x) => x / l),
      q = Math.hypot(f[0], f[2]) || 1e-6,
      s = [-f[2] / q, 0, f[0] / q],
      u = [s[1] * f[2] - s[2] * f[1], s[2] * f[0] - s[0] * f[2], s[0] * f[1] - s[1] * f[0]],
      h = 1 / Math.tan((c.fov * Math.PI) / 360),
      near = 0.1 * S,
      far = 6000 * S;
    return [
      c.eye,
      mul(
        [
          (h * innerHeight) / innerWidth,
          0,
          0,
          0,
          0,
          h,
          0,
          0,
          0,
          0,
          (far + near) / (near - far),
          -1,
          0,
          0,
          (2 * far * near) / (near - far),
          0
        ],
        [s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, 0, 0, 0, 1]
      )
    ];
  }
  let clear = true;
  const drawn = { people: 0, rides: 0 };
  return {
    canvas,
    cast,
    drawn,
    count: () => cast.people.size,
    placePortal: (...a) => cast.placePortal(...a),
    portalAt: () => cast.portal && { x: cast.portal.x, z: cast.portal.z },
    /** Call once per frame. me: { x, y, z } */
    update(dt, me) {
      const now = cast.step(dt, me),
        pt = link.time() ?? now / 1000,
        [eye, VP] = look();
      drawn.people = drawn.rides = 0;
      const screen = (x, y, z, far) => {
        const p = [x - eye[0], y - eye[1], z - eye[2]],
          w = VP[3] * p[0] + VP[7] * p[1] + VP[11] * p[2] + VP[15];
        if (w <= 0 || Math.hypot(p[0], p[2]) > far || hidden(x, y, z)) return [null];
        const u = (VP[0] * p[0] + VP[4] * p[1] + VP[8] * p[2] + VP[12]) / w,
          v = (VP[1] * p[0] + VP[5] * p[1] + VP[9] * p[2] + VP[13]) / w;
        return Math.abs(u) > 1.1 || Math.abs(v) > 1.1 ? [null] : [(u + 1) / 2, (1 - v) / 2];
      };
      for (const q of cast.people.values())
        cast.put(q.tag, ...(q.out > 0.5 ? [null] : screen(q.x, q.y + (q.sit ? 1.2 : 1.98) * S, q.z, 160 * S)));
      for (const r of cast.rides.values()) cast.mark(r, ...screen(r.x, r.y + 0.8 * S, r.z, 60 * S));
      cast.dots((x, y, z) => {
        const p = [x - eye[0], y - eye[1], z - eye[2]];
        return [0, 1, 3].map((i) => VP[i] * p[0] + VP[i + 4] * p[1] + VP[i + 8] * p[2] + VP[i + 12]);
      }, me);
      const p = cast.portal,
        c = cast.gate;
      for (const b of cast.passages.values())
        cast.put(
          b.tag,
          ...(b.y === null || Math.hypot(b.x - me.x, b.z - me.z) > 24 * S
            ? [null]
            : screen(b.x, b.y + (b.open ? 3.75 : 2.5) * S, b.z, 60 * S))
        );
      if (p) cast.put(p.tag, ...screen(p.x, p.y + 4.1 * S, p.z, 220 * S));
      if (c) cast.put(c.tag, ...screen(c.x, c.y + 9 * S, c.z, 4000 * S));
      if (!gl || (clear && !cast.people.size && !cast.rides.size && !cast.passages.size && !p && !c)) return;
      const r = Math.min(devicePixelRatio, 1.5),
        W = Math.round(innerWidth * r),
        H = Math.round(innerHeight * r);
      if (canvas.width !== W || canvas.height !== H) {
        canvas.width = W;
        canvas.height = H;
      }
      gl.viewport(0, 0, W, H);
      gl.depthMask(true);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(prog);
      gl.uniformMatrix4fv(at.VP, false, VP);
      clear = true;
      const rel = (x, y, z, ...rest) => place(x - eye[0], y - eye[1], z - eye[2], ...rest);
      if (p) {
        const w1 = Math.sin(pt * 1.7) * 0.035,
          w2 = Math.sin(pt * 2.6 + 1) * 0.045,
          yaw = Math.atan2(p.nx, p.nz),
          y = p.y + 1.85 * S;
        if (!hidden(p.x, y, p.z)) {
          draw(shape(DOOR[0]), rel(p.x, y, p.z, yaw, 0, 0, (1 + w1) * S, (1 - w1) * S, S), [0.56, 0.95, 0.89]);
          draw(shape(DOOR[1]), rel(p.x, y, p.z, yaw, 0, pt / 0.9, (1 - w2) * S, (1 + w2) * S, S), [0.73, 0.65, 1]);
        }
        clear = false;
      }
      for (const b of cast.passages.values()) {
        if (b.y === null || hidden(b.x, b.y + 1.5 * S, b.z)) continue;
        const yaw = Math.atan2(b.nx, b.nz),
          rgb = b.side ? [0.73, 0.65, 1] : [0.56, 0.95, 0.89];
        clear = false;
        if (b.open) {
          const y = b.y + 1.76 * S;
          draw(shape(DOOR[0]), rel(b.x, y, b.z, yaw, 0, 0, 0.62 * S, 0.87 * S, S), [0.56, 0.95, 0.89]);
          draw(shape(DOOR[1]), rel(b.x, y, b.z, yaw, 0, 0, 0.6 * S, 0.85 * S, S), [0.73, 0.65, 1]);
        } else {
          draw(shape(DOOR[1]), rel(b.x, b.y + 1.45 * S, b.z, pt * 0.7, pt * 0.4, 0, 0.26 * S), [0.93, 1, 1]);
          draw(shape(DOOR[2]), rel(b.x, b.y + 1.45 * S, b.z, pt, 0, 0, 0.5 * S, 0.7 * S, 0.5 * S), rgb);
        }
      }
      if (c) {
        const g = (c.shape ??= ring(c.radius, 0.35, true, 64, 8));
        draw(shape(g), rel(c.x, c.y + (2 + Math.sin(pt * 2) * 1.2) * S, c.z, 0, 0, 0, S), [0.36, 1, 0.75]);
        draw(shape(DOOR[2]), rel(c.x, c.y + 60 * S, c.z, 0, 0, 0, S, 120 * S, S), [0.36, 1, 0.75]);
        clear = false;
      }
      for (const q of cast.people.values()) {
        const d = Math.hypot(q.x - eye[0], q.z - eye[2]) / S;
        if (d > 1500 || q.out >= 1 || hidden(q.x, q.y + 1.2 * S, q.z)) continue;
        const hop = now < q.wave && !q.sit ? Math.abs(Math.sin(now / 220)) * 0.06 * S : 0,
          M = rel(q.x, q.y + hop, q.z, Math.atan2(q.dx, q.dz), 0, 0, S),
          rgb = hsl(q.hue, 0.8, 0.66);
        clear = false;
        drawn.people++;
        if (d > 45 && !q.sit) draw(shape(FAR), M, rgb, q.show);
        else
          for (const [part, ...j] of joints({
            walk: q.walk,
            phase: q.phase,
            sit: q.sit,
            wave: now < q.wave ? now / 1000 : 0
          }))
            draw(shape(BODY[part]), mul(M, limb(...j)), rgb, q.show);
      }
      gl.depthMask(false);
      for (const v of cast.rides.values()) {
        if (v.veil <= 0.01 || hidden(v.x, v.y + S, v.z)) continue;
        const d = model(v.what),
          M = rel(v.x, v.y, v.z, Math.atan2(v.dx, v.dz), (-v.pitch * Math.PI) / 180, (v.roll * Math.PI) / 180, S);
        draw(shape(d), M, hsl(v.hue, 0.8, 0.62), (v.what.shape === 'race' ? 0.5 : 0.26) * v.alpha * v.veil);
        draw(shape(d, true), M, hsl(v.hue, 0.8, 0.8), (0.8 + 0.12 * Math.sin(pt * 2.2)) * v.alpha * v.veil);
        clear = false;
        drawn.rides++;
      }
      gl.depthMask(true);
      gl.bindVertexArray(null);
    },
    /** Takes the layer away again. */
    dispose() {
      canvas.removeEventListener('webglcontextlost', lost);
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      gl = null;
      canvas.remove();
      cast.dispose();
    }
  };
}
const DOOR = [ring(1.9, 0.09), ring(1.72, 0.03), ring(0.25, 0.25, false, 8, 6)];
