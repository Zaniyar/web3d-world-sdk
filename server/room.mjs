// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// A room: at most 50 people, one clock, one shared state, one truth.
// This file knows neither WebSocket nor database. It is given messages and sends messages, so that the same room can run on
// a server of its own or, later, in a service such as Cloudflare Durable Objects.
import { distance } from '../sdk/geo.js';
import { sharedRandom } from '../sdk/clock.js';
import { hearing } from './voice.mjs';
import { packPoses } from '../sdk/wire.js';
import { Things } from './things.mjs';
import { courseKey } from '../sdk/course.js';
import { noBest } from './best.mjs';

/** Metres per second on foot, by bike, by car and in the air, generously. */
const PACE = { walk: 14, sit: 14, ride: 14, bike: 28, car: 90, fly: 320 };
export const LIMITS = {
  people: 50,
  near: 2500,
  crisp: 16,
  slow: 3,
  names: 200,
  bytes: 1024,
  sky: 30000,
  seat: 30000,
  ghost: 12000
};
const isName = (s) => typeof s === 'string' && /^[\w.:\-]{1,64}$/.test(s) && s !== '__proto__';

const KEYS = new WeakMap();

export class Room {
  /** @param o.rules game rules by name; @param o.award(pid, world, key, amount, reason) books through the passport; @param o.saved an earlier state */
  constructor({
    id,
    seed,
    now,
    worlds,
    rules = {},
    award = () => null,
    blocked = () => false,
    inside = () => true,
    kept = null,
    best = noBest,
    saved = null
  }) {
    Object.assign(this, { id, now, worlds, rules, award, blocked, kept, best });
    this.seed = saved?.seed ?? seed;
    this.since = saved?.since ?? now();
    this.seats = new Map();
    this.next = 1;
    this.ver = saved?.ver ?? 0;
    this.dirty = !saved;
    this.n = 0;
    this.emptyAt = now();
    this.things = new Map((saved?.things ?? []).map(([w, m]) => [w, new Map(m)]));
    this.games = new Map();
    this.skies = new Map();
    this.rides = new Things({
      now,
      inside,
      apart: (a, b) => this.blocked(a.pid, b.pid),
      cast: (world, m) => {
        this.dirty = true;
        this.cast(world, m);
      },
      all: (m) => {
        this.dirty = true;
        for (const o of this.seats.values()) if (o.here && !o.world.startsWith('@')) o.send(m);
      },
      saved: saved?.rides
    });
  }
  get size() {
    return this.seats.size;
  }
  of(world) {
    let m = this.things.get(world);
    if (!m) this.things.set(world, (m = new Map()));
    return m;
  }

  /** A seat belongs to one person and survives a short loss of connection or a switch to another world of the same city. */
  join(pid, { name, hue, world, send, eye = null }) {
    let s = this.seats.get(pid);
    if (!s) {
      while ([...this.seats.values()].some((x) => x.id === this.next)) this.next = (this.next % 65535) + 1;
      s = { id: this.next, pid };
      this.next = (this.next % 65535) + 1;
      this.seats.set(pid, s);
    }
    if (s.world && s.world !== world) this.quit(s);
    const pos = s.lostAt && s.world === world && !world.startsWith('@') ? s.pos : null; // back after a loss: still standing there, without a gap
    Object.assign(s, {
      name,
      hue,
      world,
      send,
      eye,
      pos,
      lostAt: 0,
      seq: (s.seq ?? 0) + 1,
      seen: new Map(),
      rides: new Map(),
      voice: false,
      ears: null,
      here: true,
      awayAt: 0
    });
    if (pos) this.known(s);
    const sat = this.rides.seatOf(s);
    if (sat) this.rides.carry(sat.x, s); // after a short loss of connection you are still sitting
    send({
      t: 'room',
      id: this.id,
      you: s.id,
      seed: this.seed,
      since: this.since,
      now: this.now(),
      shared: [
        ...[...this.of(world)].filter(([k]) => !this.kept?.has(world, k)).map(([k, v]) => [k, v.ver, v.value]),
        ...(this.kept?.list(world) ?? [])
      ],
      rides: this.rides.list(world),
      moment: this.sky(world),
      games: Object.fromEntries((this.worlds.get(world)?.games ?? []).map((g) => [g.id, this.view(world, g.id)]))
    });
    return s;
  }
  rename(pid, name, hue) {
    const s = this.seats.get(pid);
    if (!s) return;
    Object.assign(s, { name, hue });
    this.known(s);
  }
  known(s) {
    for (const o of this.seats.values()) if (o !== s && o.here && o.seen.has(s.id)) o.send({ t: 'who', who: [who(s)] });
  }
  /** Another version of the same place, without leaving the room. */
  dress(pid, world) {
    const s = this.seats.get(pid);
    if (s && s.world !== world) {
      this.quit(s);
      s.world = world;
    }
  }
  /** Only watching from now on: gone for the others. */
  hide(pid) {
    const s = this.seats.get(pid);
    if (s) {
      s.pos = null;
      this.voice(pid, false);
    }
  }
  /** Nothing has been heard from this person for a few seconds, or again. The others see it: 'lost' in who they are. */
  silent(pid, on) {
    const s = this.seats.get(pid);
    if (!s?.here || !!s.lostAt === on) return;
    s.lostAt = on ? this.now() : 0;
    this.known(s);
  }
  /** Connection gone, the seat stays reserved for a moment. Whoever closed the page is invisible at once, unless they sit in something that is still theirs. */
  away(pid, closed = false) {
    const s = this.seats.get(pid);
    if (!s?.here) return;
    s.here = false;
    s.voice = false;
    s.awayAt = this.now();
    s.send = () => {};
    if (closed && !this.rides.seatOf(s)) {
      s.pos = null;
      return;
    }
    if (!s.lostAt) {
      s.lostAt = this.now();
      this.known(s);
    }
  }
  leave(pid) {
    const s = this.seats.get(pid);
    if (!s) return;
    this.quit(s);
    this.seats.delete(pid);
    s.pos = null;
    if (!this.size) this.emptyAt = this.now();
  }
  quit(s) {
    if (![...this.seats.values()].some((o) => o !== s && o.world === s.world)) this.skies.delete(s.world); // the last one out leaves the world as it was built
    this.rides.rise(s);
    for (const [k, v] of this.of(s.world)) if (v.owner === s.id) this.put(s.world, k, null);
    for (const x of this.playing(s.world)) {
      x.rule.leave?.(x.ctx, x.state, s);
      this.tell(x);
    }
  }

