// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// web3d.json: with this one file next to the world, creators describe it, show that the site is theirs, and give their consent.
// The messages are written so that an AI agent can fix the problem without asking back.
import { checkLook } from '../sdk/look.js';
import { AREA, boundsOf, circle, inArea, readArea } from '../sdk/area.js';
import { fitGrid, GRID, gridAt } from '../sdk/grid.js';
import { readRace } from '../sdk/course.js';
import { distance, toLocal } from '../sdk/geo.js';
import { CERTAINTY, STYLES, TURNS } from '../sdk/variant.js';
import { GUEST } from './passport.mjs';
export const TERMS = 1,
  RADIUS = [50, 25000];
const AGES = [0, 6, 12, 16];
/** Games on foot that a world can allow with one entry. The rules run on our server, the SDK draws them. */
export const GAMES = ['tag', 'hunt'];
/** How many figures a world may offer its visitors. */
export const FIGURES = 12;
/** What people can do in a world. Without an entry they walk. */
export const CAN = ['walk', 'drive', 'ride', 'fly'];

export class Problems extends Error {
  constructor(step, list) {
    super(list[0]?.say ?? step);
    this.step = step;
    this.list = list;
  }
}
export const problem = (where, say, fix) => ({ where, say, fix });

/** The address of the world as we keep it: without anchor, without index.html. */
export function addressOf(input, ownHost = null) {
  let u;
  try {
    u = new URL(String(input ?? '').trim());
  } catch {
    u = null;
  }
  if (!u || !['https:', 'http:'].includes(u.protocol))
    throw new Problems('address', [
      problem(
        'address',
        'This is not a web address.',
        'Enter the full public address of the world, starting with https://.'
      )
    ]);
  if (u.href.length > 300)
    throw new Problems('address', [
      problem(
        'address',
        'The address is longer than 300 characters.',
        'Use a shorter address without tracking parameters.'
      )
    ]);
  if (u.username || u.password)
    throw new Problems('address', [
      problem('address', 'The address contains a user name or password.', 'Use the public address without credentials.')
    ]);
  // In the browser, a world on our own address could reach the passport.
  if (ownHost && (u.hostname === ownHost || u.hostname.endsWith('.' + ownHost)))
    throw new Problems('address', [
      problem('address', 'Worlds on our own address cannot be listed.', 'Host the world on your own address.')
    ]);
  u.hash = '';
  u.pathname = u.pathname.replace(/\/index\.html?$/i, '/');
  return u;
}
export const keyOf = (u) => u.host + u.pathname.replace(/\/$/, '') + u.search;
export const fileOf = (u) => {
  const f = new URL('web3d.json', u);
  f.search = '';
  return f;
};

const clean = (v) =>
  String(v)
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, (c) => (c === '\u200d' || c === '\u200c' ? c : ' '))
    .replace(/\s+/g, ' ')
    .trim(); // removes direction marks and invisible characters, keeps the joiners that Hindi and Persian need
const zone = (z) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: z });
    return typeof z === 'string';
  } catch {
    return false;
  }
};
const region = (c, l) => {
  try {
    const n = new Intl.DisplayNames(l, { type: 'region', fallback: 'none' }).of(c);
    return n || null;
  } catch {
    return null;
  }
};
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/** Metres per degree at this latitude (WGS84). */
export const metres = (lat) => {
  const p = (lat * Math.PI) / 180;
  return {
    kx: 111412.84 * Math.cos(p) - 93.5 * Math.cos(3 * p),
    ky: 111132.92 - 559.82 * Math.cos(2 * p) + 1.175 * Math.cos(4 * p)
  };
};

/** Turns the simple data given by the creator into the grid that SDK and server calculate with. */
export function frameOf({ lat, lon, x = 0, z = 0, unit = 1, north = 0, mirrored = false }) {
  const a = (north * Math.PI) / 180,
    s = Math.sin(a),
    c = Math.cos(a),
    m = mirrored ? -1 : 1,
    r = (v) => +(v / unit).toFixed(9) + 0;
  return { lat0: lat, lon0: lon, ...metres(lat), ax: [r(c), r(s * m)], az: [r(s), r(-c * m)], ox: x, oz: z, unit };
}

