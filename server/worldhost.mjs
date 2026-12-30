// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// Serve a world without changing its code.
// The adapter is inserted only while the start page is served; on disk the world stays the way its creator wrote it.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { resolveIn, sendFile } from './static.mjs';

export function injectAdapter(html, world, shellOrigin) {
  for (const [from, to] of Object.entries(world.host.rewrite || {})) html = html.replaceAll(from, to);
  const cfg = JSON.stringify({
    id: world.id,
    frame: world.frame,
    games: world.games ?? [],
    bounds: world.bounds,
    ...(world.area && { area: world.area }),
    shell: shellOrigin
  }).replace(/</g, '\\u003c');
  const tag = `<script type="application/json" id="web3d-config">${cfg}</script>\n${world.host.adapter === false ? '' : `<script type="module" src="/_web3d/worlds/${world.id}/adapter.js"></script>\n`}`;
  // Before the first module of the world but after the import map: this way the adapter is already listening when the world starts.
  const map = /<script[^>]*type="importmap"[^>]*>[\s\S]*?<\/script>/i.exec(html);
  if (map) {
    const at = map.index + map[0].length;
    return html.slice(0, at) + '\n' + tag + html.slice(at);
  }
  return html.replace(/<head[^>]*>/i, (m) => m + '\n' + tag);
}

export function createWorldHost({ world, root, home, shellOrigin }) {
  // The hosted copy may only talk to itself: no analytics, no multiplayer server of its own, no foreign scripts.
  const csp = [
    "default-src 'self' data: blob:",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob:",
    "style-src 'self' 'unsafe-inline'",
    "connect-src 'self' data: blob:",
    "worker-src 'self' blob:",
    `frame-ancestors ${shellOrigin}`,
    "form-action 'none'",
    "base-uri 'self'"
  ].join('; ');
  const headers = {
    'content-security-policy': csp,
    'referrer-policy': 'no-referrer',
    'permissions-policy': 'microphone=(), camera=(), geolocation=()'
  };
  const mounts = [
    ['/_web3d/worlds/', path.join(home, 'worlds')],
    ['/_web3d/sdk/', path.join(home, 'sdk')]
  ];
  for (const [url, dir] of Object.entries(world.host.mounts || {})) mounts.push([url, path.resolve(home, dir)]);
  return http.createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405).end();
      return;
    }
    const p = req.url.split('?')[0];
    for (const [url, dir] of mounts)
      if (p.startsWith(url)) {
        const f = resolveIn(dir, p.slice(url.length));
        if (f) sendFile(req, res, f, headers);
        else res.writeHead(404).end();
        return;
      }
    if (p === '/' || p === '/index.html') {
      let html;
      try {
        html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
      } catch {
        res.writeHead(503).end('This world is missing on disk.');
        return;
      }
      res.writeHead(200, { ...headers, 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(injectAdapter(html, world, shellOrigin));
      return;
    }
    const f = resolveIn(root, p),
      patch = f && world.host.patch?.[p];
    if (patch) {
      // the one line a creator would add themselves for the shared clock
      const src = fs.readFileSync(f, 'utf8'),
        ok = src.split(patch.from).length === 2;
      if (!ok) console.warn(`${world.id}: ${p} no longer fits the shared clock, the world runs without it`);
      res.writeHead(200, { ...headers, 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' });
      res.end(ok ? src.replace(patch.from, () => patch.to) : src);
      return;
    }
    if (f) sendFile(req, res, f, headers);
    else res.writeHead(404).end();
  });
}
