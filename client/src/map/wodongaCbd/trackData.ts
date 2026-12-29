/**
 * Pure Node-safe track generation & O(1) spatial surface/height lookup for
 * Wodonga CBD Circuit (High St -> Elgin Blvd -> Hovell St -> Lawrence St Roundabout).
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
import type { SpatialQuery } from "../types";
import { CBD_BOUNDS, CBD_ROADS, CBD_ROUNDABOUTS, type Pt2 } from "./cbdData";
import { CBD_BUILDINGS } from "./osmBuildings";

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

interface OrientedBox2D {
  cx: number;
  cz: number;
  halfW: number;
  halfD: number;
  cosY: number;
  sinY: number;
}

function makeOrientedBox(cx: number, cz: number, w: number, d: number, rotY = 0): OrientedBox2D {
  return {
    cx,
    cz,
    halfW: w * 0.5,
    halfD: d * 0.5,
    cosY: Math.cos(rotY),
    sinY: Math.sin(rotY),
  };
}

/** Paved civic plazas & car park aprons matching buildWodongaCbdMap.ts. */
const CBD_PAVED_PLAZAS: OrientedBox2D[] = [
  makeOrientedBox(4.0, 134.0, 28.0, 48.0, -0.45), // The Cube civic plaza (unlocked split route)
  makeOrientedBox(22.0, -210.0, 78.0, 48.0, 0.0), // Mann Central plaza apron / forecourt
  makeOrientedBox(12.0, -40.0, 52.0, 88.0, 0.0), // Council Car Park (west of Hovell St)
  makeOrientedBox(48.0, 95.0, 48.0, 40.0, -0.49), // Civic Car Park (between Council & The Cube)
];

/**
 * Exact outer XZ footprint of the rendered hero Cube building in buildWodongaCbdMap.ts:
 * main white volume (26x22 at 28,138, rotY=-0.45) + rear flytower (16x16 at 38,143, rotY=-0.45).
 * Replaces raw OSM way/237181877 pts that stretched west to x=-6.4 across the open civic plaza.
 */
const THE_CUBE_COLLIDER_PTS: Pt2[] = [
  [21.08, 122.44],
  [44.49, 133.75],
  [43.12, 136.59],
  [48.69, 139.27],
  [41.73, 153.68],
  [36.16, 150.99],
  [34.92, 153.56],
  [11.51, 142.25],
];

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

function distToSegmentSq(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz || 1e-9;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  const rx = px - (ax + dx * t);
  const rz = pz - (az + dz * t);
  return rx * rx + rz * rz;
}

function pointInOrientedBox(px: number, pz: number, box: OrientedBox2D): boolean {
  const dx = px - box.cx;
  const dz = pz - box.cz;
  const lx = box.cosY * dx - box.sinY * dz;
  const lz = box.sinY * dx + box.cosY * dz;
  return Math.abs(lx) <= box.halfW && Math.abs(lz) <= box.halfD;
}

/** Exact unscaled surface lookup used for rasterization fallback outside grid bounds. */
function computeSurfaceRaw(ux: number, uz: number): SurfaceType {
  // Roundabouts have highest priority (inner grass island overrides roads)
  for (const rab of CBD_ROUNDABOUTS) {
    const dx = ux - rab.cx;
    const dz = uz - rab.cz;
    const dSq = dx * dx + dz * dz;
    if (dSq <= rab.innerRadius * rab.innerRadius) return "grass";
    if (dSq <= rab.outerRadius * rab.outerRadius) return "path_paved";
  }

  // Roads + footpaths
  for (const road of CBD_ROADS) {
    const halfR = road.width * 0.5 + road.footpathWidth;
    const halfRSq = halfR * halfR;
    for (let i = 0; i < road.pts.length - 1; i++) {
      if (distToSegmentSq(ux, uz, road.pts[i][0], road.pts[i][1], road.pts[i + 1][0], road.pts[i + 1][1]) <= halfRSq) {
        return "path_paved";
      }
    }
  }

  // Paved civic plazas & car park aprons
  for (const box of CBD_PAVED_PLAZAS) {
    if (pointInOrientedBox(ux, uz, box)) return "path_paved";
  }

  return "grass";
}

