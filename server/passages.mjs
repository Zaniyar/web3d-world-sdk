// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// Rifts and passages. A rift joins two spots in two worlds. Whoever finds a side lights a light there; once both sides are lit,
// a passage stands between them and stays open for everyone. All of this lives here, in our layer: the worlds themselves store and know nothing.
// A world only takes part if its creator switched it on ("connect": { "passages": true } in web3d.json).
import { distance, exitOf } from '../sdk/geo.js';

const REACH = 25,
  SLACK = 1.5,
  DAY = 864e5;
const bare = (u) =>
  String(u ?? '')
    .replace(/^https?:\/\//, '')
    .replace(/(index\.html?)?$/, '')
    .replace(/\/$/, '');

/** Names every mistake in a list of rifts. langs: every hint has to exist in each of them. */
export function checkRifts(list, langs = ['en']) {
  const out = [],
    ids = new Set();
  if (!Array.isArray(list)) return ['the list of rifts is not a list'];
  for (const r of list) {
    const at = `rift ${r?.id}`;
    if (!/^[a-z0-9][a-z0-9-]{0,40}$/.test(r?.id ?? ''))
      out.push(`${at}: id must be lower case letters, digits and hyphens`);
    if (ids.has(r?.id)) out.push(`${at}: used twice`);
    ids.add(r?.id);
    if (r?.from !== undefined && Number.isNaN(Date.parse(r.from))) out.push(`${at}: from is not a date`);
    if (!Array.isArray(r?.sides) || r.sides.length !== 2) {
      out.push(`${at}: needs exactly two sides`);
      continue;
    }
    if (bare(r.sides[0]?.world) === bare(r.sides[1]?.world)) out.push(`${at}: both sides are in the same world`);
    for (const s of r.sides) {
      if (!s?.world || !s.place) out.push(`${at}: a side needs world and place`);
      for (const l of langs)
        if (typeof s?.hint?.[l] !== 'string' || !s.hint[l].trim()) out.push(`${at}: hint in "${l}" is missing`);
    }
  }
  return out;
}

export class Passages {
  /** @param o.rifts see checkRifts; @param o.worlds id => world, live; @param o.tell(list) goes to everyone when anything changed */
  constructor({ db, now, worlds, rifts = [], tell = () => {} }) {
    const wrong = checkRifts(rifts);
    if (wrong.length) throw new Error(wrong.join('\n'));
    Object.assign(this, { db, now, worlds, rifts, tell, list: [], sig: '' });
    // The light belongs to everyone and stays when its person deletes the passport. What someone found themselves goes with the passport.
    db.exec(`CREATE TABLE IF NOT EXISTS passage_light(rift TEXT NOT NULL, side INTEGER NOT NULL, pass TEXT REFERENCES pass(id) ON DELETE SET NULL, named INTEGER NOT NULL DEFAULT 0, place TEXT NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL, bearing REAL NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(rift, side));
      CREATE TABLE IF NOT EXISTS passage_find(pass TEXT NOT NULL REFERENCES pass(id) ON DELETE CASCADE, rift TEXT NOT NULL, side INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(pass, rift, side));`);
    this.lit = db.prepare(
      'SELECT l.side, l.named, l.place, l.lat, l.lon, l.bearing, l.at, pass.name, pass.hue FROM passage_light l LEFT JOIN pass ON pass.id=l.pass WHERE rift=?'
    );
    this.put = db.prepare(
      'INSERT OR IGNORE INTO passage_light(rift,side,pass,place,lat,lon,bearing,at) VALUES(?,?,?,?,?,?,?,?)'
    );
    this.found = db.prepare('INSERT OR IGNORE INTO passage_find VALUES(?,?,?,?)');
    this.sign = db.prepare('UPDATE passage_light SET named=? WHERE rift=? AND pass=?');
    this.own = db.prepare(
      'SELECT f.rift, f.side, f.at, l.pass IS NOT NULL AS first, COALESCE(l.named, 0) AS named FROM passage_find f LEFT JOIN passage_light l ON l.rift=f.rift AND l.side=f.side AND l.pass=f.pass WHERE f.pass=? ORDER BY f.at'
    );
    this.list = this.read();
    this.sig = JSON.stringify(this.list);
  }
  worldOf(side) {
    const w = this.worlds.get(side.world);
    if (w) return w;
    const b = bare(side.world);
    for (const x of this.worlds.values()) if (x.url && bare(x.url) === b) return x;
    return null;
  }
  /** What everyone may know: hints, and the lights that burn. Where an unlit side is, is not part of it. */
  read() {
    const t = this.now(),
      out = [];
    for (const r of this.rifts) {
      if (r.from && Date.parse(r.from) > t) continue;
      const ws = r.sides.map((s) => this.worldOf(s));
      if (ws.some((w) => w && w.passages !== true)) continue; // one creator said no, or changed their mind
      const lights = [null, null];
      for (const l of this.lit.all(r.id))
        lights[l.side] = {
          place: l.place,
          lat: l.lat,
          lon: l.lon,
          bearing: l.bearing,
          day: Math.floor(l.at / DAY) * DAY,
          by: l.named && l.name ? { name: l.name, hue: l.hue } : null
        };
      const open = lights.every(Boolean),
        gone = ws.some((w, i) => !w || (!lights[i] && !w.places?.some((p) => p.id === r.sides[i].place)));
      if (gone && !open) continue; // nobody could solve it now
      out.push({
        id: r.id,
        open,
        ...(gone && { gone }),
        ...(r.trial && { trial: true }),
        sides: r.sides.map((s, i) => ({ world: ws[i]?.id ?? null, hint: s.hint, light: lights[i] }))
      });
    }
    return out;
  }
  /** Reads again and tells everyone, if anything changed: a light, a name, a new rift, a world that came or went. */
  check() {
    const list = this.read(),
      sig = JSON.stringify(list);
    if (sig === this.sig) return false;
    this.list = list;
    this.sig = sig;
    this.tell(list);
    return true;
  }
  /** The side someone stands at, or null. was: the last answer, so that one step at the edge does not flicker. */
  near(world, pos, was = null) {
    for (const r of this.list)
      for (let i = 0; i < 2; i++) {
        const s = r.sides[i];
        if (s.world !== world || r.gone) continue;
        const p = this.worlds.get(world)?.places?.find((x) => x.id === this.place(r.id, i));
        if (
          p &&
          distance(pos.lat, pos.lon, p.lat, p.lon) <= p.radius + (was?.id === r.id && was.side === i ? SLACK : 0)
        )
          return { id: r.id, side: i };
      }
    return null;
  }
  place(id, side) {
    return this.rifts.find((r) => r.id === id).sides[side].place;
  }
  has(pid, id, side) {
    return this.own.all(pid).some((f) => f.rift === id && f.side === side);
  }
  /** Someone lights the light where they stand. It burns exactly there: a person stood on that spot, so everyone can. */
  light(pid, world, pos) {
    const n = pos && this.near(world, pos, null);
    if (!n) return { ok: false, error: 'no_rift' };
    if (pos.mode && pos.mode !== 'walk') return { ok: false, error: 'on_foot' };
    const p = this.worlds.get(world).places.find((x) => x.id === this.place(n.id, n.side)),
      t = this.now(),
      first = this.put.run(n.id, n.side, pid, p.name, pos.lat, pos.lon, pos.bearing % 360, t).changes > 0;
    this.found.run(pid, n.id, n.side, t);
    this.check();
    return {
      ok: true,
      id: n.id,
      side: n.side,
      first,
      open: !!this.list.find((r) => r.id === n.id)?.open,
      both: this.has(pid, n.id, 1 - n.side)
    };
  }
  /** The name next to a light: only if the person wants it, and only until they change their mind. */
  name(pid, id, on) {
    const ok = this.sign.run(on ? 1 : 0, id, pid).changes > 0;
    if (ok) this.check();
    return { ok };
  }
  /** Where a passage leads for someone who stands at one end of it, or null. */
  through(world, pos, id, to) {
    const r = this.list.find((x) => x.id === id);
    if (!r?.open || r.gone || !pos) return null;
    const i = r.sides.findIndex((s) => s.world === world),
      o = r.sides[1 - i];
    if (i < 0 || o.world !== to) return null;
    const a = r.sides[i].light,
      b = o.light;
    return distance(pos.lat, pos.lon, a.lat, a.lon) <= REACH ? { id: 'passage', name: b.place, ...exitOf(b) } : null;
  }
  /** For the passport: which sides this person found. */
  of(pid) {
    return this.own.all(pid).map((f) => ({ id: f.rift, side: f.side, at: f.at, first: !!f.first, named: !!f.named }));
  }
}
