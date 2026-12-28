# Street View Ground-Level Pass — Belvoir Park Playground

> **Audience:** Local macOS Antigravity session with Computer Use.  
> **Branch:** `feat/map`  
> **Location:** The Belvoir Park Playground, Sumsion Gardens, Huon St, Wodonga VIC 3690 (`-36.114776, 146.888567`)

## 1. Goal & Context

Aerial **9.5 cm/px Nearmap orthophoto** imagery plus **OpenStreetMap** vectors (`docs/map-data/belvoir-park-osm.json`) already locked the 1:1 footprints, boardwalk spans, roofs, canopies, softfall pads, paths, and equipment positions across the map.

What aerial imagery cannot reliably resolve is **elevation profile and surface craft**:
- Timber beam sections, post spacing, stair geometry, and rail/balustrade infill.
- Exact paint, stain, powder-coat, and rubber swirl colours (unshaded from midday sun/shadows).
- Slide chute profiles, entry hoods, curves, and support stanchions.
- Climbing holds, rope rigging, hanging obstacle sequences, and Liberty Swing fencing/mesh.
- Shade sail lean, mint leaf canopy rib/stem geometry, and internal picket/pool-style fences.

This pass walks ground-level **Google Maps Street View** and **pinned user photo spheres** around the park autonomously, compares against the live viewer, and applies targeted low-poly geometry/colour refinements.

---

## 2. Starting Coordinates & Reference Links

Both URLs below returned HTTP 200 and contain no tracking parameters:

1. **Google Maps (open in browser for Street View & photo spheres):**  
   `https://www.google.com/maps/@-36.114776,146.888567,18z`  
   - Center: `-36.114776, 146.888567` (Sumsion Gardens / Belvoir Park Playground, Wodonga VIC 3690).
2. **City of Wodonga Project Page (open in browser for official hero photos & completion notes):**  
   `https://www.wodonga.vic.gov.au/Our-Major-Projects/Completed-Projects/Belvoir-Park-playground`

---

## 3. Autonomous Computer Use Workflow

Run this end-to-end with zero manual user clicking:

1. **Open references in Chrome or Safari:**
   - Tab 1: Google Maps link above (`@-36.114776,146.888567,18z`).
   - Tab 2: City of Wodonga Belvoir Park Playground project page (grab visual cues on Stage 1 / Stage 2 finishes and recent upgrades).
2. **Walk Street View & photo spheres on Google Maps:**
   - Drop Pegman onto blue Street View lines along **Huon St** (east car park edge), the **lakeside promenade** (north edge), and any **internal footpath / park blue lines**.
   - Click **pinned user photo spheres** and place photos inside the playground pin ("Belvoir Park Playground") covering Stage 1 boardwalks/forts, Stage 2 Monolith tower & Ninja course, creek footbridge, twin flying foxes, and the south open playground.
   - Rotate slowly in each sphere to inspect vertical clearances, post anchors, paint/stain hues, and underside spaces (decks, stairs, under-deck tunnels).
3. **Capture reference frames locally only (do NOT commit):**
   - Save screenshots as needed under `docs/reference/street-view/` (e.g. `stage1-forts.png`, `stage2-monolith.png`, `ninja-foxes.png`, `creek-bridge.png`, `south-liberty.png`).
   - **Important:** `docs/reference/street-view/` is *not* in `.gitignore`. Keep captures strictly local (delete or leave unstaged before committing so third-party imagery never enters git history).
   - If you prefer, inspect live in the browser alongside `npm run dev:map` with zero saved images.
4. **Compare against the current 3D map viewer:**
   - Run `npm run dev:map` (opens `client/map-viewer.html`) and click through all 6 zone presets:
     - `Stage 2 Tower & Ninja` (`stage2`)
     - `Creek Bridge & Foxes` (`creek`)
     - `Stage 1 Boardwalks` (`stage1`)
     - `South & Spinners` (`south`)
     - `Celebration Garden` (`garden`)
     - `Huon Car Park` (`carpark`)
   - Note any mismatch in colour, height, silhouette, rail spacing, or missing ground-level element.
