/**
 * Pure Node-safe track generation & O(1) spatial surface/height lookup for
 * The Belvoir Park Playground & Immediate Surrounds.
 *
 * Zero Three.js or DOM imports so the Node.js LAN server can import directly.
 * Coordinate convention: +X East, -Z North, +Y Up.
 */

import {
  DEFAULT_SCALE_OVERRIDES,
  type CheckpointDef,
  type ColliderDef,
  type ItemPadDef,
  type ScaleOverrides,
  type StartSlotDef,
  type SurfaceType,
  type TrackDefinition,
  type TrackWaypoint,
} from "@dbr/shared";
import {
  CAR_PARK_AREAS,
  CELEBRATION_GARDEN_PATHS,
  PLAY_BOUNDS,
  TOILET_BLOCK_AREA,
  WALKWAY_PATHS,
  distanceToPolyline,
  pointInPolygon,
  type Pt2,
} from "./osmData";
import {
  BOARDWALKS,
  CELEBRATION_GARDEN_CENTER,
  HERO_COLLIDERS,
  SOFTFALL_PADS,
  buildFenceSegments,
  buildPlacedProps,
  getWalkwayBaseWidth,
  isInLagoonWater,
  sampleBaseTerrainHeight,
  sampleBoardwalkElevation,
} from "./zones";
import { buildPlaygroundColliders, samplePlaygroundSurface } from "./playgroundColliders";
import type { SpatialQuery } from "./types";

const SURFACE_TO_CODE: Record<SurfaceType, number> = {
  grass: 0,
  path_paved: 1,
  path_dirt: 2,
  boardwalk: 3,
  sand_playground: 4,
  water_oob: 5,
};

const CODE_TO_SURFACE: SurfaceType[] = [
  "grass",
  "path_paved",
  "path_dirt",
  "boardwalk",
  "sand_playground",
  "water_oob",
];

/** Closed Catmull-Rom spline sampling without Three.js dependency. */
function sampleClosedCatmullRom(control: Pt2[], samplesPerSegment: number): Pt2[] {
  const n = control.length;
  const pts: Pt2[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = control[(i - 1 + n) % n];
    const p1 = control[i];
    const p2 = control[(i + 1) % n];
    const p3 = control[(i + 2) % n];
    for (let s = 0; s < samplesPerSegment; s++) {
      const t = s / samplesPerSegment;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const z =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      pts.push([x, z]);
    }
  }
  return pts;
}

/** Resample closed polyline to evenly spaced points by arc length. */
function resampleClosedEvenly(raw: Pt2[], count: number): { points: Pt2[]; totalLength: number } {
  const n = raw.length;
  const cum: number[] = [0];
  let total = 0;
  for (let i = 0; i < n; i++) {
    const a = raw[i];
    const b = raw[(i + 1) % n];
    total += Math.hypot(b[0] - a[0], b[1] - a[1]);
    cum.push(total);
  }
  const out: Pt2[] = [];
  let seg = 0;
  for (let k = 0; k < count; k++) {
    const target = (k / count) * total;
    while (seg < n - 1 && cum[seg + 1] < target) seg++;
    const segLen = cum[seg + 1] - cum[seg] || 1e-6;
    const u = (target - cum[seg]) / segLen;
    const a = raw[seg];
    const b = raw[(seg + 1) % n];
    out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]);
  }
  return { points: out, totalLength: total };
}

/**
 * Default playground racing loop control points (meters, before worldScale).
 * Clockwise around Belvoir Park Playground — following actual park footpaths
 * and aprons with open drive-anywhere flow and zero artificial barriers:
 *   Start/Finish: North lakeside promenade heading East
 *   -> Stage 1 east perimeter walkway past the green/blue shade sails
 *   -> Mosaic Entry Plaza & south-central shelter
 *   -> South Open Playground east/south perimeter path
 *   -> West path past the fenced Liberty Swing compound
 *   -> West of the accessible BBQ shelter & Monolith Tower
 *   -> Outdoor Gym & Ninja Warrior north apron back to start/finish.
 */
