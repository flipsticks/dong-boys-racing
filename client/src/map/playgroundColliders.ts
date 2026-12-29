/**
 * Single source of truth for Belvoir Park Playground driveable multi-level surfaces
 * (boardwalks, fort decks, timber stair-ramps, and open slides) plus elevation-aware
 * 3D colliders (minY/maxY) so RC cars can drive UP & DOWN ramps/slides, ACROSS elevated
 * decks, and UNDER overhead structures without snagging or ghosting through walls.
 *
 * Pure Node-safe (zero Three.js or DOM imports).
 */

import type { ColliderDef, SurfaceType } from "@dbr/shared";
import { pointInPolygon, type Pt2 } from "./osmData";
import { computeStage1TopologyCoords } from "./validateStage1Geometry";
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

/** Build the list of all driveable elevated fort decks (matches playgroundStructures.ts 1-to-1 via shared Stage 1 topology). */
function buildElevatedDecks(): ElevatedDeck[] {
  const c = computeStage1TopologyCoords();
  const decks: ElevatedDeck[] = [
    // Stage 1 Main Arched Fort (`way/1559432840`, deckY = g + 1.55)
    { id: "deck_stage1_main", points: c.mainFort.ring, deckY: c.mainFort.deckY, surface: "boardwalk" },
    // Stage 1 4-Log Tower (`way/1559432841`, deckY = g + 1.50)
    { id: "deck_stage1_log", points: c.logTower.ring, deckY: c.logTower.deckY, surface: "boardwalk" },
    // Stage 1 4-Log Tower Integrated Flush East Balcony (deckY = g + 1.50, zero gap!)
    { id: "deck_stage1_log_balcony", points: c.logEastBalcony.polygon, deckY: c.logEastBalcony.deckY, surface: "boardwalk" },
    // Stage 1 Low Square Weathered Timber Deck Pad at foot of east steps (deckY = g + 0.16)
    { id: "deck_stage1_log_low_pad", points: c.logLowTimberPad.polygon, deckY: c.logLowTimberPad.deckY, surface: "boardwalk" },
    // Stage 1 Low Timber Toddler Fort + Bench (`(-4.25, -1.70)`, deckY = g + 0.86)
    { id: "deck_toddler_fort", points: c.toddlerFort.polygon, deckY: c.toddlerFort.deckY, surface: "boardwalk" },
  ];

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

/** Build all driveable open slides & timber ramps (exact 1-to-1 coordinates from shared Stage 1 topology). */
function buildDriveableRamps(): DriveableRamp[] {
  const c = computeStage1TopologyCoords();
  const gSouth = sampleBaseTerrainHeight(-29.0, 29.0);

  return [
    // 1. Stage 1 Main Arched Fort — Pale-Sage Cream Slide (North/NE exit)
    {
      id: "slide_main_cream",
      x1: c.mainFort.creamSlideStart.x,
      y1: c.mainFort.creamSlideStart.y,
      z1: c.mainFort.creamSlideStart.z,
      x2: c.mainFort.creamSlideEnd.x,
      y2: c.mainFort.creamSlideEnd.y,
      z2: c.mainFort.creamSlideEnd.z,
      width: 0.88,
      isSlide: true,
      surface: "path_paved",
    },
    // 2. Stage 1 Main Arched Fort — Internal Black Steel-Framed Stairs
    {
      id: "ramp_main_internal_stairs",
      x1: c.mainFort.internalStairTop.x,
      y1: c.mainFort.internalStairTop.y,
      z1: c.mainFort.internalStairTop.z,
      x2: c.mainFort.internalStairBot.x,
      y2: c.mainFort.internalStairBot.y,
      z2: c.mainFort.internalStairBot.z,
      width: 1.12,
      isSlide: false,
      surface: "boardwalk",
    },
    // 3. Stage 1 4-Log Tower — SE-facing Double-Wave Dark Forest-Green Slide
    {
      id: "slide_log_sage",
      x1: c.logTower.slideStart.x,
      y1: c.logTower.slideStart.y,
      z1: c.logTower.slideStart.z,
      x2: c.logTower.slideEnd.x,
      y2: c.logTower.slideEnd.y,
      z2: c.logTower.slideEnd.z,
      width: 1.85,
      isSlide: true,
      surface: "path_paved",
    },
    // 4. Stage 1 4-Log Tower — Sloped East Timber Walkway (balcony -> mid-landing)
    {
      id: "ramp_log_stairs",
      x1: c.logEastStairs.centerTop.x,
      y1: c.logEastStairs.centerTop.y,
      z1: c.logEastStairs.centerTop.z,
      x2: c.logEastStairs.centerMid.x,
      y2: c.logEastStairs.centerMid.y,
      z2: c.logEastStairs.centerMid.z,
      width: c.logEastStairs.width,
      isSlide: false,
      surface: "boardwalk",
    },
    // 5. Stage 1 4-Log Tower — 4 Solid East Timber Steps (mid-landing -> low timber deck pad)
    {
      id: "ramp_log_steps",
      x1: c.logEastStairs.centerMid.x,
      y1: c.logEastStairs.centerMid.y,
      z1: c.logEastStairs.centerMid.z,
      x2: c.logEastStairs.centerBot.x,
      y2: c.logEastStairs.centerBot.y,
      z2: c.logEastStairs.centerBot.z,
      width: c.logEastStairs.width,
      isSlide: false,
      surface: "boardwalk",
    },
    // 6. Stage 1 Toddler Timber Fort — Bright Yellow Curved Slide (West exit)
    {
      id: "slide_toddler_yellow",
      x1: c.toddlerFort.slideStart.x,
      y1: c.toddlerFort.slideStart.y,
      z1: c.toddlerFort.slideStart.z,
      x2: c.toddlerFort.slideEnd.x,
      y2: c.toddlerFort.slideEnd.y,
      z2: c.toddlerFort.slideEnd.z,
      width: 0.65,
      isSlide: true,
      surface: "path_paved",
    },
    // 7. Stage 1 Toddler Timber Fort — East Timber Access Steps
    {
      id: "ramp_toddler_steps",
      x1: c.toddlerFort.center[0] + c.toddlerFort.halfW,
      y1: c.toddlerFort.deckY,
      z1: c.toddlerFort.center[1] + 0.34,
      x2: c.toddlerFort.center[0] + c.toddlerFort.halfW + 0.72,
      y2: c.toddlerFort.baseG + 0.04,
      z2: c.toddlerFort.center[1] + 0.34,
      width: 0.88,
      isSlide: false,
      surface: "boardwalk",
    },
    // 8. South Multi-Bay Climber — North Yellow Slide #5 (East exit)
    {
      id: "slide_south_yellow",
      x1: -28.08, y1: gSouth + 1.30, z1: 23.5,
      x2: -26.05, y2: gSouth + 0.06, z2: 23.5,
      width: 0.88, isSlide: true, surface: "path_paved",
    },
    // 9. South Multi-Bay Climber — Angled South Climbing Ramp (South entry)
    {
      id: "ramp_south_climber",
      x1: -29.0, y1: gSouth + 1.30, z1: 35.3,
      x2: -29.0, y2: gSouth + 0.06, z2: 37.6,
      width: 1.55, isSlide: false, surface: "boardwalk",
    },
  ];
}

interface Aabb2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface PrecomputedBoardwalk extends Aabb2D {
  id: string;
  points: Pt2[];
  segDx: Float64Array;
  segDz: Float64Array;
  segLen: Float64Array;
  segLenSq: Float64Array;
  cumLen: Float64Array;
  totalLen: number;
  halfWSq: number;
  deckY: number;
  rampStartLen: number;
  rampEndLen: number;
}

interface PrecomputedDeck extends Aabb2D {
  deck: ElevatedDeck;
}

interface PrecomputedRamp extends Aabb2D {
  ramp: DriveableRamp;
  len: number;
  ux: number;
  uz: number;
  halfWPad: number;
}

const PRECOMPUTED_DECKS_LIST: ElevatedDeck[] = buildElevatedDecks();
const PRECOMPUTED_RAMPS_LIST: DriveableRamp[] = buildDriveableRamps();

const PRECOMPUTED_BOARDWALKS: PrecomputedBoardwalk[] = [];
const PRECOMPUTED_DECKS: PrecomputedDeck[] = [];
const PRECOMPUTED_RAMPS: PrecomputedRamp[] = [];
const PLAYGROUND_AABB: Aabb2D = {
  minX: Infinity,
  maxX: -Infinity,
  minZ: Infinity,
  maxZ: -Infinity,
};

function expandBounds(target: Aabb2D, minX: number, maxX: number, minZ: number, maxZ: number): void {
  if (minX < target.minX) target.minX = minX;
  if (maxX > target.maxX) target.maxX = maxX;
  if (minZ < target.minZ) target.minZ = minZ;
  if (maxZ > target.maxZ) target.maxZ = maxZ;
}

// Precompute all boardwalk segment lengths, cumulative arrays, and AABBs once at module init!
for (const bw of BOARDWALKS) {
  const pts = bw.points;
  const segCount = Math.max(0, pts.length - 1);
  const segDx = new Float64Array(segCount);
  const segDz = new Float64Array(segCount);
  const segLen = new Float64Array(segCount);
  const segLenSq = new Float64Array(segCount);
  const cumLen = new Float64Array(segCount + 1);
  const halfW = bw.width * 0.5 + 0.12;
  let totalLen = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < pts.length; i++) {
    const px = pts[i][0];
    const pz = pts[i][1];
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (pz < minZ) minZ = pz;
    if (pz > maxZ) maxZ = pz;
  }
  for (let i = 0; i < segCount; i++) {
    const dx = pts[i + 1][0] - pts[i][0];
    const dz = pts[i + 1][1] - pts[i][1];
    const l2 = dx * dx + dz * dz;
    const l = Math.sqrt(l2);
    segDx[i] = dx;
    segDz[i] = dz;
    segLen[i] = l;
    segLenSq[i] = l2 || 1e-6;
    totalLen += l;
    cumLen[i + 1] = totalLen;
  }

  minX -= halfW;
  maxX += halfW;
  minZ -= halfW;
  maxZ += halfW;

  const rampStartLen = bw.id === "way/1559432849" ? 0 : bw.rampLength;
  const rampEndLen = bw.id === "way/1082448472" || bw.id === "way/1559432849" ? 0 : bw.rampLength;

  PRECOMPUTED_BOARDWALKS.push({
    id: bw.id,
    points: pts,
    segDx,
    segDz,
    segLen,
    segLenSq,
    cumLen,
    totalLen,
    halfWSq: halfW * halfW,
    deckY: bw.deckY,
    rampStartLen,
    rampEndLen,
    minX,
    maxX,
    minZ,
    maxZ,
  });
  expandBounds(PLAYGROUND_AABB, minX, maxX, minZ, maxZ);
}

