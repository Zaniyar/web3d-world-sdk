// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// Finds surfaces in a Three.js world that could carry an advertisement, and lets the creator choose among them by tapping.
// A tool for building only: leave it out of the finished world. It changes nothing and sends nothing. Drawing is done by ads.js.
import { createAds } from './ads.js';

/** What a name gives away. Only words on their own, so "address" or "scart" do not count. */
const WORDS = [
  ['screen', /^(screens?|led|monitors?|displays?|tv|jumbotron)$/],
  ['board', /^(billboards?|hoardings?|posters?|adverts?|ads?|banners?|plakate?|tafeln?|signs?|signage|boards?)$/],
  ['vehicle', /^(taxis?|cabs?|bus|buses|trams?|trucks?|vans?|cars?|lorry|trains?|ferry)$/]
];
export const kindOf = (name) => {
  const w = words(name);
  return WORDS.find(([, re]) => w.some((x) => re.test(x)))?.[0] ?? null;
};

const NEVER = /^(windows?|glass|glazing|windshields?|windscreens?|sky|water|glas|fenster)$/,
  words = (name) =>
    String(name ?? '')
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .toLowerCase()
      .split(/[^a-z]+/);

/** The largest rectangle of set cells in a grid, as [column, row, columns, rows] by real size. */
export function largest(cells, n, m, w, h) {
  const tall = new Array(n).fill(0);
  let best = null,
    size = 0;
  for (let j = 0; j < m; j++) {
    for (let i = 0; i < n; i++) tall[i] = cells[j * n + i] ? tall[i] + 1 : 0;
    for (let i = 0; i < n; i++) {
      let low = tall[i];
      for (let k = i; k >= 0 && low; k--) {
        low = Math.min(low, tall[k]);
        const a = (i - k + 1) * w * low * h;
        if (a > size + 1e-9) {
          size = a;
          best = [k, j - low + 1, i - k + 1, low];
        }
      }
    }
  }
  return best;
}
/** The piece of a house wall we suggest: not the whole wall, above people's heads where there is room, in a shape pictures have. */
function crop(w, h) {
  let a = Math.min(w * 0.8, 12),
    b = Math.min(h * 0.8, 7);
  if (a > b * 2.5) a = b * 2.5;
  if (b > a * 1.5) b = a * 1.5;
  const lift = h > b + 3.5 ? 3 + b / 2 - h / 2 : 0;
  return [a, b, Math.min(lift, (h - b) / 2)];
}

/**
 * Looks through a scene for upright, flat, free surfaces. Takes a moment in a large world, so call it once and not in every frame.
 * @param opts.unit   metres per unit of your scene, as in connect.map
 * @param opts.skip   (object) => true for what should not be looked at, such as the sky or the visitor
 * @param opts.from   { x, z } where people usually are: what faces them comes first
 * @param opts.most   how many at most, the most promising first
 * @returns { spots, skipped }. Each spot: { id, kind, at, out, size, on, name }, ready for createAds(). kind: 'board', 'screen', 'vehicle' or 'wall'.
 *          skipped: objects it cannot look into (instanced, skinned or too large). Surfaces that are only painted, such as a window in a texture, look like wall to it: always check by eye.
 */
