# Web3D.World: SDK, world format and room server

One Earth, many worlds. People build real places in 3D, each in their own style, with their own code, on their own address. [Web3D.World](https://web3d.world) connects these worlds: visitors meet across them, carry one passport and walk through a portal from one world into the next.

This repository holds the parts a world needs for that, so that you can read them, run them yourself and improve them.

**Initiator and concept author: Zaniyar Jahany.** Licence: [Apache 2.0](LICENSE). Parts from others: [NOTICE](NOTICE).

## Try it

Needs Node.js 22.13 or later.

```
npm install
npm start
```

Open http://localhost:4300 in two windows. Each window is a different person. Use the arrow keys to walk, `F` next to the car to get in, `E` to switch the lamp for everyone. "Switch on the spot" takes you to another version of the same square, where the people from the first one are still around you. When someone sits in the car there, stand next to it in your version: you can ride along.

## Connect your own world

The guide is [docs/agent.md](docs/agent.md). It is written so that you can hand it to a coding agent, and it reads just as well for people. The smallest complete example is [examples/hallo/world.js](examples/hallo/world.js); [examples/hallo-pur](examples/hallo-pur/world.js) does the same without Three.js.

You can test a world on your own computer before you publish it:

1. In your world, load the SDK from `http://localhost:4300/sdk/v1/` instead of `https://web3d.world/sdk/v1/`. The SDK only listens to the site it was loaded from.
2. Start your development server and put `web3d.json` next to the page.
3. Run `npm start -- http://localhost:5173/` with the address of your page. Mistakes in `web3d.json` are listed with a way to fix them.
4. The page shows what your world has already told us: connected, ready, position, other travellers, portal. Open a second window to see multiplayer.

Change the SDK address back before you publish. `npm run check -- path/to/web3d.json` checks only the file.

This local page is not the automatic test on web3d.world. That one also opens the world in a browser of its own and walks through the portal.

## What is where

| Folder | Content |
|---|---|
| `sdk/` | Runs inside the worlds, without a build step and without dependencies. `web3d.js` is the link, `scene.js` draws travellers and portal with your Three.js, `overlay.js` without any engine. `vr.js` adds VR to Three.js worlds, `race.js` a race across versions of a place, `pad.js` the phone as a controller (the page to scan is part of web3d.world, not of this repository). |
| `docs/agent.md` | The guide and the format of `web3d.json` |
| `server/manifest.mjs` | Checks `web3d.json` |
| `server/room.mjs`, `things.mjs`, `games/` | A room for up to 50 people: positions, shared values, vehicles, games. Knows neither network nor database. |
| `server/live.mjs` | Connections, and who gets into which room |
| `server/voice.mjs` | Who hears whom, and access tokens for a [LiveKit](https://livekit.io) server |
| `server/index.mjs`, `server/passport.mjs`, `local/` | A small server, passport and travel page for trying things out |
| `examples/` | One square in Reykjavík, built in three ways |

**Not included:** the website web3d.world with its globe, the passport service behind it, and the intake that tests and approves worlds.

## Run the rooms on a server

The room server accepts connections only from the address in `PUBLIC_ORIGIN`. Put a proxy with HTTPS in front that passes on WebSocket connections to `/live`. If you write your own client: close the socket with code 1000 when someone leaves on purpose. Any other ending counts as a lost connection, and the figure stays visible for a moment.

| Variable | Meaning | Default |
|---|---|---|
| `PORT`, `BIND` | Where the server listens | 4300, `127.0.0.1` |
| `PUBLIC_ORIGIN` | The address in the browser | `http://localhost:PORT` |
| `DATA_DIR` | Folder for the database. Without it everything is forgotten when the server stops. | empty |
| `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | Voice server. The local page has no microphone button; the variables serve your own page. | empty |

`server/index.mjs` and `server/passport.mjs` are meant for development. They have no rate limits for new passports, no backup and no moderation. For a public service, bring your own accounts: `createLive()` in `server/live.mjs` needs only `db`, `auth`, `view`, `visitOf`, `leave`, `discover` and `award` from the passport. The example worlds always run on `127.0.0.1`, so visitors from elsewhere cannot load them.

## Test

```
npm test                 # server, rooms, format
npm run test:browser     # two real browsers in the example worlds; CHROME_PATH picks the browser
```

## Limits

- The browser reports positions. The server checks area and speed, but it knows no walls, and an inconspicuously invented path goes unnoticed.
- Worlds run in step only as far as they use the shared clock, shared values and shared vehicles.
- Everything here is young. `/sdk/v1/` on web3d.world stays compatible; the inside of the server may still change.

## Name and logo

The licence covers the code. It does not cover the name "Web3D.World" or its logo. You may say that your world or server works with Web3D.World, but please do not present your own service as Web3D.World.

Contributions are welcome, see [CONTRIBUTING.md](CONTRIBUTING.md). Questions: hello@web3d.world
