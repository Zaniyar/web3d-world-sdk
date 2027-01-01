// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// Things people share: vehicles, benches, lifts, doors. The server hands out every seat exactly once and takes movement only from the driver's seat.
// It checks seat, area and speed. It knows no physics: only the world knows whether there is a wall.
import { distance } from '../sdk/geo.js';
import { packRides } from '../sdk/wire.js';

/** Metres per second a type can reach at most. The description given by a world can only go lower. */
export const TYPES = {
  bike: 20,
  horse: 20,
  car: 75,
  bus: 40,
  truck: 40,
  tram: 30,
  train: 110,
  boat: 35,
  plane: 300,
  helicopter: 100,
  lift: 12,
  seat: 0,
  door: 0,
  other: 75
};
export const THINGS = { each: 100, seats: 60, bytes: 2048, state: 1024, reach: 20, home: 300, hold: 60 };
const isId = (s) => typeof s === 'string' && /^[\w.:\-]{1,64}$/.test(s) && s !== '__proto__',
  num = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const place = (p) =>
  p && num(p.lat, -90, 90) && num(p.lon, -180, 180) && num(p.h, -1000, 20000) && num(p.bearing, 0, 360)
    ? {
        lat: p.lat,
        lon: p.lon,
        h: p.h,
        bearing: p.bearing,
        pitch: num(p.pitch, -90, 90) ? p.pitch : 0,
        roll: num(p.roll, -90, 90) ? p.roll : 0,
        up: num(p.up, -100, 3000) ? p.up : 0,
        v: 0
      }
    : null;
const far = (a, b) => Math.hypot(distance(a.lat, a.lon, b.lat, b.lon), a.h - b.h);

export class Things {
  /** cast(world, m) goes to this world, all(m) to everyone at the same place, also in other versions */
  constructor({ now, cast, all, inside, apart = () => false, saved = [] }) {
    Object.assign(this, { now, cast, toAll: all, inside, apart });
    this.all = new Map();
    this.next = 1;
    for (const x of saved) this.add(x.world, x.id, x.what, x.pos, x.state);
  }
  of(world) {
    let m = this.all.get(world);
    if (!m) this.all.set(world, (m = new Map()));
    return m;
  }
  add(world, id, what, pos, state = {}) {
    const x = {
      world,
      id,
      no: (this.next++ % 65535) + 1,
      what,
      home: place(what.at),
      pos,
      state,
      ver: 1,
      by: what.seats.map(() => null),
      seq: 1,
      fuel: 0,
      moved: this.now(),
      told: 0,
      holds: new Map()
    };
    this.of(world).set(id, x);
    return x;
  }
  view(x) {
    return {
      world: x.world,
      id: x.id,
      no: x.no,
      what: x.what,
      by: x.by.map((s) => s?.id ?? 0),
      pos: x.pos,
      state: x.state,
      ver: x.ver
    };
  }
  /** Your own things always. From other worlds only those someone sits in: what people do matters there, not what is standing around. */
  list(world) {
    return [...this.all.values()]
      .flatMap((m) => [...m.values()])
      .filter((x) => x.world === world || x.by.some(Boolean))
      .map((x) => this.view(x));
  }
  tell(x) {
    const used = x.by.some(Boolean),
      m = { t: 'thing', ...this.view(x) };
    if (used || x.used) this.toAll(m);
    else this.cast(x.world, m);
    x.used = used;
  }
  seatOf(s) {
    if (s.seat && s.seat.x.by[s.seat.i] === s) return s.seat;
    return null;
  }

