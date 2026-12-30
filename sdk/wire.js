// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// Positions as compact bytes: 16 per person instead of about 150 as text. The same code runs on server and browser.
// Header: 1 byte kind (1 = positions). Then per person: number u16, latitude i32 and longitude i32 in 1e-7 degrees, height i32 in cm, bearing u8, mode u8.
export const MODES = ['walk', 'bike', 'car', 'fly', 'ride', 'sit']; // ride: seated on a shared thing, set by the server. Only ever append here
const SIZE = 16;
export function packPoses(list) {
  const b = new ArrayBuffer(1 + list.length * SIZE),
    v = new DataView(b);
  v.setUint8(0, 1);
  let o = 1;
  for (const { id, pos: p } of list) {
    v.setUint16(o, id);
    v.setInt32(o + 2, Math.round(p.lat * 1e7));
    v.setInt32(o + 6, Math.round(p.lon * 1e7));
    v.setInt32(o + 10, Math.round(p.h * 100));
    v.setUint8(o + 14, Math.round((p.bearing / 360) * 256) & 255);
    v.setUint8(o + 15, MODES.indexOf(p.mode));
    o += SIZE;
  }
  return new Uint8Array(b);
}
export function readPoses(buf) {
  const v = ArrayBuffer.isView(buf) ? new DataView(buf.buffer, buf.byteOffset, buf.byteLength) : new DataView(buf),
    out = [];
  if (!v.byteLength || v.getUint8(0) !== 1) return out;
  for (let o = 1; o + SIZE <= v.byteLength; o += SIZE)
    out.push({
      id: v.getUint16(o),
      lat: v.getInt32(o + 2) / 1e7,
      lon: v.getInt32(o + 6) / 1e7,
      h: v.getInt32(o + 10) / 100,
      bearing: (v.getUint8(o + 14) * 360) / 256,
      mode: MODES[v.getUint8(o + 15)] ?? 'walk'
    });
  return out;
}
// Things that move (kind 2): number u16, latitude i32, longitude i32, height i32, bearing u16, pitch i8, roll i8 in degrees, speed u16 in dm/s, height above its own ground i16 in dm.
const RIDE = 22;
export function packRides(list) {
  const b = new ArrayBuffer(1 + list.length * RIDE),
    v = new DataView(b);
  v.setUint8(0, 2);
  let o = 1;
  for (const { no, pos: p } of list) {
    v.setUint16(o, no);
    v.setInt32(o + 2, Math.round(p.lat * 1e7));
    v.setInt32(o + 6, Math.round(p.lon * 1e7));
    v.setInt32(o + 10, Math.round(p.h * 100));
    v.setUint16(o + 14, Math.round((p.bearing / 360) * 65536) & 65535);
    v.setInt8(o + 16, Math.round(p.pitch));
    v.setInt8(o + 17, Math.round(p.roll));
    v.setUint16(o + 18, Math.min(65535, Math.round(p.v * 10)));
    v.setInt16(o + 20, Math.round((p.up ?? 0) * 10));
    o += RIDE;
  }
  return new Uint8Array(b);
}
export function readRides(buf) {
  const v = new DataView(buf),
    out = [];
  if (!v.byteLength || v.getUint8(0) !== 2) return null;
  for (let o = 1; o + RIDE <= v.byteLength; o += RIDE)
    out.push({
      no: v.getUint16(o),
      lat: v.getInt32(o + 2) / 1e7,
      lon: v.getInt32(o + 6) / 1e7,
      h: v.getInt32(o + 10) / 100,
      bearing: (v.getUint16(o + 14) * 360) / 65536,
      pitch: v.getInt8(o + 16),
      roll: v.getInt8(o + 17),
      v: v.getUint16(o + 18) / 10,
      up: v.getInt16(o + 20) / 10
    });
  return out;
}
/** The people nearby: who they are arrives once, where they are arrives continuously. */
export class Nearby {
  constructor() {
    this.who = new Map();
  }
  hear(m) {
    // text message 'who' or 'bye', or bytes
    if (m.t === 'who') for (const p of m.who) this.who.set(p.id, { ...this.who.get(p.id), ...p });
    else if (m.t === 'bye') for (const id of m.ids) this.who.delete(id);
    else for (const p of readPoses(m)) if (this.who.has(p.id)) Object.assign(this.who.get(p.id), p);
    return this.list();
  }
  clear() {
    this.who.clear();
  }
  list() {
    return [...this.who.values()].filter((p) => p.lat !== undefined);
  }
}
