// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// The same square once more, built without any engine: plain WebGL2, half metres as units, north pointing somewhere else, and a hill.
// There is no vehicle in this world. When someone next door gets into one, the SDK shows it here all the same.
import { connect, dirOf } from '/_web3d/sdk/web3d.js';
import { createMoves } from '/_web3d/sdk/moves.js';
import { createOverlay } from '/_web3d/sdk/overlay.js';

// ---- 1. The world as it works on its own
const canvas = document.body.appendChild(document.createElement('canvas')),
  gl = canvas.getContext('webgl2', { antialias: true }),
  prog = gl.createProgram();
for (const [t, s] of [
  [
    gl.VERTEX_SHADER,
    `#version 300 es
in vec3 p, n, c; uniform mat4 vp; uniform vec3 eye; out vec3 v; void main() { float d = distance(p, eye); vec3 l = c * (0.62 + 0.38 * max(0.0, dot(n, normalize(vec3(0.4, 0.8, 0.3))))); v = mix(l, vec3(0.913, 0.851, 0.812), smoothstep(80.0, 700.0, d)); gl_Position = vp * vec4(p, 1.0); }`
  ],
  [
    gl.FRAGMENT_SHADER,
    `#version 300 es
precision mediump float; in vec3 v; out vec4 o; void main() { o = vec4(v, 1.0); }`
  ]
]) {
  const x = gl.createShader(t);
  gl.shaderSource(x, s);
  gl.compileShader(x);
  gl.attachShader(prog, x);
}
gl.linkProgram(prog);
gl.useProgram(prog);
const at = (n) => gl.getUniformLocation(prog, n),
  uVP = at('vp'),
  uEye = at('eye');
/** The square is flat, behind it the ground rises by six metres. All numbers here are half metres. */
const CX = 40,
  CZ = -20,
  ground = (x, z) => {
    const k = Math.max(0, Math.min(1, (z - CZ - 70) / 120));
    return 12 * k * k * (3 - 2 * k);
  };
const data = [],
  houses = [],
  face = (a, b, c, d, n, col) => {
    for (const p of [a, b, c, a, c, d]) data.push(...p, ...n, ...col);
  };
for (let i = -40; i < 40; i++)
  for (let k = -40; k < 40; k++) {
    const P = (u, w) => {
        const x = CX + u * 15,
          z = CZ + w * 15;
        return [x, ground(x, z), z];
      },
      a = P(i, k),
      b = P(i, k + 1),
      n = [0, 0.9, (a[1] - b[1]) / 15];
    face(a, b, P(i + 1, k + 1), P(i + 1, k), n, (i + k) & 1 ? [0.8, 0.71, 0.66] : [0.83, 0.74, 0.69]);
  }
[
  [-70, 60, 26, 24, [0.7, 0.42, 0.38]],
  [-70, 20, 26, 18, [0.86, 0.72, 0.52]],
  [-70, -24, 26, 28, [0.45, 0.55, 0.6]],
  [44, 70, 24, 20, [0.62, 0.68, 0.55]],
  [60, 0, 24, 30, [0.8, 0.55, 0.48]],
  [60, -50, 24, 16, [0.55, 0.5, 0.6]]
].forEach(([x, z, w, h, c]) => {
  const a = [CX + x - w / 2, -1, CZ + z - w / 2],
    b = [CX + x + w / 2, h + ground(CX + x, CZ + z), CZ + z + w / 2],
    q = (i, j, k) => [i ? b[0] : a[0], j ? b[1] : a[1], k ? b[2] : a[2]];
  houses.push([a, b]);
  face(q(0, 1, 0), q(0, 1, 1), q(1, 1, 1), q(1, 1, 0), [0, 1, 0], c);
  face(q(0, 0, 1), q(1, 0, 1), q(1, 1, 1), q(0, 1, 1), [0, 0, 1], c);
  face(q(1, 0, 0), q(0, 0, 0), q(0, 1, 0), q(1, 1, 0), [0, 0, -1], c);
  face(q(1, 0, 1), q(1, 0, 0), q(1, 1, 0), q(1, 1, 1), [1, 0, 0], c);
  face(q(0, 0, 0), q(0, 0, 1), q(0, 1, 1), q(0, 1, 0), [-1, 0, 0], c);
});
gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
['p', 'n', 'c'].forEach((n, i) => {
  const l = gl.getAttribLocation(prog, n);
  gl.enableVertexAttribArray(l);
  gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 36, i * 12);
});
gl.enable(gl.DEPTH_TEST);
const me = { x: CX, y: 0, z: CZ, a: 0 },
  eye = [0, 0, 0],
  dir = [0, 0, 1],
  keys = {};
