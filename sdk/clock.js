// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// One shared clock. Each measurement asks the other side for its time; the fastest answer is the most accurate.
// Small corrections flow in slowly, so nothing jumps and time never runs backwards.
export class Clock {
  constructor(local = () => performance.now()) {
    this.local = local;
    this.samples = [];
    this.offset = null;
    this.shown = 0;
    this.at = 0;
    this.last = -Infinity;
  }
  sample(sent, got, remote) {
    this.samples.push({ rtt: got - sent, offset: remote - (sent + got) / 2 });
    if (this.samples.length > 12) this.samples.shift();
    this.offset = this.samples.reduce((a, b) => (b.rtt < a.rtt ? b : a)).offset;
    if (!this.at || Math.abs(this.offset - this.shown) > 1000) {
      this.shown = this.offset;
      this.at = got;
      this.last = -Infinity;
      this.fast = got + 6000;
    }
  }
  get ready() {
    return this.offset !== null;
  }
  get error() {
    return this.ready ? Math.min(...this.samples.map((s) => s.rtt)) / 2 : Infinity;
  } // largest possible error in ms
  reset() {
    this.samples.length = 0;
  }
  now() {
    const l = this.local();
    if (!this.ready) return null;
    const step = Math.max(0, l - this.at) * (this.fast > l ? 0.5 : 0.05);
    this.at = l;
    this.shown += Math.max(-step, Math.min(step, this.offset - this.shown));
    return (this.last = Math.max(this.last, l + this.shown));
  }
}
/** Shared randomness: same room, same name, same number gives everyone the same value from 0 to 1. */
export function sharedRandom(seed, name, i = 0) {
  let h = 2166136261 ^ seed;
  for (const c of `${name}|${i}`) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
