// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// VR for a Three.js world, with everything Web3D.World adds: walking, turning, names, and a menu that is really there in the headset.
// The page around your world cannot be seen in a headset. So what it offers (passport, microphone, other versions, the way back) appears here inside the scene.
// Works with controllers, with bare hands, and with look-and-pinch on Vision Pro: everything can be done with a single "select".
// It never brings a second Three.js and leaves nothing behind when the session ends.
import { ICON } from './cast.js';
import { FONTS, lookOf } from './look.js';
import { seatAt, sizeOf } from './models.js';

const REACH = 10,
  PACE = 2.6,
  SNAP = Math.PI / 6,
  EYE = 0.78,
  W = 900,
  WIDE = 0.62;
const WORDS = {
  en: {
    enter: 'Enter VR',
    again: 'Continue in VR',
    no: 'VR did not start. Please try again.',
    menu: 'Menu',
    in: 'Get in',
    out: 'Get out',
    end: 'Leave VR',
    back: 'Back',
    hint: ['Point, then pinch or pull the trigger', 'You move there. The small disc opens the menu.']
  },
  de: {
    enter: 'In VR öffnen',
    again: 'In VR weitergehen',
    no: 'VR ist nicht gestartet. Bitte versuch es nochmals.',
    menu: 'Menü',
    in: 'Einsteigen',
    out: 'Aussteigen',
    end: 'VR verlassen',
    back: 'Zurück',
    hint: ['Hinzeigen, dann Finger zusammen oder Abzug', 'So gehst du dorthin. Die kleine Scheibe öffnet das Menü.']
  },
  ku: {
    enter: 'Di VR de veke',
    again: 'Di VR de bidomîne',
    no: 'VR dest pê nekir. Ji kerema xwe dîsa biceribîne.',
    menu: 'Menû',
    in: 'Siwar bibe',
    out: 'Peya bibe',
    end: 'Ji VR derkeve',
    back: 'Vegere',
    hint: [
      'Nîşan bide, paşê tiliyên xwe bigihîne hev an tetikê bikişîne',
      'Wisa tu diçî wir. Dîska biçûk menûyê vedike.'
    ]
  }
};
const phone = () =>
  /Android|iPhone|iPod/.test(navigator.userAgent) && !/Quest|OculusBrowser|Pico|Wolvic|VR/i.test(navigator.userAgent);

/**
 * @param o.THREE, o.renderer, o.scene, o.camera   the world's own. The loop must run through renderer.setAnimationLoop.
 * @param o.presence  what createPresence() returned
 * @param o.ground    (x, z, h) => ground height, the same function as for createPresence
 * @param o.me        () => { x, y, z, dx, dz } where the person stands and looks, in the world's units
 * @param o.move      (x, y, z, dx, dz) => put the person there. Called every frame while they walk in VR.
 * @param o.can       (x, z) => may someone stand here? Walls and water. Everywhere, if left out.
 * @param o.use       () => get in or out of what is near, if your world has something like that
 * @param o.sharp     1 is what the headset suggests; 0.8 for heavy worlds
 */
