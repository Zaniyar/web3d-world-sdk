// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// A whole world in a few lines, with everything Web3D.World connects. Meant as a template: copy it and change it.
import * as THREE from 'three';
import { connect, dirOf } from '/_web3d/sdk/web3d.js';
import { createPresence } from '/_web3d/sdk/scene.js';
import { createMoves } from '/_web3d/sdk/moves.js';
import { createHands, UMBRELLA } from '/_web3d/sdk/hands.js';
import { createRace } from '/_web3d/sdk/race.js';
import { createVR } from '/_web3d/sdk/vr.js';

const NIGHT = document.documentElement.dataset.stil === 'nacht'; // the same spot, two styles
// ---- 1. The world as it works on its own
const renderer = new THREE.WebGLRenderer({ antialias: true });
document.body.append(renderer.domElement);
const scene = new THREE.Scene(),
  camera = new THREE.PerspectiveCamera(60, 1, 0.1, 3000);
const air = NIGHT ? 0x140d2b : 0x87a9b8;
scene.background = new THREE.Color(air);
scene.fog = new THREE.Fog(air, 60, 400);
const hemi = new THREE.HemisphereLight(NIGHT ? 0x6f5cff : 0xdff3ff, NIGHT ? 0xff4d8d : 0x39443a, NIGHT ? 0.9 : 2.2);
scene.add(hemi);
const sun = new THREE.DirectionalLight(NIGHT ? 0x39d0ff : 0xffe2b8, NIGHT ? 1.2 : 2.4);
sun.position.set(30, 40, 10);
scene.add(sun);
const box = (w, h, d, c, x, y, z) => {
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshStandardMaterial(
      NIGHT ? { color: 0x1a1430, emissive: c, emissiveIntensity: 0.35, wireframe: h > 4 } : { color: c }
    )
  );
  m.position.set(x, y, z);
  scene.add(m);
  return m;
};
const ground = box(600, 0.2, 600, 0x5f7a5c, 0, -0.1, 0);
[0xb9483c, 0xe0b04a, 0x3f6f8f, 0xe8e4da, 0x7d9a62].forEach((c, i) => {
  box(9, 6 + i, 8, c, -26 + i * 13, 3 + i / 2, -24);
  box(9, 5, 8, c, 26 - i * 13, 2.5, 26);
});
const lamp = box(0.5, 4, 0.5, 0x2c3338, 0, 2, -13.4),
  bulb = new THREE.Mesh(new THREE.SphereGeometry(0.7, 24, 16), new THREE.MeshBasicMaterial({ color: 0x3a4046 }));
bulb.position.set(0, 4.4, -13.4);
scene.add(bulb);
const tram = box(2.4, 2.8, 11, 0x2f8f6b, 14, 1.6, 0),
  me = { x: 0, y: 0, z: 0, a: Math.PI },
  keys = {};
addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'KeyE') toggle();
  if (e.code === 'KeyF') board();
  if (e.code === 'KeyR') pour();
});
addEventListener('keyup', (e) => {
  keys[e.code] = false;
});
let pad = null,
  time = () => performance.now() / 1000,
  toggle = () => {},
  board = () => {},
  pour = () => {},
  wet = false,
  each = () => {},
  taxi = null,
  vr = null,
  race = null,
  moves = null,
  hands = null;
// A car of our own. On its own page it simply stands there, with the link everyone can get in.
const car = new THREE.Group();
{
  const body = new THREE.MeshStandardMaterial({ color: 0xd8dde2, roughness: 0.35, metalness: 0.3 }),
    glass = new THREE.MeshStandardMaterial({ color: 0x1b2a33, roughness: 0.1 }),
    rubber = new THREE.MeshStandardMaterial({ color: 0x15181a }),
    add = (g, m, x, y, z) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      car.add(o);
      return o;
    };
  add(new THREE.BoxGeometry(1.8, 0.55, 4.4), body, 0, 0.62, 0);
  add(new THREE.BoxGeometry(1.5, 0.5, 2.1), glass, 0, 1.14, -0.25);
  add(new THREE.BoxGeometry(1.52, 0.08, 1.7), body, 0, 1.42, -0.25);
  for (const x of [-0.85, 0.85])
    for (const z of [-1.35, 1.4])
      add(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 20).rotateZ(Math.PI / 2), rubber, x, 0.34, z);
}
car.position.set(-4, 0, -3);
if (!NIGHT) scene.add(car);

