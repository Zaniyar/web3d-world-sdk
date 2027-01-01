// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// A street at dusk to try surfaces for advertising on. ?pick opens the tool that finds them, ?ads shows samples on the ones chosen below.
// Without either it is simply a street. Drag to look around.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createAds } from '/sdk/v1/ads.js';
import { pickSurfaces } from '/sdk/v1/surfaces.js';

const canvas = document.getElementById('view'),
  want = new URLSearchParams(location.search),
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene(),
  cam = new THREE.PerspectiveCamera(50, 1, 0.1, 400);
scene.fog = new THREE.Fog(0x6a6f9a, 40, 190);
const std = (color, more) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...more }),
  box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).toNonIndexed().translate(x, y, z),
  put = (geo, mat, name = '', to = scene) => {
    const m = new THREE.Mesh(Array.isArray(geo) ? mergeGeometries(geo) : geo, mat);
    m.castShadow = m.receiveShadow = true;
    m.name = name;
    to.add(m);
    return m;
  };
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

{
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 512;
  const g = c.getContext('2d'),
    f = g.createLinearGradient(0, 0, 0, 512);
  [
    [0, '#18264e'],
    [0.3, '#47508c'],
    [0.43, '#a67ba6'],
    [0.5, '#f2b7a6'],
    [0.52, '#6a6f9a'],
    [1, '#2a2f4a']
  ].forEach((s) => f.addColorStop(...s));
  g.fillStyle = f;
  g.fillRect(0, 0, 4, 512);
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  scene.background = t;
  scene.environment = t;
  scene.environmentIntensity = 0.75;
}
const sun = new THREE.DirectionalLight(0xffc9b0, 2.4);
sun.position.set(-40, 34, 46);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 50, bottom: -40, far: 160 });
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.05;
scene.add(sun);

// The ground, pavements and rails
put(box(13, 0.1, 220, 0, -0.05, -60), std(0x3a3f4b, { roughness: 0.6 }));
put(
  [-1, 1].map((s) => box(6, 0.25, 220, s * 9.5, 0.02, -60)),
  std(0x8d8f9a)
);
put(
  [-3.4, -2, 2, 3.4].map((x) => box(0.09, 0.02, 220, x, 0.01, -60)),
  std(0xc8ccd6, { metalness: 0.9, roughness: 0.3 })
);
// Houses with real window openings. One side of the street is a single mesh, as exporters like to make it.
const glass = [],
  lit = [],
  trim = [],
  roofs = [],
  COLORS = [0xd8c3a5, 0xb9736a, 0x8fa6b2, 0xe3dccb, 0x9a8fb0, 0xc79a78];
for (const side of [-1, 1])
  for (let i = 0, z = 14; i < 9; i++) {
    const w = 12 + rnd() * 5,
      floors = 3 + Math.floor(rnd() * 3),
      h = floors * 3.5 + 1.2,
      bare = side < 0 ? i === 2 : i === 4,
      shape = new THREE.Shape(
        [
          [0, 0],
          [w, 0],
          [w, h],
          [0, h]
        ].map((p) => new THREE.Vector2(...p))
      ),
      n = Math.floor(w / 2.7),
      gap = w / n,
      X = side * 12.5,
      front = [];
    for (let f = 0; f < floors; f++)
      for (let k = 0; k < n; k++) {
        if (bare && f) continue;
        const a = gap * (k + 0.5) - 0.65,
          b = f * 3.5 + 0.9,
          door = f === 0,
          t = door ? 2.5 : 2;
        shape.holes.push(
          new THREE.Path(
            [
              [a, b],
              [a, b + t],
              [a + 1.3, b + t],
              [a + 1.3, b]
            ].map((p) => new THREE.Vector2(...p))
          )
        );
        front.push([a + 0.65, b + t / 2, t]);
      }
    const wall = new THREE.ExtrudeGeometry(shape, { depth: 0.4, bevelEnabled: false });
    const turn = (g) => g.rotateY(side < 0 ? Math.PI / 2 : -Math.PI / 2).translate(X, 0, side < 0 ? z : z - w);
    put(
      [turn(wall), box(9, h, w - 0.02, X + side * 5, h / 2, z - w / 2)],
      std(COLORS[(i * 2 + (side > 0 ? 3 : 0)) % 6]),
      'house'
    );
    for (const [u, v, t] of front) {
      const zz = side < 0 ? z - u : z - w + u;
      (rnd() < 0.42 ? lit : glass).push(box(0.1, t, 1.3, X - side * 0.05, v, zz));
      trim.push(box(0.35, 0.14, 1.6, X - side * 0.55, v - t / 2 - 0.07, zz));
    }
    trim.push(box(0.7, 0.45, w, X - side * 0.5, h - 0.1, z - w / 2));
    roofs.push(box(9.6, 0.5, w, X + side * 4.6, h + 0.3, z - w / 2));
    z -= w;
  }
