<a href="https://web3d.world"><img src="docs/media/earth.webp" width="100%" alt="The Earth turns. Over its continents lie patches of worlds in different styles: drawn in ink, built from blocks, glowing at night. Next to it: One Earth. Many worlds."></a>

<p align="center">
  <b><a href="https://web3d.world">web3d.world</a></b> &nbsp;·&nbsp;
  <a href="#try-it-in-a-minute">Try it</a> &nbsp;·&nbsp;
  <a href="#connect-your-world">Connect your world</a> &nbsp;·&nbsp;
  <a href="docs/agent.md">Guide</a> &nbsp;·&nbsp;
  <a href="examples">Examples</a>
</p>

### You built a city. It deserves people in it.

People everywhere build real places in 3D, each in their own style, with their own code, on their own address. You open one, look around for a minute, nobody is there, you leave.

This SDK puts them on one Earth. Your world stays yours, on your server, exactly as it is. But now others walk in, from the worlds next door.

## One race. Two worlds. The same second.

<img src="docs/media/race.webp" width="100%" alt="Two browsers side by side. On the left a race car on the cobblestones of an old town, on the right a car made of toy blocks in a city of blocks. Each driver sees the other one as a hologram, at the same spot on the same course.">

Left and right are **two different worlds** that lie on the same place on Earth. Two people, two browsers, one course. Each sees the other one drive past as a hologram, because in the other world that car is real.

<sub>Recorded in our own two test worlds, on a slowed-down clock because the recording computer has no graphics card. The display on top belongs to web3d.world and is not part of this repository. The layers on the Earth above are examples, not worlds that are already connected.</sub>

## What your world gets

| | |
|---|---|
| **People** | Everyone at the same place meets, even if they stand in different versions of it. |
| **Things you use together** | Get into a car, a boat or a tram. Others get in with you, or ride along from the world next door. |
| **One clock** | The same second and the same dice for everyone. Trams, lights and weather run in step, without a server of your own. |
| **A portal** | People walk out of your world and into the next one, with the same name, passport and coins. |
| **Games** | Tag, a treasure hunt and races, played across all versions of a place at once. The rules run on the server. |
| **Figures people keep** | Visitors look the same in every world, in a figure or an avatar they chose themselves. |
| **VR** *(beta)* | Walking, hands, names and a menu for Three.js worlds. Not yet tested on a real headset. |

No build step, no dependencies. Three.js, or [no engine at all](examples/hallo-pur/world.js). And when your world runs on its own address, the SDK does nothing.

## Try it in a minute

Needs Node.js 22.13 or later.

```sh
git clone https://github.com/Zaniyar/web3d-world-sdk && cd web3d-world-sdk
npm install
npm start
```

Open **http://localhost:4300/#hallo** in two windows. Each window is a different person. The example worlds are kept very plain on purpose, so that you can read their code in one go.

| Do this | And see |
|---|---|
| Walk with the arrow keys | You move in the other window too |
| Press `F` next to the car | You drive, the other window watches |
| "Switch on the spot" | Same place, different world, same company |
| Stand next to the car in that other world | You can ride along |

## Connect your world

**The short way:** give your coding agent this link and let it work.

```
https://web3d.world/agent.md
```

**By hand** it is the same guide, [docs/agent.md](docs/agent.md). This is the heart of it:

```js
const SDK = 'https://web3d.world/sdk/v1/';
const { connect } = await import(SDK + 'web3d.js');
const { createPresence } = await import(SDK + 'scene.js');

// answers only inside Web3D.World, so never let your world wait for it
const link = await connect();

// draws the others and the portal, with your Three.js
const presence = createPresence(link, {
  THREE, scene, camera: () => camera, ground: (x, z) => 0,
  basic: ({ color }) => new THREE.MeshBasicMaterial({ color, fog: false })
});
presence.placePortal(x, z, dx, dz, 0);
link.ready();

// in your render loop
link.pose(me.x, me.y, me.z, me.dx, me.dz);
presence.update(dt, me);
```

Add a small `web3d.json` that says where on Earth your world lies, and you are ready to test.

**Test it on your own computer** before anything is online:

1. In your world, load the SDK from `http://localhost:4300/sdk/v1/` instead of `https://web3d.world/sdk/v1/`. It only listens to the site it was loaded from.
2. Start your development server, with `web3d.json` next to the page.
3. Run `npm start -- http://localhost:5173/` with the address of your page. Mistakes in `web3d.json` are listed with a way to fix them.
4. Open `http://localhost:4300/#mine` in two windows. The page shows what already works: connected, ready, position, other travellers, portal.

Change the SDK address back before you publish. Then [submit your world](https://web3d.world/creators). An automatic test walks through it, and a person has a last look.

## What is where

| Folder | Content |
|---|---|
| `sdk/` | Runs inside the worlds, without a build step and without dependencies. `web3d.js` is the link, `scene.js` draws travellers and portal with your Three.js, `overlay.js` without any engine. `vr.js` adds VR to Three.js worlds, `race.js` a race across versions of a place, `play.js` the games on foot, `moves.js` jumping and ducking, `figure.js` and `avatar.js` what people look like, `item.js`, `worn.js` and `hands.js` what they wear and hold, `surfaces.js` and `ads.js` surfaces for advertising (trial), `drape.js`, `life.js` and `alive.js` how clothes sit and how people move, `mesh.js` models that people made themselves, `action.js` what a visitor can do right here, `menu.js` your own buttons in our menu (the local test page shows them as plain buttons), `pad.js` the phone as a controller (the page to scan is part of web3d.world, not of this repository). |
| `docs/agent.md` | The guide and the format of `web3d.json` |
| `server/manifest.mjs` | Checks `web3d.json` |
| `server/room.mjs`, `things.mjs`, `games/` | A room for up to 50 people: positions, shared values, vehicles, games. Knows neither network nor database. |
| `server/live.mjs` | Connections, and who gets into which room |
| `server/voice.mjs` | Who hears whom, and access tokens for a [LiveKit](https://livekit.io) server |
| `server/index.mjs`, `server/passport.mjs`, `local/` | A small server, passport and travel page for trying things out |
| `examples/` | One square in Reykjavík, built in three ways. `ads` is a street to try surfaces for advertising on: http://localhost:4300/examples/ads/?pick finds them, `?ads` shows samples. |

**Not included:** the website web3d.world with its globe, the passport service behind it, and the intake that tests and approves worlds.

How to run the rooms on your own server: [docs/server.md](docs/server.md).

## Test

```
npm test                 # server, rooms, format
npm run test:browser     # two real browsers in the example worlds; CHROME_PATH picks the browser
```

## Limits

- The browser reports positions. The server checks area and speed, but it knows no walls, and an inconspicuously invented path goes unnoticed.
- Worlds run in step only as far as they use the shared clock, shared values and shared vehicles.
- Everything here is young. `/sdk/v1/` on web3d.world stays compatible; the inside of the server may still change.

## Licence, name and logo

[Apache 2.0](LICENSE), Copyright 2026 Zaniyar Jahany, initiator and concept author. Parts from others: [NOTICE](NOTICE).

The licence covers the code. It does not cover the name "Web3D.World", its logo or the pictures in `docs/media`. You may say that your world or server works with Web3D.World, but please do not present your own service as Web3D.World.

Contributions are welcome, see [CONTRIBUTING.md](CONTRIBUTING.md). Questions: hello@web3d.world
