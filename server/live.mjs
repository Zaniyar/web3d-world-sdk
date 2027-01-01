// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// Connections and rooms: checks who is there, puts people into a room and passes messages on. Everything shared lives in room.mjs.
import crypto from 'node:crypto';
import { WebSocketServer } from 'ws';
import { covers, isWide, SPAN } from '../sdk/area.js';
import { distance, heading } from '../sdk/geo.js';
import { MODES } from '../sdk/wire.js';
import { Best } from './best.mjs';
import { Friends } from './friends.mjs';
import { Kept } from './kept.mjs';
import { createPads } from './pad.mjs';
import { Passages } from './passages.mjs';
import { LIMITS, Room } from './room.mjs';
import { ticket } from './voice.mjs';
import hunt from './games/hunt.mjs';
import race from './games/race.mjs';
import tag from './games/tag.mjs';

// Seconds of silence: ask, tell the others the connection is gone, give up. Someone only looking at the globe is asked less often.
const SILENT = { ask: 1.5, lost: 4, end: 12, idle: 8, idleEnd: 20 };
const TICK = 100,
  GLOBE = 1000,
  PER_SECOND = 40,
  BURST = 80;
// The lobby is the square on the home page of web3d.world: a room like any other, only without a journey. Watching needs no passport, walking does.
// Its metres are stored as tiny degrees around the origin, so that proximity, voice and sending stay the same. '@' never occurs in the id of a world.
const HALL = '@hall',
  STYLES = 4,
  METRE = 1 / 111320,
  WIDE = 24 * METRE,
  SOUTH = 29 * METRE,
  NORTH = 17 * METRE;
// A world larger than a metropolitan region, such as a whole country. Who stands in a city there shares the room with the worlds of that city. EDGE: degrees somebody may step out of it before they change rooms again.
const EDGE = 0.02,
  CHANGE = 3000;
// Guests of an invitation may take a few places more than a room normally has, otherwise a full room would tear friends apart.
const SPARE = 5;
// A phone often cuts the connection while somebody sends the link in another app. Until they are back, guests come to where they were standing.
const AWAY = 10 * 60000;
const num = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
/** Worlds whose areas overlap share their rooms: people standing in two different New Yorks meet each other. */
export function regions(worlds) {
  const of = new Map(),
    hit = (a, b) => a.south < b.north && b.south < a.north && a.west < b.east && b.west < a.east;
  // An area never grows beyond a metropolitan region. Otherwise many overlapping worlds could chain a whole country into one room.
  const sum = (ids) =>
      ids
        .map((id) => worlds.get(id).bounds)
        .reduce((a, b) => ({
          south: Math.min(a.south, b.south),
          north: Math.max(a.north, b.north),
          west: Math.min(a.west, b.west),
          east: Math.max(a.east, b.east)
        })),
    fits = (b) => !isWide(b);
  const size = (b) => (b.north - b.south) * (b.east - b.west),
    most = (a, b) =>
      size({
        south: Math.max(a.south, b.south),
        north: Math.min(a.north, b.north),
        west: Math.max(a.west, b.west),
        east: Math.min(a.east, b.east)
      }) >
      Math.min(size(a), size(b)) / 2;
  const members = (r) => [...of].filter(([, v]) => v === r).map(([k]) => k);
  for (const w of worlds.values())
    if (isWide(w.bounds)) {
      // two versions of the same country belong together, a country and a city do not
      const o = [...of.keys()].find(
        (id) => hit(w.bounds, worlds.get(id).bounds) && most(w.bounds, worlds.get(id).bounds)
      );
      of.set(w.id, o ? of.get(o) : w.id);
    }
  for (const w of worlds.values()) {
    if (isWide(w.bounds)) continue;
    const near = [
      ...new Set(
        [...of.keys()]
          .filter((id) => !isWide(worlds.get(id).bounds) && hit(w.bounds, worlds.get(id).bounds))
          .map((id) => of.get(id))
      )
    ];
    let r = null;
    of.set(w.id, w.id);
    for (const x of near) {
      const mine = r ?? w.id;
      if (mine === x || !fits(sum([...members(mine), ...members(x)]))) continue;
      for (const k of members(mine)) of.set(k, x);
      r = x;
      if (mine !== w.id) for (const k of members(x)) of.set(k, (r = mine));
    }
  }
  return of;
}