/** Cached 1.0 m raster grid for O(1) runtime surface lookups (Node-safe). */
interface CbdRasterGrid {
  minX: number;
  minZ: number;
  step: number;
  cols: number;
  rows: number;
  surface: Uint8Array;
}

let cachedCbdGrid: CbdRasterGrid | null = null;

function getOrBuildCbdRasterGrid(): CbdRasterGrid {
  if (cachedCbdGrid) return cachedCbdGrid;

  const minX = CBD_BOUNDS.minX;
  const maxX = CBD_BOUNDS.maxX;
  const minZ = CBD_BOUNDS.minZ;
  const maxZ = CBD_BOUNDS.maxZ;
  const step = 1.0;
  const cols = Math.floor((maxX - minX) / step) + 1;
  const rows = Math.floor((maxZ - minZ) / step) + 1;
  // Zero-initialized to SURFACE_TO_CODE.grass (0)
  const surface = new Uint8Array(cols * rows);
  const pavedCode = SURFACE_TO_CODE.path_paved;
  const grassCode = SURFACE_TO_CODE.grass;

  // 1. Stamp paved civic plazas & car parks over their world AABBs
  for (const box of CBD_PAVED_PLAZAS) {
    const extX = Math.abs(box.cosY) * box.halfW + Math.abs(box.sinY) * box.halfD;
    const extZ = Math.abs(box.sinY) * box.halfW + Math.abs(box.cosY) * box.halfD;
    const c0 = Math.max(0, Math.floor((box.cx - extX - minX) / step));
    const c1 = Math.min(cols - 1, Math.ceil((box.cx + extX - minX) / step));
    const r0 = Math.max(0, Math.floor((box.cz - extZ - minZ) / step));
    const r1 = Math.min(rows - 1, Math.ceil((box.cz + extZ - minZ) / step));
    for (let rz = r0; rz <= r1; rz++) {
      const uz = minZ + rz * step;
      const rowOff = rz * cols;
      for (let cx = c0; cx <= c1; cx++) {
        const ux = minX + cx * step;
        if (pointInOrientedBox(ux, uz, box)) {
          surface[rowOff + cx] = pavedCode;
        }
      }
    }
  }

  // 2. Stamp roads + footpaths over each segment's AABB
  for (const road of CBD_ROADS) {
    const halfR = road.width * 0.5 + road.footpathWidth;
    const halfRSq = halfR * halfR;
    for (let i = 0; i < road.pts.length - 1; i++) {
      const ax = road.pts[i][0];
      const az = road.pts[i][1];
      const bx = road.pts[i + 1][0];
      const bz = road.pts[i + 1][1];
      const c0 = Math.max(0, Math.floor((Math.min(ax, bx) - halfR - minX) / step));
      const c1 = Math.min(cols - 1, Math.ceil((Math.max(ax, bx) + halfR - minX) / step));
      const r0 = Math.max(0, Math.floor((Math.min(az, bz) - halfR - minZ) / step));
      const r1 = Math.min(rows - 1, Math.ceil((Math.max(az, bz) + halfR - minZ) / step));
      for (let rz = r0; rz <= r1; rz++) {
        const uz = minZ + rz * step;
        const rowOff = rz * cols;
        for (let cx = c0; cx <= c1; cx++) {
          if (surface[rowOff + cx] === pavedCode) continue;
          const ux = minX + cx * step;
          if (distToSegmentSq(ux, uz, ax, az, bx, bz) <= halfRSq) {
            surface[rowOff + cx] = pavedCode;
          }
        }
      }
    }
  }

  // 3. Stamp roundabouts last so inner grass islands override roads and outer rings are paved
  for (const rab of CBD_ROUNDABOUTS) {
    const innerSq = rab.innerRadius * rab.innerRadius;
    const outerSq = rab.outerRadius * rab.outerRadius;
    const c0 = Math.max(0, Math.floor((rab.cx - rab.outerRadius - minX) / step));
    const c1 = Math.min(cols - 1, Math.ceil((rab.cx + rab.outerRadius - minX) / step));
    const r0 = Math.max(0, Math.floor((rab.cz - rab.outerRadius - minZ) / step));
    const r1 = Math.min(rows - 1, Math.ceil((rab.cz + rab.outerRadius - minZ) / step));
    for (let rz = r0; rz <= r1; rz++) {
      const dz = minZ + rz * step - rab.cz;
      const dzSq = dz * dz;
      const rowOff = rz * cols;
      for (let cx = c0; cx <= c1; cx++) {
        const dx = minX + cx * step - rab.cx;
        const dSq = dx * dx + dzSq;
        if (dSq <= innerSq) {
          surface[rowOff + cx] = grassCode;
        } else if (dSq <= outerSq) {
          surface[rowOff + cx] = pavedCode;
        }
      }
    }
  }

  cachedCbdGrid = { minX, minZ, step, cols, rows, surface };
  return cachedCbdGrid;
}