/** The same for a world larger than a city, from points of its own map. map: { lat, lon, x, z, unit }, x and z may be null. Returns { frame } or { say, fix }. */
export function frameOfPoints(points, map) {
  const r = fitGrid(points),
    miss =
      'Let your world work out the points with the same function that places its buildings, for a grid of 8 by 8 points over the whole area.';
  if (!r) return { say: 'do not span an area.', fix: miss };
  if (r.off * map.unit > GRID.off)
    return {
      say: `do not fit together: point ${r.worst} (${points[r.worst].slice(0, 2).join(', ')}) is ${Math.round(r.off * map.unit)} m away from where the others put it.`,
      fix: 'Correct it, or ' + miss[0].toLowerCase() + miss.slice(1)
    };
  const [x, z, xn, xe, zn, ze] = gridAt(r.grid, map.lat, map.lon),
    { kx, ky } = metres(map.lat),
    ax = [xe / kx, xn / ky],
    az = [ze / kx, zn / ky],
    unit = 1 / Math.sqrt(Math.abs(ax[0] * az[1] - ax[1] * az[0]));
  if (!Number.isFinite(unit) || Math.abs(unit / map.unit - 1) > 0.05)
    return {
      where: 'connect.map.unit',
      say: `is ${map.unit}, but by connect.map.points one unit of your scene is ${Number.isFinite(unit) ? +unit.toPrecision(4) : 'no'} m at the map point.`,
      fix: 'Set unit to that value, so that people have the right size. In a Web Mercator map it is the cosine of the latitude, unless you scale the map yourself.'
    };
  if (map.x !== null && Math.hypot(map.x - x, map.z - z) * map.unit > 20)
    return {
      where: 'connect.map',
      say: `puts the map point at x ${map.x}, z ${map.z}, but by connect.map.points it is at x ${x.toFixed(1)}, z ${z.toFixed(1)}.`,
      fix: 'Leave out x and z, or correct them.'
    };
  const bend = Math.max(
    ...points.map((p) => {
      const [, , a, b, c, d] = gridAt(r.grid, p[0], p[1]),
        m = metres(p[0]);
      return Math.abs(map.unit * Math.sqrt(Math.abs(a * d - b * c) / m.kx / m.ky) - 1);
    })
  );
  return { bend, frame: { lat0: map.lat, lon0: map.lon, kx, ky, ax, az, ox: x, oz: z, unit: map.unit, grid: r.grid } };
}