  /** Describes a thing. If the room knows it already, what is there counts; a new description replaces the old one only while nobody sits on it. */
  declare(s, { id, what }) {
    if (!isId(id)) return { ok: false, error: 'bad_name' };
    if (!what || typeof what !== 'object' || Array.isArray(what)) return { ok: false, error: 'bad_thing' };
    const at = place(what.at),
      seats = what.seats ?? [];
    if (!at || !this.inside(s.world, at.lat, at.lon)) return { ok: false, error: 'bad_place' };
    if (!Array.isArray(seats) || seats.length > THINGS.seats || seats.some((q) => !q || typeof q !== 'object'))
      return { ok: false, error: 'bad_seats' };
    const type = Object.hasOwn(TYPES, what.type) ? what.type : 'other',
      w = { ...what, type, speed: Math.min(num(what.speed, 0, 1e4) ? what.speed : TYPES[type], TYPES[type]), seats },
      text = JSON.stringify(w);
    if (Buffer.byteLength(text) > THINGS.bytes) return { ok: false, error: 'too_large' };
    const m = this.of(s.world);
    let x = m.get(id);
    if (x) {
      if (JSON.stringify(x.what) !== text && !x.by.some(Boolean)) {
        x.what = w;
        x.home = at;
        x.by = seats.map(() => null);
        x.holds.clear();
        x.ver++;
        this.tell(x);
      }
      return { ok: true, thing: this.view(x) };
    }
    if ([...m.keys()].filter((k) => !k.startsWith('@')).length >= THINGS.each) return { ok: false, error: 'too_many' };
    x = this.add(s.world, id, w, at);
    this.tell(x);
    return { ok: true, thing: this.view(x) };
  }
  sit(s, { id, seat = 0 }) {
    const x = this.of(s.world).get(id);
    if (!x) return { ok: false, error: 'unknown_thing' };
    if (!Number.isInteger(seat) || !(seat in x.by)) return { ok: false, error: 'no_seat' };
    if (x.by[seat] === s) return { ok: true, thing: this.view(x) };
    const kept = this.held(x, seat);
    if (x.by[seat] || (kept && kept !== s.pid) || x.by.some((o) => o && this.apart(s, o)))
      return { ok: false, error: 'taken' };
    if (!s.pos && !kept) return { ok: false, error: 'not_there' };
    const sitting = this.seatOf(s)?.x === x;
    if (!sitting && !kept && far(s.pos, x.pos) > THINGS.reach) return { ok: false, error: 'too_far' };
    this.rise(s, x);
    this.unbook(s);
    x.by[seat] = s;
    s.seat = { x, i: seat };
    x.ver++;
    x.fuel = 0;
    x.fuelAt = this.now();
    this.carry(x, s);
    this.tell(x);
    return { ok: true, thing: this.view(x) };
  }
  /** A vehicle from us, not from the world: for a race. Put at a given place, with this person at the wheel at once. '@' is closed to worlds. */
  mount(s, id, what, at) {
    const pos = place(at);
    if (!pos || !this.inside(s.world, pos.lat, pos.lon)) return false;
    let x = this.of(s.world).get(id);
    if (!x) x = this.add(s.world, id, what, pos);
    if (x.by[0] && x.by[0] !== s) this.rise(x.by[0]);
    if (x.by[0] !== s) {
      this.rise(s, x);
      this.unbook(s);
    }
    Object.assign(x, {
      what,
      pos,
      by: what.seats.map((_, i) => (i ? null : s)),
      fuel: 0,
      fuelAt: this.now(),
      moved: this.now(),
      state: {}
    });
    s.seat = { x, i: 0 };
    x.seq++;
    x.ver++;
    this.carry(x, s);
    this.tell(x);
    return true;
  }
  /** Empty vehicles of the same world next to somebody who changes rooms on the way through a wide world. They were moved there, so they come along. */
  beside(s) {
    return s.pos
      ? [...this.of(s.world).values()].filter(
          (x) => !x.id.startsWith('@') && !x.by.some(Boolean) && far(x.pos, x.home) > 30 && far(x.pos, s.pos) < 60
        )
      : [];
  }
  bring(list) {
    for (const x of list) {
      const m = this.of(x.world),
        old = m.get(x.id);
      if (old ? old.by.some(Boolean) || far(old.pos, old.home) > 30 : m.size >= THINGS.each) continue;
      if (old) {
        Object.assign(old, { pos: { ...x.pos, v: 0 }, state: x.state, moved: this.now() });
        old.seq++;
        old.ver++;
        this.tell(old);
      } else this.tell(this.add(x.world, x.id, x.what, { ...x.pos, v: 0 }, x.state));
    }
  }
  /** Who has this seat reserved right now, if anyone. */
  held(x, i) {
    const h = x.holds.get(i);
    if (h && h.until < this.now()) {
      x.holds.delete(i);
      return null;
    }
    return h?.pid ?? null;
  }
  /** Is a seat waiting for this person somewhere in this room? While travelling they are not in it. */
  waits(pid) {
    return [...this.all.values()].some((m) =>
      [...m.values()].some((x) => [...x.holds.keys()].some((i) => this.held(x, i) === pid))
    );
  }
  /** Riding along from a neighbouring version of this place: the passenger seat stays reserved while that world loads, even if the car drives on. */
  book(s, { world, id, off }) {
    this.unbook(s);
    if (off === true) return { ok: true };
    const x = this.all.get(world)?.get(id);
    if (!x || world === s.world || !x.by.some(Boolean)) return { ok: false, error: 'unknown_thing' };
    if (!s.pos) return { ok: false, error: 'not_there' };
    if (far({ ...s.pos, h: 0 }, { ...x.pos, h: 0 }) > THINGS.reach * 1.5) return { ok: false, error: 'too_far' }; // heights differ between versions of a place
    const seat = x.by.findIndex((o, i) => !o && x.what.seats[i].drives !== true && !this.held(x, i));
    if (seat < 0 || x.by.some((o) => o && this.apart(s, o))) return { ok: false, error: 'taken' };
    x.holds.set(seat, { pid: s.pid, until: this.now() + THINGS.hold * 1000 });
    return { ok: true, world, id, seat };
  }
  /** Invited by somebody who sits in something: the free seat beside them stays reserved for this guest. The driver's seat is never given away like this. */
  welcome(s, host) {
    const x = this.seatOf(host)?.x;
    if (!x || x.id.startsWith('@') || x.world !== s.world || x.by.some((o) => o && this.apart(s, o))) return null;
    const seat = x.by.findIndex((o, i) => !o && x.what.seats[i].drives !== true && !this.held(x, i));
    if (seat < 0) return null;
    this.unbook(s);
    x.holds.set(seat, { pid: s.pid, until: this.now() + THINGS.hold * 1000 });
    return { id: x.id, seat };
  }
  unbook(s) {
    for (const m of this.all.values())
      for (const x of m.values()) for (const [i, h] of x.holds) if (h.pid === s.pid) x.holds.delete(i);
  }
  /** Get up. The thing stays where it is. */
  rise(s, quiet = null) {
    const q = this.seatOf(s);
    s.seat = null;
    if (!q) return false;
    q.x.by[q.i] = null;
    q.x.pos.v = 0;
    q.x.seq++;
    q.x.moved = this.now();
    q.x.ver++;
    if (q.x !== quiet) this.tell(q.x);
    return true;
  }
  /** Whoever sits is where the thing is. */
  carry(x, only = null) {
    for (const s of only ? [only] : x.by)
      if (s && (s.here || s.lostAt)) {
        s.pos = { lat: x.pos.lat, lon: x.pos.lon, h: x.pos.h, bearing: x.pos.bearing, mode: 'ride' };
        s.seq++;
      }
  }