put(glass, std(0x1b2b44, { roughness: 0.15, metalness: 0.6 }));
put(lit, std(0xffc98a, { emissive: 0xffa85a, emissiveIntensity: 1.3 }));
put(trim, std(0xe9e4da));
put(roofs, std(0x3b3540));
// A free-standing board, a screen over the street corner, a shelter with a poster, lamps
put(
  [box(7, 3.6, 0.25, 0, 0, 0), box(0.3, 6, 0.3, -2.4, -3, -0.28), box(0.3, 6, 0.3, 2.4, -3, -0.28)],
  std(0xd9dde2)
).applyMatrix4(new THREE.Matrix4().makeRotationY(0.45).setPosition(-8.6, 5.6, -46)); // no name: found by its shape
const big = put(box(0.3, 3.4, 6, 11.3, 6.4, 1), std(0x11161d, { roughness: 0.3 }), 'LED screen');
big.castShadow = true;
put(
  [box(0.12, 2.6, 3.8, -11.2, 1.45, -4), box(1.9, 0.12, 4.2, -10.4, 2.8, -4)],
  std(0x59636e, { metalness: 0.5, roughness: 0.4 }),
  'shelter'
);
put(box(1.5, 2.1, 0.14, -10.3, 1.55, -6), std(0xf0f0f0), 'poster');
for (let z = -9; z > -100; z -= 18)
  for (const s of [-1, 1]) {
    put([box(0.14, 6, 0.14, s * 7.1, 3, z), box(1.4, 0.1, 0.14, s * 6.5, 6, z)], std(0x22272f));
    put(
      new THREE.SphereGeometry(0.22, 16, 12).translate(s * 5.9, 5.85, z),
      std(0xfff0d8, { emissive: 0xffd9a0, emissiveIntensity: 4 })
    );
  }
// The tram, moving. A picture on it has to move with it.
const tram = new THREE.Group();
tram.name = 'tram';
scene.add(tram);
put(
  [box(2.5, 1.35, 15, 0, 1.15, 0), box(2.5, 0.5, 15, 0, 3.25, 0)],
  std(0xe8ecef, { roughness: 0.35 }),
  'tram side',
  tram
);
put(box(2.42, 1.3, 14.8, 0, 2.4, 0), std(0x16263c, { roughness: 0.1, metalness: 0.7 }), 'glazing', tram);
put([box(2, 0.5, 13, 0, 0.3, 0), box(1.4, 0.3, 4, 0, 3.65, 0)], std(0x2a2f38), 'below', tram);

// ---- What a creator writes: where advertising may be. Copied from the tool (?pick).
const spots = [
  { id: 'corner-screen', kind: 'screen', at: [11.15, 6.4, 1], out: [-1, 0, 0], size: [5.76, 3.2] },
  { id: 'shelter', kind: 'board', at: [-10.3, 1.55, -5.93], out: [0, 0, 1], size: [1.44, 1.97] },
  { id: 'gable', kind: 'wall', at: [-12.1, 9.5, -18.4], out: [1, 0, 0], size: [11, 6.4] },
  { id: 'tram-side', kind: 'vehicle', at: [1.25, 1.15, 0], out: [1, 0, 0], size: [9, 1.15], on: 'tram' }
];

const look = { yaw: -0.02, pitch: 0.03 };
cam.position.set(1, 3.1, 15.5);
cam.rotation.order = 'YXZ';
cam.updateMatrixWorld();
let held = null;
canvas.addEventListener('pointerdown', (e) => {
  held = [e.clientX, e.clientY];
});
addEventListener('pointerup', () => {
  held = null;
});
addEventListener('pointermove', (e) => {
  if (!held) return;
  look.yaw += (e.clientX - held[0]) * 0.003;
  look.pitch = Math.max(-1, Math.min(1, look.pitch + (e.clientY - held[1]) * 0.003));
  held = [e.clientX, e.clientY];
});
const fit = () => {
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.setSize(innerWidth, innerHeight, false);
  cam.aspect = innerWidth / innerHeight;
  cam.updateProjectionMatrix();
};
fit();
addEventListener('resize', fit);
let ads = null,
  tool = null;
if (want.has('pick')) tool = pickSurfaces({ THREE, scene, camera: () => cam, canvas });
else {
  ads = createAds({ THREE, scene, spots });
  if (want.has('ads')) for (const s of spots) ads.preview(s.id);
}
const still = want.get('t');
renderer.setAnimationLoop((ms) => {
  const t = still === null ? ms / 1000 : Number(still);
  tram.position.set(-2.7, 0, 10 - ((t * 5) % 110));
  cam.rotation.set(look.pitch, look.yaw, 0);
  renderer.render(scene, cam);
});
window.street = { THREE, scene, cam, tram, spots, ads, tool, look };
