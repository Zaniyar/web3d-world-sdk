// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// Races through real places. The server decides start, order, time and winner from the reported positions.
// Two kinds: gates in one world, or a course (a closed line, see sdk/course.js) that several versions of the same place share.
// On a course everybody gets the same car from the server, and the best time of each person is kept with its way, to race against.
import { distance } from '../../sdk/geo.js';
import { COURSE, onEarth } from '../../sdk/course.js';
const COUNT = 15000,
  MAX = 600000,
  AT_START = 80,
  TOO_FAST = 90; // metres per second; anything above was a jump
const GRID = { alone: 7000, more: 13000, late: 6000, most: 25000, after: 45000, sample: 180 };
export const CAR = {
  type: 'car',
  shape: 'race',
  size: [1.9, 1.05, 4.5],
  speed: COURSE.speed,
  seats: [{ drives: true, at: [0, 0.02, -0.35] }],
  home: 0
};
/** Your own colour, unless someone in this race has nearly the same: then the free colour next to it. Never orange. */
function paint(hue, used) {
  const far = (a, b) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);
  for (const gap of [[180, 100, 75, 50][used.length] ?? 30, 50, 30, 15])
    for (let i = 0; i < 24; i++) {
      const h = (hue + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 15 + 360) % 360;
      if (h > 60 && used.every((u) => far(h, u) >= gap)) return h;
    }
  return hue;
}
export default {
  init: (c) => ({ phase: 'idle', at: 0, racers: new Map(), course: c.conf.line ? onEarth(c.conf) : null }),
  act(c, s, who, act) {
    if (act === 'join') return s.course ? this.enter(c, s, who) : this.join(c, s, who);
    if (act === 'leave') {
      this.leave(c, s, who);
      if (s.course) c.dismount(who);
      return null;
    }
    if (act === 'ghosts' && s.course) return { quiet: true, ...c.best.ghosts(who) };
    return 'unknown_act';
  },
  join(c, s, who) {
    if (s.phase === 'run') return 'running';
    if (s.phase !== 'count') {
      s.phase = 'count';
      s.at = c.now() + COUNT;
      s.racers.clear();
    }
    s.racers.set(who.id, { seat: who, name: who.name, hue: who.hue, gate: 0, time: null, out: null, last: null });
    return null;
  },
  /** A course: a free place on the grid and a car in the world the person is in. */
  enter(c, s, who) {
    if (s.phase === 'run') return 'running';
    const t = c.now(),
      old = s.racers.get(who.id);
    if (s.phase === 'count' && old) return null;
    if (s.phase !== 'count') {
      for (const r of s.racers.values()) c.dismount(r.seat);
      s.phase = 'count';
      s.racers.clear();
      s.first = t;
      s.at = t + (c.seats().length > 1 ? GRID.more : GRID.alone);
    }
    const used = new Set([...s.racers.values()].map((r) => r.slot));
    let slot = 0;
    while (used.has(slot)) slot++;
    if (slot >= COURSE.grid) return 'full';
    const g = s.course.slot(slot),
      [lat, lon] = s.course.from(g.x, g.z),
      bearing = ((Math.atan2(g.dx, -g.dz) * 180) / Math.PI + 360) % 360;
    if (!c.mount(who, `@race-${slot}`, CAR, { lat, lon, h: who.pos?.h ?? 0, bearing })) return 'outside'; // this world is not built there
    if (s.at - t < GRID.late) s.at = Math.max(s.at, Math.min(t + GRID.late, s.first + GRID.most)); // whoever comes late still sees the lights
    const near = s.course.find(g.x, g.z);
    s.racers.set(who.id, {
      seat: who,
      name: who.name,
      hue: paint(
        who.hue,
        [...s.racers.values()].map((r) => r.hue)
      ),
      world: who.world,
      slot,
      gate: 0,
      time: null,
      out: null,
      last: { t, s: near.s },
      way: s.course.between(0, near.s),
      path: []
    });
    return null;
  },
  leave(c, s, who) {
    const r = s.racers.get(who.id);
    if (!r || r.seat !== who) return;
    if (s.phase === 'count') {
      s.racers.delete(who.id);
      if (!s.racers.size) s.phase = 'idle';
    } else if (r.time === null) r.out ??= 'left';
  },
  jump(c, s, who) {
    const r = s.racers.get(who.id);
    if (!r || s.phase !== 'run' || r.out || r.time !== null) return false;
    r.out = 'jump';
    return true;
  },
  pose(c, s, who, p) {
    const r = s.racers.get(who.id);
    if (!r || s.phase !== 'run' || r.out || r.time !== null) return false;
    if (s.course) return this.drive(c, s, r, p);
    const t = c.now(),
      was = r.last;
    r.last = { lat: p.lat, lon: p.lon, t };
    if (p.mode === 'fly') {
      r.out = 'fly';
      return true;
    }
    if (was && distance(was.lat, was.lon, p.lat, p.lon) / ((t - was.t) / 1000 + 0.3) > TOO_FAST) {
      r.out = 'jump';
      return true;
    }
    const g = c.conf.gates[r.gate + 1];
    if (distance(p.lat, p.lon, g.lat, g.lon) > g.radius) return false;
    if (++r.gate === c.conf.gates.length - 1) {
      r.time = t - s.at;
      r.place = [...s.racers.values()].filter((x) => x.time !== null).length;
    }
    return true;
  },
  /** Only way along the line counts. Cutting a corner or leaving the course simply does not get anyone further. */
  drive(c, s, r, p) {
    if (!c.riding(r.seat)) {
      r.out = 'left';
      return true;
    }
    const k = s.course,
      t = c.now(),
      was = r.last,
      q = k.find(...k.to(p.lat, p.lon), was.s),
      step = k.between(was.s, q.s),
      dt = (t - was.t) / 1000;
    if (Math.abs(q.off) > k.width * 0.75 || Math.abs(step) > COURSE.speed * 1.3 * (dt + 0.35)) return false;
    const from = r.way,
      to = (r.way = from + step);
    r.last = { t, s: q.s };
    const since = t - s.at;
    if (!r.path.length || since - r.path.at(-1)[0] * 10 >= GRID.sample)
      r.path.push([Math.round(since / 10), Math.round(to * 10), Math.round(q.off * 10)]);
    if (to >= k.total) {
      r.gate = k.last;
      r.time = Math.max(1, Math.round(was.t + ((t - was.t) * (k.total - from)) / (to - from || 1) - s.at));
      r.path.push([Math.round(r.time / 10), Math.round(k.total * 10), Math.round(q.off * 10)]);
      this.rank(s);
      r.record = c.best.offer(r.seat, r.time, r.path);
      return true;
    }
    const gate = Math.max(r.gate, Math.floor(to / k.gap));
    if (gate === r.gate) return false;
    r.gate = gate;
    return true;
  },
  rank(s) {
    [...s.racers.values()]
      .filter((r) => r.time !== null)
      .sort((a, b) => a.time - b.time)
      .forEach((r, i) => {
        r.place = i + 1;
      });
  },
  tick(c, s) {
    const t = c.now();
    if (s.phase === 'count' && t >= s.at) {
      s.phase = 'run';
      if (s.course) {
        for (const r of s.racers.values()) {
          const q = r.seat.pos && s.course.find(...s.course.to(r.seat.pos.lat, r.seat.pos.lon));
          if (!q || !c.riding(r.seat)) r.out = 'left';
          else {
            r.way = s.course.between(0, q.s);
            r.last = { t, s: q.s };
            if (r.way > 1) r.out = 'jump';
          }
        }
        return true;
      }
      const g = c.conf.gates[0];
      for (const r of s.racers.values()) {
        const p = r.seat.pos;
        if (!p || distance(p.lat, p.lon, g.lat, g.lon) > AT_START) r.out = 'not_at_start';
        else r.last = { lat: p.lat, lon: p.lon, t };
      }
      return true;
    }
    if (s.phase === 'run') {
      const all = [...s.racers.values()],
        first = s.course && all.filter((r) => r.time !== null).sort((a, b) => a.time - b.time)[0],
        max = !s.course ? MAX : first ? first.time + GRID.after : 60000 + (s.course.total / 6) * 1000;
      if (t - s.at > max) for (const r of all) if (r.time === null) r.out ??= 'time';
      if (all.every((r) => r.out || r.time !== null)) {
        // Winning only counts against someone, at most once per day and race
        s.phase = 'done';
        const day = new Date(t).toISOString().slice(0, 10),
          done = all.filter((r) => r.time !== null);
        for (const r of done) c.award(r.seat, day, r.place === 1 && done.length > 1 ? 10 : 3, 'race');
        return true;
      }
    }
    return false;
  },
  /** For everyone outside: is a race on, and with how many? */
  news(c, s) {
    const on = [...s.racers.values()].filter((r) => !r.out && r.time === null);
    return on.length && (s.phase === 'count' || s.phase === 'run')
      ? { phase: s.phase, n: on.length, world: on[0].seat.world }
      : null;
  },
  view: (c, s) => ({
    phase: s.phase,
    at: s.at,
    racers: [...s.racers].map(([id, r]) => ({
      id,
      name: r.name,
      hue: r.hue,
      gate: r.gate,
      time: r.time,
      place: r.place ?? null,
      out: r.out,
      ...(s.course && { world: r.world, slot: r.slot, record: !!r.record })
    })),
    ...(s.course && { best: c.best.top() })
  })
};