/** Checks the file and names all mistakes at once. Returns { world, listed }. world already has the shape the rest of the platform knows. */
export function readManifest(j, url, { now = Date.now(), linkOnly = false } = {}) {
  const out = [],
    hints = [],
    bad = (where, say, fix) => {
      out.push(problem('web3d.json: ' + where, say, fix));
      return null;
    };
  if (!isObj(j))
    throw new Problems('file', [
      problem('web3d.json', 'The file must contain one JSON object.', 'Start from the example in the guide.')
    ]);
  const text = (v, where, max) => {
    if (typeof v !== 'string' || !clean(v)) return bad(where, 'is missing or not a text.', 'Add a short text.');
    const t = clean(v);
    return t.length <= max ? t : bad(where, `is ${t.length} characters long, ${max} are allowed.`, 'Shorten it.');
  };
  const web = (v, where) => {
    try {
      const u = new URL(v);
      if (u.protocol === 'https:' && !u.username && !u.password && u.href.length <= 300) return u.href;
    } catch {
      /* below */
    }
    return bad(where, 'must be an address that starts with https://.', 'For example your website or a public profile.');
  };
  const num = (v, where, lo, hi, what) =>
    typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi
      ? v
      : bad(where, `must be a number from ${lo} to ${hi}.`, what);
  const list = (v, where, lo, hi, fix = 'See the example in the guide.') =>
    Array.isArray(v) && v.length >= lo && v.length <= hi
      ? v
      : (bad(
          where,
          v === undefined
            ? `is missing. It must be a list with ${lo} to ${hi} entries.`
            : `must be a list with ${lo} to ${hi} entries.`,
          fix
        ) ?? []);

  if (j.web3d !== 1) bad('web3d', 'must be the number 1.', 'Add "web3d": 1. It is the version of this format.');
  let same = false;
  try {
    same = keyOf(addressOf(j.url)) === keyOf(url);
  } catch {
    /* below */
  }
  if (!same) bad('url', `must be the address of this world: ${url.href}`, `Set "url": "${url.href}".`);
  if (j.listed !== undefined && typeof j.listed !== 'boolean')
    bad('listed', 'must be true or false.', 'false means: check only, do not publish. Leave it out to publish.');
  const name = text(j.name, 'name', 80),
    about =
      typeof j.about === 'string'
        ? { en: text(j.about, 'about', 400) }
        : {
            en: text(j.about?.en, 'about.en', 400),
            ...Object.fromEntries(
              Object.keys(GUEST)
                .filter((l) => l !== 'en' && j.about?.[l] !== undefined)
                .map((l) => [l, text(j.about[l], `about.${l}`, 400)])
            )
          };
  about.de ??= about.en;
  const p = isObj(j.place)
    ? j.place
    : (bad('place', 'is missing.', 'Say which real place this is: name, country, lat, lon, timezone.') ?? {});
  const local = text(p.name, 'place.name', 60),
    code = String(p.country ?? ''),
    en = /^[A-Z]{2}$/.test(code) ? region(code, 'en') : null;
  if (!en)
    bad('place.country', 'must be a two-letter country code.', 'For example "PT" for Portugal or "KE" for Kenya.');
  const lat = num(p.lat, 'place.lat', -85, 85, 'Latitude in degrees, for example 38.7077.'),
    lon = num(p.lon, 'place.lon', -180, 180, 'Longitude in degrees, for example -9.1366.');
  if (!zone(p.timezone)) bad('place.timezone', 'must be a time zone name.', 'For example "Europe/Lisbon".');
  const creator = { name: text(j.creator?.name, 'creator.name', 80), url: web(j.creator?.url, 'creator.url') };
  if (!AGES.includes(j.age))
    bad(
      'age',
      `must be one of ${AGES.join(', ')}.`,
      'The youngest age this world suits. Worlds for adults only are not listed.'
    );
  const style = Array.isArray(j.style) ? [...new Set(j.style)] : [];
  if (style.length < 1 || style.length > 3 || !style.every((x) => STYLES.includes(x)))
    bad(
      'style',
      `must be a list with one to three of: ${STYLES.join(', ')}.`,
      'How the world looks, the most important first, for example ["pixel-art"]. Travellers filter by it.'
    );
  const year = new Date(now).getUTCFullYear(),
    when = (v, where) =>
      Number.isInteger(v) && v !== 0 && v >= -10000 && v <= year + 1000
        ? v
        : bad(where, 'must be a year as a whole number.', 'For example 1902, or -44 for 44 BC.');
  let era = 'today';
  if (j.era !== undefined && j.era !== 'today') {
    if (!isObj(j.era))
      bad(
        'era',
        'must be "today" or the years this world shows.',
        'For example { "from": 1902, "to": 1905, "certainty": "reconstructed" }.'
      );
    else {
      era = { from: when(j.era.from, 'era.from'), to: when(j.era.to, 'era.to'), certainty: j.era.certainty };
      if (era.from !== null && era.to !== null && era.from > era.to)
        bad('era', 'ends before it begins.', 'Swap from and to.');
      if (!CERTAINTY.includes(era.certainty))
        bad(
          'era.certainty',
          `must be one of ${CERTAINTY.join(', ')}.`,
          'documented: follows sources closely. reconstructed: gaps were filled by expertise. imagined: invented.'
        );
    }
  }
  // Optional: the time of day and season the world is built for. Mistakes here stop nothing.
  let moment;
  if (j.moment !== undefined) {
    const m = isObj(j.moment) ? j.moment : {},
      free = (v) => v === 'live' || TURNS.includes(v);
    moment = {
      ...((free(m.time) || /^([01]\d|2[0-3]):[0-5]\d$/.test(m.time)) && { time: m.time }),
      ...((free(m.month) || (Number.isInteger(m.month) && m.month >= 1 && m.month <= 12)) && { month: m.month })
    };
    if (!isObj(j.moment))
      hints.push(
        problem(
          'web3d.json: moment',
          'is not an object and was ignored.',
          'For example { "time": "18:30", "month": 6 }.'
        )
      );
    if (m.time !== undefined && moment.time === undefined)
      hints.push(
        problem('web3d.json: moment.time', 'was ignored.', 'Use "shared", "any", "live" or a time such as "18:30".')
      );
    if (m.month !== undefined && moment.month === undefined)
      hints.push(
        problem('web3d.json: moment.month', 'was ignored.', 'Use "shared", "any", "live" or a number from 1 to 12.')
      );
    if (!Object.keys(moment).length) moment = undefined;
  }
  // Optional: how the ring menu looks over this world. Fixed lists only, never code or pictures from elsewhere.
  let look;
  if (j.look !== undefined) {
    const wrong = checkLook(j);
    for (const x of wrong)
      hints.push(problem('web3d.json: ' + x.split(':')[0], 'was ignored.', `Use ${x.slice(x.indexOf(':') + 2)}.`));
    if (isObj(j.look))
      look = Object.fromEntries(
        Object.entries({
          material: j.look.material,
          shape: j.look.shape,
          font: j.look.font,
          colors: j.look.colors
        }).filter(([k, v]) => v !== undefined && !wrong.some((x) => x.startsWith(`look.${k}:`)))
      );
    if (look && !Object.keys(look).length) look = undefined;
  }
  // Optional: avatars this world offers its visitors. The files are read and checked separately, see listings.mjs.
  let figures;
  if (j.figures !== undefined) {
    const seen = new Set();
    figures = list(
      j.figures,
      'figures',
      0,
      FIGURES,
      `At most ${FIGURES} figures. See "Figures for your visitors" in the guide.`
    ).map((f, i) => {
      const w = `figures[${i}]`,
        id =
          /^[a-z0-9][a-z0-9-]{0,40}$/.test(f?.id ?? '') && !seen.has(f.id)
            ? f.id
            : bad(w + '.id', 'must be unique, in lower case letters, digits and hyphens.', 'For example "knight".');
      seen.add(id);
      let file = null;
      try {
        file = new URL(f?.file, fileOf(url));
      } catch {
        /* below */
      }
      if (
        typeof f?.file !== 'string' ||
        !file ||
        file.origin !== url.origin ||
        !/\.w3a$/.test(file.pathname) ||
        file.href.length > 300
      ) {
        bad(
          w + '.file',
          'must be a .w3a file on the same site as your world.',
          'Convert your VRM file at https://web3d.world/figure and put the result next to web3d.json, for example "figures/knight.w3a".'
        );
        file = null;
      }
      if (typeof f?.leaves !== 'boolean')
        bad(
          w + '.leaves',
          'must be true or false.',
          'true: visitors may keep it when they travel on. false: it is seen only inside your world.'
        );
      return { key: id, name: text(f?.name, w + '.name', 40), file: file?.href, leaves: f?.leaves === true };
    });
    if (!figures.length) figures = undefined;
  }
  // The shared pool for models comes later. The name is reserved, entries have no effect yet.
  if (j.assets !== undefined)
    hints.push(
      problem(
        'web3d.json: assets',
        'is reserved and not active yet. Nothing is shared or loaded.',
        'Leave it out for now.'
      )
    );
  const license =
    j.license === undefined
      ? null
      : { code: text(j.license?.code, 'license.code', 80), data: text(j.license?.data, 'license.data', 200) };
  const c = j.consent,
    day = c?.date;
  if (!isObj(c))
    bad(
      'consent',
      "is missing. Without the creator's consent nothing is published.",
      'Ask the creator. If they agree to the terms in the guide, add "consent": { "by": "their name", "date": "YYYY-MM-DD", "terms": 1 }.'
    );
  else {
    text(c.by, 'consent.by', 120);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day ?? '') || Number.isNaN(Date.parse(day)) || Date.parse(day) > now + 2 * 864e5)
      bad('consent.date', 'must be the day of the consent, not in the future.', 'Format YYYY-MM-DD.');
    if (c.terms !== TERMS)
      bad(
        'consent.terms',
        `must be the number ${TERMS}, the current version of the terms.`,
        'Ask the creator to read the terms in the guide first.'
      );
  }

  const base = {
    name,
    url: url.href,
    place: { local, de: local, en: local, country: { en, de: region(code, 'de') ?? en } },
    about,
    timezone: p.timezone,
    creator,
    license,
    age: j.age,
    style,
    era,
    ...(moment && { moment }),
    ...(look && { look }),
    ...(figures && { figures }),
    listed: true
  };
  if (j.connect === undefined && !linkOnly)
    bad(
      'connect',
      'is missing.',
      'Build in the SDK as the guide describes and add "connect" with map, area, check and arrivals.'
    );
  if (j.connect === undefined) {
    if (out.length) throw new Problems('file', out);
    return {
      listed: j.listed !== false,
      hints,
      world: { ...base, kind: 'link', arrivals: [{ id: 'site', name: local, lat, lon, bearing: 0 }], needs: [] }
    };
  }

  // ---- Connected: grid, arrival points, places
  const k = isObj(j.connect)
      ? j.connect
      : (bad('connect', 'must be an object.', 'See the example in the guide.') ?? {}),
    m = isObj(k.map)
      ? k.map
      : (bad('connect.map', 'is missing.', 'It says which point on Earth lies at which point of your scene.') ?? {}),
    opt = (v, d) => (v === undefined ? d : v);
  const map = {
    lat: num(m.lat, 'connect.map.lat', -85, 85, 'Latitude of the point (x, z).'),
    lon: num(m.lon, 'connect.map.lon', -180, 180, 'Longitude of the point (x, z).'),
    x: num(opt(m.x, 0), 'connect.map.x', -1e7, 1e7, 'x of that point in your scene, usually 0.'),
    z: num(opt(m.z, 0), 'connect.map.z', -1e7, 1e7, 'z of that point in your scene, usually 0.'),
    unit: num(
      opt(m.unit, 1),
      'connect.map.unit',
      0.0001,
      10000,
      'How many metres one unit of your scene is, usually 1.'
    ),
    north: num(
      opt(m.north, 0),
      'connect.map.north',
      -360,
      360,
      'Where north is: 0 means -z, 90 means +x, 180 means +z.'
    ),
    mirrored: opt(m.mirrored, false)
  };
  if (typeof map.mirrored !== 'boolean')
    bad('connect.map.mirrored', 'must be true or false.', 'true only if east and north are swapped like in a mirror.');
  // Optional: points of the creator's own map, for worlds larger than a city. They replace north and mirrored.
  let wide = null;
  if (m.points !== undefined) {
    const P = list(
        m.points,
        'connect.map.points',
        ...GRID.points,
        'Points [lat, lon, x, z] of your own map, best a grid of 8 by 8 over the whole area. See "A whole country" in the guide.'
      ),
      wrong = P.findIndex(
        (p) =>
          !(
            Array.isArray(p) &&
            p.length === 4 &&
            p.every(Number.isFinite) &&
            Math.abs(p[0]) <= 85 &&
            Math.abs(p[1]) <= 180 &&
            Math.abs(p[2]) <= 1e9 &&
            Math.abs(p[3]) <= 1e9
          )
      );
    if (wrong >= 0)
      bad(
        `connect.map.points[${wrong}]`,
        'must be four numbers: latitude, longitude, x and z.',
        'For example [52.37, 4.90, 120700.5, -486300.2].'
      );
    else if (P.length && map.lat !== null && map.lon !== null && map.unit !== null) {
      const r = frameOfPoints(P, { ...map, x: m.x === undefined && m.z === undefined ? null : map.x, z: map.z });
      if (r.say) bad(r.where ?? 'connect.map.points', r.say, r.fix);
      else {
        wide = { frame: r.frame, box: boundsOf([[P.map(([a, b]) => [b, a])]]) };
        if (r.bend > 0.05)
          hints.push(
            problem(
              'web3d.json: connect.map.points',
              `One unit is up to ${Math.round(r.bend * 100)} % longer or shorter at the edge than at the map point, because of the map projection.`,
              'Other travellers look that much too large or too small there. Nothing to do if that is fine for you.'
            )
          );
      }
    }
  }
  const placed = map.lat !== null && map.lon !== null;
  let area = null,
    check = [];
  if (k.area !== undefined) {
    const r = readArea(k.area);
    area = r.area ?? bad('connect.area', r.say, r.fix);
  } else if (k.radius !== undefined) {
    const r = num(k.radius, 'connect.radius', ...RADIUS, 'How far your world reaches from the map point, in metres.');
    if (placed && r !== null) {
      area = circle(map.lat, map.lon, r);
      if (area[0][0].some(([x]) => Math.abs(x) > 180))
        area = bad(
          'connect.radius',
          'The area crosses the date line, which is not supported.',
          'Choose a smaller radius.'
        );
    }
    hints.push(
      problem(
        'web3d.json: connect.radius',
        'A circle is only a rough guess of what you built.',
        'Replace it with connect.area, the outline of your world, and add connect.check. The guide explains both.'
      )
    );
  } else
    bad(
      'connect.area',
      'is missing.',
      'Give the outline of what you built as a GeoJSON Polygon. The guide explains how to work it out.'
    );
  const ready = placed && area !== null,
    far = (a) => {
      if (m.points !== undefined) return distance(map.lat, map.lon, a.lat, a.lon);
      const f = metres(map.lat);
      return Math.hypot((a.lon - map.lon) * f.kx, (a.lat - map.lat) * f.ky);
    };
  const ids = (v, where, set) => {
    if (!/^[a-z0-9][a-z0-9-]{0,40}$/.test(v ?? ''))
      return bad(where, 'must be lower case letters, digits and hyphens.', 'For example "main-square".');
    if (set.has(v)) return bad(where, `"${v}" is used twice.`, 'Every id must be unique.');
    set.add(v);
    return v;
  };
  const spot = (a, where, set) => {
    const s = {
      id: ids(a?.id, where + '.id', set),
      name: text(a?.name, where + '.name', 60),
      lat: num(a?.lat, where + '.lat', -85, 85, 'Latitude in degrees.'),
      lon: num(a?.lon, where + '.lon', -180, 180, 'Longitude in degrees.')
    };
    if (ready && s.lat !== null && s.lon !== null && !inArea(area, s.lat, s.lon))
      bad(where, 'lies outside the area of your world.', 'Correct the coordinates or the outline in connect.area.');
    return s;
  };
  const limit = m.points === undefined ? AREA.reach : AREA.far;
  if (ready && k.area !== undefined) {
    const worst = Math.max(...area.flat(2).map(([lon, lat]) => far({ lat, lon })));
    if (worst > limit) {
      const [x, y] = area[0][0][0],
        swap = Math.abs(x) <= 85 && far({ lat: x, lon: y }) <= limit;
      bad(
        'connect.area',
        swap
          ? 'has latitude and longitude swapped.'
          : `reaches ${Math.round(worst / 1000)} km from the map point, ${limit / 1000} km are allowed.`,
        swap
          ? 'GeoJSON puts the longitude first: [lon, lat].'
          : m.points === undefined
            ? 'Choose a map point in the middle. For a region or a whole country, add connect.map.points, see "A whole country" in the guide.'
            : 'Choose a map point in the middle, or submit the world in several parts.'
      );
    } else if (wide) {
      const a = boundsOf(area),
        b = wide.box;
      if (a.south < b.south - 1e-6 || a.north > b.north + 1e-6 || a.west < b.west - 1e-6 || a.east > b.east + 1e-6)
        bad(
          'connect.map.points',
          'do not reach to the edges of connect.area.',
          `Cover latitude ${a.south} to ${a.north} and longitude ${a.west} to ${a.east}, corners included.`
        );
    }
  }
  const aSet = new Set(),
    pSet = new Set();
  const arrivals = list(k.arrivals, 'connect.arrivals', 1, 12).map((a, i) => ({
    ...spot(a, `connect.arrivals[${i}]`, aSet),
    bearing: num(
      opt(a?.bearing, 0),
      `connect.arrivals[${i}].bearing`,
      0,
      360,
      'Where the traveller looks: 0 north, 90 east.'
    )
  }));
  const places = list(opt(k.places, []), 'connect.places', 0, 20).map((a, i) => ({
    ...spot(a, `connect.places[${i}]`, pSet),
    radius: num(
      a?.radius,
      `connect.places[${i}].radius`,
      3,
      300,
      'Metres around the point in which the stamp is given.'
    )
  }));
  const needs = list(opt(k.needs, ['webgl2']), 'connect.needs', 0, 2);
  if (needs.some((n) => !['webgl2', 'webgpu'].includes(n)))
    bad(
      'connect.needs',
      'may contain "webgl2" and "webgpu".',
      'List "webgpu" only if the world does not run without it.'
    );
  if (k.vr !== undefined && typeof k.vr !== 'boolean')
    bad('connect.vr', 'must be true or false.', 'true if the world has its own WebXR button.');
  if (k.voice !== undefined && k.voice !== 'own' && typeof k.voice !== 'boolean')
    bad(
      'connect.voice',
      'must be false, true or "own".',
      'false: nobody can speak or hear in this world. "own": people only hear others in this world, not those in other worlds at the same place. Leave it out for normal voice.'
    );
  if (k.passages !== undefined && typeof k.passages !== 'boolean')
    bad(
      'connect.passages',
      'must be true or false.',
      'true if rifts and passages may appear at your places. Without it they never do.'
    );
  if (k.shops !== undefined && typeof k.shops !== 'boolean' && k.shops !== 'plain')
    bad(
      'connect.shops',
      'must be true, "plain" or false.',
      'Leave it out (or true) and clothes look as they are, with their logo. "plain": without lettering, and whoever taps a person still sees where a piece is from. false: no shops at all in your world.'
    );
  // If a world says people can drive, the automatic test sits down at the wheel. It needs the keys for that.
  const can = [...new Set(list(opt(k.can, ['walk']), 'connect.can', 1, CAN.length))];
  if (can.some((v) => !CAN.includes(v)))
    bad(
      'connect.can',
      `may contain ${CAN.join(', ')}.`,
      'What visitors can do themselves. Cars that are only scenery do not count.'
    );
  const press = isObj(opt(k.keys, {}))
      ? opt(k.keys, {})
      : (bad('connect.keys', 'must be an object.', 'For example { "enter": "KeyF", "forward": "KeyW" }.') ?? {}),
    key = (v, where) =>
      typeof v === 'string' &&
      /^(Key[A-Z]|Digit\d|Arrow(Up|Down|Left|Right)|Space|Enter|(Shift|Control)(Left|Right))$/.test(v)
        ? v
        : bad(
            where,
            'must be the code of a key.',
            'For example "KeyF", "ArrowUp", "Space" or "Enter", as in KeyboardEvent.code.'
          );
  const keys = {
    enter: key(opt(press.enter, 'KeyF'), 'connect.keys.enter'),
    forward: key(opt(press.forward, 'KeyW'), 'connect.keys.forward')
  };
  // Known points: do they lie in the scene where they lie on Earth? Only then does switching on the spot work.
  if (k.area !== undefined || k.check !== undefined) {
    const grid =
        m.points !== undefined
          ? (wide?.frame ?? null)
          : Object.values(map).every((v) => v !== null) && typeof map.mirrored === 'boolean'
            ? frameOf(map)
            : null,
      few = m.points === undefined ? [1, 3] : [3, 12];
    check = list(
      k.check,
      'connect.check',
      ...few,
      `Add ${few[0] === 1 ? 'one to three' : 'three to twelve'} landmarks: name, their real lat and lon from a map, and x and z of the same point in your scene.`
    ).map((a, i) => {
      const w = `connect.check[${i}]`,
        s = {
          name: text(a?.name, w + '.name', 60),
          lat: num(a?.lat, w + '.lat', -85, 85, 'Latitude from a map, not from your scene.'),
          lon: num(a?.lon, w + '.lon', -180, 180, 'Longitude from a map, not from your scene.')
        },
        x = num(a?.x, w + '.x', -1e7, 1e7, 'x of the same point in your scene.'),
        z = num(a?.z, w + '.z', -1e7, 1e7, 'z of the same point in your scene.');
      if (!grid || [s.lat, s.lon, x, z].includes(null)) return s;
      const [gx, gz] = toLocal(grid, s.lat, s.lon),
        d = far(s),
        off = Math.hypot(gx - x, gz - z) * map.unit;
      s.off = +off.toFixed(1);
      s.far = Math.round(d);
      const most = wide ? 20 : Math.max(20, d * 0.02);
      if (off > most)
        bad(
          w,
          `"${s.name}" is ${Math.round(off)} m away from where connect.map${wide ? '.points' : ''} puts it, at most ${Math.round(most)} m are allowed.`,
          `By connect.map it should be at x ${gx.toFixed(1)}, z ${gz.toFixed(1)} in your scene. Check lat, lon, ${wide ? 'and the function that made the points' : 'unit, north and mirrored'}.`
        );
      else if (off > most / 4)
        hints.push(
          problem(
            'web3d.json: ' + w,
            `"${s.name}" is ${Math.round(off)} m off.`,
            'Travellers who switch between worlds land that far from the same spot. Correct connect.map if you can.'
          )
        );
      return s;
    });
    // A point right next to the map point proves neither scale nor north
    if (ready && grid && check.length && check.every((s) => s.far !== undefined)) {
      const b = boundsOf(area),
        need = Math.min(100, Math.hypot((b.north - b.south) * 111320, (b.east - b.west) * metres(map.lat).kx) / 5);
      if (Math.max(...check.map((s) => s.far)) < need)
        bad(
          'connect.check',
          `has no point at least ${Math.round(need)} m from the map point.`,
          'Add a landmark further away. Only then do scale and north show.'
        );
      if (wide) {
        const span = Math.max(...check.flatMap((s) => check.map((o) => distance(s.lat, s.lon, o.lat, o.lon)))),
          all = distance(b.south, b.west, b.north, b.east);
        if (span < all / 4)
          bad(
            'connect.check',
            `lies within ${Math.round(span / 1000)} km, but your world is ${Math.round(all / 1000)} km across.`,
            'Choose landmarks in different corners of your world.'
          );
      }
    }
  }
  // Optional: a race course. Worlds of the same place with the same course race each other, each in its own look.
  let race = null;
  if (k.race !== undefined) {
    const r = readRace(k.race);
    if (r.say) bad('connect.race', r.say, r.fix);
    else {
      race = r.race;
      const c = r.course,
        w = c.width / 2;
      if (
        area &&
        Array.from({ length: Math.ceil(c.length / 5) }, (_, i) => i * 5).some((s) =>
          [-w, w].some((o) => {
            const p = c.at(s, o);
            return !inArea(area, ...c.from(p.x, p.z));
          })
        )
      )
        bad(
          'connect.race',
          'leaves the area of your world.',
          'Move the course or correct the outline in connect.area.'
        );
    }
  }
  // Optional: games on foot. Without an entry there are none.
  const plays = [
    ...new Set(
      list(
        opt(k.games, []),
        'connect.games',
        0,
        GAMES.length,
        `Leave it out, or list the games you allow: ${GAMES.join(', ')}.`
      )
    )
  ];
  if (plays.some((v) => !GAMES.includes(v)))
    bad('connect.games', `may contain ${GAMES.join(', ')}.`, 'Leave it out if you want no games in your world.');
  if (out.length) throw new Problems('file', out);
  return {
    listed: j.listed !== false,
    hints,
    world: {
      ...base,
      level: 2,
      needs,
      vr: k.vr === true,
      ...((k.voice === false || k.voice === 'own') && { voice: k.voice }),
      ...(k.passages === true && { passages: true }),
      ...(k.shops !== undefined && { shops: k.shops }),
      can,
      ...(can.includes('drive') && { keys }),
      frame: wide?.frame ?? frameOf(map),
      bounds: boundsOf(area),
      area,
      ...(check.length && { check }),
      arrivals,
      places,
      games: [...(race ? [race] : []), ...plays.map((id) => ({ id, rule: id }))]
    }
  };
}

