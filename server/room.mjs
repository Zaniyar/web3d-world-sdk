// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// A room: at most 50 people, one clock, one shared state, one truth.
// This file knows neither WebSocket nor database. It is given messages and sends messages, so that the same room can run on
// a server of its own or, later, in a service such as Cloudflare Durable Objects.
import { distance } from '../sdk/geo.js';
import { sharedRandom } from '../sdk/clock.js';
import { hearing, mayTalk } from './voice.mjs';
import { packPoses } from '../sdk/wire.js';
import { Things } from './things.mjs';
import { courseKey } from '../sdk/course.js';
import { noBest } from './best.mjs';
import { kitOf, shortFigure } from '../sdk/figure.js';
import { idOf } from '../sdk/item.js';
import { plainLook } from '../sdk/worn.js';

/** Metres per second on foot, by bike, by car and in the air, generously. */
const PACE = { walk: 14, sit: 14, ride: 14, bike: 28, car: 90, fly: 320 };
/** The slap: how near (metres), how far to the side (degrees), pause after one that landed and after one through the air, rest for the one who was hit, and how often the same two within a minute. */
const HAND = { reach: 2.6, side: 70, pause: 2500, air: 800, rest: 1500, often: 4 };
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

const KEYS = new WeakMap(),
  HUSH = { t: 'voice', ears: [], heard: [], quiet: true };
