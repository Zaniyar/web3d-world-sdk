// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// A small passport for trying things out: name, balance, energy, visits. The rooms only need the methods below, so you can
// put your own accounts in their place. This is not the passport service that runs on web3d.world.
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { anyFigure } from '../sdk/figure.js';

/** Languages of the texts in web3d.json, with the name for guests. */
export const GUEST = { en: 'Guest', de: 'Gast', ku: 'Mêvan' };
/** The same limits a world meets on web3d.world, so that a refusal does not surprise you there. */
export const RULES = { welcome: 20, stamp: 5, place: 10, once: 10, daily: 60, tripEnergy: 6, minEnergy: 10 };

/** Here nobody chooses a figure: each passport gets one, always the same, so that you see how people look in your world. */
const someFigure = (pid) => {
  const bytes = crypto.createHash('sha256').update(pid).digest();
  let i = 0;
  return anyFigure(() => bytes[i++] / 256);
};

export class Refused extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const hash = (token) => crypto.createHash('sha256').update(token).digest('hex');
const randomId = (bytes = 9) => crypto.randomBytes(bytes).toString('base64url');
const isKey = (key) => typeof key === 'string' && /^[\w.:-]{1,80}$/.test(key) && !key.startsWith('_');
const cleanName = (name) =>
  String(name ?? '')
    .normalize('NFC')
    .replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24)
    .trim();

export class Passports {
  /** @param worlds Map of all worlds by id */
  constructor(file, worlds, now = Date.now) {
    this.worlds = worlds;
    this.now = now;
    this.db = new DatabaseSync(file);
    this.db.exec(`PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS pass(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, hue INTEGER NOT NULL, energy INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS entry(n INTEGER PRIMARY KEY, pass TEXT NOT NULL REFERENCES pass(id) ON DELETE CASCADE, world TEXT NOT NULL, key TEXT NOT NULL, amount INTEGER NOT NULL, reason TEXT NOT NULL, open INTEGER NOT NULL, at INTEGER NOT NULL, UNIQUE(pass, world, key));
      CREATE TABLE IF NOT EXISTS stamp(pass TEXT NOT NULL REFERENCES pass(id) ON DELETE CASCADE, world TEXT NOT NULL, place TEXT NOT NULL, PRIMARY KEY(pass, world, place));
      CREATE TABLE IF NOT EXISTS visit(id TEXT PRIMARY KEY, pass TEXT NOT NULL UNIQUE REFERENCES pass(id) ON DELETE CASCADE, world TEXT NOT NULL, arrived INTEGER NOT NULL DEFAULT 0);`);
  }
  run(sql, ...values) {
    return this.db.prepare(sql).run(...values);
  }
  get(sql, ...values) {
    return this.db.prepare(sql).get(...values);
  }

  // ---- What the rooms need (live.mjs): db, auth, view, visitOf, leave, discover, award
  auth(token) {
    return typeof token === 'string' ? (this.get('SELECT id FROM pass WHERE token=?', hash(token))?.id ?? null) : null;
  }
  visitOf(pid) {
    return this.get('SELECT id, world, arrived FROM visit WHERE pass=?', pid) ?? null;
  }
  view(pid) {
    const pass = this.get('SELECT id, name, hue, energy FROM pass WHERE id=?', pid);
    if (!pass) throw new Refused('unknown_pass', 404);
    const visit = this.visitOf(pid);
    return {
      ...pass,
      figure: someFigure(pid),
      lang: 'en',
      balance: this.balance(pid),
      stamps: this.db.prepare('SELECT world, place FROM stamp WHERE pass=?').all(pid),
      visit: visit && { id: visit.id, world: visit.world, arrived: !!visit.arrived }
    };
  }
  leave(pid, visit) {
    this.run('DELETE FROM visit WHERE pass=? AND id=?', pid, visit);
    return { pass: this.view(pid) };
  }
  /** The server itself saw someone standing at one of the places of a world. */
  discover(pid, world, place) {
    if (!this.run('INSERT OR IGNORE INTO stamp VALUES(?,?,?)', pid, world, place.id).changes) return null;
    this.book(pid, world, `_place:${place.id}`, RULES.place, 'place');
    return { place: place.name, amount: RULES.place, pass: this.view(pid) };
  }
  /** A prize from a game whose rules run on the server. Once per key. */
  award(pid, world, key, amount, reason) {
    if (!this.get('SELECT 1 FROM pass WHERE id=?', pid) || !this.book(pid, world, key, amount, reason)) return null;
    return { amount, reason, pass: this.view(pid) };
  }

