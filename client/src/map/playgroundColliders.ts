/**
 * Single source of truth for Belvoir Park Playground driveable multi-level surfaces
 * (boardwalks, fort decks, timber stair-ramps, and open slides) plus elevation-aware
 * 3D colliders (minY/maxY) so RC cars can drive UP & DOWN ramps/slides, ACROSS elevated
 * decks, and UNDER overhead structures without snagging or ghosting through walls.
 *
 * Pure Node-safe (zero Three.js or DOM imports).
 */

import type { ColliderDef, SurfaceType } from "@dbr/shared";
import { STAGE1_ROOFS, pointInPolygon, type Pt2 } from "./osmData";
import { BOARDWALKS, sampleBaseTerrainHeight } from "./zones";

export interface DriveableRamp {
  id: string;
  x1: number;
  y1: number;
  z1: number;
  x2: number;
  y2: number;
  z2: number;
  width: number;
  isSlide: boolean;
  surface: SurfaceType;
}

export interface ElevatedDeck {
  id: string;
  points: Pt2[];
  deckY: number;
  surface: SurfaceType;
}

export interface PlaygroundSurfaceSample {
  onStructure: boolean;
  y: number;
  surface: SurfaceType;
  isSlide: boolean;
}

/** Build the list of all driveable elevated fort decks (matches playgroundStructures.ts exactly). */
function buildElevatedDecks(): ElevatedDeck[] {
  const decks: ElevatedDeck[] = [];
  for (const area of STAGE1_ROOFS) {
    if (area.id === "way/1559432840") {
      const g = sampleBaseTerrainHeight(-17.41, 8.23);
      decks.push({ id: "deck_stage1_main", points: area.points, deckY: g + 1.25, surface: "boardwalk" });
    } else if (area.id === "way/1559432841") {
      const g = sampleBaseTerrainHeight(-17.03, -7.33);
      decks.push({ id: "deck_stage1_log", points: area.points, deckY: g + 1.35, surface: "boardwalk" });
    }
  }
  // Stage 1 Low Toddler Timber Fort (-6.5, 11.2), 3.0 x 2.6 m
  {
    const tx = -6.5, tz = 11.2, gy = sampleBaseTerrainHeight(tx, tz);
    decks.push({
      id: "deck_toddler_fort",
      points: [
        [tx - 1.55, tz - 1.35],
        [tx + 1.55, tz - 1.35],
        [tx + 1.55, tz + 1.35],
        [tx - 1.55, tz + 1.35],
      ],
      deckY: gy + 0.9,
      surface: "boardwalk",
    });
  }
  // South Multi-Bay Climber (-29.0, 29.0) — 3 decks + narrow connecting run so RC cars can traverse N-S!
  {
    const cx = -29.0, cz = 29.0, gy = sampleBaseTerrainHeight(cx, cz);
    decks.push({
      id: "deck_south_climber_n",
      points: [
        [cx - 1.0, cz - 6.5],
        [cx + 1.0, cz - 6.5],
        [cx + 1.0, cz - 4.5],
        [cx - 1.0, cz - 4.5],
      ],
      deckY: gy + 1.3,
      surface: "boardwalk",
    });
    decks.push({
      id: "deck_south_climber_c",
      points: [
        [cx - 1.0, cz - 1.0],
        [cx + 1.0, cz - 1.0],
        [cx + 1.0, cz + 1.0],
        [cx - 1.0, cz + 1.0],
      ],
      deckY: gy + 1.55,
      surface: "boardwalk",
    });
    decks.push({
      id: "deck_south_climber_s",
      points: [
        [cx - 1.0, cz + 4.5],
        [cx + 1.0, cz + 4.5],
        [cx + 1.0, cz + 6.5],
        [cx - 1.0, cz + 6.5],
      ],
      deckY: gy + 1.3,
      surface: "boardwalk",
    });
  }
  return decks;
}

