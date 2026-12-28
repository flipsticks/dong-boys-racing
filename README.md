# Dong Boys Racing

A low-poly, behind-the-car **3D arcade RC racer** set in **Belvoir Park / Sumsion Gardens (`VVPQ+5H`, Wodonga, Victoria)**. Built with **TypeScript + Three.js + Vite** and a single **Node.js WebSocket LAN server** for zero-install browser multiplayer — tuned to run cool at **60 FPS on MacBook Neo** (A18 Pro, 5-core GPU, 8 GB RAM, fanless).

![Style Reference](./docs/reference/style-reference.png)

## Quick Links

- **Master Plan:** [`PLAN.md`](./PLAN.md)
- **Visual Style Guide:** [`STYLE_GUIDE.md`](./STYLE_GUIDE.md)
- **Real Park Vector Data (OSM):** [`docs/map-data/belvoir-park-osm.json`](./docs/map-data/belvoir-park-osm.json) ([notes](./docs/map-data/README.md))
- **CC0 Audio & Music Sources:** [`docs/AUDIO_SOURCES.md`](./docs/AUDIO_SOURCES.md) (`assets/audio/`)
- **Shared Contracts:** [`packages/shared/src/`](./packages/shared/src/) (`config`, `cars`, `powerups` [24], `track`, `protocol`)

## Start a Subagent Thread

Each human supervisor grabs one branch and feeds the matching brief to their subagent:

1. **3D Models & Asset Kit** (`feat/models`) → [`docs/agents/01-models.md`](./docs/agents/01-models.md)
   - Builds the **Mazda MX-5 (ND)** (red/blue), **Subaru XV** (orange/yellow), **24 power-up models**, Belvoir Park props, and prompts you for any extra cars to add.
2. **Belvoir Park Map & Track** (`feat/map`) → [`docs/agents/02-map.md`](./docs/agents/02-map.md)
   - Turns real OpenStreetMap data for Belvoir Park / Sumsion Gardens into a drivable low-poly lakeside circuit with island boardwalk, playgrounds, dog park, shelters, and colliders.
3. **Gameplay, Physics, Power-Ups & Audio** (`feat/gameplay`) → [`docs/agents/03-gameplay.md`](./docs/agents/03-gameplay.md)
   - Behind-the-car 3D chase camera, snappy 60 Hz arcade drift physics, tuning presets, all 24 power-up mechanics, HUD, and CC0 audio manager.
4. **LAN Multiplayer Server & Lobby** (`feat/networking`) → [`docs/agents/04-networking.md`](./docs/agents/04-networking.md)
   - One-command LAN host (`npm run host`), WebSocket authoritative race room, browser lobby with free car/tuning pickers, interpolation, and optional Phase 2 Tauri macOS `.app` + AI bots.

## Team

- `@flipsticks`
- `@davidthebon`
- `@joelnicholas-rgb`

## Launch Cars (Cosmetic Only — Free to Pick)

- **Mazda MX-5 (ND)** — Soul Red *(default)* / Racing Blue *(optional)* — normal proportions + RC whip antenna
- **Subaru XV** — Sunshine Orange *(default)* / Sunburst Yellow *(optional)* — normal proportions + RC whip antenna

Performance is chosen independently before each race: **Balanced**, **Top Speed**, **Acceleration**, or **Handling**.