/**
 * Clockwise Wodonga CBD Circuit control points (meters, before WORLD_SCALE):
 * 1. Start/Finish on High St northbound (left/west lane beside Woodland Grove & Australia Post)
 * 2. North up High St to Elgin Blvd intersection
 * 3. Right turn ESE down Elgin Blvd past Mann Central & Wodonga Masonic Centre
 * 4. Sweep clockwise around the Palm Roundabout onto Hovell St
 * 5. SSW down Hovell St past Law Courts, Police, Council, The Cube, and Hyphen
 * 6. Full clockwise sweep around the Lawrence Street Roundabout past Southside, Pearl Energy & Lee Corner
 * 7. Exit north back onto High St past the Water Tower!
 */
const CBD_SPLINE_CONTROL: Pt2[] = [
  // High Street Northbound (west carriageway lane, x ≈ -83.8)
  [-83.2, 155.0],
  [-83.8, 70.0],
  [-84.2, -30.0],
  [-84.6, -135.0],
  [-84.8, -206.0],
  // Turn right onto Elgin Boulevard (ESE, north lane)
  [-72.0, -212.0],
  [-24.0, -187.5],
  [42.0, -151.0],
  [97.0, -121.0],
  // Sweep around Elgin/Hovell Palm Roundabout (center 112.5, -109, inner 9.2m, outer 17.5m)
  [117.5, -123.5],
  [127.0, -115.5],
  [127.5, -109.0],
  [126.5, -102.0],
  [117.5, -95.0],
  // Hovell Street Southbound (centered cleanly on carriageway past Council, The Cube, and Hyphen)
  [95.0, -76.0],
  [54.0, 2.0],
  [8.5, 84.0],
  [-26.0, 158.0],
  [-42.0, 212.0],
  // Clockwise around Lawrence Street Roundabout (center -67.4, 246.3, radius ~28m — clear of outer shopfronts)
  [-40.5, 238.0],
  [-42.0, 260.0],
  [-56.0, 275.0],
  [-80.0, 274.5],
  [-96.0, 258.0],
  [-96.5, 234.0],
  [-84.0, 214.0],
];

