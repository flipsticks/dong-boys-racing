# Subagent Brief 03 — Gameplay, Arcade Physics, 24 Power-Ups, HUD & Audio (`agent-gameplay`)

> **Branch:** `feat/gameplay`
> **Owned paths:** `client/src/gameplay/`, `client/sandbox.html` (do **not** edit `client/src/models/`, `client/src/map/`, `client/src/net/`, or `server/`)
> **Required reading first:**
> - [`../../STYLE_GUIDE.md`](../../STYLE_GUIDE.md)
> - [`../AUDIO_SOURCES.md`](../AUDIO_SOURCES.md)
> - [`../../packages/shared/src/config.ts`](../../packages/shared/src/config.ts)
> - [`../../packages/shared/src/cars.ts`](../../packages/shared/src/cars.ts)
> - [`../../packages/shared/src/powerups.ts`](../../packages/shared/src/powerups.ts)
> - [`../../packages/shared/src/track.ts`](../../packages/shared/src/track.ts)
> - [`../../packages/shared/src/protocol.ts`](../../packages/shared/src/protocol.ts)

---

## Mission

Make **Dong Boys Racing** feel *amazing* to drive — snappy, bouncy, drift-boosty RC arcade physics, responsive behind-the-car 3D chase camera, all **24 power-ups**, crisp arcade HUD + Belvoir Lake minimap, and punchy CC0 audio + procedural WebAudio effects.

Write the core **vehicle physics & lap/checkpoint simulation** as a pure headless TypeScript module (zero Three.js / DOM imports) so the exact same code powers **client-side prediction** and the **Node.js authoritative server**!

---

## 1. Pure Simulation Core (`client/src/gameplay/sim/`)

1. **Arcade RC Vehicle Physics (Fixed 60 Hz):**
   - Custom arcade car model (not heavy general rigid-body physics) tuned for fun on lakeside paths:
     - Crisp turn-in, automatic light self-centering, forgiving reverse.
     - **Hop + Drift-Boost:** Hold `Space` (or gamepad R1/RB) while turning to hop into a controllable slide. Charge 2 tiers of drift sparks (amber → blue/orange) and release for a juicy mini-turbo surge!
     - **Surface response** via `SurfaceType`:
       - `path_paved` / `boardwalk`: 100% grip & speed
       - `path_dirt`: 96% speed, slightly looser fun drift tail
       - `grass` / `sand_playground`: ~72% speed cap unless boosting (`lipo_turbo`, `nitro_canister`, `aero_wing`, `monster_wheels`)
       - `water_oob`: splash SFX + quick 0.9 s lakeline respawn to `getNearestRespawn()`
     - **Collisions:** Fast circle-vs-circle (trees, boulders, cars) and circle-vs-segment (fences, walls) with bouncy arcade restitution so you glance off rails instead of getting wedged.
     - **Pre-race Tuning Presets:** Apply `TUNING_PRESETS` (`balanced`, `speed`, `acceleration`, `handling`) strictly from `tuningId` — completely independent of `carId`!
     - **Scale awareness:** Apply `scaleOverrides.carCollisionScale` cleanly.
2. **Checkpoint & Lap Tracker:**
   - Strict ordered checkpoint validation (must cross ≥ 70% of checkpoints sequentially before lap increments at checkpoint `0` to prevent reverse-lap cheating).
   - Continuous `raceProgress` metric (`lap + segmentIndex/total + subSegment`) for real-time standings (`1st / 3`).
3. **Power-Up Engine (All 24 Items from `POWERUP_CATALOG`):**
   - Placement-weighted roll (`front`, `mid`, `back`) so trailing racers get exciting comeback items (`swooping_magpie`, `nitro_canister`, `tele_beacon`, `micro_shrink`).
   - Implement clean, deterministic handlers for **every single ID** in [`packages/shared/src/powerups.ts`](../../packages/shared/src/powerups.ts):
     - **Speed (5):** `lipo_turbo`, `triple_cell`, `nitro_canister`, `coil_spring` (vertical hop arc clearing traps/low rails!), `aero_wing`
     - **Offense (6):** `pinecone_cannon` (bouncing linear projectile), `homing_duck` (locks next car ahead), `pinecone_trio` (3 orbiting charges), `park_boomerang` (curves out & returns), `bottle_rocket` (fast blast), `swooping_magpie` (hunts 1st place directly!)
     - **Trap (5):** `mud_puddle` (fishtail slow), `safety_cone` (spin-out flip), `popup_sprinkler` (periodic sideways water shove), `gumnut_scatter` (3-nut fan drop), `duck_parade` (3 waddling ducks marching across the lane)
     - **Defense (4):** `poly_shield` (absorbs next hit), `rc_magnet` (pulls items / deflects traps), `ghost_frequency` (phase through cars & hazards), `pit_wrench` (cleanse debuffs + mini-boost)
     - **Chaos (4):** `radio_jammer` (brief inverted steering on rivals), `monster_wheels` (giant tires + knockback + ignore grass drag), `micro_shrink` (shrink rivals + cap speed), `tele_beacon` (swap position with nearest car ahead)

