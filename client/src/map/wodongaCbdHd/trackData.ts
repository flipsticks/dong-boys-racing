/**
 * Pure Node-safe track, collider, and O(1) rasterized surface query data for
 * Wodonga CBD — Full 3D Grand Tour (`wodonga-cbd-hd`), extracted directly from
 * `Wodonga-CBD.blend` (1:1 real meters, Three.js right-handed space: +X East, -Z North, +Y Up).
 *
 * Zero Three.js or DOM imports so the authoritative 60 Hz LAN server and the browser
 * client share 100% identical road geometry, surfaces, checkpoints, and building colliders.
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
import rawExtracted from "./extractedData.json";

interface ExtractedCbdHdData {
  totalLengthMeters: number;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  surfaceGrid: {
    minX: number;
    minZ: number;
    res: number;
    nx: number;
    nz: number;
    rle: number[];
  };
  waypoints: Array<[number, number]>;
  colliders: Array<[number, number, number]>;
}

const DATA = rawExtracted as unknown as ExtractedCbdHdData;

// Decode the compact RLE surface grid once (250 × 242 = 60,500 bytes)
let decodedSurfaceGrid: Uint8Array | null = null;
function getDecodedSurfaceGrid(): Uint8Array {
  if (decodedSurfaceGrid) return decodedSurfaceGrid;
  const { nx, nz, rle } = DATA.surfaceGrid;
  const out = new Uint8Array(nx * nz);
  let cursor = 0;
  for (let i = 0; i + 1 < rle.length; i += 2) {
    const val = rle[i];
    const count = rle[i + 1];
    const end = Math.min(out.length, cursor + count);
    out.fill(val, cursor, end);
    cursor = end;
  }
  decodedSurfaceGrid = out;
  return out;
}

const SURFACE_BY_CODE: readonly SurfaceType[] = ["grass", "path_paved", "path_dirt"];

export function createWodongaCbdHdSpatialQuery(
  scale?: Partial<ScaleOverrides>,
  waypointsOverride?: readonly TrackWaypoint[]
): SpatialQuery {
  const ws = scale?.worldScale ?? DEFAULT_SCALE_OVERRIDES.worldScale;
  const invWs = 1 / ws;
  const grid = getDecodedSurfaceGrid();
  const { minX, minZ, res, nx, nz } = DATA.surfaceGrid;
  const invRes = 1 / res;

  const wps = waypointsOverride ?? DATA.waypoints.map(([x, z]) => ({
    x: x * ws,
    y: 0,
    z: z * ws,
    halfWidth: 5.5 * ws,
    surface: "path_paved" as SurfaceType,
  }));

  return {
    getSurfaceAt(x: number, z: number): SurfaceType {
      const ux = x * invWs;
      const uz = z * invWs;
      const ix = Math.floor((ux - minX) * invRes);
      const iz = Math.floor((uz - minZ) * invRes);
      if (ix < 0 || ix >= nx || iz < 0 || iz >= nz) {
        return "grass";
      }
      return SURFACE_BY_CODE[grid[iz * nx + ix]] ?? "grass";
    },

    getGroundHeightAt(): number {
      // CBD | joined carriageways sits flat at Blender Z = 0.0 -> Three.js Y = 0.0
      return 0;
    },

    getNearestRespawn(x: number, z: number) {
      let bestIdx = 0;
      let bestDistSq = Infinity;
      for (let i = 0; i < wps.length; i++) {
        const dx = wps[i].x - x;
        const dz = wps[i].z - z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestIdx = i;
        }
      }
      const curr = wps[bestIdx];
      const next = wps[(bestIdx + 1) % wps.length];
      const fx = next.x - curr.x;
      const fz = next.z - curr.z;
      const yaw = Math.atan2(-fx, -fz);
      return { x: curr.x, y: curr.y, z: curr.z, yaw };
    },
  };
}

export function createWodongaCbdHdTrackAndQuery(scale?: Partial<ScaleOverrides>): {
  track: TrackDefinition;
  spatialQuery: SpatialQuery;
} {
  const ws = scale?.worldScale ?? DEFAULT_SCALE_OVERRIDES.worldScale;
  const tw = scale?.trackWidthScale ?? DEFAULT_SCALE_OVERRIDES.trackWidthScale;

  const waypoints: TrackWaypoint[] = DATA.waypoints.map(([x, z]) => ({
    x: Number((x * ws).toFixed(3)),
    y: 0,
    z: Number((z * ws).toFixed(3)),
    halfWidth: Number((5.2 * ws * tw).toFixed(3)),
    surface: "path_paved",
  }));

  const n = waypoints.length;

  // Compute true scaled length
  let totalLen = 0;
  for (let i = 0; i < n; i++) {
    const a = waypoints[i];
    const b = waypoints[(i + 1) % n];
    totalLen += Math.hypot(b.x - a.x, b.z - a.z);
  }

  // 12 evenly spaced anti-cheat checkpoints around the 3.47 km Grand Tour (id 0 = Start/Finish on High St South)
  const CHECKPOINT_COUNT = 12;
  const checkpoints: CheckpointDef[] = [];
  for (let c = 0; c < CHECKPOINT_COUNT; c++) {
    const idx = Math.floor((c * n) / CHECKPOINT_COUNT) % n;
    const prev = waypoints[(idx - 1 + n) % n];
    const curr = waypoints[idx];
    const next = waypoints[(idx + 1) % n];
    const fx = next.x - prev.x;
    const fz = next.z - prev.z;
    const fl = Math.hypot(fx, fz) || 1;
    checkpoints.push({
      id: c,
      center: { x: curr.x, y: curr.y, z: curr.z },
      forward: { x: Number((fx / fl).toFixed(5)), y: 0, z: Number((fz / fl).toFixed(5)) },
      width: Number((22.0 * ws * tw).toFixed(2)),
      depth: Number((5.5 * ws).toFixed(2)),
      isFinishLine: c === 0,
    });
  }

  // 8 staggered starting slots behind Checkpoint 0
  const cp0 = checkpoints[0];
  const startSlots: StartSlotDef[] = [];
  if (cp0) {
    const fwd = cp0.forward;
    const right = { x: -fwd.z, z: fwd.x };
    const startYaw = Math.atan2(-fwd.x, -fwd.z);
    for (let slot = 0; slot < 8; slot++) {
      const row = Math.floor(slot / 2);
      const side = slot % 2 === 0 ? -1 : 1;
      const backDist = (1.65 + row * 1.55) * ws;
      const latOffset = side * 0.72 * ws;
      startSlots.push({
        slotIndex: slot,
        position: {
          x: Number((cp0.center.x - fwd.x * backDist + right.x * latOffset).toFixed(3)),
          y: 0,
          z: Number((cp0.center.z - fwd.z * backDist + right.z * latOffset).toFixed(3)),
        },
        yaw: Number(startYaw.toFixed(5)),
      });
    }
  }

  // Base item pads (expanded to 16×4 RC rows in wodongaCbdHdWorldData.ts)
  const itemPads: ItemPadDef[] = [];
  for (let i = 0; i < 16; i++) {
    const idx = Math.floor(((i + 0.5) * n) / 16) % n;
    const w = waypoints[idx];
    itemPads.push({
      id: `cbd_hd_pad_${i}`,
      position: { x: w.x, y: 0.45 * ws, z: w.z },
      respawnSec: 6.0,
    });
  }

  // Boundary building / median / roundabout colliders extracted directly from Wodonga-CBD.blend
  const colliders: ColliderDef[] = DATA.colliders.map(([x, z, r], i) => ({
    id: `cbd_hd_obs_${i}`,
    kind: "circle",
    x: Number((x * ws).toFixed(2)),
    z: Number((z * ws).toFixed(2)),
    radius: Number((r * ws).toFixed(2)),
    height: Number((6.0 * ws).toFixed(2)),
    tag: "prop",
  }));

  const track: TrackDefinition = {
    id: "wodonga-cbd-hd",
    name: "Wodonga CBD — Full 3D Grand Tour",
    locationLabel: "High St · Elgin · Hovell · South · Smythe · Watson · Lawrence, Wodonga VIC",
    totalLengthMeters: Number(totalLen.toFixed(1)),
    bounds: {
      minX: DATA.bounds.minX * ws,
      maxX: DATA.bounds.maxX * ws,
      minZ: DATA.bounds.minZ * ws,
      maxZ: DATA.bounds.maxZ * ws,
    },
    waypoints,
    checkpoints,
    startSlots,
    itemPads,
    colliders,
  };

  const spatialQuery = createWodongaCbdHdSpatialQuery(scale, waypoints);
  return { track, spatialQuery };
}

export function createWodongaCbdHdTrackData(scale?: Partial<ScaleOverrides>): TrackDefinition {
  return createWodongaCbdHdTrackAndQuery(scale).track;
}
