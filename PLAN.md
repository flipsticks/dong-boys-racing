# Dong Boys Racing — Master Development Plan

A stylized, low-poly **behind-the-car 3D arcade RC racer** set in a faithful recreation of **Belvoir Park / Sumsion Gardens (`VVPQ+5H`, Wodonga, Victoria)**. Built for **zero-install browser multiplayer over LAN**, tuned to run cool and locked at **60 FPS on low-power macOS devices** like the MacBook Neo (Apple A18 Pro, 5-core GPU, 8 GB unified RAM, fanless cooling).

---

## 1. Locked Technical Decisions

| Decision | Choice | Rationale |
|---|---|---|
| **Engine / Renderer** | **TypeScript + Three.js + Vite** | 100% text/code for fast agentic iteration, instant HMR, zero binary scene traps, Metal-backed WebGL2 at 60 FPS on macOS, headless-verifiable screenshots. |
| **Multiplayer Model** | **Single Node.js + WebSocket (`ws`) LAN Host Server + Browser Clients** | One machine runs `npm run host` (serves HTTP client + runs 30 Hz authoritative room). Friends join via `http://<host-ip>:3000` in Safari/Chrome — zero install, guaranteed version parity. |
| **Optional Native App** | **Tauri v2 macOS `.app` (Phase 2)** | Wraps host + client in native `WKWebView` (~10 MB) — avoids Electron's RAM bloat on 8 GB MacBook Neo. Kept optional so browser LAN play ships first. |
| **Visual Style** | **Soft Flat-Shaded Low-Poly** | Follows [`STYLE_GUIDE.md`](./STYLE_GUIDE.md) and [`docs/reference/style-reference.png`](./docs/reference/style-reference.png). Matte colours, no heavy PBR maps, no post-processing. |
| **Camera** | **Behind-the-car 3D chase camera** | Classic *Mario Kart* / *Need for Speed* feel with spring follow, drift swing, boost FOV kick, and look-back. |
| **Map** | **The Belvoir Park Playground & Immediate Surrounds, Wodonga VIC** | Faithful open drive-anywhere recreation from [`docs/map-data/belvoir-park-osm.json`](./docs/map-data/belvoir-park-osm.json) + aerial reference (Stage 1 & Stage 2 playgrounds, lagoon south shore, Celebration Garden, Huon St & South car parks; AFL oval excluded). Artificial race barriers added later. |
| **Vehicles (Launch)** | **Mazda MX-5 (ND)** & **Subaru XV** | Normal road-car proportions + flexible RC whip antenna. All cars free to pick; MX-5 red (opt. blue), XV orange (opt. yellow). More cars added interactively when prompted by `agent-models`. |
| **Tuning** | **Pre-race Presets (decoupled from car)** | `Balanced`, `Top Speed`, `Acceleration`, `Handling` chosen in lobby alongside any car/colour. |
| **Power-Ups** | **24 Default Arcade Power-Ups** | Defined in [`packages/shared/src/powerups.ts`](./packages/shared/src/powerups.ts) (5 Speed, 6 Offense, 5 Trap, 4 Defense, 4 Chaos). |
| **Grid & Bots** | **Humans-first (up to 8 players)** | Optional AI bots deferred to Phase 2. |
| **Scale Strategy** | **Build at 1:1, tune at runtime** | Park built at real OSM meters; cars normalized and scaled via `CAR_VISUAL_SCALE` / `CAR_COLLISION_SCALE` / `TRACK_WIDTH_SCALE` so the team can dial in *true-RC vs. chunky-kart* fun live. |
| **Audio** | **Bundled CC0 Music & SFX** | Already downloaded into [`assets/audio/`](./assets/audio/) (7.2 MB total); documented in [`docs/AUDIO_SOURCES.md`](./docs/AUDIO_SOURCES.md). |

---

## 2. Architecture Overview

```text
dong-boys-racing/
├── packages/shared/          # SINGLE SOURCE OF TRUTH (config, cars, 24 power-ups, track, WS protocol)
├── assets/audio/             # Pre-downloaded CC0 music (4 tracks) + engine loops + 100 arcade SFX
├── docs/
│   ├── reference/            # style-reference.png
│   ├── map-data/             # belvoir-park-osm.json (real OSM vectors) + README.md
│   ├── AUDIO_SOURCES.md      # Verified CC0 links & event mapping
│   └── agents/               # Self-contained briefs for the 4 subagent threads
├── client/src/
│   ├── models/               # [agent-models] Cars, 24 power-ups, Belvoir Park prop kit + viewer
│   ├── map/                  # [agent-map]    Belvoir Park terrain, lake, track, colliders + viewer
│   ├── gameplay/             # [agent-gameplay] Chase cam, physics, 24 power-ups, HUD, audio + sandbox
│   └── net/                  # [agent-networking] WS client, lobby UI, prediction, interpolation
└── server/src/               # [agent-networking] Node.js LAN HTTP + WebSocket authoritative server
```

---

## 3. Team & Subagent Split (4 Workstreams, 3 Human Supervisors)

Because each workstream owns strictly separate folders, all 4 subagents can develop in parallel with minimal merge conflicts:

