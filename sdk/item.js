// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// Anything people can own and use on their figure: a hat, a scarf, boots, an umbrella. There is one rule for all of them and none for a single one.
// The thing says itself where it goes, what it pushes aside and when it suits. Code that shows or wears things never asks what they are.
//
// The description is plain data, no code:
//   v       1
//   id      a short name, lower case
//   name    { en, de, … }
//   place   where on the body: one of PLACES
//   covers  optional, places it takes as well: a helmet with a visor covers 'face'. 'hair' only lies flat under it.
//   when    optional, a word for the moment it is made for, such as 'rain'. It then comes out by itself, and is offered first.
//   held    only for place 'hand': how it is held, as in hands.js: hands, grip, pose, over, height, rest, without
//   look    a code of worn.js, for clothing that lies on the body itself, or
//   parts   a few simple solids, in metres. For 'hand' the grip is the origin. For 'feet' it is one shoe, seen from the knee (the sole is at -0.47), the other one is
//           mirrored. Everything else is in the space of our standing figure: feet at the origin, y up, front +z.
//           { form, c: '#rrggbb', m: one of STUFF, at: [x, y, z], turn: [x, y, z], twice: true } and, by form,
//             'lathe' p: rings [y, half width, half depth, z] from bottom to top, sides: 3 to 64    'ball' s: [half width, half height, half depth]
//             'tube'  p: points [x, y, z], r: radius                                                'box'  s: [width, height, depth], r: rounding
//             'plate' p: outline [x, y], d: thickness. twice: once more, mirrored left to right.
//             'mesh'  d: a model someone made themselves, see mesh.js. Only one of these, and nothing else with it. c is its main colour.
import { readHeld, share } from './hands.js';
import { turnedBy } from './solid.js';
import { meshOf } from './mesh.js';
import { readLook } from './worn.js';

/** The places of a body. Things may be without number, places are not. */
export const PLACES = ['head', 'face', 'neck', 'top', 'back', 'waist', 'hand', 'feet'];
export const STUFF = ['cloth', 'leather', 'plastic', 'metal', 'wood', 'glass', 'glow'];
const FORMS = { lathe: ['p', 'sides'], ball: ['s'], tube: ['p', 'r'], box: ['s', 'r'], plate: ['p', 'd'], mesh: ['d'] },
  KEYS = ['v', 'id', 'name', 'place', 'covers', 'when', 'held', 'look', 'parts'],
  HELD = ['hands', 'grip', 'pose', 'over', 'height', 'rest', 'without'],
  MOST = 40;
const word = (s) => typeof s === 'string' && /^[a-z][a-z0-9-]{0,31}$/.test(s),
  num = (v, a, b) => Number.isFinite(v) && v >= a && v <= b,
  nums = (v, from, to, a, b) => Array.isArray(v) && v.length >= from && v.length <= to && v.every((x) => num(x, a, b)),
  only = (o, keys) =>
    !!o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).every((k) => keys.includes(k));
