// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// Jumping, ducking and the slap: small things people do on foot. Everyone nearby sees them, also in the other versions of the place.
//     const moves = createMoves(link, { can: () => !driving });      // Space jumps, C ducks as long as it is held, Q slaps, and the phone shows a button for each
//     figure.position.y = ground + moves.up;                         // every frame, if you draw the visitor's own figure
//     camera.position.y = eyes + moves.up - moves.low;               // or if the visitor is the camera
// The slap is slapstick: the arm swings, the other one sways for a moment and sees stars. Nobody is moved, hurt or loses anything.
// Our server decides whom it reaches: only someone close in front, not again and again, nobody who has blocked you or switched it off,
// and only where both worlds use this file. A slap goes over the head of someone who ducks. Leave it out with { slap: false }.
// Ctrl ducks, too, but Ctrl+W closes the tab in every browser and no page can stop that. So C is the key to show people,
// and while Ctrl is held the browser asks before it leaves.
export const JUMP = 620,
  HIGH = 0.75,
  SLAP = 560,
  HIT = 1300,
  LOW = 0.45; // milliseconds, metres
const LABEL = {
  jump: { en: 'Jump', de: 'Springen', ku: 'Bazde' },
  slap: { en: 'Slap', de: 'Ohrfeige', ku: 'Sîle' },
  duck: { en: 'Duck', de: 'Ducken', ku: 'Xwe daxe' }
};
const soft = (a, b, x) => {
  const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/** How high someone is, in metres, so many milliseconds after they jumped. */
export const rise = (age) => (age > 0 && age < JUMP ? 4 * HIGH * (age / JUMP) * (1 - age / JUMP) : 0);
/** The arm of a slap: how far it follows the swing, 0 to 1, and where it points, in radians from straight out to the side towards the front. */
export const swing = (age) =>
  age > 0 && age < SLAP
    ? { w: soft(0, 110, age) * (1 - soft(380, SLAP, age)), th: -0.45 + 2.65 * soft(130, 290, age) }
    : null;
/** The one who was hit sways to the side and back, in radians. */
export const reel = (age) => (age > 0 && age < HIT ? 0.42 * Math.exp(-age / 330) * Math.sin(age / 115) : 0);
/** How far the hips are down, in metres: ducked is when it began, 0 if not, rose is when it ended. */
export const sink = (ducked, rose, now) =>
  LOW * (ducked ? soft(0, 130, now - ducked) : rose ? 1 - soft(0, 160, now - rose) : 0);
/** All of it for one figure: height, how low, weight and direction of the arm, sway. Times as from performance.now(), 0 for never. */
export function moveOf({ jumped = 0, slapped = 0, hit = 0, ducked = 0, rose = 0 }, now) {
  const s = slapped ? swing(now - slapped) : null;
  return {
    up: jumped ? rise(now - jumped) : 0,
    low: ducked || rose ? sink(ducked, rose, now) : 0,
    w: s?.w ?? 0,
    th: s?.th ?? 0,
    sway: hit ? reel(now - hit) : 0
  };
}
/** The hand arrives this long after the swing began. */
export const LAND = 230;

let ear = null;
/** A short, dry clap, made here from noise. loud: 0 to 1 */
export function clap(loud = 0.5) {
  try {
    ear ??= new AudioContext();
    if (ear.state === 'suspended') ear.resume();
    const n = Math.round(ear.sampleRate * 0.12),
      b = ear.createBuffer(1, n, ear.sampleRate),
      d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp((-i / n) * 9);
    const s = new AudioBufferSourceNode(ear, { buffer: b }),
      f = new BiquadFilterNode(ear, { type: 'bandpass', frequency: 1500, Q: 0.7 }),
      g = new GainNode(ear, { gain: 0.5 * Math.max(0, Math.min(1, loud)) });
    s.connect(f).connect(g).connect(ear.destination);
    s.start();
  } catch {
    /* no sound here */
  }
}

/** @param o.jump, o.slap, o.duck  false leaves one out
 *  @param o.keys   { jump: 'Space', slap: 'KeyQ', duck: ['KeyC', 'ControlLeft'] }, null if your world has its own jump: listen to the keyboard yourself and call jump(), slap() and duck(true or false)
 *  @param o.phone  only with keys: null: the keys your world listens to, if they are others than the three above. The phone presses them, so that your own jump runs
 *  @param o.can    () => false while neither makes sense, for example in a vehicle. Then the phone hides the buttons, too.
 *  @param o.sound  false: no clap */
export function createMoves(
  link,
  { jump = true, slap = true, duck = true, keys = {}, phone = {}, can = () => true, sound = true } = {}
) {
  const me = { jumped: 0, slapped: 0, hit: 0, ducked: 0, rose: 0 },
    holds = new Set(),
    press = keys && { jump: 'Space', slap: 'KeyQ', duck: ['KeyC', 'ControlLeft'], ...keys },
    lows = [].concat(press?.duck ?? []),
    name = (id) => LABEL[id][link.pass?.lang] ?? LABEL[id].en;
  let open = '',
    drawn = false;
  const own = keys === null ? { jump: 'Space', slap: 'KeyQ', duck: 'KeyC', ...phone } : null,
    tried = { jump: 0, slap: 0, duck: 0 },
    calls = { ...tried };
  const hold = (who, on) => {
      on ? holds.add(who) : holds.delete(who);
      M.duck(holds.size > 0);
    },
    stay = (e) => {
      if ([...holds].some((k) => k.startsWith?.('Control'))) e.preventDefault();
    };
  const M = {
    me,
    get up() {
      drawn = true;
      return moveOf(me, performance.now()).up;
    },
    get low() {
      drawn = true;
      return moveOf(me, performance.now()).low;
    },
    get now() {
      drawn = true;
      return moveOf(me, performance.now());
    },
    /** The SDK draws the visitor: then they see their own moves without another line */ seen() {
      drawn = true;
    },
    /** Looks right now which buttons the phone should show, and not only at the next turn */ check() {
      look();
    },
    jump() {
      calls.jump++;
      const t = performance.now();
      if (!jump || !can() || me.ducked || t - me.jumped < JUMP) return false;
      me.jumped = t;
      link.port.postMessage({ type: 'jump' });
      return true;
    },
    /** Ducks until duck(false). Returns whether the visitor is down now. */
    duck(on = true) {
      if (on) calls.duck++;
      const t = performance.now();
      on = !!on && duck && !!can();
      if (on === !!me.ducked) return on;
      if (on) {
        if (t - me.rose < 120) return false;
        me.ducked = t;
        me.jumped = 0;
      } else {
        me.ducked = 0;
        me.rose = t;
      }
      link.port.postMessage({ type: 'duck', on });
      return on;
    },
    /** Resolves with { ok, to }: to is the id of the person it reached, 0 for a swing through the air. */
    async slap() {
      calls.slap++;
      const t = performance.now();
      if (!slap || !can() || t - me.slapped < 900) return { ok: false, error: 'wait' };
      me.slapped = t;
      const r = await link.ask('slap');
      if (r.ok && r.to) {
        if (sound) setTimeout(clap, Math.max(0, LAND - (performance.now() - t)), 0.6);
        link.pad.buzz(35);
      }
      return r;
    },
    dispose() {
      M.duck(false);
      clearInterval(watch);
      removeEventListener('keydown', down);
      removeEventListener('keyup', lift);
      removeEventListener('blur', drop);
      removeEventListener('beforeunload', stay);
      link.off('slap', heard);
      link.pad.add([]);
      link.moves = null;
      link.port.postMessage({ type: 'moves', slap: false });
    }
  };
  const typing = (e) => e.target.closest?.('input,textarea,select,button,[contenteditable]'),
    lift = (e) => {
      if (holds.has(e.code)) hold(e.code, false);
    },
    drop = () => {
      holds.clear();
      M.duck(false);
    };
  const down = (e) => {
    if (
      duck &&
      !e.repeat &&
      lows.includes(e.code) &&
      !e.metaKey &&
      !e.altKey &&
      (!e.ctrlKey || e.code.startsWith('Control')) &&
      !typing(e)
    )
      return hold(e.code, true);
    if (!press || e.repeat || e.ctrlKey || e.metaKey || e.altKey || typing(e)) return;
    if (jump && e.code === press.jump) {
      e.preventDefault();
      M.jump();
    } else if (slap && e.code === press.slap) M.slap();
  };
  addEventListener('keydown', down);
  addEventListener('keyup', lift);
  addEventListener('blur', drop);
  addEventListener('beforeunload', stay);
  const heard = (m) => {
    if (m.to && m.to === link.room?.you) {
      me.hit = performance.now() + LAND;
      link.pad.buzz(120);
    }
    if (m.to && sound) {
      const p = link.peers.find((q) => q.id === m.id),
        at = link.at,
        [x, z] = p ? link.local(p.lat, p.lon) : [0, 0],
        d = p && at ? Math.hypot(x - at.x, z - at.z) * (link.frame.unit ?? 1) : 0;
      if (d < 30) setTimeout(clap, LAND, 0.6 / (1 + d / 4));
    }
  };
  link.on('slap', heard);
  link.pad.hear((what, id) => {
    if (link.moves !== M) return;
    if (own) {
      if (what === 'down' && id in tried) answer(id);
      return;
    }
    if (what === 'off' || (what === 'up' && id === 'duck')) return hold('pad', false);
    if (what !== 'down') return;
    if (id === 'duck') hold('pad', true);
    else if (id === 'jump') M.jump();
    else if (id === 'slap') M.slap();
  });
  /* A button that does nothing is worse than none. Own jump: the key must lead to a call of ours, after two presses without one the button goes. Ours: the world must draw it, or the visitor sees nothing. */
  const dead = (id) => (own ? !calls[id] && tried[id] > 1 : id !== 'slap' && !drawn),
    answer = (id) => {
      tried[id]++;
      setTimeout(() => {
        if (!dead(id)) return;
        console.warn(
          `[web3d] The phone pressed ${own[id]} for "${id}", and the world never called moves.${id}(). Name your key: createMoves(link, { keys: null, phone: { ${id}: 'KeyX' } })`
        );
        look();
      }, 900);
    };
  const look = () => {
      const v = !!can(),
        list = v
          ? Object.entries({ jump, slap, duck })
              .filter(([id, on]) => on && !dead(id))
              .map(([id]) => ({ id, label: name(id), key: own?.[id] }))
          : [],
        sig = v + JSON.stringify(list);
      if (sig === open) return;
      open = sig;
      if (!v) drop();
      link.pad.add(list);
      link.port.postMessage({ type: 'moves', slap: slap && v });
    },
    watch = setInterval(look, 150);
  link.moves = M;
  look();
  return M;
}
