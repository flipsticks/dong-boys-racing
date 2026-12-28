# Dong Boys Racing — Visual Style Guide

![Style Reference](./docs/reference/style-reference.png)

> **North Star Aesthetic:** Soft, sunlit, flat-shaded low-poly park diorama — crisp silhouettes, matte toy-like surfaces, warm earthy paths, mossy greens, faceted boulders, split-rail timber fences, and bright splashes of colour on wildflowers, power-ups, and RC cars.

This document is the single visual reference for `agent-models`, `agent-map`, and `agent-gameplay`.

---

## 1. Material & Shading Rules

- **Shading:** `flatShading: true` on all low-poly geometry (faceted polygons are the style!).
- **Material type:** `THREE.MeshStandardMaterial` (or `MeshLambertMaterial` for ultra-cheap distant props).
- **Matte toy finish:**
  - `roughness: 0.85–0.92` on terrain, foliage, timber, rocks, paths.
  - `roughness: 0.45–0.6` on car body paint (soft satin toy-plastic sheen, **not** chrome mirrors).
  - `metalness: 0.0–0.08` (keep reflections minimal for the MacBook Neo 5-core GPU).
- **Textures:** Prefer **solid palette colours / vertex colours** over large image textures. Zero normal maps, zero PBR roughness/AO texture stacks. Only use tiny crisp canvas textures where readability demands it (e.g., checkered finish line, `?` on item boxes, number plates).

---

## 2. Official Colour Palette

### Environment (Sampled from Reference + Belvoir Park)

| Role | Name | Hex | Notes |
|---|---|---|---|
| Ground Base | Meadow Green | `#A4C36A` | Main sunlit park lawn |
| Ground Highlight | Spring Lawn | `#B5D17B` | Raised mounds, sunny tufts, infield grass |
| Track / Path | Warm Clay Dirt | `#B8A486` | Primary racing circuit / sealed park paths |
| Path Curb / Stones | Pale Slate | `#B4C0CC` | Stepping stones, path kerbs, concrete aprons |
| Boulders / Rocks | Cool Granite | `#828E9A` | Faceted rocks & climbing boulder |
| Foliage Light | Sage Pine | `#748458` | Upper tree tiers & bushes |
| Foliage Dark | Olive Canopy | `#5F7048` | Lower shaded tree tiers & gums |
| Timber / Fence | Cedar Brown | `#6E533E` | Split-rail fences, boardwalk planks, logs |
| Bark / Stump | Deep Bark | `#5B4332` | Tree trunks, stumps, hollow log interiors |
| Lake Water | Belvoir Blue | `#6EA8C4` | Flat faceted lake surface |
| Water Trim | Foam Mist | `#B8DDE8` | Subtle shoreline rim around lake & island |
| Playground Sand | Soft Sand | `#D8C39A` | Playground soft-fall zone |

### Pop Accents (Props, Flora, Hazards)

| Role | Name | Hex |
|---|---|---|
| Daisy Petals | Crisp Cream | `#F7F7F2` |
| Wildflower | Marigold | `#E88B28` |
| Mushroom Cap | Toadstool Red | `#D6453A` |
| Log Fungi / Duck | Buttercup | `#E2CC4B` |
| Safety Cone / Tip | Signal Orange | `#FF5A26` |
| Start/Finish Checkers | Charcoal / White | `#2E3238` / `#F7F7F2` |

### Vehicles (Launch Roster)

| Vehicle | Variant | Body Hex | Accent Hex |
|---|---|---|---|
| Mazda MX-5 (ND) | **Soul Red** (default) | `#C92A2A` | `#FF5A26` |
| Mazda MX-5 (ND) | Dark Green (optional) | `#174B3A` | `#D9B85F` |
| Subaru XV | **Sunshine Yellow** (default) | `#EAB308` | `#FEF08A` |
| Subaru XV | Sunshine Orange (optional) | `#EA580C` | `#FDBA74` |
| Holden Commodore (2006 VE) | **Blue** (default) | `#2859A6` | `#76B5EC` |
| Holden Commodore (2006 VE) | Purple (optional) | `#673A8A` | `#C5A2E4` |
| Shared Trim | Matte Charcoal | `#2E3238` | Tires, cladding, grilles, roll hoops |
| Shared Glass | Tinted Slate | `#4A5D70` | Windshield, windows (`roughness: 0.25`) |
| Shared Rim | Alloy Silver | `#C8D0D8` | Simple low-poly spokes |
| RC Whip Antenna | Carbon Rod + Tip | `#22252A` | Glowing/bright `accentHex` bobble tip |