for (const deck of PRECOMPUTED_DECKS_LIST) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < deck.points.length; i++) {
    const px = deck.points[i][0];
    const pz = deck.points[i][1];
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (pz < minZ) minZ = pz;
    if (pz > maxZ) maxZ = pz;
  }
  PRECOMPUTED_DECKS.push({ deck, minX, maxX, minZ, maxZ });
  expandBounds(PLAYGROUND_AABB, minX, maxX, minZ, maxZ);
}

for (const ramp of PRECOMPUTED_RAMPS_LIST) {
  const dx = ramp.x2 - ramp.x1;
  const dz = ramp.z2 - ramp.z1;
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len;
  const uz = dz / len;
  const halfWPad = ramp.width * 0.5 + 0.15;
  const pad = halfWPad + 0.5;
  const minX = Math.min(ramp.x1, ramp.x2) - pad;
  const maxX = Math.max(ramp.x1, ramp.x2) + pad;
  const minZ = Math.min(ramp.z1, ramp.z2) - pad;
  const maxZ = Math.max(ramp.z1, ramp.z2) + pad;
  PRECOMPUTED_RAMPS.push({ ramp, len, ux, uz, halfWPad, minX, maxX, minZ, maxZ });
  expandBounds(PLAYGROUND_AABB, minX, maxX, minZ, maxZ);
}

