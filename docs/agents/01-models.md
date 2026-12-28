# Subagent Brief 01 — 3D Models & Asset Kit (`agent-models`)

> **Branch:** `feat/models`
> **Owned paths:** `client/src/models/`, `client/models-viewer.html` (do **not** edit `client/src/map/`, `client/src/gameplay/`, `client/src/net/`, or `server/`)
> **Scaffolding note:** Root npm workspaces, `tsconfig.base.json`, `client/package.json`, `client/tsconfig.json`, and `client/vite.config.ts` are already set up on `feat/map`. `client/vite.config.ts` automatically picks up `client/models-viewer.html` when you create it, and `@dbr/shared` resolves cleanly.
>
> **Required reading first:**
> - [`../../STYLE_GUIDE.md`](../../STYLE_GUIDE.md)
> - [`../reference/style-reference.png`](../reference/style-reference.png)
> - [`../../packages/shared/src/config.ts`](../../packages/shared/src/config.ts)
> - [`../../packages/shared/src/cars.ts`](../../packages/shared/src/cars.ts)
> - [`../../packages/shared/src/powerups.ts`](../../packages/shared/src/powerups.ts)
> - [`../../client/src/map/types.ts`](../../client/src/map/types.ts) *(for exact `PropId` & `PropProvider` contract)*

---

## Git & Local Session Workflow (Important for Codex)

If you're picking this up in a local session (e.g., **Codex CLI/Desktop** or another agent):

- **Branch:** Work on `feat/models` (branched from `origin/main`). Never commit directly to `main` or force-push.
  ```bash
  git fetch origin
  git checkout -B feat/models origin/main
  ```
- **Why Codex's GitHub connector returns `403`:** Collaborators already have `write` access to `flipsticks/dong-boys-racing`, **but** the ChatGPT Codex Connector GitHub App only allows writes to repos where the app is installed on the *owner's* account (`flipsticks`). Writes through the connector will fail with `403 Resource not accessible by integration`.
- **How to work with it (recommended local workflow):**
  1. Let the agent edit files and commit small, focused milestones locally on `feat/models`.
  2. When ready to push, run `git push` from your **own local terminal** using your signed-in `gh`/Git credentials (verify with `gh auth status`):
     ```bash
     git push -u origin feat/models
     ```
  3. Open a Pull Request into `main` on GitHub (or with `gh pr create --base main --head feat/models`).