function readPart(q) {
  if (!q || !Object.hasOwn(FORMS, q.form) || !only(q, ['form', 'c', 'm', 'at', 'turn', 'twice', ...FORMS[q.form]]))
    return null;
  const { form, c, m = 'plastic', at = [0, 0, 0], turn = [0, 0, 0], twice = false } = q;
  if (
    !/^#[0-9a-f]{6}$/.test(c) ||
    !STUFF.includes(m) ||
    !nums(at, 3, 3, -3, 3) ||
    !nums(turn, 3, 3, -7, 7) ||
    typeof twice !== 'boolean'
  )
    return null;
  const rows = (from, to, n1, n2) =>
      Array.isArray(q.p) && q.p.length >= from && q.p.length <= to && q.p.every((r) => nums(r, n1, n2, -3, 3)),
    fits =
      form === 'lathe'
        ? rows(2, 40, 2, 4) && (q.sides === undefined || num(q.sides, 3, 64))
        : form === 'tube'
          ? rows(2, 40, 3, 3) && num(q.r, 0.0005, 0.5)
          : form === 'mesh'
            ? !twice && !!meshOf(q.d)
            : form === 'plate'
              ? rows(3, 80, 2, 2) && num(q.d, 0.0005, 1)
              : nums(q.s, 3, 3, 0.0005, 3) && (q.r === undefined || num(q.r, 0, 1));
  return fits ? structuredClone({ ...q, m, at, turn, twice }) : null;
}
/** Checks a description and fills in what may be left out. null if anything is not as described above. */
export function readItem(d) {
  if (
    !only(d, KEYS) ||
    d.v !== 1 ||
    !word(d.id) ||
    !d.name ||
    typeof d.name !== 'object' ||
    !Object.keys(d.name).length ||
    Object.keys(d.name).length > 40 ||
    !Object.values(d.name).every((s) => typeof s === 'string' && s && s.length <= 40)
  )
    return null;
  const { id, name, covers = [], when = null, look = null } = d,
    l = look === null ? null : readLook(look),
    place = l ? l.slot : d.place;
  if (
    (look !== null && (!l || d.parts || (d.place && d.place !== l.slot))) ||
    !PLACES.includes(place) ||
    (when !== null && !word(when)) ||
    !Array.isArray(covers) ||
    !covers.every((p) => p === 'hair' || PLACES.includes(p))
  )
    return null;
  const parts = look
    ? null
    : Array.isArray(d.parts) && d.parts.length && d.parts.length <= MOST
      ? d.parts.map(readPart)
      : [null];
  if (
    parts?.includes(null) ||
    (parts?.length > 1 && parts.some((q) => q.form === 'mesh')) ||
    (parts?.[0].form === 'mesh' && !sits(place, parts[0])) ||
    !!d.held !== (place === 'hand') ||
    (d.held && !only(d.held, HELD))
  )
    return null;
  const held = place === 'hand' ? readHeld({ v: 1, id, name, when, ...d.held }) : null;
  if (place === 'hand' && !held) return null;
  return { v: 1, id, name: { ...name }, place, covers: [...covers], when, held, look, parts };
}
/** Where a model someone brings may be, for each place of our standing figure: the box it has to lie in, and how large it must be at least. 'top' is missing: sleeves have to move with the arms, which a stiff model cannot. */
export const ZONES = {
  head: [[-0.42, 1.42, -0.42], [0.42, 2.3, 0.42], 0.08],
  face: [[-0.22, 1.42, -0.2], [0.22, 1.9, 0.32], 0.04],
  neck: [[-0.35, 0.85, -0.3], [0.35, 1.68, 0.35], 0.04],
  back: [[-0.6, 0.55, -0.75], [0.6, 2.1, 0.3], 0.1],
  waist: [[-0.45, 0.6, -0.4], [0.45, 1.25, 0.4], 0.04],
  hand: [[-1.2, -1.2, -1.2], [1.2, 1.7, 1.2], 0.03],
  feet: [[-0.16, -0.56, -0.2], [0.16, 0.12, 0.32], 0.1]
};
/** The box around a mesh part as it is worn: [lowest, highest]. */
export function boxOf({ d, at, turn }) {
  const m = meshOf(d),
    T = turnedBy(turn),
    low = [Infinity, Infinity, Infinity],
    high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < m.position.length; i += 3)
    T([m.position[i], m.position[i + 1], m.position[i + 2]]).forEach((v, k) => {
      low[k] = Math.min(low[k], v + at[k]);
      high[k] = Math.max(high[k], v + at[k]);
    });
  return [low, high];
}
/** Does it lie where such a thing is worn, and is it neither far too large nor far too small? */
export function sits(place, part) {
  const z = ZONES[place];
  if (!z) return false;
  const [low, high] = boxOf(part);
  return (
    low.every((v, k) => v >= z[0][k] - 1e-4 && high[k] <= z[1][k] + 1e-4) &&
    Math.max(...high.map((v, k) => v - low[k])) >= z[2] &&
    (place !== 'feet' || low[1] < -0.38)
  );
} // a shoe reaches the foot
/** Things travel between people as a short code, 'thing.<id>'. The id comes from the description itself, so the same thing has the same id everywhere. */
export const codeOf = (id) => 'thing.' + id,
  idOf = (code) => /^thing\.([0-9a-f]{20})$/.exec(typeof code === 'string' ? code : '')?.[1] ?? null;
/** Where things can be worn: every place once, and each hand on its own. */
export const SPOTS = [...PLACES.filter((p) => p !== 'hand'), 'left', 'right'];
export const nameOf = (item, lang = 'en') => item.name[lang.slice(0, 2)] ?? item.name.en ?? Object.values(item.name)[0];

/** What someone has with them. items: read descriptions. Nothing is stored here: read chosen and used, and give them back next time.
 *  Tapping something wears it and pushes aside what is in its place. Tapping it again takes it off. */
