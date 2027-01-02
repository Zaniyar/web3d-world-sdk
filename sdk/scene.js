// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// Shows other travellers, what they drive in other versions of this place, and the portal in a Three.js scene.
// The world passes in its own Three.js instance; the SDK does not bring a second one. Everything lives in one group, dispose() takes it all away again.
import { Cast } from './cast.js';
import { createPassages } from './passage.js';
import { lookFor, puppet, Rack } from './avatar.js';
import { describeFigure, dress, partOf } from './figure.js';
import { bendArms, carrier, fit, gripAt, lift, over } from './hands.js';
import { BODY, FAR, joints, model, ring, waving } from './models.js';

/**
 * @param opts.THREE     the world's Three.js
 * @param opts.scene     the world's scene
 * @param opts.camera    () => current camera
 * @param opts.ground    (x, z, h) => ground height in the world
 * @param opts.basic     (params) => an unlit material that fits the world's render pipeline
 * @param opts.visitors  'all' (default), 'people', 'own' or 'none': how much of the neighbouring versions of this place may appear here
 * @param opts.models    { car: (thing) => Object3D } your own look for vehicles from other versions, front towards +z, in metres
 * @param opts.person    ({ id, name, hue, foreign, figure, self }) => Object3D, or { object, update(state, dt), dispose() }: your own figure for a traveller.
 *                       In metres, feet at the origin, front towards +z. state: { walk, phase, pace, sit, wave, lost, slap, hit }. walk: 0 stands, 1 walks, 2 runs.
 *                       slap: 0 to 1 while they swing the right arm. Jumping and swaying are done for you.
 *                       lost: their connection is gone, their name shows a sign for it; draw them fainter if you can.
 *                       sit: null or 'car', 'bike', 'horse', 'seat'. Without update() we draw our figure while someone sits. Return null for ours.
 *                       held: what they have in their hands, [{ id, side, up, open }], see hands.js. Return hands: { left, right } as well, two nodes that sit in the fists
 *                       with the thumb side towards +y, and we put it there. Without them it hovers beside the figure or stays away, as the thing itself says.
 *                       figure: what they chose in their passport, as words and colours, see describeFigure() in figure.js, or null. Called again when they change it, their name or what they wear.
 *                       Name, voice ring, place and direction stay with the SDK.
 * @param opts.self      true: also draws the visitor, exactly as the others see them, at the spot and in the direction given to update(). Leave out your own figure then.
 * @param opts.avatars   false: people who brought an avatar of their own appear as our simple figure, for example because of your style
 */
