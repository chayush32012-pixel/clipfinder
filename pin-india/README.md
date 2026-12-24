# Pin India

A multiplayer map game. Everyone sees the same place name, drops a pin on a blank map of India, and scores by accuracy.

## Run it locally

Needs Node 22.12 or later. From this folder:

```sh
npm install
npm run dev      # open http://localhost:5173
```

To play from a phone on the same Wi-Fi, open the "Network" address that Vite prints.

```sh
npm test                      # scoring, places data and full multiplayer games
npm run build && npm start    # production build on http://localhost:3001
```

## Deploy it

One Node process serves both the website and the game server. The host must support WebSockets and long-running processes, so static or serverless hosting (Netlify, Vercel functions) will not run the game server.

**Render, Railway or similar**

1. Create a Web Service from this repository and set the root directory to `pin-india`.
2. Build command: `npm ci --include=dev && npm run build`
3. Start command: `npm start`
4. Health check path: `/healthz`
5. Keep it at **one instance**. Rooms live in memory, so a restart ends the games in progress.

**Docker**

```sh
docker build -t pin-india .
docker run -p 3001:3001 pin-india
```

| Variable | Used by | Purpose |
| --- | --- | --- |
| `PORT` | server | Port to listen on (default 3001) |
| `CLIENT_ORIGIN` | server | Only if the website is on another domain: its origin, e.g. `https://pin.example.com` |
| `VITE_SERVER_URL` | client build | Only if the website is on another domain: the game server's URL |

If you host the website separately, send every `/r/*` path to `index.html`.

## Single-file version

`npm run build:file` writes `standalone/dist/index.html`: solo and multiplayer in one page that any static host (such as Netlify Drop) can serve. The host's browser runs the game server code from `server/src`, and encrypted messages travel through public MQTT relays.

- If the host leaves or crashes, another player's browser takes over the room.
- The places are inside the file, so a determined player can find the answers. Use the Node server when that matters.
- The public relays are free services with no guarantee. To use your own, set `window.PIN_INDIA_RELAYS` before the game's script.

## How it works

- The server owns the clock, the pins and the scores. Browsers only display what it sends.
- `Room.viewFor()` in `server/src/Room.js` decides what each player sees. During a round it sends only the place name, plus that player's own pin.
- Browsers measure their clock difference from the server, so all timers end together.
- **Disconnects:** a player who drops out mid-game keeps their seat and score, and gets them back by reopening the link. The round does not wait for them. In the lobby a seat is kept for 3 minutes.
- **Host leaves:** the next player becomes host. If the host only loses connection, this happens after 15 seconds in a game or 60 seconds in the lobby.
- **Results** stay up for 12 seconds, or until the host presses Next.
- **Tie-breaker:** a round with no pin adds 3,000 km to the total distance, so skipping a round never wins a tie.

Times and limits are in `server/src/config.js`.

## Data

- **Places:** `server/data/places.json`. It stays on the server and is never part of the website. If this repository is public, though, players can read the answers there.
- **Coordinates** were checked against [GeoNames](https://www.geonames.org) (CC BY 4.0) and [OpenStreetMap](https://www.openstreetmap.org/copyright). Large parks and lakes use a central point.
- **Boundaries:** `client/public/geo/`, simplified from [DataMeet](https://github.com/datameet/maps) state boundaries (CC BY 4.0). They show the full extent of Jammu and Kashmir, Ladakh and Arunachal Pradesh. The outline's area is within about 0.2% of DataMeet's Survey of India outline. This is not a file issued or certified by the Survey of India.