| Workstream | Brief | Owned Paths | Branch | Suggested Human Supervisor |
|---|---|---|---|---|
| **1. 3D Models & Asset Kit** | [`docs/agents/01-models.md`](./docs/agents/01-models.md) | `client/src/models/`, `client/models-viewer.html` | `feat/models` | Human 1 (`flipsticks` / teammate) |
| **2. Park Map & Track** | [`docs/agents/02-map.md`](./docs/agents/02-map.md) | `client/src/map/`, `client/map-viewer.html` | `feat/map` | Human 2 (`davidthebon`) |
| **3. Gameplay, Physics & Audio** | [`docs/agents/03-gameplay.md`](./docs/agents/03-gameplay.md) | `client/src/gameplay/`, `client/sandbox.html` | `feat/gameplay` | Human 3 (`joelnicholas-rgb`) |
| **4. LAN Networking & Lobby** | [`docs/agents/04-networking.md`](./docs/agents/04-networking.md) | `server/`, `client/src/net/`, `client/index.html`, *(Phase 2: `src-tauri/`)* | `feat/networking` | Shared / pick up once a primary slice hits M1 |

> **Contract rule:** `packages/shared/` is the frozen contract between all 4 agents. If a subagent needs a new field (e.g., adding a new user-requested car to `cars.ts`), make the change small, additive, backwards-compatible, and call it out in the PR description.

---

## 4. Integration Milestones

### M0 — Shared Foundation *(Complete in this commit)*
- [x] GitHub repo created (`flipsticks/dong-boys-racing`, now **public**) and collaborators invited (`davidthebon`, `joelnicholas-rgb`).
- [x] Visual reference & `STYLE_GUIDE.md` locked.
- [x] Belvoir Park / Sumsion Gardens (`VVPQ+5H`) OSM geometry extracted to `docs/map-data/belvoir-park-osm.json`.
- [x] Verified CC0 music, engine loops, and 100 SFX downloaded to `assets/audio/`.
- [x] Shared TypeScript contracts created in `packages/shared/` (including all 24 power-ups & launch cars).
- [x] 4 self-contained subagent briefs written in `docs/agents/`.

### M1 — Standalone Parallel Vertical Slices *(Agents work simultaneously)*
- **Models:** `models-viewer.html` showcases ND MX-5 (red/blue), Subaru XV (orange/yellow), shared `?` crate, all 24 power-ups, and core Belvoir Park props. Prompts human for any extra cars!
- **Map:** `map-viewer.html` renders Belvoir Park (lake, island, boardwalk bridge, lakeside loop, playgrounds, dog park, shelters, instanced trees/fences) and exports valid `TrackDefinition` + surface/height queries.
- **Gameplay:** `sandbox.html` is fun to drive solo (placeholder boxes + simple oval ok): crisp 60 Hz drift physics, behind-car chase cam, tuning presets, power-up roulette + core effects, HUD, and CC0 audio playing.
- **Networking:** `npm run host` launches Node HTTP + WS server, prints LAN IP + QR code, lobby connects multiple browser tabs, car/colour/tuning selections sync live, and placeholder cubes drive around in multiplayer.

### M2 — First Integrated LAN Race (Merge Order)
Merge into `main` in this order:
1. `feat/models` (provides `createCarMesh`, `createPowerUpMesh`, `createPropMesh`)
2. `feat/map` (consumes `createPropMesh`, provides `buildBelvoirParkMap` + `TrackDefinition`)
3. `feat/gameplay` (consumes models + map, replaces sandbox placeholders)
4. `feat/networking` (wires server + lobby + live game loop into `client/index.html`)

**Exit criteria:** All 3 humans join from separate browsers on the same Wi-Fi, pick MX-5 / XV + tuning preset, race 3 laps around Belvoir Lake at locked 60 FPS on MacBook Neo, and finish with a leaderboard.

### M3 — Full Power-Up Roster, Scale Tuning & Polish
- Wire & playtest all 24 power-ups (including Swooping Magpie leader hunt, Duck Crossing, Radio Jammer, Tele-Beacon).
- Playtest live `CAR_VISUAL_SCALE` / `TRACK_WIDTH_SCALE` slider in lobby to lock in maximum fun scale.
- Verify MacBook Neo budget: ≤ 180 draw calls, DPR ≤ 1.5, smooth 60 FPS with minimal warmth.
- Add extra user-requested cars (prompted by `agent-models`).

### M4 — Phase 2 (Optional)
- **Tauri v2 macOS `.app`** wrapping Host mode (one-click server + LAN URL/QR) and Join mode (`WKWebView`).
- **Optional AI Bots** toggle in the lobby for solo/2-player filler racing.
- Alternate Belvoir Park track layouts (Reverse, Inner Playground Sprint, Island Shortcut Time Trial).

---

## 5. Git & Supervision Workflow

1. Each supervisor pulls `main`, creates their branch (`git checkout -b feat/models`, etc.), and hands the matching `docs/agents/0*.md` file to their subagent.
2. Subagents run locally, verify visually in a browser (via their standalone viewer HTML), and commit small focused milestones.
3. Supervisors review visually (screenshot or live dev server), merge PRs into `main` in M2 order, and resolve any shared-contract tweaks quickly.
4. The repository is **public** — never commit secrets/credentials, keep ignoring `node_modules/` / `dist/` / `src-tauri/target/`, and use `flipsticks`' noreply author config when committing from automated setups.