---

## 2. Camera, Visual Juice & Controls (`client/src/gameplay/view/`)

- **Behind-the-car 3D Chase Camera:**
  - Smooth spring-damped position behind `-Z` forward vector, looking slightly ahead of the car hood.
  - Subtle lateral offset during drifts so corners feel dynamic.
  - FOV kick (`62° → 74°`) on boosts and `aero_wing` / `nitro_canister`.
  - Hold `C` or `B` (or gamepad Y/Triangle) to look behind you for incoming pinecones/ducks!
- **RC Visual Juice (Zero Expensive Shaders):**
  - Body pitch (squat on accel, dive on brake) & roll into corners.
  - **Springy RC whip antenna wobble** driven by damped harmonic oscillator on `rig.antennaPivot` reacting to car accel/steering/bumps!
  - Wheel steering (`fl`, `fr`) and spin (`fl`, `fr`, `rl`, `rr`) matching ground velocity.
  - Lightweight instanced/pooled particle puffs: dust clouds on dirt/grass, drift sparks, boost flames, water splash on `water_oob`, confetti on finish!
  - Floating `?` item crates bobbing & spinning smoothly, hiding briefly during respawn cooldown.
- **Controls:**
  - **Keyboard:** `W/S` or `↑/↓` throttle/brake, `A/D` or `←/→` steer, `Space` hop/drift, `Shift` / `E` / `Enter` use power-up, `C` look back, `R` manual unstuck respawn.
  - **Gamepad API:** Left stick steer, `RT`/`R2` gas, `LT`/`L2` brake, `RB`/`R1` drift, `A`/`Cross` or `LB` item, `Y`/`Triangle` look back.

---

## 3. HUD & Arcade UI (`client/src/gameplay/hud/`)

Keep it crisp, bold, playful, and uncluttered (styled to complement the bright sunlit low-poly park):
- **Countdown Overlay:** `3 → 2 → 1 → GO!`
- **Corner Badges:** Position (`1st / 3`), Lap (`LAP 2 / 3`), Speed (`km/h` or arcade units), Timer.
- **Held Power-Up Slot:** Top-center animated roulette spin on pickup → shows item name, category colour accent, charge pips (`×3`), and active buff timer bar.
- **Live Minimap:** Clean translucent SVG/Canvas outline of the Belvoir Park loop + lake shape showing coloured dots for every racer & active Swooping Magpie warning!
- **Hit / Status Feedback:** Brief icon banner when hit by Swooping Magpie, Radio Jammer ("SIGNAL JAMMED!"), or Micro Shrink.
- **Settings Pill:** Mute/volume slider, Graphics toggle (`Shadows: On/Off` for battery saving on MacBook Neo), Controls legend.
- **Race Finish Overlay:** Podium standings, finish times, car + tuning badge, and "Return to Lobby" / "Race Again" hook.

---

## 4. Audio Manager (`client/src/gameplay/audio/`)

Use the pre-downloaded **CC0** files in `assets/audio/` (see [`../AUDIO_SOURCES.md`](../AUDIO_SOURCES.md)):
- Unlock WebAudio cleanly on first user gesture.
- Music crossfade between `lobby_title.mp3`, `race_theme_1.mp3`, `race_theme_2.mp3` (final lap!), and `podium_finish.mp3`.
- Looping pitch-shifted `engine_idle.wav` + `engine_rev.wav` scaled to car speed/throttle.
- Trigger bundled SFX (`items_01/02`, `hit_01..03`, `wood_hit`, `metal_hit`, `glass`, `air`, `switch`, `water`, `thunder`).
- Add lightweight procedural WebAudio synth for **3-2-1-GO countdown beeps**, **drift tire screech**, **item roulette tick**, and a subtle **RC electric motor whine**.

---

## 5. Standalone Sandbox (`client/sandbox.html`)

Build a zero-dependency **Single-Player Sandbox** using fallback box cars (with whip antennas!) and a simple oval/figure-8 track so you can drive, drift, fire all 24 power-ups, tune physics presets, and test audio **before** `agent-models`, `agent-map`, and `agent-networking` merge. Include a clean debug panel to grant any of the 24 power-ups instantly!

---

## Verification Checklist
- [ ] Pure simulation module has zero DOM/Three.js imports so the Node server can reuse it directly.
- [ ] Drift-hop + mini-turbo feels snappy and controllable at 60 Hz.
- [ ] All 24 `PowerUpId`s have working gameplay effects (testable via the sandbox item selector).
- [ ] Both keyboard and Gamepad API work cleanly; audio unlocks cleanly with mute toggle.
- [ ] `sandbox.html` renders smoothly with DPR capped at `1.5` and zero post-processing.
