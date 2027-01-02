// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// Your world's own buttons, in our round menu: bottom right on a computer and a phone, on the visitor's phone as a controller, and in the menu inside a headset.
// You say what there is to do, we draw it. Without Web3D.World around your world there is no link.menu, so keep your own buttons for that and hide them once you have it.
//   link.menu.add('fly',    { label: { en: 'Fly', de: 'Fliegen' }, icon: 'plane', on: () => flying, run: () => toggleFly(), key: 'F' });
//   link.menu.add('places', { label: 'Places', icon: 'pin', list: [{ id: 'station', label: 'Station' }, { id: 'tower', label: 'Tower' }], run: (id) => jumpTo(id) });
//   link.menu.add('view',   { label: 'View', icon: 'eye', list: () => ['first', 'third'].map((id) => ({ id, label: id, on: view === id })), run: (id) => setView(id) });
// add() returns a function that takes the button away again. Adding the same name again replaces it.

/** The signs we have. Anything else: your own drawing as svg, see add(). */
export const ICONS = [
  'pin',
  'map',
  'compass',
  'eye',
  'camera',
  'plane',
  'car',
  'bike',
  'boat',
  'train',
  'walk',
  'jump',
  'home',
  'building',
  'door',
  'tree',
  'sun',
  'moon',
  'cloud',
  'rain',
  'snow',
  'light',
  'music',
  'sound',
  'book',
  'info',
  'star',
  'heart',
  'flag',
  'play',
  'pause',
  'reset',
  'search',
  'settings',
  'layers',
  'person',
  'people',
  'gift',
  'store',
  'tool',
  'fire',
  'water',
  'clock',
  'games',
  'dice',
  'museum',
  'kite',
  'rings',
  'dot'
];
export const MENU = { items: 24, list: 48, label: 24, svg: 2000, name: 40 }; // the most we take
const LOOK = 250,
  TAP = 150;

export class Menu {
  constructor(link) {
    this.link = link;
    this.items = new Map();
    this.told = '[]';
    this.timer = null;
  }
  /** o.label: text, { en, de, ku, … } or a function that returns one, up to 24 letters.
   *  o.icon: a name from ICONS. o.svg: your own drawing instead, lines in a 24 by 24 field: '<path d="M4 12h16"/>'. We take path, circle, ellipse, rect, line, polyline and polygon, and draw them in our colour and stroke.
   *  o.run: what it does. o.key: the key that does the same. It is shown as a hint, and without run we press it.
   *  o.on: () => true or false for a switch. o.can: () => false hides it while it makes no sense.
   *  o.list: [{ id, label, icon, svg, on, run }] or a function that returns one, for a choice. Up to 48. Without a run of its own an entry calls o.run(id).
   *  o.stay: does the menu stay open afterwards? Left out, it stays for switches, where people want to see the change, and closes for everything else.
   *  Functions are asked about four times a second, so let them only look something up. */
  add(name, o) {
    const id = String(name).slice(0, MENU.name);
    this.items.set(id, o);
    this.timer ??= setInterval(() => this.tell(), LOOK);
    this.tell();
    return () => {
      if (this.items.get(id) === o) {
        this.items.delete(id);
        this.tell();
        if (!this.items.size) {
          clearInterval(this.timer);
          this.timer = null;
        }
      }
    };
  }
  /** One mistake in one button must not take the others with it. */
  safe(fn, or) {
    try {
      return fn();
    } catch (e) {
      if (this.sick !== e.message) {
        this.sick = e.message;
        console.error('link.menu:', e);
      }
      return or;
    }
  }
  rows(o) {
    const l = typeof o.list === 'function' ? o.list() : o.list;
    return Array.isArray(l) ? l.slice(0, MENU.list) : null;
  }
  face(id, o) {
    const on = typeof o.on === 'function' ? o.on() : o.on;
    return {
      id,
      label: this.link.pad.actions.word(o.label, { en: id }).slice(0, MENU.label),
      ...(o.svg ? { svg: String(o.svg).slice(0, MENU.svg) } : o.icon && { icon: String(o.icon) }),
      ...(on !== undefined && { on: !!on }),
      ...(typeof o.stay === 'boolean' && { stay: o.stay })
    };
  }
  shown() {
    const out = [];
    for (const [id, o] of this.items) {
      const one = this.safe(() => {
        if (o.can && !o.can()) return null;
        const list = this.rows(o);
        return {
          ...this.face(id, o),
          ...(o.key && { key: nameOf(o.key) }),
          ...(list && { list: list.map((x) => this.face(String(x.id).slice(0, MENU.name), { stay: o.stay, ...x })) })
        };
      }, null);
      if (one) out.push(one);
      if (out.length === MENU.items) break;
    }
    return out;
  }
  /** Tells the display what there is, if that has changed. Happens by itself. Call it after a change that should show at once. */
  tell() {
    const items = this.shown(),
      sig = JSON.stringify(items);
    if (sig === this.told) return;
    this.told = sig;
    this.link.port.postMessage({ type: 'menu', items });
  }
  /** Somebody chose this one. */
  take({ id, sub }) {
    const o = this.items.get(id);
    if (!o) return;
    this.safe(() => {
      if (o.can && !o.can()) return;
      const list = this.rows(o);
      if (list) {
        const x = list.find((q) => String(q.id).slice(0, MENU.name) === sub);
        if (x) (x.run ?? o.run)?.(x.id);
      } else if (o.run) o.run();
      else if (o.key) this.press(o.key);
    });
    this.tell();
  }
  press(key) {
    const { pad } = this.link;
    if (pad.on) {
      pad.taps.set(key, performance.now() + TAP);
      return;
    }
    pad.press(new Set([key]));
    setTimeout(() => {
      if (!pad.on) pad.press(new Set());
    }, TAP);
  }
}
const nameOf = (k) =>
  k === 'Space'
    ? '␣'
    : String(k)
        .replace(/^(Key|Digit)/, '')
        .slice(0, 8);
