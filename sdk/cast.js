// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// Who and what to show around here, smoothed for every frame. scene.js draws it with the world's Three.js, overlay.js without any engine.
// People from other versions of this place come along, and so does what they drive. They are pictures only: nothing can bump into them,
// nothing is loaded from the other world, and the world decides with "visitors" how much of it appears.
import { covers } from './area.js';
import { dirOf } from './geo.js';
import { gaitAt, seatAt, sizeOf, STAR, strideOf } from './models.js';
import { outfit } from './figure.js';
import { brought, busyArm } from './hands.js';
import { idOf, readItem } from './item.js';
import { shelf } from './solid.js';
import { readLook } from './worn.js';
import { HIT, LAND, moveOf } from './moves.js';
import { Play } from './play.js';

/** all: people and neutral vehicles · people: people, with a small sign when they drive · own: only vehicles you give a model for · none: nobody from other worlds */
export const VISITORS = ['all', 'people', 'own', 'none'];
const PEOPLE = 40,
  RIDES = 12,
  NEAR = 1500,
  FADE = 0.45,
  DOTS = 3,
  FOLLOW = 180;
const turn = (a, b, k) => a + (((((b - a) % 360) + 540) % 360) - 180) * k,
  mix = (a, b, k) => a + (b - a) * k;
const calm = globalThis.matchMedia?.('(prefers-reduced-motion:reduce)');
export const ICON = {
  wave: 'M18 11V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2M14 10V4a2 2 0 0 0-2-2 2 2 0 0 0-2 2v2M10 10.5V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2v8M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15',
  off: 'M12 20h.01M8.5 16.429a5 5 0 0 1 7 0M5 12.859a10 10 0 0 1 5.17-2.69M19 12.859a10 10 0 0 0-2.007-1.523M2 8.82a15 15 0 0 1 4.177-2.643M22 8.82a15 15 0 0 0-11.288-3.764M2 2l20 20',
  car: 'M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2M9 17h6M9 17a2 2 0 1 1-4 0a2 2 0 1 1 4 0M19 17a2 2 0 1 1-4 0a2 2 0 1 1 4 0'
}; // Lucide "hand", "car" and "wifi-off", ISC licence

