// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// Advertising as part of the world: on a wall, a board, a screen or a tram, only where the creator has marked a surface. Trial.
// Without a picture for it a surface stays exactly as the creator built it. Every picture carries the word "Ad" and the name of the advertiser.
// Nothing is measured or sent, and pictures come only from the world's own address, so no advertiser learns who was here.

/** What is wrong with a surface, or null. */
export function wrongSpot(s) {
  const three = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
  if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(s?.id ?? '')) return 'id: small letters, digits and hyphens';
  if (!three(s.at)) return 'at: [x, y, z]';
  if (!three(s.out) || !Math.hypot(...s.out)) return 'out: [x, y, z], where the surface faces';
  return Array.isArray(s.size) && s.size.length === 2 && s.size.every((v) => Number.isFinite(v) && v > 0)
    ? null
    : 'size: [width, height]';
}
/** What is wrong with an advertisement, or null. base: the address of the world. */
export function wrongAd(ad, base) {
  if (typeof ad?.by !== 'string' || !ad.by.trim() || ad.by.length > 60) return 'by: the name of the advertiser';
  if (typeof ad.image !== 'string') return 'image: an address';
  try {
    const u = new URL(ad.image, base);
    return u.protocol === 'data:' || (u.origin === new URL(base).origin && /^https?:$/.test(u.protocol))
      ? null
      : 'image: put the file next to your world. From elsewhere the advertiser would see who visits';
  } catch {
    return 'image: an address';
  }
}
/** Where the picture and the line with "Ad" go on a canvas: the picture is never cut off. */
export function layout(w, h, iw, ih) {
  const line = Math.round(Math.min(h * 0.2, Math.max(h * 0.11, w * 0.055))),
    room = h - line,
    k = Math.min(w / iw, room / ih);
  return { line, x: (w - iw * k) / 2, y: (room - ih * k) / 2, w: iw * k, h: ih * k };
}

/**
 * @param opts.THREE     the world's Three.js
 * @param opts.scene     the world's scene
 * @param opts.spots     [{ id, kind, at, out, size, on }], in units of your scene. at: the middle. out: where it faces. size: [width, height].
 *                       kind: 'board', 'wall', 'vehicle' or 'screen' (shines by itself). on: an object, or its name, that the surface moves with; at and out are then in its own coordinates.
 * @param opts.ads       { 'spot-id': { image, by, back } }: what hangs there. back: the colour around the picture. Leave it out and nothing hangs anywhere.
 * @param opts.unit      metres per unit of your scene, as in connect.map
 * @param opts.label     the word for advertising, in the language of your world
 * @param opts.material  (map, kind) => your own material, if your world has a render pipeline of its own
 */
