// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// A phone as the controller of a screen. The screen gets a code, the phone brings it along from the QR code, and from then on
// both talk to each other only. This service knows no passport and stores nothing: pairs live in memory and end with the screen.
// Input goes from device to device where the network allows it. Then only the greeting passes through here, otherwise the input does, too.
import crypto from 'node:crypto';
import { WebSocketServer } from 'ws';

const LETTERS = 'ABCDEFGHJKMNPQRSTVWXYZ23456789',
  LENGTH = 10; // 30 letters, 10 places: about 49 bits
const PER_SECOND = 240,
  BURST = 480,
  BYTES = 32,
  MOST = 5000;
export const GRACE = { host: 60000, pad: 300000 }; // how long a place is kept for a device whose connection broke
const word = (n) => Array.from({ length: n }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join('');

export function createPads({ most = MOST, grace = GRACE } = {}) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 8192 }),
    pairs = new Map(),
    all = new Set();
  const send = (ws, m) => {
    if (ws?.readyState === 1) ws.send(JSON.stringify(m));
  };
  const other = (c) => (c.role === 'host' ? 'pad' : 'host');
  const end = (p) => {
    pairs.delete(p.code);
    for (const k of ['host', 'pad']) {
      clearTimeout(p.left[k]);
      const c = p[k];
      p[k] = null;
      if (c) {
        c.pair = null;
        send(c.ws, { t: 'end' });
      }
    }
  };

  /** Puts a connection on its side of the pair. A newer one replaces the older, for example after a reload. */
  function sit(c, p, role) {
    const old = p[role];
    if (old && old !== c) {
      old.pair = null;
      send(old.ws, { t: 'end' });
      old.ws.close();
    }
    clearTimeout(p.left[role]);
    c.role = role;
    c.pair = p;
    p[role] = c;
    send(c.ws, { t: 'in', code: p.code, key: p.key[role] });
    if (p.host && p.pad) {
      send(p.host.ws, { t: 'here' });
      send(p.pad.ws, { t: 'here' });
    }
  }
  function hear(c, m) {
    if (m.t === 'host' && !c.pair) {
      const was = pairs.get(m.code);
      if (was && m.key === was.key.host) return sit(c, was, 'host');
      if (pairs.size >= most) return send(c.ws, { t: 'no', why: 'full' });
      let code;
      do code = word(LENGTH);
      while (pairs.has(code));
      const p = { code, key: { host: crypto.randomUUID(), pad: null }, host: null, pad: null, left: {} };
      pairs.set(code, p);
      return sit(c, p, 'host');
    }
    if (m.t === 'pad' && !c.pair) {
      // the code works once: whoever comes first is the controller and gets a key to come back with
      const p = pairs.get(String(m.code).toUpperCase());
      if (!p) {
        if (++c.wrong > 5) c.ws.close(1008, 'too many tries');
        return send(c.ws, { t: 'no', why: 'gone' });
      }
      if (p.key.pad && m.key !== p.key.pad) return send(c.ws, { t: 'no', why: 'taken' });
      p.key.pad ??= crypto.randomUUID();
      return sit(c, p, 'pad');
    }
    if (!c.pair) return;
    if (m.t === 'to') return send(c.pair[other(c)]?.ws, { t: 'to', d: m.d });
    if (m.t === 'end') end(c.pair);
  }
  function gone(c) {
    all.delete(c);
    const p = c.pair;
    if (!p || p[c.role] !== c) return;
    p[c.role] = null;
    send(p[other(c)]?.ws, { t: 'away' });
    if (c.role === 'host' && !p.key.pad) return end(p); // nobody has scanned it yet
    p.left[c.role] = setTimeout(() => end(p), grace[c.role]);
    p.left[c.role].unref?.();
  }
  function welcome(ws) {
    const c = { ws, pair: null, role: null, alive: true, budget: BURST, wrong: 0 };
    all.add(c);
    ws._socket?.setNoDelay(true);
    ws.on('pong', () => {
      c.alive = true;
    });
    ws.on('error', () => ws.terminate());
    ws.on('close', () => gone(c));
    ws.on('message', (raw, binary) => {
      if (--c.budget < 0) {
        ws.close(1008, 'too many messages');
        return;
      }
      if (binary) {
        // input and the echo that measures the delay: passed on unread. Whoever cannot keep up misses old input, the newest counts
        const to = c.pair?.[other(c)]?.ws;
        if (raw.length <= BYTES && to?.readyState === 1 && to.bufferedAmount < 1024) to.send(raw, { binary: true });
        return;
      }
      let m;
      try {
        m = JSON.parse(raw);
      } catch {
        return;
      }
      if (m && typeof m === 'object') hear(c, m);
    });
  }
  const refill = setInterval(() => {
    for (const c of all) c.budget = Math.min(BURST, c.budget + PER_SECOND / 10);
  }, 100);
  const beat = setInterval(() => {
    for (const c of all) {
      if (!c.alive) {
        c.ws.terminate();
        continue;
      }
      c.alive = false;
      c.ws.ping();
    }
  }, 8000);
  return {
    pairs,
    upgrade: (req, socket, head) => wss.handleUpgrade(req, socket, head, welcome),
    close() {
      clearInterval(refill);
      clearInterval(beat);
      for (const p of pairs.values()) for (const t of Object.values(p.left)) clearTimeout(t);
      for (const c of all) c.ws.terminate();
      wss.close();
    }
  };
}
