// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// A thing people use together. The server hands out every seat exactly once and takes movement only from the driver's seat.
// It checks seat, area and top speed. It knows nothing about walls: keeping the car on the road is the world's job.
import { bearingOf, dirOf, toGeo } from './geo.js';

const turn = (a, b, k) => (a + (((((b - a) % 360) + 540) % 360) - 180) * k + 360) % 360,
  mix = (a, b, k) => a + (b - a) * k;
const STALE = 1000; // ms without a position

export class Thing {
  constructor(link, world, id) {
    Object.assign(this, { link, world, id, no: 0, ver: 0, what: null, what_: null, by: [], state: {}, gone: false });
    this.trail = [];
    this.fns = new Set();
    this.gap = 120;
    this.sent = 0;
    this.own = null;
  }
  /** From another version of this place: only a picture here, nothing that can be hit or entered. */
  get foreign() {
    return this.world !== this.link.cfg.id;
  }
  /** Your seat number, or null. */
  get seat() {
    const i = this.by.indexOf(this.link.room?.you);
    return this.foreign || i < 0 ? null : i;
  }
  get driving() {
    return this.seat !== null && this.what?.seats[this.seat]?.drives === true;
  }
  /** fn(thing, why): why is 'new', 'seats', 'state' or 'held'. After 'held', put your vehicle back at where(). */
  on(fn) {
    this.fns.add(fn);
    if (this.what) fn(this, 'new');
    return () => this.fns.delete(fn);
  }
  tell(why) {
    for (const f of this.fns) f(this, why);
  }

  async declare(what, tries = 0) {
    this.what_ = what;
    const { link } = this;
    if (!link.room) return { ok: false, error: 'not_there' };
    /* it is declared again as soon as we are in the room */ const r = await link.ask('thing', { id: this.id, what });
    if (r.ok) this.take(r.thing);
    else if (['not_there', 'timeout', 'offline'].includes(r.error)) {
      if (tries < 20 && link.online)
        setTimeout(() => {
          if (this.what_ === what && !this.what) this.declare(what, tries + 1);
        }, 700);
    } else console.warn('[web3d] thing', this.id, r.error);
    return r;
  }
  /** Sit down. Answers { ok } or { ok: false, error }: 'taken', 'too_far', 'no_seat', 'offline'. Wait for it before you move anyone. */
  async enter(seat = 0) {
    const r = await this.link.ask('sit', { id: this.id, seat });
    if (r.ok) {
      this.link.sat = this;
      this.take(r.thing);
    }
    return r;
  }
  /** Get up. The thing stays where it is. */
  async leave() {
    const r = await this.link.ask('rise');
    if (this.link.sat === this) this.link.sat = null;
    return r;
  }
  /** Doors, lights, anything else: a small object everyone sees. */
  async set(state) {
    return this.link.ask('state', { id: this.id, value: { ...this.state, ...state }, base: this.ver });
  }

  /** Driver only, every frame: where it stands now, in the world's own units. Sent ten times a second. up: metres above the ground, if it flies. */
  drive(x, y, z, dx, dz, { pitch = 0, roll = 0, up } = {}) {
    if (!this.driving) return false;
    const { link } = this,
      now = performance.now(),
      unit = link.frame.unit ?? 1,
      l = Math.hypot(dx, dz) || 1;
    this.own = { x, y, z, dx: dx / l, dz: dz / l, bearing: bearingOf(link.frame, dx, dz, x, z), pitch, roll };
    if (now - this.sent < 95) return true;
    this.sent = now;
    const [lat, lon] = toGeo(link.frame, x, z);
    link.port.postMessage({
      type: 'drive',
      id: this.id,
      lat,
      lon,
      h: y * unit,
      bearing: this.own.bearing,
      pitch,
      roll,
      up: up ?? (link.ground ? (y - link.ground(x, z, y)) * unit : 0)
    });
    return true;
  }
  /** Where it is right now, smooth between two messages: { x, y, z, dx, dz, bearing, pitch, roll, speed, up }. For things from another world y is null, use your own ground plus up. */
  where(now = performance.now()) {
    const quiet = now - (this.trail.at(-1)?.t ?? 0) > STALE; // the line is gone: it stands still on this screen, so it has no speed either
    if (this.driving && this.own) return { ...this.own, speed: quiet ? 0 : (this.trail.at(-1)?.v ?? 0), up: 0 };
    const n = this.trail.length;
    if (!n) return null;
    const t = now - Math.min(450, Math.max(120, this.gap * 1.25));
    let a = this.trail[0],
      b = a;
    for (const p of this.trail) {
      if (p.t <= t) a = p;
      b = p;
      if (p.t > t) break;
    }
    let k = b.t > a.t ? Math.max(0, (t - a.t) / (b.t - a.t)) : 0,
      on = 0;
    if (a === b && n > 1 && a.v > 0.3) {
      on = Math.min(0.35, (t - a.t) / 1000);
    } // the next message is late: roll on for a moment instead of stopping dead
    const bearing = turn(a.bearing, b.bearing, k),
      spot = this.link.local(mix(a.lat, b.lat, k), mix(a.lon, b.lon, k)),
      [dx, dz] = dirOf(this.link.frame, bearing, ...spot);
    let [x, z] = spot;
    const S = 1 / (this.link.frame.unit ?? 1);
    x += dx * a.v * on * S;
    z += dz * a.v * on * S;
    return {
      x,
      z,
      y: this.foreign ? null : mix(a.h, b.h, k) * S,
      dx,
      dz,
      bearing,
      pitch: mix(a.pitch, b.pitch, k),
      roll: mix(a.roll, b.roll, k),
      speed: quiet ? 0 : mix(a.v, b.v, k),
      up: mix(a.up ?? 0, b.up ?? 0, k)
    };
  }

  reset() {
    this.ver = 0;
    this.trail = [];
  } // who sits where comes with the next message; until then nothing is claimed to have changed
  take(v) {
    if (v.ver < this.ver) return;
    const first = !this.what,
      seats = this.by.join() !== v.by.join(),
      state = JSON.stringify(this.state) !== JSON.stringify(v.state);
    Object.assign(this, { no: v.no, ver: v.ver, what: v.what, by: v.by, state: v.state });
    if (this.seat === null) {
      this.own = null;
      if (this.link.sat === this) this.link.sat = null;
    }
    if (!this.trail.length || seats) this.move({ ...v.pos }, !v.pos.v);
    if (first) this.tell('new');
    else {
      if (seats) this.tell('seats');
      if (state) this.tell('state');
    }
  }
  move(p, still = false) {
    p.t = performance.now();
    const was = this.trail.at(-1);
    if (was) {
      const d = p.t - was.t;
      if (d < 900) this.gap = mix(this.gap, d, 0.2);
      if (d > 600 && !still) this.trail.push({ ...was, t: p.t - this.gap });
    } // it stood still until now: start from there, not from long ago
    this.trail.push(p);
    while (this.trail.length > 12) this.trail.shift();
  }
  hold(m) {
    this.trail = [];
    this.own = null;
    this.move({ ...m.pos });
    this.tell('held');
  }
}
