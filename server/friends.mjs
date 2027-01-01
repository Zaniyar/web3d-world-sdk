// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// Friends: two people who both said yes. One row means "I would like to", two rows, one in each direction, mean friends.
// The browser never learns the passport number of anybody else. It gets a random mark (ref) for each of its own friends and requests.
import crypto from 'node:crypto';
import { Refused } from './passport.mjs';

/** most: friends per person. day: how many people somebody may ask within 24 hours. stale: after this long an unanswered request is deleted. rest: after a no, the same person may ask again this much later. */
export const FRIENDS = { most: 200, day: 30, stale: 30 * 864e5, rest: 864e5 };
/** Who may find somebody and go to them. all: everybody in the same place, and friends from everywhere. friends: only those. none: nobody, and friends see them as not there. */
export const FIND = ['all', 'friends', 'none'],
  FIND_DEFAULT = 'all';

export class Friends {
  constructor(db, now = Date.now) {
    this.db = db;
    this.now = now;
    this.no = new Map();
    this.asked = new Map(); // both in memory only
    db.exec(
      'CREATE TABLE IF NOT EXISTS friend(pass TEXT NOT NULL REFERENCES pass(id) ON DELETE CASCADE, other TEXT NOT NULL REFERENCES pass(id) ON DELETE CASCADE, ref TEXT UNIQUE NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(pass, other)); CREATE INDEX IF NOT EXISTS friend_other ON friend(other)'
    );
    if (
      !db
        .prepare('PRAGMA table_info(pass)')
        .all()
        .some((c) => c.name === 'find')
    )
      db.exec('ALTER TABLE pass ADD COLUMN find TEXT'); // empty: nothing chosen, FIND_DEFAULT counts
    this.q = {
      one: db.prepare('SELECT at FROM friend WHERE pass=? AND other=?'),
      put: db.prepare('INSERT OR IGNORE INTO friend VALUES(?,?,?,?)'),
      cut: db.prepare('DELETE FROM friend WHERE pass=? AND other=?'),
      find: db.prepare('SELECT find FROM pass WHERE id=?'),
      mine: db.prepare(
        'SELECT f.other, f.ref, f.at, p.name, p.hue, EXISTS(SELECT 1 FROM friend b WHERE b.pass=f.other AND b.other=f.pass) AS both FROM friend f JOIN pass p ON p.id=f.other WHERE f.pass=? ORDER BY p.name COLLATE NOCASE'
      ),
      asks: db.prepare(
        'SELECT f.pass AS other, f.ref, f.at, p.name, p.hue FROM friend f JOIN pass p ON p.id=f.pass WHERE f.other=? AND NOT EXISTS(SELECT 1 FROM friend b WHERE b.pass=f.other AND b.other=f.pass) ORDER BY f.at'
      )
    };
  }
  has(a, b) {
    return !!this.q.one.get(a, b);
  }
  are(a, b) {
    return this.has(a, b) && this.has(b, a);
  }
  /** From the view of a: friend, asked (a waits for an answer), asks (b waits for one), or nothing. */
  tie(a, b) {
    const x = this.has(a, b),
      y = this.has(b, a);
    return x && y ? 'friend' : x ? 'asked' : y ? 'asks' : null;
  }
  find(pid) {
    return this.q.find.get(pid)?.find ?? FIND_DEFAULT;
  }
  setFind(pid, v) {
    if (!FIND.includes(v)) throw new Refused('bad_find');
    this.db.prepare('UPDATE pass SET find=? WHERE id=?').run(v, pid);
  }
  /** Everybody this person has to do with: { friends, asks, sent }, each with other (passport number, never send it), ref, name, hue. */
  of(pid) {
    const mine = this.q.mine.all(pid);
    return { friends: mine.filter((m) => m.both), sent: mine.filter((m) => !m.both), asks: this.q.asks.all(pid) };
  }
  /** I would like to. If the other person already asked, both are friends at once. */
  ask(a, b) {
    if (a === b) throw new Refused('gone', 404);
    const was = this.tie(a, b);
    if (was === 'friend' || was === 'asked') return was;
    if (was !== 'asks' && this.no.get(a + '|' + b) > this.now()) throw new Refused('later', 429);
    for (const p of [a, b]) if (this.of(p).friends.length >= FRIENDS.most) throw new Refused('full', 409);
    if (was !== 'asks') {
      const t = this.now(),
        list = (this.asked.get(a) ?? []).filter((x) => x > t - 864e5);
      if (list.length >= FRIENDS.day) throw new Refused('slow_down', 429);
      list.push(t);
      this.asked.set(a, list);
    }
    this.q.put.run(a, b, crypto.randomBytes(9).toString('base64url'), this.now());
    return this.tie(a, b);
  }
  /** Whom a mark means: one of my friends, somebody I asked, or somebody who asks me. */
  who(pid, ref) {
    const r =
      typeof ref === 'string' &&
      this.db.prepare('SELECT pass, other FROM friend WHERE ref=? AND (pass=? OR other=?)').get(ref, pid, pid);
    if (!r) throw new Refused('gone', 404);
    return r.pass === pid ? r.other : r.pass;
  }
  /** No longer friends, request taken back, or answered with no. */
  end(a, b) {
    if (this.tie(a, b) === 'asks') this.no.set(b + '|' + a, this.now() + FRIENDS.rest);
    this.q.cut.run(a, b);
    this.q.cut.run(b, a);
  }
  tidy() {
    const t = this.now();
    this.db
      .prepare(
        'DELETE FROM friend WHERE at<? AND NOT EXISTS(SELECT 1 FROM friend b WHERE b.pass=friend.other AND b.other=friend.pass)'
      )
      .run(t - FRIENDS.stale);
    for (const [k, u] of this.no) if (u <= t) this.no.delete(k);
    for (const [k, l] of this.asked) if (l.at(-1) <= t - 864e5) this.asked.delete(k);
  }
  export(pid) {
    const o = this.of(pid),
      day = (m) => ({ name: m.name, at: m.at });
    return { friends: o.friends.map(day), asked: o.sent.map(day), asks: o.asks.map(day) };
  }
}
