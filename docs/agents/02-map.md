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

Faithfully recreate **The Belvoir Park Playground & its immediate surrounds (`VVPQ+5H`, Wodonga, Victoria)** as an open, drive-anywhere, sunlit, flat-shaded **low-poly 3D playground arena** matching [`style-reference.png`](../reference/style-reference.png) and real aerial/OSM references ([`belvoir-park-osm.json`](../map-data/belvoir-park-osm.json)). Artificial racing barriers are intentionally deferred so the team can start with a realistic recreation of the playground itself and dial in barrier layouts later.

*(Note: The AFL oval is excluded from this arena focus.)*

---

## Real-World Playground Layout & Landmarks to Recreate

From `belvoir-park-osm.json` (`+X` East, `-Z` North, `+Y` Up; `1 unit = 1 meter` before `WORLD_SCALE`), focusing on `x ∈ [-130, +115], z ∈ [-95, +125]` with scenic outer framing out to `x ∈ [-200, +185], z ∈ [-175, +190]`:

1. **Belvoir Lagoon South Shore & Island Backdrop**
   - Faithful south shoreline of Belvoir Lagoon (`rel/3901906`) along the north edge of the playground (`y = -0.35`, foam trim `#B8DDE8`, gently sloped earthen banks), plus the eastern inner island and south footbridge (`way/293645791`) visible across the water.
2. **Stage 2 Adventure Playground (West / NW)**
   - **Outdoor Gym** with green square shade sail & 4 stations, **twin flying foxes** parallel to the lakeside path, low see-through safety fence along the lagoon, **circular green lawn mound** framed by OSM paths (`way/1237163745/47/48`), **west all-abilities softfall zone** (wheelchair carousel, basket swing, rope snake swing), **wheelchair-accessible BBQ shelter**, **7.3m climbing tower (Monolith)** with **4m twisted slide**, **3m climbing boulder**, and **Ninja Warrior obstacle course**.
3. **Stage 1 Multi-Age Playground (Center-East, `way/1046380124`)**
   - **Elevated timber boardwalks** from exact OSM paths (`way/1082448472`, `way/1559432842`, etc.) at `y = +0.30` with smooth drive-on ramp transitions, **roofed elevated decks/forts** (`way/1559432840/41/44`) with wave slides, **curved terraced sensory/slide mound** inside dense canopy, **fenced junior/toddler zone** (`way/1082448471` with open driving gates, sandpit, boat play structure, Liberty Swing, green/blue triangular shade sails), and **south-central BBQ shelter** (`way/1559432854`).
4. **South Open Playground & Immediate Surrounds**
   - **South open bark/sand playground** with circular blue pad & **pyramid rope climber**, birds-nest swing, timber pergola, scattered small square picnic gazebos, and **South Car Park** (`way/293658178`).
   - **The Celebration Garden** (`(18.6, -71.0)`), **Main Huon St Car Park** (`way/1559317534/5`) with diagonal bays, **BBQ shelter** (`way/1559317538`), **community wood-fired oven**, **Public Toilets** (`way/1082448464`), **west tree-lined concrete path** (`way/294490836`) with green shade sails (`way/1094019822`), and **SE drainage swale** with white triangular shade sails and dense gum/deciduous canopy.
5. **Default Playground Loop (`TrackDefinition`)**
   - A smooth closed spline (~560–640 m) weaving along the wide playground perimeter walkways & aprons (open drive-anywhere — **no artificial barriers** yet) so `agent-gameplay` and `agent-networking` can run laps immediately with checkpoints, 8 start slots, and floating `?` crate pads.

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