- **Alternative (Codex Cloud / no local terminal):** Fork [`flipsticks/dong-boys-racing`](https://github.com/flipsticks/dong-boys-racing/fork) to your own account, push `feat/models` to your fork via Codex, and click **Compare & pull request** in GitHub's browser UI to target `flipsticks/dong-boys-racing:main`.
- **For the agent:** If pushing returns `403`, **do not** loop or rewrite remotes — keep all commits safely on local `feat/models`, report the committed SHA(s), and ask the user to push from their terminal.

---

## Mission

Build the complete **low-poly flat-shaded 3D asset kit** for **Dong Boys Racing**, matching the soft sunlit matte aesthetic in [`style-reference.png`](../reference/style-reference.png) and staying well inside the **MacBook Neo** triangle & draw-call budgets.

Build assets as clean, modular **TypeScript Three.js procedural builders** (zero external downloads, instant editing, tiny bundle, git-friendly diffs) with an optional helper script/button in the viewer to export `.glb` files via `GLTFExporter` if anyone wants to tweak them in Blender later.

---

## Hard Technical Conventions

1. **Orientation & pivot (all models):**
   - Right-handed Three.js space: `+X` right, `+Y` up, **`-Z` forward**.
   - Bottom-center ground contact at `y = 0` for cars and props; power-up pickups centered at `[0, 0, 0]` fitting inside roughly a `1.0 × 1.0 × 1.0` cube.
2. **Shading & materials:**
   - `flatShading: true`, matte `MeshStandardMaterial` (`roughness: 0.85–0.92` environment/props, `0.48–0.58` satin car body paint, `metalness: 0.0–0.08`).
   - Share material instances where colours repeat so Three.js can batch cleanly.
   - No heavy image textures or normal maps.
3. **Triangle budgets (MacBook Neo A18 Pro, 5-core GPU, fanless):**
   - Cars: **≤ 1,500 tris each**
   - Power-ups: **≤ 400 tris each**
   - Park props: **≤ 300 tris each**
4. **Public factory contract (`client/src/models/index.ts`):**
   ```ts
   import type { CarColorId, CarId, PowerUpId } from "@dbr/shared";
   import type * as THREE from "three";

   export interface CarRig {
     root: THREE.Group;           // forward = -Z, bottom = y=0
     bodyMeshes: THREE.Mesh[];    // paint meshes (for live recolour/ghost opacity)
     wheels: {
       fl: THREE.Group;           // steer (rotation.y) + spin (rotation.x)
       fr: THREE.Group;
       rl: THREE.Group;           // spin (rotation.x)
       rr: THREE.Group;
     };
     antennaPivot: THREE.Group;   // flexible RC whip antenna wobble pivot
     blobShadow: THREE.Mesh;      // grounded translucent contact shadow
     triangleCount: number;
   }

   export function createCarMesh(carId: CarId, colorId?: CarColorId): CarRig;
   export function createPowerUpMesh(powerUpId: PowerUpId, variant?: "pickup" | "world"): THREE.Group;
   export function createItemCrateMesh(): THREE.Group; // floating '?' arcade crate
   export function createPropGeometry(propId: PropId): { geometry: THREE.BufferGeometry; material: THREE.Material }; // InstancedMesh-ready
   export function createPropMesh(propId: PropId): THREE.Group;
   ```

---

## Deliverable 1: Launch Cars (2 Cars — Normal Proportions + RC Whip Antenna)

Both cars should look unmistakably like the real cars at **normal automotive proportions** (NOT oversized cartoon wheels or chibi bodies), with a **thin rear-mounted RC whip antenna + bright bobble tip** giving them their unmistakable RC-racer identity.

1. **`mx5_nd` — Mazda MX-5 (ND Roadster)** (`canonicalLength: 3.92`, `canonicalWidth: 1.74`, `canonicalHeight: 1.24`)
   - **Colours:** **Soul Red** `#C92A2A` *(default)* with `#FF5A26` antenna tip; **Racing Blue** `#2563EB` *(optional)* with `#60A5FA` tip.
   - **Signature details:** Long sculpted hood with subtle nose drop, signature smiling front grille opening, swept-back almond headlights, open-top two-seat cockpit with matte charcoal seats & low windshield frame, dual rounded roll hoops behind seats, stubby rear deck with twin round taillights, twin exhaust tips, subtle ducktail lip, 4 clean 5-spoke low-poly alloy wheels, **thin flexible RC whip antenna on rear-right quarter panel**.

2. **`subaru_xv` — Subaru XV (Crosstrek Crossover)** (`canonicalLength: 4.46`, `canonicalWidth: 1.80`, `canonicalHeight: 1.60`)
   - **Colours:** **Sunshine Orange** `#EA580C` *(default)* with `#FDBA74` tip; **Sunburst Yellow** `#EAB308` *(optional)* with `#FEF08A` tip.
   - **Signature details:** Slightly lifted ground clearance, boxy crossover hatchback silhouette, unmistakable **matte charcoal wheel-arch & lower-body cladding** (`#2E3238`), hexagonal grille with horizontal bar, C-shaped headlights, tinted cabin glasshouse, **twin black roof rails**, rear roof spoiler, chunky hatchback tailgate with wrap-around taillights, **thin flexible RC whip antenna mounted behind the roof rails**.

### REQUIRED HUMAN PROMPT (After Building MX-5 & XV)
Once both launch cars are built and verified in `models-viewer.html`, **pause and explicitly ask the supervising human**:
> *"Both the Mazda MX-5 (ND) and Subaru XV are built and ready to view. Which additional cars would you like me to model next? (Please share model/generation, default + optional colours, and any fun RC mods!)"*

Keep the car builder registry data-driven so any new car can be added cleanly to `packages/shared/src/cars.ts` and `client/src/models/cars/`.

---

## Deliverable 2: All 24 Power-Up Models (+ Shared `?` Crate)

Build the shared floating **`?` Item Crate** (translucent-ish sunny golden/teal beveled cube with crisp canvas-textured `?` faces and gentle inner glow) **plus distinct, readable low-poly meshes for all 24 power-ups** defined in [`packages/shared/src/powerups.ts`](../../packages/shared/src/powerups.ts):

| # | `PowerUpId` | Category | Low-Poly Silhouette Idea |
|---:|---|---|---|
| 1 | `lipo_turbo` | Speed | Chunky rectangular LiPo battery pack with yellow XT60 plug & lightning decal |
| 2 | `triple_cell` | Speed | Trio of strapped glowing orange-gold battery cells |
| 3 | `nitro_canister` | Speed | Cyan pressurized cylinder with red valve & pressure gauge |
| 4 | `coil_spring` | Speed | Bright lime coiled shock spring compressed between anodized caps |
| 5 | `aero_wing` | Speed | Oversized chunky RC carbon/blue GT rear wing with endplates |
| 6 | `pinecone_cannon` | Offense | Layered faceted brown pinecone (stacked tilted scales) |
| 7 | `homing_duck` | Offense | Cheeky yellow rubber duck wearing mini red racing goggles |
| 8 | `pinecone_trio` | Offense | Cluster of 3 mini pinecones arranged in an orbit triangle |
| 9 | `park_boomerang` | Offense | Classic curved Aussie timber boomerang with painted stripes |
| 10 | `bottle_rocket` | Offense | Red & white striped fizzy rocket with angled cardboard fins |
| 11 | `swooping_magpie` | Offense | Iconic black-and-white Australian magpie mid-swoop (wings swept, sharp beak) |
| 12 | `mud_puddle` | Trap | Flat irregular glossy-brown puddle splat with chunky raised mud globs |
| 13 | `safety_cone` | Trap | Signal-orange traffic cone with white stripe & square charcoal base |
| 14 | `popup_sprinkler` | Trap | Lawn sprinkler nozzle head with crisp cyan water-arc fins |
| 15 | `gumnut_scatter` | Trap | Trio of faceted woody Australian gumnuts with spiky rims |
| 16 | `duck_parade` | Trap | Mini Belvoir Lake duckling (or trio formation) ready to waddle |
| 17 | `poly_shield` | Defense | Faceted low-poly icosphere bubble (semi-transparent cyan wireframe/edges) |
| 18 | `rc_magnet` | Defense | Classic chunky red horseshoe magnet with silver tips |
| 19 | `ghost_frequency` | Defense | Stylised glowing purple radio-wave icon / hooded ghost chip |
| 20 | `pit_wrench` | Defense | Oversized satin-silver open-end spanner wrench |
| 21 | `radio_jammer` | Chaos | Mini RC transmitter antenna tower emitting jagged pink static rings |
| 22 | `monster_wheels` | Chaos | Oversized knobby green-hub monster truck tire |
| 23 | `micro_shrink` | Chaos | Purple zapper ray prism / shrinking concentric rings |
| 24 | `tele_beacon` | Chaos | Teal glowing diamond waypoint pin hovering over a ring pad |

Where appropriate (`variant: "world"`), adjust orientation/scale so traps lie flat on the track and projectiles face `-Z`.

---

## Deliverable 3: Modular Belvoir Park Playground Prop Kit

Match [`style-reference.png`](../reference/style-reference.png) directly so `agent-map` can instance hundreds of these at low draw-call cost. The exact `PropId` union is defined in [`client/src/map/types.ts`](../../client/src/map/types.ts) (focused on **The Belvoir Park Playground & Immediate Surrounds** — AFL oval excluded):

- **Foliage & Nature:** `pine_tree`, `gum_tree`, `deciduous_tree`, `bush_cluster`, `flower_daisy`, `flower_marigold`, `grass_tuft`, `boulder_a`, `boulder_b`, `creek_boulder`, `climbing_boulder`, `stepping_stone`, `hollow_log`, `tree_stump`.
- **Playground Equipment (Stage 1 & Stage 2):** `climbing_tower` *(7.3 m Monolith tower)*, `twisted_slide` *(4 m spiral slide)*, `wave_slide`, `flying_fox_post`, `ninja_obstacle`, `swing_set`, `basket_swing`, `liberty_swing`, `carousel_wheelchair`, `spinner_donut`, `seesaw_spinner`, `spider_dome`, `pyramid_climber`, `boat_play_structure`, `outdoor_gym_station`, `leaf_canopy`, `shade_sail_tri`, `shade_sail_quad`.
- **Park Structures & Furnishings:** `fence_rail`, `safety_fence_low`, `boardwalk_post`, `park_bench`, `picnic_table`, `bbq_shelter`, `small_gazebo`, `toilet_block`, `drinking_fountain`, `waste_basket`, `bike_rack`, `woodfired_oven`, `parking_bollard`.
- **Race Dressing *(optional overlay)*:** `start_arch`, `boost_chevron`, `traffic_cone`.

### Plugging into `agent-map` (`PropProvider`)
Implement a `PropProvider` object matching [`client/src/map/types.ts`](../../client/src/map/types.ts) so `buildBelvoirParkMap({ propProvider })` swaps seamlessly from its inline low-poly placeholders to your kit:
```ts
export interface PropAsset {
  /** InstancedMesh-ready merged geometry (vertexColors recommended so each prop is 1 draw call). */
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

export interface PropProvider {
  getPropGeometry(propId: PropId): PropAsset | null;
  createPropMesh?(propId: PropId): THREE.Object3D | null;
}
```
Prefer returning a single vertex-colored merged `BufferGeometry` + matte `MeshStandardMaterial` per `PropId` so instanced props stay inside the 150 map draw-call budget.

---

## Deliverable 4: Standalone Showcase Viewer (`client/models-viewer.html`)

Build a clean interactive Vite entry page (`client/models-viewer.html`) so your human supervisor can visually inspect everything without waiting on the map or server:
- Tabs/sections: **Cars** (with live colour switcher Red/Blue & Orange/Yellow + wheel steer/spin & antenna wobble preview!), **24 Power-Ups** (turntable grid with labels & IDs), **Belvoir Park Props**.
- Displays **live triangle count** and **draw-call count** per asset, flagging anything over budget in red.
- Optional **Export `.glb`** button using Three.js `GLTFExporter`.
- Use the exact lighting/sky/fog recipe from [`STYLE_GUIDE.md`](../../STYLE_GUIDE.md) so colours match in-game.

---

## Verification Checklist
- [ ] Both cars face `-Z`, rest cleanly on `y = 0`, have named `wheel_fl/fr/rl/rr` and `antenna_pivot`, and stay ≤ 1,500 tris.
- [ ] All 24 `PowerUpId`s from `packages/shared/src/powerups.ts` return a unique, readable mesh ≤ 400 tris.
- [ ] Prop kit matches `style-reference.png` palette & silhouette charm; repeated props export `InstancedMesh`-ready geometry/material.
- [ ] Screenshot `models-viewer.html` (or verify visually) and **prompt the supervising human for extra cars to add**.