// ---- 2. The link. If the page runs on its own it never comes about, and everything above still plays.
connect().then((link) => {
  [me.x, me.z] = link.local(link.arrival.lat, link.arrival.lon);
  {
    const [dx, dz] = dirOf(link.frame, link.arrival.bearing);
    me.a = Math.atan2(dx, dz);
  }
  const presence = createPresence(link, {
    THREE,
    scene,
    camera: () => camera,
    ground: () => 0,
    basic: ({ color }) => new THREE.MeshBasicMaterial({ color, fog: false }),
    self: true
  }); // self: you are drawn, too, exactly as the others see you
  presence.placePortal(me.x + 7, me.z - 9, 0, -1, 0);
  // VR: walking, hands, names and the menu come with the SDK. The world says where the person is and takes the new place.
  vr = createVR(link, {
    THREE,
    renderer,
    scene,
    camera,
    presence,
    ground: () => 0,
    me: () => ({ x: me.x, y: 0, z: me.z, dx: Math.sin(me.a), dz: Math.cos(me.a) }),
    move: (x, y, z, dx, dz) => {
      me.x = x;
      me.z = z;
      me.a = Math.atan2(dx, dz);
    },
    use: () => board()
  });
  // Race: the course is in world.json. Everyone who names the same course races along, each in their own version of the place.
  race = createRace(link, { THREE, scene, camera: () => camera, ground: () => 0, vr });
  // Jump with Space, duck with C, slap with Q. On the phone as a controller each gets a button. Not while driving.
  moves = createMoves(link, { can: () => taxi?.seat == null && !race.on && !vr.on });
  // Rain: R switches it for everyone. While it rains everyone holds an umbrella, in the hand that is free. It describes itself, see hands.js.
  // It is put away to drive and comes back out afterwards. U puts it away for good.
  const rain = link.shared('rain', false);
  rain.on((on) => {
    wet = !!on;
    drops.visible = wet;
  });
  pour = () => rain.update((on) => !on);
  hands = createHands(link, {
    items: [UMBRELLA],
    now: () => ({ rain: wet }),
    can: () => taxi?.seat == null && !race.on && !vr.on
  });
  // Clock: the tram is a function of time, so it is in the same place for everyone.
  time = () => link.time() ?? performance.now() / 1000;
  // Phone as a controller: the visitor scans a code and steers with a finely graded stick. Without this line it would press W, A, S and D.
  // The button to get in and out appears next to the car on its own and presses F.
  if (!NIGHT) {
    pad = link.pad;
    pad.show({ left: 'stick' });
  }
  // Things: the lamp belongs to everyone. Press E and it switches for all.
  const light = link.shared('lampe', false);
  light.on((on) => bulb.material.color.set(on ? 0xffd27a : 0x3a4046));
  toggle = () => light.update((on) => !on);
  // Anything else to do at a place gets its button like this: next to the lamp the phone shows what a press will do.
  if (!NIGHT)
    link.action('lamp', {
      at: { x: 0, z: -13.4 },
      label: () =>
        light.value
          ? { en: 'Light off', de: 'Licht aus', ku: 'Vemirîne' }
          : { en: 'Light on', de: 'Licht an', ku: 'Vêxe' },
      run: () => toggle()
    });
  // Your own buttons go into our round menu, on the computer, the phone and in VR. A switch shows its state, a list opens a choice.
  if (!NIGHT) {
    link.menu.add('lamp', {
      label: { en: 'Lamp', de: 'Lampe', ku: 'Lampe' },
      icon: 'light',
      key: 'E',
      on: () => light.value === true,
      run: () => toggle()
    });
    const spots = {
      square: [{ en: 'Square', de: 'Platz', ku: 'Meydan' }, 0, 0],
      lamp: [{ en: 'The lamp', de: 'Die Lampe', ku: 'Lampe' }, 0, -11],
      car: [{ en: 'The car', de: 'Das Auto', ku: 'Erebe' }, -1, -3]
    };
    link.menu.add('places', {
      label: { en: 'Places', de: 'Orte', ku: 'Cih' },
      icon: 'pin',
      can: () => !taxi || taxi.seat === null,
      list: Object.entries(spots).map(([id, [label]]) => ({ id, label })),
      run: (id) => {
        [, me.x, me.z] = spots[id];
      }
    });
  }
  // Vehicles: described once, then everyone can get in. The server gives each seat to one person only and passes on where the driver goes.
  // In the versions next door the SDK draws a neutral car in its place. Press F to get in and out.
  if (!NIGHT) {
    taxi = link.thing('car-1', {
      type: 'car',
      at: link.spot(-4, 0, -3, 0, 1),
      size: [1.8, 1.5, 4.4],
      speed: 30,
      seats: [{ drives: true }, {}, {}, {}]
    });
    const seat = () => {
      const w = taxi.where();
      me.x = w.x;
      me.z = w.z;
      me.a = Math.atan2(w.dx, w.dz);
      wheel.v = 0;
    };
    board = async (n = 0) => {
      if (taxi.seat !== null) {
        const w = taxi.where();
        await taxi.leave();
        me.x = w.x + w.dz * 1.8;
        me.z = w.z - w.dx * 1.8;
      } else if (Math.hypot(me.x - car.position.x, me.z - car.position.z) < 6) {
        const r = await taxi.enter(n);
        if (r.ok) seat();
      }
    };
    taxi.on((t, why) => {
      if (why === 'held') {
        window.web3d.held = (window.web3d.held ?? 0) + 1;
        seat();
      }
    }); // the server refused a jump: carry on from where the car really is
  }
  // Switching from a neighbouring world: carry on exactly where the person stands and looks.
  link.on('place', (p) => {
    [me.x, me.z] = link.local(p.lat, p.lon);
    const [dx, dz] = dirOf(link.frame, p.bearing);
    me.a = Math.atan2(dx, dz);
  });
  // Moment: people may turn the clock and the seasons, and because world.json says "shared" it turns for everyone. Only light and colours change, the shared clock runs on.
  if (!NIGHT)
    link.on('moment', ({ hour, month }) => {
      const now = new Date(),
        h = hour ?? now.getUTCHours() + now.getUTCMinutes() / 60,
        m = month ?? now.getUTCMonth() + 1,
        a = ((h - 13.4) / 24) * 2 * Math.PI,
        up = 0.4 * Math.sin(((m - 3.7) / 6) * Math.PI) * 0.9 + 0.4 * Math.cos(a),
        day = Math.max(0, Math.min(1, (up + 0.12) / 0.4)),
        low = Math.exp(-((up - 0.02) ** 2) / 0.012);
      const c = new THREE.Color(0x0a1230)
        .lerp(new THREE.Color(0x87a9b8), day)
        .lerp(new THREE.Color(0xd98aa6), low * 0.6);
      scene.background.copy(c);
      scene.fog.color.copy(c);
      sun.position.set(-Math.sin(a) * 40, Math.max(3, up * 60), 20);
      sun.intensity = 2.4 * day;
      hemi.intensity = 0.25 + 1.95 * day;
      ground.material.color.set(m <= 3 || m >= 11 ? 0xdfe9f0 : m === 9 || m === 10 ? 0x9a8a4a : 0x5f7a5c);
      window.web3d.sky = { day, hour: h, month: m };
    });
  each = (dt) => {
    vr.update(dt);
    if (taxi) {
      const w = taxi.where();
      if (w) {
        car.position.set(w.x, w.y, w.z);
        car.rotation.y = Math.atan2(w.dx, w.dz);
        if (taxi.seat !== null) {
          me.x = w.x;
          me.z = w.z;
          if (!taxi.driving) me.a = Math.atan2(w.dx, w.dz);
        }
      }
    }
    link.pose(me.x, me.y, me.z, Math.sin(me.a), Math.cos(me.a));
    presence.update(dt, { ...me, dx: Math.sin(me.a), dz: Math.cos(me.a) });
  };
  window.web3d = {
    link,
    presence,
    me,
    tram,
    light,
    toggle,
    car,
    wheel,
    vr,
    race,
    moves,
    hands,
    rain: pour,
    get taxi() {
      return taxi;
    },
    board: (s) => board(s),
    keys
  };
  link.ready();
});

