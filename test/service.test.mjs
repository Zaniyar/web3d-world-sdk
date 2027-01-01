// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import { after, before, test } from 'node:test';
import { WebSocket } from 'ws';
import { distance, toGeo, toLocal } from '../sdk/geo.js';
import { Nearby } from '../sdk/wire.js';
import { examples, readWorld, start } from '../server/index.mjs';
import { Problems, readManifest } from '../server/manifest.mjs';
import { ticket } from '../server/voice.mjs';

let app,
  time = Date.now();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
before(async () => {
  app = await start({ port: 0, now: () => time });
});
after(() => app.close());

async function api(token, method, path, body, headers = {}) {
  const r = await fetch(`${app.origin}/api/${path}`, {
    method,
    headers: { ...(token && { authorization: `Bearer ${token}` }), 'content-type': 'application/json', ...headers },
    body: body && JSON.stringify(body)
  });
  return r.json();
}
/** A person who has arrived in a world and is connected. */
async function person(name, world) {
  const { token } = await api(null, 'POST', 'passport', { name }),
    { visit } = await api(token, 'POST', 'travel', { world });
  assert.equal((await api(token, 'POST', 'arrived', { visit })).ok, true);
  const ws = new WebSocket(app.origin.replace('http', 'ws') + '/live', { headers: { origin: app.origin } }),
    nearby = new Nearby(),
    waiting = new Map(),
    got = [];
  let n = 0;
  await new Promise((ok, no) => {
    ws.on('open', ok);
    ws.on('error', no);
  });
  ws.on('message', (data, binary) => {
    if (binary) {
      if (data[0] === 1) nearby.hear(data);
      return;
    }
    const m = JSON.parse(data);
    if (m.t === 'answer') waiting.get(m.n)?.(m);
    else if (m.t === 'who' || m.t === 'bye') nearby.hear(m);
    else got.push(m);
  });
  const say = (m) => ws.send(JSON.stringify({ visit, ...m }));
  say({ t: 'hi', token });
  const me = {
    token,
    visit,
    got,
    say,
    peers: () => nearby.list(),
    ask: (m) =>
      new Promise((ok) => {
        waiting.set(++n, ok);
        say({ ...m, n });
      }),
    stand: (lat, lon) => say({ t: 'pos', lat, lon, h: 0, bearing: 0, mode: 'walk' }),
    last: (t) => got.filter((m) => m.t === t).at(-1),
    close: () => ws.close(1000)
  }; // like leaving the page; without a code it counts as a lost connection and the figure stays for a moment
  await wait(100);
  return me;
}
const LAT = 64.1475,
  LON = -21.9345;

test('coordinates: there and back within a centimetre', () => {
  for (const w of examples())
    for (const a of w.arrivals) {
      const [lat, lon] = toGeo(w.frame, ...toLocal(w.frame, a.lat, a.lon));
      assert.ok(distance(lat, lon, a.lat, a.lon) < 0.01, w.id);
    }
});

test('two people in two versions of the same square see each other', async () => {
  const a = await person('Ada', 'hallo'),
    b = await person('Bo', 'hallo-pur');
  a.stand(LAT, LON);
  b.stand(LAT + 1e-5, LON);
  await wait(400);
  assert.deepEqual(
    a.peers().map((p) => [p.name, p.world]),
    [['Bo', 'hallo-pur']]
  );
  assert.deepEqual(
    b.peers().map((p) => p.name),
    ['Ada']
  );
  a.close();
  await wait(300);
  assert.equal(b.peers().length, 0);
  b.close();
});

test('shared values: simultaneous changes are refused, not lost', async () => {
  const a = await person('A', 'hallo'),
    b = await person('B', 'hallo'),
    first = await a.ask({ t: 'share', name: 'gate', value: 1 });
  assert.equal(first.ok, true);
  assert.equal((await b.ask({ t: 'share', name: 'gate', value: 2, base: first.ver })).ok, true);
  const late = await a.ask({ t: 'share', name: 'gate', value: 3, base: first.ver });
  assert.deepEqual([late.error, late.value], ['changed', 2]);
  assert.equal(a.last('set').value, 2);
  a.close();
  b.close();
});