export function createWodongaCbdTrackData(scaleOverrides?: Partial<ScaleOverrides>): TrackDefinition {
  const ws = scaleOverrides?.worldScale ?? DEFAULT_SCALE_OVERRIDES.worldScale;
  const tw = scaleOverrides?.trackWidthScale ?? DEFAULT_SCALE_OVERRIDES.trackWidthScale;

  const dense = sampleClosedCatmullRom(CBD_SPLINE_CONTROL, 14);
  const { points, totalLength } = resampleClosedEvenly(dense, 240);

  const waypoints: TrackWaypoint[] = points.map(([x, z]) => ({
    x: x * ws,
    y: 0.03 * ws,
    z: z * ws,
    halfWidth: 5.5 * tw * ws,
    surface: "path_paved",
  }));

  // 10 evenly spaced checkpoints (index 0 = Start/Finish on High St)
  const cpCount = 10;
  const checkpoints: CheckpointDef[] = [];
  for (let i = 0; i < cpCount; i++) {
    const idx = Math.floor((i / cpCount) * waypoints.length);
    const cur = waypoints[idx];
    const nxt = waypoints[(idx + 1) % waypoints.length];
    const dx = nxt.x - cur.x;
    const dz = nxt.z - cur.z;
    const len = Math.hypot(dx, dz) || 1;
    checkpoints.push({
      id: i,
      center: { x: cur.x, y: cur.y, z: cur.z },
      forward: { x: dx / len, y: 0, z: dz / len },
      // Forgiving 22m width at CP4 (Elgin Blvd / Mann Central) so racers using the forecourt shortcut never miss it
      width: (i === 4 ? 22.0 : 15.0) * tw * ws,
      depth: 4.5 * ws,
      isFinishLine: i === 0,
    });
  }

  // 8 staggered grid slots behind finish line (index 0)
  const startSlots: StartSlotDef[] = [];
  const startWp = waypoints[0];
  const nextWp = waypoints[1];
  const fdx = nextWp.x - startWp.x;
  const fdz = nextWp.z - startWp.z;
  const flen = Math.hypot(fdx, fdz) || 1;
  const fx = fdx / flen;
  const fz = fdz / flen;
  const rx = -fz;
  const rz = fx;
  // yaw = 0 faces -Z
  const yaw = Math.atan2(-fx, -fz);

  for (let i = 0; i < 8; i++) {
    const row = Math.floor(i / 2);
    const side = i % 2 === 0 ? -1 : 1;
    const backDist = (5.0 + row * 4.8) * ws;
    const latOffset = side * 2.1 * ws;
    startSlots.push({
      slotIndex: i,
      position: {
        x: startWp.x - fx * backDist + rx * latOffset,
        y: startWp.y,
        z: startWp.z - fz * backDist + rz * latOffset,
      },
      yaw,
    });
  }

  // 8 rows of 3 floating '?' item pads distributed cleanly around the circuit
  const itemPads: ItemPadDef[] = [];
  const padFracs = [0.10, 0.22, 0.34, 0.45, 0.56, 0.68, 0.79, 0.91];
  padFracs.forEach((frac, rowIdx) => {
    const idx = Math.floor(frac * waypoints.length);
    const cur = waypoints[idx];
    const nxt = waypoints[(idx + 1) % waypoints.length];
    const dx = nxt.x - cur.x;
    const dz = nxt.z - cur.z;
    const len = Math.hypot(dx, dz) || 1;
    const pRx = -dz / len;
    const pRz = dx / len;
    for (let j = -1; j <= 1; j++) {
      itemPads.push({
        id: `cbd_pad_${rowIdx}_${j + 1}`,
        position: {
          x: cur.x + pRx * j * 2.2 * ws,
          y: cur.y + 0.85 * ws,
          z: cur.z + pRz * j * 2.2 * ws,
        },
        respawnSec: 6,
      });
    }
  });

  // Static colliders: roundabout central islands + Water Tower + building perimeter segments
  const colliders: ColliderDef[] = [];
  for (const rab of CBD_ROUNDABOUTS) {
    colliders.push({
      id: `col_${rab.id}_island`,
      kind: "circle",
      x: rab.cx * ws,
      z: rab.cz * ws,
      radius: (rab.innerRadius - 1.5) * ws,
      height: 2.0 * ws,
      tag: "boulder",
    });
  }

  // Building wall colliders (only buildings close to the circuit)
  for (const b of CBD_BUILDINGS) {
    if (b.hero === "water_tower") {
      colliders.push({
        id: `col_water_tower`,
        kind: "circle",
        x: b.cx * ws,
        z: b.cz * ws,
        radius: 5.5 * ws,
        height: 26.0 * ws,
        tag: "prop",
      });
      continue;
    }
    const wallPts: Pt2[] = b.hero === "the_cube" ? THE_CUBE_COLLIDER_PTS : b.pts;
    if (wallPts.length < 3) continue;
    for (let i = 0; i < wallPts.length; i++) {
      const a = wallPts[i];
      const c = wallPts[(i + 1) % wallPts.length];
      colliders.push({
        id: `col_${b.id}_${i}`,
        kind: "segment",
        x1: a[0] * ws,
        z1: a[1] * ws,
        x2: c[0] * ws,
        z2: c[1] * ws,
        thickness: 0.4 * ws,
        height: b.height * ws,
        tag: "building",
      });
    }
  }

  return {
    id: "wodonga-cbd",
    name: "Wodonga CBD Street Circuit",
    locationLabel: "High St · Elgin Blvd · Hovell St · Lawrence St Roundabout, Wodonga VIC",
    totalLengthMeters: Math.round(totalLength * ws),
    bounds: {
      minX: CBD_BOUNDS.minX * ws,
      maxX: CBD_BOUNDS.maxX * ws,
      minZ: CBD_BOUNDS.minZ * ws,
      maxZ: CBD_BOUNDS.maxZ * ws,
    },
    waypoints,
    checkpoints,
    startSlots,
    itemPads,
    colliders,
  };
}