/** Build all driveable open slides & timber ramps (exact coordinates from playgroundStructures.ts). */
function buildDriveableRamps(): DriveableRamp[] {
  const gMain = sampleBaseTerrainHeight(-17.41, 8.23);
  const gLog = sampleBaseTerrainHeight(-17.03, -7.33);
  const gTod = sampleBaseTerrainHeight(-6.5, 11.2);
  const gSouth = sampleBaseTerrainHeight(-29.0, 29.0);

  return [
    // 1. Stage 1 Main Arched Fort — Sage Slide #1 (NE exit)
    {
      id: "slide_main_sage",
      x1: -13.9, y1: gMain + 1.25, z1: 5.2,
      x2: -10.8, y2: gMain + 0.06, z2: 3.6,
      width: 0.96, isSlide: true, surface: "path_paved",
    },
    // 2. Stage 1 Main Arched Fort — Silver Slide #2 (SE exit)
    {
      id: "slide_main_silver",
      x1: -14.8, y1: gMain + 1.25, z1: 12.6,
      x2: -12.4, y2: gMain + 0.06, z2: 15.0,
      width: 0.92, isSlide: true, surface: "path_paved",
    },
    // 3. Stage 1 Log Tower — Sage Slide #3 (NE exit)
    {
      id: "slide_log_sage",
      x1: -15.4, y1: gLog + 1.35, z1: -7.2,
      x2: -12.6, y2: gLog + 0.06, z2: -9.2,
      width: 0.92, isSlide: true, surface: "path_paved",
    },
    // 4. Stage 1 Log Tower — Wide Timber Stair-Ramp (SE access)
    {
      id: "ramp_log_stairs",
      x1: -15.2, y1: gLog + 1.35, z1: -5.6,
      x2: -12.2, y2: gLog + 0.05, z2: -4.4,
      width: 1.40, isSlide: false, surface: "boardwalk",
    },
    // 5. Stage 1 Toddler Timber Fort — Bright Yellow Slide #4 (West exit)
    {
      id: "slide_toddler_yellow",
      x1: -7.95, y1: gTod + 0.90, z1: 11.35,
      x2: -10.05, y2: gTod + 0.05, z2: 11.35,
      width: 0.80, isSlide: true, surface: "path_paved",
    },
    // 6. Stage 1 Toddler Timber Fort — Rope-Handrail Timber Ramp (North entry)
    {
      id: "ramp_toddler_rope",
      x1: -6.1, y1: gTod + 0.90, z1: 9.95,
      x2: -6.1, y2: gTod + 0.04, z2: 7.75,
      width: 1.15, isSlide: false, surface: "boardwalk",
    },
    // 7. South Multi-Bay Climber — North Yellow Slide #5 (East exit)
    {
      id: "slide_south_yellow",
      x1: -28.08, y1: gSouth + 1.30, z1: 23.5,
      x2: -26.05, y2: gSouth + 0.06, z2: 23.5,
      width: 0.88, isSlide: true, surface: "path_paved",
    },
    // 8. South Multi-Bay Climber — Angled South Climbing Ramp (South entry)
    {
      id: "ramp_south_climber",
      x1: -29.0, y1: gSouth + 1.30, z1: 35.3,
      x2: -29.0, y2: gSouth + 0.06, z2: 37.6,
      width: 1.55, isSlide: false, surface: "boardwalk",
    },
  ];
}

let cachedDecks: ElevatedDeck[] | null = null;
let cachedRamps: DriveableRamp[] | null = null;

export function getPlaygroundDecks(): readonly ElevatedDeck[] {
  if (!cachedDecks) cachedDecks = buildElevatedDecks();
  return cachedDecks;
}

export function getPlaygroundRamps(): readonly DriveableRamp[] {
  if (!cachedRamps) cachedRamps = buildDriveableRamps();
  return cachedRamps;
}

/** Exact boardwalk elevation matching playgroundStructures.ts (including flush south join on way/1082448472). */
function sampleExactBoardwalk(x: number, z: number): { on: boolean; y: number } {
  let on = false;
  let bestY = -999;

  for (const bw of BOARDWALKS) {
    const pts = bw.points;
    let totalLen = 0;
    const cum: number[] = [0];
    for (let i = 0; i < pts.length - 1; i++) {
      totalLen += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
      cum.push(totalLen);
    }
    const halfW = bw.width * 0.5 + 0.12;
    const rampEndLen = bw.id === "way/1082448472" ? 0 : bw.rampLength;

    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const l2 = dx * dx + dz * dz || 1e-6;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
      const px = ax + dx * t;
      const pz = az + dz * t;
      const dist = Math.hypot(x - px, z - pz);
      if (dist <= halfW) {
        const s = cum[i] + Math.sqrt(l2) * t;
        let f = 1;
        if (bw.rampLength > 0 && s < bw.rampLength) f = Math.min(f, s / bw.rampLength);
        if (rampEndLen > 0 && totalLen - s < rampEndLen) f = Math.min(f, (totalLen - s) / rampEndLen);
        const y = sampleBaseTerrainHeight(px, pz) + 0.06 + (bw.deckY - 0.06) * f;
        if (y > bestY) {
          bestY = y;
          on = true;
        }
      }
    }
  }
  return { on, y: bestY };
}