test('vehicles: one seat, one person; no jumps; only the driver steers', async () => {
  const a = await person('A', 'hallo'),
    b = await person('B', 'hallo'),
    at = { lat: LAT, lon: LON, h: 0, bearing: 0 };
  a.stand(LAT, LON);
  b.stand(LAT, LON);
  assert.equal(
    (await a.ask({ t: 'thing', id: 'test-car', what: { type: 'car', at, speed: 30, seats: [{ drives: true }, {}] } }))
      .ok,
    true
  );
  const seats = await Promise.all([a, b].map((p) => p.ask({ t: 'sit', id: 'test-car', seat: 0 })));
  assert.deepEqual(seats.map((r) => r.ok).sort(), [false, true]);
  assert.equal(seats.find((r) => !r.ok).error, 'taken');
  const [driver, other] = seats[0].ok ? [a, b] : [b, a];
  driver.say({ t: 'drive', id: 'test-car', ...at, lat: LAT + 0.01 });
  await wait(200);
  assert.equal(driver.last('held').why, 'too_fast');
  time += 1000;
  driver.say({ t: 'drive', id: 'test-car', ...at, lat: LAT + 1e-4 });
  other.say({ t: 'drive', id: 'test-car', ...at });
  await wait(300);
  assert.ok(Math.abs(other.peers()[0].lat - LAT - 1e-4) < 1e-6, 'whoever sits is where the car is');
  a.close();
  b.close();
});

test('passport: credits are booked once, within limits, and never overdrawn', async () => {
  const p = await person('P', 'hallo'),
    post = (path, key, amount) => api(p.token, 'POST', path, { visit: p.visit, key, amount });
  assert.equal((await api(p.token, 'GET', 'passport')).pass.balance, 25);
  const same = await Promise.all(Array.from({ length: 10 }, () => post('credit', 'find', 10)));
  assert.equal(same.filter((r) => r.booked).length, 1);
  assert.equal((await post('credit', 'big', 11)).error, 'too_much');
  assert.equal((await post('credit', '_stamp', 1)).error, 'bad_key');
  let more = 0;
  for (let i = 0; i < 10; i++) if ((await post('credit', `more-${i}`, 10)).ok) more++;
  assert.equal(more, 5);
  assert.equal((await post('spend', 'ship', 1000)).error, 'not_enough');
  assert.equal((await post('spend', 'ticket', 85)).balance, 0);
  p.close();
});

test('strangers: other sites, wrong tokens and paths outside get nothing', async () => {
  assert.equal((await api(null, 'POST', 'passport', {}, { origin: 'http://evil.example' })).error, 'origin');
  assert.equal((await api('x'.repeat(43), 'GET', 'passport')).error, 'no_pass');
  const raw = (path) =>
    new Promise((r) =>
      http.get({ port: app.port, path }, (s) => {
        s.resume();
        r(s.statusCode);
      })
    );
  for (const path of [
    '/../package.json',
    '/%2e%2e/package.json',
    '/sdk/v1/..%2f..%2fpackage.json',
    '/%zz',
    '/three/../ws/package.json',
    '/three/%2e%2e/ws/package.json',
    '/examples/ads/%2e%2e/hallo/world.json'
  ])
    assert.equal(await raw(path), 404, path);
  const ws = new WebSocket(app.origin.replace('http', 'ws') + '/live', { headers: { origin: 'http://evil.example' } });
  await assert.rejects(
    new Promise((ok, no) => {
      ws.on('open', ok);
      ws.on('error', no);
    })
  );
});

test('voice: a token opens one room, for the microphone only', () => {
  const [head, body, sig] = ticket({ key: 'k', secret: 's' }, 'hallo#1', 7).split('.'),
    { video } = JSON.parse(Buffer.from(body, 'base64url'));
  assert.equal(sig, crypto.createHmac('sha256', 's').update(`${head}.${body}`).digest('base64url'));
  assert.deepEqual([video.room, video.canPublishSources], ['hallo#1', ['microphone']]);
});

const guide = fs.readFileSync(new URL('../docs/agent.md', import.meta.url), 'utf8');
const sample = () => JSON.parse(/```json\n(\{\n {2}"web3d"[\s\S]*?\n\})\n```/.exec(guide)[1]);

test('web3d.json: the example in the guide passes, mistakes are all named at once', () => {
  const good = sample();
  assert.equal(readManifest(good, new URL(good.url)).world.name, 'Lisbon at dusk');
  assert.throws(
    () => readManifest({ ...good, age: 5, style: ['oil'] }, new URL(good.url)),
    (e) => e instanceof Problems && e.list.length === 2 && e.list.every((p) => p.fix)
  );
});

test('your own world joins from a development server', async () => {
  const dev = http.createServer((req, res) => {
    if (req.url === '/web3d.json') res.end(JSON.stringify(sample()));
    else res.writeHead(404).end();
  });
  await new Promise((r) => dev.listen(0, '127.0.0.1', r));
  const address = `http://127.0.0.1:${dev.address().port}/`;
  try {
    const { world } = await readWorld(address),
      own = await start({ port: 0, worlds: [], remote: [world] });
    const { worlds } = await (await fetch(`${own.origin}/api/worlds`)).json();
    assert.deepEqual(
      worlds.map((w) => [w.id, w.url]),
      [['mine', address]]
    );
    await own.close();
    await assert.rejects(readWorld(`${address}missing/`), /cannot be read/);
  } finally {
    dev.close();
  }
});