export function createLive({
  server,
  passports,
  worlds,
  origin,
  rules = {},
  now = Date.now,
  people = LIMITS.people,
  voice = null,
  rifts = [],
  ended = () => [],
  past = () => [],
  dressed = () => null,
  outside = () => null,
  reported = () => {},
  inviting = () => false,
  edition = ''
}) {
  let region = regions(worlds),
    cities = null;
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 }),
    all = new Set(),
    byPass = new Map(),
    rooms = new Map(),
    stats = { in: 0, out: 0 };
  const db = passports.db;
  db.exec(
    'CREATE TABLE IF NOT EXISTS room(id TEXT PRIMARY KEY, data TEXT NOT NULL); CREATE TABLE IF NOT EXISTS block(pass TEXT NOT NULL REFERENCES pass(id) ON DELETE CASCADE, other TEXT NOT NULL REFERENCES pass(id) ON DELETE CASCADE, name TEXT NOT NULL, PRIMARY KEY(pass, other)); CREATE TABLE IF NOT EXISTS report(n INTEGER PRIMARY KEY, pass TEXT REFERENCES pass(id) ON DELETE SET NULL, other TEXT REFERENCES pass(id) ON DELETE CASCADE, world TEXT NOT NULL, reason TEXT NOT NULL, at INTEGER NOT NULL)'
  );
  const kept = new Kept(db, now, (world, m) => {
    for (const r of rooms.values()) r.cast(world, m);
  });
  const best = new Best(db, now);
  // In a wide world people change rooms on the way. Clock and random numbers stay the same everywhere in it, otherwise trams would jump.
  db.exec('CREATE TABLE IF NOT EXISTS epoch(world TEXT PRIMARY KEY, since INTEGER NOT NULL, seed INTEGER NOT NULL)');
  const epoch = (world) => {
    if (!isWide(worlds.get(world)?.bounds)) return null;
    const e = db.prepare('SELECT since, seed FROM epoch WHERE world=?').get(world);
    if (
      e &&
      (now() - e.since < 3600000 ||
        [...rooms.values()].some((r) => [...r.seats.values()].some((s) => s.world === world)))
    )
      return { since: e.since, seed: e.seed };
    const fresh = { since: now(), seed: crypto.randomInt(2 ** 31) };
    db.prepare('INSERT OR REPLACE INTO epoch VALUES(?,?,?)').run(world, fresh.since, fresh.seed);
    return fresh; // nobody there: it starts anew, as rooms do
  };
  const friends = (passports.friends = new Friends(db, now));
  const passages = (passports.passages = new Passages({
    db,
    now,
    worlds,
    rifts,
    tell: (list) => {
      for (const c of all) send(c, { t: 'passages', list });
    }
  }));
  const put = db.prepare('INSERT INTO room VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data'),
    cut = db.prepare('DELETE FROM room WHERE id=?');
  // If you block someone, you no longer see or hear them, nor they you. This holds in every world.
  const blocks = new Set(
      db
        .prepare('SELECT pass, other FROM block')
        .all()
        .map((b) => b.pass + '|' + b.other)
    ),
    blocked = (a, b) => blocks.has(a + '|' + b) || blocks.has(b + '|' + a);
  const award = (pid, world, key, amount, reason) => passports.award(pid, world, key, amount, reason);
  const inside = (id, lat, lon) => {
    const b = worlds.get(id)?.bounds;
    return !!b && lat >= b.south && lat <= b.north && lon >= b.west && lon <= b.east;
  };
  const make = (id, saved) => {
    const r = new Room({
      id,
      seed: crypto.randomInt(2 ** 31),
      now,
      worlds,
      rules: { race, tag, hunt, ...rules },
      award,
      blocked,
      inside,
      kept,
      best: (key) => best.of(key),
      epoch,
      saved
    });
    rooms.set(id, r);
    return r;
  };
  for (const r of db.prepare('SELECT * FROM room').all())
    try {
      make(r.id, JSON.parse(r.data));
    } catch {
      cut.run(r.id);
    }

  const pads = createPads();
  server.on('upgrade', (req, socket, head) => {
    if (!['/live', '/live?pad'].includes(req.url) || req.headers.origin !== origin) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    if (req.url === '/live?pad') return pads.upgrade(req, socket, head); // phones as controllers: a line of their own, so that input never waits behind anything else
    wss.handleUpgrade(req, socket, head, (ws) => welcome(ws));
  });
  // Whoever cannot keep up misses positions, but never a change of the shared state.
  const send = (c, m) => {
    if (c.ws.readyState !== 1) return;
    const bytes = m instanceof Uint8Array;
    if (bytes && c.ws.bufferedAmount > 65536) return;
    if (c.ws.bufferedAmount > 4194304) {
      c.ws.terminate();
      return;
    }
    const d = bytes || typeof m === 'string' ? m : JSON.stringify(m);
    stats.out += d.length;
    c.ws.send(d);
  };

  function welcome(ws) {
    const c = { ws, pid: null, heard: performance.now(), mute: false, budget: BURST, visit: null, room: null };
    all.add(c);
    if (edition) send(c, { t: 'edition', v: edition });
    send(c, globe());
    send(c, { t: 'passages', list: passages.list });
    tellNow(c, groups());
    const heard = () => {
      c.heard = performance.now();
      if (c.mute) {
        c.mute = false;
        c.room?.silent(c.pid, false);
      }
    };
    ws.on('pong', heard);
    ws.on('error', () => ws.terminate());
    ws.on('close', (code) => {
      /* a closed tab says goodbye with 1001, a lost connection does not */ all.delete(c);
      if (byPass.get(c.pid) === c) {
        byPass.delete(c.pid);
        if (c.room && c.pos && !c.hall && inviting(c.pid))
          lastSeen.set(c.pid, {
            visit: c.visit.id,
            world: c.visit.world,
            name: c.room.seats.get(c.pid)?.name ?? '',
            pos: c.pos,
            trail: c.trail,
            room: c.room,
            until: now() + AWAY
          });
        c.room?.away(c.pid, code === 1000 || code === 1001);
      } else if (c.guest) c.room?.leave(c.guest);
    });
    ws.on('message', (raw, binary) => {
      heard();
      stats.in += raw.length;
      if (--c.budget < 0) {
        ws.close(1008, 'too many messages');
        return;
      }
      let m;
      try {
        m = binary ? null : JSON.parse(raw);
      } catch {
        m = null;
      }
      if (!m || typeof m !== 'object') return;
      try {
        hear(c, m);
      } catch (e) {
        if (!e.code) console.error('live', e);
      }
    });
  }
  function hear(c, m) {
    if (m.t === 'clock') return send(c, { t: 'clock', n: m.n, now: now() });
    if (m.t === 'hi') {
      const pid = passports.auth(m.token);
      if (!pid) {
        send(c, { t: 'denied' });
        return;
      }
      const old = byPass.get(pid);
      if (old && old !== c) {
        send(old, { t: 'elsewhere' });
        old.room?.away(pid);
        old.pid = null;
        old.room = null;
        old.ws.close(4001, 'elsewhere');
      }
      c.pid = pid;
      byPass.set(pid, c);
      send(c, { t: 'ok' });
      c.ties = null;
      refresh(pid);
      tellFriends(c);
      tellNow(c, groups());
      return;
    }
    if (m.t === 'sign')
      return send(c, {
        t: 'answer',
        n: m.n,
        ...(c.pid ? passages.name(c.pid, String(m.id), m.on === true) : { ok: false, error: 'not_there' })
      }); // the name next to a light, from anywhere
    if (m.t === 'hall') {
      if (m.on === true) enter(c, num(m.style, 0, STYLES - 1) ? Math.floor(m.style) : 0);
      else if (c.hall) quit(c);
      return;
    }
    if (m.t === 'watch') {
      c.watch = m.on === true;
      c.folk = null;
      if (c.watch) tellFolk(c);
      return;
    } // the list of people is open
    if (!c.pid || !c.room) {
      if (m.n) send(c, { t: 'answer', n: m.n, ok: false, error: 'not_there' });
      return;
    }
    if (m.t === 'pos') {
      if (c.hall) {
        // on the square: only between its houses. off means back to watching
        if (m.visit === 'hall' && m.off === true) c.room.hide(c.pid);
        else if (m.visit === 'hall' && num(m.lat, -SOUTH, NORTH) && num(m.lon, -WIDE, WIDE) && num(m.bearing, 0, 360))
          c.room.pose(c.pid, { lat: m.lat, lon: m.lon, h: 0, bearing: m.bearing, mode: 'walk' });
        return;
      }
      const v = c.visit;
      if (
        m.visit !== v.id ||
        !num(m.lat, -90, 90) ||
        !num(m.lon, -180, 180) ||
        !num(m.h, -1000, 9000) ||
        !num(m.bearing, 0, 360)
      )
        return;
      if (!inside(v.world, m.lat, m.lon)) return;
      stood(
        c,
        c.room.pose(c.pid, {
          lat: m.lat,
          lon: m.lon,
          h: m.h,
          bearing: m.bearing,
          mode: m.mode !== 'ride' && MODES.includes(m.mode) ? m.mode : 'walk'
        })
      );
    } else if (m.t === 'drive') {
      if (!c.hall && m.visit === c.visit.id) stood(c, c.room.drive(c.pid, m));
    } else if (m.t === 'voice') {
      const on = c.room.voice(c.pid, m.on === true && !!voice);
      if (on)
        send(c, {
          t: 'answer',
          n: m.n,
          ok: true,
          room: c.room.id + '|' + c.room.seats.get(c.pid).id,
          url: voice.url,
          token: ticket(voice, 'web3d-' + c.room.id, c.room.seats.get(c.pid).id, now())
        });
      else send(c, { t: 'answer', n: m.n, ok: !m.on, error: m.on ? (voice ? 'quiet' : 'no_voice') : undefined });
    } else if (m.t === 'block') {
      // only someone who is around you right now; the client never learns the passport numbers of others
      const o = [...c.room.seats.values()].find((s) => s.id === m.id && s.pid !== c.pid);
      if (!o) return send(c, { t: 'answer', n: m.n, ok: false, error: 'gone' });
      db.prepare('INSERT OR REPLACE INTO block VALUES(?,?,?)').run(c.pid, o.pid, o.name);
      blocks.add(c.pid + '|' + o.pid);
      friends.end(c.pid, o.pid);
      tied(c.pid, o.pid);
      if (m.report) {
        const day = db.prepare('SELECT COUNT(*) AS n FROM report WHERE pass=? AND at>?').get(c.pid, now() - 864e5).n;
        if (day < 20)
          db.prepare('INSERT INTO report(pass,other,world,reason,at) VALUES(?,?,?,?,?)').run(
            c.pid,
            o.pid,
            c.visit.world,
            ['harass', 'hate', 'sexual', 'minor', 'other'].includes(m.report) ? m.report : 'other',
            now()
          );
        if (day < 20) reported(o.pid, m.report, c.pid);
      }
      send(c, { t: 'answer', n: m.n, ok: true });
    } else if (m.t === 'unblock') {
      const all = db.prepare('SELECT other FROM block WHERE pass=?').all(c.pid);
      for (const b of all) blocks.delete(c.pid + '|' + b.other);
      db.prepare('DELETE FROM block WHERE pass=?').run(c.pid);
      send(c, { t: 'answer', n: m.n, ok: true, count: all.length });
    } else if (m.t === 'wave') c.room.wave(c.pid);
    else if (m.t === 'out') {
      if (!c.hall && m.visit === c.visit.id && now() - (c.outAt ?? 0) >= 150) {
        c.outAt = now();
        c.room.out(c.pid, outside(c.pid, m.things));
      }
    } else if (m.t === 'jump' || m.t === 'duck' || m.t === 'bare' || m.t === 'moves' || m.t === 'slap') {
      const ok = c.hall ? m.visit === 'hall' : m.visit === c.visit.id,
        r = ok && c.room[m.t](c.pid, m);
      if (m.n) send(c, { t: 'answer', n: m.n, ...(r || { ok: false, error: 'not_there' }) });
    } else if (c.hall || m.visit !== c.visit.id) send(c, { t: 'answer', n: m.n, ok: false, error: 'not_there' });
    else if (m.t === 'share') send(c, { t: 'answer', n: m.n, ...c.room.share(c.pid, m) });
    else if (
      m.t === 'thing' ||
      m.t === 'sit' ||
      m.t === 'book' ||
      m.t === 'rise' ||
      m.t === 'state' ||
      m.t === 'moment'
    )
      send(c, { t: 'answer', n: m.n, ...c.room[m.t](c.pid, m) });
    else if (m.t === 'light') {
      const r =
        c.skip && passages.near(c.visit.world, c.pos ?? {})?.id === c.skip
          ? { ok: false, error: 'no_rift' }
          : passages.light(c.pid, c.visit.world, c.pos);
      send(c, { t: 'answer', n: m.n, ...r });
      if (r.ok) {
        c.rift = undefined;
        rift(c);
      }
    } else if (m.t === 'play') send(c, { t: 'answer', n: m.n, ...c.room.play(c.pid, m) });
  }
  /** According to the server someone stands here: used for the globe and for stamps at special places. */
  function stood(c, pos) {
    const w = worlds.get(c.visit?.world);
    if (!pos || !w) return;
    c.pos = pos;
    rift(c);
    if (isWide(w.bounds)) move(c, w.id, pos);
    if (pos.mode !== 'fly') {
      const p = c.trail.at(-1);
      if (!p || distance(p.lat, p.lon, pos.lat, pos.lon) >= 2) {
        c.trail.push({ lat: pos.lat, lon: pos.lon });
        if (c.trail.length > 14) c.trail.shift();
      }
    }
    for (const p of w.places)
      if (!c.found.has(p.id) && distance(pos.lat, pos.lon, p.lat, p.lon) <= p.radius) {
        c.found.add(p.id);
        const got = passports.discover(c.pid, w.id, p);
        if (got) send(c, { t: 'place', ...got });
      }
  }
  /** Tells someone that they stand at one side of a rift, and when they have left it. */
  function rift(c) {
    let n = passages.near(c.visit.world, c.pos, c.rift);
    if (n?.id === c.skip) n = null;
    const key = (x) => (x ? x.id + x.side : x);
    if (key(n) === key(c.rift)) return;
    c.rift = n;
    send(c, { t: 'rift', at: n && { ...n, mine: passages.has(c.pid, n.id, n.side) } });
  }
  /** Onto the square, or into another version of it. May arrive any number of times; the browser repeats it after an interruption. */
  function enter(c, style = 0) {
    if (c.visit && !c.hall) return;
    const key = c.pid ?? (c.guest ??= 'guest:' + crypto.randomUUID()),
      world = `${HALL}:${style}`;
    if (c.pid && c.guest) {
      c.room?.leave(c.guest);
      c.guest = null;
    }
    c.hall = { style };
    c.visit = { id: 'hall', world: HALL };
    if (c.room?.seats.get(key)?.here) return c.room.dress(key, world);
    const p = c.pid && passports.view(c.pid);
    c.room = seat({ pid: key }, HALL);
    c.room.join(key, {
      name: p?.name ?? '',
      hue: p?.hue ?? 0,
      figure: p?.figure ?? null,
      wears: c.pid && dressed(c.pid),
      world,
      eye: { lat: 0, lon: 0 },
      send: (m) => send(c, m)
    });
  }
  function quit(c) {
    c.room?.leave(c.pid ?? c.guest);
    c.room = c.visit = c.hall = c.guest = null;
  }
  /** The room this person would come into: already seated? Then you stay with the same people. Otherwise the fullest one with a free place. */
  function roomFor(pid, area) {
    for (const r of rooms.values()) if (r.area === undefined) r.area = r.id.slice(0, r.id.lastIndexOf('#'));
    return (
      [...rooms.values()].find((x) => x.area === area && (x.seats.has(pid) || x.rides.waits(pid))) ??
      [...rooms.values()].filter((x) => x.area === area && x.size < people).sort((a, b) => b.size - a.size)[0]
    );
  }
  /** The cities inside wide worlds: every area of ordinary worlds with its rectangles. */
  const inCity = (area, p, edge = 0) => {
    cities ??= [...worlds.values()]
      .filter((w) => w.bounds && !isWide(w.bounds))
      .map((w) => [region.get(w.id), w.bounds]);
    return (
      cities.find(
        ([a, b]) =>
          (area === null || a === area) &&
          p.lat >= b.south - edge &&
          p.lat <= b.north + edge &&
          p.lon >= b.west - edge &&
          p.lon <= b.east + edge
      )?.[0] ?? null
    );
  };
  /** Which area somebody belongs to. Only in a wide world does that depend on where they stand. was: the area they are in now. */
  const areaOf = (world, p = null, was = null) =>
    world === HALL
      ? HALL
      : !p || !isWide(worlds.get(world)?.bounds)
        ? region.get(world)
        : (was && inCity(was, p, EDGE)) || inCity(null, p) || region.get(world);
  /** On the way through a wide world: into the room of the city ahead, or out of it. Nobody is torn out of a vehicle or a game, and the vehicle next to them comes along. */
  function move(c, world, pos) {
    const t = now(),
      old = c.room,
      s = old?.seats.get(c.pid);
    if (!s || t - (c.movedAt ?? -1e9) < CHANGE) return;
    const area = areaOf(world, pos, old.area);
    if (area === old.area) return;
    c.movedAt = t;
    if (old.busy(c.pid)) return;
    const things = old.rides.beside(s),
      seen = [...s.seen.keys()];
    if (seen.length) send(c, { t: 'bye', ids: seen });
    const next = (c.room = seat(c, world, pos));
    next.rides.bring(things);
    join(c, c.pid, world);
    next.pose(c.pid, pos);
  }
  const join = (c, pid, world) => {
    const p = passports.view(pid);
    c.room.join(pid, {
      name: p.name,
      hue: p.hue,
      figure: p.figure,
      wears: dressed(pid),
      world,
      send: (m) => send(c, m)
    });
  };
  function seat(c, world, p = null) {
    const g = guests.get(c.pid),
      h = g && g.until > now() ? hostOf(g.host, c.pid) : null;
    guests.delete(c.pid);
    if (
      h &&
      h.world === world &&
      rooms.get(h.room.id) === h.room &&
      (h.room.seats.has(c.pid) || h.room.size < people + SPARE)
    ) {
      for (const x of rooms.values()) if (x !== h.room) x.leave(c.pid);
      return h.room;
    }
    const wide = isWide(worlds.get(world)?.bounds),
      back = wide && [...rooms.values()].find((x) => x.seats.get(c.pid)?.world === world && x !== c.room),
      area = back ? back.area : areaOf(world, p, c.room?.area);
    let r = roomFor(c.pid, area);
    if (!r) {
      let n = 1;
      while (rooms.has(`${area}#${n}`)) n++;
      r = make(`${area}#${n}`);
      r.area = area;
    }
    for (const x of rooms.values()) if (x !== r) x.leave(c.pid);
    return r;
  }
  /** After every journey and every change of name: name and world always come from the passport, never from the browser. */
  function refresh(pid) {
    for (const f of friends.of(pid).friends) {
      const o = byPass.get(f.other);
      if (o) o.ties = null;
    } // the name or colour may be new
    if (lastSeen.has(pid) && passports.visitOf(pid)?.id !== lastSeen.get(pid).visit) lastSeen.delete(pid); // travelled on or went home
    passages.check();
    const c = byPass.get(pid);
    if (!c) {
      const v = passports.visitOf(pid);
      if (!v) for (const r of rooms.values()) r.leave(pid);
      return;
    }
    const gone = passports.visitOf(pid);
    if (gone && !worlds.has(gone.world)) {
      passports.leave(pid, gone.id);
      send(c, { t: 'closed', world: gone.world });
    }
    const p = passports.view(pid),
      v = p.visit?.arrived && worlds.has(p.visit.world) ? p.visit : null;
    c.hue = p.hue;
    c.found = new Set(p.stamps.filter((s) => v && s.world === v.world && s.place).map((s) => s.place));
    if (!v && c.hall) {
      if (c.room?.seats.get(pid)?.here) c.room.rename(pid, p.name, p.hue, p.figure, dressed(pid));
      else enter(c, c.hall.style);
      return;
    }
    if (c.hall) quit(c);
    if (c.visit?.id === v?.id && c.room) {
      c.room.rename(pid, p.name, p.hue, p.figure, dressed(pid));
      return;
    }
    // Brought here by a passage is not the same as having found it: this side does not count during that visit.
    c.pos = null;
    c.trail = [];
    c.rift = undefined;
    c.skip = v && c.via?.world === v.world ? c.via.id : null;
    if (v) c.via = null;
    c.visit = v;
    if (!v) {
      c.room?.leave(pid);
      c.room = null;
      return;
    }
    const at =
      c.spot?.world === v.world ? c.spot : (worlds.get(v.world).arrivals.find((a) => a.id === p.visit.arrival) ?? null);
    c.spot = null;
    c.room = seat(c, v.world, at);
    join(c, pid, v.world);
  }
  function kick(pid) {
    lastSeen.delete(pid);
    passages.check();
    for (const r of rooms.values()) r.leave(pid);
    const c = byPass.get(pid);
    if (c) {
      byPass.delete(pid);
      c.pid = null;
      c.room = c.hall = null;
      c.ws.close(4000, 'gone');
    }
  }
  /** Worlds were added or removed. Anyone standing in a closed one is shown out. */
  function remap(closed = []) {
    region = regions(worlds);
    cities = null;
    passages.check();
    setImmediate(tidy);
    if (!closed.length) return;
    for (const c of all) {
      const v = c.pid && passports.visitOf(c.pid);
      if (!v || !closed.includes(v.world)) continue;
      passports.leave(c.pid, v.id);
      c.room?.leave(c.pid);
      c.room = null;
      c.visit = null;
      c.pos = null;
      send(c, { t: 'closed', world: v.world });
    }
  }
  /** Only roughly for the globe, to about one kilometre: enough for a point of light, too little to follow anyone. */
  function globe() {
    const dots = [],
      count = {};
    for (const c of byPass.values())
      if (c.pos) {
        count[c.visit.world] = (count[c.visit.world] || 0) + 1;
        if (dots.length < 500) dots.push([+c.pos.lat.toFixed(2), +c.pos.lon.toFixed(2), c.hue]);
      }
    return { t: 'globe', dots, count, online: byPass.size };
  }
  // ---- What is going on, for the globe, the list of worlds and the people list. Numbers and worlds only, never names or positions.
  /** One group per room, because people in one room can meet, whichever version of the place they are in. */
  function groups() {
    const out = [];
    let hall = [];
    for (const r of rooms.values()) {
      const seats = [...r.seats.values()].filter((s) => s.here && s.pos && !s.lostAt);
      if (!seats.length) continue;
      if (r.id.startsWith(HALL)) {
        hall = hall.concat(seats);
        continue;
      }
      out.push({ room: r, seats, game: r.news() });
    }
    return {
      list: out.sort((a, b) => b.seats.length - a.seats.length).slice(0, 80),
      hall,
      tied: new Set([...blocks].flatMap((k) => k.split('|')))
    };
  }
  const count = (g, seats) => {
    const worlds = {};
    let riding = 0;
    for (const s of seats) {
      worlds[s.world] = (worlds[s.world] || 0) + 1;
      if (s.pos.mode === 'ride' || s.pos.mode === 'car') riding++;
    }
    return { n: seats.length, worlds, riding, game: g.game };
  };
  /** Everybody is told about others only: not about themselves, and not about anyone they blocked or who blocked them. */
  function tellNow(c, all) {
    const tied = c.pid && all.tied.has(c.pid),
      me = c.pid ?? c.guest,
      own = (g) => !!c.pid && g.room === c.room,
      events = past(c.pid),
      say = (list, hall) => JSON.stringify({ t: 'now', groups: list, hall, past: events });
    let m;
    if (!tied && !all.list.some(own) && !all.hall.some((s) => s.pid === me))
      m =
        (all.plain ??= new Map()).get(events) ??
        all.plain
          .set(
            events,
            say(
              all.list.map((g) => count(g, g.seats)),
              all.hall.length
            )
          )
          .get(events); // the same for almost everybody
    else {
      const others = (seats) => seats.filter((s) => s.pid !== me && !(tied && blocked(c.pid, s.pid)));
      m = say(
        all.list
          .map((g) => [g, others(g.seats)])
          .filter(([, l]) => l.length)
          .map(([g, l]) => ({ ...count(g, l), ...(own(g) && { mine: true }) })),
        others(all.hall).length
      );
    }
    if (m !== c.told) send(c, (c.told = m));
  }
  /** Straight to the others: a point where one of them has just walked, a few metres away and looking at them. The traveller names only the world, never a person. */
  function beside(pid, world) {
    const w = worlds.get(world),
      crowded = (x) =>
        [...x.seats.values()].filter((s) => s.here && s.pos && s.pid !== pid && s.world === world).length;
    if (!w) return null;
    const r = isWide(w.bounds)
      ? [...rooms.values()]
          .filter((x) => x.area !== HALL && x.size < people && crowded(x))
          .sort((a, b) => crowded(b) - crowded(a))[0]
      : roomFor(pid, region.get(world));
    if (!r) return null;
    const all = [...r.seats.values()].filter(
        (s) => s.here && s.pos && !s.lostAt && s.pid !== pid && !blocked(pid, s.pid) && covers(w, s.pos.lat, s.pos.lon)
      ),
      own = all.filter((s) => s.world === world),
      at = (s) => s.pos;
    const crowd = (s) =>
        all.filter((o) => distance(at(s).lat, at(s).lon, at(o).lat, at(o).lon) < 40).length -
        (at(s).mode === 'fly' ? 100 : at(s).mode === 'ride' ? 0.5 : 0),
      s = (own.length ? own : all).sort((a, b) => crowd(b) - crowd(a))[0];
    if (!s) return null;
    const p = at(s),
      far = (q) => distance(p.lat, p.lon, q.lat, q.lon),
      fine = (q) => far(q) >= 4 && far(q) <= 30 && covers(w, q.lat, q.lon),
      spot =
        byPass.get(s.pid)?.trail?.findLast(fine) ??
        w.arrivals.filter((a) => far(a) <= 60).sort((a, b) => far(a) - far(b))[0] ??
        p;
    return landing(pid, world, {
      id: 'near',
      name: '',
      lat: spot.lat,
      lon: spot.lon,
      bearing: far(spot) < 0.5 ? p.bearing : heading(spot.lat, spot.lon, p.lat, p.lon)
    });
  }
  // ---- Friends, and finding people. What somebody allows is asked for every time, see FIND in friends.mjs.
  /** May this person see where the other one is, and go there? Being in the same room is checked separately. */
  const mayFind = (pid, other) => {
    if (pid === other || blocked(pid, other)) return false;
    const f = friends.find(other);
    return f === 'all' || (f === 'friends' && friends.are(pid, other));
  };
  /** Somebody in the same room, by the number everybody sees. */
  const someone = (pid, id) => {
    const c = byPass.get(pid),
      o = c?.room && [...c.room.seats.values()].find((s) => s.id === id && s.pid !== pid && s.here);
    return o && !o.pid.startsWith('guest:') && !blocked(pid, o.pid) ? o.pid : null;
  };
  /** Friends and requests have changed for these people. */
  function tied(...pids) {
    for (const p of pids) {
      const c = byPass.get(p);
      if (c) {
        c.ties = null;
        tellFriends(c);
        if (c.watch) tellFolk(c);
      }
    }
  }
  /** Your friends: who is here, and in which world. The place is rounded to about a kilometre, enough for the globe. Whoever does not want to be found looks as if they were not there. */
  function tellFriends(c) {
    if (!c.pid) return;
    const { friends: list, asks, sent } = (c.ties ??= friends.of(c.pid)),
      flat = ({ ref, name, hue }) => ({ ref, name, hue });
    const m = JSON.stringify({
      t: 'friends',
      find: friends.find(c.pid),
      sent: sent.map(flat),
      asks: asks.filter((f) => !blocked(c.pid, f.other)).map(flat),
      list: list.map((f) => {
        const here = byPass.get(f.other),
          o = here && mayFind(c.pid, f.other) ? here : null,
          p = o?.visit && !o.hall ? o.pos : null;
        return {
          ...flat(f),
          on: !!o,
          world: p ? o.visit.world : null,
          at: p ? [+p.lat.toFixed(2), +p.lon.toFixed(2)] : null
        };
      })
    });
    if (m !== c.toldFriends) send(c, (c.toldFriends = m));
  }
  /** Everybody in the room, however far away, for the list of people and its map. Only while that list is open. come: whether this person may go to them. */
  function tellFolk(c) {
    const me = c.pid && c.room?.seats.get(c.pid);
    if (!me) return;
    const list = [];
    c.ties ??= friends.of(c.pid);
    const refs = new Map(
      ['friends', 'sent', 'asks'].flatMap((k) =>
        c.ties[k].map((f) => [f.other, [f.ref, { friends: 'friend', sent: 'asked', asks: 'asks' }[k]]])
      )
    );
    for (const s of c.room.seats.values()) {
      if (s === me || !s.here || !s.pos || s.lostAt || blocked(c.pid, s.pid)) continue;
      const come = !c.hall && mayFind(c.pid, s.pid);
      if (!come && !me.seen?.has(s.id)) continue;
      const [ref, tie] = refs.get(s.pid) ?? [null, null];
      list.push({
        id: s.id,
        name: s.name,
        hue: s.hue,
        world: s.world,
        come,
        pass: !s.pid.startsWith('guest:'),
        ref,
        tie,
        ...(come && { lat: +s.pos.lat.toFixed(6), lon: +s.pos.lon.toFixed(6) })
      });
    }
    const m = JSON.stringify({ t: 'folk', list });
    if (m !== c.folk) send(c, (c.folk = m));
  }
  /** Teleport. In the world somebody already stands in, only the figure moves, in an instant. Everywhere else it is a journey: the answer then names the world. */
  function go(guest, host) {
    const h = hostOf(host, guest);
    if (!h || h.away || !mayFind(guest, host)) return { error: 'hidden' };
    const c = byPass.get(guest),
      s = c?.visit && !c.hall ? c.room?.seats.get(guest) : null,
      near = friends.are(guest, host);
    if (!s?.pos || c.visit.world !== h.world || (h.room !== c.room && h.room.area === c.room.area))
      return { world: h.world, name: h.name };
    if (c.room.busy(guest)) return { error: 'busy' };
    const at = follow(guest, host, h.world, h.room !== c.room, near ? 1.5 : 4);
    if (!at) return { error: 'hidden' };
    c.spot = null;
    c.movedAt = -1e9;
    c.room.lift(guest);
    return { at, name: h.name, ride: greet(guest, host, near) };
  }
  // ---- Invitations. The code knows only who invites; where that person is gets looked up here, when a guest sets out and again when they arrive.
  const lastSeen = new Map(); // only for people with an open invitation
  const guests = new Map(); // guest -> { host, until }: into the same room as the person who invited them
  /** The person who invites, if they are standing in a world right now and the two have not blocked each other. */
  function hostOf(pid, guest) {
    const c = byPass.get(pid),
      s = pid !== guest && c?.visit && !c.hall ? c.room?.seats.get(pid) : null;
    if (pid === guest || blocked(pid, guest)) return null;
    if (s?.here && s.pos && worlds.has(s.world))
      return { c, s, room: c.room, world: s.world, name: s.name, pos: s.pos, trail: c.trail };
    const l = lastSeen.get(pid);
    return l && l.until > now() && worlds.has(l.world) ? { ...l, away: true } : null;
  }
  const whereIs = (pid, guest) => {
    const h = hostOf(pid, guest);
    return h && { world: h.world, name: h.name };
  };
  /** A point right beside them: where they have just walked, so never inside a wall, and where nobody else is standing. Otherwise one step to their side. */
  function follow(guest, pid, world, arriving = false, near = 1.5) {
    const h = hostOf(pid, guest);
    if (!h || h.world !== world) return null;
    const w = worlds.get(world),
      p = h.pos,
      far = (q) => distance(p.lat, p.lon, q.lat, q.lon);
    const free = (q) =>
      covers(w, q.lat, q.lon) &&
      ![...h.room.seats.values()].some(
        (o) => o.pid !== guest && o.here && o.pos && distance(o.pos.lat, o.pos.lon, q.lat, q.lon) < 1
      );
    const step = (turn, m) => {
      const a = ((p.bearing + turn) * Math.PI) / 180;
      return {
        lat: p.lat + Math.cos(a) * m * METRE,
        lon: p.lon + (Math.sin(a) * m * METRE) / Math.cos((p.lat * Math.PI) / 180)
      };
    };
    const spot =
      h.trail.findLast((q) => far(q) >= near && far(q) <= near + 10.5 && free(q)) ??
      [
        step(90, near),
        step(270, near),
        step(0, near + 0.3),
        step(180, near + 0.3),
        step(45, near + 1),
        step(315, near + 1)
      ].find(free) ??
      p;
    if (arriving) guests.set(guest, { host: pid, until: now() + 60000 });
    return landing(guest, world, {
      id: 'near',
      name: '',
      lat: spot.lat,
      lon: spot.lon,
      bearing: far(spot) < 0.5 ? p.bearing : heading(spot.lat, spot.lon, p.lat, p.lon),
      ...(h.away && { away: true })
    });
  }
  /** The guest is in the room now: tells the person who invited them, and keeps a seat if they are sitting in something. */
  function greet(guest, pid, seat = true) {
    const h = hostOf(pid, guest),
      s = h?.room.seats.get(guest);
    if (!s || h.away || s.world !== h.world) return null;
    send(h.c, { t: 'guest', name: s.name });
    return seat ? h.room.rides.welcome(s, h.s) : null;
  }
  /** Remembers where somebody is about to arrive, so that in a wide world they come straight into the right room. */
  const landing = (pid, world, at) => {
    const c = byPass.get(pid);
    if (c && at) c.spot = { world, lat: at.lat, lon: at.lon };
    return at;
  };
  const tidy = () => {
      try {
        kept.tidy(ended());
        best.tidy();
        friends.tidy();
      } catch (e) {
        if (db.isOpen !== false) console.error('kept', e);
      }
    },
    hourly = setInterval(tidy, 3600000);
  const keep = () => {
    for (const r of rooms.values()) if (r.dirty) put.run(r.id, JSON.stringify(r.save()));
  };
  const tick = setInterval(() => {
    for (const c of all) c.budget = Math.min(BURST, c.budget + (PER_SECOND * TICK) / 1000);
    for (const r of rooms.values())
      try {
        r.tick();
      } catch (e) {
        console.error('room', r.id, e);
      }
  }, TICK);
  const slow = setInterval(() => {
    for (const [pid, l] of lastSeen) if (l.until <= now()) lastSeen.delete(pid);
    for (const [pid, g] of guests) if (g.until <= now()) guests.delete(pid);
    const g = globe(),
      small = { t: 'globe', dots: [], count: g.count, online: g.online };
    for (const c of all) send(c, c.room && !c.hall ? small : g);
    const here = groups();
    for (const c of all) {
      tellNow(c, here);
      tellFriends(c);
      if (c.watch) tellFolk(c);
    }
    keep();
    for (const r of rooms.values())
      if (r.area === HALL) {
        const s = [...r.seats.values()].filter((x) => x.here),
          here = s.filter((x) => x.pos).length;
        for (const x of s) x.send({ t: 'crowd', here, watching: s.length - here });
      }
    for (const r of rooms.values())
      if (!r.size && now() - r.emptyAt > 60000) {
        rooms.delete(r.id);
        cut.run(r.id);
      }
  }, GLOBE);
  const watch = setInterval(() => passages.check(), 15000); // a new rift appears, a world went away, a name was removed
  let beatAt = performance.now();
  const beat = setInterval(() => {
    const t = performance.now(),
      late = t - beatAt - 1000;
    beatAt = t;
    if (late > 500) for (const c of all) c.heard += late; // it was us who stood still, not they
    for (const c of all) {
      const gap = (t - c.heard) / 1000,
        there = !!c.room;
      if (gap > (there ? SILENT.end : SILENT.idleEnd)) {
        c.ws.terminate();
        continue;
      }
      if (gap > (there ? SILENT.ask : SILENT.idle)) c.ws.ping();
      if (there && c.pid && !c.mute && gap > SILENT.lost) {
        c.mute = true;
        c.room.silent(c.pid, true);
      }
    }
  }, 1000);
  /** Switching on the spot: the point must be where the server says this person is standing, and must exist in the new world. */
  function here(pid, world, p) {
    const c = byPass.get(pid),
      w = worlds.get(world);
    if (!w || !c?.pos || !num(p?.lat, -90, 90) || !num(p?.lon, -180, 180) || !num(p?.bearing, 0, 360)) return null;
    return covers(w, p.lat, p.lon) && distance(c.pos.lat, c.pos.lon, p.lat, p.lon) < 150
      ? landing(pid, world, { id: 'here', name: '', lat: p.lat, lon: p.lon, bearing: p.bearing })
      : null;
  }
  /** Through a passage: only from where it stands, and only to its other end. */
  function through(pid, world, id) {
    const c = byPass.get(pid);
    const at = c?.visit && !c.hall ? passages.through(c.visit.world, c.pos, id, world) : null;
    if (at) c.via = { world, id };
    return landing(pid, world, at);
  }
  /** The world someone is standing in right now. A visit alone is not enough: it stays open when a tab is closed or reloaded. */
  const standing = (pid) => {
    const c = byPass.get(pid);
    return c?.pos && c.visit ? c.visit.world : null;
  };
  /** Someone's avatar was approved, hidden or removed: their own open page asks for the passport again. */
  const told = (pids) => {
    for (const pid of pids) {
      const c = byPass.get(pid);
      if (c) send(c, { t: 'mine' });
    }
  };
  return {
    refresh,
    told,
    kick,
    standing,
    here,
    beside,
    whereIs,
    follow,
    greet,
    go,
    someone,
    mayFind,
    tied,
    friends,
    through,
    passages,
    remap,
    tidy,
    kept,
    rooms,
    pads,
    stats,
    count: () => globe().count,
    close() {
      clearInterval(tick);
      clearInterval(slow);
      clearInterval(beat);
      clearInterval(watch);
      clearInterval(hourly);
      pads.close();
      keep();
      for (const c of all) c.ws.terminate();
      wss.close();
    }
  };
}