  pose(pid, pos) {
    const s = this.seats.get(pid);
    if (!s?.here) return null;
    if (this.rides.seatOf(s)) pos = s.pos;
    else {
      pos = this.pace(s, pos);
      if (!pos) {
        for (const x of this.playing(s.world)) if (x.rule.jump?.(x.ctx, x.state, s)) this.tell(x);
        return s.pos;
      }
      s.pos = pos;
      s.seq++;
    }
    for (const x of this.playing(s.world)) if (x.rule.pose?.(x.ctx, x.state, s, pos)) this.tell(x);
    return s.pos;
  }
  /** Nobody runs at 300 km/h. A single jump is allowed, for example when the world puts someone back, and the next one only after five seconds. */
  pace(s, p) {
    const t = this.now(),
      was = s.pos;
    if (!was || was.mode === 'ride') {
      s.paceAt = t;
      s.way = 6;
      return p;
    }
    const top = PACE[p.mode] ?? PACE.walk,
      d = distance(was.lat, was.lon, p.lat, p.lon),
      won = (top * (t - (s.paceAt ?? t))) / 1000;
    s.way = Math.min(Math.max(top * 1.5 + 4, won), (s.way ?? 6) + won);
    s.paceAt = t;
    if (d <= s.way) {
      s.way -= d;
      return p;
    }
    if (t - (s.leapt ?? -1e9) > 5000) {
      s.leapt = t;
      s.way = 6;
      return p;
    }
    return null;
  }
  // ---- Vehicles and other things, see things.mjs
  thing(pid, m) {
    const s = this.seats.get(pid);
    return s?.here ? this.rides.declare(s, m) : { ok: false, error: 'not_there' };
  }
  sit(pid, m) {
    const s = this.seats.get(pid);
    return s?.here ? this.rides.sit(s, m) : { ok: false, error: 'not_there' };
  }
  book(pid, m) {
    const s = this.seats.get(pid);
    return s?.here ? this.rides.book(s, m) : { ok: false, error: 'not_there' };
  }
  rise(pid) {
    const s = this.seats.get(pid);
    return { ok: !!s?.here && this.rides.rise(s) };
  }
  state(pid, m) {
    const s = this.seats.get(pid);
    return s?.here ? this.rides.set(s, m) : { ok: false, error: 'not_there' };
  }
  drive(pid, m) {
    const s = this.seats.get(pid);
    if (!s?.here) return null;
    const held = this.rides.drive(s, m);
    if (held) s.send(held);
    else if (s.seat) this.pose(pid, s.pos);
    return s.pos;
  }
  voice(pid, on) {
    const s = this.seats.get(pid);
    if (s?.here) {
      s.voice = !!on;
      if (!on && s.ears) {
        s.ears = null;
        s.said = null;
        s.send({ t: 'voice', ears: [], heard: [] });
      }
    }
  }
  wave(pid) {
    const s = this.seats.get(pid);
    if (s?.pos) for (const o of this.seats.values()) if (o !== s && o.seen.has(s.id)) o.send({ t: 'wave', id: s.id });
  }