  /** A new position from the driver's seat. Returns what holds: null means accepted, otherwise the position that stays. */
  drive(s, m) {
    const q = this.seatOf(s),
      x = q?.x;
    if (!x || x.id !== m.id || x.what.seats[q.i].drives !== true) return null;
    const p = place(m),
      t = this.now();
    if (!p) return null;
    // A reserve of metres instead of a check from frame to frame: a message may arrive late, but nobody can jump.
    const cap = x.what.speed * 1.15,
      won = (cap * (t - (x.fuelAt ?? t))) / 1000;
    x.fuel = Math.min(Math.max(cap * 1.5 + 3, won), x.fuel + won);
    x.fuelAt = t;
    const d = far(x.pos, p);
    const why = !this.inside(x.world, p.lat, p.lon) ? 'outside' : d > x.fuel + 1 ? 'too_fast' : null;
    if (why) {
      if (t - x.told < 500) return null;
      x.told = t;
      return { t: 'held', id: x.id, why, pos: x.pos };
    }
    x.fuel -= d;
    const dt = Math.max(0.05, (t - x.moved) / 1000);
    p.v = Math.min(655, d / dt);
    x.pos = p;
    x.moved = t;
    x.seq++;
    this.carry(x);
    return null;
  }
  /** State of a thing: door open, light on. While someone is at the wheel, only the people inside may write. */
  set(s, { id, value, base }) {
    const x = this.of(s.world).get(id);
    if (!x) return { ok: false, error: 'unknown_thing' };
    if (base !== undefined && base !== x.ver) return { ok: false, error: 'changed', ver: x.ver, value: x.state };
    if (!value || typeof value !== 'object' || Array.isArray(value)) return { ok: false, error: 'bad_value' };
    if (Buffer.byteLength(JSON.stringify(value)) > THINGS.state) return { ok: false, error: 'too_large' };
    if (x.what.seats.some((q, i) => q.drives === true && x.by[i]) && !x.by.includes(s))
      return { ok: false, error: 'not_yours' };
    x.state = value;
    x.ver++;
    x.moved = this.now();
    this.tell(x);
    return { ok: true, ver: x.ver };
  }
  /** Abandoned vehicles return to their place after a while. home: seconds, 0 means never. */
  tidy() {
    const t = this.now();
    for (const m of this.all.values())
      for (const x of m.values()) {
        const wait = num(x.what.home, 0, 86400) ? x.what.home : THINGS.home;
        if (
          !wait ||
          !x.home ||
          x.by.some(Boolean) ||
          t - x.moved < wait * 1000 ||
          (far(x.pos, x.home) < 0.5 && !Object.keys(x.state).length)
        )
          continue;
        x.pos = { ...x.home };
        x.state = {};
        x.seq++;
        x.ver++;
        x.moved = t;
        this.tell(x);
      }
  }
  /** The positions this person does not know yet: near ones every time, distant ones every third time. */
  fresh(s, n, { near, crisp, slow }) {
    const at = s.pos ?? s.eye;
    if (!at) return null;
    const seen = (s.rides ??= new Map()),
      out = [],
      all = [...this.all.values()]
        .flatMap((m) => [...m.values()])
        .filter((x) => (x.world === s.world || x.used) && seen.get(x.no) !== x.seq)
        .map((x) => [distance(at.lat, at.lon, x.pos.lat, x.pos.lon), x])
        .filter((q) => q[0] < near)
        .sort((a, b) => a[0] - b[0]);
    all.forEach(([, x], i) => {
      if (i < crisp || (n + x.no) % slow === 0) {
        seen.set(x.no, x.seq);
        out.push(x);
      }
    });
    return out.length ? packRides(out) : null;
  }
  save() {
    return [...this.all].flatMap(([world, m]) =>
      [...m.values()]
        .filter((x) => !x.id.startsWith('@'))
        .map((x) => ({ world, id: x.id, what: x.what, pos: { ...x.pos, v: 0 }, state: x.state }))
    );
  }
}
