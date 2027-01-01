// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// A small server around the rooms: the example worlds, your own world while you build it, and a plain travel page.
// The rooms themselves are in live.mjs and room.mjs.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLive } from './live.mjs';
import { Problems, readManifest } from './manifest.mjs';
import { Passports, Refused } from './passport.mjs';
import { resolveIn, sendFile } from './static.mjs';
import { createWorldHost } from './worldhost.mjs';

const HOME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function examples() {
  const dir = path.join(HOME, 'examples');
  return fs
    .readdirSync(dir)
    .sort()
    .map((d) => path.join(dir, d, 'world.json'))
    .filter((f) => fs.existsSync(f))
    .map((f) => JSON.parse(fs.readFileSync(f, 'utf8')));
}

/** Reads web3d.json next to a world that runs somewhere else, usually on your own development server. */
export async function readWorld(address, id = 'mine') {
  const at = new URL(address),
    file = new URL('web3d.json', at);
  const answer = await fetch(file, { signal: AbortSignal.timeout(10000) }).catch(() => null);
  if (!answer?.ok) throw new Error(`${file} cannot be read (${answer ? answer.status : 'no answer'}).`);
  const json = JSON.parse(await answer.text());
  // The file already names the public address. While you build, the world runs at another one, so that alone is no mistake here.
  const { world, hints } = readManifest(json, URL.canParse(json.url) ? new URL(json.url) : at);
  return { hints, world: { ...world, id, url: at.href } };
}

/**
 * @param o.worlds        worlds this server hosts itself, see examples
 * @param o.remote        worlds that run elsewhere, from readWorld()
 * @param o.db            file of the database, ':memory:' forgets everything at the end
 * @param o.voice         { url, key, secret } of a LiveKit server, or null
 * @param o.publicOrigin  the address in the browser, if it is not http://localhost:port
 */
export async function start({
  port = 4300,
  bind = '127.0.0.1',
  db = ':memory:',
  worlds = examples(),
  remote = [],
  voice = null,
  publicOrigin = null,
  now,
  rules,
  people
} = {}) {
  if (db !== ':memory:') fs.mkdirSync(path.dirname(db), { recursive: true });
  const byId = new Map([...worlds, ...remote].map((w) => [w.id, w])),
    hosts = new Map();
  const passports = new Passports(db, byId, now);
  const server = http.createServer((req, res) =>
    handle(req, res).catch((e) => {
      if (e instanceof Refused) return json(res, e.status, { ok: false, error: e.code });
      console.error(e);
      if (res.headersSent) res.destroy();
      else json(res, 500, { ok: false, error: 'server' });
    })
  );
  const at = await listen(server, port, bind);
  // The travel page is on "localhost", the worlds are on "127.0.0.1". For the browser these are different sites,
  // so a world cannot reach the passport. The same separation holds on web3d.world.
  const origin = publicOrigin ?? `http://localhost:${at}`;
  for (const world of worlds) {
    const host = createWorldHost({ world, root: path.join(HOME, world.host.dir), home: HOME, shellOrigin: origin });
    const p = await listen(host, port === 0 ? 0 : port + world.host.port, bind);
    hosts.set(world.id, { server: host, url: `http://127.0.0.1:${p}/` });
  }
  const live = createLive({ server, passports, worlds: byId, origin, now, rules, people, voice });

  async function handle(req, res) {
    const p = req.url.split('?')[0];
    if (p === '/healthz') return json(res, 200, { ok: true });
    if (p.startsWith('/api/')) return api(req, res, p.slice(5));
    if (req.method !== 'GET' && req.method !== 'HEAD') return void res.writeHead(405).end();
    if (p === '/favicon.ico') return void res.writeHead(204).end();
    // A page of its own, not a connected world: the street to try surfaces for advertising on.
    for (const [at, dir] of [
      ['/examples/ads/', 'examples/ads'],
      ['/three/', 'node_modules/three']
    ]) {
      if (!p.startsWith(at)) continue;
      const f = resolveIn(path.join(HOME, dir), p.slice(at.length) || 'index.html');
      return f
        ? sendFile(req, res, f, {
            'content-security-policy': "frame-ancestors 'none'; object-src 'none'; base-uri 'none'"
          })
        : void res.writeHead(404).end();
    }
    // The SDK may be loaded from any page, as on web3d.world.
    const sdk = p.startsWith('/sdk/v1/'),
      file = sdk
        ? resolveIn(path.join(HOME, 'sdk'), p.slice(8))
        : resolveIn(path.join(HOME, 'local'), p === '/' ? 'index.html' : p.slice(1));
    if (!file) return void res.writeHead(404).end();
    sendFile(
      req,
      res,
      file,
      sdk
        ? { 'access-control-allow-origin': '*', 'cross-origin-resource-policy': 'cross-origin' }
        : {
            'referrer-policy': 'no-referrer',
            'content-security-policy': "frame-ancestors 'none'; script-src 'self'; object-src 'none'; base-uri 'none'"
          }
    );
  }

  async function api(req, res, p) {
    const route = `${req.method} ${p}`,
      done = (r = {}) => json(res, 200, { ok: true, ...r });
    if (route === 'GET worlds')
      return done({
        worlds: [...byId.values()].map(({ host, ...w }) => ({ ...w, url: hosts.get(w.id)?.url ?? w.url }))
      });
    if (req.headers.origin && req.headers.origin !== origin) throw new Refused('origin', 403);
    if (route === 'POST passport') return done(passports.create(await body(req)));
    const pid = passports.auth(/^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1]);
    if (!pid) throw new Refused('no_pass', 401);
    // After every change the rooms look into the passport again: name and world never come from the browser.
    const changed = (r) => {
      live.refresh(pid);
      return done(r);
    };
    switch (route) {
      case 'GET passport':
        return done({ pass: passports.view(pid) });
      case 'PATCH passport':
        return changed({ pass: passports.edit(pid, await body(req)) });
      case 'POST travel': {
        const { world, arrival, at: spot } = await body(req),
          here = spot ? live.here(pid, world, spot) : null;
        if (spot && !here) throw new Refused('too_far', 409);
        return changed(passports.travel(pid, world, arrival, here));
      }
      case 'POST arrived':
        return changed(passports.arrived(pid, (await body(req)).visit));
      case 'POST leave':
        return changed(passports.leave(pid, (await body(req)).visit));
      case 'POST credit':
        return done(passports.credit(pid, await body(req)));
      case 'POST spend':
        return done(passports.spend(pid, await body(req)));
      case 'POST energy':
        return done(passports.energy(pid, await body(req)));
      default:
        throw new Refused('unknown', 404);
    }
  }

  return {
    port: at,
    origin,
    live,
    passports,
    hosts,
    async close() {
      live.close();
      const shut = (s) =>
        new Promise((r) => {
          s.close(r);
          s.closeAllConnections();
        });
      await Promise.all([server, ...[...hosts.values()].map((h) => h.server)].map(shut));
      passports.close();
    }
  };
}

