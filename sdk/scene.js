// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// Shows other travellers, what they drive in other versions of this place, and the portal in a Three.js scene.
// The world passes in its own Three.js instance; the SDK does not bring a second one. Everything lives in one group, dispose() takes it all away again.
import { Cast } from './cast.js';
import { createPassages } from './passage.js';
import { BODY, FAR, joints, model, ring } from './models.js';

/**
 * @param opts.THREE     the world's Three.js
 * @param opts.scene     the world's scene
 * @param opts.camera    () => current camera
 * @param opts.ground    (x, z, h) => ground height in the world
 * @param opts.basic     (params) => an unlit material that fits the world's render pipeline
 * @param opts.visitors  'all' (default), 'people', 'own' or 'none': how much of the neighbouring versions of this place may appear here
 * @param opts.models    { car: (thing) => Object3D } your own look for vehicles from other versions, front towards +z, in metres
 * @param opts.person    ({ id, name, hue, foreign }) => Object3D, or { object, update(state, dt), dispose() }: your own figure for a traveller.
 *                       In metres, feet at the origin, front towards +z. state: { walk, phase, pace, sit, wave, lost }. walk: 0 stands, 1 walks, 2 runs.
 *                       lost: their connection is gone, their name shows a sign for it; draw them fainter if you can.
 *                       sit: null or 'car', 'bike', 'horse', 'seat'. Without update() we draw our figure while someone sits. Return null for ours.
 *                       Name, voice ring, place and direction stay with the SDK.
 */
