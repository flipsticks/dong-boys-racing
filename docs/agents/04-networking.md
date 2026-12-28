# Subagent Brief 04 — LAN Multiplayer Server, Lobby & Optional Tauri App (`agent-networking`)

> **Branch:** `feat/networking`
> **Owned paths:** `server/`, `client/src/net/`, `client/index.html`, *(Phase 2 optional: `src-tauri/`)* (do **not** edit `client/src/models/`, `client/src/map/`, or `client/src/gameplay/` internals)
> **Required reading first:**
> - [`../../PLAN.md`](../../PLAN.md)
> - [`../../packages/shared/src/config.ts`](../../packages/shared/src/config.ts)
> - [`../../packages/shared/src/cars.ts`](../../packages/shared/src/cars.ts)
> - [`../../packages/shared/src/powerups.ts`](../../packages/shared/src/powerups.ts)
> - [`../../packages/shared/src/track.ts`](../../packages/shared/src/track.ts)
> - [`../../packages/shared/src/protocol.ts`](../../packages/shared/src/protocol.ts)

---

## Mission

Build the **zero-install LAN multiplayer backbone** for **Dong Boys Racing**:
- **Phase 1 (Core):** One-command Node.js + TypeScript server (`npm run host`) that serves the Three.js browser client over HTTP **and** runs an authoritative 30 Hz WebSocket race room — plus the lobby UI, client-side prediction, smooth remote car interpolation, and LAN discovery URL/QR code.
- **Phase 2 (Optional — after browser LAN race works):** Wrap Host + Client into a tiny **Tauri v2 macOS `.app`** (using native `WKWebView`, ~10 MB) and add an optional **AI Bot toggle** in the lobby.

---

## 1. Phase 1 — LAN Server (`server/src/`)

Use **Node.js 22 + TypeScript + `ws`** (keep dependencies tiny and rock-solid).

- **Dual duty on one port (`3000` default, configurable via `PORT`):**
  - Serves built static files from `client/dist/` (plus `assets/audio/`), with a Vite dev proxy script (`npm run dev`) for fast HMR during development.
  - Upgrades `/ws` to WebSocket speaking the exact typed messages in [`packages/shared/src/protocol.ts`](../../packages/shared/src/protocol.ts).
- **Zero-friction LAN Discovery:**
  - On startup, auto-detect non-internal IPv4 LAN address(es) (e.g., `http://192.168.1.42:3000`) plus `http://<hostname>.local:3000`.
  - Print both URLs **and an ASCII QR code** in the terminal so friends on laptops (or phones testing spectators) join instantly.
  - Pass `lanUrl` in `LobbySnapshot` so the host's browser lobby can also display a copyable invite URL + QR badge!
- **Authoritative Room State Machine:**
  - Phases: `lobby` → `countdown` (3 s) → `racing` → `finished` → `lobby`.
  - **Humans-first:** Supports 1–8 human players seamlessly (1-player solo test works too!). First connected player gets `isHost = true`; if the host disconnects, promote the next connected player cleanly.
  - **Fixed 60 Hz internal simulation / 30 Hz snapshot broadcast:**
    - Reuses the pure simulation module from `agent-gameplay` and `createBelvoirTrackData()` from `agent-map` (start with a lightweight internal oval stub until those branches merge!).
    - Server owns item-box pickup/respawn timers, power-up rolls, projectile/hazard lifecycles, hits/shields, checkpoint/lap validation, and final finish order — preventing desync and double-pickups.
  - **Graceful disconnect/reconnect:** Preserve a dropped player's slot for ~30 seconds matching `playerId` stored in browser `sessionStorage`.

---

## 2. Phase 1 — Browser Client Networking & Lobby UI (`client/src/net/`, `client/index.html`)