  // ---- Shared values
  /** Writes a value. base is the version the writer knew: if someone else has written since, the write is refused instead of overwriting. */
  share(pid, { name, value, base, mine, keep }) {
    const s = this.seats.get(pid);
    if (!s?.here) return { ok: false, error: 'not_there' };
    if (!isName(name) || value === undefined) return { ok: false, error: 'bad_name' };
    if (this.kept && ((keep === true && !mine) || this.kept.has(s.world, name)))
      return this.kept.set(s, name, value, base);
    const m = this.of(s.world),
      old = m.get(name),
      ver = old?.ver ?? 0;
    if (base !== undefined && base !== ver) return { ok: false, error: 'changed', ver, value: old?.value ?? null };
    if (old?.owner && old.owner !== s.id) return { ok: false, error: 'not_yours', ver, value: old.value };
    if (Buffer.byteLength(JSON.stringify(value)) > LIMITS.bytes) return { ok: false, error: 'too_large' };
    if (!old && value !== null && m.size >= LIMITS.names) return { ok: false, error: 'too_many' };
    return { ok: true, ver: this.put(s.world, name, value, mine ? s.id : 0) };
  }
  put(world, name, value, owner = 0) {
    const m = this.of(world),
      ver = ++this.ver;
    this.dirty = true;
    value === null ? m.delete(name) : m.set(name, { ver, value, owner });
    this.cast(world, { t: 'set', name, ver, value });
    return ver;
  }
  cast(world, msg) {
    for (const o of this.seats.values()) if (o.here && o.world === world) o.send(msg);
  }

  // ---- Time of day and month, where the creator chose "shared": it turns for everyone in this world.
  // Anyone may turn it, because there is no host. Whoever did keeps it for half a minute, so that two people cannot fight over day and night.
  sky(world) {
    const k = this.skies.get(world);
    return { hour: k?.hour ?? null, month: k?.month ?? null, by: k?.by ?? 0 };
  }
  moment(pid, { hour, month }) {
    const s = this.seats.get(pid);
    if (!s?.here) return { ok: false, error: 'not_there' };
    const w = this.worlds.get(s.world)?.moment ?? {},
      old = this.skies.get(s.world),
      t = this.now(),
      k = { hour: old?.hour ?? null, month: old?.month ?? null, by: s.id, at: t };
    const ok = (v, mode, good) => v === undefined || (mode === 'shared' && (v === null || good));
    if (
      !ok(hour, w.time, typeof hour === 'number' && hour >= 0 && hour < 24) ||
      !ok(month, w.month, Number.isInteger(month) && month >= 1 && month <= 12) ||
      (hour === undefined && month === undefined)
    )
      return { ok: false, error: 'not_allowed' };
    if (
      old &&
      old.by !== s.id &&
      t - old.at < LIMITS.sky &&
      [...this.seats.values()].some((o) => o.id === old.by && o.here && o.world === s.world)
    )
      return { ok: false, error: 'held', by: old.by, wait: Math.ceil((LIMITS.sky - t + old.at) / 1000) };
    if (hour !== undefined) k.hour = hour;
    if (month !== undefined) k.month = month;
    this.skies.set(s.world, k);
    this.cast(s.world, { t: 'moment', ...this.sky(s.world) });
    return { ok: true };
  }

