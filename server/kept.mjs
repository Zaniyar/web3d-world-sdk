// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// Values a world keeps even when nobody is there: a high score, an opened gate. They hold in every room of this world.
// Only the value is stored, never who wrote it.
export const KEPT = { names: 64, bytes: 1024, gap: 250, days: 365 };

export class Kept {
  /** cast(world, m) goes to everyone who stands in any room of this world */
  constructor(db, now, cast) {
    Object.assign(this, { now, cast });
    db.exec(
      'CREATE TABLE IF NOT EXISTS kept(world TEXT NOT NULL, name TEXT NOT NULL, ver INTEGER NOT NULL, value TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(world, name))'
    );
    this.put = db.prepare(
      'INSERT INTO kept VALUES(?,?,?,?,?) ON CONFLICT(world, name) DO UPDATE SET ver=excluded.ver, value=excluded.value, at=excluded.at'
    );
    this.cut = db.prepare('DELETE FROM kept WHERE world=? AND name=?');
    this.wipe = db.prepare('DELETE FROM kept WHERE world=?');
    this.old = db.prepare('DELETE FROM kept WHERE at<? RETURNING world, name');
    this.old.all(now() - KEPT.days * 864e5);
    this.all = new Map();
    this.ver = 0;
    for (const r of db.prepare('SELECT * FROM kept').all()) {
      this.of(r.world).set(r.name, { ver: r.ver, value: JSON.parse(r.value) });
      this.ver = Math.max(this.ver, r.ver);
    }
  }
  of(world) {
    let m = this.all.get(world);
    if (!m) this.all.set(world, (m = new Map()));
    return m;
  }
  has(world, name) {
    return !!this.all.get(world)?.has(name);
  }
  list(world) {
    return [...(this.all.get(world) ?? [])].map(([k, v]) => [k, v.ver, v.value]);
  }
  set(s, name, value, base) {
    const m = this.of(s.world),
      old = m.get(name),
      ver = old?.ver ?? 0,
      t = this.now();
    if (base !== undefined && base !== ver) return { ok: false, error: 'changed', ver, value: old?.value ?? null };
    const text = JSON.stringify(value);
    if (Buffer.byteLength(text) > KEPT.bytes) return { ok: false, error: 'too_large' };
    if (!old && value !== null && m.size >= KEPT.names) return { ok: false, error: 'too_many' };
    if (t - (s.kept ?? 0) < KEPT.gap) return { ok: false, error: 'slow_down' };
    s.kept = t; // every change is written to disk
    const next = ++this.ver;
    if (value === null) {
      m.delete(name);
      this.cut.run(s.world, name);
    } else {
      m.set(name, { ver: next, value });
      this.put.run(s.world, name, next, text, t);
    }
    this.cast(s.world, { t: 'set', name, ver: next, value });
    return { ok: true, ver: next };
  }
  /** Every hour: what nobody has changed for a year goes, and everything of worlds that are gone for good. */
  tidy(ended = []) {
    for (const { world, name } of this.old.all(this.now() - KEPT.days * 864e5)) {
      this.of(world).delete(name);
      this.cast(world, { t: 'set', name, ver: ++this.ver, value: null });
    }
    for (const w of ended) if (this.all.has(w)) this.forget(w);
  }
  /** A world is gone for good. */
  forget(world) {
    this.all.delete(world);
    this.wipe.run(world);
  }
}