export class Cast {
  constructor(link, { ground, visitors = 'all', models = {}, self = false }) {
    if (!VISITORS.includes(visitors)) throw new Error(`visitors must be one of ${VISITORS.join(', ')}`);
    Object.assign(this, {
      link,
      ground,
      visitors,
      models,
      S: 1 / (link.frame.unit ?? 1),
      people: new Map(),
      rides: new Map(),
      passages: new Map(),
      asked: new Map(),
      rift: null,
      portal: null,
      gate: null,
      double: self,
      self: null
    });
    link.ground = ground;
    this.tags = document.createElement('div');
    this.tags.style.cssText = 'position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:40';
    document.body.append(this.tags);
    this.play = new Play(this);
    this.shapes = []; // games on foot: what to draw in this frame
    this.hooks = [
      ['passages', (m) => this.passed(m.list)],
      ['rift', (m) => this.torn(m.at)],
      ['peers', (m) => this.sync(m.peers)],
      [
        'offer',
        (m) => {
          this.offer = m.id ? m : null;
        }
      ],
      [
        'offline',
        () => {
          this.quiet = setTimeout(() => this.sync([]), 4000);
        }
      ],
      ['online', () => clearTimeout(this.quiet)],
      [
        'wave',
        (m) => {
          const q = this.people.get(m.id);
          if (q) q.wave = performance.now() + 2600;
        }
      ],
      [
        'jump',
        (m) => {
          const q = this.people.get(m.id);
          if (q) q.jumped = performance.now();
        }
      ],
      [
        'slap',
        (m) => {
          const t = performance.now(),
            a = this.people.get(m.id),
            b = this.people.get(m.to);
          if (a) a.slapped = t;
          if (b) b.hit = t + LAND;
        }
      ],
      [
        'talk',
        (m) => {
          const on = (this.talking = new Set(m.ids));
          for (const [id, q] of this.people) {
            q.talks = on.has(id);
            q.tag.style.boxShadow = on.has(id) ? '0 0 0 2px #8ff3e4, 0 0 16px #8ff3e4' : 'none';
          }
        }
      ]
    ];
    // Tapping a car next door that has a free seat asks to ride along, tapping a person asks what they wear. It only listens, so your own controls keep every event.
    this.down = (e) => {
      this.from = [e.clientX, e.clientY];
    };
    addEventListener('pointerdown', this.down, true);
    this.tap = (e) => {
      const r =
        this.offer &&
        [...this.rides.values()].find((r) => r.thing.world === this.offer.world && r.thing.id === this.offer.id);
      if (
        r?.at &&
        Math.hypot(e.clientX - r.at[0] * innerWidth, e.clientY - r.at[1] * innerHeight) <
          Math.max(48, (innerHeight * 1.6) / Math.max(1, r.far))
      )
        link.port.postMessage({ type: 'ride', world: this.offer.world, id: this.offer.id });
      else this.meet(e);
    };
    addEventListener('click', this.tap);
    this.hooks.push(['pass', () => this.dressMe()]);
    this.dressMe();
    for (const [n, f] of this.hooks) link.on(n, f);
    if (link.passages) this.passed(link.passages, true);
    if (link.rift) this.torn(link.rift);
    this.gates = link.cfg.games?.find((g) => g.id === 'race')?.gates ?? [];
    this.unrace = link.game('race').on((s) => {
      const me = s?.racers.find((r) => r.id === link.room?.you),
        n = !me || me.out || me.time !== null ? null : s.phase === 'count' ? 0 : s.phase === 'run' ? me.gate + 1 : null;
      if (n === this.gateNo) return;
      this.gateNo = n;
      this.gate?.tag.remove();
      this.gate = null;
      const c = this.gates[n];
      if (!c) return;
      const [x, z] = link.local(c.lat, c.lon);
      this.gate = {
        x,
        z,
        y: ground(x, z, 0),
        radius: c.radius,
        tag: this.tag(c.name, 'padding:3px 11px;background:rgba(93,255,192,.92);color:#04251a')
      };
    });
  }
  tag(text, css = 'padding:2px 9px;background:rgba(8,14,28,.72);color:#fff') {
    const t = document.createElement('span');
    t.textContent = text;
    /* a stranger's name: always as text, never as HTML */ t.style.cssText = `position:absolute;left:0;top:0;border-radius:99px;font:600 12px/1.5 system-ui;white-space:nowrap;display:none;${css}`;
    this.tags.append(t);
    return t;
  }
  /** Puts a tag at a point of the screen, 0 to 1 from the top left, or hides it. */
  put(tag, u, v) {
    if (u === null) {
      tag.style.display = 'none';
      return;
    }
    tag.style.display = 'block';
    tag.style.transform = `translate(${(u * innerWidth).toFixed(1)}px, ${(v * innerHeight).toFixed(1)}px) translate(-50%, -100%)`;
  }
  /** Someone you met has left the area of your world: figure and car fade, a dot at the edge of the screen says where they went. For three minutes, three people at most.
   *  aim(x, y, z) gives clip coordinates [x, y, w]; w is negative behind the camera. */
  dots(aim, me) {
    const now = performance.now(),
      S = this.S,
      gone = [...this.people.values()]
        .filter((q) => q.left && q.out > 0.5 && now - q.left < FOLLOW * 1000)
        .map((q) => [Math.hypot(q.x - me.x, q.z - me.z) / S, q])
        .sort((a, b) => a[0] - b[0])
        .slice(0, DOTS),
      show = new Set(gone.map((x) => x[1]));
    for (const q of this.people.values())
      if (q.dot && !show.has(q)) {
        q.dot.remove();
        q.dot = null;
      }
    for (const [d, q] of gone) {
      if (!q.dot) {
        const e = (q.dot = document.createElement('span')),
          b = document.createElement('i'),
          t = document.createElement('span');
        e.style.cssText =
          'position:absolute;left:0;top:0;display:flex;align-items:center;gap:7px;font:600 12px/1.5 system-ui;white-space:nowrap;color:#fff;text-shadow:0 0 6px #000,0 1px 2px #000;opacity:0;transition:opacity .6s';
        b.style.cssText = `width:10px;height:10px;border-radius:50%;background:hsl(${q.hue % 360} 85% 70%);box-shadow:0 0 0 3px hsl(${q.hue % 360} 85% 70% / .28),0 0 14px hsl(${q.hue % 360} 85% 70%)`;
        e.append(b, t);
        this.tags.append(e);
        requestAnimationFrame(() => {
          e.style.opacity = 1;
        });
      }
      const [x, y, w] = aim(q.x, q.y + 1.5 * S, q.z),
        front = w > 0,
        u = front ? x / w : Math.sign(x || 1) * 9,
        right = u > 0,
        text = `${q.name} · ${d < 1000 ? Math.round(d / 10) * 10 + ' m' : (d / 1000).toFixed(1) + ' km'}`,
        e = q.dot;
      if (e.lastChild.textContent !== text) e.lastChild.textContent = text;
      const px = Math.max(20, Math.min(innerWidth - 20, ((u + 1) / 2) * innerWidth)),
        py = Math.max(
          this.link.top + 24,
          Math.min(innerHeight * 0.72, front ? ((1 - y / w) / 2) * innerHeight : innerHeight / 2)
        );
      e.style.flexDirection = right ? 'row-reverse' : 'row';
      e.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px) translate(${right ? 'calc(-100% + 5px)' : '-5px'}, -50%)`; // the dot itself marks the direction, the name hangs on the inner side
    }
  }
  /** Where someone is on the screen, head and feet, for tapping them. aim: see dots(); far: how many metres away. The feet may well be below the edge. */
  stand(q, aim, far) {
    const S = this.S,
      [x, y, w] = aim(q.x, q.y + (q.sit ? 1.1 : 1.85) * S, q.z),
      [, v, w2] = aim(q.x, q.y, q.z);
    q.at = !(w > 0 && w2 > 0) || q.out > 0.5 ? null : [(x / w + 1) / 2, (1 - y / w) / 2, (1 - v / w2) / 2, far];
  }
  /** A tap on somebody. Only people who wear something there is a word about: otherwise the tap is entirely your world's.
   *  Dragging to look around, your own buttons and the middle of a game never count. */
  meet(e) {
    const from = this.from ?? [e.clientX, e.clientY],
      lock = !!document.pointerLockElement;
    if (
      e.defaultPrevented ||
      this.play.busy ||
      (!lock && Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 8) ||
      e.target?.closest?.('a,button,input,select,textarea,label,dialog,[role=button]')
    )
      return;
    const x = lock ? innerWidth / 2 : e.clientX,
      y = lock ? innerHeight / 2 : e.clientY;
    let best = null;
    for (const q of this.people.values()) {
      if (!q.tells || !q.at || q.at[3] > (lock ? 5 : 40)) continue;
      const [u, v, w, far] = q.at,
        top = v * innerHeight,
        foot = w * innerHeight,
        tall = foot - top,
        pad = Math.max(0, 24 - tall / 2);
      if (
        tall > 0 &&
        Math.abs(x - u * innerWidth) < Math.max(22, tall * 0.2) &&
        y > top - pad &&
        y < foot + pad &&
        (!best || far < best.at[3])
      )
        best = q;
    }
    if (best) this.link.port.postMessage({ type: 'person', id: best.id, x: x / innerWidth, y: y / innerHeight });
  }
  /** Seen through their own eyes the visitor has no head in the way. eye: { x, y, z } */
  inside(q, eye) {
    const { S } = this;
    return q.self && Math.hypot(eye.x - q.x, eye.z - q.z) < 0.5 * S && Math.abs(eye.y - q.y - S) < 1.2 * S;
  }
  /** Where a vehicle from next door is on the screen, for tapping it. */
  mark(r, u, v) {
    r.at = u === null ? null : [u, v];
  }
  /** Where the visitor sits, their own arm is often behind a roof or a seat: then a hand over them shows that they wave. */
  hail(q, screen) {
    const on = !!q.sit && q.out < 0.5 && performance.now() < q.wave;
    if (!on && !this.hand) return;
    if (!this.hand)
      this.sign(
        (this.hand = { tag: this.tag('', 'padding:3px 11px 3px 5px;background:rgba(8,14,28,.72);color:#fff') }),
        'wave',
        true
      );
    this.put(this.hand.tag, ...(on ? screen(q.x, q.y + 1.2 * this.S, q.z, 160 * this.S) : [null]));
  }
  /** A small sign behind the name: waving, car, or connection lost. */
  sign(q, icon, on) {
    q.signs ??= {};
    if (!!q.signs[icon] === on) return;
    if (!on) {
      q.signs[icon].remove();
      q.signs[icon] = null;
      return;
    }
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'),
      p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    for (const [k, v] of Object.entries({
      viewBox: '0 0 24 24',
      width: 15,
      height: 15,
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 1.6,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round'
    }))
      s.setAttribute(k, v);
    s.style.cssText = 'margin-left:6px;vertical-align:-3px';
    p.setAttribute('d', ICON[icon]);
    s.append(p);
    q.tag.append(s);
    q.signs[icon] = s;
  }

  sync(peers) {
    const { link, S } = this,
      seen = new Set();
    for (const p of peers) {
      const foreign = p.world !== link.cfg.id;
      if ((foreign && this.visitors === 'none') || seen.size >= PEOPLE) continue;
      seen.add(p.id);
      let q = this.people.get(p.id);
      const [tx, tz] = link.local(p.lat, p.lon);
      if (!q)
        this.people.set(
          p.id,
          (q = {
            id: p.id,
            x: tx,
            z: tz,
            y: null,
            bearing: p.bearing,
            phase: 0,
            walk: 0,
            pace: 0,
            wave: 0,
            tag: this.tag(p.name),
            name: p.name
          })
        );
      // From another world we know the height above its ground, not the absolute height.
      if (!!p.duck !== !!q.ducked) {
        if (p.duck) q.ducked = performance.now();
        else {
          q.ducked = 0;
          q.rose = performance.now();
        }
      }
      Object.assign(q, {
        hue: p.hue,
        figure: typeof p.figure === 'string' ? p.figure : null,
        body: q.body?.id === p.wears?.body?.id ? q.body : (p.wears?.body ?? null),
        on: p.wears ?? null,
        tells: Object.values(p.wears ?? {}).some((w) => w.by),
        lost: !!p.lost,
        bare: !!p.bare,
        mode: p.mode,
        foreign,
        tx,
        tz,
        ty: foreign ? this.ground(tx, tz, p.h * S) : p.h * S,
        turn: p.bearing
      });
      this.clothe(q);
      const away = foreign && !!link.cfg.bounds && !covers(link.cfg, p.lat, p.lon);
      if (!away) {
        q.met = true;
        q.left = 0;
      } else if (!q.left && q.met) q.left = performance.now();
      q.away = away;
      q.out ??= away ? 1 : 0;
      q.y ??= q.ty;
      if (q.name !== p.name) {
        q.signs = null;
        q.tag.textContent = q.name = p.name;
      }
    }
    for (const [id, q] of this.people)
      if (!seen.has(id)) {
        q.tag.remove();
        q.dot?.remove();
        this.people.delete(id);
      }
  }
  /** Puts together what someone wears. Things are described by data that the travel window fetches, each one only once. Until it is here they stand there without it. */
  clothe(q) {
    const on = q.on ?? {},
      looks = [],
      own = [];
    for (const [spot, w] of Object.entries(on)) {
      const id = idOf(w?.look);
      if (!id) {
        if (spot === 'head' || spot === 'top') looks.push(w?.look);
        continue;
      }
      const t = shelf.get(id);
      if (!t) {
        this.fetch(id);
        continue;
      }
      if (t.held) {
        if (spot === 'left' || spot === 'right') own.push({ held: t.held, side: spot });
      } else looks.push(t.look ?? w.look);
    }
    q.outfit = outfit(q.figure, q.hue, ...looks);
    q.own = own;
    q.hat = looks.find((l) => readLook(l)?.slot === 'head') ?? null;
    q.fits = looks.filter((l) => idOf(l));
  }
  /** The visitor's own things, for worlds that draw the visitor: link.own is { outfit, own, held }. outfit goes into dress() of figure.js, held is what is in the hands right now. */
  dressMe() {
    const p = this.link.pass,
      me = (this.link.own ??= { id: 'me', held: [], own: [] });
    if (!p) return;
    Object.assign(me, { figure: p.figure ?? null, hue: p.hue ?? 0, on: p.wears ?? null });
    this.clothe(me);
  }
  fetch(id) {
    const x = this.asked.get(id);
    if (x && (x === true || performance.now() < x)) return;
    this.asked.set(id, true);
    (this.want ??= new Set()).add(id);
    if (this.want.size > 1) return;
    queueMicrotask(async () => {
      const ids = [...this.want];
      this.want = null;
      for (let i = 0; i < ids.length; i += 60) {
        const part = ids.slice(i, i + 60),
          r = await this.link.ask('things', { ids: part });
        for (const k of part) {
          const t = readItem(r?.things?.[k]);
          if (t) {
            shelf.set(k, t);
            if (t.held) {
              t.held.parts = t.parts;
              t.held.id = k;
            }
          } else {
            const n = (this.tries ??= new Map()).get(k) ?? 0;
            this.tries.set(k, n + 1);
            this.asked.set(k, performance.now() + 900 * 2 ** n);
            if (n < 6)
              setTimeout(
                () => {
                  for (const q of this.people.values()) this.clothe(q);
                  this.dressMe();
                },
                1000 * 2 ** n
              );
          } /* on arrival the travel window may still be busy */
        }
      }
      for (const q of this.people.values()) this.clothe(q);
      this.dressMe();
    });
  }
  placePortal(x, z, dx, dz, y) {
    this.portal?.tag.remove();
    this.portal = {
      x,
      z,
      y,
      nx: dx,
      nz: dz,
      side: null,
      armed: false,
      tag: this.tag('Portal', 'padding:3px 11px;background:rgba(143,243,228,.94);color:#02211f')
    };
    this.link.portalSpot(x, z, dx, dz);
  }

  // ---- What visitors leave between worlds. Our server keeps it, the world itself has nothing to do with it. See passage.js.
  /** Lights and open passages in this world. early: they were here before the person came, so nothing lights up now. */
  passed(list, early = !this.told) {
    this.told = true;
    const { link, S } = this,
      now = performance.now(),
      seen = new Set();
    for (const v of list) {
      seen.add(v.id);
      let p = this.passages.get(v.id);
      const [x, z] = link.local(v.lat, v.lon),
        [nx, nz] = dirOf(link.frame, v.bearing, x, z);
      if (!p || Math.hypot(p.x - x, p.z - z) > 0.01 * S) {
        p?.tag.remove();
        this.passages.set(
          v.id,
          (p = {
            id: v.id,
            side: v.side,
            x,
            z,
            y: null,
            nx,
            nz,
            open: false,
            openAt: null,
            born: now,
            fresh: !early,
            was: null,
            armed: false,
            busy: false,
            tag: this.tag(
              '',
              'padding:5px 14px;background:rgba(6,18,28,.8);color:#eafffb;text-align:center;box-shadow:inset 0 0 0 1px rgba(143,243,228,.5)'
            )
          })
        );
      }
      if (v.open && !p.open) p.openAt = early ? 0 : now;
      if (!v.open) p.openAt = null;
      p.open = v.open;
      p.busy = !!v.busy;
      const text = v.title + '|' + v.note;
      if (p.text !== text) {
        p.text = text;
        p.title = v.title;
        const b = document.createElement('b'),
          n = document.createElement('span');
        b.textContent = v.title;
        n.textContent = v.note;
        b.style.cssText = 'display:block;font-weight:650';
        n.style.cssText = 'display:block;font-weight:500;font-size:11.5px;opacity:.82';
        p.tag.style.borderRadius = '14px';
        p.tag.replaceChildren(b, ...(v.note ? [n] : []));
      }
    }
    for (const [id, p] of this.passages)
      if (!seen.has(id)) {
        p.tag.remove();
        this.passages.delete(id);
      }
  }
  /** The person stands at one side of a rift: the crack opens in front of them. */
  torn(at) {
    if (at && this.rift?.id === at.id && this.rift.side === at.side) {
      Object.assign(this.rift, at);
      return;
    }
    const w = this.link.at;
    this.rift = null;
    if (!at || !w) return;
    const d = 2.4 * this.S,
      x = w.x + w.dx * d,
      z = w.z + w.dz * d;
    this.rift = { ...at, x, z, y: this.ground(x, z, w.y), nx: -w.dx, nz: -w.dz, born: performance.now() };
  }
  /** Everyone to draw: the others, and with opts.self the visitor, too. */
  get all() {
    return this.self ? [...this.people.values(), this.self] : [...this.people.values()];
  }
  /** The visitor in the eyes of the others: the same data as for them, but without delay, at the spot the world names. me.show === false: not now. */
  mirror(dt, me, now) {
    const { link, S } = this,
      { pass, own } = link;
    if (!this.double || !pass) {
      this.self = null;
      if (this.hand) this.put(this.hand.tag, null);
      return;
    }
    const id = link.room?.you ?? 0,
      w = link.at,
      y = Number.isFinite(me.y) ? me.y : this.ground(me.x, me.z, 0),
      dx = me.dx ?? w?.dx ?? 0,
      dz = me.dz ?? w?.dz ?? 1,
      l = Math.hypot(dx, dz) || 1;
    const q =
        this.self?.id === id
          ? this.self
          : (this.self = {
              id,
              self: true,
              x: me.x,
              y,
              z: me.z,
              phase: 0,
              walk: 0,
              pace: 0,
              wave: 0,
              show: 1,
              tells: false,
              foreign: false,
              lost: false
            }),
      body = pass.wears?.body ?? null,
      far = Math.hypot(me.x - q.x, me.z - q.z) / S,
      back = (me.x - q.x) * dx + (me.z - q.z) * dz < 0,
      sat = !!q.sit;
    if (me.show !== false) link.moves?.seen?.();
    Object.assign(q, {
      name: pass.name,
      hue: own.hue,
      figure: own.figure,
      on: own.on,
      outfit: own.outfit,
      hat: own.hat,
      fits: own.fits,
      body: q.body?.id === body?.id ? q.body : body,
      out: me.show === false ? 1 : 0,
      wave: link.waved ?? 0,
      talks: !!this.talking?.has(id),
      x: me.x,
      y,
      z: me.z,
      sit: null,
      move: { ...moveOf(link.moves?.me ?? {}, now), ...(Number.isFinite(me.up) && { up: me.up }) },
      held: [
        ...own.held,
        ...(link.hands?.mine ?? []).map((h) =>
          h.side === 'right' && !own.sit && busyArm(own, now) ? { ...h, up: 0 } : h
        )
      ]
    });
    for (const t of link.movers()) {
      const i = t.foreign ? -1 : t.by.indexOf(id),
        v = i < 0 ? null : t.where(now);
      if (v && id) {
        this.seat(q, t, i, v);
        q.face = undefined;
        q.lean = q.pace = q.walk = 0;
        q.phase += dt * Math.min(9, v.speed * 1.6);
        return;
      }
    }
    if (sat || far > 5) q.face = undefined;
    this.veer(q, dx / l, dz / l, dt);
    if (dt > 0) this.stride(q, sat || far > 5 ? 0 : far, back, dt);
  }
  /** Puts someone on a seat of a vehicle that is at w. */
  seat(q, t, i, w) {
    const { S } = this,
      [a, b, c] = seatAt(t.what, i);
    q.sit = ['bike', 'horse', 'seat'].includes(t.what.type) ? t.what.type : 'car';
    q.x = w.x + (w.dx * c + w.dz * a) * S;
    q.z = w.z + (w.dz * c - w.dx * a) * S;
    q.y = w.y + (b - 0.06) * S;
    q.dx = w.dx;
    q.dz = w.dz;
  }
  /** Nobody turns on the spot in an instant: the body comes round within about a third of a second, however fast the keys are, and leans into it while walking. */
  veer(q, dx, dz, dt) {
    const go = Math.atan2(dx, dz);
    q.ahead = [dx, dz];
    if (q.face === undefined || dt > 0.5) {
      q.face = go;
      q.rate = 0;
    }
    for (let n = Math.max(1, Math.ceil(dt / 0.01)), h = dt / n; n--; ) {
      const off = Math.atan2(Math.sin(go - q.face), Math.cos(go - q.face));
      q.rate += (off * 130 - q.rate * 21) * h;
      q.face += q.rate * h;
    }
    q.dx = Math.sin(q.face);
    q.dz = Math.cos(q.face);
  }
  /** How fast the legs go for so many metres in this frame. */
  stride(q, far, back, dt) {
    const face = Math.atan2(q.dx, q.dz),
      spin =
        dt > 0 && q.was !== undefined
          ? Math.max(-9, Math.min(9, Math.atan2(Math.sin(face - q.was), Math.cos(face - q.was)) / dt))
          : 0;
    if (dt > 0) {
      q.was = face;
      q.spin = mix(q.spin ?? 0, spin, 1 - Math.exp(-dt * 12));
    }
    q.back = back;
    q.pace = mix(q.pace, dt > 0 ? far / dt : 0, 1 - Math.exp(-dt * 6));
    q.walk = q.mode === 'walk' || q.mode === 'stand' || !q.mode ? gaitAt(q.pace) : 0;
    q.phase += (back ? -1 : 1) * Math.min(14, (q.pace * 2 * Math.PI) / strideOf(q.pace)) * dt; // on the spot, small steps carry the turn
    const turn_ = q.pace < 0.5 && !q.sit ? Math.min(0.5, Math.abs(q.spin) * 0.16) : 0;
    if (turn_ > q.walk) {
      q.walk = turn_;
      q.phase += Math.min(9, 4 + Math.abs(q.spin)) * dt;
    }
    q.lean = q.sit ? 0 : -Math.max(-0.13, Math.min(0.13, q.spin * Math.min(5, q.pace) * 0.008));
  }

  /** Whoever walks through an open passage leaves for the other world. Someone who just came out has to step away first. */
  cross(me, jump = false) {
    let gone = false;
    const S = this.S;
    for (const p of this.passages.values()) {
      p.y = p.y === null ? this.ground(p.x, p.z, me.y) : p.y;
      const dx = me.x - p.x,
        dz = me.z - p.z,
        d = Math.hypot(dx, dz) / S,
        side = Math.sign(dx * p.nx + dz * p.nz);
      if (d > 2.6) p.armed = true;
      if (p.open && p.armed && p.was && side !== p.was && d < 1.7 && !jump && !gone && !this.play.busy) {
        p.armed = false;
        gone = true;
        this.link.passage(p.id);
      }
      p.was = side || p.was;
    }
    return gone;
  }

  /** Once per frame, before drawing. me: { x, y, z } */
  step(dt, me) {
    const { link, S } = this,
      now = performance.now(),
      k = 1 - Math.exp(-dt * 7),
      at = (t) => {
        const w = t.where(now);
        return w && link.lead ? link.lead(t, w) : w;
      }; // lead: race.js shows racers where they are by now
    // What people drive in other versions of this place. A few at most, the nearest ones.
    const show = new Map();
    if (this.visitors === 'all' || this.visitors === 'own')
      for (const t of link.movers()) {
        if (!t.foreign || !t.what || !t.by.some(Boolean) || (this.visitors === 'own' && !this.models[t.what.type]))
          continue;
        const w = at(t),
          d = w && Math.hypot(w.x - me.x, w.z - me.z);
        if (w && d < NEAR * S) show.set(t, { w, d });
      }
    for (const [t] of [...show].sort((a, b) => a[1].d - b[1].d).slice(RIDES)) show.delete(t);
    for (const [t, { w, d }] of show) {
      let r = this.rides.get(t);
      if (!r) this.rides.set(t, (r = { thing: t, what: t.what, alpha: 0, y: null }));
      const [L, S2] = [sizeOf(t.what)[2] * 0.35 * S, S],
        gy = this.ground(w.x, w.z, r.y ?? me.y),
        to = gy + w.up * S2;
      r.y = r.y === null || Math.abs(to - r.y) > 8 * S ? to : mix(r.y, to, 1 - Math.exp(-dt * 12));
      // On the ground it follows the slope of this world, not of the one it comes from.
      const pitch =
        Math.abs(w.up) < 0.5
          ? Math.max(
              -35,
              Math.min(
                35,
                (Math.atan2(
                  this.ground(w.x + w.dx * L, w.z + w.dz * L, r.y) - this.ground(w.x - w.dx * L, w.z - w.dz * L, r.y),
                  2 * L
                ) *
                  180) /
                  Math.PI
              )
            )
          : w.pitch;
      Object.assign(r, {
        what: t.what,
        x: w.x,
        z: w.z,
        dx: w.dx,
        dz: w.dz,
        speed: w.speed,
        pitch: mix(r.pitch ?? pitch, pitch, 1 - Math.exp(-dt * 8)),
        roll: w.roll,
        hue: link.tint?.(t.by.find(Boolean)) ?? this.people.get(t.by.find(Boolean))?.hue ?? 170,
        far: d / S,
        alpha: Math.min(1, r.alpha + dt / FADE) * Math.min(1, (NEAR - d / S) / 250)
      });
      r.veil = this.people.get(t.by.find(Boolean))?.show ?? 1;
    }
    for (const [t, r] of this.rides) if (!show.has(t) && (r.alpha -= dt / FADE) <= 0) this.rides.delete(t);
    for (const q of this.people.values()) {
      q.out = Math.max(0, Math.min(1, q.out + (q.away ? dt : -dt) / 0.8));
      // Connection lost: half transparent and slowly pulsing until they are back. show is how solid someone is drawn, 0 to 1.
      q.gone = Math.max(0, Math.min(1, (q.gone ?? 0) + (q.lost ? dt : -dt) / 0.35));
      q.show = (1 - q.out) * (1 - q.gone * (0.62 + (calm?.matches ? 0 : 0.2 * Math.sin(now / 260))));
      if (q.lostWas !== q.lost) {
        q.lostWas = q.lost;
        q.tag.style.opacity = q.lost ? 0.75 : 1;
      }
      this.sign(q, 'off', q.lost);
      this.sign(q, 'wave', now < q.wave);
    }
    const seats = new Map();
    for (const t of link.movers())
      t.by.forEach((id, i) => {
        if (id) seats.set(id, [t, i]);
      });
    for (const q of this.people.values()) {
      const [t, i] = seats.get(q.id) ?? [],
        r = t && this.rides.get(t),
        w = !t ? null : r ? r : t.foreign ? null : at(t);
      q.sit = null;
      this.sign(q, 'car', !!t?.foreign && !r);
      if (w) {
        this.seat(q, t, i, w);
        q.bearing = q.turn;
        q.pace = q.lean = 0;
        q.phase += dt * Math.min(9, w.speed * 1.6);
        continue;
      }
      if (Math.hypot(q.tx - q.x, q.tz - q.z) > 80 * S) {
        q.x = q.tx;
        q.z = q.tz;
        q.y = q.ty;
      }
      const ox = q.x,
        oz = q.z;
      q.x += (q.tx - q.x) * k;
      q.z += (q.tz - q.z) * k;
      q.y += (q.ty - q.y) * k;
      q.bearing = turn(q.bearing, q.turn, k);
      [q.dx, q.dz] = dirOf(link.frame, q.bearing, q.x, q.z);
      this.stride(q, Math.hypot(q.x - ox, q.z - oz) / S, (q.x - ox) * q.dx + (q.z - oz) * q.dz < 0, dt);
    }
    const was = this.last,
      jump = !!was && Math.hypot(me.x - was[0], me.z - was[1]) > 5 * this.S,
      gone = this.cross(me, jump);
    this.last = [me.x, me.z]; // being put somewhere else is not walking through
    const p = this.portal;
    if (p) {
      const dx = me.x - p.x,
        dz = me.z - p.z,
        d = Math.hypot(dx, dz),
        side = Math.sign(dx * p.nx + dz * p.nz);
      if (d > 4 * S) p.armed = true;
      /* through the ring means: close to the centre and now on the other side */ if (
        p.armed &&
        p.side &&
        side !== p.side &&
        d < 2.6 * S &&
        !jump &&
        !gone
      ) {
        p.armed = false;
        if (!this.play.busy) link.portal(); /* nobody is asked where to travel in the middle of a round */
      }
      p.side = side || p.side;
    }
    for (const q of this.people.values()) q.move = moveOf(q, now);
    this.shapes = this.play.step(dt, me, now);
    const own = link.own;
    own.sit = link.hands && !link.hands.free ? 'car' : null;
    own.bare = !!link.hands?.refused;
    own.wave = link.waved ?? 0;
    own.move = moveOf(link.moves?.me ?? {}, now);
    own.held = brought(own, own.own, dt);
    link.hands?.step(dt, [...this.people.values()]);
    for (const q of this.people.values()) q.held = [...brought(q, q.own ?? [], dt), ...((link.hands && q.held) || [])]; // things in the hand, see hands.js
    this.mirror(dt, me, now);
    const mine = link.moves?.me;
    if (mine?.hit) this.stars('me', me, now - mine.hit, now);
    for (const q of this.people.values()) if (q.hit && !q.away) this.stars(q.id, q, now - q.hit, now);
    return now;
  }
  /** Three stars around the head of whoever was slapped. */
  stars(id, p, age, now) {
    if (age < 0 || age > HIT) return;
    const { S } = this,
      a = Math.min(1, age / 120, (HIT - age) / 350),
      y = (Number.isFinite(p.y) ? p.y : this.ground(p.x, p.z, 0)) + (p.sit ? 1.15 : 1.95) * S;
    for (let i = 0; i < 3; i++) {
      const u = (calm?.matches ? 0 : now / 260) + (i * 2 * Math.PI) / 3;
      this.shapes.push({
        key: `star:${id}:${i}`,
        shape: STAR,
        x: p.x + Math.sin(u) * 0.34 * S,
        y: y + Math.sin(u * 2 + i) * 0.04 * S,
        z: p.z + Math.cos(u) * 0.34 * S,
        yaw: u,
        pitch: 0,
        s: [0.09, 0.09, 0.09],
        color: [1, 0.93, 0.55],
        a
      });
    }
  }
  dispose() {
    removeEventListener('click', this.tap);
    removeEventListener('pointerdown', this.down, true);
    clearTimeout(this.quiet);
    for (const [n, f] of this.hooks) this.link.off(n, f);
    this.unrace();
    this.play.dispose();
    this.tags.remove();
    this.people.clear();
    this.rides.clear();
    this.passages.clear();
    this.link.ground = null;
  }
}
