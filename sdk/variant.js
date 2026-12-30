// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// Which version of a place a world shows: its style and its era. The one list for filters, checks and intake. No imports, runs anywhere.
// world.json: "style": ["low-poly"] (one to three, the most fitting first), "era": "today" or { "from": 1902, "to": 1902, "certainty": "reconstructed" }.
// "moment": { "time": "shared", "month": 6 } is the creator's choice, separately for the time of day and the month:
//   a fixed value like "18:30" or 6 · "live" real local time · "shared" people may turn it and it turns for everyone · "any" everyone for themselves.
// Without it everyone sees the same, and the ring menu offers neither.
// Years before our era are negative. Without era a world shows today.
export const STYLES = ['realistic', 'stylized', 'low-poly', 'pixel-art', 'voxel', 'hand-drawn', 'cyberpunk', 'other'];
export const TURNS = ['shared', 'any'];
export const CERTAINTY = ['documented', 'reconstructed', 'imagined'];

export const stylesOf = (w) => {
  const s = [].concat(w.style ?? []).filter((x) => STYLES.includes(x));
  return s.length ? s : ['other'];
};
/** null means today. */
export const eraOf = (w) => {
  const e = w.era;
  return e && typeof e === 'object' && Number.isInteger(e.from) && Number.isInteger(e.to) && e.from <= e.to ? e : null;
};
/** What is wrong with style and era, as a list of plain sentences. Empty means fine. */
export function checkVariant(w) {
  const bad = [],
    s = w.style,
    e = w.era;
  if (s !== undefined && (!Array.isArray(s) || !s.length || s.length > 3 || s.some((x) => !STYLES.includes(x))))
    bad.push(`style: one to three of ${STYLES.join(', ')}`);
  if (e !== undefined && e !== 'today') {
    if (!eraOf(w)) bad.push('era: "today" or whole years { from, to }, from not later than to');
    else if (!CERTAINTY.includes(e.certainty))
      bad.push(`era.certainty is required with years: one of ${CERTAINTY.join(', ')}`);
  }
  const m = w.moment;
  if (m !== undefined) {
    const t = m?.time,
      k = m?.month;
    if (t !== undefined && !TURNS.includes(t) && t !== 'live' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(t))
      bad.push('moment.time: "shared", "any", "live" or a time like "18:30"');
    if (k !== undefined && !TURNS.includes(k) && k !== 'live' && !(Number.isInteger(k) && k >= 1 && k <= 12))
      bad.push('moment.month: "shared", "any", "live" or 1 to 12');
  }
  return bad;
}
/** wish: { style, year }. year is a number, 'today' or empty for any. */
export const fits = (w, { style = null, year = null } = {}) =>
  (!style || stylesOf(w).includes(style)) &&
  (year === null || (year === 'today' ? !eraOf(w) : !!eraOf(w) && eraOf(w).from <= year && year <= eraOf(w).to));
/** The version closest to a wish: style first, then era. exact tells whether it is all that was asked for. */
export function nearest(worlds, wish) {
  const now = new Date().getFullYear(),
    far = (w) => {
      if (!wish.year) return 0;
      const e = eraOf(w) ?? { from: now, to: now },
        y = wish.year === 'today' ? now : wish.year;
      return y < e.from ? e.from - y : y > e.to ? y - e.to : 0;
    };
  const best = [...worlds].sort(
    (a, b) => fits(b, { style: wish.style }) - fits(a, { style: wish.style }) || far(a) - far(b)
  )[0];
  return best ? { world: best, exact: fits(best, wish) } : null;
}
/** The styles and points in time that really exist among these worlds, oldest first, today last. */
export function choices(worlds) {
  const have = new Set(worlds.flatMap(stylesOf)),
    years = [
      ...new Set(
        worlds
          .map(eraOf)
          .filter(Boolean)
          .map((e) => e.from)
      )
    ].sort((a, b) => a - b);
  return {
    styles: STYLES.filter((s) => have.has(s)),
    years: [...years, ...(worlds.some((w) => !eraOf(w)) ? ['today'] : [])]
  };
}