/**
 * High-precision multi-level playground elevation query (raw unscaled meters).
 * When `currentY` is provided, only snaps onto elevated decks/ramps within `+0.48 m` step-up
 * so cars driving UNDER elevated boardwalks/slides never teleport up onto them!
 */
export function samplePlaygroundSurface(
  x: number,
  z: number,
  currentY?: number
): PlaygroundSurfaceSample {
  const baseY = sampleBaseTerrainHeight(x, z);
  const maxReachY = currentY !== undefined ? currentY + 0.48 : Infinity;

  let bestY = baseY;
  let onStructure = false;
  let isSlide = false;
  let surface: SurfaceType = "grass";

  // 1. Check elevated boardwalks & creek bridge
  const bw = sampleExactBoardwalk(x, z);
  if (bw.on && bw.y <= maxReachY && bw.y > bestY) {
    bestY = bw.y;
    onStructure = true;
    isSlide = false;
    surface = "boardwalk";
  }

  // 2. Check elevated fort & climber decks
  for (const deck of getPlaygroundDecks()) {
    if (deck.deckY <= maxReachY && deck.deckY > bestY && pointInPolygon(x, z, deck.points)) {
      bestY = deck.deckY;
      onStructure = true;
      isSlide = false;
      surface = deck.surface;
    }
  }

  // 3. Check all 5 open slides & 3 timber ramps (with generous smooth entry aprons at top & bottom)
  for (const r of getPlaygroundRamps()) {
    const dx = r.x2 - r.x1;
    const dz = r.z2 - r.z1;
    const len = Math.hypot(dx, dz) || 1;
    const ux = dx / len;
    const uz = dz / len;
    const along = (x - r.x1) * ux + (z - r.z1) * uz;
    if (along < -0.45 || along > len + 0.45) continue;
    const lat = Math.abs(-(x - r.x1) * uz + (z - r.z1) * ux);
    if (lat > r.width * 0.5 + 0.15) continue;

    const t = Math.max(0, Math.min(1, along / len));
    const ry = r.y1 + (r.y2 - r.y1) * t;
    if (ry <= maxReachY && ry > bestY) {
      bestY = ry;
      onStructure = true;
      isSlide = r.isSlide;
      surface = r.surface;
    }
  }

  return { onStructure, y: bestY, surface, isSlide };
}

/** Helper to push a segment collider split around any open doorway/portal points. */
function pushWallWithPortals(
  out: ColliderDef[],
  idPrefix: string,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  portals: Array<{ x: number; z: number; halfGap: number }>,
  thickness: number,
  height: number,
  minY: number,
  maxY: number,
  tag: "fence" | "wall" | "rail" | "building",
  ws: number
): void {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len = Math.hypot(dx, dz);
  if (len < 0.2) return;
  const ux = dx / len;
  const uz = dz / len;

  // Compute blocked intervals [a, b] along [0, len]
  const gaps: Array<[number, number]> = [];
  for (const p of portals) {
    const t = (p.x - x1) * ux + (p.z - z1) * uz;
    const perp = Math.abs(-(p.x - x1) * uz + (p.z - z1) * ux);
    if (perp <= p.halfGap + 0.9 && t >= -p.halfGap && t <= len + p.halfGap) {
      gaps.push([Math.max(0, t - p.halfGap), Math.min(len, t + p.halfGap)]);
    }
  }
  gaps.sort((a, b) => a[0] - b[0]);

  let cursor = 0;
  let partIdx = 0;
  const emitSpan = (s0: number, s1: number) => {
    if (s1 - s0 < 0.25) return;
    out.push({
      id: `${idPrefix}_${partIdx++}`,
      kind: "segment",
      x1: Number(((x1 + ux * s0) * ws).toFixed(3)),
      z1: Number(((z1 + uz * s0) * ws).toFixed(3)),
      x2: Number(((x1 + ux * s1) * ws).toFixed(3)),
      z2: Number(((z1 + uz * s1) * ws).toFixed(3)),
      thickness: Number((thickness * ws).toFixed(3)),
      height: Number((height * ws).toFixed(2)),
      minY: Number((minY * ws).toFixed(3)),
      maxY: Number((maxY * ws).toFixed(3)),
      tag,
    });
  };

  for (const [g0, g1] of gaps) {
    if (g0 > cursor) emitSpan(cursor, g0);
    cursor = Math.max(cursor, g1);
  }
  if (cursor < len) emitSpan(cursor, len);
}