const listen = (server, port, bind) =>
  new Promise((ok, no) => {
    server.once('error', no);
    server.listen(port, bind, () => ok(server.address().port));
  });

function json(res, status, data) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff'
  });
  res.end(JSON.stringify(data));
}

async function body(req) {
  if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new Refused('json_only', 415);
  const parts = [];
  let size = 0;
  for await (const chunk of req) {
    if ((size += chunk.length) > 4096) throw new Refused('too_large', 413);
    parts.push(chunk);
  }
  let value;
  try {
    value = JSON.parse(Buffer.concat(parts).toString('utf8') || '{}');
  } catch {
    throw new Refused('bad_json');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Refused('bad_json');
  return value;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const E = process.env,
    remote = [],
    mine = process.argv.slice(2);
  for (const [i, address] of mine.entries()) {
    try {
      const { world, hints } = await readWorld(address, mine.length > 1 ? `mine-${i + 1}` : 'mine');
      remote.push(world);
      for (const h of hints) console.log(`hint     ${h.where} ${h.say} ${h.fix}`);
    } catch (e) {
      if (e instanceof Problems)
        for (const x of e.list) console.error(`problem  ${x.where} ${x.say}\n         ${x.fix}`);
      else console.error(`problem  ${address}: ${e.message}`);
      process.exit(1);
    }
  }
  const voice =
    E.LIVEKIT_URL && E.LIVEKIT_API_KEY && E.LIVEKIT_API_SECRET
      ? { url: E.LIVEKIT_URL, key: E.LIVEKIT_API_KEY, secret: E.LIVEKIT_API_SECRET }
      : null;
  const app = await start({
    port: Number(E.PORT) || 4300,
    bind: E.BIND || '127.0.0.1',
    db: E.DATA_DIR ? path.join(E.DATA_DIR, 'rooms.sqlite') : ':memory:',
    publicOrigin: E.PUBLIC_ORIGIN?.replace(/\/$/, '') || null,
    remote,
    voice
  });
  console.log(`Open ${app.origin}${remote.length ? '/#' + remote[0].id : ''} in two windows to meet yourself.`);
  const stop = () => app.close().then(() => process.exit(0));
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
