// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// A race across versions of the same place. You drive in this world, others drive the same course at the same second in theirs,
// and everybody sees everybody. One call and one line in the loop; the world itself stays as it is:
//   const race = createRace(link, { THREE, scene, camera: () => camera, ground });
//   if (race.update(dt)) { me.x = race.me.x; me.z = race.me.z; … } else { your own controls and camera }
// While update() answers true, the person sits in a race car and the SDK moves car and camera. Afterwards they stand where the car stopped.
// The course comes from "race" in web3d.json. Its whole width has to be free: nobody can leave it, so no wall of yours is ever in the way.
import { inWorld } from './course.js';
import { BODY, joints, ring } from './models.js';
import { paintOf, raceCar } from './racecar.js';
import { angle, drive } from './raceway.js';

const WORDS = {
  en: {
    lap: 'Lap',
    best: 'Best time',
    none: 'No time yet. Set the first one.',
    go: 'GO',
    brake: 'Drift',
    own: 'You, best run',
    finish: 'Finished',
    record: 'New best time'
  },
  de: {
    lap: 'Runde',
    best: 'Bestzeit',
    none: 'Noch keine Zeit. Fahr die erste.',
    go: 'LOS',
    brake: 'Drift',
    own: 'Du, beste Fahrt',
    finish: 'Im Ziel',
    record: 'Neue Bestzeit'
  },
  ku: {
    lap: 'Dor',
    best: 'Dema herî baş',
    none: 'Hîn dem tune. Ya yekem tu çêke.',
    go: 'DE HERE',
    brake: 'Drift',
    own: 'Tu, ajotina herî baş',
    finish: 'Gihîşt dawiyê',
    record: 'Dema nû ya herî baş'
  }
};
const HOLD = 5.5,
  TRAIL = 34,
  MINT = 0x8ff3e4,
  VIOLET = 0xb9a6ff;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
  mix = (a, b, k) => a + (b - a) * k,
  soft = (k) => k * k * (3 - 2 * k);
export const clockText = (ms) =>
  `${Math.floor(ms / 60000)}:${((Math.floor(ms / 10) / 100) % 60).toFixed(2).padStart(5, '0')}`;

/**
 * @param o.THREE    the world's Three.js
 * @param o.camera   () => the camera to move
 * @param o.ground   (x, z, h) => ground height in the world
 * @param o.basic    (params) => an unlit material that fits the world's render pipeline (optional)
 * @param o.car      (hue) => Object3D, your own look for the cars that race in your world: metres, front +z, at most 2 × 1.3 × 4.8 (optional)
 * @param o.vr       what createVR() returned, if the world has it: then its hands steer and the headset stays the camera
 */