export function getPlaygroundDecks(): readonly ElevatedDeck[] {
  return PRECOMPUTED_DECKS_LIST;
}

export function getPlaygroundRamps(): readonly DriveableRamp[] {
  return PRECOMPUTED_RAMPS_LIST;
}

/**
 * Exact boardwalk elevation matching playgroundStructures.ts (including flush bridge on way/1559432849
 * at 1.48 m and flush south join on way/1082448472). Zero allocations per call!
 */
function sampleExactBoardwalk(x: number, z: number): number {
  let bestY = -Infinity;

  for (let b = 0; b < PRECOMPUTED_BOARDWALKS.length; b++) {
    const bw = PRECOMPUTED_BOARDWALKS[b];
    if (x < bw.minX || x > bw.maxX || z < bw.minZ || z > bw.maxZ) continue;

    const pts = bw.points;
    const segCount = bw.segDx.length;
    for (let i = 0; i < segCount; i++) {
      const ax = pts[i][0];
      const az = pts[i][1];
      const dx = bw.segDx[i];
      const dz = bw.segDz[i];
      let t = ((x - ax) * dx + (z - az) * dz) / bw.segLenSq[i];
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      const px = ax + dx * t;
      const pz = az + dz * t;
      const ox = x - px;
      const oz = z - pz;
      if (ox * ox + oz * oz <= bw.halfWSq) {
        const s = bw.cumLen[i] + bw.segLen[i] * t;
        let f = 1;
        if (bw.rampStartLen > 0 && s < bw.rampStartLen) {
          const rf = s / bw.rampStartLen;
          if (rf < f) f = rf;
        }
        if (bw.rampEndLen > 0 && bw.totalLen - s < bw.rampEndLen) {
          const rf = (bw.totalLen - s) / bw.rampEndLen;
          if (rf < f) f = rf;
        }
        const y = sampleBaseTerrainHeight(px, pz) + 0.06 + (bw.deckY - 0.06) * f;
        if (y > bestY) {
          bestY = y;
        }
      }
    }
  }
  return bestY;
}