5. **Apply refinements** to the three target files listed in Section 5 while keeping `flatShading: true`, matte toy roughness (`0.85–0.92` for timber/foliage/ground), and total draw calls **≤ 150**.
6. **Re-verify & commit** using the commands in Section 6.

---

## 4. Ground-Level Verification Checklist

### Stage 1 Boardwalks & Forts
OSM refs: `way/1082448472`, `way/1559432842`, `way/1559432840`, `way/1559432841`, `way/1559432844`  
Code: `addRailSegment`, `addPlankedBoardwalk`, `addTimberStairs`, `addStraightSlide`, `addFootprintFort` in `client/src/map/playgroundStructures.ts`

- [ ] Handrail height, top cap width, and post spacing.
- [ ] Balustrade infill type (horizontal slats vs vertical pickets vs stainless wire mesh) and gap density.
- [ ] Support beam/stringer profile beneath elevated decking and leg spacing down to softfall/mulch.
- [ ] Under-deck play spaces (tunnels, convex mirrors, timber portals, chalk/sensory panels).
- [ ] Roof eaves overhang, ridge pitch, fascia trim, and exact cream/sage paint colours (`creamRoof`, `creamTrim`, `sageRoof`, `sageTrim`).
- [ ] Stair rise/run geometry, cheek boards, and handrail continuity.
- [ ] Slide material and colours (stainless steel vs moulded mint/orange/yellow plastic), chute sidewalls, and exit apron.

### Stage 1 Shade Sails, Leaf Canopies & Internal Fences
Code: `addLeafCanopy`, `addStage1ShadeSails` in `playgroundStructures.ts`; `buildFenceSegments` in `client/src/map/zones.ts`

- [ ] Exact post lean angles, footing collars, and turnbuckle/cable anchor heights on the 3 overlapping shade sails (`sailGreenW`, `sailTealNE`, `sailGreenSE`).
- [ ] Mint-green curved leaf canopy count (5), blade ribs/curvature, underside tone (`mintLeaf`, `mintLeafEdge`), and angled stem pole joints.
- [ ] Mosaic plaza tile pattern, border kerb, and dominant tile colours (`mosaicColors`).
- [ ] Internal picket / pool-style perimeter fence heights, rail colour, post caps, and self-closing gate widths/positions.

### Stage 2 Monolith Tower & Slides
Coords: `-91.5, -12.5`  
Code: `addStage2MonolithTower` in `client/src/map/playgroundStructures.ts`

- [ ] Vertical batten cladding spacing, width, gap darkness, and exact timber stain hue.
- [ ] Peep-hole / window cut-out shapes, framing trim, and height across the 3 internal decks.
- [ ] Slanted skillion roof cap colour, overhang, and underside finish.
- [ ] Enclosed tube slide colour (`mintTube` vs actual), seam flanges, angle/curve descending NW, and landing pad.
- [ ] 4 m twisted slide colour (`slideOrange` / `slideSilver` / `slideYellow`), entry hood/bar, curve descending SE, and exit stanchions.

### Stage 2 Ninja Warrior Course & Twin Flying Foxes
Code: `addNinjaWarriorCourse`, `addTwinFlyingFoxes` in `client/src/map/playgroundStructures.ts`

- [ ] Quin Steps angle, tread material, spacing, and side framing at west end.
- [ ] Lime-green vs charcoal truss frame colours (`limeSteel`, `charcoalSteel`), gussets, and portal spacing.
- [ ] Exact hanging obstacle sequence along the twin lanes (monkey bars, rings, ropes, swinging handles) and balance beam profile beneath.
- [ ] Start/finish timer bollard shape, button colour, and height.
- [ ] Twin flying fox A-frame tower construction (timber logs vs steel tubes), cross-bracing, launch platform/stairs, cable sag, and pommel seat vs harness/rope style.