- **Auto-connect & Reconnect:** Connects to `ws(s)://<window.location.host>/ws` automatically — zero IP typing needed when opened via the host's LAN URL!
- **Client-Side Prediction & Reconciliation:**
  - Local car runs input immediately at 60 Hz with buffered `PlayerInputPacket.seq` numbers.
  - On `race_snapshot`, gently reconcile position/velocity drift without jarring snap-backs.
- **Smooth Remote Car Interpolation:**
  - Buffer remote car snapshots (`SNAPSHOT_INTERPOLATION_DELAY_MS = 80 ms`) and interpolate `x/y/z` linearly + `yaw` via shortest-angle slerp, with brief dead-reckoning capped at 150 ms during micro Wi-Fi jitter.
- **Clean, Fun Arcade Lobby UI (`client/index.html`):**
  - Styled to match the warm sunlit low-poly park vibe (`STYLE_GUIDE.md` palette).
  - **Player Name** input (saved to `localStorage`).
  - **Free Car Picker:** **Mazda MX-5 (ND)** (`Soul Red` / `Racing Blue`) & **Subaru XV** (`Sunshine Orange` / `Sunburst Yellow`) with live 3D turntable preview (falls back gracefully to swatch card until `agent-models` merges!).
  - **Pre-Race Tuning Preset Picker:** `Balanced`, `Top Speed`, `Acceleration`, `Handling` with clean 5-segment stat bars — completely independent of car model!
  - **Player List:** Live connected racers, car badge, colour dot, tuning tag, Ready checkmark, Host crown icon.
  - **Host Controls:** Lap count selector (`1–9`, default `3`), **Live Scale Sliders** (`CAR_VISUAL_SCALE` `0.4–2.0×`, `TRACK_WIDTH_SCALE` `0.7–1.5×`) so the crew can test true-RC vs chunky-kart scale between races without restarting, and bold **Start Race** button.
  - **Copy LAN Link** button + compact QR code for friends on Wi-Fi.

---

## 3. Standalone Verification Before Merge

Until `agent-models`, `agent-map`, and `agent-gameplay` merge:
- Run a simple flat-shaded oval arena with coloured box cars representing each connected client.
- Verify **3 concurrent browser tabs** can join, pick distinct cars/colours/tuning presets, ready up, count down `3-2-1-GO`, drive around smoothly with low latency, see each other's movement without rubberbanding, disconnect/reconnect cleanly, and finish back to the lobby.

---

## 4. Phase 2 — Optional Deliverables *(Only After M2 Browser LAN Race Works)*

1. **Tiny Tauri v2 macOS `.app` (`src-tauri/`):**
   - Uses native macOS `WKWebView` (~10 MB bundle — friendly for 8 GB MacBook Neo).
   - Launcher screen with two big buttons:
     - **Host Race:** Starts the local Node/sidecar server (or bundled Rust static + WS server), shows the LAN URL + QR code, and opens the lobby right inside the app window.
     - **Join Race:** Enter a host LAN IP/URL (with local mDNS/recent-hosts list) to open the client cleanly.
   - Document macOS Gatekeeper note for friends (`Right-click → Open`) since unsigned hobby `.app`s trigger warnings — and keep browser joining as the effortless default!
2. **Optional AI Bots:**
   - Add a `Host: Add/Remove Bot` toggle in the lobby (`LobbyPlayerState.isBot = true`) driven by simple spline-following + gentle rubberbanding + power-up usage so 1–2 humans can still fill an 8-car grid when desired.

---

## Verification Checklist
- [ ] `npm run host` starts HTTP + WebSocket server on port `3000` and prints LAN IP URL + QR code.
- [ ] Zero-install browser join works across tabs (and other LAN devices on same Wi-Fi).
- [ ] Car/colour/tuning selections, host laps, and `ScaleOverrides` sync instantaneously to all clients.
- [ ] Authoritative item-box pickup & lap counting prevent duplicate pickups or false laps.
- [ ] Clean reconnection & host migration if a player refreshes or leaves.
- [ ] Phase 2 Tauri `.app` & AI bots kept cleanly optional behind separate folders/flags.
