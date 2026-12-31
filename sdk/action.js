// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// What the visitor can do right here. The phone as a controller shows one big button for it, and none where there is nothing to do.
//   Cars, boats, benches and everything else with seats from link.thing() need nothing: next to one the button says "Get in", inside "Get out".
//   Pressing it presses your key for that: connect.keys.enter in your description, otherwise F.
//   Another word, distance or key belongs to the thing:  link.thing('ferry', { type: 'boat', …, use: { label: 'Board', out: 'Go ashore', reach: 4, key: 'KeyE' } })
//   Anything else gets its own, a door for example:      link.action('gate', { at: { x: 4, z: -2 }, label: () => (open ? 'Close' : 'Open'), run: () => toggle() })
const IN = { en: 'Get in', de: 'Einsteigen', ku: 'Siwar bibe' },
  OUT = { en: 'Get out', de: 'Aussteigen', ku: 'Peya bibe' },
  WITH = { en: 'Ride along', de: 'Mitfahren', ku: 'Bi hev re' };
const ON = [
    { en: 'Get on', de: 'Aufsteigen', ku: 'Siwar bibe' },
    { en: 'Get off', de: 'Absteigen', ku: 'Peya bibe' }
  ],
  SIT = [
    { en: 'Sit down', de: 'Hinsetzen', ku: 'Rûne' },
    { en: 'Stand up', de: 'Aufstehen', ku: 'Rabe' }
  ];
const VERB = { bike: ON, horse: ON, seat: SIT },
  REACH = 3,
  KEEP = 0.6; // metres from its outside; a button that is there stays a little longer, so it does not flicker
const num = (v, or) => (Number.isFinite(v) && v >= 0 ? v : or);

/** Metres from a point to the outside of a thing that stands at w, 0 inside. size: width, height, length. unit: metres per unit of the world. */
export function gapTo(w, size, at, unit = 1) {
  const x = at.x - w.x,
    z = at.z - w.z,
    l = Math.hypot(w.dx ?? 0, w.dz ?? 0),
    dx = l ? w.dx / l : 0,
    dz = l ? w.dz / l : 1,
    long = Math.abs(x * dx + z * dz) * unit,
    side = Math.abs(x * dz - z * dx) * unit;
  return Math.hypot(Math.max(0, long - num(size?.[2], 0) / 2), Math.max(0, side - num(size?.[0], 0) / 2));
}

export class Actions {
  constructor(link) {
    this.link = link;
    this.own = new Map();
    this.offer = null;
    this.now = null;
  }
  /** o.at: { x, z } in the world's own units or a function that returns it, null for nowhere. Without at it is possible everywhere. o.reach: metres. o.can: () => false while it makes no sense.
   *  o.label: text, { en, de, … } or a function that returns one, up to 12 letters. o.run: what it does, or o.key: the key that does it. Returns a function that takes it away. */
  add(id, o) {
    this.own.set(String(id), o);
    return () => {
      if (this.own.get(String(id)) === o) this.own.delete(String(id));
    };
  }
  word(v, or) {
    const say = (q) => (typeof q === 'function' ? q() : q),
      one = say(v),
      lang = this.link.pass?.lang;
    return String(
      (one && typeof one === 'object' ? (one[lang] ?? one.en) : one) || (or ? (or[lang] ?? or.en) : '')
    ).trim();
  }
  /** The one thing to do now: { id, label, key } or { id, label, run }, or null. things: false leaves out what has seats, for worlds that show their own button for it. */
  pick({ things = true } = {}) {
    const { link } = this,
      key = link.cfg?.keys?.enter ?? 'KeyF',
      unit = link.frame?.unit ?? 1,
      at = link.at,
      rides = /* '@' marks the cars of a race, they have their own rules */ [...link.rides.values()].filter(
        (t) => !t.foreign && !t.id.startsWith('@') && t.what?.seats?.length
      ),
      sat = rides.find((t) => t.seat !== null);
    if (sat)
      return (this.now = things
        ? {
            id: 'out:' + sat.id,
            label: this.word(sat.what.use?.out, (VERB[sat.what.type] ?? [IN, OUT])[1]),
            key: sat.what.use?.key ?? key,
            seated: true
          }
        : null);
    let best = null,
      gap = Infinity;
    const take = (id, d, reach, what) => {
      const more = this.now?.id === id ? KEEP : 0;
      if (d <= reach + more && d - more < gap) {
        gap = d - more;
        best = { id, ...what };
      }
    };
    if (at && things)
      for (const t of rides) {
        if (t.by.every(Boolean)) continue;
        const w = t.where(),
          use = t.what.use ?? {};
        if (w && !(w.speed > 3))
          take('in:' + t.id, gapTo(w, t.what.size, at, unit), num(use.reach, REACH), {
            label: this.word(use.label, (VERB[t.what.type] ?? [IN])[0]),
            key: use.key ?? key
          });
      }
    for (const [id, o] of this.own) {
      if (o.can && !o.can()) continue;
      const w = typeof o.at === 'function' ? o.at() : o.at;
      if ('at' in o && !(w && at)) continue;
      const label = this.word(o.label);
      if (label)
        take('own:' + id, w ? gapTo(w, o.size, at, unit) : 1e6, w ? num(o.reach, REACH) : Infinity, {
          label,
          run: o.run,
          key: o.run ? undefined : o.key
        });
    }
    if (!best && this.offer) {
      const { world, id } = this.offer;
      best = {
        id: `with:${world}/${id}`,
        label: this.word(null, WITH),
        run: () => link.port.postMessage({ type: 'ride', world, id })
      };
    } // someone from the version next door has a seat free
    return (this.now = best);
  }
}
