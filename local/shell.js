// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// A plain travel page: it shows one world in a frame and carries messages between the world and the server.
// The protocol is the same as on web3d.world. Everything the world says appears in the list on the right.
import { distance } from '/sdk/v1/geo.js';
import { Nearby, readRides } from '/sdk/v1/wire.js';

const $ = (id) => document.getElementById(id),
  stage = $('stage');
let token = sessionStorage.getItem('pass'); // per window, so two windows are two people
let worlds = [],
  pass = null,
  trip = null,
  line = null,
  number = 0;
const nearby = new Nearby(),
  waiting = new Map(),
  OFTEN = ['pose', 'drive', 'clock', 'uses', 'progress'];

const api = async (method, path, body) => {
  try {
    const r = await fetch('/api/' + path, {
      method,
      headers: {
        ...(token && { authorization: `Bearer ${token}` }),
        ...(body && { 'content-type': 'application/json' })
      },
      body: body && JSON.stringify(body)
    });
    return await r.json();
  } catch {
    return { ok: false, error: 'offline' };
  }
};
const state = (text) => {
  $('state').textContent = text;
};
const mark = (name) => {
  document.querySelector(`[data-of=${name}]`)?.classList.add('yes');
};
const log = (text) => {
  const box = $('log');
  box.textContent = (box.textContent + text + '\n').slice(-6000);
  box.scrollTop = box.scrollHeight;
};
const brief = () => ({
  id: pass.id,
  name: pass.name,
  lang: pass.lang,
  hue: pass.hue,
  figure: pass.figure,
  energy: pass.energy,
  balance: pass.balance
});
const tell = (m) => trip?.port?.postMessage(m);
function setPass(next) {
  pass = next;
  $('purse').textContent = `${pass.balance} coins, ${pass.energy} % energy`;
  if (document.activeElement !== $('name')) $('name').value = pass.name;
  tell({ type: 'pass', pass: brief() });
}

// ---- The line to the server
const say = (m) => {
  if (line?.readyState === 1) line.send(JSON.stringify(m));
};
const ask = (m) =>
  new Promise((ok) => {
    if (line?.readyState !== 1) return ok({ ok: false, error: 'offline' });
    const n = ++number;
    waiting.set(n, ok);
    say({ ...m, n });
    setTimeout(() => {
      if (waiting.delete(n)) ok({ ok: false, error: 'offline' });
    }, 5000);
  });
function connect() {
  const ws = (line = new WebSocket(location.origin.replace('http', 'ws') + '/live'));
  ws.binaryType = 'arraybuffer';
  ws.onopen = () => {
    nearby.clear();
    say({ t: 'hi', token });
    tell({ type: 'online' });
  };
  ws.onclose = () => {
    for (const ok of waiting.values()) ok({ ok: false, error: 'offline' });
    waiting.clear();
    tell({ type: 'offline' });
    state('Connection lost');
    setTimeout(connect, 1500);
  };
  ws.onmessage = ({ data }) => {
    if (typeof data !== 'string') {
      const list = readRides(data);
      if (!list) return tell({ type: 'peers', peers: nearby.hear(data) });
      for (const p of list) for (const v of driven.values()) if (v.no === p.no) v.pos = p;
      return tell({ type: 'rides', list });
    }
    const m = JSON.parse(data);
    if (m.t === 'answer' || m.t === 'clock') {
      waiting.get(m.n)?.(m);
      waiting.delete(m.n);
      return;
    }
    if (m.t === 'who' || m.t === 'bye') return tell({ type: 'peers', peers: nearby.hear(m) });
    if (m.t === 'room') {
      nearby.clear();
      driven.clear();
      m.rides.forEach(keepRide);
      sky(m.moment);
      state(`In room ${m.id}`);
    }
    if (m.t === 'thing') keepRide(m);
    if (m.t === 'moment') sky(m);
    if (m.pass) setPass(m.pass);
    if (['room', 'wave', 'jump', 'slap', 'set', 'game', 'thing', 'held'].includes(m.t)) tell({ ...m, type: m.t });
  };
}