export function createPresence(link, { THREE, scene, camera, ground, basic, visitors, models = {}, person = null }) {
  const cast = new Cast(link, { ground, visitors, models }),
    root = new THREE.Group();
  root.name = 'web3d';
  scene.add(root);
  const V = new THREE.Vector3(),
    S = cast.S,
    trash = new Set();
  const geo = (d) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(d.tri ?? d.line, 3));
      if (d.shade) g.setAttribute('color', new THREE.BufferAttribute(d.shade, 3));
      trash.add(g);
      return g;
    },
    parts = Object.fromEntries(Object.entries(BODY).map(([k, v]) => [k, geo(v)])),
    whole = geo(FAR),
    shapes = new Map();
  const paint = (hue, l = 0.66, shaded = true) => {
      const m = basic({ color: new THREE.Color().setHSL((hue % 360) / 360, 0.8, l) });
      m.vertexColors = shaded;
      return m;
    },
    flat = (o) => {
      o.traverse((x) => {
        x.frustumCulled = false;
      });
      return o;
    };
  const free = (o, m) => {
    root.remove(o);
    for (const x of m) x.dispose();
  };

  function figure(q) {
    const m = paint(q.hue),
      g = new THREE.Group(),
      near = new THREE.Group(),
      far = new THREE.Mesh(whole, m);
    for (const [part] of joints()) {
      const x = new THREE.Mesh(parts[part], m);
      x.rotation.order = 'XYZ';
      near.add(x);
    }
    g.add(near, far);
    g.scale.setScalar(S);
    root.add(flat(g));
    const f = { g, near, far, m: [m], own: null };
    if (person)
      try {
        const o = person({ id: q.id, name: q.name, hue: q.hue, foreign: q.foreign });
        if (o) {
          f.own = o.isObject3D ? { object: o } : o;
          g.add(f.own.object);
        }
      } catch (e) {
        f.own = null;
        console.warn('[web3d] person():', e);
      }
    return f;
  }
  const drop = (f) => {
    if (f.own) {
      f.g.remove(f.own.object);
      try {
        f.own.dispose?.();
      } catch (e) {
        console.warn('[web3d] person().dispose:', e);
      }
    }
    free(f.g, f.m);
  };
  function vehicle(r) {
    const own = models[r.what.type];
    if (own) {
      const o = own(r.thing),
        g = new THREE.Group();
      g.add(o);
      g.scale.setScalar(S);
      g.rotation.order = 'YXZ';
      root.add(g);
      return { g, m: [], own: true };
    }
    const d = model(r.what);
    let s = shapes.get(d);
    if (!s) shapes.set(d, (s = [geo({ tri: d.tri, shade: d.shade }), geo({ line: d.line })]));
    const body = paint(r.hue, 0.62),
      edge = paint(r.hue, 0.8, false),
      g = new THREE.Group(),
      a = new THREE.Mesh(s[0], body),
      b = new THREE.LineSegments(s[1], edge);
    for (const m of [body, edge]) {
      m.transparent = true;
      m.depthWrite = false;
    }
    body.side = THREE.DoubleSide;
    a.renderOrder = 8;
    b.renderOrder = 9;
    g.add(a, b);
    g.scale.setScalar(S);
    g.rotation.order = 'YXZ';
    root.add(flat(g));
    return { g, m: [body, edge] };
  }
  const people = new Map(),
    rides = new Map(),
    between = createPassages({ THREE, root, basic, cast });
  let door = null,
    gate = null;

  /** Where a point of the world is on the screen: [0..1, 0..1], or [null] when it is behind the camera, too far or outside. */
  function screen(x, y, z, far) {
    const cam = camera(),
      e = cam.matrixWorldInverse.elements,
      w = cam.matrixWorld.elements,
      d = Math.hypot(x - w[12], z - w[14]);
    V.set(x, y, z).project(cam);
    // With a reversed depth buffer z runs from 1 (near) to 0 (far); behind the camera the view direction decides.
    const zv = e[2] * x + e[6] * y + e[10] * z + e[14];
    return zv > 0 || d > far || Math.abs(V.x) > 1.1 || Math.abs(V.y) > 1.1 ? [null] : [(V.x + 1) / 2, (1 - V.y) / 2];
  }
  const aim = (x, y, z) => {
    const c = camera(),
      e = c.matrixWorldInverse.elements,
      p = c.projectionMatrix.elements,
      a = [0, 1, 2].map((i) => e[i] * x + e[i + 4] * y + e[i + 8] * z + e[i + 12]);
    return [0, 1, 3].map((i) => p[i] * a[0] + p[i + 4] * a[1] + p[i + 8] * a[2] + p[i + 12]);
  };
  return {
    root,
    cast,
    count: () => cast.people.size,
    placePortal: (...a) => cast.placePortal(...a),
    portalAt: () => cast.portal && { x: cast.portal.x, z: cast.portal.z },
    /** Call once per frame. me: { x, y, z } */
    update(dt, me) {
      const now = cast.step(dt, me),
        pt = link.time() ?? now / 1000,
        cam = V.setFromMatrixPosition(camera().matrixWorld).clone();
      for (const q of cast.people.values()) {
        let f = people.get(q);
        if (!f) people.set(q, (f = figure(q)));
        const hop = now < q.wave && !q.sit ? Math.abs(Math.sin(now / 220)) * 0.06 * S : 0,
          d = Math.hypot(q.x - cam.x, q.z - cam.z) / S;
        f.g.position.set(q.x, q.y + hop, q.z);
        f.g.rotation.y = Math.atan2(q.dx, q.dz);
        f.g.visible = Math.hypot(q.x - me.x, q.z - me.z) < 1500 * S;
        if (q.out >= 1) f.g.visible = false;
        if (f.show !== q.show) {
          f.show = q.show;
          f.m[0].transparent = q.show < 1;
          f.m[0].opacity = q.show;
        }
        const mine = !!f.own && (!q.sit || !!f.own.update),
          far = d > 45 && !q.sit;
        f.near.visible = !mine && !far;
        f.far.visible = !mine && far;
        if (f.own) {
          f.own.object.visible = mine && q.out < 0.5;
          if (f.own.object.visible && f.g.visible)
            try {
              f.own.update?.(
                { walk: q.walk, phase: q.phase, pace: q.pace, sit: q.sit, wave: now < q.wave, lost: q.lost },
                dt
              );
            } catch (e) {
              console.warn('[web3d] person().update:', e);
              f.g.remove(f.own.object);
              f.own = null;
            }
        }
        if (f.near.visible && f.g.visible) {
          const js = joints({ walk: q.walk, phase: q.phase, sit: q.sit, wave: now < q.wave ? now / 1000 : 0 });
          f.near.children.forEach((o, i) => {
            const [, x, y, z, a, b] = js[i];
            o.position.set(x, y, z);
            o.rotation.set(a, 0, b);
          });
        }
        cast.put(q.tag, ...(q.out > 0.5 ? [null] : screen(q.x, q.y + (q.sit ? 1.2 : 1.98) * S, q.z, 160 * S)));
      }
      for (const [q, f] of people)
        if (cast.people.get(q.id) !== q) {
          drop(f);
          people.delete(q);
        }
      for (const r of cast.rides.values()) {
        let v = rides.get(r);
        if (!v || v.what !== r.what || v.hue !== r.hue) {
          if (v) free(v.g, v.m);
          rides.set(r, (v = vehicle(r)));
          v.what = r.what;
          v.hue = r.hue;
        }
        v.g.position.set(r.x, r.y, r.z);
        v.g.rotation.set((-r.pitch * Math.PI) / 180, Math.atan2(r.dx, r.dz), (r.roll * Math.PI) / 180);
        cast.mark(r, ...screen(r.x, r.y + 0.8 * S, r.z, 60 * S));
        if (!v.own) {
          v.m[0].opacity = (r.what.shape === 'race' ? 0.5 : 0.26) * r.alpha * r.veil;
          v.m[1].opacity = (0.8 + 0.12 * Math.sin(pt * 2.2)) * r.alpha * r.veil;
          v.g.visible = r.alpha * r.veil > 0.01;
        }
      }
      for (const [r, v] of rides)
        if (cast.rides.get(r.thing) !== r) {
          free(v.g, v.m);
          rides.delete(r);
        }
      cast.dots(aim, me);
      const p = cast.portal;
      if (p) {
        if (door?.p !== p) {
          if (door) free(door.g, door.m);
          const m = [basic({ color: new THREE.Color(0x8ff3e4) }), basic({ color: new THREE.Color(0xb9a6ff) })],
            outer = new THREE.Mesh(geo(ring(1.9, 0.09)), m[0]),
            inner = new THREE.Mesh(geo(ring(1.72, 0.03)), m[1]),
            g = new THREE.Group();
          g.add(outer, inner);
          g.position.set(p.x, p.y + 1.85 * S, p.z);
          g.scale.setScalar(S);
          g.rotation.y = Math.atan2(p.nx, p.nz);
          root.add(flat(g));
          door = { p, g, m, outer, inner };
        }
        const w1 = Math.sin(pt * 1.7) * 0.035,
          w2 = Math.sin(pt * 2.6 + 1) * 0.045;
        door.outer.scale.set(1 + w1, 1 - w1, 1);
        door.inner.scale.set(1 - w2, 1 + w2, 1);
        door.inner.rotation.z = pt / 0.9; // shared clock: the ring looks the same to everyone
        cast.put(p.tag, ...screen(p.x, p.y + 4.1 * S, p.z, 220 * S));
      }
      between.update(pt, now, cam, me);
      for (const q of cast.passages.values())
        cast.put(
          q.tag,
          ...(q.y === null || Math.hypot(q.x - me.x, q.z - me.z) > 24 * S
            ? [null]
            : screen(q.x, q.y + (q.open ? 3.75 : 2.5) * S, q.z, 60 * S))
        );
      // Race: the next gate glows. The server says which one that is.
      const c = cast.gate;
      if (gate && gate.c !== c) {
        free(gate.g, gate.m);
        gate = null;
      }
      if (c) {
        if (!gate) {
          const m = [basic({ color: new THREE.Color(0x5dffc0) })],
            g = new THREE.Group(),
            beam = new THREE.Mesh(geo(ring(0.25, 0.25, false, 8, 6)), m[0]),
            hoop = new THREE.Mesh(geo(ring(c.radius, 0.35, true, 64, 8)), m[0]);
          beam.scale.set(1, 120, 1);
          beam.position.y = 60;
          g.add(beam, hoop);
          g.position.set(c.x, c.y + 0.6 * S, c.z);
          g.scale.setScalar(S);
          root.add(flat(g));
          gate = { c, g, m, hoop };
        }
        gate.hoop.position.y = 1.4 + Math.sin(pt * 2) * 1.2;
        cast.put(c.tag, ...screen(c.x, c.y + 9 * S, c.z, 4000 * S));
      }
      root.updateMatrixWorld(true); // some worlds turn automatic updates off
    },
    /** Takes everything of ours out of the world again. */
    dispose() {
      for (const f of people.values()) drop(f);
      for (const f of [...rides.values(), door, gate]) if (f) free(f.g, f.m);
      for (const g of trash) g.dispose();
      between.dispose();
      scene.remove(root);
      cast.dispose();
    }
  };
}
