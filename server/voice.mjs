// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// Voice by proximity. This server decides who hears whom. The sound runs through a LiveKit server (Apache 2.0, self-hosted),
// and inside the frame of the travel page: no world ever gets the microphone or a voice.
import crypto from 'node:crypto';
import { distance } from '../sdk/geo.js';
export const EAR = { near: 45, leave: 55, voices: 8 }; // metres; whoever is already listening loses the voice a little later
const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');

/** Access token: this room only, microphone only, valid for ten minutes. */
export function ticket({ key, secret }, room, seat, now = Date.now()) {
  const s = Math.floor(now / 1000),
    body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ iss: key, sub: String(seat), nbf: s - 10, exp: s + 600, video: { roomJoin: true, room, canPublish: true, canPublishSources: ['microphone'], canPublishData: false, canUpdateOwnMetadata: false, canSubscribe: true } })}`;
  return `${body}.${crypto.createHmac('sha256', secret).update(body).digest('base64url')}`;
}
/** May two people talk, as far as their worlds are concerned? voice: false in a world means nobody there speaks or listens, not even to
 *  people in other versions of the same place. 'own' keeps the talk inside the world. of(id) is the description of a world. */
export function mayTalk(of, a, b) {
  const x = of(a)?.voice,
    y = of(b)?.voice;
  return x !== false && y !== false && (a === b || (x !== 'own' && y !== 'own'));
}
/** For every person: whose voice they get (ears) and who may hear them (heard). Speakers release their sound only to those in heard. */
export function hearing(seats, blocked = () => false, talk = () => true) {
  const on = [...seats].filter((s) => s.here && s.voice && s.pos),
    out = new Map(on.map((s) => [s, { ears: new Set(), heard: new Set() }]));
  for (const s of on) {
    const near = [];
    for (const o of on)
      if (o !== s && !blocked(s.pid, o.pid) && talk(s.world, o.world)) {
        const d = Math.hypot(
          distance(s.pos.lat, s.pos.lon, o.pos.lat, o.pos.lon),
          s.world === o.world ? s.pos.h - o.pos.h : 0
        );
        if (d <= (s.ears?.has(o.id) ? EAR.leave : EAR.near)) near.push([d, o]);
      }
    near.sort((a, b) => a[0] - b[0]);
    for (const [, o] of near.slice(0, EAR.voices)) {
      out.get(s).ears.add(o.id);
      out.get(o).heard.add(s.id);
    }
  }
  return out;
}