// ---- Riding along: someone drives next to you in another version of this place and has a seat left
const driven = new Map();
let offer = null;
function keepRide(v) {
  const key = `${v.world}/${v.id}`;
  if (v.by.some(Boolean)) driven.set(key, v);
  else driven.delete(key);
}
function offerRide() {
  const p = trip.pose;
  let next = null;
  for (const v of driven.values()) {
    const driver = nearby.list().find((x) => x.id === v.by.find(Boolean)),
      free = v.by.some((by, i) => !by && !v.what.seats[i].drives);
    if (v.world !== trip.world.id && driver && free && v.pos.v < 3 && distance(p.lat, p.lon, v.pos.lat, v.pos.lon) < 12)
      next = { world: v.world, id: v.id, name: driver.name };
  }
  if (next?.id === offer?.id && next?.world === offer?.world && next?.name === offer?.name) return;
  offer = next;
  tell({ type: 'offer', world: offer?.world, id: offer?.id ?? null });
  $('ride').hidden = !offer;
  $('ride').textContent = offer ? `Ride along with ${offer.name}` : '';
}
async function rideAlong({ world, id }) {
  if (offer?.world !== world || offer.id !== id) return;
  const p = trip.pose,
    r = await ask({ t: 'book', visit: trip.visit, world, id }); // the seat stays reserved while that world loads
  if (r.ok) await travel(world, { lat: p.lat, lon: p.lon, bearing: p.bearing }, { id, seat: r.seat });
  else state(`No seat: ${r.error}`);
}

// ---- Time of day: for everyone ("shared") or only for this window ("any"), as the world says in its description
function sky({ hour = null, month = null } = {}) {
  if (trip?.world.moment?.time !== 'shared' && trip?.world.moment?.month !== 'shared') return;
  $('hour').value = hour ?? '';
  tell({ type: 'moment', hour, month });
}
async function turn(hour) {
  if (trip.world.moment?.time !== 'shared') return tell({ type: 'moment', hour, month: null });
  const r = await ask({ t: 'moment', visit: trip.visit, hour });
  if (!r.ok) state(r.error === 'held' ? `Someone just changed the time, try again in ${r.wait} s` : r.error);
}

// ---- The world's own buttons (link.menu). On web3d.world they are in the round menu, here they are plain buttons.
function buttons(items) {
  const one = (x, id, sub, before = '') => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = before + x.label + (x.key ? ` (${x.key})` : '');
    if ('on' in x) b.setAttribute('aria-pressed', x.on);
    b.onclick = () => tell({ type: 'menu', id, sub });
    return b;
  };
  $('menu').replaceChildren(
    ...items.flatMap((x) => (x.list ? x.list.map((y) => one(y, x.id, y.id, `${x.label}: `)) : [one(x, x.id)]))
  );
}

// ---- Travelling
/** @param spot { lat, lon, bearing }: switch to another world exactly where the traveller stands
 *  @param ride { id, seat }: a seat that is reserved in that world */
async function travel(id, spot = null, ride = null) {
  const world = worlds.find((w) => w.id === id),
    r = await api('POST', 'travel', { world: id, ...(spot && { at: spot }) });
  if (!r.ok) {
    log(`! travel: ${r.error}`);
    state(r.error === 'too_far' ? 'That world is not built at this spot' : r.error);
    $('world').value = trip?.world.id ?? id;
    return;
  }
  for (const li of document.querySelectorAll('#done li')) li.classList.remove('yes');
  $('log').textContent = '';
  buttons([]);
  const frame = document.createElement('iframe'),
    a = r.arrival;
  frame.title = world.name;
  frame.allow = 'xr-spatial-tracking; fullscreen; gamepad; autoplay';
  frame.sandbox = 'allow-scripts allow-same-origin allow-pointer-lock allow-popups allow-forms';
  frame.src = `${world.url}#web3d=${a.lat},${a.lon},${a.bearing}`;
  trip?.port?.close();
  trip = { world, frame, visit: r.visit, arrival: a, spot, ride, port: null, pose: null, ready: false };
  offer = null;
  $('ride').hidden = true;
  stage.replaceChildren(frame);
  $('world').value = id;
  $('hour').value = '';
  $('hour').disabled = !['any', 'shared'].includes(world.moment?.time);
  history.replaceState(null, '', '#' + id);
  $('second').href = '/#' + id;
  setPass(r.pass);
  state(`Loading ${world.name}`);
}
addEventListener('message', (e) => {
  const t = trip;
  if (
    !t ||
    t.port ||
    e.source !== t.frame.contentWindow ||
    e.origin !== new URL(t.world.url).origin ||
    e.data?.type !== 'web3d:hello'
  )
    return;
  const channel = new MessageChannel();
  t.port = channel.port1;
  t.port.onmessage = (m) => {
    if (t === trip) hear(t, m.data);
  };
  mark('hello');
  e.source.postMessage(
    {
      type: 'web3d:connect',
      world: {
        id: t.world.id,
        frame: t.world.frame,
        games: t.world.games ?? [],
        bounds: t.world.bounds,
        ...(t.world.area && { area: t.world.area })
      },
      arrival: t.arrival,
      pass: brief(),
      top: 0
    },
    e.origin,
    [channel.port2]
  );
});