export function findSurfaces({ THREE, scene, unit = 1, skip = () => false, most = 40, from = null, triangles = 2e6 }) {
  const found = [],
    skipped = [],
    A = new THREE.Vector3(),
    B = A.clone(),
    C = A.clone(),
    N = A.clone(),
    E = A.clone(),
    mid = A.clone();
  let left = triangles;
  scene.updateMatrixWorld(true);
  const visit = (o, kind) => {
    if (!o.visible || o.name === 'web3d' || o.userData.web3dAd || words(o.name).some((w) => NEVER.test(w)) || skip(o))
      return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    kind = kindOf(o.name) ?? kind;
    if (
      o.isMesh &&
      m?.visible !== false &&
      !(m?.transparent && m.opacity < 0.5) &&
      !words(m?.name).some((w) => NEVER.test(w))
    ) {
      const p = o.geometry?.attributes.position,
        n = (o.geometry?.index?.count ?? p?.count ?? 0) / 3;
      if (!p || o.isInstancedMesh || o.isBatchedMesh || o.isSkinnedMesh || n > left) {
        if (p) skipped.push(o);
      } else {
        left -= n;
        look(o, kind ?? kindOf(m?.name), p, n);
      }
    }
    for (const c of o.children) visit(c, kind);
  };
  function look(o, kind, p, n) {
    const ix = o.geometry.index,
      planes = new Map();
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    mid.copy(o.geometry.boundingSphere.center).applyMatrix4(o.matrixWorld);
    const turned = o.matrixWorld.determinant() < 0;
    for (let i = 0; i < n * 3; i += 3) {
      const at = (v, k) =>
        v
          .fromBufferAttribute(p, ix ? ix.getX(i + k) : i + k)
          .applyMatrix4(o.matrixWorld)
          .sub(mid);
      at(A, 0);
      at(B, turned ? 2 : 1);
      at(C, turned ? 1 : 2);
      N.subVectors(B, A).cross(E.subVectors(C, A));
      const twice = N.length();
      if (!(twice > 1e-9)) continue;
      N.divideScalar(twice);
      if (Math.abs(N.y) > 0.08) continue;
      const turn = Math.atan2(N.x, N.z),
        far = A.dot(N) * unit,
        key = ((Math.round((turn * 90) / Math.PI + 0.137) + 180) % 180) + '|' + Math.round(far * 20 + 0.137);
      let g = planes.get(key);
      if (!g) planes.set(key, (g = { nx: N.x, nz: N.z, t: [] }));
      for (const v of [A, B, C]) g.t.push(v.x * g.nz - v.z * g.nx, v.y, v.dot(E.set(g.nx, 0, g.nz)));
    }
    for (const g of planes.values())
      for (const r of split(g.t)) {
        const rect = inside(r);
        if (rect)
          found.push({
            on: o,
            kind,
            nx: g.nx,
            nz: g.nz,
            ...rect,
            x: mid.x + rect.u * g.nz + rect.d * g.nx,
            y: mid.y + rect.v,
            z: mid.z - rect.u * g.nx + rect.d * g.nz
          });
      }
  }
  /** Triangles of one plane that hang together. Two houses in a row are two surfaces. */
  function split(t) {
    const up = [],
      root = (i) => {
        while (up[i] !== i) i = up[i] = up[up[i]];
        return i;
      },
      corner = new Map(),
      id = (i) => {
        const k = Math.round(t[i] * unit * 50) + '|' + Math.round(t[i + 1] * unit * 50);
        let c = corner.get(k);
        if (c === undefined) {
          c = up.length;
          up.push(c);
          corner.set(k, c);
        }
        return c;
      },
      first = [];
    for (let i = 0; i < t.length; i += 9) {
      const a = id(i),
        b = id(i + 3),
        c = id(i + 6);
      up[root(b)] = root(a);
      up[root(c)] = root(a);
      first.push(a);
    }
    const out = new Map();
    first.forEach((a, k) => {
      const r = root(a);
      let l = out.get(r);
      if (!l) out.set(r, (l = []));
      for (let i = 0; i < 9; i++) l.push(t[k * 9 + i]);
    });
    return out.values();
  }
  /** The full rectangle, or the largest free one between windows and gables. */
  function inside(t) {
    let u0 = Infinity,
      u1 = -Infinity,
      v0 = Infinity,
      v1 = -Infinity,
      d = 0,
      area = 0;
    for (let i = 0; i < t.length; i += 3) {
      u0 = Math.min(u0, t[i]);
      u1 = Math.max(u1, t[i]);
      v0 = Math.min(v0, t[i + 1]);
      v1 = Math.max(v1, t[i + 1]);
      d += (t[i + 2] * 3) / t.length;
    }
    for (let i = 0; i < t.length; i += 9)
      area += Math.abs((t[i + 3] - t[i]) * (t[i + 7] - t[i + 1]) - (t[i + 6] - t[i]) * (t[i + 4] - t[i + 1])) / 2;
    let w = u1 - u0,
      h = v1 - v0;
    if (w * unit < 1.2 || h * unit < 0.6 || area * unit * unit < 1) return null;
    if (area < w * h * 0.97) {
      const n = 40,
        m = 40,
        cells = new Uint8Array(n * m),
        a = w / n,
        b = h / m;
      for (let i = 0; i < t.length; i += 9) {
        const s = (ax, ay, bx, by, x, y) => (bx - ax) * (y - ay) - (by - ay) * (x - ax),
          lo = (k, z, q) => Math.max(0, Math.floor((Math.min(t[i + k], t[i + k + 3], t[i + k + 6]) - z) / q)),
          hi = (k, z, q, top) =>
            Math.min(top - 1, Math.floor((Math.max(t[i + k], t[i + k + 3], t[i + k + 6]) - z) / q));
        for (let y = lo(1, v0, b); y <= hi(1, v0, b, m); y++)
          for (let x = lo(0, u0, a); x <= hi(0, u0, a, n); x++) {
            const X = u0 + (x + 0.5) * a,
              Y = v0 + (y + 0.5) * b,
              p = s(t[i], t[i + 1], t[i + 3], t[i + 4], X, Y),
              q = s(t[i + 3], t[i + 4], t[i + 6], t[i + 7], X, Y),
              r = s(t[i + 6], t[i + 7], t[i], t[i + 1], X, Y);
            if ((p >= 0 && q >= 0 && r >= 0) || (p <= 0 && q <= 0 && r <= 0)) cells[y * n + x] = 1;
          }
      }
      const best = largest(cells, n, m, a, b);
      if (!best) return null; // one cell of margin, where the grid is not exact
      u0 += (best[0] + 0.5) * a;
      v0 += (best[1] + 0.5) * b;
      w = (best[2] - 1) * a;
      h = (best[3] - 1) * b;
      if (w * unit < 1.2 || h * unit < 0.6) return null;
    }
    return { u: u0 + w / 2, v: v0 + h / 2, d, w, h };
  }
  for (const c of scene.children) visit(c, null);
  const ray = new THREE.Raycaster(),
    ahead = new THREE.Vector3();
  ray.camera = new THREE.PerspectiveCamera();
  ray.near = 0; // sprites ask for a camera
  const solid = (q) => shown(q.object) && !q.object.userData.web3dAd && !skip(q.object),
    sides = new Map();
  scene.traverse((o) => {
    for (const m of [o.material].flat())
      if (m && !sides.has(m)) {
        sides.set(m, m.side);
        m.side = THREE.DoubleSide;
      }
  }); // rays should also see walls from behind, put back below
  /** Is there room in front of a surface, so that people can see it? */
  const open = (x, y, z, nx, nz, w, h, far) => {
    ray.far = 60 / unit;
    ray.set(A.set(x, y, z).addScaledVector(ahead.set(nx, 0, nz), 0.03 / unit), ahead);
    const first = ray.intersectObject(scene, true).find(solid);
    if (
      first?.face &&
      first.object.geometry.attributes.position.count > 6 &&
      E.copy(first.face.normal).transformDirection(first.object.matrixWorld).dot(ahead) > 0
    )
      return false; // the first thing we see is an inside: the neighbouring house touches this one
    ray.far = far / unit;
    ahead.set(nx, 0, nz);
    return [
      [0, 0],
      [-0.4, -0.35],
      [0.4, -0.35],
      [-0.4, 0.35],
      [0.4, 0.35]
    ].every(([a, b]) => {
      ray.set(A.set(x + a * w * nz, y + b * h, z - a * w * nx).addScaledVector(ahead, 0.03 / unit), ahead);
      return !ray.intersectObject(scene, true).some(solid);
    });
  };
  // Something thin that stands free has a back of the same size close behind it, also when the whole street is one mesh.
  const near = new Map(),
    cell = (x, z) => Math.floor((x * unit) / 2) + '|' + Math.floor((z * unit) / 2);
  for (const f of found) {
    const k = cell(f.x, f.z),
      l = near.get(k);
    l ? l.push(f) : near.set(k, [f]);
  }
  const backOf = (f) => {
    if (f.on.geometry.attributes.position.count <= 6) return f;
    for (let i = -1; i < 2; i++)
      for (let j = -1; j < 2; j++)
        for (const g of near.get(cell(f.x + (i * 2) / unit, f.z + (j * 2) / unit)) ?? []) {
          const deep = ((f.x - g.x) * f.nx + (f.z - g.z) * f.nz) * unit;
          if (
            f.nx * g.nx + f.nz * g.nz < -0.98 &&
            deep > 0 &&
            deep < 0.6 &&
            Math.hypot(f.x - g.x, f.y - g.y, f.z - g.z) * unit < 0.7 &&
            Math.abs(f.w - g.w) < 0.1 * f.w &&
            Math.abs(f.h - g.h) < 0.1 * f.h
          )
            return g;
        }
    return null;
  };
  for (const f of found) {
    const g = !f.kind && f.w * unit < 30 && f.h * unit < 20 ? backOf(f) : null,
      thin = !!g && open(g.x, g.y, g.z, -f.nx, -f.nz, f.w, f.h, 0.5);
    f.score =
      (f.kind ? 4 : 0) +
      (thin ? 2 : 0) +
      Math.min(1, (f.w * f.h * unit * unit) / 40) +
      (from && (from.x - f.x) * f.nx + (from.z - f.z) * f.nz > 0
        ? Math.max(0, 1.5 - (Math.hypot(from.x - f.x, from.z - f.z) * unit) / 80)
        : 0);
    f.kind ??= thin ? 'board' : 'wall';
  }
  found.sort((a, b) => b.score - a.score);
  const spots = [],
    count = {};
  for (const f of found) {
    if (spots.length >= most) break;
    let w = f.w * 0.96,
      h = f.h * 0.94,
      v = 0;
    if (f.kind === 'wall') [w, h, v] = crop(f.w * unit, f.h * unit).map((x) => x / unit);
    if ((f.kind === 'wall' && w * h * unit * unit < 4) || !open(f.x, f.y + v, f.z, f.nx, f.nz, w, h, 2.5)) continue;
    const at = new THREE.Vector3(f.x, f.y + v, f.z),
      out = new THREE.Vector3(f.nx, 0, f.nz);
    const moves = f.kind === 'vehicle',
      name = `${f.kind}-${(count[f.kind] = (count[f.kind] ?? 0) + 1)}`,
      tidy = (q) => q.toArray().map((x) => +x.toFixed(3));
    if (moves) {
      f.on.worldToLocal(at);
      out.transformDirection(f.on.matrixWorld.clone().invert());
    }
    spots.push({
      id: name,
      kind: f.kind,
      at: tidy(at),
      out: tidy(out),
      size: [+w.toFixed(2), +h.toFixed(2)],
      ...(moves && { on: f.on }),
      name: f.on.name || f.on.parent?.name || ''
    });
  }
  for (const [m, side] of sides) m.side = side;
  return { spots, skipped };
}
const shown = (o) => {
  for (; o; o = o.parent) if (!o.visible) return false;
  return true;
};