const DEFAULT_LOOP_CONTROL: Pt2[] = [
  [-84.0, -49.0], // Joining lakeside straight north of Ninja Warrior apron
  [-66.0, -47.6], // Wide north lakeside promenade (start grid behind cp0)
  [-48.0, -46.6], // Start/Finish straight heading East
  [-30.0, -45.6],
  [-11.0, -45.4],
  [10.8, -43.2], // Sweeping wide around Stage 1 NE gum tree
  [23.5, -32.6],
  [24.8, -17.0], // Stage 1 east perimeter walkway
  [20.8, -3.5], // Past green/blue Stage 1 shade sails
  [16.2, 6.2],
  [9.2, 13.4],
  [2.5, 18.2], // Clear of Stage 1 south waste basket
  [-2.6, 23.8], // Past Mosaic Entry Plaza & south-central shelter
  [-4.2, 32.0],
  [-10.2, 42.5], // South Open Playground east perimeter path
  [-11.8, 54.0],
  [-15.8, 65.0], // Wide sweep clear of south playground stump
  [-27.5, 66.8], // South perimeter of open playground
  [-38.2, 62.2],
  [-44.8, 52.0],
  [-50.2, 42.8], // Sweeping wide west past fenced Liberty Swing compound
  [-57.8, 31.2],
  [-65.8, 18.2], // Clear of Stage 2 SW gum tree
  [-83.0, 14.8],
  [-99.2, 9.6], // West concrete path clear of deciduous tree & BBQ shelter
  [-103.5, -1.0],
  [-106.2, -15.5], // West of Monolith Tower & tube slide
  [-113.0, -28.0],
  [-116.2, -39.8], // Wide outside Outdoor Gym west apron
  [-111.5, -48.2],
  [-99.0, -50.4], // Outdoor Gym & Ninja Warrior north apron
];

function computeYawFromForward(fx: number, fz: number): number {
  // Canonical car forward is -Z: yaw=0 -> (0, -1), yaw=+PI/2 -> (-1, 0)
  return Math.atan2(-fx, -fz);
}

/** Determine ground SurfaceType at raw unscaled world coordinate (x, z). */
function computeSurfaceRaw(x: number, z: number): SurfaceType {
  if (isInLagoonWater(x, z)) return "water_oob";

  const bw = sampleBoardwalkElevation(x, z);
  if (bw.onBoardwalk) return "boardwalk";

  // Concrete / asphalt car parks
  for (const cp of CAR_PARK_AREAS) {
    if (pointInPolygon(x, z, cp.points)) return "path_paved";
  }

  // Celebration Garden concentric walkways
  for (const p of CELEBRATION_GARDEN_PATHS) {
    if (distanceToPolyline(x, z, p.points) <= 1.25) return "path_paved";
  }

  // Ground-level park walkways
  for (const p of WALKWAY_PATHS) {
    const hw = getWalkwayBaseWidth(p.highway) * 0.55;
    if (distanceToPolyline(x, z, p.points) <= hw) return "path_paved";
  }

  // Softfall & bark pads (iterate in reverse so inner rubber pads override outer bark pads)
  for (let i = SOFTFALL_PADS.length - 1; i >= 0; i--) {
    const pad = SOFTFALL_PADS[i];
    if (pad.kind === "garden_bed") continue;
    if (pointInPolygon(x, z, pad.points)) {
      return pad.kind === "rubber_teal" || pad.kind === "rubber_sand" ? "path_paved" : "sand_playground";
    }
  }

  return "grass";
}

/** Determine physical ground height (y) at raw unscaled world coordinate (x, z). */
function computeHeightRaw(x: number, z: number): number {
  const baseH = sampleBaseTerrainHeight(x, z);
  const bw = sampleBoardwalkElevation(x, z);
  if (bw.onBoardwalk) return Math.max(baseH, bw.y);
  return baseH;
}

/** Cached raster grid for O(1) runtime lookups. */
interface RasterGrid {
  minX: number;
  minZ: number;
  step: number;
  cols: number;
  rows: number;
  surface: Uint8Array;
  height: Float32Array;
}

let cachedGrid: RasterGrid | null = null;

function getOrBuildRasterGrid(): RasterGrid {
  if (cachedGrid) return cachedGrid;
  const minX = -150;
  const maxX = 140;
  const minZ = -120;
  const maxZ = 145;
  const step = 1.0;
  const cols = Math.floor((maxX - minX) / step) + 1;
  const rows = Math.floor((maxZ - minZ) / step) + 1;
  const surface = new Uint8Array(cols * rows);
  const height = new Float32Array(cols * rows);

  for (let rz = 0; rz < rows; rz++) {
    const z = minZ + rz * step;
    for (let cx = 0; cx < cols; cx++) {
      const x = minX + cx * step;
      const idx = rz * cols + cx;
      surface[idx] = SURFACE_TO_CODE[computeSurfaceRaw(x, z)];
      height[idx] = computeHeightRaw(x, z);
    }
  }

  cachedGrid = { minX, minZ, step, cols, rows, surface, height };
  return cachedGrid;
}

