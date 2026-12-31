// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// A treasure hunt across all versions of a place. Five treasures, one after the other, hidden by the server. Browsers are told how warm it is, never where it lies.
// Hidden only where people can get to: at arrival points and places the creators named, and where somebody has walked since this room opened.
// If a spot is good in every version being played, it is taken first. If nobody finds it, a circle narrows it down, then a light shows it.
import { active, basics, card, fresh, join, leapt, leave, look, metres, news, present, rank } from './round.mjs';
export const HUNT = {
  radius: 80,
  treasures: 5,
  reach: 3,
  warm: [60, 35, 20, 11, 6],
  zone: 40000,
  show: 65000,
  end: 95000,
  pause: 3500,
  circle: 14,
  apart: 9,
  places: 12
};

export default {
  place: true,
  floor: true,
  init: fresh,
  news,
  act(c, s, who, act) {
    if (act === 'join') return join(c, s, who, HUNT.radius, () => ({ found: 0, sum: 0, warm: 0 }));
    if (act === 'leave') {
      leave(s, who);
      return null;
    }
    return 'unknown_act';
  },
  tick(c, s) {
    if (s.phase !== 'count' && s.phase !== 'run') return false;
    const t = c.now();
    let told = look(c, s);
    if (s.phase === 'count') {
      if (t < s.at) return told;
      Object.assign(s, { phase: 'run', n: 0, used: [], last: null, next: t });
    }
    if (s.phase !== 'run') return told;
    const all = active(s);
    if (!all.length) return this.end(s);
    if (!s.spot) {
      if (t < s.next) return told;
      if (s.n >= HUNT.treasures || !(s.spot = this.hide(c, s))) return this.end(s);
      s.n++;
      s.since = t;
      s.used.push(s.spot);
      for (const p of all) p.warm = 0;
      told = true;
    }
    const q = s.spot,
      age = t - s.since,
      ready = all
        .filter((p) => present(p) && !leapt(p, t))
        .map((p) => [metres(p.seat.pos, q), p])
        .sort((a, b) => a[0] - b[0]);
    if (ready.length && ready[0][0] <= q.r) {
      const p = ready[0][1];
      p.found++;
      p.sum += age;
      return this.clear(s, t, p.id);
    }
    if (age > HUNT.end) return this.clear(s, t, 0);
    for (const p of all) {
      const d = p.seat?.pos ? metres(p.seat.pos, q) : Infinity,
        w = HUNT.warm.filter((x) => d <= x).length;
      if (w !== p.warm) {
        p.warm = w;
        told = true;
      }
    }
    if (!s.zone && age > HUNT.zone) {
      const a = c.luck() * 2 * Math.PI,
        k = c.luck() * HUNT.circle * 0.6;
      s.zone = {
        lat: q.lat + (Math.cos(a) * k) / 111320,
        lon: q.lon + (Math.sin(a) * k) / 111320 / Math.cos((q.lat * Math.PI) / 180),
        r: HUNT.circle
      };
      told = true;
    }
    if (!s.shown && age > HUNT.show) {
      s.shown = true;
      told = true;
    }
    return told;
  },
  clear(s, t, id) {
    Object.assign(s, {
      last: { id, n: s.n, at: t, lat: s.spot.lat, lon: s.spot.lon },
      spot: null,
      zone: null,
      shown: false,
      next: t + HUNT.pause
    });
    return true;
  },
  end(s) {
    Object.assign(s, { phase: 'done', spot: null, zone: null, shown: false });
    rank(s, (a, b) => b.found - a.found || a.sum - b.sum);
    return true;
  },
  /** A hiding place everybody can reach, not too close to anyone and not where one has been before. */
  hide(c, s) {
    const all = active(s),
      worlds = [...new Set(all.map((p) => p.world))],
      named = new Map(worlds.map((w) => [w, c.named(w).filter((x) => x.r <= HUNT.places)])),
      list = [],
      reach = (x) => Math.max(HUNT.reach, Math.min(6, x.r));
    for (const w of worlds)
      for (const x of [...named.get(w), ...c.floor(w)])
        if (metres(x, s.centre) <= s.radius) list.push({ lat: x.lat, lon: x.lon, r: reach(x), w });
    const known = (x) =>
        worlds.every(
          (w) =>
            w === x.w ||
            c.walked(w, x.lat, x.lon, x.r - 0.4) ||
            named.get(w).some((n) => metres(n, x) <= x.r - 0.4 || metres(n, x) + reach(n) * 0.5 <= x.r)
        ),
      mix = list
        .map((x) => [c.luck(), x])
        .sort((a, b) => a[0] - b[0])
        .map((x) => x[1]);
    for (const [free, old] of [
      [14, HUNT.apart],
      [8, HUNT.apart],
      [5, 4],
      [0, 0]
    ]) {
      const ok = mix.filter(
          (x) =>
            all.every((p) => !p.seat?.pos || metres(p.seat.pos, x) > x.r + free) &&
            s.used.every((u) => metres(u, x) >= old)
        ),
        good = ok.find(known) ?? (free < 8 ? ok[0] : null);
      if (good) return { lat: good.lat, lon: good.lon, r: known(good) ? good.r : 5 };
    }
    return null;
  },
  view: (c, s) => ({
    ...basics(s),
    n: s.n ?? 0,
    of: HUNT.treasures,
    zone: s.zone ?? null,
    show: s.shown && s.spot ? { lat: s.spot.lat, lon: s.spot.lon } : null,
    last: s.last ?? null,
    players: [...s.players.values()].map((p) => ({ ...card(p), found: p.found, warm: s.spot ? p.warm : 0 }))
  })
};