---

## 3. Lighting & Atmosphere Recipe

Match the soft, clean, readable daylight of the reference image:

- **Background / Sky:** Soft sunlit pastel sky `#DDEBC0` fading gently into pale blue zenith `#B9DCEB` (or a simple solid `#D8E7B8` clear colour + subtle horizon dome).
- **Fog:** `THREE.Fog('#D8E5B8', 110, 340)` (adjust distances with `WORLD_SCALE`).
- **Key Light:** `DirectionalLight('#FFF7E0', 1.35)` angled from high-front-right to cast short, soft shadows matching the reference.
- **Fill Light:** `HemisphereLight('#EBF5FF', '#8FA85A', 0.95)` so shaded sides stay bright and readable rather than crushed black.
- **Shadows:**
  - Single directional shadow map capped at `1024 × 1024` (`PCFSoftShadowMap`), tight orthographic frustum following the player car (optional toggle in settings for ultra-cool battery mode).
  - Always attach a lightweight translucent **dark blob shadow plane** beneath every car so cars feel grounded even with dynamic shadows turned off.

---

## 4. Coordinate, Pivot & Scale Conventions (Mandatory)

Every agent must follow these conventions so models, map, physics, and netcode snap together with zero manual rotations:

- **Right-handed Three.js space:** `+X` Right (East), `+Y` Up, `-Z` Forward (North).
- **Cars:**
  - Local forward = **`-Z`** (nose points toward `-Z`, tail/exhausts toward `+Z`).
  - Origin `[0, 0, 0]` = bottom center between the four wheels (**ground contact at `y = 0`**).
  - Wheels are named child groups/meshes (`wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr`) with pivots centered on each axle so `agent-gameplay` can spin (`rotation.x`) and steer (`rotation.y`) them.
  - RC whip antenna has a named pivot (`antenna_pivot`) anchored at the rear deck/roof so gameplay can apply springy wobble.
  - Built at canonical real-world proportions (~`3.9–4.5` units long) and wrapped in a root node scaled by `CAR_VISUAL_SCALE` from `packages/shared/src/config.ts`.
- **Map:**
  - Real 1:1 meters from `docs/map-data/belvoir-park-osm.json`, scaled by `WORLD_SCALE`.
  - Belvoir Lake sits slightly below path level (`y = -0.35m` water plane, banks sloped gently from `y = 0` down to `-0.6m`).
- **Power-Ups:**
  - Centered at `[0, 0, 0]`, fitting roughly inside a `1.0 × 1.0 × 1.0` bounding box before pickup scaling.

---

## 5. MacBook Neo Performance Budgets

Target hardware: **MacBook Neo** (Apple A18 Pro, 6-core CPU, 5-core Metal GPU, **8 GB unified RAM**, 13" 60 Hz Liquid Retina, **fanless passive cooling**).

| Budget | Limit | Why |
|---|---:|---|
| Target Frame Rate | Locked **60 FPS** | Matches Neo display; prevents stutter |
| Device Pixel Ratio | `Math.min(devicePixelRatio, 1.5)` | Avoids burning GPU fill rate on Retina pixels |
| Scene Draw Calls | **≤ 180** | Use `THREE.InstancedMesh` for trees, fences, flowers, benches, rocks |
| Triangles per Car | **≤ 1,500 tris** | Crisp low-poly detail without bloat |
| Triangles per Power-Up | **≤ 400 tris** | Instant readability while spinning |
| Triangles per Park Prop | **≤ 300 tris** | Hundreds of instances at near-zero cost |
| Post-Processing | **None** by default | No Bloom/SSAO/DOF passes on fanless 5-core GPU |
| Total Audio Bundle | **≤ 15 MB** | Fast LAN load into browser RAM |

---

## 6. Geometry Craft Tips

- Bevel/chamfer **by silhouette**, not dense subdivisions (e.g., 6-sided trunks, 5–7-sided pine cones with slight tier wobble, 8-sided wheel arches, chunky bumper volumes).
- Slightly jitter vertex positions on organic rocks, logs, and tree crowns so they match the handcrafted charm of [`style-reference.png`](./docs/reference/style-reference.png).
- Avoid coplanar z-fighting: lift path ribbons `y = +0.03`, stepping stones `y = +0.05`, and playground sand/pads cleanly above the base meadow mesh.
