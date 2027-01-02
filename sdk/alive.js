// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// Brings a rigged person to life: gaze, blinking, expressions, speech, breathing, balance, whole gestures, and hair and hems that swing.
// Only figures that come with a skeleton of this kind use it, see LIFE in avatar.js. Everyone else is moved by joints() as before.
// The world passes its own Three.js. Everything happens in bones, so it works with every material and every renderer.
// Offsets of the face are in millimetres in the frame of the head: outward, up, forward.
const PAIR = [
  'MouthCorner',
  'Caninus',
  'Cheek',
  'Masseter',
  'Upperlip',
  'MouthBottom',
  'EyeBlinkTop',
  'EyeBlinkBottom',
  'InnerEyebrow',
  'OuterEyebrow'
];
const ONE = ['MUpperLip', 'MBottomLip', 'MMiddleEyebrow', 'MNose', 'MTongue'];
/** What each part of a face can do. Everything else is a mixture of these. */
const UNITS = {
  smile: {
    MouthCorner: [10, 11, -6],
    Caninus: [4, 5, 0],
    Cheek: [3, 7, 4],
    Masseter: [2, 2, 0],
    Upperlip: [2, 1.2, -1],
    MUpperLip: [0, 1, -1.5],
    MouthBottom: [3, 0.5, -1.5],
    MBottomLip: [0, 0, -1.5],
    EyeBlinkBottom: [0, 1.6, 0]
  },
  grin: {
    Upperlip: [1, 3, 0],
    MUpperLip: [0, 3, 0],
    Caninus: [1, 2, 0],
    MouthBottom: [1, -2, 0],
    MBottomLip: [0, -2.4, 0]
  },
  frown: {
    MouthCorner: [0, -6, -1],
    MouthBottom: [1, -1, 1],
    MBottomLip: [0, 2, 2],
    Caninus: [0, -1, 0],
    Cheek: [0, -2, 0]
  },
  pucker: {
    MouthCorner: [-8, 0, 4],
    Upperlip: [-2, 0, 4],
    MUpperLip: [0, 0, 5],
    MouthBottom: [-2, 0, 4],
    MBottomLip: [0, 0, 5],
    Caninus: [-2, 0, 1]
  },
  wide: { MouthCorner: [5, 0, -2], Upperlip: [1, 1, 0], MouthBottom: [1, -1, 0] },
  press: { MUpperLip: [0, -1.5, -1], Upperlip: [0, -1.5, -1], MBottomLip: [0, 1.5, -1], MouthBottom: [0, 1.5, -1] },
  browUp: { InnerEyebrow: [0, 6, 0], OuterEyebrow: [0, 6, 0], MMiddleEyebrow: [0, 4, 0], EyeBlinkTop: [0, 1, 0] },
  browSad: { InnerEyebrow: [-2, 6, 0], OuterEyebrow: [0, -2.5, 0], MMiddleEyebrow: [0, 3, 0] },
  browDown: { InnerEyebrow: [-4, -5, 1.5], OuterEyebrow: [-1, 1, 0], MMiddleEyebrow: [0, -5, 1] },
  wideEyes: { EyeBlinkTop: [0, 3, -0.5], EyeBlinkBottom: [0, -1, 0] },
  squint: { EyeBlinkTop: [0, -2.5, 0.5], EyeBlinkBottom: [0, 2.6, 0.5], Cheek: [0, 2, 1] },
  sneer: { MNose: [0, 2, 0], Upperlip: [0, 2, 0], Caninus: [0, 3, 0] }
};
const MOODS = {
  calm: { smile: 0.14 },
  happy: { smile: 1.15, grin: 0.75, squint: 0.4, browUp: 0.25, jaw: 0.05 },
  laugh: { smile: 1, grin: 0.8, squint: 0.85, browUp: 0.3, jaw: 0.42 },
  surprised: { browUp: 1.25, wideEyes: 1, jaw: 0.42, pucker: 0.28 },
  sad: { browSad: 1, frown: 0.9, squint: 0.2, lidDrop: 0.25 },
  angry: { browDown: 1.15, sneer: 0.6, squint: 0.45, frown: 0.35, press: 0.5 },
  warm: { smile: 0.42, browUp: 0.08, squint: 0.08 },
  cool: { smile: 0.22, skew: 0.75, lidDrop: 0.55, cock: 0.5, browUp: 0.06 },
  shy: { smile: 0.16, browSad: 0.3, press: 0.25 },
  goofy: { smile: 0.5, grin: 0.3, browUp: 0.3, wideEyes: 0.12, skew: 0.25 },
  bashful: { smile: 0.8, browSad: 0.45, squint: 0.35, press: 0.3 },
  annoyed: { browDown: 0.55, frown: 0.5, lidDrop: 0.7, press: 0.5, skew: 0.3 },
  yawning: { jaw: 1.05, browUp: 0.7, squint: 1.3, pucker: 0.25 },
  thinking: { browDown: 0.3, cock: 0.7, pucker: 0.45, skew: 0.6 },
  proud: { smile: 0.7, browUp: 0.4, lidDrop: 0.4, press: 0.2 },
  cheeky: { smile: 0.6, skew: 0.9, browUp: 0.15, cock: 1, squint: 0.15 }
};
const SHAPES = {
  a: { jaw: 0.62, wide: 0.2 },
  e: { jaw: 0.3, wide: 0.9 },
  i: { jaw: 0.14, wide: 1, smile: 0.15 },
  o: { jaw: 0.42, pucker: 0.75 },
  u: { jaw: 0.16, pucker: 1.1 },
  m: { press: 1 },
  f: { jaw: 0.08, sneer: 0.3, press: 0.4 },
  l: { jaw: 0.24 }
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
  ease = (k) => k * k * (3 - 2 * k);
class Spring {
  constructor(k, d) {
    this.k = k;
    this.d = d;
    this.x = 0;
    this.v = 0;
  }
  to(g, dt) {
    for (let n = Math.ceil(dt / 0.009), h = dt / n; n--; ) {
      this.v += ((g - this.x) * this.k - this.v * this.d) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
}
const engines = new WeakMap();
/** The engine for this copy of Three.js. */
export const engine = (THREE) => engines.get(THREE) ?? engines.set(THREE, build(THREE)).get(THREE);
function build(THREE) {
  const q0 = new THREE.Quaternion(),
    q1 = new THREE.Quaternion(),
    q2 = new THREE.Quaternion(),
    qa = new THREE.Quaternion(),
    qb = new THREE.Quaternion(),
    qc = new THREE.Quaternion(),
    v0 = new THREE.Vector3(),
    v1 = new THREE.Vector3(),
    m0 = new THREE.Matrix4(),
    EU = new THREE.Euler();
  const Y = new THREE.Vector3(0, 1, 0),
    turnY = new THREE.Quaternion(),
    bend = (q, x, y, z) => q.setFromEuler(EU.set(x, 0, z, 'XYZ')).multiply(turnY.setFromAxisAngle(Y, y));
  class Alive {
    constructor(root, clips, B) {
      this.past = [];
      this.root = root;
      this.t = 0;
      this.B = B;
      root.updateMatrixWorld(true);
      const rq = root.getWorldQuaternion(new THREE.Quaternion()).invert(),
        frame = (o) => o.getWorldQuaternion(new THREE.Quaternion()).premultiply(rq);
      this.headBind = frame(B.Head).invert();
      this.chestBind = frame(B.Spine2).invert();
      this.H = B.Head.getWorldPosition(new THREE.Vector3()).y;
      this.face = {};
      for (const n of ['MJaw', 'LEye', 'REye', ...ONE, ...PAIR.flatMap((x) => ['L' + x, 'R' + x])]) {
        const o = B[n];
        if (o)
          this.face[n] = {
            o,
            p: o.position.clone(),
            up: frame(o.parent).invert(),
            own: frame(o),
            s: 1 / o.parent.getWorldScale(new THREE.Vector3()).x,
            d: new THREE.Vector3()
          };
      }
      this.mix = new THREE.AnimationMixer(root);
      this.act = {};
      for (const c of clips) {
        const a = this.mix.clipAction(c);
        a.play();
        a.setEffectiveWeight(0);
        this.act[c.name] = { a, w: 0 };
      }
      this.base = 'idle';
      this.act.idle.w = 1;
      this.rest = 'calm';
      this.nature = { bold: 0.7, blink: 1, energy: 0.6 };
      this.micro = [];
      this.microAt = 2;
      this.winkT = 9;
      this.near = new Spring(30, 9);
      this.nearTo = 0;
      this.mood = 'calm';
      this.hold = 0;
      this.u = {};
      for (const k of [...Object.keys(UNITS), 'jaw', 'skew', 'cock', 'lidDrop'])
        this.u[k] = new Spring(k === 'jaw' ? 420 : 150, k === 'jaw' ? 34 : 19);
      this.look = new THREE.Vector3(0, 1.6, 4);
      this.yaw = new Spring(42, 11);
      this.pit = new Spring(42, 11);
      this.tip = new Spring(28, 8);
      this.bx = new Spring(170, 7);
      this.bz = new Spring(170, 7);
      this.by = new Spring(230, 9);
      this.long = 1;
      this.blinkAt = 1.2;
      this.blink = 1;
      this.sac = new THREE.Vector2();
      this.sacAt = 0;
      this.awayAt = 6;
      this.away = 0;
      this.kept = [];
      this.sway = [new Spring(120, 6), new Spring(120, 6), new Spring(150, 7)];
      this.was = null;
      this.vel = new THREE.Vector3();
      this.swing = { value: new THREE.Vector3() };
      this.cloth = { value: new THREE.Vector3() };
      this.soft = [new Spring(70, 5), new Spring(70, 5), new Spring(110, 7)];
      this.unit = 1;
      this.from = null;
      this.hang();
      this.talk = null;
      this.laughT = 9;
      this.lid = 1;
      this.e = new THREE.Vector2();
    }
    /** How the arms would hang straight down: from there a world says where they go, see joints() in models.js. */
    hang() {
      const B = this.B,
        f = (o) => o.getWorldQuaternion(new THREE.Quaternion()),
        at = (o) => o.getWorldPosition(new THREE.Vector3());
      this.rest3 = {};
      for (const s of ['L', 'R']) {
        const U = B[s + 'UpperArm'],
          F = B[s + 'Forearm'],
          H = B[s + 'Hand'],
          u = at(F).sub(at(U)).normalize(),
          q = new THREE.Quaternion().setFromUnitVectors(u, v0.set(0, -1, 0)),
          w = at(H).sub(at(F)).normalize(),
          p = new THREE.Quaternion().setFromUnitVectors(w, v0);
        const inward = v1.set(s === 'L' ? -1 : 1, 0, 0),
          fingers = []; /* the palm looks at the thigh */
        for (let n = 0; n < 5; n++)
          for (const k of ['', '1', '2']) {
            const o = B[s + 'Finger' + n + k],
              e = o?.children[0];
            if (o) {
              const own = f(o),
                dir = e ? at(e).sub(at(o)).normalize() : w,
                ax = new THREE.Vector3()
                  .crossVectors(dir, inward.clone().applyQuaternion(p.clone().invert()))
                  .normalize()
                  .applyQuaternion(own.clone().invert());
              fingers.push([o, ax, n ? [1.15, 1.35, 0.9][k ? +k : 0] : [0.35, 0.5, 0.6][k ? +k : 0]]);
            }
          }
        this.rest3[s] = { U, F, H, u: q.multiply(f(U)), f: p.clone().multiply(f(F)), h: p.multiply(f(H)), fingers };
      }
      this.armK = { L: 0, R: 0 };
      this.fistK = { L: 0, R: 0 };
    }
    /** X: { sit, up, low, js, arms: { L, R }, fists: { L, R } }, js as from joints(). Arms are handed over softly, legs at once. */
    drive(X, dt, inv, root) {
      const B = this.B,
        k = 1 - Math.exp(-dt * 14),
        js = X.js;
      if (X.sit) {
        const hip =
          (B.LThigh.getWorldPosition(v0).applyMatrix4(inv).y + B.RThigh.getWorldPosition(v1).applyMatrix4(inv).y) / 2;
        root.position.y -= hip * 100;
        this.turn(B.Spine, js[0][4] * 0.8, 0, 0);
        this.root.updateMatrixWorld(true);
        for (const [s, i] of [
          ['L', 1],
          ['R', 4]
        ]) {
          const go = (bone, end, j) => {
            const h = bone.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv),
              d = new THREE.Vector3(0, -1, 0).applyEuler(EU.set(j[4], 0, j[5], 'XYZ'));
            this.point(bone, end, h, d.add(h), inv);
          };
          go(B[s + 'Thigh'], B[s + 'Calf'], js[i]);
          go(B[s + 'Calf'], B[s + 'Foot'], js[i + 1]);
        }
      }
      for (const [s, i] of [
        ['L', 3],
        ['R', 6]
      ]) {
        this.armK[s] += ((X.arms[s] ?? 0) - this.armK[s]) * k;
        this.fistK[s] += ((X.fists[s] ?? 0) - this.fistK[s]) * k;
        const w = this.armK[s],
          R = this.rest3[s];
        if (w > 0.004) {
          const j = js[i],
            e = j[6];
          qa.setFromEuler(EU.set(j[4], 0, j[5], 'XYZ'));
          qb.copy(qa);
          if (e) qb.multiply(bend(qc, e.x, e.y, e.z));
          qc.copy(qb);
          if (e) qc.multiply(bend(q2, e.hx, e.hy, e.hz));
          for (const [o, q, own] of [
            [R.U, qa, R.u],
            [R.F, qb, R.f],
            [R.H, qc, R.h]
          ]) {
            o.parent.getWorldQuaternion(q0).premultiply(q1.copy(this.rootQ).invert()).invert();
            this.kept.push([o, o.quaternion.clone()]);
            o.quaternion.slerp(q0.multiply(q).multiply(own), w);
            o.updateMatrixWorld(true);
          }
        }
        const g = this.fistK[s];
        if (g > 0.01)
          for (const [o, ax, much] of R.fingers) {
            this.kept.push([o, o.quaternion.clone()]);
            o.quaternion.multiply(q1.setFromAxisAngle(ax, much * g));
          }
      }
    }
    /** The middle of a fist, in the space of the figure. */
    fist(side, to = new THREE.Vector3()) {
      const H = this.rest3[side].H;
      return H.localToWorld(
        to.copy(H.getObjectByName(side + '_Finger2')?.position ?? to.set(0, 0, 0)).multiplyScalar(0.95)
      ).applyMatrix4(m0.copy(this.root.matrixWorld).invert());
    }
    feel(mood, secs = 0) {
      this.mood = mood;
      this.hold = secs;
    }
    /** A whole gesture from the library, blended over whatever the body does. att: how much the eyes stay with the viewer. */
    play(name, { mood, att = 0.7, from = 0, secs = 99, fade = 0.35, speed = 1 } = {}) {
      const x = this.act[name];
      if (!x) return 0;
      if (this.gest) this.past.push({ n: this.gest.n, w: this.gest.g });
      const d = Math.min(secs, (x.a.getClip().duration - from) / speed);
      x.a.reset().play();
      x.a.timeScale = speed;
      x.a.time = from;
      this.past = this.past.filter((p) => p.n !== name);
      this.gest = { n: name, t: 0, d, fade, att, g: 0 };
      if (mood) this.feel(mood, d);
      return d;
    }
    wink() {
      this.winkT = 0;
    }
    poke(x = 1, z = 1) {
      this.bx.v += 2.4 * z;
      this.bz.v += 2.4 * x;
      this.by.v += 0.5;
      this.feel('surprised', 0.5);
      this.blinkAt = this.t;
    }
    hop() {
      if (this.air == null) {
        this.air = -0.16;
      }
    }
    walk(on) {
      this.base = on || 'idle';
      if (on) this.gest && (this.gest.d = Math.min(this.gest.d, this.gest.t + 0.55));
    }
    /** shape: one of SHAPES or null, loud: 0 to 1. Comes from the voice. */
    say(shape, loud = 1) {
      this.talk = shape && { shape, loud };
    }
    turn(bone, x, y, z) {
      bone.parent.getWorldQuaternion(q0);
      q0.premultiply(q1.copy(this.rootQ).invert());
      q1.setFromEuler(EU.set(x, y, z, 'YXZ'));
      this.kept.push([bone, bone.quaternion.clone()]);
      bone.quaternion.premultiply(q0).premultiply(q1).premultiply(q0.invert());
    }
    /** The feet stay where the clip puts them, whatever hips and torso do. Two bones, bent towards the knee of the clip. */
    stand(plant, inv, W) {
      for (const { s, hip, knee, foot, rot } of plant) {
        const T = this.B[s + 'Thigh'],
          C = this.B[s + 'Calf'],
          F = this.B[s + 'Foot'],
          k = s === 'L' ? 1 : -1,
          tuck = this.up > 0 ? ease(clamp(this.up / 0.27, 0, 1)) : 0,
          at = foot.clone();
        at.y += this.low * 0.55 + tuck * (k > 0 ? 0.13 : 0.2);
        at.z -= tuck * (k > 0 ? 0.1 : 0.16);
        const h = T.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv),
          a = knee.distanceTo(hip),
          b = knee.distanceTo(foot),
          d = at.clone().sub(h),
          L = clamp(d.length(), 0.2, a + b - 0.0006);
        d.normalize();
        const c = clamp((a * a + L * L - b * b) / (2 * a * L), -1, 1);
        const pole = knee
          .clone()
          .sub(hip.clone().add(foot).multiplyScalar(0.5))
          .multiplyScalar(4)
          .add(v0.set(k * 0.12 * Math.max(0, -W * k), 0, 0.5));
        pole.addScaledVector(d, -pole.dot(d)).normalize();
        const K = h
            .clone()
            .addScaledVector(d, a * c)
            .addScaledVector(pole, a * Math.sqrt(1 - c * c)),
          E = h.clone().addScaledVector(d, L);
        this.point(T, C, h, K, inv);
        this.point(C, F, K, E, inv);
        this.kept.push([F, F.quaternion.clone()]);
        F.parent.getWorldQuaternion(q0);
        q2.copy(this.rootQ)
          .multiply(q1.setFromEuler(EU.set(tuck * 0.55, 0, 0)))
          .multiply(rot);
        F.quaternion.copy(q0.invert()).multiply(q2);
        F.updateMatrixWorld(true);
      }
    }
    point(bone, end, from, to, inv) {
      const now = end
          .getWorldPosition(new THREE.Vector3())
          .applyMatrix4(inv)
          .sub(bone.getWorldPosition(v1).applyMatrix4(inv))
          .normalize(),
        go = to.clone().sub(from).normalize();
      q2.setFromUnitVectors(now, go);
      this.kept.push([bone, bone.quaternion.clone()]);
      bone.parent.getWorldQuaternion(q0).premultiply(q1.copy(this.rootQ).invert());
      bone.quaternion.premultiply(q0).premultiply(q2).premultiply(q0.invert());
      bone.updateMatrixWorld(true);
    }
    update(dt) {
      dt = Math.min(dt, 0.05);
      this.t += dt;
      const t = this.t,
        B = this.B;
      for (let i = this.kept.length; i--; ) {
        const [o, q, p] = this.kept[i];
        o.quaternion.copy(q);
        if (p) o.position.copy(p);
      }
      this.kept.length = 0;
      // body clips with crossfade
      let g = 0;
      const G = this.gest;
      if (G) {
        G.t += dt;
        g = G.g = Math.max(0, ease(clamp(G.t / G.fade, 0, 1)) * ease(clamp((G.d - G.t) / 0.55, 0, 1)));
        if (G.t >= G.d) this.gest = null;
      }
      const moving = /walk|run/.test(this.base),
        W0 = {};
      for (const p of this.past) p.w -= dt / 0.35;
      this.past = this.past.filter((p) => p.w > 0);
      let gone = 0;
      for (const p of this.past) {
        const w = ease(clamp(p.w, 0, 1)) * (1 - g);
        W0[p.n] = w;
        gone += w;
      }
      if (this.gest) W0[G.n] = g;
      const left = Math.max(0, 1 - g - gone);
      let all = 0;
      for (const n of ['idle', 'wait', 'walk', 'run']) {
        const x = this.act[n];
        x.b = (x.b ?? (n === this.base ? 1 : 0)) + ((n === this.base ? 1 : 0) - (x.b ?? 0)) * (1 - Math.exp(-dt * 6));
        if (x.b < 0.003) x.b = 0;
        all += x.b;
      }
      for (const [n, x] of Object.entries(this.act)) {
        x.w = (W0[n] ?? 0) + (x.b ? (x.b / all) * left : 0);
        x.a.setEffectiveWeight(x.w);
      }
      const ATT = 1 - g * (1 - (G?.att ?? 1)) - (moving ? 0.15 : 0);
      this.mix.update(dt);
      this.root.updateMatrixWorld(true);
      this.rootQ = this.root.getWorldQuaternion(this.rootQ ?? new THREE.Quaternion());
      // hop with anticipation and a soft landing
      let up = 0,
        low = 0;
      const X = this.from;
      if (X) up = X.up;
      else if (this.air != null) {
        this.air += dt;
        const a = this.air;
        if (a < 0) low = Math.sin((((a + 0.16) / 0.16) * Math.PI) / 2) * 0.1;
        else {
          up = 2.3 * a - 4.9 * a * a;
          if (up < 0) {
            up = 0;
            this.air = null;
            this.by.v -= 1.5;
            this.bx.v += 0.8;
          }
        }
      }
      this.up = up;
      this.low = low + Math.max(0, -this.by.to(0, dt) * 0.9);
      // weight rests on one leg and changes sides, the free knee gives way
      if (t > (this.restAt ?? 1)) {
        this.restAt = t + 4 + Math.random() * 6;
      }
      const still = (this.stillS ??= new Spring(40, 13)),
        side = (this.sideS ??= new Spring(9, 5.2)).to(0, dt),
        W = side * still.to(moving || this.air != null || X?.sit || X?.low > 0.02 ? 0 : 1, dt),
        roll = W * 0.085,
        calm0 = moving ? 0 : 1;
      const root = B[''] ?? B.Pelvis.parent,
        inv = (this.inv ??= new THREE.Matrix4());
      inv.copy(this.root.matrixWorld).invert();
      const plant = ['L', 'R'].map((s) => {
        const q = (n) => B[s + n].getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
        return {
          s,
          hip: q('Thigh'),
          knee: q('Calf'),
          foot: q('Foot'),
          rot: B[s + 'Foot'].getWorldQuaternion(new THREE.Quaternion()).premultiply(q0.copy(this.rootQ).invert())
        };
      });
      let drop = 0;
      const runs = this.base === 'run';
      if (moving && this.long !== 1)
        for (const p of plant) {
          /* longer steps than in the recording: the feet reach further, and the hips come down as far as the legs need. Not when running: there both feet leave the ground */ const c =
              p.hip.z + 0.02,
            go = (p.foot.z - c) * (this.long - 1);
          p.foot.z += go;
          p.knee.z += go * 0.5;
          const l = (p.hip.distanceTo(p.knee) + p.knee.distanceTo(p.foot.clone().setZ(p.foot.z - go))) * 0.995,
            y = p.hip.y - p.foot.y,
            z = p.foot.z - p.hip.z;
          if (!runs && p.foot.y < 0.17 * this.unit) drop = Math.max(drop, y - Math.sqrt(Math.max(0.01, l * l - z * z)));
        }
      drop = (this.dropS ??= new Spring(900, 60)).to(drop, dt);
      const air = runs
        ? Math.max(0, Math.min(plant[0].foot.y, plant[1].foot.y) - 0.115 * this.unit) * 0.6 * this.act.run.w
        : 0;
      if (air)
        for (const p of plant) {
          p.foot.y += air;
          p.knee.y += air;
          p.hip.y += air;
        } /* a little higher off the ground than in the recording, or it looks like sneaking */
      this.kept.push([root, root.quaternion.clone(), root.position.clone()]);
      const sink = X?.low ?? 0;
      root.position.add(
        v0.set(W * 0.045, -Math.abs(W) * 0.006 - sink * 0.8 - drop + air, -sink * 0.22).multiplyScalar(100)
      );
      this.turn(root, 0, W * -0.06, roll);
      this.turn(B.Spine1, 0, W * 0.05, -roll * 1.3);
      this.turn(B.Spine2, 0, 0, -roll * 0.3);
      for (const [s, k] of [
        ['L', 1],
        ['R', -1]
      ])
        this.turn(B[s + 'Forearm'], -0.16 * Math.max(0, -W * k) * calm0 - 0.05, 0, 0);
      const fly = (this.fly ??= new Spring(120, 15)),
        wing = fly.to(up > 0 ? 1 : 0, dt);
      if (Math.abs(wing) > 0.01) {
        this.turn(B.LUpperArm, -0.35 * wing, 0, 0.95 * wing);
        this.turn(B.RUpperArm, -0.35 * wing, 0, -0.95 * wing);
      }
      // laughing shakes the whole torso
      this.laughT += dt;
      const L =
          this.laughT < 2.6 ? ease(clamp(this.laughT / 0.25, 0, 1)) * ease(clamp((2.6 - this.laughT) / 0.9, 0, 1)) : 0,
        ha = Math.sin(this.laughT * 27) * L;
      const br = Math.sin(t * 1.75),
        slow = Math.sin(t * 0.43) + 0.6 * Math.sin(t * 0.71 + 2),
        calm = moving ? 0.25 : 1,
        bx = this.bx.to(0, dt),
        bz = this.bz.to(0, dt),
        loud = this.talk ? this.talk.loud : 0;
      const nr = this.near.to(this.nearTo, dt) * calm0;
      this.turn(
        B.Spine,
        bx * 0.35 + sink * 0.9 + nr * 0.12 + 0.012 * calm * slow * 0.4,
        0,
        bz * 0.35 + 0.014 * calm * slow
      );
      this.turn(
        B.Spine1,
        bx * 0.4 + nr * 0.1 + L * -0.05 + ha * 0.02,
        0.02 * calm * Math.sin(t * 0.31),
        bz * 0.4 - 0.01 * calm * slow
      );
      this.turn(B.Spine2, -0.016 * br * calm + bx * 0.3 + ha * 0.025 + loud * 0.01, 0, bz * 0.3);
      if (B.LClavicle) {
        const c = 0.014 * br * calm + ha * 0.035 + L * 0.05 + this.u.browUp.x * 0.01;
        this.turn(B.LClavicle, 0, 0, c);
        this.turn(B.RClavicle, 0, 0, -c);
      }
      this.root.updateMatrixWorld(true);
      if (!X?.sit) this.stand(plant, inv, W);
      if (X) this.drive(X, dt, inv, root);
      // attention: the eyes jump first, the head follows slowly; now and then a glance aside
      if (t > this.awayAt) {
        this.away = this.away ? 0 : 1;
        const bo = this.nature.bold;
        this.glance = [
          (Math.random() < 0.5 ? -1 : 1) * (0.25 + Math.random() * 0.5),
          bo < 0.4 ? 0.2 + Math.random() * 0.25 : (Math.random() - 0.6) * 0.35
        ];
        this.awayAt = t + (this.away ? 0.5 + Math.random() * (1.8 - bo) : 1.5 + bo * 4 + Math.random() * 5);
        if (Math.random() < 0.6) this.blinkAt = t;
      }
      B.Head.getWorldPosition(v0);
      v1.copy(this.look).sub(v0).applyQuaternion(q0.copy(this.rootQ).invert());
      const Y = Math.atan2(v1.x, v1.z),
        P = -Math.atan2(v1.y, Math.hypot(v1.x, v1.z)),
        seen = Math.abs(Y) < 1.9,
        aw = this.away && ATT > 0.5 && !(this.talk && this.nature.bold > 0.4) ? this.glance : [0, 0],
        wy = seen ? Y : 0,
        wp = seen ? P : 0;
      B.Spine2.getWorldQuaternion(q0).premultiply(q1.copy(this.rootQ).invert()).multiply(this.chestBind);
      EU.setFromQuaternion(q0, 'YXZ');
      const cy = EU.y;
      B.Head.getWorldQuaternion(q0).premultiply(q1.copy(this.rootQ).invert()).multiply(this.headBind);
      EU.setFromQuaternion(q0, 'YXZ');
      const hy = EU.y,
        hp = EU.x;
      const hb = ATT,
        gy = hb * clamp(clamp(wy + aw[0] * 0.5, cy - 1.15, cy + 1.15) - hy, -1.3, 1.3) * 0.82,
        gp = clamp(wp + aw[1] * 0.4, -0.5, 0.45) * 0.8 * hb - hp * 0.7 * hb;
      const y = this.yaw.to(gy, dt),
        p = this.pit.to(
          gp -
            sink * 0.5 +
            (this.talk ? Math.sin(t * 5.3) * 0.035 * loud : 0) -
            L * 0.12 +
            ha * 0.02 +
            (this.mood === 'sad' ? 0.14 : 0) -
            (this.mood === 'surprised' ? 0.05 : 0),
          dt
        ),
        r = this.tip.to(
          (this.mood === 'cheeky' ? 0.13 : this.mood === 'happy' ? 0.07 : 0) +
            0.02 * slow +
            (this.talk ? 0.03 * Math.sin(t * 2.1) : 0),
          dt
        );
      this.turn(B.Neck, p * 0.4 - bx * 0.5, y * 0.4, r * 0.4 - bz * 0.5);
      this.root.updateMatrixWorld(true);
      this.turn(B.Head, p * 0.6 - bx * 0.35, y * 0.6, r * 0.6 - bz * 0.35);
      this.root.updateMatrixWorld(true);
      // expression
      if (this.hold && (this.hold -= dt) <= 0) {
        this.hold = 0;
        this.mood = this.rest;
      }
      const want = MOODS[this.mood],
        sh = this.talk && SHAPES[this.talk.shape],
        f = {};
      this.flash = Math.max(0, (this.flash ?? 0) - dt);
      for (const k in this.u) {
        let a = want[k] ?? 0;
        if (sh) {
          const q = k === 'jaw' || k === 'grin' ? 0.25 : 1;
          a = a * q + (sh[k] ?? 0) * this.talk.loud;
        }
        if (k === 'jaw' && L) a += ha * 0.16 + 0.05;
        if (k === 'browUp' && this.flash) a += 0.7;
        f[k] = this.u[k].to(a, dt);
      }
      // small movements that come and go, so that no face stands still
      if (t > this.microAt) {
        const all = ['browUp', 'smile', 'press', 'squint', 'skew', 'pucker', 'cock', 'sneer', 'browDown', 'wide'];
        this.micro.push({
          k: all[Math.floor(Math.random() * all.length)],
          v: (0.18 + Math.random() * 0.4) * (0.5 + this.nature.energy * 0.7),
          t: 0,
          d: 0.5 + Math.random() * 1.3
        });
        this.microAt = t + 0.5 + (Math.random() * 2.4) / (0.5 + this.nature.energy);
      }
      for (const m of this.micro) {
        m.t += dt;
        f[m.k] += m.v * Math.sin(clamp(m.t / m.d, 0, 1) * Math.PI);
      }
      this.micro = this.micro.filter((m) => m.t < m.d);
      for (const n in this.face) this.face[n].d.set(0, 0, 0);
      for (const k in UNITS)
        if (Math.abs(f[k]) > 0.002)
          for (const b in UNITS[k]) {
            const [x, yy, z] = UNITS[k][b];
            for (const [n, s] of ONE.includes(b)
              ? [[b, 0]]
              : [
                  ['L' + b, 1],
                  ['R' + b, -1]
                ]) {
              const F = this.face[n];
              if (!F) continue;
              const part = k === 'smile' && s ? 1 + s * f.skew * 0.85 : k === 'browUp' && s ? 1 + s * f.cock * 3 : 1;
              F.d.x += x * s * f[k] * part;
              F.d.y += yy * f[k] * part;
              F.d.z += z * f[k] * part;
            }
          }
      // eyes: exact aim from the head as it is now, with tiny jumps
      if (t > this.sacAt) {
        this.sac.set((Math.random() - 0.5) * 0.07, (Math.random() - 0.5) * 0.045);
        this.sacAt = t + 0.25 + Math.random() * 1.3;
      }
      B.Head.getWorldQuaternion(q0).multiply(this.headBind).invert();
      v1.copy(this.look).sub(v0).applyQuaternion(q0);
      let ey = Math.atan2(v1.x, v1.z) + this.sac.x + aw[0] * 0.6,
        ep = -Math.atan2(v1.y, Math.hypot(v1.x, v1.z)) + this.sac.y + aw[1];
      if (!seen) {
        ey = this.sac.x;
        ep = this.sac.y;
      }
      const ek = 1 - Math.exp(-dt * 55);
      this.e.x += (clamp(ey, -0.55, 0.55) - this.e.x) * ek;
      this.e.y += (clamp(ep, -0.32, 0.38) - this.e.y) * ek;
      if (t >= this.blinkAt) {
        this.blink = 0;
        this.blinkAt =
          t + (Math.random() < 0.14 ? 0.28 : 1.8 + Math.random() * 3.6) * (this.talk ? 0.7 : 1) * this.nature.blink;
      }
      this.blink += dt;
      const b = this.blink,
        shut = b < 0.07 ? b / 0.07 : b < 0.11 ? 1 : b < 0.26 ? 1 - ease((b - 0.11) / 0.15) : 0;
      const gap = this.gap ?? 13;
      for (const s of ['L', 'R']) {
        const T = this.face[s + 'EyeBlinkTop'],
          D = this.face[s + 'EyeBlinkBottom'];
        T.d.y -= this.e.y * 9 + f.lidDrop * 4;
        D.d.y -= Math.max(0, this.e.y) * 5;
        const wk = s === 'L' ? ease(clamp(this.winkT / 0.09, 0, 1)) * ease(clamp((0.5 - this.winkT) / 0.16, 0, 1)) : 0,
          sh2 = Math.max(shut, wk, ease(clamp(f.squint - 0.75, 0, 0.5) / 0.5)),
          o = 1 - sh2;
        T.d.y = T.d.y * o - gap * 0.84 * sh2;
        T.d.z += 1.6 * Math.sin(sh2 * Math.PI) + 0.6 * sh2;
        D.d.y = D.d.y * o + gap * 0.16 * sh2;
        if (wk) {
          const m = this.face.LMouthCorner,
            c = this.face.LCheek;
          m.d.y += 5 * wk;
          m.d.x += 2 * wk;
          c.d.y += 4 * wk;
        }
      }
      this.winkT += dt;
      for (const n in this.face) {
        const F = this.face[n];
        if (n === 'MJaw') {
          q1.setFromEuler(EU.set(f.jaw * 0.42, 0, 0));
          F.o.quaternion.copy(F.up).multiply(q1).multiply(F.own);
        } else if (n === 'LEye' || n === 'REye') {
          q1.setFromEuler(EU.set(this.e.y, this.e.x + (n === 'LEye' ? -0.012 : 0.012), 0, 'YXZ'));
          F.o.quaternion.copy(F.up).multiply(q1).multiply(F.own);
        } else {
          F.o.position
            .copy(F.d)
            .multiplyScalar(0.001 * F.s)
            .applyQuaternion(F.up)
            .add(F.p);
        }
      }
      // hair and hem lag behind the body
      this.root.updateMatrixWorld(true);
      B.Head.getWorldPosition(v0);
      if (!X) v0.y += up - this.low;
      if (this.was && dt > 0) {
        v1.copy(v0).sub(this.was).divideScalar(dt);
        const l = v1.length() / (3.5 * this.unit);
        if (l > 1) v1.divideScalar(l);
        v1.divideScalar(this.unit);
        this.pull = (this.pull ?? new THREE.Vector3()).lerp(v1, 1 - Math.exp(-dt * 2.5));
        v1.addScaledVector(this.pull, -0.72);
        v1.clampLength(0, 0.8);
        /* starting, stopping and turning swing things, steady walking hardly pulls at them */ const w =
            this.yaw.v * 0.09,
          S = this.sway,
          C = this.soft;
        this.swing.value.set(
          S[0].to(-v1.x * 0.035 - w * 0.18, dt),
          S[2].to(-v1.y * 0.03, dt),
          S[1].to(-v1.z * 0.035, dt)
        );
        this.cloth.value.set(
          C[0].to(-v1.x * 0.05 - bz * 0.05, dt),
          C[2].to(-v1.y * 0.035, dt),
          C[1].to(-v1.z * 0.05, dt)
        );
        for (const n of ['SwingHair', 'SwingHips', 'SwingWaist', 'SwingLeft', 'SwingRight']) {
          const o = B[n];
          if (o)
            o.position
              .copy(n === 'SwingHair' ? this.swing.value : this.cloth.value)
              .applyQuaternion(o.parent.getWorldQuaternion(q0).invert())
              .multiplyScalar(100);
        }
      }
      this.was = (this.was ?? new THREE.Vector3()).copy(v0);
      if (!X) this.root.position.y = (this.y0 ??= this.root.position.y) + up - this.low * 0.55;
      this.laughing = L;
      return this;
    }
  }
  return Alive;
}