### Stage 2 Spinners, Spider-Web Dome & Creek Bridge
Code: `addSpiderWebDome`, `addSpinnyDishAndSnakeSwing` in `playgroundStructures.ts`; `WOODEN_CREEK_BRIDGE` & `DRY_CREEK_PATH` in `zones.ts`

- [ ] Spider-web dome rib count/curvature, apex ring detail, and concentric rope ring colours/spacing.
- [ ] Tilted spinny dish rim height, angle, and wedge/swirl colours.
- [ ] Rope snake swing arch profile, base footings, and thick rope texture/colour.
- [ ] Wheelchair-accessible carousel handrails, flush ramp entry, and rubber swirl colours.
- [ ] Dry creek wooden footbridge deck plank orientation/gaps, balustrade style, kerb rails, abutments, and bank boulder sizing/colours.

### South Open Playground
Code: `addLibertySwingCompound`, `addSouthMultiBayClimber` in `playgroundStructures.ts`; `SOFTFALL_PADS` / `buildPlacedProps` in `zones.ts`

- [ ] Fenced Liberty Swing compound footprint, gate width/latch post, mesh/pool-fence style, and overhead shade sails.
- [ ] Multi-bay climbing frame bar layout, platform heights, rope nets, and surrounding stepping logs.
- [ ] Tilted donut spinner colour, height, and rim profile.
- [ ] Seesaw spinner beam colour, handles, seats, and bumper tyres/pads.
- [ ] Swing bay frame colour/A-frame angle, seat mix (flat, toddler, nest), and blue rubber pad shape/edges.

---

## 5. Target Files & Hard Constraints

Edit **only** these map modules unless a hard blocker forces otherwise:

- `client/src/map/playgroundStructures.ts` — hero geometry, colours (`COL`), timber profiles, slides, canopies, sails, Monolith, Ninja course, flying foxes, spinners, Liberty Swing, multi-bay climber.
- `client/src/map/propProvider.ts` — reusable instanced park props (benches, bins, bollards, stepping stones, rocks, fences, lights, outdoor gym equipment).
- `client/src/map/zones.ts` — softfall pad shapes/colours, boardwalk/bridge specs, internal fence segments, placed prop coordinates, and `HERO_COLLIDERS`.

**Constraints:**
- Keep `packages/shared/` **frozen** unless strictly necessary (do not alter physics/netcode constants during a visual pass).
- Keep total scene draw calls **≤ 150** (batch static geometry by material with `mergeGeometries` and repeat props with `THREE.InstancedMesh`).
- Preserve the `STYLE_GUIDE.md` north-star aesthetic: `flatShading: true`, `roughness: 0.85–0.92`, `metalness: 0.0–0.08`, solid palette/vertex colours (no photo textures, normal maps, or PBR stacks).
- Match any moved hero structure's footprint/collider in `HERO_COLLIDERS` (`zones.ts`) so physics stays aligned with visuals.

---

## 6. Verification & Commit Workflow

After applying changes:

```bash
npm run typecheck
npm run build:client
npm run dev:map
```

In the `map-viewer.html` tab:
1. Click `Top-Down` (confirm 1:1 Nearmap orthophoto alignment is unbroken).
2. Click every zone preset (`Stage 2 Tower & Ninja`, `Creek Bridge & Foxes`, `Stage 1 Boardwalks`, `South & Spinners`, `Celebration Garden`, `Huon Car Park`).
3. Run `Lap Cam` briefly to check sightlines, ground clipping, and z-fighting.
4. Confirm in the top-right telemetry box & DevTools console:
   - **0 console errors**
   - **Draw Calls ≤ 150** (`≤150 OK`)

Commit & push on branch `feat/map` with the `flipsticks` noreply author (never stage `docs/reference/street-view/`):

```bash
git config user.name "flipsticks"
git config user.email "20965125+flipsticks@users.noreply.github.com"
git status -sb
git add client/src/map/playgroundStructures.ts client/src/map/propProvider.ts client/src/map/zones.ts
git commit -m "map: refine Belvoir Park structures from Street View pass"
git push origin feat/map
```
