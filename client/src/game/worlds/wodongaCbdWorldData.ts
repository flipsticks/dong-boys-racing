/**
 * Pure Node-safe playable world data for Wodonga CBD Street Circuit.
 * Zero Three.js or DOM imports so both the authoritative 60 Hz LAN server
 * and the browser client share identical physics, surfaces, ramps, boost strips,
 * static & deterministic dynamic hazards, and shortcut cone gaps.
 */

import {
  DEFAULT_SCALE_OVERRIDES,
  type BoostStripDef,
  type DynamicTrackHazardDef,
  type ItemPadDef,
  type ScaleOverrides,
  type StartSlotDef,
  type StaticTrackHazardDef,
  type SurfaceType,
  type TrackDefinition,
  type TrackRampDef,
  type TrackWaypoint,
} from "@dbr/shared";
import { createWodongaCbdTrackAndQuery } from "../../map/wodongaCbd/trackData";
import type { ProvingGroundData } from "../../gameplay/sim/provingGround";
import { sampleTrackRamp } from "../../gameplay/sim/trackMechanics";
import type { PlayableWorldData } from "./registry";

/** Half-width (m) of the street-circuit lane inside the RC witch's hats on Wodonga CBD. */
export const CBD_LANE_HALF_WIDTH = 4.2;

function addRange(set: Set<number>, start: number, end: number): void {
  for (let i = start; i <= end; i++) set.add(i);
}

function normDir(dx: number, dz: number): { dirX: number; dirZ: number } {
  const len = Math.hypot(dx, dz) || 1;
  return {
    dirX: Number((dx / len).toFixed(4)),
    dirZ: Number((dz / len).toFixed(4)),
  };
}