export function createVR(
  link,
  { THREE, renderer, scene, camera, presence, ground, me, move, can = () => true, use = null, sharp = 1 }
) {
  const xr = renderer.xr,
    cast = presence.cast,
    S = 1 / (link.frame.unit ?? 1),
    V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z),
    UP = V(0, 1, 0),
    words = () => WORDS[link.pass?.lang] ?? WORDS.en;
  // The same look as the ring menu: colours, writing and corners of your world. The contrast stays.
  const look = link.look ?? lookOf(null),
    [ONE, TWO] = look.colors,
    FONT = FONTS[look.font] || 'system-ui',
    cut = (r) => (look.material === 'pixel' ? 0 : look.shape === 'angular' ? r * 0.16 : r);
  // The rig carries the camera. Inside it everything counts in metres, however large the units of the world are.
  const rig = new THREE.Group(),
    signs = new THREE.Group(),
    body = { x: 0, y: 0, z: 0, yaw: 0 },
    trash = new Set(),
    keep = (x) => {
      trash.add(x);
      return x;
    };
  rig.name = signs.name = 'web3d-vr';
  rig.scale.setScalar(S);
  const mat = (p) =>
      keep(
        new THREE.MeshBasicMaterial({
          fog: false,
          toneMapped: false,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          ...p
        })
      ),
    mesh = (g, m, order) => {
      const o = new THREE.Mesh(keep(g), m);
      o.renderOrder = order;
      o.frustumCulled = false;
      return o;
    };
  let session = null,
    before = null,
    placed = false,
    moved = false,
    last = null,
    seat = null,
    menu = null,
    shown = false,
    base = null,
    snapped = false,
    held = {},
    zones = [],
    hot = null,
    still = 0,
    seen = 0,
    since = 0;
  const input = { go: 0, steer: 0 },
    down = new Map(),
    gaps = [],
    poked = new Set();

  // ---- Things to look at. All of it lives in the rig, in metres.
  /** A small plate with text. */
  function plate(css = {}) {
    const c = document.createElement('canvas'),
      g = c.getContext('2d');
    let tex = null,
      was = null;
    const m = mat({ depthTest: css.depth ?? false }),
      o = mesh(new THREE.PlaneGeometry(1, 1), m, 60);
    o.visible = false;
    return {
      o,
      set(text, sub = '', ring = false, off = false) {
        const key = text + '|' + sub + ring + off;
        if (key === was) return;
        was = key;
        const f = `600 44px ${FONT}`,
          s = `500 32px ${FONT}`;
        g.font = f;
        let w = g.measureText(text).width;
        g.font = s;
        w = Math.min(1100, Math.max(w, sub ? g.measureText(sub).width : 0));
        const more = off ? 56 : 0,
          mid = Math.ceil(w) / 2 + 32;
        c.width = Math.ceil(w) + 64 + more;
        c.height = sub ? 130 : 78;
        g.beginPath();
        g.roundRect(4, 4, c.width - 8, c.height - 8, cut(35));
        g.fillStyle = css.fill ?? 'rgba(6,16,26,.82)';
        g.fill();
        if (ring) {
          g.lineWidth = 6;
          g.strokeStyle = ONE;
          g.stroke();
        }
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = css.ink ?? '#fff';
        g.font = f;
        g.fillText(text, mid, 41, w);
        if (off) {
          g.save();
          g.translate(c.width - 76, 17);
          g.scale(2, 2);
          g.lineWidth = 1.8;
          g.lineCap = 'round';
          g.strokeStyle = css.ink ?? '#fff';
          g.stroke(new Path2D(ICON.off));
          g.restore();
        }
        if (sub) {
          g.font = s;
          g.fillStyle = '#c6d5dc';
          g.fillText(sub, c.width / 2, 92, w);
        }
        tex?.dispose();
        tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        m.map = tex;
        m.needsUpdate = true;
        o.scale.set(c.width / 78, c.height / 78, 1);
      },
      free() {
        tex?.dispose();
        m.dispose();
        o.geometry.dispose();
        trash.delete(m);
        trash.delete(o.geometry);
        o.removeFromParent();
      }
    };
  }
  const spot = mesh(
      new THREE.RingGeometry(0.24, 0.32, 40).rotateX(-Math.PI / 2),
      mat({ color: ONE, side: THREE.DoubleSide }),
      50
    ),
    dot = mesh(
      new THREE.CircleGeometry(0.06, 24).rotateX(-Math.PI / 2),
      mat({ color: ONE, side: THREE.DoubleSide }),
      50
    );
  spot.add(dot);
  spot.visible = false;
  rig.add(spot);
  // Narrows the view while the world glides past: that is what keeps most people from feeling sick.
  const lid = (() => {
      const g = new THREE.SphereGeometry(0.5, 48, 60).rotateX(-Math.PI / 2),
        p = g.attributes.position,
        c = new Float32Array(p.count * 4);
      for (let i = 0; i < p.count; i++) {
        const a = (Math.acos(-p.getZ(i) / 0.5) * 180) / Math.PI,
          k = Math.max(0, Math.min(1, (a - 28) / 24));
        c[i * 4 + 3] = k * k * (3 - 2 * k);
      }
      g.setAttribute('color', new THREE.BufferAttribute(c, 4));
      return mesh(g, mat({ color: 0xffffff, vertexColors: true, side: THREE.BackSide, opacity: 0 }), 40);
    })(),
    blink = mesh(
      new THREE.SphereGeometry(0.45, 16, 12),
      mat({ color: 0x000000, side: THREE.BackSide, opacity: 0 }),
      41
    );
  rig.add(lid, blink);
  lid.visible = blink.visible = false;
  const disc = new THREE.Group(),
    discs = [
      mesh(new THREE.CircleGeometry(0.026, 40), mat({ color: 0x06161f, opacity: 0.86 }), 70),
      mesh(new THREE.RingGeometry(0.0235, 0.026, 40), mat({ color: ONE }), 71)
    ];
  for (const [i, w] of [0.022, 0.022, 0.014].entries()) {
    const b = mesh(new THREE.PlaneGeometry(w, 0.0026), mat({ color: 0xffffff }), 72);
    b.position.y = 0.008 - i * 0.008;
    discs.push(b);
  }
  disc.add(...discs);
  disc.visible = false;
  rig.add(disc);
  const board = document.createElement('canvas'),
    pen = board.getContext('2d');
  board.width = W;
  let sheet = null;
  const panel = mesh(new THREE.PlaneGeometry(1, 1), mat({}), 65);
  panel.visible = false;
  rig.add(panel);
  const note = plate();
  rig.add(note.o);
  let noteTill = 0;
  const beams = new Map(),
    beamGeo = keep(new THREE.CylinderGeometry(0.0012, 0.0022, 1, 6).translate(0, 0.5, 0).rotateX(-Math.PI / 2)),
    beamMat = mat({ color: ONE, opacity: 0.55 }),
    hands = new Map(),
    bead = keep(new THREE.SphereGeometry(1, 14, 10)),
    bone = keep(new THREE.CylinderGeometry(1, 1, 1, 12, 1, true).rotateX(Math.PI / 2)),
    grip = keep(new THREE.CapsuleGeometry(0.017, 0.085, 6, 16).rotateX(Math.PI / 3)),
    // Hands and controllers look like dark glass with a coloured edge, in every light
    skin = keep(
      new THREE.ShaderMaterial({
        transparent: true,
        vertexShader:
          'varying vec3 vN, vP; void main() { vec3 n = normal; vec4 p = vec4(position, 1.0);\n#ifdef USE_INSTANCING\nn = mat3(instanceMatrix) * n; p = instanceMatrix * p;\n#endif\nvN = normalize(normalMatrix * n); p = modelViewMatrix * p; vP = p.xyz; gl_Position = projectionMatrix * p; }',
        fragmentShader:
          'varying vec3 vN, vP; void main() { vec3 n = normalize(vN); float e = pow(1.0 - abs(dot(n, normalize(vP))), 1.6); vec3 rim = mix(vec3(0.27, 0.9, 0.76), vec3(0.42, 0.3, 1.0), 0.5 + 0.5 * sin(n.y * 3.0 + n.x * 2.0)); gl_FragColor = vec4(mix(vec3(0.03, 0.1, 0.14), rim, e) + pow(max(0.0, n.y), 24.0) * 0.5, 0.93);\n#include <colorspace_fragment>\n}'
      })
    ),
    M = new THREE.Matrix4(),
    Q = new THREE.Quaternion(),
    P = V(),
    A = V(),
    B = V(),
    ray = new THREE.Raycaster();

  // ---- The menu. Its lines come from the travel page, only getting in and out and leaving VR are our own.
  const parked = () => {
    const p = me();
    let best = null;
    for (const t of link.movers()) {
      const w = !t.foreign && t.what && t.by.some((x) => !x) && t.where();
      const d = w ? Math.hypot(w.x - p.x, w.z - p.z) / S : 99;
      if (d < 6 && !(best?.d < d)) best = { t, d };
    }
    return best?.t;
  };
  function rows() {
    const w = words(),
      list = [...(menu?.rows ?? [])];
    if (use && !menu?.page && (link.sat || parked()))
      list.unshift({ id: '@use', text: link.sat ? w.out : w.in, main: true });
    if (!menu?.page) list.push({ id: '@end', text: w.end });
    return list.slice(0, 12);
  }
  function draw() {
    const list = rows(),
      top = 150,
      H = top + list.reduce((a, r) => a + (r.sub ? 118 : 96), 0) + 26;
    board.height = H;
    zones = [];
    const g = pen;
    g.clearRect(0, 0, W, H);
    g.beginPath();
    g.roundRect(2, 2, W - 4, H - 4, cut(44));
    g.fillStyle = 'rgba(5,16,25,.94)';
    g.fill();
    {
      const f = g.createLinearGradient(0, 0, W, H);
      f.addColorStop(0, ONE);
      f.addColorStop(1, TWO);
      g.lineWidth = 4;
      g.strokeStyle = f;
      g.stroke();
    }
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    g.fillStyle = '#fff';
    g.font = `700 46px ${FONT}`;
    g.fillText(menu?.title ?? words().menu, 44, 58, W - 180);
    g.fillStyle = '#c6d5dc';
    g.font = `500 31px ${FONT}`;
    g.fillText(menu?.sub ?? '', 44, 108, W - 90);
    const key = (id, x, y, w, h) => {
      zones.push({ id, x, y, w, h });
      return hot === id;
    };
    {
      const on = key('@shut', W - 110, 22, 84, 76);
      g.fillStyle = on ? ONE : '#fff';
      g.font = `400 58px ${FONT}`;
      g.textAlign = 'center';
      g.fillText('×', W - 68, 58);
    }
    let y = top;
    for (const r of list) {
      const h = r.sub ? 118 : 96,
        id = r.id,
        step = r.kind === 'step',
        on = !step && !r.off && key(id, 26, y, W - 52, h - 12);
      if (r.off) zones.push({ id: '', x: 26, y, w: W - 52, h: h - 12 });
      g.beginPath();
      g.roundRect(26, y, W - 52, h - 12, cut(26));
      g.fillStyle = on ? ONE : r.main ? '#1c5a5c' : '#0f2836';
      g.fill();
      const ink = on ? '#02211f' : r.off ? '#8fa3ad' : '#fff';
      g.textAlign = 'left';
      g.fillStyle = ink;
      g.font = `600 37px ${FONT}`;
      const mid = y + (h - 12) / 2;
      g.fillText(r.text, 56, r.sub ? mid - 20 : mid, W - (step ? 480 : r.on === undefined ? 130 : 240));
      if (r.sub) {
        g.font = `500 30px ${FONT}`;
        g.fillStyle = on ? '#0a3a37' : '#b4c6cf';
        g.fillText(r.sub, 56, mid + 25, W - (step ? 400 : 130));
      }
      if (r.on !== undefined) {
        g.beginPath();
        g.roundRect(W - 160, mid - 23, 92, 46, cut(23));
        g.fillStyle = r.on ? '#3fd9c3' : '#36505e';
        g.fill();
        g.beginPath();
        g.arc(W - 160 + (r.on ? 69 : 23), mid, 17, 0, 7);
        g.fillStyle = '#fff';
        g.fill();
      }
      if (step) {
        for (const [k, x, s] of [
          ['-', W - 390, '−'],
          ['+', W - 122, '+']
        ]) {
          const o = key(id + k, x, y + 6, 84, h - 24);
          g.beginPath();
          g.roundRect(x, y + 6, 84, h - 24, cut(22));
          g.fillStyle = o ? ONE : '#1c4356';
          g.fill();
          g.fillStyle = o ? '#02211f' : '#fff';
          g.font = `500 50px ${FONT}`;
          g.textAlign = 'center';
          g.fillText(s, x + 42, mid - 2);
        }
        g.fillStyle = '#fff';
        g.font = `600 37px ${FONT}`;
        g.textAlign = 'center';
        g.fillText(r.value, W - 214, mid, 170);
      }
      y += h;
    }
    sheet?.dispose();
    sheet = new THREE.CanvasTexture(board);
    sheet.colorSpace = THREE.SRGBColorSpace;
    sheet.anisotropy = 4;
    panel.material.map = sheet;
    panel.material.needsUpdate = true;
    panel.scale.set(WIDE, (WIDE * H) / W, 1);
    sig = JSON.stringify(list);
  }
  let sig = '',
    eye = V(),
    gaze = V(0, 0, -1);
  function show(v) {
    if (v === shown) return;
    shown = v;
    panel.visible = v;
    if (!v) return;
    link.port.postMessage({ type: 'vrmenu' });
    hot = null;
    draw();
    A.copy(gaze).setY(0).normalize();
    panel.position.copy(eye).addScaledVector(A, 0.85);
    panel.position.y -= 0.14;
    panel.lookAt(P.copy(eye));
    panel.quaternion.setFromRotationMatrix(M.lookAt(eye, panel.position, UP));
  }
  /** Lines that lead away end VR at once: the next world needs the graphics, and a session cannot move from one world into the next. */
  function pick(id) {
    if (!id) return;
    if (id === '@shut') return show(false);
    if (id === '@end') return session?.end();
    if (id === '@use') {
      show(false);
      return use();
    }
    const r = rows().find((x) => x.id === id || (x.kind === 'step' && (x.id + '-' === id || x.id + '+' === id)));
    if (!r) return;
    link.port.postMessage({ type: 'vrpick', id, ...(r.leave && { leave: true }) });
    if (r.leave) session?.end();
  }
  function say(text, sub, ms = 4200) {
    note.set(String(text).slice(0, 90), sub ? String(sub).slice(0, 110) : '');
    note.o.scale.multiplyScalar(0.068);
    note.o.visible = true;
    noteTill = performance.now() + ms;
  }

  // ---- Where the person is. The headset gives a place in the room (p), the rig puts the room into the world.
  const flat = (x, z, yaw) => [
      (x * Math.cos(yaw) + z * Math.sin(yaw)) * S,
      (z * Math.cos(yaw) - x * Math.sin(yaw)) * S
    ],
    facing = (q) => {
      A.set(0, 0, -1).applyQuaternion(q);
      if (Math.hypot(A.x, A.z) < 0.15) A.set(0, Math.sign(-A.y) || 1, 0).applyQuaternion(q);
      return Math.atan2(A.x, A.z);
    };
  const stand = (p, q, x, z, dx, dz) => {
      body.yaw = Math.atan2(dx, dz) - facing(q);
      const [a, b] = flat(p.x, p.z, body.yaw);
      body.x = x - a;
      body.z = z - b;
    },
    turn = (p, by) => {
      const [a, b] = flat(p.x, p.z, body.yaw);
      body.yaw += by;
      const [c, d] = flat(p.x, p.z, body.yaw);
      body.x += a - c;
      body.z += b - d;
    };
  /** Where a ray meets the ground, ten metres away at most. */
  function aim(o, d) {
    const l = Math.hypot(d.x, d.z) || 1e-6;
    let x = o.x,
      z = o.z,
      y = o.y;
    for (let t = 0; t <= REACH * S; t += 0.1 * S) {
      x = o.x + (d.x / l) * t;
      z = o.z + (d.z / l) * t;
      y = o.y + (d.y / l) * t;
      if (y <= ground(x, z, y)) break;
    }
    const h = ground(x, z, me().y);
    return can(x, z) ? { x, y: h, z } : null;
  }
  const line = (pose) => {
    const t = pose.transform;
    A.copy(t.position).applyMatrix4(rig.matrixWorld);
    B.set(0, 0, -1).applyQuaternion(Q.copy(t.orientation)).transformDirection(rig.matrixWorld);
    return [A.clone(), B.clone()];
  };
  /** What a ray points at: menu, disc, portal, vehicle or the ground. */
  function target([o, d]) {
    ray.set(o, d);
    ray.near = 0;
    ray.far = Infinity;
    if (shown) {
      const h = ray.intersectObject(panel, false)[0];
      if (h) {
        const x = h.uv.x * W,
          y = (1 - h.uv.y) * board.height;
        return {
          kind: 'menu',
          id: zones.find((z) => x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h)?.id ?? '',
          far: h.distance
        };
      }
    }
    if (disc.visible) {
      disc.getWorldPosition(P);
      const t = P.sub(o).dot(d);
      if (t > 0 && ray.ray.distanceToPoint(disc.getWorldPosition(P)) < Math.max(0.04 * S, t * 0.05))
        return { kind: 'disc', far: t };
    }
    if (link.sat) return null;
    const p = cast.portal;
    if (p) {
      P.set(p.x, p.y + 1.85 * S, p.z);
      const t = P.clone().sub(o).dot(d);
      if (t > 0 && t < 14 * S && ray.ray.distanceToPoint(P) < 1.7 * S) return { kind: 'portal', far: t };
    }
    const near = (x, y, z, what) => {
      P.set(x, y + 0.8 * S, z);
      const t = P.clone().sub(o).dot(d);
      return t > 0 && t < 14 * S && ray.ray.distanceToPoint(P) < sizeOf(what)[2] * 0.36 * S ? t : 0;
    };
    let who = null;
    for (const q of cast.people.values()) {
      if (!q.tells || q.out > 0.5) continue;
      P.set(q.x, q.y + (q.sit ? 0.7 : 1.2) * S, q.z);
      const t = P.clone().sub(o).dot(d);
      if (
        t > 0.3 * S &&
        t < 14 * S &&
        (!who || t < who.far) &&
        Math.abs(o.y + d.y * t - P.y) < 0.75 * S &&
        Math.hypot(o.x + d.x * t - q.x, o.z + d.z * t - q.z) < 0.34 * S
      )
        who = { kind: 'person', id: q.id, far: t };
    }
    if (who) return who;
    if (cast.offer)
      for (const r of cast.rides.values())
        if (r.thing.world === cast.offer.world && r.thing.id === cast.offer.id) {
          const t = near(r.x, r.y, r.z, r.what);
          if (t) return { kind: 'ride', far: t };
        }
    const c = use && parked();
    if (c) {
      const w = c.where(),
        t = near(w.x, w.y, w.z, c.what);
      if (t) return { kind: 'use', far: t };
    }
    const g = aim(o, d);
    return g && { kind: 'ground', ...g, far: Math.hypot(g.x - o.x, g.y - o.y, g.z - o.z) };
  }
  function act(t) {
    if (t.kind === 'menu') pick(t.id);
    else if (t.kind === 'disc') show(!shown);
    else if (t.kind === 'portal') link.portal();
    else if (t.kind === 'use') use();
    else if (t.kind === 'person') link.port.postMessage({ type: 'person', id: t.id, vr: true });
    else if (t.kind === 'ride') {
      const f = cast.offer;
      link.port.postMessage({ type: 'ride', world: f.world, id: f.id, vr: true });
      session.end();
    } else if (t.kind === 'ground' && last) {
      const now = performance.now();
      if (now - still < 350) return;
      still = now;
      body.x += t.x - last.x;
      body.z += t.z - last.z;
      body.y = t.y;
      last = { x: t.x, z: t.z };
      moved = true;
      blink.material.opacity = 1;
    }
  }

  // ---- In and out
  const button = document.createElement('button');
  button.type = 'button';
  button.hidden = true;
  button.id = 'web3d-vr';
  const dress = () => {
    button.textContent = link.vr ? words().again : words().enter;
    button.style.cssText = `position:fixed;z-index:60;border:0;border-radius:99px;color:#02211f;background:linear-gradient(110deg,#8ff3e4,#b9b0ff);cursor:pointer;touch-action:manipulation;font-family:system-ui;font-weight:650;box-shadow:0 6px 30px rgba(2,14,20,.45);left:50%;transform:translateX(-50%);${link.vr ? 'top:38%;padding:26px 54px;font-size:28px' : 'bottom:max(22px,env(safe-area-inset-bottom));padding:13px 24px;font-size:16px'}`;
    if (button.hidden) button.style.display = 'none';
  };
  dress();
  document.body.append(button);
  link.on('pass', dress);
  navigator.xr
    ?.isSessionSupported?.('immersive-vr')
    .then((yes) => {
      button.hidden = !yes || (phone() && !link.vr);
      dress();
    })
    .catch(() => {});
  async function enter() {
    // must run inside a click in this world: the browser starts no session otherwise
    if (session) return session.end();
    let s;
    try {
      s = await navigator.xr.requestSession('immersive-vr', {
        requiredFeatures: ['local-floor'],
        optionalFeatures: ['hand-tracking']
      });
    } catch (e) {
      console.warn('[web3d] VR', e);
      button.textContent = words().no;
      setTimeout(dress, 5000);
      return;
    }
    session = s;
    before = {
      parent: camera.parent,
      p: camera.position.clone(),
      q: camera.quaternion.clone(),
      s: camera.scale.clone(),
      fov: camera.fov,
      near: camera.near,
      far: camera.far,
      on: xr.enabled
    };
    camera.near = 0.08;
    camera.far = before.far / S;
    scene.add(rig, signs);
    rig.add(camera);
    placed = moved = false;
    last = seat = base = null;
    gaps.length = 0;
    seen = 0;
    since = performance.now();
    link.vr = false;
    s.addEventListener('end', over);
    for (const k of ['selectstart', 'selectend']) s.addEventListener(k, k === 'selectstart' ? press : release);
    xr.enabled = true;
    xr.setReferenceSpaceType('local-floor');
    xr.setFramebufferScaleFactor?.(sharp);
    try {
      await xr.setSession(s);
    } catch (e) {
      console.warn('[web3d] VR', e);
      s.end().catch(() => {});
      return;
    }
    button.hidden = true;
    dress();
    link.port.postMessage({ type: 'vr', on: true });
    link.port.postMessage({ type: 'vrmenu' });
    if (link.sat?.seat == null) say(...words().hint, 8000);
    setTimeout(() => {
      if (session === s && !seen) {
        console.warn('[web3d] VR: vr.update() is not called. Run your loop through renderer.setAnimationLoop.');
        s.end();
      }
    }, 6000);
  }
  function over() {
    const s = gaps.slice().sort((a, b) => a - b),
      at = (k) => +(s[Math.floor((s.length - 1) * k)] ?? 0).toFixed(1);
    session = null;
    show(false);
    scene.remove(rig, signs);
    before.parent ? before.parent.add(camera) : rig.remove(camera);
    camera.position.copy(before.p);
    camera.quaternion.copy(before.q);
    camera.scale.copy(before.s);
    Object.assign(camera, { fov: before.fov, near: before.near, far: before.far });
    camera.updateProjectionMatrix();
    xr.enabled = before.on;
    down.clear();
    input.go = input.steer = 0;
    for (const x of tags.values()) x.free();
    tags.clear();
    for (const b of [...beams.values(), ...hands.values()]) b.removeFromParent();
    beams.clear();
    hands.clear();
    button.hidden = false;
    dress();
    setTimeout(() => {
      if (!session) dispatchEvent(new Event('resize'));
    }); // later, because three.js refuses setSize until it has seen the end itself
    link.port.postMessage({
      type: 'vr',
      on: false,
      stats: { seconds: Math.round((performance.now() - since) / 1000), median: at(0.5), slow: at(0.95) }
    });
  }
  button.addEventListener('click', enter);
  const poseOf = (space, frame) => (space ? frame.getPose(space, xr.getReferenceSpace()) : null);
  function press(e) {
    if (!placed) return;
    const s = e.inputSource,
      p = poseOf(s.targetRaySpace, e.frame);
    if (!p) return;
    const t = target(line(p)),
      h = poseOf(s.gripSpace ?? s.targetRaySpace, e.frame)?.transform.position;
    down.set(s, { t, h: h && V(h.x, h.y, h.z) });
  }
  function release(e) {
    const s = e.inputSource,
      d = down.get(s);
    down.delete(s);
    if (!d || !placed) return;
    const p = poseOf(s.targetRaySpace, e.frame),
      t = p ? target(line(p)) : null;
    if (d.t && t && d.t.kind === t.kind && d.t.id === t.id) act(t);
  }

  // ---- Names of people, portal and gate, and the dots for those who left the area
  const tags = new Map();
  function names(head) {
    const want = new Map(),
      top = (x, y, z, far) => Math.hypot(x - head.x, z - head.z) < far * S && [x, y, z];
    for (const q of cast.people.values()) {
      if (q.out > 0.5) {
        if (q.dot) {
          P.set(q.x - head.x, 0, q.z - head.z).setLength(7 * S);
          want.set(q, [q.dot.lastChild.textContent, [head.x + P.x, head.y, head.z + P.z], false]);
        }
      } else {
        const at = top(q.x, q.y + (q.sit ? 1.35 : 2.1) * S, q.z, 40);
        if (at) want.set(q, [q.name, at, !!q.talks && !q.lost, q.lost]);
      }
    }
    const p = cast.portal;
    if (p) {
      const at = top(p.x, p.y + 4.2 * S, p.z, 60);
      if (at) want.set(p, ['Portal', at, true]);
    }
    const c = cast.gate;
    if (c) {
      P.set(c.x - head.x, 0, c.z - head.z);
      const l = Math.min(P.length(), 60 * S);
      P.setLength(l || 1);
      want.set(c, [c.tag.textContent, [head.x + P.x, c.y + 6 * S, head.z + P.z], true]);
    }
    for (const [k, x] of tags)
      if (!want.has(k)) {
        x.free();
        tags.delete(k);
      }
    for (const [k, [text, at, ring, off]] of want) {
      let x = tags.get(k);
      if (!x) {
        tags.set(k, (x = plate({ depth: k !== c && !k.dot })));
        signs.add(x.o);
      }
      x.set(text, '', ring, !!off);
      x.o.material.opacity = off ? 0.75 : 1;
      const d = Math.hypot(at[0] - head.x, at[1] - head.y, at[2] - head.z),
        h = Math.max(0.1 * S, d * 0.036);
      const w = x.o.material.map.image;
      x.o.scale.set((h * w.width) / 78, (h * w.height) / 78, 1);
      x.o.position.set(...at);
      x.o.quaternion.setFromRotationMatrix(M.lookAt(head, x.o.position, UP));
      x.o.visible = true;
    }
  }

  // A hand is a sphere for each joint and a bone between neighbours: wrist, four joints of the thumb, five of every finger
  const BONES = [];
  for (const [from, n] of [
    [1, 4],
    [5, 5],
    [10, 5],
    [15, 5],
    [20, 5]
  ]) {
    BONES.push([0, from]);
    for (let i = 1; i < n; i++) BONES.push([from + i - 1, from + i]);
  }
  BONES.push([5, 10], [10, 15], [15, 20], [6, 11], [11, 16], [16, 21]);
  function handOf() {
    const o = new THREE.Group();
    for (const [g, n] of [
      [bead, 25],
      [bone, BONES.length]
    ]) {
      const m = new THREE.InstancedMesh(g, skin, n);
      m.frustumCulled = false;
      m.renderOrder = 80;
      o.add(m);
    }
    o.dispose = () => {
      for (const m of o.children) m.dispose();
    };
    return o;
  }
  function pose25(h, s, frame, space) {
    const at = [],
      [balls, bones] = h.children;
    let i = 0;
    for (const j of s.hand.values()) {
      const x = frame.getJointPose?.(j, space);
      at.push(
        x && [
          V(x.transform.position.x, x.transform.position.y, x.transform.position.z),
          Math.max(0.004, (x.radius ?? 0.008) * 0.85)
        ]
      );
      x ? M.compose(at[i][0], Q.identity(), B.setScalar(at[i][1])) : M.makeScale(0, 0, 0);
      if (i < 25) balls.setMatrixAt(i, M);
      i++;
    }
    BONES.forEach(([a, b], k) => {
      const p = at[a],
        q = at[b];
      if (p && q) {
        const l = A.copy(q[0]).sub(p[0]).length() || 1e-5,
          w = Math.min(p[1], q[1]) * 0.92;
        M.compose(
          P.copy(p[0]).add(q[0]).multiplyScalar(0.5),
          Q.setFromUnitVectors(B.set(0, 0, 1), A.divideScalar(l)),
          B.set(w, w, l)
        );
      } else M.makeScale(0, 0, 0);
      bones.setMatrixAt(k, M);
    });
    balls.instanceMatrix.needsUpdate = bones.instanceMatrix.needsUpdate = true;
  }
  const hooks = [
    [
      'vrmenu',
      (m) => {
        menu = m;
        if (m.open && session) {
          show(false);
          show(true);
        } else if (shown) draw();
      }
    ],
    [
      'vrnote',
      (m) => {
        if (session) say(m.text, m.sub);
      }
    ],
    [
      'place',
      () => {
        placed = false;
      }
    ]
  ];
  for (const [n, f] of hooks) link.on(n, f);
  const api = {
    button,
    enter,
    input,
    get on() {
      return !!session;
    },
    get shown() {
      return shown;
    },
    get zones() {
      return zones;
    },
    rig,
    panel,
    disc,
    body,
    show,
    /** Once per frame, before presence.update() and before you draw. */
    update(dt) {
      const frame = session && xr.getFrame?.(),
        space = frame && xr.getReferenceSpace(),
        pose = space && frame.getViewerPose(space);
      input.go = input.steer = 0;
      if (!pose) return false;
      const now = performance.now();
      if (seen) {
        gaps.push(now - seen);
        if (gaps.length > 5400) gaps.shift();
      }
      seen = now;
      const p = pose.transform.position,
        q = Q.copy(pose.transform.orientation).clone();
      eye.set(p.x, p.y, p.z);
      gaze.set(0, 0, -1).applyQuaternion(q);
      let twist = 0,
        glide = 0,
        left = null;
      const was = held;
      held = {};
      const riding = link.sat && link.sat.seat !== null ? link.sat : null,
        who = me();
      // Sticks and buttons
      for (const s of session.inputSources) {
        const g = s.gamepad;
        if (!g) continue;
        const dead = (v) => (Math.abs(v) > 0.18 ? v : 0);
        if (g.axes.length >= 4) {
          const [x, y] = [dead(g.axes[2]), dead(g.axes[3])];
          if (s.handedness === 'right') {
            twist = x;
            if (riding && !input.go) input.go = -y;
          } else {
            input.steer = -x;
            if (y) input.go = -y;
          }
        }
        g.buttons.forEach((b, i) => {
          if (b.pressed) held[s.handedness + i] = true;
        });
      }
      const fresh = (i) => ['left', 'right'].some((h) => held[h + i] && !was[h + i]);
      if (fresh(5)) show(!shown);
      if (fresh(4) && use) use();
      if (riding) {
        // the hand becomes the stick: pinch and pull it forward, back or sideways
        for (const [s, d] of down)
          if (d.h && !d.t && (s.gamepad?.axes.length ?? 0) < 4) {
            const h = poseOf(s.gripSpace ?? s.targetRaySpace, frame)?.transform.position;
            if (h) {
              const a = facing(q),
                x = h.x - d.h.x,
                z = h.z - d.h.z,
                cut = (v) => {
                  const k = Math.max(-1, Math.min(1, v / 0.12));
                  return Math.abs(k) < 0.15 ? 0 : k;
                };
              input.go = cut(x * Math.sin(a) + z * Math.cos(a));
              input.steer = cut(x * Math.cos(a) - z * Math.sin(a));
            }
          }
        const w = riding.where(),
          [a, b, c] = seatAt(riding.what, riding.seat);
        if (w) {
          if (seat !== riding) {
            seat = riding;
            base = { x: p.x, y: p.y, z: p.z, a: facing(q) };
          }
          body.yaw = Math.atan2(w.dx, w.dz) - base.a;
          const [ox, oz] = flat(base.x, base.z, body.yaw);
          body.x = w.x + (w.dx * c + w.dz * a) * S - ox;
          body.z = w.z + (w.dz * c - w.dx * a) * S - oz;
          body.y = (w.y ?? ground(w.x, w.z, who.y)) + (b + EYE - base.y) * S;
          glide = Math.min(0.75, w.speed / 12);
        }
        last = null;
      } else {
        const gone = seat;
        seat = null;
        const jump = last ? Math.hypot(who.x - last.x, who.z - last.z) : 1e9;
        if (!placed || gone || (!moved && jump > 3 * S)) {
          stand(p, q, who.x, who.z, who.dx, who.dz);
          body.y = ground(who.x, who.z, who.y);
        } else if (!moved && jump > 1e-4 * S) {
          body.x += who.x - last.x;
          body.z += who.z - last.z;
        } // the world itself moved the person: a wall, a lift, a portal
        moved = false;
        if (Math.abs(twist) < 0.5) snapped = false;
        else if (!snapped) {
          snapped = true;
          turn(p, -Math.sign(twist) * SNAP);
        }
        let [hx, hz] = flat(p.x, p.z, body.yaw);
        hx += body.x;
        hz += body.z;
        const a = facing(q) + body.yaw,
          dx = Math.sin(a),
          dz = Math.cos(a),
          k =
            (Math.min(1, Math.hypot(input.go, input.steer)) * PACE * S * dt) / (Math.hypot(input.go, input.steer) || 1),
          sx = (dx * input.go + dz * input.steer) * k,
          sz = (dz * input.go - dx * input.steer) * k;
        if (sx || sz)
          for (const [x, z] of [
            [sx, sz],
            [sx, 0],
            [0, sz]
          ])
            if ((x || z) && can(hx + x, hz + z)) {
              body.x += x;
              body.z += z;
              hx += x;
              hz += z;
              glide = 0.85;
              break;
            } // along the wall, if straight on is closed
        const g = ground(hx, hz, who.y),
          d = g - body.y;
        body.y += Math.abs(d) > 1.5 * S ? d : d * Math.min(1, dt * 10);
        move(hx, g, hz, dx, dz);
        const at = me();
        last = { x: at.x, z: at.z };
      }
      placed = true;
      rig.position.set(body.x, body.y, body.z);
      rig.rotation.set(0, body.yaw, 0);
      rig.updateMatrixWorld(true);
      // What the hands do
      let over = null,
        mark = null;
      const live = new Set();
      for (const s of session.inputSources) {
        const at = poseOf(s.targetRaySpace, frame),
          g = poseOf(s.gripSpace, frame);
        if (s.handedness === 'left' && g)
          left = V(g.transform.position.x, g.transform.position.y, g.transform.position.z);
        if (s.hand) {
          const wrist = poseOf(s.hand.get('wrist'), frame);
          if (wrist && s.handedness === 'left')
            left = V(wrist.transform.position.x, wrist.transform.position.y, wrist.transform.position.z);
          let h = hands.get(s);
          if (!h) {
            hands.set(s, (h = handOf()));
            rig.add(h);
          }
          live.add(s);
          pose25(h, s, frame, space);
          const tip = frame.getJointPose?.(s.hand.get('index-finger-tip'), space);
          if (tip) poke(s, tip.transform.position);
        } else if (g && s.targetRayMode === 'tracked-pointer') {
          let h = hands.get(s);
          if (!h) {
            hands.set(s, (h = new THREE.Mesh(grip, skin)));
            h.renderOrder = 80;
            rig.add(h);
          }
          live.add(s);
          h.position.copy(g.transform.position);
          h.quaternion.copy(g.transform.orientation);
        }
        if (!at || s.targetRayMode === 'gaze') continue;
        const r = line(at),
          t = target(r),
          d = down.get(s);
        if (t?.kind === 'menu') over = t.id;
        if (d?.t?.kind === 'ground' && t?.kind === 'ground') mark = t;
        if (s.targetRayMode === 'tracked-pointer') {
          let b = beams.get(s);
          if (!b) {
            beams.set(s, (b = new THREE.Mesh(beamGeo, beamMat)));
            b.renderOrder = 75;
            b.frustumCulled = false;
            rig.add(b);
          }
          live.add(s);
          b.visible = !riding || shown;
          b.position.copy(at.transform.position);
          b.quaternion.copy(at.transform.orientation);
          b.scale.z = t && t.kind !== 'ground' ? Math.max(0.05, t.far / S) : d ? 1.4 : 0.35;
        }
      }
      for (const map of [beams, hands])
        for (const [s, o] of map)
          if (!live.has(s) || (map === beams && s.targetRayMode !== 'tracked-pointer')) {
            o.removeFromParent();
            o.dispose?.();
            map.delete(s);
          }
      spot.visible = !!mark && !riding;
      if (mark) {
        rig.worldToLocal(spot.position.set(mark.x, mark.y + 0.03 * S, mark.z));
        spot.scale.setScalar(1 + 0.06 * Math.sin(now / 160));
      }
      if (over !== hot) {
        hot = over;
        if (shown) draw();
      } else if (shown && now % 500 < 30 && JSON.stringify(rows()) !== sig) draw();
      // The disc sits above the left wrist. Without a left hand to see it floats low in front of you.
      disc.visible = true;
      if (left) disc.position.copy(left).add(P.set(0, 0.085, 0));
      else {
        P.set(gaze.x, 0, gaze.z).normalize().multiplyScalar(0.62).add(eye);
        P.y = eye.y - 0.42;
        if (!disc.userData.free || disc.position.distanceTo(P) > 0.35) disc.userData.to = P.clone();
        if (!disc.userData.free) disc.position.copy(P);
        else if (disc.userData.to) disc.position.lerp(disc.userData.to, 1 - Math.exp(-dt * 4));
      }
      disc.userData.free = !left;
      disc.scale.setScalar(left ? 1 : 1.7);
      disc.quaternion.setFromRotationMatrix(M.lookAt(eye, disc.position, UP));
      if (note.o.visible) {
        P.set(gaze.x, 0, gaze.z).normalize().multiplyScalar(1.2).add(eye);
        P.y = eye.y - 0.22;
        note.o.position.lengthSq() ? note.o.position.lerp(P, 1 - Math.exp(-dt * 5)) : note.o.position.copy(P);
        note.o.quaternion.setFromRotationMatrix(M.lookAt(eye, note.o.position, UP));
        if (now > noteTill) note.o.visible = false;
      }
      lid.material.opacity += (glide - lid.material.opacity) * (1 - Math.exp(-dt * 8));
      blink.material.opacity = Math.max(0, blink.material.opacity - dt * 5);
      for (const o of [lid, blink]) {
        o.visible = o.material.opacity > 0.02;
        o.position.copy(eye);
        o.quaternion.copy(q);
      }
      names(P.copy(eye).applyMatrix4(rig.matrixWorld).clone());
      rig.updateMatrixWorld(true);
      signs.updateMatrixWorld(true);
      return true;
    },
    dispose() {
      session?.end();
      for (const [n, f] of hooks) link.off(n, f);
      link.off('pass', dress);
      button.remove();
      note.free();
      sheet?.dispose();
      for (const x of trash) x.dispose();
    }
  };
  /** A fingertip on the disc or on the menu counts as well. */
  function poke(s, t) {
    P.set(t.x, t.y, t.z);
    let id = null;
    if (s.handedness !== 'left' && disc.visible && P.distanceTo(disc.position) < 0.03) id = '@disc';
    else if (shown) {
      const l = panel.worldToLocal(rig.localToWorld(P.clone()));
      if (Math.abs(l.x) < 0.5 && Math.abs(l.y) < 0.5 && Math.abs(l.z) < 0.012) {
        const x = (l.x + 0.5) * W,
          y = (0.5 - l.y) * board.height;
        id = zones.find((z) => x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h)?.id || null;
      }
    }
    if (!id) return poked.delete(s.handedness);
    if (poked.has(s.handedness)) return;
    poked.add(s.handedness);
    id === '@disc' ? show(!shown) : pick(id);
  }
  return api;
}
