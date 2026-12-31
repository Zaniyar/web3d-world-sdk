// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// What the games on foot have in common: a ring on the ground, a countdown, and who is in.
// They belong to the place, not to a world: everybody at this place plays the same round, whichever version they stand in.
// People are kept by passport, so they stay in the round when they switch to another version or lose the line for a moment. Nothing is stored.
import { distance } from '../../sdk/geo.js';
export const ROUND = { most: 24, count: 12000, more: 5000, gone: 20000, steady: 1500 };
const FEET = ['walk', 'sit'];

export const fresh = () => ({ phase: 'idle', at: 0, players: new Map() });
export const metres = (a, b) => distance(a.lat, a.lon, b.lat, b.lon);
export const onFoot = (seat) => !!seat?.pos && FEET.includes(seat.pos.mode ?? 'walk');
/** Still playing and really here right now, on foot. */
export const active = (s) => [...s.players.values()].filter((p) => !p.out);
export const present = (p) => !p.out && onFoot(p.seat);
/** Just moved by their world, for example back to a start: for a moment they neither catch nor find. */
export const leapt = (p, t) => t - (p.seat?.leapt ?? -1e9) < ROUND.steady;

/** Into the round that is about to start, or a new one around the place where this person stands. */
export function join(c, s, who, radius, player) {
  const t = c.now();
  if (s.phase === 'run') return 'running';
  if (!who.pos) return 'not_there';
  if (!onFoot(who)) return 'on_foot';
  if (s.phase !== 'count')
    Object.assign(s, {
      ...fresh(),
      phase: 'count',
      first: t,
      at: t + ROUND.count,
      centre: { lat: who.pos.lat, lon: who.pos.lon },
      radius,
      alone: false
    });
  else {
    if (s.players.has(who.pid)) return null;
    if (metres(who.pos, s.centre) > radius) return 'too_far';
    if (s.players.size >= ROUND.most || [...s.players.values()].some((p) => p.seat && c.apart(who, p.seat)))
      return 'full';
  }
  s.players.set(who.pid, {
    id: who.id,
    seat: who,
    name: who.name,
    hue: who.hue,
    world: who.world,
    gone: 0,
    out: null,
    place: null,
    ...player()
  });
  s.at = Math.max(s.at, Math.min(t + ROUND.more, s.first + ROUND.count * 2));
  return null; // whoever comes late still gets a moment to look around
}
export function leave(s, who) {
  const p = s.players.get(who.pid);
  if (!p) return;
  if (s.phase === 'count') {
    s.players.delete(who.pid);
    if (!s.players.size) s.phase = 'idle';
  } else if (s.phase === 'run') p.out ??= 'left';
}

/** Who is where right now. True if something changed that everybody should see. */
export function look(c, s) {
  const t = c.now(),
    here = new Map(c.seats().map((x) => [x.pid, x]));
  let news = false;
  for (const [pid, p] of s.players) {
    const x = here.get(pid) ?? null;
    p.seat = x;
    if (x && (x.id !== p.id || x.world !== p.world || x.name !== p.name)) {
      Object.assign(p, { id: x.id, world: x.world, name: x.name, hue: x.hue });
      news = true;
    }
    if (x?.pos) p.gone = 0;
    else p.gone ||= t;
    if (p.out) continue;
    if ((p.gone && t - p.gone > ROUND.gone) || (x && c.riding(x))) {
      news = true;
      if (s.phase === 'count') s.players.delete(pid);
      else p.out = 'left';
    }
  }
  if (s.phase === 'count' && !s.players.size) {
    s.phase = 'idle';
    news = true;
  }
  return news;
}
/** The best first. better(a, b) as in sort; equal ones share a place. */
export function rank(s, better) {
  const all = active(s).sort(better);
  all.forEach((p, i) => {
    p.place = i && better(all[i - 1], p) === 0 ? all[i - 1].place : i + 1;
  });
}
export const basics = (s) => ({
  phase: s.phase,
  at: s.at,
  centre: s.centre ?? null,
  radius: s.radius ?? 0,
  alone: !!s.alone
});
export const card = (p) => ({ id: p.id, name: p.name, hue: p.hue, world: p.world, out: p.out, place: p.place });
/** For the page that shows where something is going on. */
export const news = (c, s) =>
  s.phase === 'count' || s.phase === 'run' ? { phase: s.phase, n: active(s).length } : null;