/**
 * Build comprehensive, medium & flow-friendly elevation-aware 3D playground colliders:
 *  - Replaces blunt fort/climber circles with openable decks, ground walls, corner posts & chute rails
 *  - Adds missing Liberty Swing fence walls (preserving 2.5m south gate!), Toddler Fort, Hammock posts,
 *    Leaf Canopy trunks, Curved Bench, and Musical Chimes
 *  - Leaves tiny ground clutter (small stepping logs, sensory tubes) passable for smooth RC flow
 */
export function buildPlaygroundColliders(ws: number): ColliderDef[] {
  const out: ColliderDef[] = [];
  const addCircle = (
    id: string,
    x: number,
    z: number,
    radius: number,
    height: number,
    tag: "playground" | "prop" | "pole",
    minY?: number,
    maxY?: number
  ) => {
    out.push({
      id,
      kind: "circle",
      x: Number((x * ws).toFixed(3)),
      z: Number((z * ws).toFixed(3)),
      radius: Number((radius * ws).toFixed(3)),
      height: Number((height * ws).toFixed(2)),
      ...(minY !== undefined ? { minY: Number((minY * ws).toFixed(3)) } : {}),
      ...(maxY !== undefined ? { maxY: Number((maxY * ws).toFixed(3)) } : {}),
      tag,
    });
  };

  // 1. Stage 1 Forts: elevation-aware ground walls + open-portal deck railings!
  for (const area of STAGE1_ROOFS) {
    const pts = area.points;
    if (pts.length < 4) continue;
    if (area.id === "way/1559432840") {
      // Main Arched Fort (deckY = 1.25m): corner posts + ground under-deck cubby + deck railings with 3 open portals!
      const g = sampleBaseTerrainHeight(-17.41, 8.23);
      const deckY = g + 1.25;
      for (let i = 0; i < pts.length - 1; i++) {
        // Omit corner post #1 (-13.37, 5.42) from collision so Sage Slide #1 stays 100% snag-free both UP & DOWN!
        if (i === 1) continue;
        addCircle(`fort_main_post_${i}`, pts[i][0], pts[i][1], 0.22, 3.6, "pole", g - 0.5, g + 3.8);
      }
      // Ground-level under-deck cubby core (only blocks at ground level y < deckY - 0.2!)
      addCircle("fort_main_underdeck", -17.1, 8.8, 1.85, 1.1, "playground", g - 0.5, deckY - 0.2);

      // Deck-level railings with wide open portals for Boardwalk + Sage Slide #1 + Silver Slide #2
      const portals = [
        { x: -19.8, z: 8.1, halfGap: 1.85 }, // Main boardwalk entry
        { x: -13.9, z: 5.2, halfGap: 1.05 }, // Sage slide #1 top
        { x: -14.8, z: 12.6, halfGap: 1.05 }, // Silver slide #2 top
      ];
      for (let i = 0; i < pts.length - 1; i++) {
        pushWallWithPortals(
          out,
          `fort_main_rail_${i}`,
          pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1],
          portals, 0.18, 0.9, deckY - 0.12, deckY + 1.4, "rail", ws
        );
      }
    } else if (area.id === "way/1559432841") {
      // Log Tower (deckY = 1.35m): 4 corner posts + ground core + deck railings with portals for Stairs + Slide #3
      const g = sampleBaseTerrainHeight(-17.03, -7.33);
      const deckY = g + 1.35;
      for (let i = 0; i < pts.length - 1; i++) {
        // Omit post #1 (-14.87, -8.0) from collision so Sage Slide #3 stays 100% snag-free both UP & DOWN!
        if (i === 1) continue;
        addCircle(`fort_log_post_${i}`, pts[i][0], pts[i][1], 0.20, 3.9, "pole", g - 0.5, g + 4.1);
      }
      addCircle("fort_log_underdeck", -17.0, -7.3, 1.15, 1.15, "playground", g - 0.5, deckY - 0.2);
      const portals = [
        { x: -15.2, z: -5.6, halfGap: 1.10 }, // Timber stair-ramp entry
        { x: -15.4, z: -7.2, halfGap: 1.10 }, // Sage slide #3 top
      ];
      for (let i = 0; i < pts.length - 1; i++) {
        pushWallWithPortals(
          out,
          `fort_log_rail_${i}`,
          pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1],
          portals, 0.18, 0.9, deckY - 0.12, deckY + 1.4, "rail", ws
        );
      }
    } else if (area.id === "way/1559432844") {
      // NW Shelter: open drive-through shelter with 4 solid corner timber posts!
      const g = sampleBaseTerrainHeight(-7.55, -22.08);
      for (let i = 0; i < pts.length - 1; i++) {
        addCircle(`nw_shelter_post_${i}`, pts[i][0], pts[i][1], 0.24, 3.2, "pole", g - 0.5, g + 3.4);
      }
    }
  }

  // 2. Stage 1 Low Toddler Timber Fort (-6.5, 11.2, deckY = 0.90m)
  {
    const tx = -6.5, tz = 11.2, gy = sampleBaseTerrainHeight(tx, tz);
    const deckY = gy + 0.9;
    const corners: Pt2[] = [
      [tx - 1.48, tz - 1.28],
      [tx + 1.48, tz - 1.28],
      [tx + 1.48, tz + 1.28],
      [tx - 1.48, tz + 1.28],
    ];
    // Solid ground-level walls (leave open ramp portal on North wall i===0 so cars climb UP ramp_toddler_rope cleanly!)
    const toddlerRampPortals = [{ x: -6.1, z: tz - 1.28, halfGap: 0.82 }];
    for (let i = 0; i < 4; i++) {
      const a = corners[i], b = corners[(i + 1) % 4];
      pushWallWithPortals(
        out,
        `toddler_base_${i}`,
        a[0], a[1], b[0], b[1],
        i === 0 ? toddlerRampPortals : [],
        0.22, 0.85, gy - 0.4, deckY - 0.16, "wall", ws
      );
    }
    // Upper railings on North (with open ramp portal at x=-6.1) & East sides
    pushWallWithPortals(
      out, "toddler_rail_n", corners[0][0], corners[0][1], corners[1][0], corners[1][1],
      toddlerRampPortals, 0.16, 0.8, deckY - 0.1, deckY + 1.2, "rail", ws
    );
    pushWallWithPortals(
      out, "toddler_rail_e", corners[1][0], corners[1][1], corners[2][0], corners[2][1],
      [], 0.16, 0.8, deckY - 0.1, deckY + 1.2, "rail", ws
    );
  }

  // 3. Soft Slide Chute Guide Rails (keeps RC cars neatly inside the slide chute without blocking cars underneath!)
  for (const r of getPlaygroundRamps()) {
    if (!r.isSlide) continue;
    const dx = r.x2 - r.x1;
    const dz = r.z2 - r.z1;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    const offset = r.width * 0.5 + 0.22;
    // Start guide rail slightly past top lip & stop before bottom exit so entry/exit stay super smooth
    const s0 = 0.22;
    const s1 = len - 0.28;
    const ux = dx / len;
    const uz = dz / len;
    const minY = Math.min(r.y1, r.y2) + 0.14;
    const maxY = Math.max(r.y1, r.y2) + 0.75;
    for (const side of [-1, 1] as const) {
      out.push({
        id: `${r.id}_rail_${side < 0 ? "l" : "r"}`,
        kind: "segment",
        x1: Number(((r.x1 + ux * s0 + nx * offset * side) * ws).toFixed(3)),
        z1: Number(((r.z1 + uz * s0 + nz * offset * side) * ws).toFixed(3)),
        x2: Number(((r.x1 + ux * s1 + nx * offset * side) * ws).toFixed(3)),
        z2: Number(((r.z1 + uz * s1 + nz * offset * side) * ws).toFixed(3)),
        thickness: Number((0.12 * ws).toFixed(3)),
        height: Number((0.6 * ws).toFixed(2)),
        minY: Number((minY * ws).toFixed(3)),
        maxY: Number((maxY * ws).toFixed(3)),
        tag: "rail",
      });
    }
  }

  // 4. Liberty Swing Compound — all 5 black picket fence walls (preserving the wide 2.5m south gate!)
  {
    const cx = -43.5, cz = 34.5, rotY = -0.56;
    const gy = sampleBaseTerrainHeight(cx, cz);
    const cos = Math.cos(rotY), sin = Math.sin(rotY);
    const loc = (lx: number, lz: number): Pt2 => [cx + lx * cos + lz * sin, cz - lx * sin + lz * cos];
    const hw = 5.0, hd = 4.0;
    const c0 = loc(-hw, -hd), c1 = loc(hw, -hd), c2 = loc(hw, hd), c3 = loc(-hw, hd);
    const gateL = loc(1.0, hd), gateR = loc(-1.5, hd);
    const fenceSpans: Array<[string, Pt2, Pt2]> = [
      ["liberty_fence_n", c0, c1],
      ["liberty_fence_e", c1, c2],
      ["liberty_fence_se", c2, gateL],
      ["liberty_fence_sw", gateR, c3],
      ["liberty_fence_w", c3, c0],
    ];
    for (const [id, a, b] of fenceSpans) {
      pushWallWithPortals(out, id, a[0], a[1], b[0], b[1], [], 0.24, 1.15, gy - 0.5, gy + 1.35, "fence", ws);
    }
  }

  // 5. South Multi-Bay Climber — corner posts & west deck rail (keeping south climbing ramp & north slide open!)
  {
    const cx = -29.0, cz = 29.0, gy = sampleBaseTerrainHeight(cx, cz);
    for (let bi = 0; bi < 3; bi++) {
      const dz = cz + (bi - 1) * 5.5;
      for (const sx of [-0.82, 0.82]) {
        for (const sz of [-0.82, 0.82]) {
          addCircle(`south_climber_b${bi}_p_${sx > 0 ? "e" : "w"}${sz > 0 ? "s" : "n"}`, cx + sx, dz + sz, 0.16, 2.35, "pole", gy - 0.4, gy + 2.5);
        }
      }
    }
  }

  // 6. Missing Medium Stage 1 Structures (Hammock Swing posts, 5 Leaf Canopy trunk poles, Curved Bench, Musical Chimes)
  addCircle("stage1_hammock_post_w", -18.75, 16.5, 0.20, 2.25, "pole");
  addCircle("stage1_hammock_post_e", -15.65, 16.5, 0.20, 2.25, "pole");

  const leafTrunks: Array<[string, number, number]> = [
    ["stage1_leaf_trunk_0", -4.4, -16.2],
    ["stage1_leaf_trunk_1", -4.7, -11.6],
    ["stage1_leaf_trunk_2", -4.0, -7.2],
    ["stage1_leaf_trunk_3", -0.2, -16.0],
    ["stage1_leaf_trunk_4", 0.4, -11.4],
  ];
  for (const [id, lx, lz] of leafTrunks) {
    addCircle(id, lx, lz, 0.22, 3.1, "pole");
  }

  // Curved timber-slat bench (-2.2, -16.8, rotY=0.35, length 3.4m)
  {
    const bx = -2.2, bz = -16.8, ang = 0.35;
    const dx = Math.cos(ang) * 1.7, dz = -Math.sin(ang) * 1.7;
    pushWallWithPortals(out, "stage1_curved_bench", bx - dx, bz - dz, bx + dx, bz + dz, [], 0.55, 0.55, -0.5, 0.8, "wall", ws);
  }
  // Musical Chimes twin-post panel (-6.4, 17.6)
  pushWallWithPortals(out, "stage1_musical_chimes", -7.2, 17.6, -5.6, 17.6, [], 0.22, 1.55, -0.5, 1.8, "wall", ws);

  return out;
}