  // ---- What the travel page needs (index.mjs)
  create({ name } = {}) {
    const token = randomId(32),
      pid = randomId(),
      hue = (crypto.randomInt(300) + 60) % 360;
    this.run(
      'INSERT INTO pass(id, token, name, hue, energy) VALUES(?,?,?,?,100)',
      pid,
      hash(token),
      cleanName(name) || `${GUEST.en} ${pid.replace(/\W|_/g, '').slice(0, 4)}`,
      hue
    );
    this.book(pid, '_web3d', '_welcome', RULES.welcome, 'welcome');
    return { token, pass: this.view(pid) };
  }
  edit(pid, { name }) {
    const clean = cleanName(name);
    if (!clean) throw new Refused('empty_name');
    this.run('UPDATE pass SET name=? WHERE id=?', clean, pid);
    return this.view(pid);
  }
  travel(pid, worldId, arrivalId, spot = null) {
    const world = this.worlds.get(worldId);
    if (!world) throw new Refused('unknown_world', 404);
    const arrival = spot ?? world.arrivals.find((a) => a.id === arrivalId) ?? world.arrivals[0],
      visit = randomId(12);
    this.run('INSERT OR REPLACE INTO visit(id, pass, world) VALUES(?,?,?)', visit, pid, worldId);
    return { visit, world: worldId, arrival, pass: this.view(pid) };
  }
  /** The world is up: only now does the journey cost energy and give its stamp. */
  arrived(pid, visitId) {
    const visit = this.visitOf(pid);
    if (visit?.id !== visitId) throw new Refused('no_visit', 409);
    if (!visit.arrived) {
      this.run('UPDATE visit SET arrived=1 WHERE id=?', visitId);
      this.run('UPDATE pass SET energy=MAX(?, energy-?) WHERE id=?', RULES.minEnergy, RULES.tripEnergy, pid);
      if (this.run('INSERT OR IGNORE INTO stamp VALUES(?,?,?)', pid, visit.world, '').changes)
        this.book(pid, visit.world, '_stamp', RULES.stamp, 'stamp');
    }
    return { pass: this.view(pid) };
  }

  // ---- What worlds may propose
  /** The balance is always the sum of all entries, never a stored number. */
  balance(pid) {
    return this.get('SELECT COALESCE(SUM(amount), 0) AS sum FROM entry WHERE pass=?', pid).sum;
  }
  book(pid, world, key, amount, reason, open = false) {
    return (
      this.run(
        'INSERT OR IGNORE INTO entry(pass, world, key, amount, reason, open, at) VALUES(?,?,?,?,?,?,?)',
        pid,
        world,
        key,
        amount,
        String(reason ?? '').slice(0, 80),
        open ? 1 : 0,
        this.now()
      ).changes > 0
    );
  }
  here(pid, visitId) {
    const visit = this.visitOf(pid);
    if (visit?.id !== visitId || !visit.arrived) throw new Refused('no_visit', 409);
    return visit.world;
  }
  prior(pid, world, key) {
    return this.get('SELECT amount FROM entry WHERE pass=? AND world=? AND key=?', pid, world, key);
  }
  credit(pid, { visit, key, amount, reason }) {
    if (!isKey(key)) throw new Refused('bad_key');
    if (!Number.isSafeInteger(amount) || amount <= 0) throw new Refused('bad_amount');
    const world = this.here(pid, visit),
      was = this.prior(pid, world, key);
    if (was) return { booked: false, amount: was.amount, balance: this.balance(pid) };
    if (amount > RULES.once) throw new Refused('too_much', 422);
    const midnight = Math.floor(this.now() / 864e5) * 864e5;
    const today = this.get(
      'SELECT COALESCE(SUM(amount), 0) AS sum FROM entry WHERE pass=? AND world=? AND open=1 AND amount>0 AND at>=?',
      pid,
      world,
      midnight
    ).sum;
    if (today + amount > RULES.daily) throw new Refused('daily_limit', 429);
    this.book(pid, world, key, amount, reason ?? 'credit', true);
    return { booked: true, amount, balance: this.balance(pid) };
  }
  spend(pid, { visit, key, amount, reason }) {
    if (!isKey(key)) throw new Refused('bad_key');
    if (!Number.isSafeInteger(amount) || amount <= 0) throw new Refused('bad_amount');
    const world = this.here(pid, visit),
      was = this.prior(pid, world, key);
    if (was) return { booked: false, amount: -was.amount, balance: this.balance(pid) };
    if (this.balance(pid) < amount) throw new Refused('not_enough', 402);
    this.book(pid, world, key, -amount, reason ?? 'spend', true);
    return { booked: true, amount, balance: this.balance(pid) };
  }
  energy(pid, { visit, delta }) {
    if (!Number.isSafeInteger(delta) || Math.abs(delta) > 60) throw new Refused('bad_delta');
    this.here(pid, visit);
    this.run('UPDATE pass SET energy=MAX(0, MIN(100, energy+?)) WHERE id=?', delta, pid);
    return { energy: this.get('SELECT energy FROM pass WHERE id=?', pid).energy };
  }
  close() {
    this.db.close();
  }
}
