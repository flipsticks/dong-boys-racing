# Subagent Brief 02 — Belvoir Park / Sumsion Gardens Map & Track (`agent-map`)

> **Branch:** `feat/map`
> **Owned paths:** `client/src/map/`, `client/map-viewer.html` (do **not** edit `client/src/models/`, `client/src/gameplay/`, `client/src/net/`, or `server/`)
> **Required reading first:**
> - [`../../STYLE_GUIDE.md`](../../STYLE_GUIDE.md)
> - [`../reference/style-reference.png`](../reference/style-reference.png)
> - [`../map-data/README.md`](../map-data/README.md)
> - [`../map-data/belvoir-park-osm.json`](../map-data/belvoir-park-osm.json)
> - [`../../packages/shared/src/config.ts`](../../packages/shared/src/config.ts)
> - [`../../packages/shared/src/track.ts`](../../packages/shared/src/track.ts)

---

## Mission

Faithfully recreate **Belvoir Park / Sumsion Gardens (`VVPQ+5H`, Wodonga, Victoria)** as a playable, sunlit, flat-shaded **low-poly 3D arcade race track** matching [`style-reference.png`](../reference/style-reference.png) — using the real OpenStreetMap vectors in [`belvoir-park-osm.json`](../map-data/belvoir-park-osm.json).

---

## Real-World Park Layout & Landmarks to Recreate

From `belvoir-park-osm.json` (`+X` East, `-Z` North, `+Y` Up; `1 unit = 1 meter` before `WORLD_SCALE`):

1. **Belvoir Lake & Lagoon + Island(s)**
   - Deduplicate/reconcile the overlapping OSM water multipolygons (`rel/454734`, `rel/3901906`, `rel/3901925`, `rel/10228485`) into a crisp, flat faceted lake surface at `y = -0.35` with a pale foam shoreline trim (`#B8DDE8`) and softly sloped earthen banks.
   - Keep the **inner island(s)** raised above water (`y = +0.25`) connected by the **wooden boardwalk bridge** (`bridge: "boardwalk"` in `paths`) — awesome visual landmark and fun arcade shortcut!
   - Include the wetland ponds and subtle edge framing for House Creek / Wodonga Creek.
2. **Primary Racing Circuit (~1.2 km Lakeside Loop)**
   - Trace the sealed accessible path network circling Belvoir Lake from `paths` into a smooth, closed `THREE.CatmullRomCurve3` racing spline with generous arcade track width (base `~10–12 m` wide so overtaking and drifting feel awesome; multiplied by `TRACK_WIDTH_SCALE`!).
   - Widen corners subtly, smooth any sharp OSM kinks into fun drift sweepers, and add subtle stepping-stone kerbs (`#B4C0CC`) on outer bends just like [`style-reference.png`](../reference/style-reference.png).
   - Provide **2–3 fun arcade alternate lines / shortcuts** (e.g., cutting across the boardwalk island bridge, sweeping past the car park apron, dipping alongside the playground corner).
3. **Park Zones & Iconic Landmarks**
   - **Both Belvoir Park Playgrounds** (`kind: "playground"`): soft sand surface (`#D8C39A`), climbing tower, twisted slide, swings, shaded sails.
   - **Fenced Off-Leash Dog Park** (`kind: "dog_park"`): split-rail/mesh perimeter fence framing the outer straight.
   - **BBQ Shelters, Picnic Tables & Community Wood-Fired Oven** (`amenity: "bbq" | "shelter"`, `leisure: "picnic_table"`): place at real OSM POI coordinates.
   - **Toilet Block, Fitness Stations, AFL Oval (`pitch`), Car Parks (`parking`)**: grounded low-poly pads & structures for unmistakable real-world recognition.
   - **Surrounding Frame (`roads`):** Soft muted low-poly strips for **Huon St**, **Church St**, **Reuss Rd**, **High St**, and distant rolling hills/horizon hedge hiding the edge of the world (Hume Freeway edge framed with tree berms so players stay visually immersed).
4. **Dressing & Nature (Style Reference Match)**
   - Populate `wood`/`scrub` areas and `tree` POIs with **instanced** sage pine trees & Australian gum trees, jittered granite boulders, hollow logs with yellow fungi, split-rail timber fences, daisies, orange wildflowers, and occasional red toadstools.

---

## Performance & Architecture Rules