export function createPresence(
  link,
  { THREE, scene, camera, ground, basic, visitors, models = {}, person = null, self = false, avatars = true }
) {
  const cast = new Cast(link, { ground, visitors, models, self }),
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
  const paint = (hue, l = 0.66, shaded = true, both = false) => {
      const m = basic({ color: new THREE.Color().setHSL((hue % 360) / 360, 0.8, l) });
      m.vertexColors = shaded;
      if (both) m.side = THREE.DoubleSide;
      /* a hat is seen from below, too */ return m;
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

  const asks = (q) => [q.name, q.figure, q.body?.id, ...Object.keys(q.on ?? {})].join('|'); // when this changes, the world is asked for its figure again
  function figure(q) {
    const m = paint(q.hue, undefined, undefined, true),
      g = new THREE.Group(),
      near = new THREE.Group(),
      far = new THREE.Mesh(whole, m);
    g.rotation.order = 'YXZ';
    for (const [part] of joints()) {
      const x = new THREE.Mesh(parts[part], m);
      x.rotation.order = 'XYZ';
      near.add(x);
    }
    g.add(near, far);
    g.scale.setScalar(S);
    root.add(flat(g));
    const f = { g, near, far, m: [m], own: null, asked: asks(q), code: null, hue: q.hue };
    if (person)
      try {
        const o = person({
          id: q.id,
          name: q.name,
          hue: q.hue,
          foreign: q.foreign,
          figure: describeFigure(q.figure),
          self: !!q.self
        });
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
  // What people chose in their passport. Two who look the same share it, and it is freed with the last one.
  const closet = new Map(),
    put = (code) => {
      const c = closet.get(code);
      if (!c || --c.n) return;
      closet.delete(code);
      for (const g of c.all) {
        trash.delete(g);
        g.dispose();
      }
    };
  function wear(f, q) {
    const d = dress(q.outfit, true);
    let c = null;
    if (d) {
      c = closet.get(q.outfit);
      if (!c) {
        const g = Object.fromEntries(
          ['trunk', 'thigh', 'shin', 'shin2', 'arm', 'arm2', 'far'].filter((k) => d[k]).map((k) => [k, geo(d[k])])
        );
        closet.set(q.outfit, (c = { g, n: 0, all: Object.values(g) }));
      }
      c.n++;
    }
    put(f.code);
    f.code = q.outfit;
    f.near.children.forEach((o, i) => {
      const part = joints()[i][0];
      o.geometry = c ? partOf(c.g, part, i) : parts[part];
    });
    f.far.geometry = c ? c.g.far : whole;
    if (c) f.m[0].color.setRGB(1, 1, 1);
    else f.m[0].color.setHSL((q.hue % 360) / 360, 0.8, 0.66);
  }
  // Avatars people brought along, see avatar.js. Until one has loaded, and for everyone further away, our own figure stands there.
  const rack = new Rack(link),
    looks = new Map();
  const undress = (f) => {
    if (!f.doll) return;
    f.g.remove(f.doll.object);
    f.doll.dispose();
    f.doll = null;
  };
  function bring(f, q) {
    const x = avatars ? rack.of(q) : null;
    const s = x && rack.life(q, x);
    if (f.doll && (f.doll.of !== x || (s && !f.doll.tick))) undress(f);
    if (!x || f.doll) return;
    let l = looks.get(x);
    if (!l) looks.set(x, (l = lookFor(THREE, x.d, x.bitmap)));
    const white = () => basic({ color: new THREE.Color(1, 1, 1) }),
      cloth = white();
    cloth.vertexColors = true;
    cloth.side = THREE.DoubleSide;
    if (s) {
      const { body, moves } = (s.made ??= {
        body: s.kit.bodyOf(THREE, s.life, s.bitmap),
        moves: s.kit.readMoves(THREE, s.moves)
      });
      f.doll = s.kit.being(THREE, { body, moves, who: s.who, d: x.d, material: white(), cloth });
    } else f.doll = puppet(THREE, l, white(), cloth);
    f.doll.of = x;
    f.doll.show = 1;
    f.g.add(f.doll.object);
  }
  // Where someone alive looks: at whoever is close and in front of them, else the way they face.
  const gaze = new THREE.Vector3();
  function gazeOf(q, all, cam) {
    let best = 7 * S;
    const [ax, az] = q.ahead ?? [q.dx, q.dz];
    gaze.set(q.x + ax * 8 * S, q.y + 1.5 * S, q.z + az * 8 * S);
    const see = (x, y, z, far) => {
      const dx = x - q.x,
        dz = z - q.z,
        d = Math.hypot(dx, dz);
      if (d > 0.35 * S && d < far && (dx * q.dx + dz * q.dz) / d > -0.15) {
        best = d;
        gaze.set(x, y, z);
        return true;
      }
      return false;
    };
    for (const o of all) if (o !== q && o.out < 0.5) see(o.x, o.y + (o.sit ? 1 : 1.58) * S, o.z, best);
    if (!cast.self || (q.self && best === 7 * S)) see(cam.x, cam.y, cam.z, best);
    return gaze;
  }
  const things = carrier({ THREE, basic }),
    own = { bag: new Map(), left: null, right: null },
    bags = new WeakMap(),
    bagOf = (f) => bags.get(f) ?? bags.set(f, new Map()).get(f); // things in the hand, see hands.js
  const drop = (f) => {
    things.strip(bagOf(f));
    undress(f);
    put(f.code);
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
  const drop1 = (b) => {
    free(b.g, b.m);
    if (b.shape.once) {
      trash.delete(b.g.geometry);
      shapes.delete(b.shape);
      b.g.geometry.dispose();
    }
  }; // the ring of a round is made anew each time
  const people = new Map(),
    rides = new Map(),
    bits = new Map(),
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
    /** You draw the visitor's own figure? Name the nodes in its fists, thumb side towards +y, then it holds the same things as everyone else sees. See hands.js. */
    carry({ left = null, right = null } = {}) {
      Object.assign(own, { left, right });
    },
    /** Call once per frame. me: { x, y, z }, and with opts.self also dx, dz where the figure looks (else as in link.pose()) and show: false to hide it.
     *  y is the ground under the feet, jumping with createMoves() is added. If your y already goes up and down with a jump, pass up: 0. */
    update(dt, me) {
      const now = cast.step(dt, me),
        pt = link.time() ?? now / 1000,
        cam = V.setFromMatrixPosition(camera().matrixWorld).clone(),
        { all } = cast;
      if (avatars)
        rack.choose(
          all.filter((q) => !people.get(q)?.own),
          (q) => Math.hypot(q.x - cam.x, q.z - cam.z) / S,
          now
        );
      for (const [x, l] of looks)
        if (x.gone) {
          l.dispose();
          x.soul?.made?.body.dispose();
          looks.delete(x);
        }
      let double = false;
      for (const q of all) {
        let f = people.get(q);
        if (f && person && f.asked !== asks(q)) {
          drop(f);
          f = null;
        }
        if (!f) people.set(q, (f = figure(q)));
        const hop = q.sit ? 0 : q.move.up * S,
          d = Math.hypot(q.x - cam.x, q.z - cam.z) / S;
        f.g.position.set(q.x, q.y + hop, q.z);
        f.g.rotation.set(0, Math.atan2(q.dx, q.dz), q.sit ? 0 : q.move.sway + (q.lean ?? 0));
        f.g.visible = Math.hypot(q.x - me.x, q.z - me.z) < 1500 * S;
        if (q.out >= 1 || cast.inside(q, cam)) f.g.visible = false;
        if (f.show !== q.show) {
          f.show = q.show;
          f.m[0].transparent = q.show < 1;
          f.m[0].opacity = q.show;
        }
        const mine = !!f.own && (!q.sit || !!f.own.update),
          far = d > 45 && !q.sit;
        f.near.visible = !mine && !far;
        f.far.visible = !mine && far;
        if (!mine && f.code !== q.outfit) wear(f, q);
        if (!f.own) {
          bring(f, q);
          if (f.doll) {
            f.near.visible = f.far.visible = false;
            f.doll.wear(q.hat, q.fits);
            if (f.doll.show !== q.show) {
              f.doll.show = q.show;
              for (const m of f.doll.materials) {
                m.transparent = q.show < 1;
                m.opacity = q.show;
              }
            }
          }
        }
        if (f.own) {
          f.own.object.visible = mine && q.out < 0.5;
          if (f.own.object.visible && f.g.visible)
            try {
              f.own.update?.(
                {
                  walk: q.walk,
                  phase: q.phase,
                  pace: q.pace,
                  sit: q.sit,
                  wave: now < q.wave,
                  lost: q.lost,
                  slap: q.move.w,
                  hit: q.move.sway,
                  duck: q.move.low,
                  held: (q.held ?? []).map((h) => ({ id: h.held.id, side: h.side, up: h.up, open: h.open }))
                },
                dt
              );
            } catch (e) {
              console.warn('[web3d] person().update:', e);
              f.g.remove(f.own.object);
              f.own = null;
            }
        }
        const custom = mine && f.own,
          body = f.doll?.of.d ?? null,
          hs =
            d > 45 || !f.g.visible
              ? []
              : (q.held ?? []).map((h) => (custom?.hands?.[h.side] ? h : fit(h, body, !!custom))).filter(Boolean);
        if ((f.near.visible || f.doll || hs.length) && f.g.visible) {
          const js = joints({
            walk: q.walk,
            phase: q.phase,
            sit: q.sit,
            wave: now < q.wave ? now / 1000 : 0,
            hi: waving(q.wave, now),
            w: q.move.w,
            th: q.move.th,
            down: q.move.low
          });
          for (const h of hs) lift(js, h);
          const alive = f.doll?.tick && f.doll;
          if (alive)
            alive.tick(
              dt,
              {
                id: q.id,
                time: pt,
                js: bendArms(js, hs),
                walk: q.walk,
                pace: q.pace,
                back: q.back,
                spin: q.spin,
                sit: q.sit,
                wave: now < q.wave,
                slap: q.move.w,
                hit: q.move.sway,
                up: q.move.up,
                low: q.move.low,
                hands: hs.filter((h) => h.side && h.up > 0.3).map((h) => h.side),
                talk: q.talks,
                unit: S,
                skip: d > 20
              },
              gazeOf(q, all, cam)
            );
          else if (f.doll)
            f.doll.object.geometry = things.avatar(f.doll.shape.geometry, body, hs, f.doll.shape.position);
          else if (f.near.visible)
            for (const [side, i] of [
              ['left', 3],
              ['right', 6]
            ]) {
              const c = f.code && closet.get(f.code),
                g = c ? partOf(c.g, 'arm', i) : parts.arm,
                h = hs.find((h) => h.side === side);
              f.near.children[i].geometry = h ? things.arm(g, h) : things.easy(g, js[i][6]);
            }
          things.equip(bagOf(f), hs, q.hue, q.show, (h) =>
            custom?.hands?.[h.side]
              ? { on: custom.hands[h.side], m: null }
              : { on: f.g, m: alive ? alive.grip(gripAt(js, h, body), h.side) : gripAt(js, h, body) }
          );
          if (!alive)
            if (f.doll) f.doll.pose(js);
            else
              f.near.children.forEach((o, i) => {
                const [, x, y, z, a, b] = js[i];
                o.position.set(x, y, z);
                o.rotation.set(a, 0, b);
              });
        } else if (bagOf(f).size) things.equip(bagOf(f), [], 0, 1, null);
        if (q.self) {
          double = f.g.visible;
          cast.hail(q, screen);
          continue;
        }
        cast.put(
          q.tag,
          ...(q.out > 0.5 ? [null] : screen(q.x, q.y + (q.sit ? 1.2 : 1.98 + over(hs)) * S, q.z, 160 * S))
        );
        if (q.tells) cast.stand(q, aim, d);
      }
      things.equip(
        own.bag,
        double ? [] : [...link.own.held, ...(link.hands?.mine ?? [])],
        link.pass?.hue ?? 0,
        1,
        (h) => (own[h.side] ? { on: own[h.side], m: null } : null)
      );
      for (const [q, f] of people)
        if (q !== cast.self && cast.people.get(q.id) !== q) {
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
      // Games on foot, see play.js
      const seen = new Set();
      for (const i of cast.shapes) {
        let b = bits.get(i.key);
        if (b && b.shape !== i.shape) {
          drop1(b);
          b = null;
        }
        if (!b) {
          let s = shapes.get(i.shape);
          if (!s) shapes.set(i.shape, (s = geo(i.shape)));
          const m = paint(0),
            g = new THREE.Mesh(s, m);
          m.transparent = true;
          m.depthWrite = false;
          m.side = THREE.DoubleSide;
          g.renderOrder = 7;
          g.rotation.order = 'YXZ';
          root.add(flat(g));
          bits.set(i.key, (b = { g, m: [m], shape: i.shape }));
        }
        seen.add(i.key);
        b.g.position.set(i.x, i.y, i.z);
        b.g.rotation.set(i.pitch, i.yaw, 0);
        b.g.scale.set(i.s[0] * S, i.s[1] * S, i.s[2] * S);
        if (b.color !== i.color) b.m[0].color.setRGB(...(b.color = i.color), THREE.SRGBColorSpace);
        b.m[0].opacity = i.a;
      }
      for (const [k, b] of bits)
        if (!seen.has(k)) {
          drop1(b);
          bits.delete(k);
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
      things.strip(own.bag);
      things.dispose();
      for (const [x, l] of looks) {
        l.dispose();
        x.soul?.made?.body.dispose();
      }
      rack.dispose();
      for (const f of [...rides.values(), ...bits.values(), door, gate]) if (f) free(f.g, f.m);
      for (const g of trash) g.dispose();
      between.dispose();
      scene.remove(root);
      cast.dispose();
    }
  };
}
