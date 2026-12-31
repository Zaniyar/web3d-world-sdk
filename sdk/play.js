// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// Games on foot, drawn in every version of a place: tag and a treasure hunt. The rules run on the server (server/games), this file only shows them.
// It belongs to createPresence() and createOverlay(). A world allows the games with "games" in web3d.json and needs no code for them.
import { ring } from './models.js';

export const PINK = [1, 0.31, 0.6],
  MINT = [0.56, 0.95, 0.89],
  WHITE = [1, 1, 1];
/** From cold to hot: blue, violet, pink. */
export const WARMTH = [
  [0.36, 0.55, 1],
  [0.47, 0.55, 1],
  [0.6, 0.52, 1],
  [0.76, 0.46, 1],
  [0.92, 0.4, 0.85],
  [1, 0.31, 0.6]
];
const GEM = (() => {
  // eight faces, longer than wide
  const p = [
      [0, 0.62, 0],
      [0, -0.62, 0],
      [0.4, 0, 0],
      [0, 0, 0.4],
      [-0.4, 0, 0],
      [0, 0, -0.4]
    ],
    tri = [],
    shade = [];
  [
    [0, 3, 2],
    [0, 4, 3],
    [0, 5, 4],
    [0, 2, 5],
    [1, 2, 3],
    [1, 3, 4],
    [1, 4, 5],
    [1, 5, 2]
  ].forEach((f, i) => {
    const l = [1, 0.72, 0.6, 0.84, 0.62, 0.46, 0.4, 0.54][i];
    for (const k of f) {
      tri.push(...p[k]);
      shade.push(l, l, l);
    }
  });
  return { tri: new Float32Array(tri), shade: new Float32Array(shade) };
})();
const HALO = ring(0.34, 0.035, true, 40, 6),
  FOOT = ring(0.62, 0.03, true, 48, 6),
  WAVE = ring(1, 0.03, true, 64, 6),
  BEAM = ring(0.16, 0.16, false, 8, 6),
  ROD = (() => {
    const t = [],
      r = 0.045;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * 2 * Math.PI,
        b = ((i + 1) / 6) * 2 * Math.PI,
        p = [Math.cos(a) * r, Math.sin(a) * r],
        q = [Math.cos(b) * r, Math.sin(b) * r];
      t.push(...p, 0, ...q, 0, ...q, 1, ...p, 0, ...q, 1, ...p, 1);
    }
    return { tri: new Float32Array(t), shade: new Float32Array(t.length).fill(1) };
  })();
const calm = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches; // no such function outside a browser