export function createAds({
  THREE,
  scene,
  spots = [],
  ads = {},
  unit = 1,
  label = 'Ad',
  material = (map, kind) =>
    kind === 'screen' ? new THREE.MeshBasicMaterial({ map }) : new THREE.MeshLambertMaterial({ map })
}) {
  const all = new Map(),
    up = new Map(),
    turn = new Map();
  let gone = false;
  const base = typeof document === 'undefined' ? 'https://example.com' : document.baseURI;
  function add(s) {
    const no = wrongSpot(s) ?? (all.has(s.id) ? 'id: used twice' : null);
    if (no) throw new Error(`[web3d] surface ${s?.id ?? '?'}: ${no}`);
    all.set(s.id, s);
  }
  function clear(id) {
    turn.set(id, (turn.get(id) ?? 0) + 1);
    const m = up.get(id);
    if (!m) return;
    up.delete(id);
    m.removeFromParent();
    m.geometry.dispose();
    m.material.map?.dispose();
    m.material.dispose();
  }
  /** Paints a surface. paint: (context, width, height). */
  function draw(id, paint) {
    const s = all.get(id);
    if (!s) throw new Error(`[web3d] no surface ${id}`);
    clear(id);
    const on = typeof s.on === 'string' ? scene.getObjectByName(s.on) : (s.on ?? null);
    if (s.on && !on) {
      console.warn(`[web3d] surface ${id}: there is no object "${s.on}" in the scene yet`);
      return false;
    }
    const [w, h] = s.size,
      k = 1024 / Math.max(w, h),
      c = document.createElement('canvas');
    c.width = Math.max(64, Math.round(w * k));
    c.height = Math.max(64, Math.round(h * k));
    paint(c.getContext('2d'), c.width, c.height);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material(map, s.kind)),
      at = new THREE.Vector3(...s.at),
      out = new THREE.Vector3(...s.out);
    m.name = `web3d-ad-${id}`;
    m.userData.web3dAd = id;
    // Built upright in the world first, then handed to the object it moves with. So its size stays true even on a model that was scaled or turned.
    scene.updateWorldMatrix(true, false);
    (on ?? scene).updateWorldMatrix(true, false);
    (on ?? scene).localToWorld(at);
    out.transformDirection((on ?? scene).matrixWorld);
    m.position.copy(at).addScaledVector(out, 0.02 / unit);
    m.up.set(0, 1, 0);
    m.lookAt(at.clone().addScaledVector(out, 10));
    m.updateMatrixWorld();
    (on ?? scene).attach(m);
    up.set(id, m);
    return true;
  }
  function paint(g, w, h, img, iw, ih, { by, back = '#10151a' }) {
    const l = layout(w, h, iw, ih);
    g.fillStyle = back;
    g.fillRect(0, 0, w, h);
    g.drawImage(img, l.x, l.y, l.w, l.h);
    g.fillStyle = '#fff';
    g.fillRect(0, h - l.line, w, l.line);
    g.fillStyle = '#111';
    g.textBaseline = 'middle';
    g.font = `600 ${l.line * 0.7}px system-ui,sans-serif`;
    g.fillText(`${label} · ${by.trim()}`, l.line * 0.4, h - l.line * 0.47, w - l.line * 0.8);
  }
  /** Hangs up an advertisement, or takes it down with null. Resolves to true once it hangs. */
  async function set(id, ad) {
    if (!all.has(id)) throw new Error(`[web3d] no surface ${id}`);
    if (!ad) {
      clear(id);
      return false;
    }
    const no = wrongAd(ad, base);
    if (no) {
      console.warn(`[web3d] advertisement on ${id}: ${no}`);
      return false;
    }
    const mine = (turn.get(id) ?? 0) + 1;
    turn.set(id, mine);
    const img = new Image();
    img.src = new URL(ad.image, base).href;
    try {
      await img.decode();
    } catch {
      console.warn(`[web3d] advertisement on ${id}: the picture does not load`);
      return false;
    }
    if (gone || turn.get(id) !== mine) return false;
    return draw(id, (g, w, h) => paint(g, w, h, img, img.naturalWidth || 1024, img.naturalHeight || 576, ad));
  }
  /** A sample on one surface, to see how it would look. For building only. */
  function preview(id) {
    return draw(id, (g, w, h) => {
      const c = document.createElement('canvas'),
        l = layout(w, h, 1, 1).line,
        q = Math.min(w, h);
      c.width = w;
      c.height = h - l;
      const x = c.getContext('2d'),
        f = x.createLinearGradient(0, 0, w, c.height);
      f.addColorStop(0, '#0d5c63');
      f.addColorStop(0.55, '#3b3f9c');
      f.addColorStop(1, '#a0448f');
      x.fillStyle = f;
      x.fillRect(0, 0, w, c.height);
      x.fillStyle = '#fff';
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.font = `700 ${Math.min(q * 0.24, w * 0.13)}px system-ui,sans-serif`;
      x.fillText('Your sponsor', w / 2, c.height / 2, w * 0.9);
      paint(g, w, h, c, c.width, c.height, { by: 'Sample' });
    });
  }
  for (const s of spots) add(s);
  for (const [id, ad] of Object.entries(ads))
    if (all.has(id)) set(id, ad);
    else console.warn(`[web3d] advertisement for ${id}: there is no such surface`);
  return {
    add,
    set,
    preview,
    draw,
    clear,
    get shown() {
      return [...up.keys()];
    },
    dispose() {
      gone = true;
      for (const id of [...up.keys()]) clear(id);
      all.clear();
    }
  };
}
