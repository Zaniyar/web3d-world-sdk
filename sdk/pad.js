// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// The visitor's phone as a controller. They scan a QR code in the Web3D.World display, the phone turns into a gamepad, and it stays
// one through every world they travel to.
//   Nothing to do: without a word from your world the stick presses W A S D. A button appears only for what the world has:
//   getting in and out where there is something to get into, jumping and slapping with createMoves() from moves.js.
//   Better: read the stick yourself, finely graded, and name your own buttons:
//     link.pad.show({ left: 'stick', right: 'look', buttons: [{ id: 'jump', label: 'Jump' }] });
//     if (link.pad.on) { move(link.pad.x, link.pad.y); turn(link.pad.look.x * dt); if (link.pad.down('jump')) … }
import { BUTTONS, readPad } from './padwire.js';

const KEYS = { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD' },
  HOLD = 0.35,
  RIDE = { en: 'Get in', de: 'Einsteigen', ku: 'Siwar bibe' };
const nameOf = (code) => (code === 'Space' ? ' ' : code.replace(/^(Key|Digit)/, '').toLowerCase());
const numberOf = (code) =>
  ({
    Space: 32,
    Enter: 13,
    ArrowLeft: 37,
    ArrowUp: 38,
    ArrowRight: 39,
    ArrowDown: 40,
    ShiftLeft: 16,
    ShiftRight: 16,
    ControlLeft: 17,
    ControlRight: 17
  })[code] ?? code.charCodeAt(code.length - 1);

export class Pad {
  constructor(link) {
    this.link = link;
    this.on = false;
    this.x = this.y = 0;
    this.look = { x: 0, y: 0 };
    this.held = new Set();
    this.pressed = new Set();
    this.fns = new Set();
    this.shown = [];
    this.more = [];
    this.told = '';
    this.wait = false;
    const keys = link.cfg.keys ?? {};
    this.keys = { ...KEYS, up: keys.forward ?? KEYS.up };
    const use = { id: 'use', label: RIDE[link.pass?.lang] ?? RIDE.en, code: keys.enter ?? 'KeyF' };
    this.plain = () => ({
      left: 'stick',
      right: null,
      buttons: keys.enter || [...link.rides.values()].some((t) => t.what_) ? [use] : []
    });
    link.port.postMessage({ type: 'pad' }); // the display offers the phone only where the SDK understands it
  }
  /** Like vr.input: forward 1, back -1 and left 1, right -1. */
  get go() {
    return this.y;
  }
  get steer() {
    return -this.x;
  }
  down(id) {
    return this.held.has(id);
  }
  /** fn('on' | 'off' | 'down' | 'up', id). Returns a function that ends it. */
  hear(fn) {
    this.fns.add(fn);
    return () => this.fns.delete(fn);
  }
  /** What the phone shows. left: 'stick', 'wheel' (left and right only, also by tilting the phone) or null. right: 'look' or null. Up to six buttons.
   *  From then on the SDK presses no keys. Returns a function that brings back what was there before, for a mode such as a vehicle or a game. */
  show({ left = 'stick', right = null, buttons = [] } = {}) {
    const mine = {
      left,
      right,
      buttons: buttons.slice(0, BUTTONS).map(({ id, label }) => ({ id: String(id), label: String(label ?? id) }))
    };
    this.shown.push(mine);
    this.lay();
    return () => {
      const i = this.shown.indexOf(mine);
      if (i >= 0) {
        this.shown.splice(i, 1);
        this.lay();
      }
    };
  }
  /** Buttons that go with any stick, in front of your own: createMoves() uses it. An id your layout already has stays yours. */
  add(buttons) {
    this.more = buttons;
    this.lay();
  }
  /** A short shake, where the phone can do it (Android). */
  buzz(ms = 20) {
    if (this.on) this.link.port.postMessage({ type: 'padbuzz', ms });
  }
  get layout() {
    const l = this.shown.at(-1) ?? this.plain();
    return l.left !== 'stick'
      ? l
      : {
          ...l,
          buttons: [...this.more.filter((b) => !l.buttons.some((x) => x.id === b.id)), ...l.buttons].slice(0, BUTTONS)
        };
  }
  /** Tells the phone what to show, if that has changed. Where only the buttons change, a thumb on the stick keeps steering. */
  lay(again = false) {
    const { left, right, buttons } = this.layout,
      look = { left, right, buttons: buttons.map(({ id, label }) => ({ id, label })) },
      sig = JSON.stringify(look);
    if (sig === this.told && !again) return;
    const stay = this.told && this.sides === left + '/' + right;
    this.told = sig;
    this.sides = left + '/' + right;
    stay ? this.drop() : this.rest();
    this.wait = this.on;
    this.link.port.postMessage({ type: 'padlook', ...look });
  }
  say(what, id) {
    for (const f of this.fns) f(what, id);
  }
  /** Lets go of everything, so that nobody keeps running when the phone is gone. */
  rest() {
    this.x = this.y = this.look.x = this.look.y = 0;
    this.drop();
  }
  drop() {
    for (const id of [...this.held]) {
      this.held.delete(id);
      this.say('up', id);
    }
    this.press(new Set());
  }
  take(m) {
    if (m.on !== undefined && m.on !== this.on) {
      this.on = m.on === true;
      if (this.on) this.lay(true);
      else this.rest();
      this.say(this.on ? 'on' : 'off');
    }
    const v = m.v && readPad(m.v);
    if (!v || !this.on) return;
    const { buttons } = this.layout;
    if (!v.buttons) this.wait = false;
    if (this.wait) v.buttons = 0; // pressed before the buttons changed: it does not count for the new ones
    this.x = v.x;
    this.y = v.y;
    this.look.x = v.lx;
    this.look.y = v.ly;
    buttons.forEach(({ id }, i) => {
      const now = !!((v.buttons >> i) & 1);
      if (now === this.held.has(id)) return;
      now ? this.held.add(id) : this.held.delete(id);
      this.say(now ? 'down' : 'up', id);
    });
    if (this.shown.length || !this.on) return;
    const want = new Set(),
      k = this.keys;
    if (v.y > HOLD) want.add(k.up);
    if (v.y < -HOLD) want.add(k.down);
    if (v.x < -HOLD) want.add(k.left);
    if (v.x > HOLD) want.add(k.right);
    for (const b of buttons) if (b.code && this.held.has(b.id)) want.add(b.code);
    this.press(want);
  }
  /** Worlds that know nothing about phones get ordinary key presses. */
  press(want) {
    const type = (kind, code) => {
      const e = new KeyboardEvent(kind, { code, key: nameOf(code), bubbles: true, cancelable: true }),
        n = numberOf(code);
      for (const p of ['keyCode', 'which']) Object.defineProperty(e, p, { value: n });
      const at = document.activeElement;
      (at instanceof HTMLCanvasElement ? at : (document.body ?? document)).dispatchEvent(e);
    };
    for (const c of [...this.pressed])
      if (!want.has(c)) {
        this.pressed.delete(c);
        type('keyup', c);
      }
    for (const c of want)
      if (!this.pressed.has(c)) {
        this.pressed.add(c);
        type('keydown', c);
      }
  }
}
