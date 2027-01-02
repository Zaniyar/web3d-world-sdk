# Connect a 3D world to Web3D.World

**If a creator gave you this link, this page is your whole task.** They want the 3D world in the current project connected to Web3D.World. You need no further instructions: work through steps 1 to 7 in order, and ask only where a step tells you to. The page is long. If your tool cuts it off, load the rest before you start: the steps end with "7. Hand over", and the extras after them are only for some worlds.

Web3D.World is a globe of 3D worlds that other people built. Visitors dive into a world, meet others there, keep one passport with money and energy, and walk through a portal into the next world. The world stays on its own address with its own code, look and controls. Our site shows it in an iframe and talks to it through a small SDK (version 1).

## The job in short

1. Read the code of the world, then build in the SDK: arrival, other travellers, portal.
2. Ask the creator four short questions, then write `web3d.json` next to the page.
3. Let the creator publish it the way this project is usually published, run our check, and fix what it reports until it passes.
4. Tell the creator to submit the world themselves.

**Where the code comes from.** The SDK is a handful of plain JavaScript files that the browser loads from `https://web3d.world/sdk/v1/` when the world runs inside our page. Your project needs no npm package, no account and no key. Only the optional test on your own computer in step 6 clones a repository and installs something, and that stays outside the project. The code you write yourself is in step 2, ready to copy. You can read the source at https://github.com/Zaniyar/web3d-world-sdk.

## Rules

- **Do not change how the world looks or plays,** except where a step below asks for it.
- **It must keep working on its own address exactly as before,** also when web3d.world cannot be reached.
- **Ask before you write the creator's name, link or consent.** Never make up an answer and never consent for them.
- **Never submit the world and never confirm anything for the creator.** You may run the check. It publishes nothing.
- **Do not publish or deploy without the creator's yes,** unless they already told you to.
- **Our check and this page never need passwords, keys or private files.** Do not send any.