export function createRace(link, { THREE, scene, camera, ground, basic = null, car = null, vr = null }) {
  const conf = link.cfg.games?.find((g) => g.id === 'race' && g.line);
  if (!conf) return { me: null, on: false, course: null, update: () => false, dispose() {} };
  const unit = link.frame.unit ?? 1,
    S = 1 / unit,
    course = inWorld(link, conf),
    game = link.game('race'),
    pad = link.pad ?? { on: false, steer: 0, down() {}, show() {}, buzz() {} },
    words = () => WORDS[link.pass?.lang] ?? WORDS.en,
    calm = matchMedia('(prefers-reduced-motion: reduce)').matches,
    touch = matchMedia('(pointer: coarse)').matches,
    trash = new Set(),
    keep = (x) => {
      trash.add(x);
      return x;
    };
  const root = new THREE.Group();
  root.name = 'web3d-race';
  root.scale.setScalar(S);
  scene.add(root);
  const high = (x, z, y = 0) => ground(x * S, z * S, y * S) * unit,
    group = (...kids) => {
      const g = new THREE.Group();
      if (kids.length) g.add(...kids);
      root.add(g);
      return g;
    };
  const flat = (p) => {
      const m = keep(basic ? basic(p) : new THREE.MeshBasicMaterial({ fog: false }));
      for (const [k, v] of Object.entries(p))
        if (k === 'color') m.color.set(v);
        else m[k] = v;
      return m;
    },
    hue = (h, s, l) => new THREE.Color().setHSL((h % 360) / 360, s, l);
  const geo = ({ tri, shade = null, uv = null, size = 3 }) => {
      const g = keep(new THREE.BufferGeometry());
      g.setAttribute('position', new THREE.BufferAttribute(tri, 3));
      if (shade) g.setAttribute('color', new THREE.BufferAttribute(shade, size));
      if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      return g;
    },
    mesh = (g, m, order = 0) => {
      const o = new THREE.Mesh(g, m);
      o.frustumCulled = false;
      o.renderOrder = order;
      return o;
    },
    glass = { transparent: true, depthWrite: false, side: THREE.DoubleSide };

  // ---- The course: two rails of light with arrows that run along on the shared clock, and a glow on the ground
  const arrows = (() => {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 32;
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(255,255,255,.30)';
    g.fillRect(0, 0, 128, 32);
    g.fillStyle = '#fff';
    g.fillRect(0, 0, 128, 3);
    g.fillRect(0, 29, 128, 3);
    g.beginPath();
    for (const [x, y] of [
      [20, 3],
      [54, 3],
      [78, 16],
      [54, 29],
      [20, 29],
      [44, 16]
    ])
      g.lineTo(x, y);
    g.fill();
    const t = keep(new THREE.CanvasTexture(c));
    t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  })();
  const strip = (row, close = true) => {
    const tri = [],
      uv = [],
      shade = [],
      n = close ? course.n : course.n - 1;
    let a = row(0);
    for (let i = 1; i <= n; i++) {
      const b = row(i);
      for (const [r, k] of [
        [a, 0],
        [b, 0],
        [b, 1],
        [a, 0],
        [b, 1],
        [a, 1]
      ]) {
        tri.push(...r[k].p);
        uv.push(r[k].u, k);
        shade.push(1, 1, 1, r[k].a ?? 1);
      }
      a = b;
    }
    return geo({ tri: new Float32Array(tri), uv: new Float32Array(uv), shade: new Float32Array(shade), size: 4 });
  };
  const rails = [
    [-1, MINT],
    [1, VIOLET]
  ].flatMap(([side, color]) => {
    const at = (i, off, y, a) => {
        const s = i * course.step,
          w = course.at(s, side * off);
        return { p: [w.x, high(w.x, w.z) + y, w.z], u: s / 4.2, a };
      },
      half = course.width / 2;
    const wall = mesh(
        strip((i) => [at(i, half, 0.1), at(i, half, 0.62)]),
        flat({ color, map: arrows, vertexColors: true, ...glass }),
        5
      ),
      glow = mesh(
        strip((i) => [at(i, half, 0.05, 0.55), at(i, half - 1.5, 0.05, 0)]),
        flat({ color, vertexColors: true, ...glass }),
        4
      );
    root.add(wall, glow);
    return [wall, glow];
  });

  // ---- Start line with a banner that carries the best time
  const start = course.at(0),
    sy = high(start.x, start.z),
    yaw = Math.atan2(start.dx, start.dz),
    board = document.createElement('canvas'),
    pen = board.getContext('2d');
  board.width = 1024;
  board.height = 192;
  const sheet = keep(new THREE.CanvasTexture(board));
  sheet.colorSpace = THREE.SRGBColorSpace;
  sheet.anisotropy = 4;
  const banner = (() => {
    const w = course.width + 1.6,
      gate = group();
    gate.position.set(start.x, sy, start.z);
    gate.rotation.y = yaw + Math.PI;
    const post = flat({ color: 0x0b1622 }),
      light = flat({ color: MINT }),
      bar = (a, b, c, x, y, z, m) => {
        const o = mesh(keep(new THREE.BoxGeometry(a, b, c)), m);
        o.position.set(x, y, z);
        gate.add(o);
      };
    for (const s of [-1, 1]) {
      bar(0.34, 6.4, 0.5, (s * w) / 2, 3.2, 0, post);
      bar(0.06, 6.2, 0.54, s * (w / 2 - 0.19), 3.2, 0, light);
    }
    bar(w, 0.12, 0.5, 0, 6.42, 0, light);
    for (const s of [1, -1]) {
      const p = mesh(
        keep(new THREE.PlaneGeometry(w - 0.34, ((w - 0.34) * 192) / 1024)),
        flat({ color: 0xffffff, map: sheet })
      );
      p.position.set(0, 6.36 - ((w - 0.34) * 96) / 1024, s * 0.2);
      p.rotation.y = s > 0 ? 0 : Math.PI;
      gate.add(p);
    }
    const tri = [],
      col = [];
    const N = Math.round(course.width / 0.9),
      q = course.width / N;
    for (let i = 0; i < N; i++)
      for (let j = 0; j < 2; j++) {
        const x = -course.width / 2 + i * q,
          z = (j - 1) * q,
          v = (i + j) % 2 ? 1 : 0.04;
        tri.push(x, 0.07, z, x, 0.07, z + q, x + q, 0.07, z + q, x, 0.07, z, x + q, 0.07, z + q, x + q, 0.07, z);
        for (let k = 0; k < 6; k++) col.push(v, v, v);
      }
    gate.add(
      mesh(
        geo({ tri: new Float32Array(tri), shade: new Float32Array(col) }),
        flat({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide }),
        3
      )
    );
    return gate;
  })();
  let drawn = null;
  function sign(lights) {
    const b = game.state?.best,
      key = JSON.stringify([b, lights, link.pass?.lang]);
    if (key === drawn) return;
    drawn = key;
    const g = pen;
    g.fillStyle = '#07121c';
    g.fillRect(0, 0, 1024, 192);
    g.textBaseline = 'middle';
    if (lights !== null)
      for (let i = 0; i < 3; i++) {
        g.beginPath();
        g.arc(362 + i * 150, 96, 54, 0, 7);
        g.fillStyle = lights < 0 ? '#8ff3e4' : i < 3 - lights ? '#ff4f9a' : '#1b2b3a';
        g.fill();
      }
    else {
      g.textAlign = 'left';
      g.fillStyle = '#8ff3e4';
      g.font = '600 44px system-ui';
      g.fillText(words().best, 48, 58, 600);
      g.fillStyle = '#fff';
      if (b) {
        g.font = '700 66px system-ui';
        g.fillText(b.name, 48, 128, 590);
        g.textAlign = 'right';
        g.font = '700 118px system-ui';
        g.fillText(clockText(b.ms), 980, 102, 380);
      } else {
        g.font = '600 52px system-ui';
        g.fillText(words().none, 48, 126, 930);
      }
    }
    sheet.needsUpdate = true;
  }

  // ---- Gates: the next three glow, the one you pass flies apart
  const hoopGeo = geo(ring(course.width / 2 + 0.7, 0.11, false, 64, 6)),
    hoops = [0, 1, 2, 3].map(() => {
      const o = mesh(hoopGeo, flat({ color: MINT, ...glass }), 6);
      o.visible = false;
      root.add(o);
      return o;
    }),
    burst = { o: hoops[3], k: 1 };
  const stand = (o, s) => {
    const w = course.at(s);
    o.position.set(w.x, high(w.x, w.z), w.z);
    o.rotation.y = Math.atan2(w.dx, w.dz);
  };

  // ---- Cars
  const shape = raceCar(),
    parts = { body: geo(shape.body), dark: geo(shape.dark), glow: geo(shape.glow) },
    lines = keep(new THREE.BufferGeometry());
  lines.setAttribute('position', new THREE.BufferAttribute(shape.line, 3));
  let sitting = null;
  /** The person at the wheel, as one still shape. */
  const driver = () => {
    if (sitting) return sitting;
    const tri = [],
      shade = [],
      m = new THREE.Matrix4(),
      e = new THREE.Euler(),
      v = new THREE.Vector3();
    for (const [part, x, y, z, a, b] of joints({ sit: 'car' })) {
      const p = BODY[part];
      m.makeRotationFromEuler(e.set(a, 0, b)).setPosition(x, y, z);
      for (let i = 0; i < p.tri.length; i += 3) {
        v.fromArray(p.tri, i).applyMatrix4(m);
        tri.push(v.x, v.y, v.z);
      }
      shade.push(...p.shade);
    }
    return (sitting = geo({ tri: new Float32Array(tri), shade: new Float32Array(shade) }));
  };
  function build(h, kind) {
    // 'car' solid, 'ghost' an earlier run
    const g = group(),
      own = [];
    g.rotation.order = 'YXZ';
    const mat = (p) => {
      const m = flat(p);
      own.push(m);
      return m;
    };
    if (kind === 'ghost')
      g.add(
        mesh(parts.body, mat({ color: hue(h, 0.5, 0.8), vertexColors: true, opacity: 0.2, ...glass }), 8),
        mesh(parts.dark, mat({ color: hue(h, 0.5, 0.7), opacity: 0.1, ...glass }), 8),
        (() => {
          const l = new THREE.LineSegments(
            lines,
            mat({ color: hue(h, 0.6, 0.9), opacity: 0.45, transparent: true, depthWrite: false })
          );
          l.frustumCulled = false;
          l.renderOrder = 9;
          return l;
        })()
      );
    else if (car) {
      const o = car(h);
      g.add(o);
    } else {
      const c = hue(h, 0.86, 0.46),
        skin = geo({ tri: shape.body.tri, shade: paintOf(shape.body.tri, [c.r, c.g, c.b]) });
      own.push(skin);
      g.add(
        mesh(skin, mat({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide })),
        mesh(parts.dark, mat({ color: 0x222d3a, vertexColors: true, side: THREE.DoubleSide })),
        mesh(parts.glow, mat({ color: hue(h, 1, 0.86) }))
      );
    }
    if (kind === 'car') {
      const s = mesh(shadowGeo, shadow, 2);
      s.position.y = 0.035;
      g.add(s);
    }
    return {
      g,
      own,
      h,
      free() {
        root.remove(g);
        for (const m of own) {
          m.dispose();
          trash.delete(m);
        }
      }
    };
  }
  const shadowGeo = keep(new THREE.PlaneGeometry(2.9, 5.6).rotateX(-Math.PI / 2)),
    shadow = (() => {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d'),
        f = g.createRadialGradient(64, 64, 18, 64, 64, 64);
      f.addColorStop(0, 'rgba(0,0,0,.62)');
      f.addColorStop(0.55, 'rgba(0,0,0,.42)');
      f.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = f;
      g.fillRect(0, 0, 128, 128);
      return flat({ color: 0xffffff, map: keep(new THREE.CanvasTexture(c)), transparent: true, depthWrite: false });
    })();
  /** Two ribbons of light behind a car, in every world and in the colour of its driver. */
  function trail(h) {
    const n = TRAIL,
      pos = new Float32Array(n * 4 * 3),
      col = new Float32Array(n * 4 * 4).fill(1),
      idx = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) col[(i * 4 + j) * 4 + 3] = 0;
    for (let i = 0; i < n - 1; i++)
      for (const j of [0, 2]) {
        const a = i * 4 + j;
        idx.push(a, a + 1, a + 5, a, a + 5, a + 4);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 4));
    g.setIndex(idx);
    const m = flat({ color: hue(h, 1, 0.72), vertexColors: true, ...glass }),
      o = mesh(g, m, 7),
      dots = [];
    root.add(o);
    return {
      put(x, y, z, dx, dz) {
        const p = dots[0];
        if (p && Math.hypot(p[0] - x, p[2] - z) > 25) dots.length = 0;
        if (!dots[1] || Math.hypot(dots[1][0] - x, dots[1][2] - z) > 0.8) dots.unshift([]);
        dots[0] = [x - dx * 2.1, y, z - dz * 2.1, dx, dz];
        if (dots.length > n) dots.length = n;
        let far = 0;
        for (let i = 0; i < n; i++) {
          const at = Math.min(i, dots.length - 1),
            [a, b, c, u, w] = dots[at],
            v = dots[Math.max(0, at - 1)];
          if (at === i) far += Math.hypot(a - v[0], c - v[2]);
          const fade = i ? Math.max(0, 1 - far / 20) ** 1.8 * 0.8 : 0.8;
          for (let j = 0; j < 4; j++) col[(i * 4 + j) * 4 + 3] = i < dots.length - 1 ? fade : 0;
          [0.72, 0.9, -0.9, -0.72].forEach((k, j) => {
            const q = (i * 4 + j) * 3;
            pos[q] = a + w * k;
            pos[q + 1] = b + 0.42;
            pos[q + 2] = c - u * k;
          });
        }
        g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true;
      },
      free() {
        root.remove(o);
        g.dispose();
        m.dispose();
        trash.delete(m);
      }
    };
  }
  const cars = new Map(),
    trails = new Map(),
    ghosts = [];

  // ---- What the driver reads. Kept to the edges, the middle belongs to the road.
  const hud = document.createElement('div');
  hud.style.cssText =
    'position:fixed;inset:0;pointer-events:none;z-index:41;font:600 15px/1.2 system-ui;color:#fff;display:none;user-select:none;-webkit-user-select:none;touch-action:none;text-shadow:0 1px 3px rgba(0,0,0,.75),0 0 14px rgba(0,0,0,.45)';
  const bit = (css, parent = hud) => {
      const e = document.createElement('div');
      e.style.cssText = 'position:absolute;font-variant-numeric:tabular-nums;white-space:nowrap;' + css;
      parent.append(e);
      return e;
    },
    put = (e, t) => {
      if (e.textContent !== t) e.textContent = t;
    };
  const rank = bit(
      'left:max(18px,env(safe-area-inset-left));top:calc(var(--web3d-top,0px) + 12px);font-size:clamp(38px,7vmin,64px);line-height:.95;font-weight:750'
    ),
    lap = bit(
      'left:max(20px,env(safe-area-inset-left));top:calc(var(--web3d-top,0px) + 16px + clamp(38px,7vmin,64px));font-size:16px'
    ),
    time = bit(
      'right:max(18px,env(safe-area-inset-right));top:calc(var(--web3d-top,0px) + 14px);font-size:clamp(24px,4.4vmin,38px);font-weight:700;text-align:right'
    ),
    speed = bit(
      'left:50%;bottom:calc(18px + env(safe-area-inset-bottom));transform:translateX(-50%);font-size:clamp(28px,5vmin,46px);font-weight:750;text-align:center'
    ),
    big = bit(
      'left:50%;top:36%;transform:translate(-50%,-50%);font-size:clamp(96px,26vmin,230px);line-height:1;font-weight:800;text-align:center'
    ),
    under = bit(
      'left:50%;top:calc(36% + clamp(64px,16vmin,140px));transform:translateX(-50%);font-size:clamp(20px,4vmin,34px);color:#8ff3e4'
    );
  const pedal = bit(
      'right:max(22px,env(safe-area-inset-right));bottom:calc(26px + env(safe-area-inset-bottom));width:92px;height:92px;border-radius:50%;display:none;align-items:center;justify-content:center;pointer-events:auto;touch-action:none;background:rgba(7,18,28,.42);box-shadow:inset 0 0 0 2px rgba(143,243,228,.8);font-size:16px'
    ),
    bar = bit(
      'width:150px;height:44px;margin:-22px 0 0 -75px;border-radius:22px;background:rgba(7,18,28,.3);box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.4);display:none'
    ),
    knob = bit('left:53px;top:0;width:44px;height:44px;border-radius:50%;background:#8ff3e4', bar);
  document.body.append(hud);
  const names = new Map(),
    label = (key, text, x, y, z) => {
      let e = names.get(key);
      if (!e)
        names.set(
          key,
          (e = bit(
            'left:0;top:0;font-size:12px;padding:2px 9px;border-radius:99px;background:rgba(8,14,28,.6);text-shadow:none'
          ))
        );
      put(e, text);
      const c = camera(),
        v = probe.set(x * S, y * S, z * S).project(c),
        back = c.matrixWorldInverse.elements;
      const zv = back[2] * x * S + back[6] * y * S + back[10] * z * S + back[14];
      e.style.display = zv > 0 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1 ? 'none' : '';
      e.style.transform = `translate(${(((v.x + 1) / 2) * innerWidth).toFixed(1)}px,${(((1 - v.y) / 2) * innerHeight).toFixed(1)}px) translate(-50%,-100%)`;
    },
    probe = new THREE.Vector3();
  let sound = null;
  const beep = (f, len = 0.16, gain = 0.09) => {
    try {
      sound ??= new AudioContext();
      const t = sound.currentTime,
        o = sound.createOscillator(),
        g = sound.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(gain, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g).connect(sound.destination);
      o.start(t);
      o.stop(t + len + 0.02);
    } catch {
      /* no sound here */
    }
  };

  // ---- Controls. While someone races, keys and fingers belong to the car and never reach the world underneath.
  const keys = {},
    fingers = new Map();
  let on = false,
    wheel = 0,
    held = false;
  const heard = [];
  const hear = (type, fn) => {
    const f = (e) => {
      if (on) {
        if (fn(e) !== false) e.stopImmediatePropagation();
      }
    };
    addEventListener(type, f, { capture: true, passive: false });
    heard.push([type, f]);
  };
  hear('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.code === 'Escape' || e.code === 'Tab') return false;
    keys[e.code] = true;
    if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
  });
  const lift = (e) => {
    keys[e.code] = false;
  };
  addEventListener('keyup', lift, true);
  const off = () => {
    for (const k in keys) keys[k] = false;
    fingers.clear();
    wheel = 0;
    held = false;
    bar.style.display = 'none';
  };
  addEventListener('blur', off);
  hear('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    e.preventDefault();
    if (e.target === pedal) {
      held = true;
      fingers.set(e.pointerId, null);
      pedal.style.background = 'rgba(143,243,228,.5)';
      return;
    }
    fingers.set(e.pointerId, e.clientX);
    bar.style.display = '';
    bar.style.left = e.clientX + 'px';
    bar.style.top = e.clientY + 'px';
    knob.style.transform = '';
  });
  hear('pointermove', (e) => {
    const x = fingers.get(e.pointerId);
    if (x == null) return;
    const d = clamp((e.clientX - x) / 53, -1, 1);
    if (Math.abs(e.clientX - x) > 62) fingers.set(e.pointerId, e.clientX - Math.sign(e.clientX - x) * 62);
    wheel = -Math.sign(d) * Math.max(0, Math.abs(d) - 0.05) ** 1.25;
    knob.style.transform = `translateX(${(d * 53).toFixed(1)}px)`;
  });
  const release = (e) => {
    if (!fingers.has(e.pointerId)) return false;
    if (fingers.get(e.pointerId) === null) {
      held = false;
      pedal.style.background = 'rgba(7,18,28,.42)';
    } else {
      wheel = 0;
      bar.style.display = 'none';
    }
    fingers.delete(e.pointerId);
  };
  hear('pointerup', release);
  hear('pointercancel', release);
  for (const t of ['touchstart', 'touchmove'])
    hear(t, (e) => {
      e.preventDefault();
    });

  // ---- The drive itself
  const me = { x: 0, y: 0, z: 0, dx: 0, dz: 1 },
    P = {
      x: 0,
      z: 0,
      y: 0,
      a: 0,
      vx: 0,
      vz: 0,
      s: 0,
      off: 0,
      steer: 0,
      charge: 0,
      boost: 0,
      draft: 0,
      hit: 0,
      pitch: 0,
      roll: 0,
      way: 0
    };
  let ride = null,
    unpad = null,
    bumped = 0,
    over = 0,
    lastGate = 0,
    lastTick = null,
    unheld = null,
    fov = null,
    eye = null,
    finish = null;
  const mine = () => game.state?.racers.find((r) => r.id === link.room?.you) ?? null,
    elapsed = () => {
      const t = link.clock.ready ? link.clock.now() : null;
      return t === null || !game.state ? null : t - game.state.at;
    };
  function place(w) {
    Object.assign(P, {
      x: w.x,
      z: w.z,
      a: Math.atan2(w.dx, w.dz),
      vx: 0,
      vz: 0,
      ...course.find(w.x, w.z),
      steer: 0,
      charge: 0,
      boost: 0,
      draft: 0,
      hit: 0
    });
    P.y = high(P.x, P.z);
  }
  function step(dt, pilot) {
    const k = (keys.KeyA || keys.ArrowLeft ? 1 : 0) - (keys.KeyD || keys.ArrowRight ? 1 : 0);
    drive(P, course, dt, {
      pilot,
      hand: vr?.on ? vr.input.steer : k || wheel || pad.steer,
      help: touch || vr?.on || pad.on ? 0.62 : 0.3,
      pedal: !!(
        keys.Space ||
        keys.KeyS ||
        keys.ArrowDown ||
        keys.ShiftLeft ||
        held ||
        pad.down('drift') ||
        (vr?.on && vr.input.go < -0.3)
      )
    });
  }
  /** Others arrive a moment late. Everyone is shown where they are now: further along the course by what they drive meanwhile. */
  link.lead = (t, w) => {
    if (!t.id.startsWith('@race-') || !w.speed || t.driving) return w;
    const q = course.find(w.x * unit, w.z * unit),
      k = course.at(
        q.s + Math.min(14, (w.speed * (Math.min(450, Math.max(120, t.gap * 1.25)) + 90)) / 1000),
        clamp(q.off, -course.width / 2, course.width / 2)
      ),
      c = course.at(q.s),
      turn = Math.atan2(k.dx, k.dz) - Math.atan2(c.dx, c.dz),
      a = Math.atan2(w.dx, w.dz) + turn;
    return { ...w, x: k.x * S, z: k.z * S, dx: Math.sin(a), dz: Math.cos(a) };
  };
  link.tint = (id) =>
    ['count', 'run', 'done'].includes(game.state?.phase)
      ? (game.state.racers.find((r) => r.id === id)?.hue ?? null)
      : null; // colours differ within a race
  const racing = () => link.movers().filter((t) => t.id.startsWith('@race-') && t.what && t.by.some(Boolean));

  async function fetchGhosts() {
    const at = game.state.at,
      r = await game.act('ghosts');
    if (!r.ok || game.state?.at !== at) return;
    clearGhosts();
    if (r.record)
      ghosts.push({ ...r.record, name: r.record.mine ? words().own : r.record.name, ...build(r.record.hue, 'ghost') });
    if (r.own) ghosts.push({ ...r.own, name: words().own, ...build(link.pass?.hue ?? 170, 'ghost') });
  }
  const clearGhosts = () => {
    ghosts.forEach((g, i) => {
      g.free();
      names.get('g' + i)?.remove();
      names.delete('g' + i);
    });
    ghosts.length = 0;
  };
  const begin = () => {
    on = true;
    off();
    over = 0;
    lastGate = 0;
    lastTick = null;
    finish = null;
    eye = null;
    const c = camera();
    fov ??= c.fov;
    hud.style.display = '';
    pedal.style.display = touch && !vr?.on ? 'flex' : 'none';
    put(pedal, words().brake);
    unpad?.();
    unpad = pad.show({ left: 'wheel', buttons: [{ id: 'drift', label: words().brake }] });
    fetchGhosts();
  };
  function end() {
    if (!on) return;
    on = false;
    off();
    hud.style.display = 'none';
    unheld?.();
    unheld = null;
    unpad?.();
    unpad = null;
    const c = camera();
    if (fov !== null && !vr?.on) {
      c.fov = fov;
      c.updateProjectionMatrix();
    }
    fov = null;
    clearGhosts();
    if (ride?.seat != null) ride.leave();
    ride = null;
  }

  function film(dt, t) {
    // chase camera, before the start and after the finish one calm turn around the car
    if (vr?.on) return;
    const c = camera(),
      v = Math.hypot(P.vx, P.vz),
      slim = Math.max(1, 1.25 / Math.max(0.5, c.aspect)),
      va = v > 3 ? Math.atan2(P.vx, P.vz) : P.a,
      a = P.a + angle(va - P.a) * 0.55,
      back = (5.6 + v * 0.035) * mix(1, slim, 0.55),
      up = 2.15 + 0.35 * (slim - 1);
    let x = P.x - Math.sin(a) * back,
      z = P.z - Math.cos(a) * back,
      y = P.y + up,
      lx = P.x + Math.sin(P.a) * 5,
      lz = P.z + Math.cos(P.a) * 5,
      ly = P.y + 1.1;
    const k =
      t === null
        ? 0
        : t < 0
          ? soft(clamp((-t / 1000 - 2.4) / 3, 0, 1))
          : over && !calm
            ? soft(clamp((over - 0.4) / 2, 0, 1))
            : 0;
    if (k > 0 && !calm) {
      const side = P.off > 0 ? -1 : 1,
        w = course.at(
          P.s + mix(-back, 8.5, k),
          clamp(P.off + side * Math.sin(k * Math.PI) * 3.6, 0.6 - course.width / 2, course.width / 2 - 0.6)
        ),
        n = Math.min(1, k * 4);
      /* around the car, but always above the course, where nothing stands */ x = mix(x, w.x, n);
      z = mix(z, w.z, n);
      y -= k * 0.75;
      lx = mix(lx, P.x, k);
      lz = mix(lz, P.z, k);
      ly = mix(ly, P.y + 0.7, k);
    }
    if (!eye) eye = { x, y, z, lx, ly, lz };
    const q = 1 - Math.exp(-dt * 14),
      w = 1 - Math.exp(-dt * 9);
    eye.x = mix(eye.x, x, q);
    eye.z = mix(eye.z, z, q);
    eye.y = mix(eye.y, y, w);
    eye.lx = mix(eye.lx, lx, w * 1.05);
    eye.lz = mix(eye.lz, lz, w * 1.05);
    eye.ly = mix(eye.ly, ly, w);
    const j = calm ? 0 : P.hit * 0.12,
      n = performance.now();
    const floor = high(eye.x, eye.z, eye.y) + 0.7;
    c.position.set((eye.x + Math.sin(n / 17) * j) * S, (Math.max(eye.y, floor) + Math.sin(n / 13) * j) * S, eye.z * S);
    c.up.set(0, 1, 0);
    c.lookAt(eye.lx * S, eye.ly * S, eye.lz * S);
    const f = clamp((c.aspect < 1 ? 74 : 60) + (calm ? 0 : v * 0.42 + (P.boost ? 5 : 0)), 50, 86);
    if (Math.abs(c.fov - f) > 0.05) {
      c.fov = mix(c.fov, f, 1 - Math.exp(-dt * 5));
      c.updateProjectionMatrix();
    }
    c.updateMatrixWorld();
  }

  const api = {
    root,
    course,
    me,
    get on() {
      return on;
    },
    get car() {
      return P;
    },
    get ghosts() {
      return ghosts.length;
    },
    keys,
    /** Ask for a place on the grid. The button of the Web3D.World display does the same. */
    join: () => game.act('join'),
    leave: () => {
      end();
      return game.act('leave');
    },
    /** Call once per frame. True: the person is racing, car and camera are taken care of. */
    update(dt) {
      dt = Math.min(dt, 0.1);
      const st = game.state,
        r = mine(),
        t = elapsed(),
        live = st && (st.phase === 'count' || st.phase === 'run');
      if (!st) {
        if (on) end();
        return false;
      }
      // In or out
      if (r && !r.out && st.phase === 'count' && t !== null) {
        const x = link.thing(`@race-${r.slot}`);
        if (x.seat === 0) {
          ride = x;
          link.sat = x;
          if (!on || over) {
            clearGhosts();
            on = false;
            begin();
            place(course.slot(r.slot));
            unheld?.();
            unheld = x.on((q, why) => {
              if (why === 'held') {
                const w = q.where();
                if (w) {
                  const v = Math.hypot(P.vx, P.vz) * 0.6;
                  place({ x: w.x * unit, z: w.z * unit, dx: w.dx, dz: w.dz });
                  P.vx = Math.sin(P.a) * v;
                  P.vz = Math.cos(P.a) * v;
                }
              }
            });
          }
        }
      }
      if (on && !over && (!r || r.out || r.time !== null || ride?.seat == null)) {
        over = 0.001;
        finish = r;
        if (r?.time != null) {
          put(big, clockText(r.time));
          big.style.fontSize = 'clamp(54px,13vmin,120px)';
          put(under, r.record ? words().record : words().finish);
          beep(1320, 0.5);
        }
      }
      if (on && over) {
        over += dt;
        if (over > (finish?.time != null ? HOLD : 0.4) || ride?.seat == null) end();
      }

      // Lights, rails, sign
      const wait = st.phase === 'count' && t !== null ? -t / 1000 : null,
        tick = wait !== null && wait < 3.05 ? Math.ceil(wait) : null;
      sign(wait !== null && wait <= 4 ? clamp(Math.ceil(wait), 0, 3) : st.phase === 'run' && t < 1800 ? -1 : null);
      arrows.offset.x = -(((link.time() ?? performance.now() / 1000) * (live ? 1.1 : 0.25)) % 1);
      const glow = live ? 1 : 0.34;
      rails.forEach((m, i) => {
        m.material.opacity = mix(m.material.opacity, (i % 2 ? 0.75 : 0.95) * glow, 1 - Math.exp(-dt * 4));
      });

      if (on) {
        const pilot = !!over;
        if (st.phase === 'run' || pilot)
          for (let left = dt; left > 0; left -= 1 / 90) step(Math.min(left, 1 / 90), pilot);
        if (P.hit > 0.25 && P.hit > bumped) pad.buzz(20 + P.hit * 60);
        bumped = P.hit;
        P.y = mix(P.y, high(P.x, P.z, P.y), 1 - Math.exp(-dt * 25));
        const l = 1.5,
          up = (k) => high(P.x + Math.sin(P.a) * k, P.z + Math.cos(P.a) * k, P.y);
        P.pitch = mix(P.pitch, Math.atan2(up(l) - up(-l), 2 * l), 1 - Math.exp(-dt * 10));
        P.roll = mix(P.roll, P.steer * Math.min(1, Math.hypot(P.vx, P.vz) / 25) * -0.05, 1 - Math.exp(-dt * 8));
        Object.assign(me, { x: P.x * S, y: P.y * S, z: P.z * S, dx: Math.sin(P.a), dz: Math.cos(P.a) });
        ride?.drive(me.x, me.y, me.z, me.dx, me.dz, {
          pitch: (P.pitch * 180) / Math.PI,
          roll: (P.roll * 180) / Math.PI,
          up: 0
        });
      }

      // Everybody's car: solid if they drive in this world, next door they are drawn by the presence as holograms. The ribbons of light are the same everywhere.
      const seen = new Set(),
        who = new Map(st.racers.map((x) => [x.id, x])),
        others = [];
      P.draft = mix(P.draft, P.slip ? 1 : 0, 1 - Math.exp(-dt * 3));
      P.slip = false;
      for (const x of racing()) {
        const key = x.world + x.id,
          h = who.get(x.by[0])?.hue ?? 170,
          self = on && x === ride,
          w = self
            ? { x: P.x, z: P.z, dx: me.dx, dz: me.dz, pitch: (P.pitch * 180) / Math.PI, roll: (P.roll * 180) / Math.PI }
            : (() => {
                const q = x.where(),
                  p = q && link.lead(x, q);
                return p && { ...p, x: p.x * unit, z: p.z * unit };
              })();
        if (!w) continue;
        seen.add(key);
        const y = self ? P.y : high(w.x, w.z);
        let k = cars.get(key);
        if (!x.foreign) {
          if (!k || k.h !== h) {
            k?.free();
            cars.set(key, (k = build(h, 'car')));
            if (self && !car) {
              const p = flat({ color: hue(h, 0.35, 0.82), vertexColors: true }),
                d = mesh(driver(), p);
              k.own.push(p);
              d.position.set(0, -0.04, -0.35);
              k.g.add(d);
            }
          }
          k.g.position.set(w.x, y, w.z);
          k.g.rotation.set((-w.pitch * Math.PI) / 180, Math.atan2(w.dx, w.dz), (w.roll * Math.PI) / 180);
        }
        let tr = trails.get(key);
        if (!tr || tr.h !== h) {
          tr?.free();
          trails.set(key, (tr = { h, ...trail(h) }));
        }
        tr.put(w.x, y, w.z, w.dx, w.dz);
        if (!self) {
          const q = course.find(w.x, w.z),
            g = who.get(x.by[0]);
          if (g) others.push({ way: course.way(g.gate, q.s), g });
          const d = course.between(P.s, q.s);
          if (on && d > 3 && d < 14 && Math.abs(q.off - P.off) < 1.7 && Math.hypot(P.vx, P.vz) > 14) P.slip = true;
        } // slipstream works across worlds
      }
      for (const m of [cars, trails])
        for (const [k, v] of m)
          if (!seen.has(k)) {
            v.free();
            m.delete(k);
          }
      ghosts.forEach((g, i) => {
        const e = Math.max(0, t ?? 0) / 10,
          W = g.way;
        let j = g.j ?? 0;
        while (j < W.length - 2 && W[j + 1][0] < e) j++;
        g.j = j;
        const a = W[j],
          b = W[Math.min(j + 1, W.length - 1)],
          k = b[0] > a[0] ? clamp((e - a[0]) / (b[0] - a[0]), 0, 1) : 0,
          w = course.at(mix(a[1], b[1], k) / 10, mix(a[2], b[2], k) / 10),
          y = high(w.x, w.z);
        g.g.visible = e < W.at(-1)[0] + 40;
        g.g.position.set(w.x, y, w.z);
        g.g.rotation.set(0, Math.atan2(w.dx, w.dz), 0);
        label('g' + i, g.name, w.x, y + 1.5, w.z);
        if (!g.g.visible) names.get('g' + i).style.display = 'none';
      });

      // Gates and display
      const show = on && !over && st.phase === 'run',
        next = r?.gate ?? 0;
      for (let i = 0; i < 3; i++) {
        const o = hoops[i],
          n = next + 1 + i;
        o.visible = show && n <= course.last;
        if (o.visible) {
          stand(o, n * course.gap);
          o.material.opacity = [0.95, 0.4, 0.16][i];
        }
      }
      if (show && next !== lastGate) {
        lastGate = next;
        burst.k = 0;
        stand(burst.o, next * course.gap);
        beep(next % course.gates ? 880 : 1175, 0.12, 0.045);
      }
      burst.k = Math.min(1, burst.k + dt * 2.2);
      burst.o.visible = on && burst.k < 1;
      burst.o.scale.setScalar(1 + burst.k * 0.7);
      burst.o.material.opacity = (1 - burst.k) * 0.9;
      if (on) {
        P.way = course.way(next, P.s);
        const ahead = others.filter(
            (o) =>
              (o.g.time !== null && !(r?.time < o.g.time)) ||
              (o.g.time === null && !o.g.out && r?.time == null && o.way > P.way)
          ).length,
          field = st.racers.length;
        if (!over) {
          put(rank, field > 1 ? `${ahead + 1}/${field}` : '');
          put(
            lap,
            conf.laps > 1
              ? `${words().lap} ${clamp(Math.floor(next / course.gates) + 1, 1, conf.laps)}/${conf.laps}`
              : ''
          );
          put(time, st.phase === 'run' ? clockText(Math.max(0, t)) : '');
          put(speed, st.phase === 'run' ? `${Math.round(Math.hypot(P.vx, P.vz) * 3.6)}` : '');
          speed.style.color = P.boost ? '#ff9bd8' : P.draft > 0.5 ? '#8ff3e4' : '#fff';
        } else {
          put(time, '');
          put(speed, '');
          put(rank, '');
          put(lap, '');
          pedal.style.display = 'none';
        }
        if (!over) {
          put(under, '');
          big.style.fontSize = 'clamp(96px,26vmin,230px)';
          const go = (st.phase === 'run' && t < 900) || (wait !== null && wait <= 0);
          put(big, go ? words().go : tick !== null ? String(tick) : '');
          const f = tick !== null && !go ? 1 - (wait % 1) : 0;
          big.style.opacity = go ? String(clamp(1.4 - Math.max(0, t) / 640, 0, 1)) : String(1 - f * 0.5);
          big.style.transform = `translate(-50%,-50%) scale(${calm ? 1 : (1.15 - f * 0.25).toFixed(3)})`;
          if (tick !== lastTick || (go && lastTick !== 'go')) {
            if (go) {
              beep(1046, 0.45, 0.12);
              pad.buzz(120);
              lastTick = 'go';
            } else if (tick !== null) {
              beep(523, 0.18, 0.1);
              lastTick = tick;
            }
          }
        }
        film(dt, over ? 1 : t);
      }
      root.updateMatrixWorld(true);
      return on;
    },
    dispose() {
      end();
      for (const [type, f] of heard) removeEventListener(type, f, { capture: true });
      removeEventListener('keyup', lift, true);
      removeEventListener('blur', off);
      link.lead = link.tint = null;
      for (const m of [cars, trails]) for (const v of m.values()) v.free();
      for (const x of trash) x.dispose();
      scene.remove(root);
      hud.remove();
      sound?.close();
    }
  };
  return api;
}