function buildScaledTrackAndQuery(scale?: Partial<ScaleOverrides>): {
  track: TrackDefinition;
  query: SpatialQuery;
} {
  const s: ScaleOverrides = { ...DEFAULT_SCALE_OVERRIDES, ...(scale ?? {}) };
  const ws = s.worldScale;
  const tw = s.trackWidthScale;

  // Build smooth closed loop waypoints
  const dense = sampleClosedCatmullRom(DEFAULT_LOOP_CONTROL, 16);
  const waypointCount = 200;
  const { points, totalLength } = resampleClosedEvenly(dense, waypointCount);

  const waypoints: TrackWaypoint[] = points.map(([rx, rz]) => {
    const y = computeHeightRaw(rx, rz);
    const surf = computeSurfaceRaw(rx, rz);
    return {
      x: Number((rx * ws).toFixed(3)),
      y: Number((y * ws).toFixed(3)),
      z: Number((rz * ws).toFixed(3)),
      halfWidth: Number((5.2).toFixed(2)), // multiplied by TRACK_WIDTH_SCALE by consumers
      surface: surf === "water_oob" ? "path_paved" : surf,
    };
  });

  // 10 ordered checkpoints (id 0 = start/finish line near lakeside promenade)
  const cpCount = 10;
  const startIdx = 18; // straight lakeside segment near x=-46.3, z=-45.6 heading East
  const checkpoints: CheckpointDef[] = [];
  for (let i = 0; i < cpCount; i++) {
    const idx = (startIdx + Math.round((i * waypointCount) / cpCount)) % waypointCount;
    const prev = waypoints[(idx - 1 + waypointCount) % waypointCount];
    const curr = waypoints[idx];
    const next = waypoints[(idx + 1) % waypointCount];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    checkpoints.push({
      id: i,
      center: { x: curr.x, y: curr.y, z: curr.z },
      forward: { x: dx / len, y: 0, z: dz / len },
      width: 14.0 * tw * ws,
      depth: 4.0 * ws,
      isFinishLine: i === 0,
    });
  }

  // Build static colliders from placed props, fences, and toilet block walls
  const colliders: ColliderDef[] = [];
  const props = buildPlacedProps();
  for (let i = 0; i < props.length; i++) {
    const p = props[i];
    if (!p.colliderRadius || p.colliderRadius <= 0) continue;
    // Keep the immediate start/finish grid box clear of stray props
    const cp0 = checkpoints[0].center;
    if (Math.hypot(p.x * ws - cp0.x, p.z * ws - cp0.z) < 7.0 * ws && p.colliderTag === "prop") {
      continue;
    }
    colliders.push({
      id: `prop_${p.propId}_${i}`,
      kind: "circle",
      x: Number((p.x * ws).toFixed(3)),
      z: Number((p.z * ws).toFixed(3)),
      radius: Number((p.colliderRadius * ws).toFixed(3)),
      height: Number(((p.propId === "climbing_tower" ? 7.3 : p.propId.includes("tree") ? 6.0 : 2.2) * ws).toFixed(2)),
      tag: p.colliderTag ?? "prop",
    });
  }

  for (const hc of HERO_COLLIDERS) {
    colliders.push({
      id: hc.id,
      kind: "circle",
      x: Number((hc.x * ws).toFixed(3)),
      z: Number((hc.z * ws).toFixed(3)),
      radius: Number((hc.radius * ws).toFixed(3)),
      height: Number((hc.height * ws).toFixed(2)),
      tag: hc.tag,
    });
  }

  // Elevation-aware 3D playground colliders (fort decks, open slide portals, chute rails, Liberty fences, etc.)
  for (const pc of buildPlaygroundColliders(ws)) {
    colliders.push(pc);
  }

  // Fences (with real gate openings preserved)
  for (const f of buildFenceSegments()) {
    colliders.push({
      id: f.id,
      kind: "segment",
      x1: Number((f.x1 * ws).toFixed(3)),
      z1: Number((f.z1 * ws).toFixed(3)),
      x2: Number((f.x2 * ws).toFixed(3)),
      z2: Number((f.z2 * ws).toFixed(3)),
      thickness: Number((0.35 * ws).toFixed(3)),
      height: Number((f.height * ws).toFixed(2)),
      tag: "fence",
    });
  }

  // Public toilet block walls (OSM way/1082448464)
  if (TOILET_BLOCK_AREA) {
    const pts = TOILET_BLOCK_AREA.points;
    for (let i = 0; i < pts.length - 1; i++) {
      colliders.push({
        id: `toilet_wall_${i}`,
        kind: "segment",
        x1: Number((pts[i][0] * ws).toFixed(3)),
        z1: Number((pts[i][1] * ws).toFixed(3)),
        x2: Number((pts[i + 1][0] * ws).toFixed(3)),
        z2: Number((pts[i + 1][1] * ws).toFixed(3)),
        thickness: Number((0.4 * ws).toFixed(3)),
        height: Number((3.1 * ws).toFixed(2)),
        tag: "building",
      });
    }
  }

  // Helper to nudge a point away from any overlapping circular collider
  const isPointClear = (x: number, z: number, pad: number): boolean => {
    if (isInLagoonWater(x / ws, z / ws)) return false;
    for (const c of colliders) {
      if (c.kind === "circle") {
        if (Math.hypot(x - c.x, z - c.z) < c.radius + pad) return false;
      }
    }
    return true;
  };

  // 8 staggered starting grid slots behind checkpoint 0
  const startSlots: StartSlotDef[] = [];
  const cp0 = checkpoints[0];
  const fwd = { x: cp0.forward.x, z: cp0.forward.z };
  const right = { x: -fwd.z, z: fwd.x };
  const startYaw = computeYawFromForward(fwd.x, fwd.z);
  for (let slot = 0; slot < 8; slot++) {
    const row = Math.floor(slot / 2);
    const side = slot % 2 === 0 ? -1 : 1;
    const backDist = (5.0 + row * 5.2) * ws;
    const latOffset = side * 2.1 * ws;
    let sx = cp0.center.x - fwd.x * backDist + right.x * latOffset;
    let sz = cp0.center.z - fwd.z * backDist + right.z * latOffset;
    if (!isPointClear(sx, sz, 1.4 * ws)) {
      sx = cp0.center.x - fwd.x * backDist;
      sz = cp0.center.z - fwd.z * backDist;
    }
    const sy = computeHeightRaw(sx / ws, sz / ws) * ws;
    startSlots.push({
      slotIndex: slot,
      position: { x: Number(sx.toFixed(3)), y: Number(sy.toFixed(3)), z: Number(sz.toFixed(3)) },
      yaw: Number(startYaw.toFixed(5)),
    });
  }

  // Floating '?' Item Pads: 7 rows of 3-4 around loop + 4 risk/reward bonus pads inside playground landmarks!
  const itemPads: ItemPadDef[] = [];
  const rowIndices = [24, 52, 82, 110, 138, 166, 190];
  rowIndices.forEach((wpIdx, rowIdx) => {
    const prev = waypoints[(wpIdx - 1 + waypointCount) % waypointCount];
    const curr = waypoints[wpIdx];
    const next = waypoints[(wpIdx + 1) % waypointCount];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    const rx = -dz / len;
    const rz = dx / len;
    const cols = rowIdx % 2 === 0 ? 4 : 3;
    for (let c = 0; c < cols; c++) {
      const offset = (c - (cols - 1) / 2) * 3.1 * tw * ws;
      const px = curr.x + rx * offset;
      const pz = curr.z + rz * offset;
      if (!isPointClear(px, pz, 0.8 * ws)) continue;
      const py = computeHeightRaw(px / ws, pz / ws) * ws + 0.85;
      itemPads.push({
        id: `pad_r${rowIdx}_c${c}`,
        position: { x: Number(px.toFixed(3)), y: Number(py.toFixed(3)), z: Number(pz.toFixed(3)) },
        respawnSec: 6.0,
      });
    }
  });

  // Bonus risk/reward pads inside iconic Nearmap playground landmarks
  const bonusRaw: Array<[string, number, number]> = [
    ["pad_bonus_boardwalk", -22.5, -2.5], // Stage 1 boardwalk plaza
    ["pad_bonus_lawn", -75.0, -8.5], // Stage 2 circular lawn / Spider-Web dome apron
    ["pad_bonus_bridge", -39.2, 12.7], // Wooden Creek Bridge crossing
    ["pad_bonus_garden", CELEBRATION_GARDEN_CENTER[0], CELEBRATION_GARDEN_CENTER[1]], // center of Celebration Garden
  ];
  for (const [id, bx, bz] of bonusRaw) {
    const px = bx * ws;
    const pz = bz * ws;
    const py = computeHeightRaw(bx, bz) * ws + 0.85;
    itemPads.push({
      id,
      position: { x: Number(px.toFixed(3)), y: Number(py.toFixed(3)), z: Number(pz.toFixed(3)) },
      respawnSec: 8.0,
    });
  }

  const track: TrackDefinition = {
    id: "belvoir_playground",
    name: "Belvoir Park Playground",
    locationLabel: "Sumsion Gardens, Wodonga VIC",
    totalLengthMeters: Number((totalLength * ws).toFixed(1)),
    bounds: {
      minX: PLAY_BOUNDS.minX * ws,
      maxX: PLAY_BOUNDS.maxX * ws,
      minZ: PLAY_BOUNDS.minZ * ws,
      maxZ: PLAY_BOUNDS.maxZ * ws,
    },
    waypoints,
    checkpoints,
    startSlots,
    itemPads,
    colliders,
  };

  // O(1) spatial query backed by cached 1.0m raster grid
  const grid = getOrBuildRasterGrid();
  const query: SpatialQuery = {
    getSurfaceAt(x: number, z: number, currentY?: number): SurfaceType {
      const rx = x / ws;
      const rz = z / ws;
      const pg = samplePlaygroundSurface(rx, rz, currentY !== undefined ? currentY / ws : undefined);
      if (pg.onStructure) {
        return pg.surface;
      }
      const cx = Math.round((rx - grid.minX) / grid.step);
      const cz = Math.round((rz - grid.minZ) / grid.step);
      if (cx >= 0 && cx < grid.cols && cz >= 0 && cz < grid.rows) {
        return CODE_TO_SURFACE[grid.surface[cz * grid.cols + cx]];
      }
      return computeSurfaceRaw(rx, rz);
    },
    getGroundHeightAt(x: number, z: number, currentY?: number): number {
      const rx = x / ws;
      const rz = z / ws;
      const pg = samplePlaygroundSurface(rx, rz, currentY !== undefined ? currentY / ws : undefined);
      if (pg.onStructure) {
        return pg.y * ws;
      }
      const fx = (rx - grid.minX) / grid.step;
      const fz = (rz - grid.minZ) / grid.step;
      const ix = Math.floor(fx);
      const iz = Math.floor(fz);
      if (ix >= 0 && ix < grid.cols - 1 && iz >= 0 && iz < grid.rows - 1) {
        const tx = fx - ix;
        const tz = fz - iz;
        const h00 = grid.height[iz * grid.cols + ix];
        const h10 = grid.height[iz * grid.cols + ix + 1];
        const h01 = grid.height[(iz + 1) * grid.cols + ix];
        const h11 = grid.height[(iz + 1) * grid.cols + ix + 1];
        const h0 = h00 + (h10 - h00) * tx;
        const h1 = h01 + (h11 - h01) * tx;
        return (h0 + (h1 - h0) * tz) * ws;
      }
      return computeHeightRaw(rx, rz) * ws;
    },
    getNearestRespawn(x: number, z: number) {
      let bestIdx = 0;
      let bestDistSq = Infinity;
      for (let i = 0; i < waypoints.length; i++) {
        const w = waypoints[i];
        const d2 = (w.x - x) * (w.x - x) + (w.z - z) * (w.z - z);
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestIdx = i;
        }
      }
      const prev = waypoints[(bestIdx - 1 + waypoints.length) % waypoints.length];
      const curr = waypoints[bestIdx];
      const next = waypoints[(bestIdx + 1) % waypoints.length];
      return {
        x: curr.x,
        y: curr.y,
        z: curr.z,
        yaw: computeYawFromForward(next.x - prev.x, next.z - prev.z),
      };
    },
  };

  return { track, query };
}

/**
 * Pure Node-safe combined track & spatial query builder (avoids duplicate init!).
 */
export function createBelvoirTrackAndQuery(scale?: Partial<ScaleOverrides>): {
  track: TrackDefinition;
  query: SpatialQuery;
} {
  return buildScaledTrackAndQuery(scale);
}

/**
 * Pure Node-safe track data export for the authoritative LAN server & gameplay engine.
 */
export function createBelvoirTrackData(scale?: Partial<ScaleOverrides>): TrackDefinition {
  return buildScaledTrackAndQuery(scale).track;
}

/**
 * Pure Node-safe O(1) spatial surface/height/respawn query export.
 */
export function createSpatialQuery(scale?: Partial<ScaleOverrides>): SpatialQuery {
  return buildScaledTrackAndQuery(scale).query;
}

export { BOARDWALKS };
