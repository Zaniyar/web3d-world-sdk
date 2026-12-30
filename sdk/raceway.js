// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// How a race car drives: an easy car that wants to go fast. The same for everybody, on every device and in every world.
// It never leaves the course: at the edge it slides along and loses a little speed. No walls of the world are needed for that.
export const TOP = 31,
  DRAFT = 3,
  BOOST = 3.5; // metres per second; slipstream and boost come on top
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
  mix = (a, b, k) => a + (b - a) * k;
export const angle = (a) => (((a % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
/** P: { x, z, a (heading), vx, vz, s, off, steer, charge, boost, draft, hit }. hand: -1 to 1, left is 1. pedal: brake, together with steering a drift.
 *  help: how much the car finds the bend by itself, 0 to 1. pilot: rolls on without a driver. */
export function drive(P, course, dt, { hand = 0, pedal = false, help = 0.3, pilot = false } = {}) {
  const v0 = Math.hypot(P.vx, P.vz),
    look = course.at(P.s + 5 + v0 * 0.42, P.off * 0.55),
    want = angle(Math.atan2(look.x - P.x, look.z - P.z) - P.a);
  let steer, brake;
  if (pilot) {
    steer = clamp(want * 3, -1, 1);
    brake = v0 > 13;
  } else {
    steer = clamp(hand + help * clamp(want * 2, -1, 1) * (1 - 0.75 * Math.abs(hand)), -1, 1);
    brake = pedal;
  }
  P.steer = mix(P.steer, steer, 1 - Math.exp(-dt * (pilot ? 6 : 11)));
  const drift = brake && Math.abs(P.steer) > 0.25 && v0 > 9;
  P.a += ((P.steer * dt * clamp(v0 / 4, 0, 1) * 2.5) / (1 + (v0 * v0) / 640)) * (drift ? 1.4 : 1);
  if (drift) P.charge = Math.min(1.2, P.charge + dt);
  else {
    if (P.charge > 0.45 && !brake) P.boost = 0.5 + P.charge * 0.5;
    P.charge = 0;
  }
  P.boost = Math.max(0, P.boost - dt);
  const fx = Math.sin(P.a),
    fz = Math.cos(P.a),
    along = P.vx * fx + P.vz * fz,
    top = pilot ? 13 : TOP + DRAFT * P.draft + (P.boost ? BOOST : 0),
    push = brake && !drift ? -24 : drift ? -7 : (P.boost ? 26 : 15) * (1 - along / top);
  const grip = 1 - Math.exp(-dt * (drift ? 2.6 : 8));
  let sp = Math.max(0, mix(v0, along, drift ? dt * 0.5 : dt * 1.6) + push * dt);
  P.vx = mix(P.vx / (v0 || 1), fx, v0 ? grip : 1);
  P.vz = mix(P.vz / (v0 || 1), fz, v0 ? grip : 1);
  const l = Math.hypot(P.vx, P.vz) || 1;
  P.vx *= sp / l;
  P.vz *= sp / l;
  P.x += P.vx * dt;
  P.z += P.vz * dt;
  const q = course.find(P.x, P.z, P.s, 24),
    half = course.width / 2 - 1.05;
  P.hit = Math.max(0, P.hit - dt * 3);
  if (Math.abs(q.off) > half) {
    // the rail: slide along it, lose a little
    const w = course.at(q.s, Math.sign(q.off) * half),
      out = (P.vx * -w.dz + P.vz * w.dx) * Math.sign(q.off);
    P.x = w.x;
    P.z = w.z;
    if (out > 0) {
      const n = Math.sign(q.off);
      P.vx -= -w.dz * n * out * 1.15;
      P.vz -= w.dx * n * out * 1.15;
      const lose = 1 - clamp(out / 22, 0, 0.45);
      P.vx *= lose;
      P.vz *= lose;
      P.a += angle(Math.atan2(w.dx, w.dz) - P.a) * clamp(dt * 7, 0, 1);
      P.hit = Math.max(P.hit, clamp(out / 9, 0, 1));
    }
    q.off = Math.sign(q.off) * half;
  }
  P.s = q.s;
  P.off = q.off;
}