export class Play {
  constructor(cast) {
    const { link } = cast;
    this.cast = cast;
    const has = (id) => link.cfg.games?.some((g) => g.id === id);
    this.tag = has('tag') ? link.game('tag') : null;
    this.hunt = has('hunt') ? link.game('hunt') : null;
    this.fields = new Map();
    this.calm = calm();
    this.sound = null;
    this.beat = 0;
    this.wasIt = null;
    this.lastFound = undefined;
    if (!this.tag && !this.hunt) return;
    const g = (this.glow = document.createElement('div'));
    g.style.cssText =
      'position:absolute;inset:0;opacity:0;transition:opacity .25s;--c:255,79,153;box-shadow:inset 0 0 90px rgba(var(--c),.75),inset 0 0 14px rgba(var(--c),.9)';
    cast.tags.prepend(g);
  }
  tone(f, len = 0.12, gain = 0.05) {
    try {
      const a = (this.sound ??= new AudioContext()),
        t = a.currentTime,
        o = a.createOscillator(),
        g = a.createGain();
      if (a.state !== 'running') {
        a.resume();
        return;
      }
      o.frequency.value = f;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(gain, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g).connect(a.destination);
      o.start(t);
      o.stop(t + len + 0.02);
    } catch {
      /* no sound here */
    }
  }
  /** The edge of the round: a line on the ground and a low curtain of light that follow the slopes of this world. */
  field(key, centre, radius, me) {
    let f = this.fields.get(key);
    if (f) return f;
    const { link, ground, S } = this.cast,
      [x, z] = link.local(centre.lat, centre.lon),
      y = ground(x, z, me.y),
      n = 96,
      tri = [],
      shade = [],
      at = (i, r, h) => {
        const a = (i / n) * 2 * Math.PI,
          u = Math.cos(a) * r,
          v = Math.sin(a) * r,
          g = (ground(x + u * S, z + v * S, y) - y) / S;
        return [u, (Number.isFinite(g) ? Math.max(-12, Math.min(12, g)) : 0) + h, v];
      },
      face = (a, b, c, d, p, q) => {
        tri.push(...a, ...b, ...c, ...a, ...c, ...d);
        for (const l of [p, p, q, p, q, q]) shade.push(l, l, l);
      };
    for (let i = 0; i < n; i++) {
      face(
        at(i, radius, 0.06),
        at(i + 1, radius, 0.06),
        at(i + 1, radius - 0.4, 0.06),
        at(i, radius - 0.4, 0.06),
        1,
        1
      );
      if (i % 2) face(at(i, radius, 0.1), at(i + 1, radius, 0.1), at(i + 1, radius, 1.1), at(i, radius, 1.1), 1, 0.35);
    }
    this.fields.clear();
    this.fields.set(
      key,
      (f = { shape: { once: true, tri: new Float32Array(tri), shade: new Float32Array(shade) }, x, y, z })
    );
    return f;
  }
  /** What to draw in this frame: { key, shape, x, y, z, yaw, pitch, s: [sx, sy, sz], color, a }. Positions in the world's units, shapes in metres. */
  step(dt, me, now) {
    const out = [];
    this.busy = false;
    if (!this.glow) return out;
    const { link, people, ground, S } = this.cast,
      you = link.room?.you,
      t = link.clock?.ready ? link.clock.now() : null,
      sec = link.time() ?? now / 1000,
      pulse = this.calm ? 0.8 : 0.75 + 0.25 * Math.sin(sec * 5);
    const who = (id) => {
        if (id === you) return { x: me.x, z: me.z, y: ground(me.x, me.z, me.y), self: true };
        const q = people.get(id);
        return q && q.out < 0.5 ? q : null;
      },
      add = (key, shape, p, h, color, a, s = [1, 1, 1], yaw = 0, pitch = 0) =>
        out.push({ key, shape, x: p.x, y: p.y + h * S, z: p.z, yaw, pitch, s, color, a }),
      far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) / S;
    let glow = 0,
      tint = '255,79,153';

    const g = this.tag?.state,
      on = g && (g.phase === 'count' || g.phase === 'run');
    if (on) {
      const f = this.field('tag' + g.at, g.centre, g.radius, me),
        mine = g.players.find((p) => p.id === you && !p.out),
        near = Math.hypot(f.x - me.x, f.z - me.z) / S < 400;
      if (near) add('field', f.shape, f, 0, mine?.off ? PINK : MINT, mine ? (mine.off ? 0.9 : 0.5) : 0.22);
      for (const p of g.players) {
        const q = !p.out && near && who(p.id);
        if (q && p.id !== g.it) add('foot' + p.id, FOOT, q, 0.07, MINT, 0.6);
      }
      const it = g.it && near ? who(g.it) : null;
      if (it) {
        add('it', FOOT, it, 0.08, PINK, 0.95, [1.25, 2, 1.25]);
        add('halo', HALO, it, 2.3 + (this.calm ? 0 : Math.sin(sec * 3) * 0.05), PINK, 1);
        add('ray', BEAM, it, 12.6, PINK, it.self ? 0.12 : 0.4 * pulse, [0.8, 32, 0.8]);
      }
      const to = g.near && it && who(g.near.id);
      if (to) {
        const d = far(it, to),
          yaw = Math.atan2(to.x - it.x, to.z - it.z);
        add(
          'rope',
          ROD,
          it,
          1.1,
          PINK,
          0.35 + g.near.fill * 0.65,
          [1 + g.near.fill * 2, 1 + g.near.fill * 2, d],
          yaw,
          -Math.atan2((to.y - it.y) / S, d)
        );
      }
      if (g.phase === 'run' && mine) {
        const self = g.it === you;
        if (this.wasIt !== null && self !== this.wasIt)
          self ? (this.tone(330, 0.3, 0.09), this.tone(220, 0.45, 0.08)) : this.tone(988, 0.25, 0.06);
        this.wasIt = self;
        const d = self ? 0 : it ? far(it, me) : 99;
        glow = self ? 0.7 * pulse : mine.off ? 0.8 : Math.max(0, 1 - d / 16) * 0.5 * pulse;
        if (!self && d < 16) this.tick(dt, 0.3 + (d / 16) * 0.8, 110, 0.07);
      } else this.wasIt = null;
    } else this.wasIt = null;