/** The chosen surfaces as text for the world's own code. */
export const codeOf = (spots) =>
  `const spots = [\n${spots.map(({ id, kind, at, out, size, on }) => '  ' + JSON.stringify({ id, kind, at, out, size, ...(on && { on: typeof on === 'string' ? on : on.name || 'NAME OF THE OBJECT IT MOVES WITH' }) })).join(',\n')}\n];`;

/**
 * Shows what was found as numbered frames in the world. Tap a frame to choose it, tap any other wall to add one there, then copy the list.
 * @param opts.camera  () => current camera
 * @param opts.canvas  the element that receives taps
 * All others as in findSurfaces(). Returns { spots, chosen, dispose }.
 */
export function pickSurfaces({ THREE, scene, camera, canvas, unit = 1, skip = () => false, ...rest }) {
  const { spots, skipped } = findSurfaces({
      THREE,
      scene,
      unit,
      skip,
      from: camera().getWorldPosition(new THREE.Vector3()),
      ...rest
    }),
    chosen = new Set(),
    ads = createAds({
      THREE,
      scene,
      spots,
      unit,
      material: (map) => new THREE.MeshBasicMaterial({ map, toneMapped: false })
    });
  let own = 0;
  const frame = (s) => {
    const i = spots.indexOf(s) + 1;
    ads.draw(s.id, (g, w, h) => {
      const q = Math.min(w, h);
      g.fillStyle = 'rgb(6,32,44)';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#8ff3e4';
      g.lineWidth = q * 0.05;
      g.strokeRect(q * 0.04, q * 0.04, w - q * 0.08, h - q * 0.08);
      g.fillStyle = '#fff';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `700 ${q * 0.42}px system-ui,sans-serif`;
      g.fillText(i, w / 2, h * 0.42);
      g.font = `500 ${Math.min(q * 0.13, w * 0.07)}px system-ui,sans-serif`;
      g.fillText(`${s.size.map((x) => (x * unit).toFixed(1)).join(' × ')} m`, w / 2, h * 0.75);
    });
  };
  const bar = document.createElement('div'),
    say = document.createElement('span'),
    copy = document.createElement('button');
  bar.style.cssText =
    'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:60;display:flex;gap:16px;align-items:center;max-width:calc(100vw - 32px);box-sizing:border-box;padding:10px 10px 10px 22px;border-radius:30px;background:#04141e;color:#fff;font:500 16px/1.3 system-ui,sans-serif';
  copy.style.cssText =
    'min-height:44px;padding:0 20px;border:0;border-radius:22px;background:#8ff3e4;color:#02211f;font:600 16px system-ui,sans-serif;cursor:pointer';
  copy.type = 'button';
  bar.append(say, copy);
  document.body.append(bar);
  const tell = () => {
      say.textContent = `${spots.length} surfaces, ${chosen.size} chosen`;
      copy.textContent = 'Copy';
    },
    toggle = (s) => {
      if (chosen.delete(s)) frame(s);
      else {
        chosen.add(s);
        ads.preview(s.id);
      }
      tell();
    };
  copy.onclick = async () => {
    const text = codeOf([...chosen]);
    console.log(text);
    try {
      await navigator.clipboard.writeText(text);
      copy.textContent = 'Copied';
    } catch {
      copy.textContent = 'See the console';
    }
  };
  const ray = new THREE.Raycaster(),
    P = new THREE.Vector2();
  let down = null;
  function tap(x, y) {
    const b = canvas.getBoundingClientRect();
    document.pointerLockElement
      ? P.set(0, 0)
      : P.set(((x - b.left) / b.width) * 2 - 1, 1 - ((y - b.top) / b.height) * 2);
    ray.setFromCamera(P, camera());
    const hit = ray.intersectObject(scene, true).find((h) => h.object.isMesh && shown(h.object) && !skip(h.object));
    if (!hit) return;
    const id = hit.object.userData.web3dAd;
    if (id) return toggle(spots.find((s) => s.id === id));
    if (!hit.face) return;
    const out = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    if (Math.abs(out.y) > 0.2) return;
    out.y = 0;
    out.normalize();
    if (out.dot(ray.ray.direction) > 0) out.negate();
    const s = {
      id: `own-${++own}`,
      kind: 'wall',
      at: hit.point.toArray().map((v) => +v.toFixed(3)),
      out: out.toArray().map((v) => +v.toFixed(3)),
      size: [+(4 / unit).toFixed(2), +(2.25 / unit).toFixed(2)]
    };
    spots.push(s);
    ads.add(s);
    toggle(s);
  }
  const press = (e) => {
      down = [e.clientX, e.clientY];
    },
    lift = (e) => {
      if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 6) tap(e.clientX, e.clientY);
      down = null;
    };
  canvas.addEventListener('pointerdown', press);
  canvas.addEventListener('pointerup', lift);
  for (const s of spots) frame(s);
  tell();
  if (skipped.length)
    console.info(
      `[web3d] ${skipped.length} objects were not searched (instanced, skinned or very large). Tap their walls to add a surface there.`,
      skipped
    );
  return {
    spots,
    chosen,
    skipped,
    dispose() {
      canvas.removeEventListener('pointerdown', press);
      canvas.removeEventListener('pointerup', lift);
      bar.remove();
      ads.dispose();
    }
  };
}
