// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// Web3D.World SDK. Runs inside the creator's world and talks to the travel window through a MessagePort only.
// If Web3D.World is down or the world runs on its own, nothing happens here: connect() then never resolves,
// and the world keeps playing unchanged.
import { bearingOf, dirOf, distance, toGeo, toLocal } from './geo.js';
import { Clock, sharedRandom } from './clock.js';
import { Menu } from './menu.js';
import { Pad } from './pad.js';
import { Thing } from './thing.js';
export { bearingOf, dirOf, distance, toGeo, toLocal };

/** Only worlds we host carry this block. All others get the same details from the travel window. */
export const config = () => JSON.parse(document.getElementById('web3d-config')?.textContent ?? 'null');
/** Whom to listen to: the site this file was loaded from. If you ship your own copy of the SDK, it is https://web3d.world. */
const HOME = (() => {
  try {
    const o = new URL(import.meta.url).origin;
    return o.startsWith('http') && o !== location.origin ? o : 'https://web3d.world';
  } catch {
    return 'https://web3d.world';
  }
})();

/** The arrival point is also in the address, for worlds that need it while loading: #web3d=lat,lon,bearing */
export function arrivalFromUrl() {
  const v = /^#web3d=([-\d.]+),([-\d.]+),([\d.]+)$/.exec(location.hash)?.slice(1).map(Number);
  return v && v.every(Number.isFinite) ? { lat: v[0], lon: v[1], bearing: v[2] } : null;
}

/** Waits for the travel window and returns the link with passport and arrival point. */
export function connect({ shell = null } = {}) {
  const own = config(),
    from = shell ?? own?.shell ?? HOME;
  if (window.parent === window) return new Promise(() => {});
  return new Promise((resolve) => {
    addEventListener('message', function hear(e) {
      if (e.origin !== from || e.source !== window.parent || e.data?.type !== 'web3d:connect' || !e.ports[0]) return;
      const cfg = own ?? { ...e.data.world, shell: from };
      if (!cfg.frame) return;
      removeEventListener('message', hear);
      resolve(new Link(cfg, e.ports[0], e.data));
    });
    window.parent.postMessage({ type: 'web3d:hello', id: own?.id }, from);
  });
}

