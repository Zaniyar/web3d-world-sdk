# Run the rooms on a server

The room server accepts connections only from the address in `PUBLIC_ORIGIN`. Put a proxy with HTTPS in front that passes on WebSocket connections to `/live`. If you write your own client: close the socket with code 1000 when someone leaves on purpose. Any other ending counts as a lost connection, and the figure stays visible for a moment.

| Variable | Meaning | Default |
|---|---|---|
| `PORT`, `BIND` | Where the server listens | 4300, `127.0.0.1` |
| `PUBLIC_ORIGIN` | The address in the browser | `http://localhost:PORT` |
| `DATA_DIR` | Folder for the database. Without it everything is forgotten when the server stops. | empty |
| `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | Voice server. The local page has no microphone button; the variables serve your own page. | empty |

`server/index.mjs` and `server/passport.mjs` are meant for development. They have no rate limits for new passports, no backup and no moderation. For a public service, bring your own accounts: `createLive()` in `server/live.mjs` needs only `db`, `auth`, `view`, `visitOf`, `leave`, `discover` and `award` from the passport. The example worlds always run on `127.0.0.1`, so visitors from elsewhere cannot load them.
