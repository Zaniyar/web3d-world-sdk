// FROZEN on 2026-12-30. Do not edit. This is a creator's world as it was built against /sdk/v1/, with every call we ever documented.
// Creators do not rebuild their worlds when we change the SDK. If this file stops passing, the SDK is wrong, not this file.
// New abilities get a new file next to this one.
import * as THREE from 'three';
import { arrivalFromUrl, bearingOf, config, connect, dirOf, distance, toGeo, toLocal } from '/_web3d/sdk/web3d.js';
import { createPresence } from '/_web3d/sdk/scene.js';
import { createOverlay } from '/_web3d/sdk/overlay.js';

const report = window.report = { done: false, fails: [], seen: [] }, ok = (what, name) => { if (!what) report.fails.push(name); }, wait = (ms) => new Promise((r) => setTimeout(r, ms));
const renderer = new THREE.WebGLRenderer(); renderer.setSize(200, 120); document.body.append(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 5 / 3, 0.1, 3000); camera.position.set(0, 2, 8); camera.lookAt(0, 1, 0); camera.updateMatrixWorld();
try {
  const link = await connect({ shell: null }); ok([arrivalFromUrl, bearingOf, config, dirOf, distance, toGeo, toLocal].every((f) => typeof f === 'function'), 'exports');
  for (const n of ['place', 'peers', 'wave', 'talk', 'pass', 'moment', 'room', 'set', 'game', 'offline', 'online']) ok(link.on(n, () => report.seen.push(n)) === link, 'on returns the link');
  ok(typeof link.cfg.id === 'string' && Array.isArray(link.frame.ax) && Number.isFinite(link.top), 'cfg, frame, top'); ok(['lat', 'lon', 'bearing'].every((k) => Number.isFinite(link.arrival[k])), 'arrival'); ok(Number.isFinite(link.pass.balance) && Number.isFinite(link.pass.energy) && typeof link.pass.name === 'string', 'pass');
  const [x, z] = link.local(link.arrival.lat, link.arrival.lon), [dx, dz] = dirOf(link.frame, link.arrival.bearing), me = { x, y: 0, z }; const basic = ({ color }) => new THREE.MeshBasicMaterial({ color });
  const presence = createPresence(link, { THREE, scene, camera: () => camera, ground: () => 0, basic }); presence.placePortal(x + 9, z + 9, 0, -1, 0); ok(presence.root.isObject3D && presence.count() === 0 && Number.isFinite(presence.portalAt().x), 'presence');
  const second = createPresence(link, { THREE, scene, camera: () => camera, ground: () => 0, basic, visitors: 'own', models: { car: () => new THREE.Group() } }); second.update(0.016, me); second.dispose();
  const over = createOverlay(link, { camera: () => ({ eye: [0, 2, 8], dir: [0, 0, -1], fov: 60 }), ground: () => 0, hidden: () => false, visitors: 'people' }); over.update(0.016, me); over.dispose();
  renderer.setAnimationLoop(() => { link.pose(me.x, me.y, me.z, dx, dz, 'walk'); presence.update(0.016, me); renderer.render(scene, camera); });
  link.progress('Loading', 0.5); link.ready(); const room = await link.inRoom; ok(Number.isInteger(room.you), 'inRoom'); ok(Number.isFinite(link.time()), 'time'); const r = link.random('rain', 3); ok(r >= 0 && r < 1 && r === link.random('rain', 3), 'random'); await wait(400);
  const lamp = link.shared('lamp', false); let heard = null; const off = lamp.on((v) => { heard = v; }); ok((await lamp.set(true)).ok, 'shared.set'); ok((await lamp.update((v) => !v)).ok, 'shared.update'); await wait(200); ok(heard === false && lamp.value === false, 'shared.on'); off();
  ok((await link.shared('mine', 0, { mine: true }).set(1)).ok, 'shared mine'); ok((await link.shared('best', 0, { keep: true }).set(3)).ok, 'shared keep');
  const race = link.game('race'); race.on(() => {}); ok((await race.act('join')).ok, 'game.act');
  const car = link.thing('car-1', { type: 'car', at: link.spot(x + 3, 0, z, 0, 1), size: [1.8, 1.5, 4.4], speed: 20, seats: [{ drives: true }, {}] }), why = []; car.on((t, w) => why.push(w)); for (let i = 0; i < 50 && !car.what; i++) await wait(100);
  ok((await car.enter(0)).ok && car.driving && car.seat === 0 && !car.foreign, 'thing.enter'); for (let i = 1; i <= 8; i++) { ok(car.drive(x + 3, 0, z + i * 0.5, 0, 1), 'thing.drive'); await wait(100); } ok(Math.abs(car.where().z - z - 4) < 0.01, 'thing.where'); ok((await car.set({ lights: true })).ok, 'thing.set'); ok(link.movers().includes(car), 'movers'); ok((await car.leave()).ok, 'thing.leave'); await wait(200); ok(why.includes('new') && why.includes('seats') && why.includes('state'), 'thing.on ' + why);
  const c = await link.credit('find-1', 2, 'Find'); ok(c.booked === true && Number.isFinite(c.balance), 'credit'); ok((await link.credit('find-1', 2, 'Find')).booked === false, 'credit twice'); ok((await link.spend('tea', 1, 'Tea')).ok !== false, 'spend'); ok(!(await link.energy(-1)).error, 'energy'); link.portalSpot(x, z, 0, 1);
  ok(report.seen.includes('room') && report.seen.includes('pass'), 'events ' + [...new Set(report.seen)]);
} catch (e) { report.fails.push(String(e.stack ?? e)); }
report.done = true;
