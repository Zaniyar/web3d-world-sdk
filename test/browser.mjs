// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// Two real browsers meet in the example worlds, get into the car and switch on the spot.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { chromium } from 'playwright-core';
import { readWorld, start } from '../server/index.mjs';

const executablePath = process.env.CHROME_PATH,
  browser = await chromium.launch({
    ...(executablePath ? { executablePath } : { channel: 'chrome' }),
    args: ['--no-sandbox', '--enable-unsafe-swiftshader']
  });
let app, dev, sdk;
const errors = [];
async function open(hash) {
  const page = await (await browser.newContext({ viewport: { width: 1000, height: 640 } })).newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto(`${app.origin}/#${hash}`);
  return { page, world: await arrive(page, hash) };
}
/** Close the pages first, otherwise they report the lost connection as an error. */
async function shut() {
  for (const context of browser.contexts()) await context.close();
  await app.close();
  app = null;
}
async function arrive(page, id) {
  await page.waitForFunction(
    (w) => window.shell?.trip?.world.id === w && window.shell.trip.ready && window.shell.trip.pose,
    id,
    { timeout: 60000 }
  );
  const url = await page.evaluate(() => window.shell.trip.world.url);
  return page.frames().find((f) => f.url().startsWith(url));
}
const count = (f, n) => f.waitForFunction((k) => window.web3d.presence.count() === k, n, { timeout: 20000 });

try {
  app = await start({ port: 0 });
  const a = await open('hallo'),
    b = await open('hallo-pur');
  await Promise.all([count(a.world, 1), count(b.world, 1)]);
  console.log('ok  two people in two versions of the square see each other');

  const lamp = a.page.locator('#menu button', { hasText: 'Lamp' }).first(),
    lit = await lamp.getAttribute('aria-pressed');
  await lamp.click();
  await a.page.waitForFunction(
    (was) =>
      [...document.querySelectorAll('#menu button')]
        .find((x) => x.textContent.startsWith('Lamp'))
        .getAttribute('aria-pressed') !== was,
    lit,
    { timeout: 10000 }
  );
  await lamp.click();
  await a.page.locator('#menu button', { hasText: 'Places: Square' }).click();
  console.log("ok  the world's own buttons work from the test page");

  const second = await open('hallo');
  await a.page.selectOption('#hour', '22');
  await Promise.all(
    [a, second].map((x) => x.world.waitForFunction(() => window.web3d.sky?.hour === 22, null, { timeout: 10000 }))
  );
  await second.page.context().close();
  console.log('ok  the time of day turns for everyone in this world');

  await a.world.waitForFunction(() => window.web3d.taxi?.what);
  await a.world.evaluate(() => {
    window.web3d.me.x = -2.5;
    window.web3d.me.z = -3;
  });
  await a.page.waitForTimeout(600);
  await a.world.evaluate(() => window.web3d.board());
  await a.world.waitForFunction(() => window.web3d.taxi.driving);
  const from = await a.world.evaluate(() => window.web3d.taxi.where());
  const guest = await open('hallo-nacht');
  await guest.world.evaluate(() => {
    window.web3d.me.x = -1;
    window.web3d.me.z = -3;
  });
  await guest.page.click('#ride', { timeout: 15000 });
  const inside = await arrive(guest.page, 'hallo');
  await inside.waitForFunction(() => window.web3d.taxi?.seat === 1, null, { timeout: 15000 });
  console.log('ok  someone from the version next door rides along');
  await guest.page.context().close();
  await a.world.evaluate(() => {
    window.web3d.keys.KeyW = true;
  });
  await a.page.waitForTimeout(3000);
  await a.world.evaluate(() => {
    window.web3d.keys.KeyW = false;
  });
  const to = await a.world.evaluate(() => window.web3d.taxi.where());
  assert.ok(Math.hypot(to.x - from.x, to.z - from.z) > 3, 'the car moved');
  await b.world.waitForFunction(() => window.web3d.link.movers().some((t) => t.foreign && t.where()));
  console.log('ok  the car drives, and the world next door sees it');
  if (process.env.SHOTS) {
    fs.mkdirSync(process.env.SHOTS, { recursive: true });
    await a.page.screenshot({ path: `${process.env.SHOTS}/local.png` });
  }

  await a.world.evaluate(() => window.web3d.board());
  await a.page.waitForTimeout(500);
  const before = await a.page.evaluate(() => window.shell.trip.pose);
  await a.page.click('#switch');
  await arrive(a.page, 'hallo-nacht');
  const after = await a.page.evaluate(() => window.shell.trip.pose);
  assert.ok(Math.abs(before.lat - after.lat) < 2e-5 && Math.abs(before.lon - after.lon) < 4e-5, 'same spot');
  await count(b.world, 1);
  console.log('ok  switching on the spot keeps place and company');

  // A world as creators built it on day one. It has to run with every later SDK.
  await shut();
  app = await start({
    port: 0,
    worlds: [JSON.parse(fs.readFileSync(new URL('./frozen/v1/world.json', import.meta.url), 'utf8'))]
  });
  const old = await open((await (await fetch(`${app.origin}/api/worlds`)).json()).worlds[0].id);
  await old.world.waitForFunction(() => window.report?.done, null, { timeout: 60000 });
  assert.deepEqual(await old.world.evaluate(() => window.report.fails), []);
  console.log('ok  the frozen world still runs');

  // A world on somebody's own development server, with the SDK loaded from here
  await shut();
  dev = http.createServer((req, res) => {
    const file = /```json\n(\{\n {2}"web3d"[\s\S]*?\n\})\n```/.exec(
      fs.readFileSync(new URL('../docs/agent.md', import.meta.url), 'utf8')
    )[1];
    if (req.url === '/web3d.json') return res.end(file);
    res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><script type="module">
      import { connect } from '${sdk}/sdk/v1/web3d.js';
      const link = await connect(), [x, z] = link.local(link.arrival.lat, link.arrival.lon);
      window.peers = []; link.on('peers', (m) => { window.peers = m.peers; });
      setInterval(() => link.pose(x, 0, z, 0, 1), 100); link.portalSpot(x, z + 12, 0, 1); link.ready();
    </script>`);
  });
  await new Promise((r) => dev.listen(0, '127.0.0.1', r));
  app = await start({
    port: 0,
    worlds: [],
    remote: [(await readWorld(`http://127.0.0.1:${dev.address().port}/`)).world]
  });
  sdk = app.origin;
  const c = await open('mine'),
    d = await open('mine');
  for (const p of [c, d]) await p.world.waitForFunction(() => window.peers.length === 1, null, { timeout: 20000 });
  assert.equal(await c.page.locator('#done li.yes').count(), 5, 'everything but the portal is ticked');
  console.log('ok  a world on its own address connects to the local server');
  const street = await (await browser.newContext()).newPage();
  street.on('pageerror', (e) => errors.push(String(e)));
  street.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await street.goto(`${app.origin}/examples/ads/?ads`);
  await street.waitForFunction(() => window.street?.ads, null, { timeout: 60000 });
  if (process.env.SHOT) await street.screenshot({ path: process.env.SHOT });
  console.log('ok  the street for advertising runs');
  assert.deepEqual(errors, []);
  console.log('ok  no errors in the console');
} finally {
  await browser.close();
  await app?.close();
  dev?.close();
}
