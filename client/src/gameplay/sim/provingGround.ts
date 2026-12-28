import type {
  CheckpointDef,
  ColliderDef,
  ItemPadDef,
  StartSlotDef,
  SurfaceType,
  TrackDefinition,
  TrackWaypoint,
  Vec3,
} from "@dbr/shared";
import type { ProvingGroundQuery } from "./types";

/**
 * Simple, wide Proving Ground loop designed specifically for physics & gameplay
 * iteration (no full Belvoir Park geometry needed yet):
 *  - Wide 16m rounded-kidney test circuit (~420m perimeter)
 *  - Clearly distinct road surface zones so the HUD Grip Meter reacts clearly:
 *      * Paved tarmac straight & hairpins (100% grip)
 *      * Dirt drift sweep on the East bend (80% grip)
 *      * Timber boardwalk chicane on the North stretch (92% grip)
 *      * Meadow grass apron everywhere off-track (58% grip)
 *      * Loose Sand grip-test pad inside the West infield (40% grip)
 *  - Generous perimeter fence colliders so cars bounce cleanly and never fall off.
 */

export interface GripTestPatch {
  id: string;
  label: string;
  surface: SurfaceType;
  x: number;
  z: number;
  width: number;
  depth: number;
}

export interface ProvingGroundData extends ProvingGroundQuery {
  patches: GripTestPatch[];
  arenaHalfWidth: number;
  arenaHalfDepth: number;
}

const WAYPOINT_COUNT = 72;
const LANE_HALF_WIDTH = 9.0; // Wide 18m road for comfortable drift & power-up testing

/**
 * Smooth parametric kidney/stadium loop in XZ (right-handed: +X East, -Z North).
 * Counter-clockwise racing direction so starting at (0, +58) heading +X / curving -Z feels natural.
 */
function sampleLoopPoint(t: number): { x: number; z: number } {
  const angle = t * Math.PI * 2;
  // Slightly asymmetric stadium with a sweeping east bend and gentle north chicane
  const rx = 74 + 10 * Math.cos(angle * 2);
  const rz = 48 + 7 * Math.sin(angle * 3);
  const x = Math.cos(angle) * rx;
  const z = Math.sin(angle) * rz;
  return { x, z };
}

function surfaceForIndex(index: number, total: number): SurfaceType {
  const u = index / total;
  // East sweeping curve (~0.06..0.28): Dirt drift zone
  if (u >= 0.06 && u <= 0.27) return "path_dirt";
  // North-west timber boardwalk test stretch (~0.56..0.72)
  if (u >= 0.56 && u <= 0.72) return "boardwalk";
  return "path_paved";
}

