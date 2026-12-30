// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// What the phone sends as a controller: 13 bytes, the whole state each time. A lost packet costs nothing, the next one says it all again.
// 1 byte kind (1 = state, 2 = echo, 3 = the answer to an echo), 2 bytes number, 2 bytes buttons, then four axes as i16: x, y, lookX, lookY. Right and forward are positive.
export const BUTTONS = 6,
  SIZE = 13;
const put = (v) => Math.round(Math.max(-1, Math.min(1, v || 0)) * 32767);
export function writePad(seq, { x = 0, y = 0, lx = 0, ly = 0, buttons = 0 }) {
  const b = new ArrayBuffer(SIZE),
    v = new DataView(b);
  v.setUint8(0, 1);
  v.setUint16(1, seq & 65535);
  v.setUint16(3, buttons);
  [x, y, lx, ly].forEach((a, i) => v.setInt16(5 + i * 2, put(a)));
  return b;
}
export function readPad(b) {
  if (!(b instanceof ArrayBuffer) || b.byteLength !== SIZE) return null;
  const v = new DataView(b);
  if (v.getUint8(0) !== 1) return null;
  const at = (i) => v.getInt16(5 + i * 2) / 32767;
  return { seq: v.getUint16(1), buttons: v.getUint16(3), x: at(0), y: at(1), lx: at(2), ly: at(3) };
}
/** Is a newer than b? Counts past the end of 16 bits. Packets may overtake each other. */
export const newer = (a, b) => b === null || (a !== b && ((a - b) & 65535) < 32768);