- **Instancing is mandatory:** Every repeated prop (trees, fence segments, benches, stepping stones, flowers, grass tufts, boulders) **must** use `THREE.InstancedMesh` so total draw calls stay **≤ 180** on the MacBook Neo (target ~60–120 for the entire map!).
- **Avoid z-fighting:**
  - Base meadow ground: `y = 0.0` (with gentle low-poly mound relief outside the track!)
  - Lake water: `y = -0.35` (carved depression under water polygons, or opaque clipped ground shape around water)
  - Track ribbon / paved paths: `y = +0.03`
  - Boardwalk deck: `y = +0.30` (with sloped ramp ends meeting `y = +0.03` cleanly)
  - Stepping stones / boost pads / start-finish checkers: `y = +0.05`
- **No direct dependency blocker on `agent-models`:** Create a clean prop-provider interface (defaulting to lightweight inline low-poly placeholders matching `STYLE_GUIDE.md` so `map-viewer.html` works standalone immediately, and swapping seamlessly to `agent-models`' `createPropGeometry` / `createPropMesh` when merged).
- **Scale knob:** Multiply coordinates by `scaleOverrides.worldScale` and path width by `scaleOverrides.trackWidthScale` so the team can tune *RC-tiny vs. chunky-kart* proportions live without regenerating OSM data.

---

## Public Contract (`client/src/map/index.ts`)

```ts
import type { ScaleOverrides, SurfaceType, TrackDefinition } from "@dbr/shared";
import type * as THREE from "three";

export interface BuiltMap {
  root: THREE.Group;
  track: TrackDefinition;
  /** O(1) or fast spatial-hash lookup used every physics frame by gameplay & server. */
  getSurfaceAt(x: number, z: number): SurfaceType;
  getGroundHeightAt(x: number, z: number): number;
  /** Closest safe respawn point on track spline for water OOB recovery. */
  getNearestRespawn(x: number, z: number): { x: number; y: number; z: number; yaw: number };
  /** Animated props hook (e.g., gentle water shimmer, spinning start-arch flag). */
  update(timeSec: number): void;
  stats: { drawCalls: number; triangles: number; instanceCount: number };
  dispose(): void;
}

export function buildBelvoirParkMap(options?: {
  scale?: Partial<ScaleOverrides>;
  propProvider?: PropProvider;
}): BuiltMap;
```

Make sure `track: TrackDefinition` satisfies [`packages/shared/src/track.ts`](../../packages/shared/src/track.ts):
- `waypoints`: ~180–260 evenly spaced closed loop samples.
- `checkpoints`: 8–12 ordered gates covering the full loop (`id === 0` is the start/finish line across the wide straight by the Huon St / main lakeside promenade).
- `startSlots`: 8 staggered grid positions behind checkpoint `0`, facing `-Z`/track tangent.
- `itemPads`: 6–8 rows of 3–4 floating `?` crate spawn pads evenly distributed around the loop (plus 1 risk/reward crate on the island boardwalk shortcut!).
- `colliders`: Lightweight 2D circles (trees, boulders, playground posts) and segments (fences, buildings, walls) keeping the main racing path completely clear!

Also export pure track-data generation (`createBelvoirTrackData(scale?)`) without importing Three.js DOM APIs so the Node.js **authoritative LAN server** can import checkpoints, colliders, and surface checks directly!

---

## Standalone Map Viewer (`client/map-viewer.html`)

Build a Vite debug page showing:
- Full Belvoir Park 3D diorama with orbit camera + **Top-Down / Flyover / Lap Cam** presets (flying smoothly along the racing spline at car eye height!).
- Debug overlay toggle: racing spline, checkpoint gates, start grid slots, item-box pads, and collider wireframes.
- Live sliders for `WORLD_SCALE` and `TRACK_WIDTH_SCALE` plus draw-call/triangle HUD readout.
- Lighting/sky/fog straight from [`STYLE_GUIDE.md`](../../STYLE_GUIDE.md).

---

## Verification Checklist
- [ ] Recognizable Belvoir Park layout: lake, central island + boardwalk bridge, ~1.2 km lakeside loop, both playgrounds, dog park, shelters, car park.
- [ ] Zero z-fighting, zero stray trees/fences blocking the racing line.
- [ ] Pure Node-safe `createBelvoirTrackData()` exports valid `TrackDefinition` (all 8 start slots clear, checkpoint 0 is finish line).
- [ ] Total map draw calls ≤ 150 (leaving headroom for cars, power-ups, and hazards inside the 180 cap).
- [ ] Visually verified in `map-viewer.html` (top-down + lap flyover screenshots).
