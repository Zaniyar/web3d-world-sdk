// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// The visitor's phone as a controller. They scan a QR code in the Web3D.World display, the phone turns into a gamepad, and it stays
// one through every world they travel to.
//   Nothing to do: without a word from your world the stick presses W A S D. A button appears only for what the visitor can do:
//   one for what is within reach, such as "Get in" next to a car (see action.js), jumping and slapping with createMoves() from moves.js.
//   Better: read the stick yourself, finely graded, and name your own buttons:
//     link.pad.show({ left: 'stick', right: 'look', buttons: [{ id: 'jump', label: 'Jump' }] });
//     if (link.pad.on) { move(link.pad.x, link.pad.y); turn(link.pad.look.x * dt); if (link.pad.down('jump')) … }
import { Actions } from './action.js';
import { BUTTONS, readPad } from './padwire.js';

const KEYS = { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD' },
  HOLD = 0.35,
  TAP = 150,
  ACT = '@act',
  ALL = (1 << BUTTONS) - 1;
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
    this.adds = new Map();
    this.more = [];
    this.told = '';
    this.spots = [];
    this.wait = 0;
    this.act = null;
    this.actions = new Actions(link);
    this.asks = false;
    this.taps = new Map();
    const keys = link.cfg.keys ?? {};
    this.keys = { ...KEYS, up: keys.forward ?? KEYS.up };
    this.plain = { left: 'stick', right: null, buttons: [] };
    this.watch = null;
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
   *  The button for what is within reach comes on its own; a button of yours with the id 'use' replaces it for everything with seats.
   *  From then on the SDK presses no keys but the one for that button. Returns a function that brings back what was there before, for a mode such as a vehicle or a game. */
  //  A button with a key presses it: { id: 'horn', label: 'Horn', key: 'KeyB' }. Even a short tap holds it long enough for a world that only looks once per frame.
  show({ left = 'stick', right = null, buttons = [] } = {}) {
    const mine = {
      left,
      right,
      buttons: buttons
        .slice(0, BUTTONS)
        .map(({ id, label, key }) => ({ id: String(id), label: String(label ?? id), key }))
    };
    if (mine.buttons.some((b) => b.id === 'use')) this.asks = true;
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
  /** Buttons that go with any stick, in front of your own: createMoves() and createHands() use it. An id your layout already has stays yours.
   *  With a name of your own as who, they stay next to those: link.pad.add([{ id: 'horn', label: 'Horn', key: 'KeyB' }], 'car'), and add([], 'car') takes them away. */
  add(buttons, who = 'moves') {
    if (who !== 'moves') this.link.moves?.check?.();
    /* whoever gets into a car loses Jump in the same moment, or the new buttons would move up under the thumb a little later */ this.adds.set(
      who,
      buttons
    );
    this.more = [...this.adds.values()].flat();
    this.lay();
  }
  /** A short shake, where the phone can do it (Android). */
  buzz(ms = 20) {
    if (this.on) this.link.port.postMessage({ type: 'padbuzz', ms });
  }
  get layout() {
    const l = this.shown.at(-1) ?? this.plain,
      stick = l.left === 'stick',
      act = this.act && (stick || this.act.seated) ? this.act : null,
      rest = stick ? [...this.more.filter((b) => !l.buttons.some((x) => x.id === b.id)), ...l.buttons] : l.buttons;
    return {
      ...l,
      buttons: [
        ...rest.slice(0, BUTTONS - (act ? 1 : 0)),
        ...(act ? [{ id: ACT, label: act.label, act: act.id, key: act.key }] : [])
      ]
    };
  }
  /** Looks around for something to do. Only while a phone is there. */
  seek() {
    this.act = this.on ? this.actions.pick({ things: !this.asks }) : null;
    this.lay();
  }
  /** Tells the phone what to show, if that has changed. Where only buttons change, a thumb on the stick keeps steering, and a button that stays where it is stays held. */
  lay(again = false) {
    const { left, right, buttons } = this.layout,
      look = { left, right, buttons: buttons.map(({ id, label, act }) => ({ id, label, ...(act && { act }) })) },
      sig = JSON.stringify(look);
    if (sig === this.told && !again) return;
    const stay = this.told && !again && this.sides === left + '/' + right,
      spots = look.buttons.map((b) => JSON.stringify(b));
    let fresh = 0;
    for (let i = 0; i < BUTTONS; i++) if (!stay || spots[i] !== this.spots[i]) fresh |= 1 << i;
    const old = this.spots.map((s) => JSON.parse(s).id);
    this.told = sig;
    this.sides = left + '/' + right;
    this.spots = spots;
    if (stay)
      old.forEach((id, i) => {
        if ((fresh >> i) & 1) this.let(id);
      });
    else this.rest();
    if (this.on) this.wait |= fresh;
    this.link.port.postMessage({ type: 'padlook', ...look }); // pressed before the buttons changed: it does not count for the new ones
  }
  let(id) {
    if (this.held.delete(id) && id !== ACT) this.say('up', id);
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
    this.taps.clear();
    for (const id of [...this.held]) this.let(id);
    this.press(new Set());
  }
  take(m) {
    if (m.on !== undefined && m.on !== this.on) {
      this.on = m.on === true;
      clearInterval(this.watch);
      this.act = this.on ? this.actions.pick({ things: !this.asks }) : null;
      if (this.on) {
        this.lay(true);
        this.watch = setInterval(() => this.seek(), 120);
      } else {
        this.rest();
        this.lay();
      }
      this.say(this.on ? 'on' : 'off');
    }
    const v = m.v && readPad(m.v);
    if (!v || !this.on) return;
    const { buttons } = this.layout,
      act = this.act;
    this.wait &= v.buttons & ALL;
    const bits = v.buttons & ~this.wait;
    this.x = v.x;
    this.y = v.y;
    this.look.x = v.lx;
    this.look.y = v.ly;
    buttons.forEach(({ id, key }, i) => {
      const now = !!((bits >> i) & 1);
      if (now === this.held.has(id)) return;
      now ? this.held.add(id) : this.held.delete(id);
      if (now && key) this.taps.set(key, performance.now() + TAP);
      if (id === ACT) {
        if (now) act.run?.();
        return;
      }
      this.say(now ? 'down' : 'up', id);
    });
    if (!this.on) return;
    const want = new Set(),
      k = this.keys;
    for (const b of buttons) if (b.key && this.held.has(b.id)) want.add(b.key);
    for (const [c, t] of this.taps) performance.now() < t ? want.add(c) : this.taps.delete(c);
    if (this.shown.length) return this.press(want);
    if (v.y > HOLD) want.add(k.up);
    if (v.y < -HOLD) want.add(k.down);
    if (v.x < -HOLD) want.add(k.left);
    if (v.x > HOLD) want.add(k.right);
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