// Rain as short lines that fall in a box around the camera
const N = 1400,
  drops = new THREE.LineSegments(
    new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3)),
    new THREE.LineBasicMaterial({ color: 0xdcecf5, transparent: true, opacity: 0.38, fog: false })
  );
drops.visible = false;
drops.frustumCulled = false;
scene.add(drops);
const fall = (t) => {
  const p = drops.geometry.attributes.position,
    h = (i, k) => {
      const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
      return v - Math.floor(v);
    };
  for (let i = 0; i < N; i++) {
    const x = camera.position.x + (h(i, 1) - 0.5) * 36,
      z = camera.position.z + (h(i, 2) - 0.5) * 36,
      y = 14 - ((h(i, 3) * 14 + t * (9 + h(i, 4) * 3)) % 14);
    p.setXYZ(i * 2, x, y, z);
    p.setXYZ(i * 2 + 1, x + 0.02, y + 0.34, z);
  }
  p.needsUpdate = true;
};
const wheel = { v: 0 }; // speed of the car you drive
let last = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.1, (now - last) / 1000),
    push = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) + (pad?.go ?? 0),
    go = push * dt * (moves?.low ? 2.5 : 6),
    steer =
      (keys.KeyA || keys.ArrowLeft ? 1 : 0) -
      (keys.KeyD || keys.ArrowRight ? 1 : 0) +
      (vr?.input.steer ?? 0) +
      (pad?.steer ?? 0),
    gas = vr?.on ? vr.input.go : Math.max(-1, Math.min(1, push));
  last = now;
  const racing = race?.update(dt);
  if (racing) {
    me.x = race.me.x;
    me.z = race.me.z;
    me.a = Math.atan2(race.me.dx, race.me.dz);
  } else if (taxi?.driving) {
    wheel.v += (gas * 14 - wheel.v) * Math.min(1, dt * 0.9);
    me.a += steer * dt * Math.max(-1, Math.min(1, wheel.v / 6));
    me.x += Math.sin(me.a) * wheel.v * dt;
    me.z += Math.cos(me.a) * wheel.v * dt;
    taxi.drive(me.x, 0, me.z, Math.sin(me.a), Math.cos(me.a));
  } else if (taxi?.seat == null) {
    me.a += steer * dt * 2.2;
    me.x += Math.sin(me.a) * go;
    me.z += Math.cos(me.a) * go;
  }
  tram.position.z = Math.sin(time() * 0.2) * 34;
  if (!vr?.on && renderer.domElement.width !== Math.floor(innerWidth * renderer.getPixelRatio())) {
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  }
  const up = ((moves?.up ?? 0) - (moves?.low ?? 0)) * 0.3,
    back = taxi?.seat != null ? 9 : 5; // the camera only follows a little when you jump and duck: if it went all the way, you would not see yourself jump
  if (!vr?.on && !racing) camera.position.set(me.x - Math.sin(me.a) * back, 3.2 + up, me.z - Math.cos(me.a) * back);
  if (!vr?.on && !racing) {
    camera.lookAt(me.x, 1.6 + up, me.z);
    camera.updateMatrixWorld();
  }
  if (wet) fall(now / 1000);
  each(dt);
  renderer.render(scene, camera);
});
