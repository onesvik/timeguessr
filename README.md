# Timeguessr

Multiplayer party game: everyone sees the same photo or video and guesses **where** (pin on a map) and **when** (year + month) it was taken. Closest guess wins the round. Built for 17. mai 2026.

## Setup

Needs Node.js 20+.

```bash
npm install
npm run dev
```

The server prints two addresses:

- `http://localhost:3000` — open this on the host machine.
- `http://<your-ip>:3000` — players on the same WiFi open this on their phones.

For a faster production build: `npm run build && npm start`.

## How to play

1. **Host** opens `/admin` and clicks **Opprett rom**. A room code appears.
2. **Players** open the network address, enter the room code and a name.
3. Host adds rounds, either:
   - **Last opp media** — upload photos/videos, then set the correct location, year and month for each, or
   - **Forhåndsinnstilte pakker** — load a saved pack (see below).
4. Host clicks **Start spill**. Each round, players drop a pin and pick a year and month.
5. After each round everyone sees the right answer, their score and the leaderboard.

### Scoring

| Part     | Max  | Rule                                         |
| -------- | ---- | -------------------------------------------- |
| Location | 5000 | Drops off with distance from the right spot  |
| Year     | 2500 | Zero once you're 10+ years off               |
| Month    | 500  | Full for exact month, half for one month off |

## Preset packs

Packs are reusable sets of media with answers. Make one in the admin panel under **Lag pakke**; it is saved to `public/presets/<slug>/` (files + `metadata.json`).

`public/presets/` and `public/uploads/` are gitignored so personal photos stay out of the repo. To share a pack, copy its folder to the other machine.