/**
 * Constructs both the TrackDefinition and O(1) SpatialQuery in a single pass
 * (eliminating duplicate spline/collider construction on startup).
 */
export function createWodongaCbdTrackAndQuery(scaleOverrides?: Partial<ScaleOverrides>): {
  track: TrackDefinition;
  spatialQuery: SpatialQuery;
} {
  const ws = scaleOverrides?.worldScale ?? DEFAULT_SCALE_OVERRIDES.worldScale;
  const track = createWodongaCbdTrackData(scaleOverrides);
  const grid = getOrBuildCbdRasterGrid();

  function getSurfaceAt(x: number, z: number): SurfaceType {
    const ux = x / ws;
    const uz = z / ws;
    const cx = Math.round((ux - grid.minX) / grid.step);
    const cz = Math.round((uz - grid.minZ) / grid.step);
    if (cx >= 0 && cx < grid.cols && cz >= 0 && cz < grid.rows) {
      return CODE_TO_SURFACE[grid.surface[cz * grid.cols + cx]];
    }
    return computeSurfaceRaw(ux, uz);
  }

  function getGroundHeightAt(x: number, z: number): number {
    const ux = x / ws;
    const uz = z / ws;
    for (const rab of CBD_ROUNDABOUTS) {
      const dx = ux - rab.cx;
      const dz = uz - rab.cz;
      const dSq = dx * dx + dz * dz;
      if (dSq <= rab.innerRadius * rab.innerRadius) return 0.22 * ws;
      if (dSq <= rab.outerRadius * rab.outerRadius) return 0.03 * ws;
    }
    return 0.03 * ws;
  }

  function getNearestRespawn(x: number, z: number) {
    let bestIdx = 0;
    let bestDistSq = Infinity;
    for (let i = 0; i < track.waypoints.length; i++) {
      const wp = track.waypoints[i];
      const dx = wp.x - x;
      const dz = wp.z - z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
    const cur = track.waypoints[bestIdx];
    const nxt = track.waypoints[(bestIdx + 1) % track.waypoints.length];
    const yaw = Math.atan2(-(nxt.x - cur.x), -(nxt.z - cur.z));
    return { x: cur.x, y: cur.y, z: cur.z, yaw };
  }

  return {
    track,
    spatialQuery: { getSurfaceAt, getGroundHeightAt, getNearestRespawn },
  };
}

export function createWodongaCbdSpatialQuery(scaleOverrides?: Partial<ScaleOverrides>): SpatialQuery {
  return createWodongaCbdTrackAndQuery(scaleOverrides).spatialQuery;
}