let each = () => {},
  moves = null;
addEventListener('keydown', (e) => {
  keys[e.code] = true;
});
addEventListener('keyup', (e) => {
  keys[e.code] = false;
});
/** Does a house stand between the eye and this point? */
const hidden = (x, y, z) =>
  houses.some(([a, b]) => {
    let t0 = 0,
      t1 = 1;
    const p = [x, y, z];
    for (let i = 0; i < 3; i++) {
      const d = p[i] - eye[i];
      if (Math.abs(d) < 1e-9) {
        if (eye[i] < a[i] || eye[i] > b[i]) return false;
        continue;
      }
      const u = (a[i] - eye[i]) / d,
        w = (b[i] - eye[i]) / d;
      t0 = Math.max(t0, Math.min(u, w));
      t1 = Math.min(t1, Math.max(u, w));
    }
    return t0 < t1;
  });

// ---- 2. The link
connect().then((link) => {
  const put = (p) => {
    [me.x, me.z] = link.local(p.lat, p.lon);
    const [dx, dz] = dirOf(link.frame, p.bearing);
    me.a = Math.atan2(dx, dz);
  };
  put(link.arrival);
  link.on('place', put);
  const presence = createOverlay(link, { camera: () => ({ eye, dir, fov: 60 }), ground, hidden });
  {
    const [dx, dz] = [Math.sin(me.a), Math.cos(me.a)],
      x = me.x - dz * 14 + dx * 18,
      z = me.z + dx * 14 + dz * 18;
    presence.placePortal(x, z, -dx, -dz, ground(x, z));
  }
  moves = createMoves(link); // jump with Space, duck with C, slap with Q
  each = (dt) => {
    link.pose(me.x, me.y, me.z, Math.sin(me.a), Math.cos(me.a));
    presence.update(dt, me);
  };
  window.web3d = { link, presence, me, ground, eye, moves };
  link.ready();
});

let last = performance.now();
const frame = (now) => {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000),
    go = ((keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0)) * dt * 12;
  last = now;
  me.a += ((keys.KeyA || keys.ArrowLeft ? 1 : 0) - (keys.KeyD || keys.ArrowRight ? 1 : 0)) * dt * 2.2;
  me.x += Math.sin(me.a) * go;
  me.z += Math.cos(me.a) * go;
  me.y = ground(me.x, me.z);
  const W = Math.round(innerWidth * devicePixelRatio),
    H = Math.round(innerHeight * devicePixelRatio);
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  eye[0] = me.x;
  eye[1] = me.y + 3.3 + ((moves?.up ?? 0) - (moves?.low ?? 0)) * 2;
  /* half metres */ eye[2] = me.z;
  dir[0] = Math.sin(me.a);
  dir[1] = 0;
  dir[2] = Math.cos(me.a);
  const f = 1 / Math.tan(Math.PI / 6),
    n = 0.2,
    F = 4000,
    [dx, , dz] = dir,
    s = [-dz, 0, dx],
    t = (v) => -(v[0] * eye[0] + v[1] * eye[1] + v[2] * eye[2]),
    a = (f * H) / W,
    z = (F + n) / (n - F),
    w = (2 * F * n) / (n - F);
  gl.viewport(0, 0, W, H);
  gl.clearColor(0.913, 0.851, 0.812, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.uniform3fv(uEye, eye);
  gl.uniformMatrix4fv(uVP, false, [
    a * s[0],
    0,
    -z * dx,
    dx,
    0,
    f,
    0,
    0,
    a * s[2],
    0,
    -z * dz,
    dz,
    a * t(s),
    f * -eye[1],
    -z * t(dir) + w,
    t(dir)
  ]);
  gl.drawArrays(gl.TRIANGLES, 0, data.length / 9);
  each(dt);
};
requestAnimationFrame(frame);