/** May our page show this world in a frame? */
export function framing(headers, origin) {
  const x = String(headers['x-frame-options'] ?? '').trim(),
    csp = [headers['content-security-policy'] ?? []].flat().join(','),
    rules = csp
      .split(',')
      .map((p) => /(?:^|;)\s*frame-ancestors\s+([^;]*)/i.exec(p)?.[1])
      .filter((r) => r !== undefined),
    host = new URL(origin).host;
  const fits = (r) =>
    r
      .trim()
      .split(/\s+/)
      .some((s) => {
        s = s.toLowerCase();
        if (s === '*' || s === 'https:') return true;
        const h = s.replace(/^https:\/\//, '').replace(/\/$/, '');
        return h === host || (h.startsWith('*.') && host.endsWith(h.slice(1)));
      });
  if (rules.some((r) => !fits(r)))
    return problem(
      'HTTP header',
      'Content-Security-Policy: frame-ancestors does not allow our site.',
      `Add ${origin} to frame-ancestors.`
    );
  if (x && !rules.length)
    return problem(
      'HTTP header',
      `X-Frame-Options: ${x.slice(0, 40)} forbids showing the world inside our site.`,
      `Remove X-Frame-Options and send "Content-Security-Policy: frame-ancestors 'self' ${origin}" instead.`
    );
  return null;
}