export function createWodongaCbdWorldData(scale?: Partial<ScaleOverrides>): PlayableWorldData {
  const ws = scale?.worldScale ?? DEFAULT_SCALE_OVERRIDES.worldScale;
  const { track: baseTrack, spatialQuery } = createWodongaCbdTrackAndQuery(scale);
  const n = baseTrack.waypoints.length;

  const waypoints: TrackWaypoint[] = baseTrack.waypoints.map((w) => ({
    ...w,
    halfWidth: CBD_LANE_HALF_WIDTH,
    surface: "path_paved",
  }));

  // Compute smooth forward & right-normal at each waypoint
  const normals: Array<{ rx: number; rz: number; fx: number; fz: number }> = [];
  for (let i = 0; i < n; i++) {
    const prev = waypoints[(i - 1 + n) % n];
    const next = waypoints[(i + 1) % n];
    const fx = next.x - prev.x;
    const fz = next.z - prev.z;
    const len = Math.hypot(fx, fz) || 1;
    normals.push({
      fx: fx / len,
      fz: fz / len,
      rx: -fz / len,
      rz: fx / len,
    });
  }

  // Helper to place track features relative to a waypoint & signed lateral offset
  const atWaypoint = (wpIdx: number, lat = 0) => {
    const idx = ((wpIdx % n) + n) % n;
    const w = waypoints[idx];
    const nm = normals[idx];
    return {
      x: Number((w.x + nm.rx * lat * ws).toFixed(3)),
      z: Number((w.z + nm.rz * lat * ws).toFixed(3)),
      dirX: Number(nm.fx.toFixed(4)),
      dirZ: Number(nm.fz.toFixed(4)),
    };
  };

  // Tight RC-scaled 8-car staggered starting grid behind Checkpoint 0 on High St
  const cp0 = baseTrack.checkpoints[0];
  const startSlots: StartSlotDef[] = [];
  if (cp0) {
    const fwd = cp0.forward;
    const right = { x: -fwd.z, z: fwd.x };
    const startYaw = Math.atan2(-fwd.x, -fwd.z);
    for (let slot = 0; slot < 8; slot++) {
      const row = Math.floor(slot / 2);
      const side = slot % 2 === 0 ? -1 : 1;
      const backDist = 1.65 + row * 1.55;
      const latOffset = side * 0.68;
      const sx = cp0.center.x - fwd.x * backDist + right.x * latOffset;
      const sz = cp0.center.z - fwd.z * backDist + right.z * latOffset;
      const sy = spatialQuery.getGroundHeightAt(sx, sz);
      startSlots.push({
        slotIndex: slot,
        position: { x: Number(sx.toFixed(3)), y: Number(sy.toFixed(3)), z: Number(sz.toFixed(3)) },
        yaw: Number(startYaw.toFixed(5)),
      });
    }
  }

  // 8 rows of 4 RC-spaced floating Aussie Esky item pads along High St, Elgin Blvd, Hovell St & Roundabouts
  const itemPads: ItemPadDef[] = [];
  const padFracs = [0.09, 0.21, 0.33, 0.45, 0.57, 0.69, 0.81, 0.92];
  padFracs.forEach((frac, rowIdx) => {
    const wpIdx = Math.floor(frac * n) % n;
    const curr = waypoints[wpIdx];
    const norm = normals[wpIdx];
    const cols = 4;
    for (let c = 0; c < cols; c++) {
      const offset = (c - (cols - 1) / 2) * 1.25;
      const px = curr.x + norm.rx * offset;
      const pz = curr.z + norm.rz * offset;
      const py = spatialQuery.getGroundHeightAt(px, pz);
      itemPads.push({
        id: `cbd_esky_r${rowIdx}_c${c}`,
        position: { x: Number(px.toFixed(3)), y: Number(py.toFixed(3)), z: Number(pz.toFixed(3)) },
        respawnSec: 6.0,
      });
    }
  });

  // Interactive Boost Strips (7 pads across 6 express zones)
  const boostStrips: BoostStripDef[] = [
    {
      id: "cbd_boost_high_bus",
      ...atWaypoint(9, -2.2),
      length: 6.0,
      width: 2.2,
      boostSec: 0.85,
      boostMult: 1.28,
      velocityKick: 3.8,
      cooldownSec: 1.2,
      style: "bus_lane",
    },
    {
      id: "cbd_boost_opp_carriageway",
      x: Number((-75.8 * ws).toFixed(3)),
      z: Number((-38.0 * ws).toFixed(3)),
      dirX: 0,
      dirZ: -1,
      length: 6.5,
      width: 2.4,
      boostSec: 0.9,
      boostMult: 1.3,
      velocityKick: 4.0,
      cooldownSec: 1.2,
      style: "bus_lane",
    },
    {
      id: "cbd_boost_elgin_bike",
      ...atWaypoint(84, -3.3),
      length: 6.0,
      width: 1.6,
      boostSec: 0.8,
      boostMult: 1.28,
      velocityKick: 3.5,
      cooldownSec: 1.2,
      style: "bike_lane",
    },
    {
      id: "cbd_boost_council",
      ...atWaypoint(155, -2.3),
      length: 5.5,
      width: 2.2,
      boostSec: 0.8,
      boostMult: 1.28,
      velocityKick: 3.5,
      cooldownSec: 1.2,
      style: "bus_lane",
    },
    {
      id: "cbd_boost_cube_plaza",
      x: Number((-6.0 * ws).toFixed(3)),
      z: Number((126.0 * ws).toFixed(3)),
      ...normDir(-0.36, 0.93),
      length: 4.5,
      width: 2.0,
      boostSec: 0.75,
      boostMult: 1.26,
      velocityKick: 3.2,
      cooldownSec: 1.2,
      style: "brick_apex",
    },
    {
      id: "cbd_boost_lawrence_apex1",
      ...atWaypoint(207, 2.6),
      length: 5.2,
      width: 2.0,
      boostSec: 0.75,
      boostMult: 1.26,
      velocityKick: 3.2,
      cooldownSec: 1.2,
      style: "brick_apex",
    },
    {
      id: "cbd_boost_lawrence_apex2",
      ...atWaypoint(219, 2.6),
      length: 5.2,
      width: 2.0,
      boostSec: 0.75,
      boostMult: 1.26,
      velocityKick: 3.2,
      cooldownSec: 1.2,
      style: "brick_apex",
    },
  ];

  // Interactive Launch Ramps (4)
  const ramps: TrackRampDef[] = [
    {
      id: "cbd_ramp_roadworks",
      ...atWaypoint(55, 1.2),
      length: 3.4,
      width: 3.0,
      height: 0.76,
      launchAngleRad: 0.35,
      minLaunchVy: 5.4,
      maxLaunchVy: 6.5,
      minEntrySpeed: 7.0,
      style: "roadworks_plate",
    },
    {
      id: "cbd_ramp_mann_curb",
      x: Number((29.5 * ws).toFixed(3)),
      z: Number((-163.0 * ws).toFixed(3)),
      ...normDir(0.88, 0.48),
      length: 2.0,
      width: 2.4,
      height: 0.4,
      launchAngleRad: 0.28,
      minLaunchVy: 3.6,
      maxLaunchVy: 4.6,
      minEntrySpeed: 5.5,
      style: "curb_hop",
    },
    {
      id: "cbd_ramp_palm_rab",
      x: Number((121.6 * ws).toFixed(3)),
      z: Number((-104.2 * ws).toFixed(3)),
      ...normDir(-0.62, 0.78),
      length: 2.4,
      width: 2.2,
      height: 0.52,
      launchAngleRad: 0.31,
      minLaunchVy: 4.4,
      maxLaunchVy: 5.5,
      minEntrySpeed: 6.0,
      style: "brick_wedge",
    },
    {
      id: "cbd_ramp_watertower",
      ...atWaypoint(228, 0.9),
      length: 3.4,
      width: 3.4,
      height: 0.74,
      launchAngleRad: 0.35,
      minLaunchVy: 5.4,
      maxLaunchVy: 6.5,
      minEntrySpeed: 7.0,
      style: "tabletop",
    },
  ];

  // Static Road Hazards (3)
  const staticHazards: StaticTrackHazardDef[] = [
    {
      id: "cbd_grate_a",
      kind: "drain_grate",
      ...atWaypoint(16, -2.0),
      length: 5.2,
      width: 2.2,
      speedMult: 0.84,
      gripMult: 0.62,
    },
    {
      id: "cbd_grate_b",
      kind: "drain_grate",
      ...atWaypoint(20, 2.0),
      length: 5.2,
      width: 2.2,
      speedMult: 0.84,
      gripMult: 0.62,
    },
    {
      id: "cbd_puddle_cube",
      kind: "puddle",
      ...atWaypoint(180, 0),
      length: 4.8,
      width: 3.2,
      speedMult: 0.88,
      gripMult: 0.5,
    },
  ];

  // Deterministic Dynamic Environmental Hazards (2)
  const dynamicHazards: DynamicTrackHazardDef[] = [
    {
      id: "cbd_espresso_mann",
      kind: "espresso_cart",
      x1: 19.5 * ws,
      z1: -166.0 * ws,
      x2: 28.5 * ws,
      z2: -152.0 * ws,
      periodSec: 5.6,
      phaseOffsetSec: 0.5,
      endPauseFrac: 0.16,
      radius: 0.72,
      height: 1.1,
      impact: "bump_slow",
    },
    {
      id: "cbd_sweeper_hovell",
      kind: "street_sweeper",
      x1: 84.4 * ws,
      z1: -57.0 * ws,
      x2: 17.7 * ws,
      z2: 67.0 * ws,
      periodSec: 28.0,
      phaseOffsetSec: 2.0,
      endPauseFrac: 0.05,
      radius: 1.05,
      height: 1.25,
      impact: "spinout_short",
    },
  ];

  const track: TrackDefinition = {
    ...baseTrack,
    waypoints,
    startSlots: startSlots.length > 0 ? startSlots : baseTrack.startSlots,
    itemPads,
    ramps,
    boostStrips,
    staticHazards,
    dynamicHazards,
  };

  // O(1) local-window waypoint lookup with full-scan fallback
  function getClosestWaypointIndex(x: number, z: number, hintIdx?: number): number {
    if (hintIdx !== undefined) {
      const baseHint = ((Math.trunc(hintIdx) % n) + n) % n;
      let bestIdx = baseHint;
      let bestDistSq = Infinity;
      for (let offset = -8; offset <= 8; offset++) {
        const idx = (baseHint + offset + n) % n;
        const w = waypoints[idx];
        const dx = w.x - x;
        const dz = w.z - z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestIdx = idx;
        }
      }
      if (bestDistSq < 144) {
        return bestIdx;
      }
    }

    let bestIdx = 0;
    let bestDistSq = Infinity;
    for (let i = 0; i < n; i++) {
      const w = waypoints[i];
      const dx = w.x - x;
      const dz = w.z - z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  const worldData: ProvingGroundData = {
    track,
    patches: [],
    arenaHalfWidth: Math.max(Math.abs(track.bounds.minX), Math.abs(track.bounds.maxX)),
    arenaHalfDepth: Math.max(Math.abs(track.bounds.minZ), Math.abs(track.bounds.maxZ)),
    getSurfaceAt(x: number, z: number, currentY?: number): SurfaceType {
      return spatialQuery.getSurfaceAt(x, z, currentY);
    },
    getHeightAt(x: number, z: number, currentY?: number): number {
      return spatialQuery.getGroundHeightAt(x, z, currentY);
    },
    getNearestRespawn(x: number, z: number) {
      const r = spatialQuery.getNearestRespawn(x, z);
      return { position: { x: r.x, y: r.y, z: r.z }, yaw: r.yaw };
    },
    getClosestWaypointIndex,
  };

  // Suppress edge cones at High St opposite carriageway, Mann Central forecourt, and Cube Plaza openings
  const shortcutConeGapIndices = new Set<number>();
  addRange(shortcutConeGapIndices, 31, 33);
  addRange(shortcutConeGapIndices, 43, 45);
  addRange(shortcutConeGapIndices, 88, 91);
  addRange(shortcutConeGapIndices, 100, 102);
  addRange(shortcutConeGapIndices, 171, 177);
  addRange(shortcutConeGapIndices, 188, 191);

  return {
    trackId: "wodonga-cbd",
    worldData,
    normals,
    laneHalfWidth: CBD_LANE_HALF_WIDTH,
    roadLift: 0,
    shortcutConeGapIndices,
  };
}