  // ---- Shared games: the rules run here, never in the browser
  /** A race on a course belongs to the place: all versions of it that name the same course play one game. Everything else belongs to its world. */
  key(world, conf) {
    if (!conf.line) return world + '/' + conf.id;
    let k = KEYS.get(conf);
    if (!k) KEYS.set(conf, (k = courseKey(conf)));
    return k;
  }
  playing(world) {
    return (this.worlds.get(world)?.games ?? []).map((g) => this.games.get(this.key(world, g))).filter(Boolean);
  }
  game(world, id) {
    const conf = this.worlds.get(world)?.games?.find((g) => g.id === id),
      rule = conf && this.rules[conf.rule];
    if (!rule) return null;
    const key = this.key(world, conf);
    let x = this.games.get(key);
    if (x) return x;
    const here = (w) => (this.worlds.get(w)?.games ?? []).some((g) => this.key(w, g) === key);
    const ctx = {
      id,
      conf,
      now: this.now,
      seats: () => [...this.seats.values()].filter((s) => s.here && here(s.world)),
      random: (n, i) => sharedRandom(this.seed, id + n, i),
      award: (s, key, amount, reason) => {
        if (this.seats.get(s.pid) !== s) return;
        const r = this.award(s.pid, s.world, `_${id}:${key}`, amount, reason);
        if (r) s.send({ t: 'award', ...r });
      },
      best: conf.line ? this.best(key) : null,
      mount: (s, id, what, at) => this.rides.mount(s, id, what, at),
      dismount: (s) => {
        if (this.rides.seatOf(s)?.x.id.startsWith('@')) this.rides.rise(s);
      },
      riding: (s) => !!this.rides.seatOf(s)?.x.id.startsWith('@')
    };
    this.games.set(key, (x = { rule, ctx, here, state: rule.init(ctx) }));
    return x;
  }
  view(world, id) {
    const x = this.game(world, id);
    return x ? x.rule.view(x.ctx, x.state) : null;
  }
  /** The game to talk about outside: one that is on, or one that is about to start. Rules say so themselves with news(). */
  news() {
    let best = null;
    for (const x of this.games.values()) {
      const v = x.rule.news?.(x.ctx, x.state);
      if (v && !(best?.n >= v.n)) best = { rule: x.ctx.conf.rule, ...v };
    }
    return best;
  }
  tell(x) {
    const m = { t: 'game', id: x.ctx.id, state: x.rule.view(x.ctx, x.state) };
    for (const s of x.ctx.seats()) s.send(m);
  }
  play(pid, { id, act, data }) {
    const s = this.seats.get(pid);
    if (!s?.here) return { ok: false, error: 'not_there' };
    const x = this.game(s.world, id);
    if (!x) return { ok: false, error: 'unknown_game' };
    const r = x.rule.act(x.ctx, x.state, s, act, data);
    if (typeof r === 'string') return { ok: false, error: r };
    if (!r?.quiet) this.tell(x);
    return { ok: true, ...r };
  }

  /** Ten times a second. People nearby are sent every time, distant ones every third time, those standing still not at all. */
  tick() {
    this.n++;
    const t = this.now();
    for (const s of this.seats.values()) {
      if (!s.here && t - s.awayAt > LIMITS.seat) this.leave(s.pid);
      else if (s.lostAt && s.pos && t - s.lostAt > LIMITS.ghost && !this.rides.seatOf(s)) s.pos = null;
    }
    for (const x of this.games.values()) if (x.rule.tick?.(x.ctx, x.state)) this.tell(x);
    if (this.n % 3 === 0) this.listen();
    if (this.n % 10 === 0) this.rides.tidy();
    for (const s of this.seats.values()) {
      const at = s.pos ?? s.eye;
      if (!s.here || !at) continue;
      const near = [],
        fresh = [],
        move = [],
        bye = [];
      for (const o of this.seats.values())
        if (o !== s && o.pos && !this.blocked(s.pid, o.pid)) {
          const d = distance(at.lat, at.lon, o.pos.lat, o.pos.lon);
          if (d < LIMITS.near) near.push([d, o]);
        }
      near.sort((a, b) => a[0] - b[0]);
      const ids = new Set(near.map((x) => x[1].id));
      near.forEach(([, o], i) => {
        const was = s.seen.get(o.id),
          key = o.world;
        if (!was || was.key !== key) fresh.push(who(o));
        if (
          !was ||
          was.key !== key ||
          (was.seq !== o.seq && (i < LIMITS.crisp || (this.n + o.id) % LIMITS.slow === 0))
        ) {
          move.push(o);
          s.seen.set(o.id, { seq: o.seq, key });
        }
      });
      for (const id of s.seen.keys())
        if (!ids.has(id)) {
          bye.push(id);
          s.seen.delete(id);
        }
      if (bye.length) s.send({ t: 'bye', ids: bye });
      if (fresh.length) s.send({ t: 'who', who: fresh });
      if (move.length) s.send(packPoses(move));
      const go = this.rides.fresh(s, this.n, LIMITS);
      if (go) s.send(go);
    }
  }
  listen() {
    for (const [s, { ears, heard }] of hearing(this.seats.values(), this.blocked)) {
      s.ears = ears;
      const m = { t: 'voice', ears: [...ears].sort((a, b) => a - b), heard: [...heard].sort((a, b) => a - b) },
        sig = JSON.stringify(m);
      if (sig !== s.said) {
        s.said = sig;
        s.send(m);
      }
    }
  }
  /** For a restart. Things that belong to a person are not kept; games start afresh. */
  save() {
    this.dirty = false;
    return {
      seed: this.seed,
      since: this.since,
      ver: this.ver,
      things: [...this.things].map(([w, m]) => [w, [...m].filter(([, v]) => !v.owner)]),
      rides: this.rides.save()
    };
  }
}
const who = (s) => ({ id: s.id, name: s.name, hue: s.hue, world: s.world, lost: !!s.lostAt });