/**
 * High-precision multi-level playground elevation query (raw unscaled meters).
 * Uses precomputed outer playground AABB for O(1) early-out outside the playground
 * and allocates ZERO arrays per call.
 * When `currentY` is provided, only snaps onto elevated decks/ramps within `+0.48 m` step-up
 * so cars driving UNDER elevated boardwalks/slides never teleport up onto them!
 */
export function samplePlaygroundSurface(
  x: number,
  z: number,
  currentY?: number
): PlaygroundSurfaceSample {
  const baseY = sampleBaseTerrainHeight(x, z);

  // O(1) early-out for cars anywhere outside the playground structures
  if (
    x < PLAYGROUND_AABB.minX ||
    x > PLAYGROUND_AABB.maxX ||
    z < PLAYGROUND_AABB.minZ ||
    z > PLAYGROUND_AABB.maxZ
  ) {
    return { onStructure: false, y: baseY, surface: "grass", isSlide: false };
  }

  const maxReachY = currentY !== undefined ? currentY + 0.48 : Infinity;

  let bestY = baseY;
  let onStructure = false;
  let isSlide = false;
  let surface: SurfaceType = "grass";

  // 1. Check elevated boardwalks & creek bridge
  const bwY = sampleExactBoardwalk(x, z);
  if (bwY > -Infinity && bwY <= maxReachY && bwY > bestY) {
    bestY = bwY;
    onStructure = true;
    isSlide = false;
    surface = "boardwalk";
  }

  // 2. Check elevated fort & climber decks
  for (let i = 0; i < PRECOMPUTED_DECKS.length; i++) {
    const entry = PRECOMPUTED_DECKS[i];
    if (x < entry.minX || x > entry.maxX || z < entry.minZ || z > entry.maxZ) continue;
    const deck = entry.deck;
    if (deck.deckY <= maxReachY && deck.deckY > bestY && pointInPolygon(x, z, deck.points)) {
      bestY = deck.deckY;
      onStructure = true;
      isSlide = false;
      surface = deck.surface;
    }
  }

  // 3. Check all open slides & timber ramps (with generous smooth entry aprons at top & bottom)
  for (let i = 0; i < PRECOMPUTED_RAMPS.length; i++) {
    const entry = PRECOMPUTED_RAMPS[i];
    if (x < entry.minX || x > entry.maxX || z < entry.minZ || z > entry.maxZ) continue;
    const r = entry.ramp;
    const rx = x - r.x1;
    const rz = z - r.z1;
    const along = rx * entry.ux + rz * entry.uz;
    if (along < -0.45 || along > entry.len + 0.45) continue;
    const lat = Math.abs(-rx * entry.uz + rz * entry.ux);
    if (lat > entry.halfWPad) continue;

    let t = along / entry.len;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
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

  // 1. Stage 1 Forts: elevation-aware ground walls + open-portal deck railings (1-to-1 with shared Stage 1 topology!)
  const c = computeStage1TopologyCoords();

  // 1a. Main Arched Fort (`way/1559432840`, deckY = g + 1.55m)
  {
    const mf = c.mainFort;
    const g = mf.baseG;
    const deckY = mf.deckY;
    for (const col of mf.colSpecs) {
      addCircle(col.id, col.pt[0], col.pt[1], 0.20, col.topY - g, "pole", g - 0.5, col.topY);
    }
    const portals = [
      { x: mf.westDoorMid[0], z: mf.westDoorMid[1], halfGap: 1.35 },
      { x: mf.creamSlideStart.x, z: mf.creamSlideStart.z, halfGap: 0.90 },
      {
        x: (mf.climbWallStart.x + mf.climbWallEnd.x) * 0.5,
        z: (mf.climbWallStart.z + mf.climbWallEnd.z) * 0.5,
        halfGap: 1.05,
      },
    ];
    for (let i = 0; i < 4; i++) {
      const a = mf.ring[i];
      const b = mf.ring[(i + 1) % 4];
      pushWallWithPortals(
        out,
        `fort_main_rail_${i}`,
        a[0], a[1], b[0], b[1],
        portals, 0.18, 1.04, deckY - 0.12, deckY + 1.4, "rail", ws
      );
    }
  }

  // 1b. 4-Log-Post Tower (`way/1559432841`) + Integrated Flush East Balcony + Sloped East Stairs (`deckY = g + 1.50m`)
  {
    const lt = c.logTower;
    const bal = c.logEastBalcony;
    const st = c.logEastStairs;
    const g = lt.baseG;
    const deckY = lt.deckY;

    for (let i = 0; i < 4; i++) {
      // Keep corner post #2 clear for double-wave slide and corner post #3 below deck for flush bridge!
      if (i === 2) continue;
      const postMaxY = i === 3 ? deckY - 0.20 : lt.logTopY;
      addCircle(`fort_log_post_${i}`, lt.ring[i][0], lt.ring[i][1], 0.20, lt.logTopY - g, "pole", g - 0.5, postMaxY);
    }
    addCircle("fort_log_underdeck", lt.center[0], lt.center[1], 1.05, 1.25, "playground", g - 0.5, deckY - 0.2);

    const logPortals = [
      {
        x: (lt.westDoorN.x + lt.westDoorS.x) * 0.5,
        z: (lt.westDoorN.z + lt.westDoorS.z) * 0.5,
        halfGap: 1.15,
      },
      { x: lt.slideStart.x, z: lt.slideStart.z, halfGap: 1.35 },
    ];
    for (let i = 0; i < 4; i++) {
      // Edge 1->2 (East) is WIDE OPEN straight onto the Flush East Balcony!
      if (i === 1) continue;
      const a = lt.ring[i];
      const b = lt.ring[(i + 1) % 4];
      pushWallWithPortals(
        out,
        `fort_log_rail_${i}`,
        a[0], a[1], b[0], b[1],
        logPortals, 0.18, 0.98, deckY - 0.12, deckY + 1.4, "rail", ws
      );
    }

    // Integrated Flush East Balcony outer railings (North b0->b1, East b1->b2 w/ stair portal, South b2->b3)
    const balPortals = [{ x: st.centerTop.x, z: st.centerTop.z, halfGap: st.width * 0.5 + 0.12 }];
    pushWallWithPortals(out, "fort_log_bal_n", bal.b0.x, bal.b0.z, bal.b1.x, bal.b1.z, [], 0.16, 1.02, deckY - 0.12, deckY + 1.35, "rail", ws);
    pushWallWithPortals(out, "fort_log_bal_e", bal.b1.x, bal.b1.z, bal.b2.x, bal.b2.z, balPortals, 0.16, 1.02, deckY - 0.12, deckY + 1.35, "rail", ws);
    pushWallWithPortals(out, "fort_log_bal_s", bal.b2.x, bal.b2.z, bal.b3.x, bal.b3.z, [], 0.16, 1.02, deckY - 0.12, deckY + 1.35, "rail", ws);
    // East stair/walkway side guardrails
    pushWallWithPortals(out, "fort_log_stair_rail_n", st.topL.x, st.topL.z, st.botL.x, st.botL.z, [], 0.14, 1.00, st.botL.y, deckY + 1.25, "rail", ws);
    pushWallWithPortals(out, "fort_log_stair_rail_s", st.topR.x, st.topR.z, st.botR.x, st.botR.z, [], 0.14, 1.00, st.botR.y, deckY + 1.25, "rail", ws);
  }

  // 1c. NW Hipped Corrugated BBQ Shelter (`way/1559432844`)
  {
    const nw = c.nwShelter;
    for (let i = 0; i < 4; i++) {
      addCircle(`nw_shelter_post_${i}`, nw.ring[i][0], nw.ring[i][1], 0.24, nw.postTopY - nw.baseG, "pole", nw.baseG - 0.5, nw.postTopY);
    }
  }

  // 2. Stage 1 Low Timber Toddler Fort + Integrated Bench (`(-4.25, -1.70)`, deckY = g + 0.86m)
  {
    const tf = c.toddlerFort;
    const [tx, tz] = tf.center;
    const gy = tf.baseG;
    const deckY = tf.deckY;
    const corners = tf.polygon;
    const stepPortals = [{ x: tx + tf.halfW, z: tz + 0.34, halfGap: 0.52 }];
    const slidePortals = [{ x: tf.slideStart.x, z: tf.slideStart.z, halfGap: 0.45 }];

    // Solid sage corrugated base skirt on N, S, W (open east steps!)
    for (let i = 0; i < 4; i++) {
      const a = corners[i];
      const b = corners[(i + 1) % 4];
      pushWallWithPortals(
        out,
        `toddler_base_${i}`,
        a[0], a[1], b[0], b[1],
        i === 1 ? stepPortals : [],
        0.20, 0.82, gy - 0.4, deckY - 0.14, "wall", ws
      );
    }
    // Upper balustrades (N, S full; E open for steps; W open for yellow slide)
    pushWallWithPortals(out, "toddler_rail_n", corners[0][0], corners[0][1], corners[1][0], corners[1][1], [], 0.14, 0.92, deckY - 0.1, deckY + 1.1, "rail", ws);
    pushWallWithPortals(out, "toddler_rail_e", corners[1][0], corners[1][1], corners[2][0], corners[2][1], stepPortals, 0.14, 0.92, deckY - 0.1, deckY + 1.1, "rail", ws);
    pushWallWithPortals(out, "toddler_rail_s", corners[2][0], corners[2][1], corners[3][0], corners[3][1], [], 0.14, 0.92, deckY - 0.1, deckY + 1.1, "rail", ws);
    pushWallWithPortals(out, "toddler_rail_w", corners[3][0], corners[3][1], corners[0][0], corners[0][1], slidePortals, 0.14, 0.92, deckY - 0.1, deckY + 1.1, "rail", ws);
  }

  // 3. Soft Slide Chute Guide Rails (keeps RC cars neatly inside the slide chute without blocking entries/exits or adjacent ramps!)
  for (const r of getPlaygroundRamps()) {
    if (!r.isSlide) continue;
    const dx = r.x2 - r.x1;
    const dz = r.z2 - r.z1;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    const offset = r.width * 0.5 + 0.22;
    // Start guide rail past top entry apron & stop before bottom exit apron so entries/exits have zero blockers
    const s0 = 0.28;
    const s1 = len - 0.32;
    const ux = dx / len;
    const uz = dz / len;
    const minY = Math.min(r.y1, r.y2) + 0.14;
    const maxY = Math.max(r.y1, r.y2) + 0.75;
    for (const side of [-1, 1] as const) {
      // Omit NE side rail on slide_log_sage so adjacent timber stair-ramp (ramp_log_stairs) stays 100% clear!
      if (r.id === "slide_log_sage" && side === -1) continue;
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

  // 6. Medium Stage 1 Structures (Synced 1-to-1 with shared Stage 1 topology: Hammock posts, Drinking Fountain, 6 Leaf Canopy poles, Curved Bench, Musical Chimes)
  addCircle("stage1_hammock_post_w", c.props.hammockP1[0], c.props.hammockP1[1], 0.18, 1.5, "pole");
  addCircle("stage1_hammock_post_e", c.props.hammockP2[0], c.props.hammockP2[1], 0.18, 1.5, "pole");
  addCircle("stage1_drinking_fountain", c.props.drinkingFountain[0], c.props.drinkingFountain[1], 0.22, 1.0, "prop");

  for (const lc of c.props.leafCanopies) {
    addCircle(`stage1_${lc.id}`, lc.x, lc.z, 0.20, lc.height, "pole");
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