    const h = this.hunt?.state,
      run = h?.phase === 'run',
      mine = h?.players.find((p) => p.id === you && !p.out);
    if (h && (run || h.phase === 'count') && !on) {
      const f = this.field('hunt' + h.at, h.centre, h.radius, me);
      if (Math.hypot(f.x - me.x, f.z - me.z) / S < 400) add('field', f.shape, f, 0, WARMTH[2], mine ? 0.3 : 0.15);
    }
    if (run) {
      for (const p of h.players) {
        const q = !p.out && who(p.id);
        if (q)
          add('warm' + p.id, FOOT, q, 0.07, WARMTH[p.warm], 0.35 + p.warm * 0.13, [
            1 + p.warm * 0.08,
            1 + p.warm * 0.5,
            1 + p.warm * 0.08
          ]);
      }
      const spot = (c) => {
        const [x, z] = link.local(c.lat, c.lon);
        return { x, z, y: ground(x, z, me.y) };
      };
      if (h.zone && !h.show) add('zone', WAVE, spot(h.zone), 0.12, MINT, 0.8 * pulse, [h.zone.r, 3, h.zone.r]);
      if (h.show) {
        const p = spot(h.show);
        add('gem', GEM, p, 1.4, MINT, 1, [1.5, 1.5, 1.5], sec * 1.4);
        add('light', BEAM, p, 20, MINT, 0.55 * pulse, [1, 80, 1]);
      }
      if ((mine && !h.last && h.n === 1) || (mine && h.n > (h.last?.n ?? 0))) {
        glow = mine.warm * 0.09;
        tint = WARMTH[mine.warm].map((v) => Math.round(v * 255)).join();
        if (mine.warm) this.tick(dt, [0, 1.7, 1.1, 0.7, 0.4, 0.2][mine.warm], 380 + mine.warm * 110, 0.035);
      }
    }
    // The one that was just found comes out of the ground for everybody
    const l = h?.last,
      key = l && h.at + '/' + l.n,
      age = l && t !== null ? (t - l.at) / 1000 : 99;
    if (this.lastFound !== key) {
      if (this.lastFound !== undefined && l?.id && mine && age < 3) {
        this.tone(784, 0.2, 0.06);
        setTimeout(() => this.tone(1175, 0.4, 0.06), 120);
      }
      this.lastFound = key ?? null;
    }
    if (l?.id && age >= 0 && age < 3.4) {
      const [x, z] = link.local(l.lat, l.lon),
        p = { x, z, y: ground(x, z, me.y) },
        k = Math.min(1, age / 0.7),
        end = Math.min(1, (3.4 - age) / 0.6),
        up = 1 - (1 - k) ** 3;
      add('gem', GEM, p, 0.3 + up * 1.7, PINK, end, [up * 1.7, up * 1.7, up * 1.7], sec * 2.4);
      add('burst', WAVE, p, 0.1, PINK, Math.max(0, 1 - age / 1.2), [0.4 + age * 6, 2, 0.4 + age * 6]);
    }

    this.busy = [g, h].some((s) => s?.phase === 'run' && s.players.some((p) => p.id === you && !p.out));
    if (glow !== this.dim || tint !== this.tint) {
      this.dim = glow;
      this.tint = tint;
      this.glow.style.opacity = glow.toFixed(2);
      this.glow.style.setProperty('--c', tint);
    }
    return out;
  }
  tick(dt, every, f, gain) {
    if ((this.beat -= dt) > 0) return;
    this.beat = every;
    this.tone(f, 0.08, gain);
  }
  dispose() {
    this.sound?.close();
    this.glow?.remove();
  }
}
