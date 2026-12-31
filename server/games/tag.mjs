// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// Tag across all versions of a place. One person glows, and a touch passes the glow on. Whoever carried it the shortest wins.
// The server knows no walls, and a house in one version may be an open square in another. That is why closeness counts as well:
// staying near someone for a few seconds is as good as a touch. Nobody is safe inside a wall that only exists next door.
import { active, basics, card, fresh, join, leapt, leave, look, metres, news, present, rank } from './round.mjs';
export const TAG = {
  radius: 45,
  time: 90000,
  touch: 2.2,
  near: 8,
  hold: 3500,
  safe: 3000,
  wait: 1500,
  off: 3000,
  lost: 6000,
  high: 3
};

export default {
  place: true,
  init: fresh,
  news,
  act(c, s, who, act) {
    if (act === 'join') return join(c, s, who, TAG.radius, () => ({ held: 0, off: 0, warned: false, safe: 0 }));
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
      const all = active(s);
      if (all.length < 2) {
        s.phase = 'done';
        s.alone = true;
        return true;
      }
      s.phase = 'run';
      s.last = t;
      this.give(s, all[Math.floor(c.luck() * all.length)], t);
      return true;
    }
    if (s.phase !== 'run') return told;
    const dt = Math.min(1000, t - s.last),
      all = active(s);
    s.last = t;
    if (all.length < 2 || t >= s.at + TAG.time) return this.end(s, t, all.length < 2);
    // Leaving the ring, driving or flying off: three seconds, then you glow
    for (const p of all) {
      const off = !!p.seat?.pos && (!present(p) || metres(p.seat.pos, s.centre) > s.radius);
      p.off = off ? p.off + dt : 0;
      if (off !== p.warned) {
        p.warned = off;
        told = true;
      }
      if (p.off > TAG.off && s.itp !== p) {
        p.off = 0;
        this.give(s, p, t);
        return true;
      }
    }
    const it = s.itp;
    if (it.out || (it.gone && t - it.gone > TAG.lost)) {
      const rest = all.filter((p) => p !== it && !p.gone);
      if (rest.length) {
        this.give(s, rest[Math.floor(c.luck() * rest.length)], t);
        return true;
      }
      return told;
    }
    let best = null,
      d = Infinity;
    if (present(it) && !it.warned && !leapt(it, t) && t - s.since > TAG.wait)
      for (const p of all) {
        if (
          p === it ||
          !present(p) ||
          p.safe > t ||
          c.apart(it.seat, p.seat) ||
          (p.world === it.world && Math.abs(p.seat.pos.h - it.seat.pos.h) > TAG.high)
        )
          continue;
        const q = metres(p.seat.pos, it.seat.pos);
        if (q < d) {
          d = q;
          best = p;
        }
      }
    if (best && d <= TAG.touch) {
      this.give(s, best, t);
      return true;
    }
    const was = Math.floor(s.fill * 4),
      who = s.near;
    if (best && d <= TAG.near) {
      if (s.near !== best) {
        s.near = best;
        s.fill = 0;
      }
      s.fill += dt / TAG.hold;
      if (s.fill >= 1) {
        this.give(s, best, t);
        return true;
      }
    } else {
      s.fill = Math.max(0, s.fill - dt / 1500);
      if (!s.fill) s.near = null;
    }
    return told || who !== s.near || was !== Math.floor(s.fill * 4);
  },
  give(s, p, t) {
    if (s.itp) {
      s.itp.held += t - s.since;
      s.itp.safe = t + TAG.safe;
    }
    Object.assign(s, { itp: p, since: t, near: null, fill: 0 });
  },
  end(s, t, alone) {
    s.itp.held += Math.min(t, s.at + TAG.time) - s.since;
    Object.assign(s, { phase: 'done', itp: null, near: null, alone });
    rank(s, (a, b) => a.held - b.held);
    return true;
  },
  view: (c, s) => ({
    ...basics(s),
    end: s.at + TAG.time,
    it: s.phase === 'run' ? (s.itp?.id ?? 0) : 0,
    since: s.since ?? 0,
    near: s.phase === 'run' && s.near ? { id: s.near.id, fill: Math.floor(s.fill * 4) / 4 } : null,
    players: [...s.players.values()].map((p) => ({
      ...card(p),
      held: Math.round(p.held),
      off: s.phase === 'run' && p.warned
    }))
  })
};