**Licence.** You may use the SDK under the [Apache License 2.0](https://web3d.world/sdk/v1/LICENSE), Copyright 2026 Zaniyar Jahany. It covers the SDK and the code examples on this page. The world stays the creator's own, under the licence they choose.

You need the code of a 3D world that runs in the browser and shows a real place on Earth. If the current project is something else, ask the creator where the world is. If it has no public `https://` address yet, do steps 1 to 5 first and then ask where it will be published.

## 1. Find out about the world

Look in the code for:

- the axes and the scale: how many metres is one unit, where is north, what is the ground plane. The SDK expects **y up** and the ground in **x and z**. If your engine has z up, swap the axes in the calls below.
- a point whose real coordinates you know. Geographic worlds usually have an origin (lat, lon) in the code.
- **which part of the Earth the world really covers.** Your world lies over the real Earth like a layer, so we need its exact outline. Take it from what is built: the bounding box or tile list of the map data, the edge of the terrain, or the outer houses and streets. Leave out empty ground, sea and backdrop where nothing is built, even if people can walk there. Water that people can cross by boat belongs to it. The outline is no wall: people can still walk past it.
- one to three landmarks inside the world, such as a church, a bridge or a street corner, with their position in the scene. Look up their real coordinates **on a map or in the source data**, not by converting them from the scene. They prove that scale and north are right. If you cannot open a map, ask the creator for one: a right click on the church in an online map shows both numbers. Never move a number until the check passes, because travellers would then arrive in the wrong spot. If you know a coordinate only roughly, say so in your report.
- where the position and view direction of the player live, and how to move the player to another spot at once.
- the render loop, and the moment when loading is finished.

If the world has a start screen, skip it when the world runs inside Web3D.World, because the visitor has already chosen it. If that screen explained the controls or the goal, show this in the world for a few seconds instead. Pointer lock and sound still need a first click into the world.

## 2. Build in the SDK

Load it only when the page runs inside another page, so that nothing changes on your own address:

```js
// web3d-link.js
const SDK = 'https://web3d.world/sdk/v1/';

// First: say hello. Call it first, before the heavy loading starts.
export async function openWeb3D() {
  if (window.parent === window) return null;                        // running on its own
  try {
    const [{ connect, dirOf }, { createPresence }] = await Promise.all([
      import(/* @vite-ignore */ /* webpackIgnore: true */ SDK + 'web3d.js'),
      import(/* @vite-ignore */ /* webpackIgnore: true */ SDK + 'scene.js')
    ]);
    return { link: await connect(), dirOf, createPresence };        // never resolves inside any other site
  } catch (e) { console.warn('Playing without Web3D.World', e); return null; }
}

// Then: join, as soon as the scene and the player exist.
export function joinWeb3D({ link, dirOf, createPresence }, { THREE, scene, getCamera, groundAt, material, player, isFree = () => true }) {
  const put = ({ lat, lon, bearing }) => {                          // bearing: 0 north, 90 east
    const [x, z] = link.local(lat, lon), [dx, dz] = dirOf(link.frame, bearing, x, z);
    player.moveTo(x, z, dx, dz);                                    // at once, no walking. In a wall or in water: look in growing circles for the nearest free spot
  };
  put(link.arrival);
  link.on('place', put);                                            // moved here from a neighbouring world

  const presence = createPresence(link, {
    THREE, scene,
    camera: getCamera,                                              // () => the current camera
    ground: groundAt,                                               // (x, z, h) => height of the ground
    basic: material                                                 // ({ color }) => an unlit material
  });
  // The portal: 12 metres ahead, or turned aside until nothing stands in the way before and behind it
  const m = 1 / (link.frame.unit ?? 1), way = (turn) => dirOf(link.frame, link.arrival.bearing + turn, player.x, player.z);
  const open = ([dx, dz]) => [2, 4, 6, 8, 10, 12, 14, 16].every((d) => [-2, 0, 2].every((s) =>
    isFree(player.x + (dx * d - dz * s) * m, player.z + (dz * d + dx * s) * m)));
  const [dx, dz] = way([0, 30, -30, 60, -60, 90, -90, 135, -135, 180].find((turn) => open(way(turn))) ?? 0);
  const x = player.x + dx * 12 * m, z = player.z + dz * 12 * m;
  presence.placePortal(x, z, dx, dz, groundAt(x, z, 0));

  return {
    link,
    ready: () => link.ready(),
    update(dt) {                                                    // once per frame, dt in seconds
      link.pose(player.x, player.y, player.z, player.dx, player.dz);
      presence.update(dt, player);
    }
  };
}
```

`player.x, y, z` is the position in world units, `y` at the feet. `player.dx, dz` is the horizontal view direction. `isFree(x, z)` returns `false` where a wall, water or another obstacle stands; use the collision test your world already has. Leave it out only if nothing blocks people. For `material`, `({ color }) => new THREE.MeshBasicMaterial({ color, fog: false })` fits most Three.js worlds; with a WebGPU renderer use `MeshBasicNodeMaterial`. If your world computes exposure or colour in its own shaders or in post-processing, the figures and the portal can come out too dark or too bright. Then return a material that goes through the same steps as yours, and compare: the portal should be light turquoise (`#8ff3e4`). If tone mapping washes it out to white, darken the colour first. In a world with bloom and tone mapping, squaring the three linear colour values worked.

Then in the world:

```js
let web3d = null;
const hello = openWeb3D();                      // at the very start. Do not await it here
// ... load and build the world as always, and wait until that is done ...
hello.then((w) => {
  if (!w) return;                               // on its own address: nothing changes
  web3d = joinWeb3D(w, { /* ... */ });          // skip the start screen here
  web3d.ready();                                // when everything is loaded and the player stands in place
});
// in the render loop:
web3d?.update(dt);
```

**Never hold up the world for the answer.** If someone shows the world inside another website, the answer never comes, and the world has to start as usual.

Three things are required, and the automatic test checks each of them:

| Part | How | What the test does |
|---|---|---|
| **Passport and arrival** | `link.arrival`, `link.on('place')`, `link.pose()`, `link.ready()` | arrives at your first arrival point, then moves the traveller to others |
| **Multiplayer** | `createPresence()`, or `link.on('peers')` and your own figures | puts a second traveller in front of the first |
| **Portal** | `presence.placePortal()`, or `link.portalSpot()` and `link.portal()` | walks through it |

**Move people at human speed.** About 1.8 metres per second without a key held, and 4 to 6 with Shift. The SDK draws walking up to 2.4 metres per second and running above that, so a visitor who moves at 4 without Shift looks as if they were always running. Speed up and slow down over about half a second. The SDK turns the visitor's own figure smoothly when `dx` and `dz` change, so pass the direction as it is.

**Tell us how the visitor moves.** Our server accepts 14 metres per second on foot, with a single jump now and then for a teleport. Faster positions are ignored, and the others then see the visitor standing still. If your world lets people cycle, drive or fly by its own means, add the way as the last value: `link.pose(x, y, z, dx, dz, 'bike')` up to 28 m/s, `'car'` up to 90, `'fly'` up to 320. On foot, leave it out. These are the outer limits for a person, not a speed to aim for. Vehicles that people share, boats included, need no such value, see "Vehicles, doors and other things people share": while someone sits, the server uses the place of the vehicle.

Place the portal where a visitor sees it soon after arriving and can walk through it from both sides. The example looks for free ground 12 metres away with `isFree`. If it finds none, it puts the portal straight ahead, so look at the result once. One portal is enough, near the arrival point where the visitor lands.

Many visitors come by phone. Follow every `resize` event with the canvas and the camera, and let people move and look around by touch if the world can do that on its own address. If it cannot, leave it as it is, and tell the creator in step 7 that visitors on a phone cannot walk yet. The test turns the window to 412 by 860 at the end and reports a hint if the picture does not follow.

The Web3D.World display floats over the top of the window. Move your own controls below `var(--web3d-top)`, which the SDK sets on the page.

A round button for time, season and style can float in the **bottom right corner**, over your world. Whatever lies under it cannot be clicked or tapped. The SDK sets `--web3d-corner-w` and `--web3d-corner-h` to the width and height of that corner, about 110 to 130 pixels, and to 0 while nothing is there. Where another world covers the spot a visitor stands on, small round pictures of those worlds appear around the button, and one tap switches to that world on the same spot. The corner then grows to about 190 pixels, so read the two values live and do not copy them. Keep your own buttons out of it, above all "Get in" on a phone:

```css
.my-button { position: fixed; right: 20px; bottom: calc(20px + var(--web3d-corner-h, 0px)); }
```

### Which extras do you need?

**Did the creator send settings along with the link?** They come from https://web3d.world/customize. Then the choice is made: build in exactly those extras and no others, see "Settings the creator sent along". The questions in step 4 stay open.

The extras stand at the end of this page, after step 7. Read only those that fit the world:

| The world … | Read |
|---|---|
| does not use Three.js | "Without Three.js". You need it for this step. |
| has a car, boat, lift, door or anything else people use together | "Vehicles, doors and other things people share" |
| has its own multiplayer, scores, money or a loading screen | "State, money and connection" |
| has its own characters or clothes, or shows the visitor from behind | "Your own figures for the others", "The visitor themselves", "Avatars that people bring along" |
| should be livelier: jumping, games, a race | "Jump, duck and slap", "Games without code", "A race" |
| has rain, lanterns, bags or other things to hold | "Things in the hand" |
| has buttons of its own, such as fly, map, views or places | "Your own buttons in our menu" |
| should feel good with a phone as the controller | "The phone as a controller". It also works without. |
| changes with the time of day or the season | "Time of day and seasons" |
| should open in a headset, and the creator wants it | "VR headsets (beta)" |
| should carry advertising, and the creator asked for it | "Surfaces for advertising (trial)" |

None of them is needed to pass the check. The first version may well do without.

## 3. Allow our page to show the world

- Do not send `X-Frame-Options`. If you send a Content-Security-Policy with `frame-ancestors`, add `https://web3d.world`.
- If you send `script-src`, add `https://web3d.world`.
- The address must show the world without a login or a bot check, and it must not redirect.

## 4. Ask the creator

Ask these questions, all at once, and wait for the answers. If you work without a creator who can answer, leave out `creator` and `consent`, finish the rest and list the questions in your report:

1. Which name and which link should appear as the creator?
2. From which age is the world suitable: 0, 6, 12 or 16?
3. Does it show today or another time? If another time: is it documented, reconstructed or imagined?
4. Have you read the terms on https://web3d.world/creators#terms, and do you agree?

Write the consent only after a clear yes to question 4. Never put an email address, phone number or other private contact into `web3d.json`, because everybody can read that file. If creators want to be reachable, they enter their email themselves in the form on https://web3d.world/creators.

## 5. Add web3d.json

Put this file next to the page. For `https://example.com/lisbon/` that is `https://example.com/lisbon/web3d.json`. It proves that the site is yours, and it holds everything we show.

```json
{
  "web3d": 1,
  "url": "https://example.com/lisbon/",
  "name": "Lisbon at dusk",
  "about": { "en": "Climb the hills of Alfama and ride tram 28.", "de": "Steig auf die Hügel der Alfama und fahr mit dem Tram 28." },
  "place": { "name": "Lisboa", "country": "PT", "lat": 38.7118, "lon": -9.1300, "timezone": "Europe/Lisbon" },
  "creator": { "name": "Name of the creator", "url": "https://example.com" },
  "age": 6,
  "style": ["low-poly"],
  "era": "today",
  "license": { "code": "MIT", "data": "OpenStreetMap contributors, ODbL" },
  "consent": { "by": "Name of the creator", "date": "2026-12-30", "terms": 1 },
  "connect": {
    "map": { "lat": 38.7118, "lon": -9.1300, "x": 0, "z": 0, "unit": 1, "north": 0 },
    "area": {
      "type": "Polygon",
      "coordinates": [[[-9.1360, 38.7150], [-9.1262, 38.7160], [-9.1240, 38.7095], [-9.1330, 38.7082], [-9.1360, 38.7150]]]
    },
    "check": [
      { "name": "Castelo de São Jorge", "lat": 38.7139, "lon": -9.1335, "x": -304.4, "z": -233.1 }
    ],
    "arrivals": [
      { "id": "square", "name": "Largo das Portas do Sol", "lat": 38.7118, "lon": -9.1300, "bearing": 90 }
    ],
    "places": [
      { "id": "viewpoint", "name": "Viewpoint", "lat": 38.7120, "lon": -9.1297, "radius": 15 }
    ]
  }
}
```

**Required:** `web3d`, `url`, `name`, `about`, `place`, `creator`, `age`, `style`, `consent`, and in `connect`: `map`, `area`, `check` and `arrivals`. Everything else is optional.

| Field | Meaning |
|---|---|
| `name`, `about` | Up to 80 and 400 characters. `about` may also be a single English text. German (`de`) and Kurdish (`ku`) are optional and shown to visitors who chose that language. |
| `place` | The real place: its own name, two-letter country code, coordinates, time zone |
| `age` | The youngest age: 0, 6, 12 or 16. Worlds for adults only are not listed. |
| `style` | One to three, the most important first: `realistic`, `stylized`, `low-poly`, `pixel-art`, `voxel`, `hand-drawn`, `cyberpunk`, `other` |
| `era` | `"today"`, or years such as `{ "from": 1902, "to": 1905, "certainty": "reconstructed" }`. `certainty` is `documented`, `reconstructed` or `imagined`. Years before our era are negative. |
| `moment` | Optional: `{ "time": "shared", "month": 6 }`. For each a fixed value, `"live"`, `"shared"` or `"any"`, see "Time of day and seasons". Without it everyone sees the same and nobody can change it. |
| `figures` | Optional: avatars your visitors may wear, see "Avatars that people bring along". At most 12, each with `id`, `name`, `file` (a `.w3a` file on the same site) and `leaves`. |
| `look` | Optional: how our ring menu looks over your world, and our menu in a headset. Without it, the look follows the first `style`. Example: `{ "material": "paper", "shape": "round", "font": "hand", "colors": ["#ffd27a", "#ff7ac8"] }`. Every part may be left out. `material`: `glass`, `metal`, `paper`, `pixel`, `neon`, `clay`, `facet`. `shape`: `liquid`, `round`, `angular`. `font`: `sans`, `serif`, `mono`, `rounded`, `hand`. `colors`: one or two in the form `#rrggbb`; we lighten colours that are too dark to read on. Pick what fits the world and tell the creator what you chose. |
| `license` | Optional, leave it out if you do not know it. If you give it, both parts are needed: `code`, the licence of the code, and `data`, the source and licence of the map data and models. If all of it is the creator's own work, write that in `data`. |
| `connect.map` | One point on Earth (`lat`, `lon`) and where it lies in your scene (`x`, `z`). `unit`: metres per unit. `north`: where north is, 0 means -z, 90 means +x, 180 means +z. `mirrored: true` only if east and west are swapped. |
| `connect.map.points` | Only for worlds that reach further than 25 km, such as a region or a whole country: 16 to 200 points `[lat, lon, x, z]` of your own map, see "A whole country". `north` and `mirrored` are not needed then. |
| `connect.area` | The outline of what you built, as a GeoJSON `Polygon` or `MultiPolygon` in WGS84. **Longitude comes first.** Repeat the first corner at the end. Up to 500 points, a few dozen are usually enough. Parts you did not build may be holes or simply lie outside. No point may be more than 25 km from the map point. Larger worlds need `connect.map.points`, see "A whole country". |
| `connect.check` | Required together with `area`. One to three known points: real coordinates from a map (`lat`, `lon`) and where the same point lies in your scene (`x`, `z`). At least one should be 100 m or more from the map point. We compare them: more than 20 m off, or 2 % of the distance, does not pass. With `connect.map.points`: three to twelve points in different corners, 20 m at most. |
| `connect.arrivals` | 1 to 12 spots inside the area where travellers arrive. `bearing`: where they look, 0 north, 90 east. The first is the default. |
| `connect.places` | Up to 20 spots inside the area that give a stamp in the passport, `radius` 3 to 300 metres |
| `connect.passages` | `true` lets visitors leave lights and lasting passages at your `connect.places`, leading to places in other worlds. They are drawn by the SDK on top of your world and stored on our server; your files stay as they are. Off unless you set it. Set it back to `false` and they are gone from your world. Ask the creator before you switch it on |
| `connect.shops` | Optional. Buying is not switched on yet, so nobody can buy anything in your world today; this settles it for later. Some people will wear clothes from a real shop. Leave it out and such clothes look as they are, with their logo. No price is shown: only whoever taps the person (in VR: points at them) or opens the list of people nearby sees which shop a piece is from, and can buy it there. `"plain"` keeps that but draws the clothes without lettering or logo. `false` keeps shops out completely, lettering included. `true` is the same as leaving it out. Taps on your own buttons, drags, and taps during a game are never used, and your world still receives every event. Ask the creator which of the three they want |
| `connect.can` | Optional: what visitors can do themselves, out of `walk`, `drive`, `ride`, `fly`. Without it: `["walk"]`. `drive` needs a shared vehicle with a driver's seat, `ride` a shared thing with a seat. |
| `connect.keys` | Only with `drive`: the keys to get in and out (`enter`) and to drive forward (`forward`), as in `KeyboardEvent.code`. Without it: `KeyF` and `KeyW`. |
| `connect.needs` | `["webgpu"]` only if the world does not run without it |
| `connect.vr` | `true` if visitors can enter VR, see "VR headsets (beta)". Without it the browser refuses VR inside our page. |
| `connect.voice` | Optional: `false` switches voice off for the whole world, `"own"` keeps it inside your world. Without it people nearby can talk, also with those in other worlds at the same place. |
| `connect.radius` | Old form instead of `area`: a circle around the map point, 50 to 25000 metres. Use `area`. |
| `assets` | Reserved for sharing models later. Leave it out. |
| `listed` | `false` takes the world off the globe without deleting the file |

Several worlds may cover the same place, in another style or another time. Nobody owns a place. Travellers can switch on the spot between worlds that both cover it, so an honest outline brings you visitors: where you have built nothing, nobody lands in your world.

### A whole country

Skip this if no part of your world is more than 25 km from the map point.

The Earth is round, and every engine and every national survey flattens it in its own way. Over a few kilometres one point, a scale and a direction describe that well. Over a country they would put people and portals hundreds of metres off. So you give us a grid of points from your own map, and we work out the rest to a few centimetres. It does not matter which projection you use, and up to 2500 km from the map point are possible.

Let the world compute the points with **the same function that places its buildings**. Do not type them from a map and do not write a second function for it:

```js
// Run this once in your world or in Node and copy the output into connect.map.points.
const S = 50.7, W = 3.2, N = 53.6, E = 7.3;       // a rectangle around all of connect.area, in degrees
const points = [];
for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
  const lat = +(S + (N - S) * i / 7).toFixed(6), lon = +(W + (E - W) * j / 7).toFixed(6);
  const { x, z } = worldFromLatLon(lat, lon);      // yours
  points.push([lat, lon, +x.toFixed(2), +z.toFixed(2)]);
}
console.log(JSON.stringify(points));
```

If your function takes other coordinates, such as those of a national grid, convert latitude and longitude first, with the library your project already uses.

```json
"map": { "lat": 52.1, "lon": 5.3, "unit": 1, "points": [[50.7, 3.2, 748.22, -303190.56], "..."] },
"check": [
  { "name": "A tower in the north", "lat": 53.2194, "lon": 6.5683, "x": 233701.3, "z": -582003.3 },
  { "name": "A square in the west", "lat": 52.3731, "lon": 4.8926, "x": 121358.7, "z": -487260.2 },
  { "name": "A church in the south", "lat": 50.8490, "lon": 5.6880, "x": 176115.8, "z": -317520.2 }
]
```

- **`map.lat`, `map.lon`**: any point near the middle. Leave out `x`, `z`, `north` and `mirrored`.
- **`map.unit`**: metres per unit at the map point. In a plain Web Mercator map it is the cosine of the latitude, about 0.61 in the Netherlands.
- **`check`**: real landmarks in different corners. Take `lat` and `lon` from a map and read `x` and `z` off your scene. They prove that the points are right.
- **`area`**: the border, simplified to at most 500 points. Only what you really built: if nine cities are finished, use a `MultiPolygon` with nine parts.
- **`dirOf(link.frame, bearing, x, z)`**: always pass the place as well. North is not the same everywhere on your map.
- **Arrivals** are up to 12 places. Load what is around `link.arrival` first and call `link.ready()` when that stands. The rest can follow. The test also jumps to your other arrivals, so `place` must work across the whole country.
- **Meeting others:** whoever stands in a city in your world meets the people in other worlds of that city. On the way from city to city, `link.time()` and `link.random()` go on unchanged. Values from `link.shared()` hold for the people around you; use `{ keep: true }` for what has to be the same in the whole country.
- **The world must be flat**, with `y` as up everywhere. A round globe, as in Cesium, does not fit as it is.

**Does your world move its origin along with the player** to keep numbers small? Then keep giving us the coordinates of your map (`pose`, `thing`, `ground`), and hand over a group and a camera that carry the difference:

```js
const ours = new THREE.Group(), cam = camera.clone(); scene.add(ours);
const presence = createPresence(link, { THREE, scene: ours, camera: () => cam, /* ... */ });
// every frame, before presence.update(). origin: where the 0, 0, 0 of your scene lies on your map
ours.position.set(-origin.x, -origin.y, -origin.z);
camera.updateMatrixWorld();
cam.projectionMatrix.copy(camera.projectionMatrix); cam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
cam.matrixWorld.copy(camera.matrixWorld);
cam.matrixWorld.elements[12] += origin.x; cam.matrixWorld.elements[13] += origin.y; cam.matrixWorld.elements[14] += origin.z;
cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
```

This does not work in VR yet. With `createOverlay()` you only return the camera in the coordinates of your map.

## 6. Test until it passes

### On your own computer first

The open version of our SDK brings a small travel page. It runs the rooms and a simple passport on your computer, so you can see arrival, other people, vehicles and the portal before anything is online. It needs Node.js 22.13 or later:

If you may not install packages here, skip this part. `node tools/check-file.mjs web3d.json` from the same repository checks your file without `npm install`.

```sh
git clone https://github.com/Zaniyar/web3d-world-sdk && cd web3d-world-sdk   # outside the project of the world
npm install
npm start -- http://localhost:5173/        # the address where your page runs
```

1. While you test, load the SDK from `http://localhost:4300/sdk/v1/` instead of `https://web3d.world/sdk/v1/`. It only listens to the site it was loaded from.
2. `web3d.json` has to lie next to the page. Mistakes in it are listed with a way to fix them.
3. If you send `frame-ancestors` or `script-src`, allow `http://localhost:4300` there too while you test.
4. Open `http://localhost:4300/#mine` in two windows. Each window is a different person.

**Change the SDK address back** to `https://web3d.world/sdk/v1/` before you publish, and remove what you allowed for `localhost`. If you cannot run this, go on with the check. The local page does not replace it.

### Mistakes worth looking for

We made these ourselves when we connected a large city. The check does not find most of them, so go through the list once, with two browser windows side by side:

- **You look different to yourself than to the others.** The world kept drawing its own default character for the visitor, while the others saw the figure from the passport. Use `self: true`, see "The visitor themselves". Once the world is listed, change your figure in the passport while you are in it: you and the others must see the new one at once.
- **A passenger cannot get out.** The world refused to let people out while the vehicle was moving, and it went by the last known speed. When the driver had left or lost the line, that speed never became zero. Passengers must be able to get out at any time. If the driver has to stop first, let the key brake the vehicle and then get out, and never answer the key with a refusal alone.
- **The vehicle stands still in one window and drives on in the other.** Draw it from `where()` and go by `taxi.seat` in every frame, not by what your own code remembers. Close the driver's window during a ride and see what the passenger can still do.
- **A button on the phone moves only what others see.** Press every button once and watch your own figure, not only the others.
- **Loading never ends on some devices.** A shader, a texture or a worker that never reports back holds up everything that waits for it. We saw this on an iPhone with WebGPU. Give every wait a limit, for example with `Promise.race`, and carry on without the missing part. If the world cannot run at all, call `link.fail('reason')`: the visitor then gets an explanation and a way out.
- **Too heavy for a normal laptop or phone.** Measure on a computer without a strong graphics card. Start with the light settings when you are not sure, and step down by yourself when the frame rate stays low.
- **One passport, one window.** On web3d.world a passport can be open in only one window at a time, and a second window cuts off the first. Once the world is listed, try it there with two browser profiles. On the travel page above every window is a different person anyway.

### Our check

Try the world on its own address first: it must behave exactly as before. Then publish it the way this project is usually published (ask the creator first) and run our check. If you cannot publish it yourself, tell the creator exactly which files to upload and wait. The check opens the world in a real browser without a graphics card and publishes nothing:

```sh
curl -s https://web3d.world/api/listings -H 'content-type: application/json' \
  -d '{"url":"https://example.com/lisbon/","only":"check"}'
# {"ok":true,"id":"..."}

curl -s https://web3d.world/api/listings/THE_ID
```

Ask every 5 seconds while `state` is `queued` or `running`. This usually takes one to four minutes. Then:

- `passed`: done.
- `failed`: every entry in `problems` says `where` it is, what is wrong (`say`) and how to `fix` it. Correct it, publish it again, check again.
- `hints` do not stop the world. Fix them if it is easy.

If the first answer has no `id`, it already contains the `problems`. At most 40 checks per hour are possible, so fix everything in the list before you check again.

If `connect.can` contains `drive`, the test also stands next to the first vehicle, presses your key, drives a few metres and gets out again.

The test cannot judge how it feels, and it cannot see whether a car also moves for the people who are not driving. The creator should therefore walk around and through the portal once before submitting: give them the two commands of the travel page above, or start it for them. The portal does not appear on the world's own address.

## 7. Hand over

Tell the creator which area you entered and how you worked it out. The page shows it as a drawing when they submit, and they can correct the corners there and hand the new outline back to you.

Then tell the creator: "Your world passes the check. Open https://web3d.world/creators#submit, enter the address, look at the details we read from your file, tick the box and press 'Verify and get listed'. If you like, tick the second box too: then you appear on our page with the creators, with your picture and a sentence of yours." That second box is the creator's own choice. Do not decide it for them and do not write the sentence for them. A person at Web3D.World then takes a short look, and the world appears on the globe. The status is shown on the same page.

If they have not walked through it yet, tell them first how to open the travel page from step 6, because they confirm when submitting that they tried it.

Also tell them in two or three sentences what you added, in which files, and what you could not test.

## Later

- **Changes to the code or the graphics** need no new submission. We test each world again about once a week. If it looks very different or its texts change, a person looks again, and the approved description stays up until then.
- **Changes to web3d.json** are picked up by themselves. To speed that up, submit the address again.
- **Leaving:** delete `web3d.json` or set `"listed": false`. The world disappears within about 15 minutes.
- **SDK versions:** `/sdk/v1/` stays compatible. A version that would break worlds gets a new number.

## Extras

Only for worlds that need them, see the table in step 2.

### Your own figures for the others

`createPresence()` draws every other traveller as the figure they chose in their passport, or as a plain one in their colour. You do not have to do anything for this. If your world has its own characters, show the others in the same style. This is optional:

```js
createPresence(link, { /* ... */
  person: ({ id, name, hue, foreign, figure }) => {  // called once for each traveller, again when they change their figure
    const object = myCharacter(hue, figure);    // Object3D in metres, feet at the origin, front towards +z
    return {
      object,
      update: ({ walk, phase, pace, sit, wave, lost }, dt) => animate(object, walk, dt),
      dispose: () => release(object)
    };
  }
});
```

- `walk` is 0 for standing, 1 for walking, 2 for running. `sit` is `null`, `car`, `bike`, `horse` or `seat`, and `wave` is true while someone waves. `lost` is true while someone's connection is down: draw them fainter if you can. `foreign` is true for people in another version of this place.
- The SDK keeps the place, the direction, the name and the voice ring. Do not move the object yourself and do not draw the name again.
- `figure` is `null` or what they chose: `{ skin, hair, hairColor, top, topColor, legs, legsColor, shoes, extra, build }`, with colours as `#rrggbb` and the rest as words such as `'long'` or `'hoodie'`. Use what fits your style, for example the colours of the clothes.
- `person` has to answer at once. If your model is still loading, return an empty `Group` and add the model when it is there.
- You may return only the `Object3D`, or `null` to keep our figure for this person. Without `update` we draw our own figure while someone sits in a vehicle, and also if your code throws an error.
- Up to 50 people can be in a room. Share geometry and materials between figures and keep them light.

### The visitor themselves

If people see their own figure in your world, for example from behind, it has to look like the one the others see. Let the SDK draw it, in both `createPresence()` and `createOverlay()`:

```js
const presence = createPresence(link, { /* ... */ self: true });
// every frame, and hide your own figure while the link is there:
presence.update(dt, { x, y, z, dx, dz, show: !firstPerson });  // y: the ground under the feet, dx and dz: where the figure looks
```

- It wears the figure, the avatar and the things from the passport, walks, sits in your shared vehicles, waves and does the moves of `createMoves()`. An uploaded avatar appears once it is approved, as it does for the others. Realistic people from the passport come alive by themselves: they look at others, blink and have habits. You do nothing for it, unless you copied the SDK into your project: then copy `life.js` and `alive.js` too.
- It is hidden when the camera is inside its head. `show: false` hides it at other times. In a world that is only seen through the visitor's own eyes, leave `self` out.
- If your `y` already goes up and down with a jump of your own, pass `up: 0`.
- With `person` your function is asked for the visitor too, with `self: true`. So they get the same character as they have for the others.
- If you draw the visitor's figure yourself after all, let it wave while `link.waving` is true. The button is in our bar, your world sees no key for it.
- On the world's own address there is no link and no passport. Keep your own figure for that.

### Avatars that people bring along

Travellers can also wear an avatar of their own, made from a VRM file. `createPresence()` and `createOverlay()` show it without any code from you, for the nearest 12 people within 45 metres. Everyone else, and anyone whose avatar has not loaded yet, appears as the figure from their passport. All moves work with every avatar. If you pass `person`, your own characters are shown instead, and for everyone you return `null` for, the avatar. With `avatars: false` you get only the figures from the passport.

**Offer your own figures.** Your world can give its visitors figures to wear:

1. Convert each VRM or GLB file at https://web3d.world/figure. The page shows a preview and gives you a `.w3a` file. Nothing is uploaded there.
2. Put the files next to `web3d.json` and list them there, at most 12: `"figures": [{ "id": "knight", "name": "Knight", "file": "figures/knight.w3a", "leaves": true }]`
3. `leaves: true` lets visitors keep the figure when they travel on. With `false` it is seen only inside your world. Your name stands next to the figure in both cases.

Only offer figures that the creator made or may share. They are approved together with the world. Visitors find them in their passport under "Choose your avatar", "From this world". You can also open that window from inside your world, for example when someone clicks a mannequin:

```js
const list = await link.figures();   // [{ key, name, leaves, worn }], only approved ones, so it is empty while you test locally
link.offer('knight');                // shows a preview, the visitor decides. Does nothing while they wear a headset
```

### Without Three.js

Use `overlay.js` instead of `scene.js`. It draws the other travellers, shared vehicles and the portal on a clear layer over your world and needs no engine:

```js
const { createOverlay } = await import(SDK + 'overlay.js');
const presence = createOverlay(link, {
  camera: () => ({ eye: [x, y, z], dir: [dx, dy, dz], fov: 60 }),  // fov from top to bottom, in degrees
  ground: groundAt,                                                // (x, z, h) => height of the ground
  hidden: (x, y, z) => false                                       // true if a wall stands in front of this point
});
presence.placePortal(x, z, dx, dz, groundAt(x, z, 0));
presence.update(dt, player);                                       // once per frame
```

Instead of `eye`, `dir` and `fov`, `camera` may return `{ view, projection }` as column-major 4x4 matrices. The layer cannot see the depth of your world, so without `hidden` people shine through walls.

Or draw everything yourself with `web3d.js` alone:

```js
link.on('peers', ({ peers }) => {
  // each peer: { id, name, hue, figure, lat, lon, h, bearing, lost }. Draw a figure at link.local(peer.lat, peer.lon).
  // Always show the name as text, never as HTML: strangers choose it.
});
link.portalSpot(x, z, dx, dz);   // where your portal stands and which way it faces
link.portal();                   // call this when the player walks through it
```

Engines that compile to WebAssembly (Unity, Godot, Unreal) call these functions through their JavaScript bridge.

### Vehicles, doors and other things people share

Do this if visitors can drive, ride, sit, or open something in your world. Then everyone sees who sits where, and sees the vehicle move. Cars that are only scenery need nothing here; move them by `link.time()`.

```js
// 1. Describe it once, after connecting. The id must be the same for everyone.
const taxi = link.thing('taxi-1', {
  type: 'car',
  at: link.spot(x, y, z, dx, dz),              // where it stands at first and which way it faces
  size: [1.8, 1.5, 4.4],                       // width, height, length in metres
  speed: 30,                                   // top speed in metres per second
  seats: [{ drives: true }, {}, {}, {}]        // the first seat steers, the others ride along
});

// 2. Get in and out with the same key.
async function getInOrOut() {
  if (taxi.seat !== null) { await taxi.leave(); /* put the player beside the car */ return; }
  for (let i = 0; i < taxi.what.seats.length; i++) {
    const r = await taxi.enter(i);             // { ok } or { ok: false, error }
    if (r.ok) return;                          // now put the player on the seat
    if (r.error !== 'taken') return;           // 'too_far': more than 20 metres away. 'offline', 'timeout': try later
  }
}

// 3. In every frame.
if (taxi.driving) taxi.drive(car.x, car.y, car.z, car.dx, car.dz);  // your own physics decide where it goes
else {
  const w = taxi.where();                      // null until connected, otherwise { x, y, z, dx, dz, speed, ... }
  if (w) placeCar(w);                          // for everyone else, also while the car is empty
}
if (taxi.seat !== null) { /* keep the player and the camera on the seat */ }

// 4. The server refused a movement: put the car back where it really is.
taxi.on((t, why) => { if (why === 'held') placeCar(t.where()); });
```

- **Go by `taxi.seat`, not by your own key.** Check it in every frame: a number means that the player sits there, `null` means on foot. Someone who rides over from a neighbouring world sits in the vehicle without pressing anything in yours.
- **`leave()` answers with `{ ok }`, like `enter()`.** If `ok` is `false`, for example because the line is down, let the player stay seated and try again. `taxi.seat` can take a moment to become `null`.
- **`place` while someone sits:** if the new spot is within a few metres of the vehicle, ignore it. Otherwise call `leave()` and move the player there.
- **Seats** may say where they are: `{ drives: true, at: [0.4, 0.3, 0.2] }`, in metres from the middle of the vehicle at ground height: to the left, up, forward. Without `at` we assume two rows as in a car, so give it for boats, trams and anything unusual.
- **The area in `web3d.json` must include everywhere the vehicle can go,** also water. The server stops it at the edge of the area.
- **Wait for `enter()`** before you move anyone. Two people may press the key at the same moment, and only one gets the seat.
- **Put people down beside their own seat** when they get out. If everyone gets out at the same point, they stand inside each other.
- **Leave free ground beside the middle of the vehicle,** on at least one side. The test stands there, about one metre from its side, and presses your key. With a long tram, train or boat it must be possible to get in there too, not only at the front.
- **Always draw the vehicle from `where()`** when you are not the driver. If only the driver's own code moves it, everyone else sees an empty street.
- **The server knows no walls.** Keeping the car on the road is the job of your world. It checks the seat, the area and the speed.
- **Keep calling `link.pose()` and `presence.update()` as usual.** While someone sits, the server uses the place of the vehicle.
- **Doors, lifts and lights** can carry a small state: `await gate.set({ open: true })`, read it from `gate.state` and draw it in `gate.on((t, why) => ...)`. A door is `type: 'door'` without seats, a bench is `type: 'seat'` with `seats: [{}, {}]`. For a lift, let one seat drive it, or compute it from `link.time()`. While someone drives, only the people inside can change the state.
- **When the driver leaves or walks through the portal,** the vehicle stays where it is. After a lost connection the seat stays reserved for 30 seconds. An empty vehicle returns to its first place after 5 minutes; `home: 60` changes that to 60 seconds, `home: 0` switches it off.
- **Limits:** 100 things per world and room, 60 seats per thing, 2 KB per description, 1 KB per state. You may declare them all at once: our page passes the first 30 on immediately and then 15 a second, so 100 things are there after about five seconds.

Shared vehicles have their own top speeds, a little below the limits of `link.pose()`. By `type`, in metres per second: `bike` 20, `horse` 20, `car` 75, `bus` 40, `truck` 40, `tram` 30, `train` 110, `boat` 35, `plane` 300, `helicopter` 100, `lift` 12, `other` 75. `seat` and `door` do not move.

**People in other worlds at the same place see it too.** When someone drives your taxi, a visitor in another version of this place sees a plain, half-transparent car there. Your model is not loaded anywhere else. The other way round, `createPresence()` decides what appears in your world:

```js
createPresence(link, { /* ... */
  visitors: 'all',                             // or 'people': no vehicles, 'own': only vehicles you have a model for, 'none'
  models: { car: (thing) => myCarModel() }     // optional: your own look, front towards +z, in metres
});
```

Then add `can` and `keys` to `connect` in `web3d.json` (step 5): what visitors can do, and with which keys. The test gets in, drives and gets out:

```
"connect": { "can": ["walk", "drive"], "keys": { "enter": "KeyF", "forward": "KeyW" } }
```

### Settings the creator sent along

On https://web3d.world/customize creators choose what their world gets, and copy the choice for you together with the link to this page. It is a list in plain words and often a piece of JSON.

- Merge the JSON into `web3d.json`. Keep everything that already stands there, and add to `connect` instead of replacing it.
- Where this page says "ask the creator first" about an extra, a setting that switches it on is the answer.
- A setting never answers step 4. Name, link, age, the time shown and the terms are still questions for the creator, and so are rights to models and pictures.
- If a setting does not fit, for example shared vehicles in a world without vehicles, leave it out and say so in your report. Never build a makeshift version just to tick it off.

### Jump, duck and slap

One call, and visitors can jump (Space), duck (C, held) and give each other a harmless slapstick slap (Q). Everyone nearby sees it, also in other versions of the place. Load `moves.js` like the other two files, `import(SDK + 'moves.js')`, and call it once after `createPresence()`:

```js
const moves = createMoves(link, { can: () => !driving });   // false while it makes no sense, such as in a vehicle
// every frame, for your own figure:
figure.position.y = ground + moves.up;
// or, if the visitor is the camera:
camera.position.y = eyes + moves.up - moves.low;
```

`moves.up` and `moves.low` are metres, so divide by `unit` if yours is not 1. Keep sending the height of the ground to `link.pose()`, the jump travels by itself. If your world already has a jump, pass `keys: null` and call `moves.jump()` whenever your jump starts. The phone then presses your own keys, Space for jump, KeyQ for slap and KeyC for duck, so that your own jump runs. Other keys: `createMoves(link, { keys: null, phone: { jump: 'KeyJ' } })`. If `moves.jump()` is never called, the button goes away after two presses. `jump: false`, `slap: false` or `duck: false` leaves one out. If one of the keys is taken, change it: `keys: { slap: 'KeyX' }`.

With the keys of the SDK, the phone shows Jump and Duck only once your world reads `moves.up`, `moves.low` or `moves.now`, or the SDK draws the visitor (`self: true`). If the camera looks at the visitor from behind, let it follow a jump only a little, or nobody sees their own.

### Things in the hand

One call lends everyone in your world an umbrella while it rains, on every figure and avatar. Load `hands.js` like the other files, and call it once after `createPresence()`:

```js
const { createHands, UMBRELLA } = await import(SDK + 'hands.js');
const hands = createHands(link, { items: [UMBRELLA], now: () => ({ rain: raining }), can: () => !driving });
```

Work out `raining` from `link.time()` or a shared thing, so that it rains for everyone at once. The umbrella is put away in vehicles, the key U puts it away for good, and nothing is stored.

A thing of your own is a glTF model that describes itself in the `extras` of a node. Load it as usual and pass `items: [gltf.scene]`:

```json
{ "web3d_held": { "v": 1, "id": "lantern", "name": { "en": "Lantern" }, "hands": ["right", "left"],
  "grip": { "at": [0, 0.3, 0], "up": [0, 1, 0], "front": [0, 0, 1] }, "pose": "front", "when": "night", "without": "away" } }
```

- **`grip`: do not guess it, look at the model.** `at` is the middle of the closed fist in the space of the model, in metres, `up` is where the thumb points, `front` is the side that faces forward.
- `pose` is `up` (over the head, such as an umbrella), `front` (held out) or `down` (the arm hangs, such as a bag).
- `when` is a word that your world answers in `now()`, here `now: () => ({ night: isNight })`. Leave it out if the thing is always in the hand.
- A description with a mistake or an unknown field is refused as a whole.

**Things people bring along.** Visitors may own hats, boots, lanterns or an umbrella and wear them in every world. The SDK draws them on everyone around, there is nothing to do. Some are made for a moment and come out by themselves when your world says it is there: answer `now()` with the words `rain`, `sun`, `cold` and `dark` where they are true, for example `now: () => ({ rain: raining, dark: isNight })`. Without `createHands()`, call `link.suits({ rain: true })` when it changes. Whoever brought an umbrella is not lent a second one.

With `self: true` the visitor's own figure holds the things, too. If you draw it yourself, call `presence.carry({ left, right })` with two nodes in its fists, and use `link.own.outfit` in place of `link.pass.figure` when it is set: `dress()` from `figure.js` then includes what they wear. Without Three.js, `overlay.js` draws the umbrella and what people bring along, but no models of your own. In a headset the visitor does not see the thing in their own hand yet.

### Games without code: tag and treasure hunt

Tag and a treasure hunt run in any connected world. You program nothing, you only allow them, under `connect` in `web3d.json`:

```
"games": ["tag", "hunt"]
```

Everybody at the place plays the same round, also people in other versions of it. Tag needs two people and a ring of 45 metres, the hunt works from one person within 80 metres. Without the entry there are no games. Ask the creator first.

### A race

People in different worlds at the same place can race the same course at the same time. It needs a road that is free over its full width, up to 4 metres high and 7 metres at the start line: the server knows no walls. Load `race.js` like the other files:

```js
const race = createRace(link, { THREE, scene, camera: getCamera, ground: groundAt });
// in the loop, before your own controls:
if (race.update(dt)) { player.x = race.me.x; player.z = race.me.z; }   // the race drives and moves the camera
else { /* walk, drive and move the camera as usual */ }
```

The course stands under `connect`, 4 to 60 points in driving order. The first is the start line, and the end joins the start by itself. It may be 150 to 4000 metres long, and bends need a radius of at least 7 metres, more on a wide road:

```
"race": { "line": [[-9.1300, 38.7118], ...], "width": 9, "laps": 2 }
```

Worlds with exactly the same line, width and laps share one race and one best time. If another world at this place already has a course, use the same numbers.

### The phone as a controller

On a computer, visitors can scan a code on our page and use their phone as the controller. **Your world has to do nothing for that:** the stick presses W A S D, or the key you name as `connect.keys.forward`. It feels better if you read the stick yourself:

```js
link.pad.show({ left: 'stick', right: 'look', buttons: [{ id: 'horn', label: 'Horn' }] });   // up to six buttons
// every frame:
if (link.pad.on) {
  walk(link.pad.x, link.pad.y);                // -1 to 1, right and forward are positive
  turn(link.pad.look.x * dt);
  if (link.pad.down('horn')) horn();
}
```

After `show()` the phone presses no keys any more, except for the action button, so read everything else from `link.pad`. The buttons for jump, duck and slap appear by themselves if you use `createMoves()`.

A button can press a key of your world: `link.pad.add([{ id: 'horn', label: 'Horn', key: 'KeyB' }], 'car')`. `link.pad.add([], 'car')` takes it away again, for example when getting out.

**The action button** follows what is within reach. Next to a car from `link.thing()` it says "Get in", inside "Get out", next to a bench "Sit down", in the visitor's language. It presses `connect.keys.enter`, or `F`, so a world with shared vehicles needs no extra code. You can give a thing its own word, and add actions for anything else:

```js
link.thing('ferry', { /* ... */ use: { label: { en: 'Board', de: 'An Bord' }, out: 'Go ashore', reach: 4, key: 'KeyE' } });
const off = link.action('gate', {              // off() removes it again
  at: { x: 4, z: -2 }, reach: 3,
  label: () => (open ? 'Close' : 'Open'),
  run: () => toggle()
});
```

`reach` is in metres from the outside of the thing, 3 if you leave it out. A label has up to 12 letters. If you show a button with the id `use` yourself, it stays, and the SDK adds none for things with seats.

### Your own buttons in our menu

Does the world have buttons of its own, for flying, a map, views or places to jump to? Put them into our round menu in the bottom right corner. They then look the same in every world, and visitors also find them on their phone when it is the controller, and in the menu inside a headset.

```js
link.menu.add('fly', { label: { en: 'Fly', de: 'Fliegen', ku: 'Bifire' }, icon: 'plane', key: 'KeyF', on: () => flying, run: () => toggleFly() });
link.menu.add('places', {
  label: { en: 'Places', de: 'Orte' }, icon: 'pin',
  list: [{ id: 'station', label: 'Station' }, { id: 'tower', label: 'Tower' }],
  run: (id) => jumpTo(id)
});
const off = link.menu.add('sources', { label: 'Sources', icon: 'book', run: () => showSources() });   // off() removes it
```

| Part | What it does |
|---|---|
| `label` | Text, `{ en, de, ku }` or a function. Up to 24 letters, short words look best. |
| `icon` | One of: `pin`, `map`, `compass`, `eye`, `camera`, `plane`, `car`, `bike`, `boat`, `train`, `walk`, `jump`, `home`, `building`, `door`, `tree`, `sun`, `moon`, `cloud`, `rain`, `snow`, `light`, `music`, `sound`, `book`, `info`, `star`, `heart`, `flag`, `play`, `pause`, `reset`, `search`, `settings`, `layers`, `person`, `people`, `gift`, `store`, `tool`, `fire`, `water`, `clock`, `games`, `dice`, `museum`, `kite`, `rings`, `dot`. |
| `svg` | Your own drawing instead: lines in a field of 24 by 24, such as `<path d="M4 12h16"/>`. We take `path`, `circle`, `ellipse`, `rect`, `line`, `polyline` and `polygon`, up to 2000 characters, and draw them in our own colour and line width. `transform` and groups are ignored. |
| `run` | What happens. |
| `key` | The key that does the same, such as `KeyF`. Visitors see it as a hint. Without `run`, the SDK presses it. |
| `on` | `() => true` or `false` for a switch. The button lights up while it is on. |
| `can` | `() => false` hides the button while it makes no sense, for example while driving. |
| `list` | A choice of up to 48 entries with `id` and `label`, or a function that returns one. Entries may have `icon`, `on` and `run`, too. |
| `stay` | `true` keeps the menu open afterwards, `false` closes it. Left out, it stays open for switches and closes for everything else. |

Up to 24 buttons. The SDK asks `on`, `can` and the functions about four times a second, so let them only look something up. After a change that should show at once, call `link.menu.tell()`.

**Hide your own buttons once the menu has them**, but keep them for visitors who open the world on its own address. There `connect()` never resolves. If you load a copy of the SDK, an older one has no menu yet:

```js
if (link.menu) { addToMenu(link); document.body.classList.add('in-web3d'); }   // .in-web3d .my-bar { display: none }
```

Do not add a slider for the time of day: that is what the rings are for, see "Time of day and seasons". The browser does not count a choice in our menu as a click in your page. So `run` cannot open a new tab, go to full screen or lock the mouse. Show a panel with a link or a button instead.

### VR headsets (beta)

This part is in beta until we have tested it in real headsets. Do this if the world uses Three.js with a `WebGLRenderer` and runs smoothly. `vr.js` brings everything a visitor needs in a headset: the button "Enter VR", walking, hands and controllers, the names of the others, the portal, and a menu inside the scene. Without a headset nothing changes, and on phones the button stays hidden.

```js
const { createVR } = await import(/* @vite-ignore */ /* webpackIgnore: true */ SDK + 'vr.js');
const vr = createVR(link, {
  THREE, renderer, scene, camera, presence,
  ground: groundAt,                                    // (x, z, h) => height of the ground
  me: () => ({ x: player.x, y: player.y, z: player.z, dx: player.dx, dz: player.dz }),
  move: (x, y, z, dx, dz) => player.moveTo(x, z, dx, dz),  // take over the new place at once
  can: (x, z) => !insideWall(x, z),                    // may a person stand here? Leave it out if there are no walls
  use: getInOrOut                                      // the A button: get in or out, open a door. Optional
});

renderer.setAnimationLoop(() => {                      // not requestAnimationFrame: it stands still in a headset
  vr.update(dt);                                       // first, in every frame, also outside VR
  if (!vr.on) { walkByKeyboard(dt); moveCamera(); }
  link.pose(player.x, player.y, player.z, player.dx, player.dz);
  presence.update(dt, player);
  renderer.render(scene, camera);
});
```

Then set `"vr": true` under `connect` in `web3d.json` (step 5). Without it the browser refuses VR inside our page.

- **While `vr.on` is true,** the headset owns the camera. Do not move or turn it, do not call `renderer.setSize()`, and draw with `renderer.render()` instead of post-processing. After VR a `resize` event arrives, so your normal handler puts the size right.
- **Your own walking pauses in VR.** The SDK moves the person and calls `move()`. If your world pushes someone out of a wall or onto a lift, change the player as usual: the headset follows.
- **Vehicles:** the driver steers with `vr.input.go` (forward 1, back -1) and `vr.input.steer` (left 1, right -1). Use them in place of your keys while `vr.on`. Passengers need nothing.
- **Anything on the page is invisible in a headset:** buttons, texts and menus made of HTML. Put what people must read or press into the scene.
- **How people move:** point and pull the trigger, or pinch, to jump up to 10 metres. The left stick walks, the right stick turns by 30 degrees. Do not add your own camera shake or automatic turns, they make people sick.
- **Speed matters more than detail.** A headset draws two pictures at least 72 times a second. In VR switch off shadows that move, use few lights, merge meshes that share a material, and lower `sharp` (1 is normal, 0.8 is faster) before you leave out anything visible.
- **The next world:** a VR session cannot walk through a portal. It ends there, and the next world offers a large button "Continue in VR".

What we have tried so far: an emulated Quest 3. We have not tested a real headset yet, and Apple Vision Pro not at all. The automatic test does not enter VR. Tell the creator so, and ask them to try it if they own a headset. If the world does not run smoothly, or if it uses another engine or a WebGPU renderer, leave VR out and keep `"vr": false`.

If the world already has its own WebXR button, you may keep that instead and set `"vr": true`. Our menu and the names of the others are then missing in the headset.

### Time of day and seasons

**You decide whether visitors may turn the clock.** If you do nothing, everyone sees the world as you built it, and nobody can change it. That is right for most worlds. If the world can show other times of day or seasons, ask the creator which of these they want, separately for `time` and `month`, and write it as `moment` in `web3d.json`:

| Value | What visitors see |
|---|---|
| nothing | Everyone sees the same, as you built it. Nobody can turn it. |
| `"18:30"` or `6` | The same. It only tells us the time or month your world shows. |
| `"live"` | The real local time at this place. Your world works it out itself, we do not send it. |
| `"shared"` | Visitors can turn it, and it turns for everyone in the room |
| `"any"` | Visitors can turn it, each for themselves. Two people side by side may then see day and night. |

Prefer `"shared"` over `"any"`, because people who meet should see the same. With either of them, listen and change light, sky and season:

```js
link.on('moment', ({ hour, month }) => {   // hour 0 to 24, month 1 to 12, null: as you built it
  setSun(hour); setSeason(month);
});
```

The event arrives up to 60 times a second while someone turns the ring. Store the values and let the sky follow smoothly in your render loop. Do not rebuild anything heavy there, such as shadows, textures or snow.

This changes only the look. `link.time()` stays the clock for trams, games and everything else that has to agree.

### Surfaces for advertising (trial)

**Only if the creator asks for it.** Advertising hangs in the world itself, on a wall, a board, a screen or a tram, never across the picture, and only on surfaces the creator has chosen. Without a picture for it a surface looks as it always did.

What works today: finding and marking surfaces, samples, and pictures the creator puts there. What is planned: sponsors through Web3D.World. There are none yet and nobody is paid, so promise the creator no income. It needs Three.js.

**1. Find surfaces.** Load `surfaces.js` like the other files, for building only, and call it once when the whole world stands:

```js
const { pickSurfaces } = await import(SDK + 'surfaces.js');
pickSurfaces({ THREE, scene, camera: () => camera, canvas: renderer.domElement, unit: 1 }); // unit: as in connect.map
```

Numbered frames appear on boards, screens, vehicles and free walls. The creator taps the ones they want, or any other wall to add one, and presses Copy. Without a creator at the screen, `findSurfaces({ THREE, scene, unit })` returns the same list in `spots`. Look at every suggestion yourself: a window that is only painted on a texture counts as wall. Objects it cannot look into, such as instanced ones, are in `skipped`. Then take the tool out again.

**2. Mark them.** Put the copied list into the code of the world:

```js
const { createAds } = await import(SDK + 'ads.js');
const spots = [
  { id: 'corner-screen', kind: 'screen', at: [11.1, 6.4, 1], out: [-1, 0, 0], size: [5.8, 3.2] },
  { id: 'tram-side', kind: 'vehicle', at: [1.25, 1.15, 0], out: [1, 0, 0], size: [9, 1.15], on: 'tram' }
];
const ads = createAds({ THREE, scene, spots, unit: 1, ads: {
  'corner-screen': { image: 'ads/bakery.webp', by: 'Bakery Example' }
} });
```

- `at` is the middle, `out` where the surface faces, `size` width and height, all in units of the scene. With `on`, the object or its name that the surface moves with, `at` and `out` are in the coordinates of that object. Create it once that object exists.
- `ads.preview('tram-side')` hangs up a sample, `ads.set(id, { image, by })` a picture, `ads.set(id, null)` takes it down.
- Every picture gets a line with "Ad" and the name in `by`. Pass `label` for another language, and do not cover the line.
- Pictures lie next to the world. Files from other addresses are refused, because the advertiser would then learn who visits. Add no tracking of your own.
- The advertisement must suit the `age` of the world, and the creator answers for what it shows.
- If the world has its own shaders, pass `material: (map, kind) => ...`.

### State, money and connection

```js
link.pass;                                    // { name, hue, figure, lang, balance, energy, ... }
await link.credit('treasure-1', 5, 'Found the treasure');  // key: unique per occasion, never pays twice
await link.spend('ticket-7', 2, 'Tram ticket');
link.waving;                                  // true while the visitor waves, for worlds that draw the visitor themselves
link.time();                                  // the same second for everyone in the room, null until connected
link.random('birds', 3);                      // the same random number for everyone
const gate = link.shared('gate', false);      // a value everyone sees
gate.on(show); gate.update((open) => !open);
link.progress('Loading the houses', 0.4);     // shown while the visitor waits, 0 to 1
link.fail('Needs WebGPU');                    // the world cannot run on this device
```

Compute moving things such as trams, traffic lights and the weather from `link.time()`. Then everyone sees them in the same place.

**Shared values** (`link.shared`) suit switches and scores, not positions that change many times a second. For those, see "Vehicles".

- One value holds up to 1 KB of JSON, one world up to 200 names per room. A name has up to 64 letters, digits, `_`, `.`, `:` or `-`.
- Everyone in the room may change every value. Use `update()` when the new value depends on the old one, so that nobody's change gets lost. With `link.shared(name, start, { mine: true })` only the person who set the value can change it, and it disappears when they leave.
- A room holds up to 50 people. When more come, a further room opens with its own values. One minute after the last person has left, the values are gone.
- For a value that has to last, such as a high score or an opened gate, use `link.shared('score', 0, { keep: true })`. It is the same in every room of your world and stays up to a year after its last change. One world can keep 64 names with 1 KB each. Each visitor can change kept values four times a second at most, otherwise `set()` and `update()` return `slow_down`. Every visitor can change them, and `mine` does not work together with `keep`. Do not store personal data there.

**Money.** A world can give one visitor up to 10 coins at once and 60 a day. Anything beyond that is refused. `spend()` fails with `not_enough` if the visitor cannot pay: hand over the thing only when `ok` is `true`.

**When the connection drops,** the world keeps running and the visitor can walk on. `credit()`, `spend()` and `set()` then return `{ ok: false, error: 'offline' }` or `'timeout'`, so never wait for them in the render loop. Repeat a failed `credit()` or `spend()` with the same `key`: it is never booked twice. After reconnecting, shared values arrive again through `on()`. `link.on('offline', fn)` tells you when the line is gone, on a silent network after about 7 seconds, and `link.on('online', fn)` when it is back.

**When someone else loses the connection,** the figure turns half transparent after about 4 seconds and the name shows a sign. `createPresence()` and `createOverlay()` do this for you. On foot the person disappears after about 16 seconds. In a vehicle the seat stays reserved for 30 seconds. If you draw people yourself, use `peer.lost`; with your own figures, `update` receives `lost`. Do not remove the person yourself: they are often back at once.

**Voice** runs in our page around your world. You build nothing for it and do not need the microphone. If nobody should speak in your world, for example because children visit it, set `connect.voice` to `false`: our server then lets nobody speak or listen there, not even to people in other worlds at the same place. With `"own"` people hear each other only inside your world. Names and figures of other visitors stay visible either way.

**If the world has its own multiplayer,** keep it on your own address and switch it off inside Web3D.World. Otherwise every visitor appears twice.