export function createBag(items, { chosen = [], used = [] } = {}) {
  let all,
    now = {},
    no = new Set();
  const load = (items, c, u) => {
    all = new Map(items.map((i) => [i.id, i]));
    const known = (ids) => ids.filter((id) => all.has(id));
    chosen = known(c);
    used = known(u);
  };
  load(items, chosen, used);
  const takes = (i) => [i.place, ...i.covers].filter((p) => p !== 'hair' && p !== 'hand'),
    recent = (i) => {
      const k = used.indexOf(i.id);
      return k < 0 ? Infinity : k;
    },
    suits = (i) => !!i.when && !!now[i.when] && i.own !== false; // own: false is something that lies there to be taken
  /** In this order, whatever still has room: one thing for a place, and as many in the hands as there are hands. */
  const room = (list) => {
    const full = new Set(),
      held = new Map(share(list.filter((i) => i.held).map((i) => i.held)).map((h) => [h.held.id, h.side])),
      out = [];
    for (const i of list) {
      const t = takes(i);
      if (t.some((p) => full.has(p)) || (i.held && !held.has(i.id))) continue;
      for (const p of t) full.add(p);
      out.push({ item: i, side: held.get(i.id) ?? null });
    }
    return out;
  };
  const B = {
    /** When something was added or came back from the server. What was refused for this moment stays refused. */
    set(items, { chosen: c = chosen, used: u = used } = {}) {
      load(items, c, u);
    },
    get items() {
      return [...all.values()];
    },
    get chosen() {
      return [...chosen];
    },
    get used() {
      return [...used];
    },
    suits,
    /** What is on right now: [{ item, side }]. First what was chosen, then what comes out by itself where there is still room. */
    on() {
      const own = chosen.map((id) => all.get(id)),
        done = new Set(own.filter(suits).map((i) => i.place)),
        more = B.items
          .filter((i) => suits(i) && !chosen.includes(i.id) && !no.has(i.id))
          .sort((a, b) => (recent(a) === recent(b) ? 0 : recent(a) - recent(b)));
      return room([...own, ...more.filter((i) => !done.has(i.place) && done.add(i.place))]); // by itself only one for each place, in the hands too: nobody needs two for the same rain
    },
    has(id) {
      return B.on().some((x) => x.item.id === id);
    },
    tap(id) {
      const i = all.get(id);
      if (!i) return false;
      if (B.has(id)) {
        chosen = chosen.filter((x) => x !== id);
        if (suits(i)) for (const x of B.items) if (x.place === i.place && x.when === i.when) no.add(x.id);
        /* not the next one like it */ return false;
      }
      used = [id, ...used.filter((x) => x !== id)];
      if (suits(i) && no.has(id)) {
        for (const x of B.items) if (x.place === i.place && x.when === i.when) no.delete(x.id);
        if (B.has(id)) return true; /* put away for this moment only, so it comes back for this moment only */
      }
      no.delete(id);
      chosen = room([i, ...chosen.filter((x) => x !== id).map((x) => all.get(x))]).map((x) => x.item.id);
      return true;
    },
    /** Takes off whatever is in these places, for things that are kept elsewhere. */
    clear(places) {
      chosen = chosen.filter((id) => !takes(all.get(id)).some((p) => places.includes(p)));
    },
    /** The words that are true at the moment, such as { rain: true }. */
    moment(words) {
      now = { ...words };
      no = new Set([...no].filter((id) => all.has(id) && suits(all.get(id))));
    },
    /** For the only button on the screen: what suits best right now, or else what was last in the hands. What goes in the hand comes first, that is what people put away and take again. It stays the same whether it is on or not. */
    first() {
      return (
        B.items
          .filter(suits)
          .sort((a, b) => !!b.held - !!a.held || (recent(a) === recent(b) ? 0 : recent(a) - recent(b)))[0] ??
        used.map((id) => all.get(id)).find((i) => i.held) ??
        null
      );
    },
    /** For showing: what suits comes first, then what was used last, then the rest as it was. */
    list({ place = null, text = '', only = () => true } = {}) {
      const q = text.trim().toLocaleLowerCase();
      return B.items
        .filter(
          (i) =>
            only(i) &&
            (!place || i.place === place || i.covers.includes(place)) &&
            (!q || Object.values(i.name).some((n) => n.toLocaleLowerCase().includes(q)))
        )
        .map((i, k) => [i, k])
        .sort(([a, j], [b, k]) => suits(b) - suits(a) || (recent(a) === recent(b) ? 0 : recent(a) - recent(b)) || j - k)
        .map(([i]) => i);
    }
  };
  return B;
}