export function createProvingGround(): ProvingGroundData {
  const waypoints: TrackWaypoint[] = [];
  for (let i = 0; i < WAYPOINT_COUNT; i++) {
    const pt = sampleLoopPoint(i / WAYPOINT_COUNT);
    waypoints.push({
      x: pt.x,
      y: 0,
      z: pt.z,
      halfWidth: LANE_HALF_WIDTH,
      surface: surfaceForIndex(i, WAYPOINT_COUNT),
    });
  }

  let totalLengthMeters = 0;
  for (let i = 0; i < waypoints.length; i++) {
    const a = waypoints[i];
    const b = waypoints[(i + 1) % waypoints.length];
    totalLengthMeters += Math.hypot(b.x - a.x, b.z - a.z);
  }

  // 8 ordered checkpoints around the loop (index 0 = start/finish line on the South straight)
  const startWpIdx = Math.floor(WAYPOINT_COUNT * 0.75); // Bottom-center (x ≈ 0, z ≈ -55 or +55)
  // Re-order waypoints so index 0 is right at the start/finish straight!
  const orderedWaypoints: TrackWaypoint[] = [];
  for (let i = 0; i < WAYPOINT_COUNT; i++) {
    orderedWaypoints.push(waypoints[(startWpIdx + i) % WAYPOINT_COUNT]);
  }

  const checkpointCount = 8;
  const checkpoints: CheckpointDef[] = [];
  for (let c = 0; c < checkpointCount; c++) {
    const wpIdx = Math.floor((c / checkpointCount) * WAYPOINT_COUNT);
    const curr = orderedWaypoints[wpIdx];
    const next = orderedWaypoints[(wpIdx + 1) % WAYPOINT_COUNT];
    const dx = next.x - curr.x;
    const dz = next.z - curr.z;
    const len = Math.hypot(dx, dz) || 1;
    checkpoints.push({
      id: c,
      center: { x: curr.x, y: 0, z: curr.z },
      forward: { x: dx / len, y: 0, z: dz / len },
      width: LANE_HALF_WIDTH * 2.5,
      depth: 10,
      isFinishLine: c === 0,
    });
  }

  // 4 staggered starting grid slots just behind checkpoint 0
  const startSlots: StartSlotDef[] = [];
  for (let s = 0; s < 4; s++) {
    const backIdx = (WAYPOINT_COUNT - 2 - Math.floor(s / 2) * 2) % WAYPOINT_COUNT;
    const wp = orderedWaypoints[backIdx];
    const next = orderedWaypoints[(backIdx + 1) % WAYPOINT_COUNT];
    const dx = next.x - wp.x;
    const dz = next.z - wp.z;
    const len = Math.hypot(dx, dz) || 1;
    const fx = dx / len;
    const fz = dz / len;
    // Right vector in Three.js (+Y up, forward = (fx, fz)): right = (-fz, fx)
    const rx = -fz;
    const rz = fx;
    const lateral = s % 2 === 0 ? -3.0 : 3.0;
    // Canonical yaw: forward = (-sin(yaw), -cos(yaw)) => yaw = atan2(-fx, -fz)
    const yaw = Math.atan2(-fx, -fz);
    startSlots.push({
      slotIndex: s,
      position: {
        x: wp.x + rx * lateral,
        y: 0,
        z: wp.z + rz * lateral,
      },
      yaw,
    });
  }

  // 2 rows of 4 item pads across the track (8 floating '?' crates total)
  const itemPads: ItemPadDef[] = [];
  const padWaypoints = [
    Math.floor(WAYPOINT_COUNT * 0.14),
    Math.floor(WAYPOINT_COUNT * 0.46),
    Math.floor(WAYPOINT_COUNT * 0.78),
  ];
  let padCounter = 0;
  for (const wpIdx of padWaypoints) {
    const wp = orderedWaypoints[wpIdx];
    const next = orderedWaypoints[(wpIdx + 1) % WAYPOINT_COUNT];
    const dx = next.x - wp.x;
    const dz = next.z - wp.z;
    const len = Math.hypot(dx, dz) || 1;
    const rx = -dz / len;
    const rz = dx / len;
    for (const offset of [-4.2, 0, 4.2]) {
      padCounter++;
      itemPads.push({
        id: `pad_${padCounter}`,
        position: {
          x: wp.x + rx * offset,
          y: 0.9,
          z: wp.z + rz * offset,
        },
        respawnSec: 4.5,
      });
    }
  }

  // Extra infield surface test pads so the player can drive straight onto Sand/Dirt/Timber anytime!
  const patches: GripTestPatch[] = [
    {
      id: "patch_sand",
      label: "LOOSE SAND (40% GRIP)",
      surface: "sand_playground",
      x: -22,
      z: 0,
      width: 30,
      depth: 22,
    },
    {
      id: "patch_dirt",
      label: "DIRT PAD (80% GRIP)",
      surface: "path_dirt",
      x: 22,
      z: 0,
      width: 30,
      depth: 22,
    },
  ];

  // Outer perimeter fence colliders (generous 240m × 170m arena)
  const arenaHalfWidth = 118;
  const arenaHalfDepth = 84;
  const colliders: ColliderDef[] = [
    {
      id: "fence_north",
      kind: "segment",
      x1: -arenaHalfWidth,
      z1: -arenaHalfDepth,
      x2: arenaHalfWidth,
      z2: -arenaHalfDepth,
      thickness: 1.5,
      height: 2.2,
      tag: "fence",
    },
    {
      id: "fence_south",
      kind: "segment",
      x1: arenaHalfWidth,
      z1: arenaHalfDepth,
      x2: -arenaHalfWidth,
      z2: arenaHalfDepth,
      thickness: 1.5,
      height: 2.2,
      tag: "fence",
    },
    {
      id: "fence_east",
      kind: "segment",
      x1: arenaHalfWidth,
      z1: -arenaHalfDepth,
      x2: arenaHalfWidth,
      z2: arenaHalfDepth,
      thickness: 1.5,
      height: 2.2,
      tag: "fence",
    },
    {
      id: "fence_west",
      kind: "segment",
      x1: -arenaHalfWidth,
      z1: arenaHalfDepth,
      x2: -arenaHalfWidth,
      z2: -arenaHalfDepth,
      thickness: 1.5,
      height: 2.2,
      tag: "fence",
    },
  ];

  const track: TrackDefinition = {
    id: "proving_ground_v1",
    name: "RC Proving Ground",
    locationLabel: "Physics & Power-Up Sandbox",
    totalLengthMeters,
    bounds: {
      minX: -arenaHalfWidth,
      maxX: arenaHalfWidth,
      minZ: -arenaHalfDepth,
      maxZ: arenaHalfDepth,
    },
    waypoints: orderedWaypoints,
    checkpoints,
    startSlots,
    itemPads,
    colliders,
  };

  function getClosestWaypointIndex(x: number, z: number): number {
    let bestIdx = 0;
    let bestDistSq = Infinity;
    for (let i = 0; i < orderedWaypoints.length; i++) {
      const wp = orderedWaypoints[i];
      const dx = x - wp.x;
      const dz = z - wp.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  function getSurfaceAt(x: number, z: number): SurfaceType {
    // Check explicit infield grip-test patches first
    for (const p of patches) {
      if (
        Math.abs(x - p.x) <= p.width * 0.5 &&
        Math.abs(z - p.z) <= p.depth * 0.5
      ) {
        return p.surface;
      }
    }

    // Distance to closest segment of the main test loop
    let minDistSq = Infinity;
    let bestSurface: SurfaceType = "path_paved";
    let bestHalfWidth = LANE_HALF_WIDTH;

    for (let i = 0; i < orderedWaypoints.length; i++) {
      const a = orderedWaypoints[i];
      const b = orderedWaypoints[(i + 1) % orderedWaypoints.length];
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const abLenSq = abx * abx + abz * abz || 1;
      const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / abLenSq));
      const px = a.x + abx * t;
      const pz = a.z + abz * t;
      const dSq = (x - px) * (x - px) + (z - pz) * (z - pz);
      if (dSq < minDistSq) {
        minDistSq = dSq;
        bestSurface = a.surface;
        bestHalfWidth = a.halfWidth;
      }
    }

    if (minDistSq <= bestHalfWidth * bestHalfWidth) {
      return bestSurface;
    }
    return "grass";
  }

  function getHeightAt(_x: number, _z: number): number {
    return 0;
  }

  function getNearestRespawn(x: number, z: number): { position: Vec3; yaw: number } {
    const idx = getClosestWaypointIndex(x, z);
    const wp = orderedWaypoints[idx];
    const next = orderedWaypoints[(idx + 1) % orderedWaypoints.length];
    const dx = next.x - wp.x;
    const dz = next.z - wp.z;
    const len = Math.hypot(dx, dz) || 1;
    const yaw = Math.atan2(-(dx / len), -(dz / len));
    return {
      position: { x: wp.x, y: 0.2, z: wp.z },
      yaw,
    };
  }

  return {
    track,
    patches,
    arenaHalfWidth,
    arenaHalfDepth,
    getSurfaceAt,
    getHeightAt,
    getNearestRespawn,
    getClosestWaypointIndex,
  };
}