// ---- What the world says
async function hear(t, m) {
  if (!m || typeof m !== 'object') return;
  const { type, n, ...rest } = m,
    answer = (value) => {
      if (n && t === trip) tell({ type: 'result', n, value });
    };
  if (!OFTEN.includes(type)) log(`${type} ${JSON.stringify(rest)}`.slice(0, 300));
  switch (type) {
    case 'ready': {
      if (t.ready) return;
      t.ready = true;
      mark('ready');
      const r = await api('POST', 'arrived', { visit: t.visit });
      if (r.ok) setPass(r.pass);
      if (t.spot) tell({ type: 'place', ...t.spot });
      if (t.ride) tell({ type: 'seat', ...t.ride });
      t.frame.focus();
      return;
    }
    case 'fail':
      return state(`The world cannot run: ${String(rest.reason).slice(0, 200)}`);
    case 'progress':
      return state(String(rest.text).slice(0, 120));
    case 'uses':
      if (rest.name === 'peers') mark('peers');
      return;
    case 'spot':
      return mark('spot');
    case 'portal': {
      mark('portal');
      const next = worlds[(worlds.indexOf(t.world) + 1) % worlds.length];
      return travel(worlds.some((w) => w.id === rest.to) ? rest.to : next.id);
    }
    case 'menu':
      return buttons(rest.items ?? []);
    case 'figures':
      return answer({ ok: true, list: [] });
    case 'avatar':
    case 'life':
      return answer({ ok: false, error: 'missing' });
    case 'offer':
      return state(`On Web3D.World, a window with the figure "${String(rest.key).slice(0, 41)}" opens here`);
    case 'clock':
      return answer(await ask({ t: 'clock' }));
    case 'pose':
      t.pose = rest;
      mark('pose');
      say({ t: 'pos', visit: t.visit, ...rest });
      return offerRide();
    case 'ride':
      return rideAlong(rest);
    case 'drive':
      return say({ t: 'drive', visit: t.visit, ...rest });
    case 'jump':
    case 'duck':
    case 'bare':
    case 'moves':
      return say({ t: type, visit: t.visit, ...rest });
    case 'slap':
    case 'share':
    case 'play':
    case 'thing':
    case 'sit':
    case 'rise':
    case 'state': {
      const { t: _, n: __, ...value } = await ask({ ...rest, t: type, visit: t.visit });
      if (!value.ok) log(`! ${type}: ${value.error}`);
      return answer(value);
    }
    case 'credit':
    case 'spend':
    case 'energy': {
      const r = await api('POST', type, { ...rest, visit: t.visit });
      if (r.ok) setPass({ ...pass, balance: r.balance ?? pass.balance, energy: r.energy ?? pass.energy });
      else log(`! ${type}: ${r.error}`);
      return answer(r);
    }
  }
}

// ---- Start
$('world').onchange = (e) => travel(e.target.value);
$('switch').onclick = () => {
  const p = trip?.pose,
    here =
      p &&
      worlds.filter(
        (w) =>
          w !== trip.world &&
          p.lat >= w.bounds.south &&
          p.lat <= w.bounds.north &&
          p.lon >= w.bounds.west &&
          p.lon <= w.bounds.east
      )[0];
  if (here) travel(here.id, { lat: p.lat, lon: p.lon, bearing: p.bearing });
  else state('No other world is built at this spot');
};
$('hour').onchange = (e) => turn(e.target.value === '' ? null : Number(e.target.value));
$('ride').onclick = () => offer && rideAlong(offer);
$('name').onchange = async (e) => {
  const r = await api('PATCH', 'passport', { name: e.target.value });
  if (r.ok) setPass(r.pass);
};
worlds = (await api('GET', 'worlds')).worlds;
for (const w of worlds) $('world').add(new Option(w.name, w.id));
let r = token ? await api('GET', 'passport') : null;
if (!r?.ok) {
  r = await api('POST', 'passport', {});
  token = r.token;
  sessionStorage.setItem('pass', token);
}
setPass(r.pass);
connect();
const wanted = location.hash.slice(1);
await travel(worlds.some((w) => w.id === wanted) ? wanted : worlds[0].id);
window.shell = {
  get trip() {
    return trip;
  },
  travel
};
