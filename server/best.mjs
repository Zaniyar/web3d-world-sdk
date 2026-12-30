// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// Best times on race courses. One per person and course, with the way they drove, so that others can race against it.
// They belong to the course, not to a world: every version of the place that shares the course shows the same time.
import crypto from 'node:crypto';
export const BEST = { days: 365, points: 1200 };

export class Best {
  constructor(db, now) {
    this.now = now;
    db.exec(
      'CREATE TABLE IF NOT EXISTS best(course TEXT NOT NULL, pass TEXT NOT NULL REFERENCES pass(id) ON DELETE CASCADE, ms INTEGER NOT NULL, world TEXT NOT NULL, way TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(course, pass)); CREATE INDEX IF NOT EXISTS best_ms ON best(course, ms)'
    );
    this.put = db.prepare(
      'INSERT INTO best VALUES(?,?,?,?,?,?) ON CONFLICT(course, pass) DO UPDATE SET ms=excluded.ms, world=excluded.world, way=excluded.way, at=excluded.at WHERE excluded.ms<best.ms'
    );
    this.first = db.prepare(
      'SELECT best.pass, best.ms, best.world, best.way, best.at, pass.name, pass.hue FROM best JOIN pass ON pass.id=best.pass WHERE course=? ORDER BY ms, at LIMIT 1'
    );
    this.mine = db.prepare('SELECT ms, world, way FROM best WHERE course=? AND pass=?');
    this.old = db.prepare('DELETE FROM best WHERE at<?');
    this.tidy();
  }
  tidy() {
    this.old.run(this.now() - BEST.days * 864e5);
  }
  /** For one course. The database only sees a short key. */
  of(key) {
    const id = crypto.createHash('sha256').update(key).digest('base64url').slice(0, 22),
      self = this;
    return {
      top() {
        const b = self.first.get(id);
        return b ? { ms: b.ms, name: b.name, hue: b.hue, world: b.world } : null;
      },
      /** True if nobody was faster on this course. */
      offer(s, ms, way) {
        const was = self.first.get(id);
        self.put.run(id, s.pid, ms, s.world, JSON.stringify(way.slice(0, BEST.points)), self.now());
        return !was || ms < was.ms;
      },
      /** The record and, if it is someone else's, your own best run. */
      ghosts(s) {
        const b = self.first.get(id),
          m = b && b.pass !== s.pid ? self.mine.get(id, s.pid) : null;
        return {
          record: b ? { ms: b.ms, name: b.name, hue: b.hue, mine: b.pass === s.pid, way: JSON.parse(b.way) } : null,
          own: m ? { ms: m.ms, way: JSON.parse(m.way) } : null
        };
      }
    };
  }
}
export const noBest = () => ({ top: () => null, offer: () => false, ghosts: () => ({ record: null, own: null }) });