/** Where people have walked, as a grid of three metres. Only the spots, never who or when, and only as long as the room exists. */
const FLOOR = { step: 3, most: 2000 },
  cell = (lat, lon) => [
    Math.round((lat * 111320) / FLOOR.step),
    Math.round((lon * 111320 * Math.cos((Math.round(lat * 10) * Math.PI) / 1800)) / FLOOR.step)
  ];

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
    epoch = () => null,
    luck = Math.random,
    saved = null
  }) {
    Object.assign(this, { id, now, worlds, rules, award, blocked, kept, best, luck, epoch });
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
    this.floors = new Map();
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
  join(pid, { name, hue, figure = null, wears = null, world, send, eye = null }) {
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
      figure,
      wears,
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
      awayAt: 0,
      slap: false,
      duck: false,
      bare: false,
      out: null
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
      ...this.epoch(world),
      now: this.now(),
      shared: [
        ...[...this.of(world)].filter(([k]) => !this.kept?.has(world, k)).map(([k, v]) => [k, v.ver, v.value]),
        ...(this.kept?.list(world) ?? [])
      ],
      rides: this.rides.list(world),
      moment: this.sky(world),
      games: Object.fromEntries((this.worlds.get(world)?.games ?? []).map((g) => [g.id, this.view(world, g.id)]))
    });
    if (this.quiet(world)) send(HUSH); // whoever comes with an open microphone from another world
    return s;
  }
  rename(pid, name, hue, figure = null, wears = null) {
    const s = this.seats.get(pid);
    if (!s) return;
    Object.assign(s, { name, hue, figure, wears });
    this.known(s);
  }
  /** What the creator says about shops in this world: false (none), 'plain' (clothes without lettering), true or undefined (as they are). */
  sells(world) {
    return this.worlds.get(world)?.shops;
  }
  known(s) {
    for (const o of this.seats.values())
      if (o !== s && o.here && o.seen.has(s.id)) o.send({ t: 'who', who: [who(s, o.world, this.sells(o.world))] });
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
      this.tread(s, pos);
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
  /** Brought somewhere by the server: the jump that follows is allowed. */
  lift(pid) {
    const s = this.seats.get(pid);
    if (s) s.leapt = -1e9;
  }
  /** Remembers floor for games that hide something. Whoever was just moved by their world does not count: they may be standing in a wall. */
  tread(s, p) {
    if (
      (p.mode && p.mode !== 'walk') ||
      this.now() - (s.leapt ?? -1e9) < 1000 ||
      !(this.worlds.get(s.world)?.games ?? []).some((g) => this.rules[g.rule]?.floor)
    )
      return;
    let m = this.floors.get(s.world);
    if (!m) this.floors.set(s.world, (m = new Map()));
    const k = cell(p.lat, p.lon).join();
    if (!m.has(k) && m.size < FLOOR.most) m.set(k, { lat: p.lat, lon: p.lon, r: 0 });
  }
  walked(world, lat, lon, r) {
    const m = this.floors.get(world),
      [a, b] = cell(lat, lon);
    if (m)
      for (let i = -2; i <= 2; i++)
        for (let j = -2; j <= 2; j++) {
          const q = m.get(`${a + i},${b + j}`);
          if (q && distance(q.lat, q.lon, lat, lon) <= r) return true;
        }
    return false;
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
  /** Seated, or in the middle of a game. */
  busy(pid) {
    const s = this.seats.get(pid);
    return (
      !!s &&
      (!!this.rides.seatOf(s) ||
        this.playing(s.world).some(({ state: g }) => {
          const q = g.phase && g.phase !== 'idle' && (g.players?.get(pid) ?? g.racers?.get(s.id));
          return !!q && !q.out && !(typeof q.time === 'number');
        }))
    );
  }
  /** Is there voice in this world at all? The lobby has no description and no such switch. */
  quiet(world) {
    return this.worlds.get(world)?.voice === false;
  }
  /** Returns whether the voice is on now. In a quiet world it never is. */
  voice(pid, on) {
    const s = this.seats.get(pid);
    if (!s?.here) return false;
    s.voice = !!on && !this.quiet(s.world);
    if (s.voice) s.said = null;
    /* a new line to the voice server knows nothing yet: say again who hears whom */ if (!s.voice && s.ears) {
      s.ears = null;
      s.said = null;
      s.send({ t: 'voice', ears: [], heard: [] });
    }
    return s.voice;
  }
  wave(pid) {
    const s = this.seats.get(pid);
    if (s?.pos) for (const o of this.seats.values()) if (o !== s && o.seen.has(s.id)) o.send({ t: 'wave', id: s.id });
  }

  jump(pid) {
    const s = this.seats.get(pid),
      t = this.now();
    if (!s?.here || !s.pos || t - (s.jumpAt ?? -1e9) < 400) return;
    s.jumpAt = t;
    for (const o of this.seats.values()) if (o !== s && o.here && o.seen.has(s.id)) o.send({ t: 'jump', id: s.id });
  }
  /** Down as long as the key is held. It is part of who someone is right now, so people who come by later see it, too. */
  duck(pid, { on }) {
    const s = this.seats.get(pid),
      t = this.now();
    on = on === true;
    if (!s?.here || !!s.duck === on || (on && t - (s.duckAt ?? -1e9) < 100)) return;
    s.duck = on;
    s.duckAt = t;
    this.known(s);
  }
  /** Whoever wants nothing in their hand, see sdk/hands.js. Only for as long as they are here, nothing is stored. */
  /** What comes out by itself for a while, such as an umbrella in the rain. mine: what the server found among the things of this person. Not stored. */
  out(pid, mine) {
    const s = this.seats.get(pid),
      t = this.now();
    if (!s?.here || JSON.stringify(s.out) === JSON.stringify(mine) || (mine && t - (s.outAt ?? -1e9) < 100)) return;
    s.out = mine;
    s.outAt = t;
    this.known(s);
  }
  bare(pid, { on }) {
    const s = this.seats.get(pid),
      t = this.now();
    on = on === true;
    if (!s?.here || !!s.bare === on || (on && t - (s.bareAt ?? -1e9) < 100)) return;
    s.bare = on;
    s.bareAt = t;
    this.known(s);
  }
  /** Whether slaps are on for this person: their world has to know them, and they must not have switched them off. */
  moves(pid, { slap }) {
    const s = this.seats.get(pid);
    if (s) s.slap = slap === true;
  }
  /** A slap reaches the nearest one close in front, or only the air. It moves nobody and changes nothing, everyone nearby just sees it. */
  slap(pid) {
    const s = this.seats.get(pid),
      t = this.now();
    if (!s?.here || !s.pos) return { ok: false, error: 'not_there' };
    if (!s.slap || this.rides.seatOf(s)) return { ok: false, error: 'off' };
    if (t < (s.handAt ?? 0)) return { ok: false, error: 'wait' };
    const p = s.pos,
      k = 111320,
      a = (p.bearing * Math.PI) / 180,
      hits = (s.hits ??= new Map());
    for (const [id, l] of hits) {
      const q = l.filter((x) => t - x < 60000);
      q.length ? hits.set(id, q) : hits.delete(id);
    }
    let to = null,
      best = HAND.reach;
    for (const o of this.seats.values()) {
      if (
        o === s ||
        !o.here ||
        !o.pos ||
        o.lostAt ||
        o.duck ||
        !o.slap ||
        !s.seen.has(o.id) ||
        this.rides.seatOf(o) ||
        this.blocked(s.pid, o.pid) ||
        t < (o.restAt ?? 0) ||
        (hits.get(o.id)?.length ?? 0) >= HAND.often ||
        (o.world === s.world && Math.abs(o.pos.h - p.h) > 2.5)
      )
        continue;
      const n = (o.pos.lat - p.lat) * k,
        e = (o.pos.lon - p.lon) * k * Math.cos((p.lat * Math.PI) / 180),
        d = Math.hypot(n, e);
      if (d < best && (d < 0.7 || (n * Math.cos(a) + e * Math.sin(a)) / d > Math.cos((HAND.side * Math.PI) / 180))) {
        best = d;
        to = o;
      }
    }
    s.handAt = t + (to ? HAND.pause : HAND.air);
    if (to) {
      to.restAt = t + HAND.rest;
      hits.set(to.id, [...(hits.get(to.id) ?? []), t]);
    }
    for (const o of this.seats.values())
      if (o !== s && o.here && o.seen.has(s.id))
        o.send({ t: 'slap', id: s.id, to: to && (o === to || o.seen.has(to.id)) ? to.id : 0 });
    return { ok: true, to: to?.id ?? 0 };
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
  /** A race on a course belongs to the place: all versions of it that name the same course play one game. So do games on foot, for all versions that allow them. Everything else belongs to its world. */
  key(world, conf) {
    if (this.rules[conf.rule]?.place) return '@place/' + conf.rule;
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
      riding: (s) => !!this.rides.seatOf(s)?.x.id.startsWith('@'),
      luck: this.luck,
      apart: (a, b) => this.blocked(a.pid, b.pid),
      floor: (w) => this.floors.get(w)?.values() ?? [],
      walked: (...a) => this.walked(...a),
      named: (w) => {
        const x = this.worlds.get(w);
        return [
          ...(x?.arrivals ?? []).map((p) => ({ lat: p.lat, lon: p.lon, r: 3 })),
          ...(x?.places ?? []).map((p) => ({ lat: p.lat, lon: p.lon, r: p.radius }))
        ];
      }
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
        if (!was || was.key !== key) fresh.push(who(o, s.world, this.sells(s.world)));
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
    for (const s of this.seats.values())
      if (s.here && s.voice && this.quiet(s.world)) {
        this.voice(s.pid, false);
        s.send(HUSH);
      } // the creator switched it off while people were inside
    for (const [s, { ears, heard }] of hearing(this.seats.values(), this.blocked, (a, b) =>
      mayTalk((id) => this.worlds.get(id), a, b)
    )) {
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
/** What someone wears, by place on the body. 'body' is the whole avatar, 'head' a single piece that is drawn from a code (sdk/worn.js). Each says who made it and where it comes from.
 *  A piece looks as it is, logo included. A creator can keep clothes plain (connect.shops: 'plain'): then it is drawn without lettering (look), and how it really
 *  looks (full) is for whoever taps the person. With connect.shops: false only the clothing is left and nothing about a shop.
 *  only: the creator lets it be seen in their own world and nowhere else. */
const bare = (look, shop) => (!idOf(look) ? plainLook(look) : shop ? undefined : look); // things everybody can have carry no advertising. A shop's own model may have its name painted on, and that cannot be taken off, so it is not drawn here.
export const worn = (s, seenIn, shops) => {
  const out = Object.entries({ ...(s.bare ? null : s.out), ...s.wears })
    .filter(([, p]) => !p.only || (p.only === s.world && p.only === seenIn))
    .map(([slot, { id, name, by, world, look, shop, item, how }]) => [
      slot,
      !look
        ? { id, name, by, world }
        : shops === false
          ? { look: bare(look, shop) }
          : {
              id,
              name,
              by,
              world,
              look: shops === 'plain' ? bare(look, shop) : look,
              ...(shops === 'plain' && (shop || !idOf(look)) && { full: look }),
              shop,
              item,
              how
            }
    ]);
  return out.length ? Object.fromEntries(out) : null;
};
/** Who chose a figure and brought no avatar is drawn from the detailed parts. Worlds ask for it like for any avatar, and older copies of the SDK know the short code. */
const bodied = (s, on) => {
  const kit = on?.body ? null : kitOf(s.figure, on);
  return kit ? { ...on, body: kit } : on;
};
const who = (s, seenIn, shops) => ({
  id: s.id,
  name: s.name,
  hue: s.hue,
  figure: shortFigure(s.figure ?? null),
  wears: bodied(s, worn(s, seenIn, shops)),
  world: s.world,
  lost: !!s.lostAt,
  duck: !!s.duck,
  bare: !!s.bare
});