class Link {
  constructor(cfg, port, { arrival, pass, top = 0, vr = false, look = null }) {
    this.look = look; // how menus look over your world: { material, shape, font, colors }, see look.js
    this.vr = vr; // the person comes from another world in VR and wants to carry on in VR, see vr.js
    this.top = top;
    document.documentElement.style.setProperty('--web3d-top', top + 'px'); // the Web3D.World display floats over this much of the top; move your own top controls below it
    this.setCorner(0, 0);
    this.cfg = cfg;
    this.frame = cfg.frame;
    this.port = port;
    this.arrival = arrival;
    this.pass = pass;
    this.peers = [];
    this.moment = { hour: null, month: null }; // hour 0–24 and month 1–12 as turned in the ring menu, null means as your world is built
    this.waiting = new Map();
    this.n = 0;
    this.handlers = {};
    this.lastPose = 0;
    this.clock = new Clock();
    this.room = null;
    this.things = new Map();
    this.plays = new Map();
    this.rides = new Map();
    this.sat = null;
    this.waved = 0;
    this.online = true;
    this.inRoom = new Promise((r) => {
      this.entered = r;
    });
    port.onmessage = (e) => this.hear(e.data);
    this.pad = new Pad(this); // the visitor's phone as a controller, see pad.js
    this.menu = new Menu(this); // your own buttons in our round menu, see menu.js
  }
  /** Our ring menu covers this much of the bottom right corner, in pixels, 0 while there is none. Also in CSS as --web3d-corner-w and --web3d-corner-h: keep your own buttons out of it. */
  setCorner(w, h) {
    this.corner = { w, h };
    const s = document.documentElement.style;
    s.setProperty('--web3d-corner-w', w + 'px');
    s.setProperty('--web3d-corner-h', h + 'px');
  }
  /** Is the visitor waving right now? The button for it is in our bar. For worlds that draw the visitor themselves, with self: true the SDK does it. */
  get waving() {
    return performance.now() < this.waved;
  }
  /** Three ways to share a world. All three work once "await link.inRoom" has resolved.
   *  1. Clock: time() is the same second for everyone in the room, random(name, i) the same number. Compute trams, lights and
   *     weather as a function of them instead of adding up frames, and they run alike everywhere at no server cost. */
  time() {
    return this.room && this.clock.ready ? (this.clock.now() - this.room.since) / 1000 : null;
  }
  random(name, i = 0) {
    return this.room ? sharedRandom(this.room.seed, name, i) : null;
  }
  /** 2. Things: a value everyone sees. set() overwrites, update() reads and writes without losing others' changes. mine: vanishes with its person.
   *     Without more it lasts as long as someone is there, plus a minute. keep: stays for good and is the same in every room of your world, 64 names per world. */
  shared(name, start = null, { mine = false, keep = false } = {}) {
    let s = this.things.get(name);
    if (s) return s;
    const link = this,
      fns = new Set();
    s = {
      ver: 0,
      value: start,
      start,
      on(fn) {
        fns.add(fn);
        fn(s.value);
        return () => fns.delete(fn);
      },
      take(ver, value) {
        if (ver && ver <= s.ver) return;
        s.ver = ver;
        s.value = value ?? start;
        for (const f of fns) f(s.value);
      },
      set: (value) => link.ask('share', { name, value, mine, keep }),
      async update(fn) {
        for (let i = 0; i < 8; i++) {
          const r = await link.ask('share', {
            name,
            value: fn(structuredClone(s.value)),
            base: s.live ?? 0,
            mine,
            keep
          });
          if (r.error !== 'changed') return r;
          s.live = r.ver;
          if (r.ver) s.take(r.ver, r.value);
        }
        return { ok: false, error: 'busy' };
      }
    };
    this.things.set(name, s);
    const now = this.room?.shared.get(name);
    if (now) {
      s.live = now[0];
      s.take(...now);
    }
    return s;
  }
  /** 3. Games: the rules run on the server. state comes from there, act() only asks for a move. */
  game(id) {
    let g = this.plays.get(id);
    if (g) return g;
    const link = this,
      fns = new Set();
    g = {
      state: this.room?.games[id] ?? null,
      on(fn) {
        fns.add(fn);
        fn(g.state);
        return () => fns.delete(fn);
      },
      take(s) {
        g.state = s;
        for (const f of fns) f(s);
      },
      act: (act, data) => link.ask('play', { id, act, data })
    };
    this.plays.set(id, g);
    return g;
  }
  /** 4. Vehicles and other things people use together: cars, boats, benches, lifts, doors. See thing.js.
   *     const taxi = link.thing('taxi-1', { type: 'car', at: link.spot(x, y, z, dx, dz), size: [1.8, 1.5, 4.4], seats: [{ drives: true }, {}, {}] }) */
  thing(id, what) {
    const key = this.cfg.id + '/' + id;
    let t = this.rides.get(key);
    if (!t) this.rides.set(key, (t = new Thing(this, this.cfg.id, id)));
    if (what) t.declare(what);
    return t;
  }
  /** 5. Anything to do at a place: the phone as a controller shows a button for it within reach. See action.js. */
  action(id, what) {
    return this.pad.actions.add(id, what);
  }
  /** What is true in your world right now, such as { rain: true }, { sun: true }, { cold: true } or { dark: true }. Things that visitors own for such a moment then come out by themselves.
   *  Take it from the shared clock. createHands() reports what you give it in now(), so you only need this without it. */
  suits(words) {
    this.port.postMessage({
      type: 'suits',
      words: Object.fromEntries(
        Object.entries(words ?? {})
          .filter(([k, v]) => v === true && /^[a-z][a-z0-9-]{0,31}$/.test(k))
          .slice(0, 12)
      )
    });
  }
  /** Everything on the move around here, including what people drive in other versions of this place. thing.foreign says which. */
  movers() {
    return [...this.rides.values()];
  }
  /** A place in the world's own units as real coordinates. */
  spot(x, y, z, dx, dz) {
    const [lat, lon] = toGeo(this.frame, x, z);
    return { lat, lon, h: y * (this.frame.unit ?? 1), bearing: bearingOf(this.frame, dx, dz, x, z) };
  }
  takeRide(v) {
    const key = v.world + '/' + v.id;
    let t = this.rides.get(key);
    if (!t) this.rides.set(key, (t = new Thing(this, v.world, v.id)));
    t.take(v);
    if (t.foreign && !t.by.some(Boolean)) {
      this.rides.delete(key);
      t.gone = true;
    }
    return t;
  }
  enter(m) {
    this.clock.reset();
    this.room = {
      id: m.id,
      you: m.you,
      seed: m.seed,
      since: m.since,
      shared: new Map(m.shared.map(([k, ver, v]) => [k, [ver, v]])),
      games: m.games
    };
    for (const [k, s] of this.things) {
      const now = this.room.shared.get(k);
      s.ver = 0;
      s.live = now?.[0] ?? 0;
      s.take(...(now ?? [0, null]));
    }
    for (const [k, g] of this.plays) g.take(m.games[k] ?? null);
    const known = new Set((m.rides ?? []).map((v) => v.world + '/' + v.id));
    for (const [k, t] of this.rides) if (!known.has(k)) t.foreign ? (this.rides.delete(k), (t.gone = true)) : t.reset();
    for (const v of m.rides ?? []) this.takeRide(v);
    // The server may still hold a seat from before a reload. Without this the person would sit somewhere the world knows nothing about.
    if (!this.sat && (m.rides ?? []).some((v) => v.by.includes(m.you))) this.ask('rise');
    for (const t of this.rides.values()) if (t.what_) t.declare(t.what_);
    this.sync();
    clearInterval(this.syncing);
    this.syncing = setInterval(() => this.sync(), 15000);
  }
  /** Takes the seat that the server kept for this person. Your world sees the same as after thing.enter(): thing.seat is no longer null. */
  async board({ id, seat }) {
    let r;
    for (let i = 0; i < 12; i++) {
      r = await this.thing(id).enter(seat);
      if (r.ok || !['not_there', 'timeout', 'offline'].includes(r.error)) break;
      await new Promise((ok) => setTimeout(ok, 250));
    }
    this.port.postMessage({ type: 'seated', ok: r.ok, error: r.error });
  }
  async sync() {
    for (let i = 0; i < 25 && (i < 5 || this.clock.error > 6); i++) {
      const t = this.clock.local(),
        r = await this.ask('clock');
      if (r.now) this.clock.sample(t, this.clock.local(), r.now);
      if (this.clock.ready) this.entered(this.room);
      await new Promise((ok) => setTimeout(ok, 120));
    }
  }
  on(name, fn) {
    (this.handlers[name] ??= new Set()).add(fn);
    this.port.postMessage({ type: 'uses', name });
    return this;
  } // the automatic test reads 'uses'
  off(name, fn) {
    this.handlers[name]?.delete(fn);
    return this;
  }
  hear(m) {
    if (m.type === 'result') {
      this.waiting.get(m.n)?.(m.value);
      this.waiting.delete(m.n);
      return;
    }
    if (m.type === 'pad') {
      this.pad.take(m);
      return;
    }
    if (m.type === 'menu') {
      this.menu.take(m);
      return;
    }
    if (m.type === 'offer') this.pad.actions.offer = m.id ? { world: m.world, id: m.id } : null; // someone next door would take you along
    if (m.type === 'pass') this.pass = m.pass;
    if (m.type === 'waved') this.waved = performance.now() + 2600; // as long as the others see it, see cast.js
    if (m.type === 'first') {
      this.first ??= this.pad.hear((what, id) => {
        if (what === 'down' && id === 'thing') this.port.postMessage({ type: 'quick' });
      });
      this.pad.add(m.label ? [{ id: 'thing', label: m.label }] : [], 'thing');
    } // what suits best right now, as a button on the visitor's phone
    if (m.type === 'corner') this.setCorner(m.w, m.h);
    if (m.type === 'peers') this.peers = m.peers;
    if (m.type === 'thing' && this.room) this.takeRide(m);
    if (m.type === 'rides' && this.room)
      for (const p of m.list) for (const t of this.rides.values()) if (t.no === p.no) t.move(p);
    if (m.type === 'held') this.rides.get(this.cfg.id + '/' + m.id)?.hold(m);
    if (m.type === 'seat') this.inRoom.then(() => this.board(m)); // came from a neighbouring version of this place to ride along
    if (m.type === 'passages') this.passages = m.list;
    if (m.type === 'rift') this.rift = m.at; // what visitors left between worlds, drawn by createPresence()
    if (m.type === 'offline' || m.type === 'online') this.online = m.type === 'online';
    if (m.type === 'moment') this.moment = { hour: m.hour, month: m.month }; // light and season; whether for everyone or for this traveller only is up to "moment" in your description. time() stays the shared clock
    if (m.type === 'room') this.enter(m);
    if (m.type === 'set' && this.room) {
      m.value === null ? this.room.shared.delete(m.name) : this.room.shared.set(m.name, [m.ver, m.value]);
      const s = this.things.get(m.name);
      if (s && m.ver > s.ver) {
        s.live = m.value === null ? 0 : m.ver;
        s.take(m.ver, m.value);
      }
    }
    if (m.type === 'game' && this.room) {
      this.room.games[m.id] = m.state;
      this.plays.get(m.id)?.take(m.state);
    }
    for (const fn of this.handlers[m.type] ?? []) fn(m);
  }
  ask(type, body = {}) {
    const n = ++this.n;
    return new Promise((r) => {
      this.waiting.set(n, r);
      this.port.postMessage({ type, n, ...body });
      setTimeout(() => {
        if (this.waiting.delete(n)) r({ ok: false, error: 'timeout' });
      }, 10000);
    });
  }
  /** The world has loaded and the traveller stands in place. */
  // When switching on the spot, 'place' follows with { lat, lon, bearing }: move the traveller there, because they have walked on in the meantime.
  ready() {
    this.port.postMessage({ type: 'ready' });
  }
  /** The world cannot run on this device. */
  fail(reason) {
    this.port.postMessage({ type: 'fail', reason: String(reason).slice(0, 200) });
  }
  progress(text, value) {
    this.port.postMessage({ type: 'progress', text: String(text).slice(0, 120), value });
  }
  /** Up to ten times a second: where the traveller stands, in the world's own units. dir is the view vector. */
  pose(x, y, z, dx, dz, mode = 'walk') {
    const now = performance.now();
    this.at = { x, y, z, dx, dz };
    if (now - this.lastPose < 100) return;
    this.lastPose = now;
    const [lat, lon] = toGeo(this.frame, x, z);
    this.port.postMessage({
      type: 'pose',
      lat,
      lon,
      h: y * (this.frame.unit ?? 1),
      bearing: bearingOf(this.frame, dx, dz, x, z),
      mode
    });
  }
  /** Propose a credit. key is unique per occasion: the same occasion never pays twice. */
  credit(key, amount, reason) {
    return this.ask('credit', { key, amount, reason });
  }
  spend(key, amount, reason) {
    return this.ask('spend', { key, amount, reason });
  }
  energy(delta) {
    return this.ask('energy', { delta });
  }
  /** Figures that this world offers its visitors, from "figures" in web3d.json: [{ key, name, leaves, worn }]. Only approved ones, so the list is empty while you test locally. */
  async figures() {
    return (await this.ask('figures')).list ?? [];
  }
  /** Shows the visitor one of these figures, for example when they click a mannequin. Web3D.World opens a window with a preview, and the visitor decides there. */
  offer(key) {
    this.port.postMessage({ type: 'offer', key: String(key).slice(0, 41) });
  }
  /** The traveller walked through the portal. Without a destination the chooser opens. */
  portal(to = null) {
    this.port.postMessage({ type: 'portal', to });
  }
  /** The traveller walked through a passage between two worlds. createPresence() notices this for you. */
  passage(id) {
    this.port.postMessage({ type: 'passage', id });
  }
  /** Where your portal stands and which way it faces. createPresence() reports this for you; call it if you draw your own portal. */
  portalSpot(x, z, dx, dz) {
    const [lat, lon] = toGeo(this.frame, x, z);
    this.port.postMessage({ type: 'spot', lat, lon, bearing: bearingOf(this.frame, dx, dz, x, z) });
  }
  local(lat, lon) {
    return toLocal(this.frame, lat, lon);
  }
}
