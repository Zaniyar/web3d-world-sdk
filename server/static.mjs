// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// Serve files without ever leaving the folder.
import fs from 'node:fs';
import path from 'node:path';

const TYPES = {
  '': 'text/plain; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.mp4': 'video/mp4',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.webmanifest': 'application/manifest+json'
};
export const typeOf = (file) => TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';

/** The real path below root, or null if the request tries to get out or nothing is there. */
export function resolveIn(root, urlPath) {
  let rel;
  try {
    rel = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (rel.includes('\0') || rel.split(/[\\/]/).some((s) => s.startsWith('.') && s.length > 1)) return null; // .git, .., .env
  const full = path.join(root, rel);
  if (full !== root && !full.startsWith(root + path.sep)) return null;
  let real;
  try {
    real = fs.realpathSync(full);
  } catch {
    return null;
  }
  const base = fs.realpathSync(root);
  if (real !== base && !real.startsWith(base + path.sep)) return null;
  return real;
}

export function sendFile(req, res, file, headers = {}) {
  let st;
  try {
    st = fs.statSync(file);
  } catch {
    res.writeHead(404).end();
    return;
  }
  if (!st.isFile()) {
    res.writeHead(404).end();
    return;
  }
  const etag = `"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;
  const h = {
    'content-type': typeOf(file),
    etag,
    'cache-control': 'no-cache',
    'x-content-type-options': 'nosniff',
    'accept-ranges': 'bytes',
    ...headers
  };
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, h).end();
    return;
  }
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  let start = 0,
    end = st.size - 1,
    code = 200;
  if (m && (m[1] || m[2])) {
    if (m[1]) {
      start = +m[1];
      if (m[2]) end = Math.min(end, +m[2]);
    } else start = Math.max(0, st.size - +m[2]);
    if (start > end) {
      res.writeHead(416, { 'content-range': `bytes */${st.size}` }).end();
      return;
    }
    code = 206;
    h['content-range'] = `bytes ${start}-${end}/${st.size}`;
  }
  h['content-length'] = Math.max(0, end - start + 1);
  res.writeHead(code, h);
  if (req.method === 'HEAD' || st.size === 0) {
    res.end();
    return;
  }
  const s = fs.createReadStream(file, { start, end });
  s.on('error', () => res.destroy());
  res.on('close', () => s.destroy());
  s.pipe(res);
}
