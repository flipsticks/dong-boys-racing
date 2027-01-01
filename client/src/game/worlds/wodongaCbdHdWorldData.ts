/**
 * Pure Node-safe playable world data for **Wodonga CBD — Full 3D Grand Tour (`wodonga-cbd-hd`)**.
 * Zero Three.js or DOM imports so the authoritative 60 Hz LAN server and browser client
 * share 100% identical roads, surfaces, ramps, boost strips, hazards, and shortcut gateways.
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
import { createWodongaCbdHdTrackAndQuery } from "../../map/wodongaCbdHd/trackData";
import type { ProvingGroundData } from "../../gameplay/sim/provingGround";
import type { PlayableWorldData } from "./registry";

/** Half-width (m) of the street-circuit lane inside the RC witch's hats on the 3D CBD Grand Tour. */
export const CBD_HD_LANE_HALF_WIDTH = 4.6;

function addRange(set: Set<number>, start: number, end: number): void {
  for (let i = start; i <= end; i++) set.add(i);
}

export function createWodongaCbdHdWorldData(scale?: Partial<ScaleOverrides>): PlayableWorldData {
  const ws = scale?.worldScale ?? DEFAULT_SCALE_OVERRIDES.worldScale;
  const { track: baseTrack, spatialQuery } = createWodongaCbdHdTrackAndQuery(scale);
  const n = baseTrack.waypoints.length; // 360 waypoints (~9.64m spacing)

  const waypoints: TrackWaypoint[] = baseTrack.waypoints.map((w) => ({
    ...w,
    halfWidth: CBD_HD_LANE_HALF_WIDTH * ws,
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

  // Tight RC-scaled 8-car staggered starting grid behind Checkpoint 0 on High St South
  const cp0 = baseTrack.checkpoints[0];
  const startSlots: StartSlotDef[] = [];
  if (cp0) {
    const fwd = cp0.forward;
    const right = { x: -fwd.z, z: fwd.x };
    const startYaw = Math.atan2(-fwd.x, -fwd.z);
    for (let slot = 0; slot < 8; slot++) {
      const row = Math.floor(slot / 2);
      const side = slot % 2 === 0 ? -1 : 1;
      const backDist = (1.65 + row * 1.55) * ws;
      const latOffset = side * 0.68 * ws;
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

  // 16 rows of 4 RC-spaced floating Aussie Esky item pads (~every 215m across all 8 streets)
  const itemPads: ItemPadDef[] = [];
  for (let rowIdx = 0; rowIdx < 16; rowIdx++) {
    const frac = (rowIdx + 0.45) / 16;
    const wpIdx = Math.floor(frac * n) % n;
    const curr = waypoints[wpIdx];
    const norm = normals[wpIdx];
    const cols = 4;
    for (let c = 0; c < cols; c++) {
      const offset = (c - (cols - 1) / 2) * 1.25 * ws;
      const px = curr.x + norm.rx * offset;
      const pz = curr.z + norm.rz * offset;
      const py = spatialQuery.getGroundHeightAt(px, pz);
      itemPads.push({
        id: `cbd_hd_esky_r${rowIdx}_c${c}`,
        position: { x: Number(px.toFixed(3)), y: Number(py.toFixed(3)), z: Number(pz.toFixed(3)) },
        respawnSec: 6.0,
      });
    }
  }

  // 12 Express Boost Strips across High St, Elgin Blvd, Hovell St, South St, Smythe St, Watson St & Lawrence St
  const boostStrips: BoostStripDef[] = [
    // High St northbound express bus lane (past Chemist Warehouse & Charcoal Chicken)
    {
      id: "cbdhd_boost_high_1",
      ...atWaypoint(12, -1.6),
      length: 6.5,
      width: 2.3,
      boostSec: 0.9,
      boostMult: 1.3,
      velocityKick: 4.0,
      cooldownSec: 1.1,
      style: "bus_lane",
    },
    // High St Zambrero sprint
    {
      id: "cbdhd_boost_high_2",
      ...atWaypoint(28, 1.5),
      length: 6.0,
      width: 2.2,
      boostSec: 0.85,
      boostMult: 1.28,
      velocityKick: 3.8,
      cooldownSec: 1.1,
      style: "chevron_pad",
    },
    // Elgin Blvd East bike lane (past Blind Freddy's & Henri's Bakery)
    {
      id: "cbdhd_boost_elgin_e",
      ...atWaypoint(48, -1.8),
      length: 6.5,
      width: 2.0,
      boostSec: 0.9,
      boostMult: 1.3,
      velocityKick: 3.8,
      cooldownSec: 1.1,
      style: "bike_lane",
    },
    // Hovell St North past Kmart
    {
      id: "cbdhd_boost_hovell_n",
      ...atWaypoint(72, 0),
      length: 7.0,
      width: 2.4,
      boostSec: 0.95,
      boostMult: 1.32,
      velocityKick: 4.2,
      cooldownSec: 1.1,
      style: "bus_lane",
    },
    // South St East straight (Coles / Indie School)
    {
      id: "cbdhd_boost_south_e",
      ...atWaypoint(102, 0),
      length: 7.0,
      width: 2.4,
      boostSec: 0.95,
      boostMult: 1.32,
      velocityKick: 4.2,
      cooldownSec: 1.1,
      style: "bus_lane",
    },
    // South St West straight after Church St Roundabout
    {
      id: "cbdhd_boost_south_w",
      ...atWaypoint(136, -1.4),
      length: 6.5,
      width: 2.2,
      boostSec: 0.9,
      boostMult: 1.3,
      velocityKick: 4.0,
      cooldownSec: 1.1,
      style: "chevron_pad",
    },
    // Smythe St North (Petstock & Total Tools)
    {
      id: "cbdhd_boost_smythe_n",
      ...atWaypoint(168, 0),
      length: 6.0,
      width: 2.2,
      boostSec: 0.85,
      boostMult: 1.28,
      velocityKick: 3.6,
      cooldownSec: 1.1,
      style: "bike_lane",
    },
    // Elgin Blvd West past Bargain, Liquorland & ALDI
    {
      id: "cbdhd_boost_elgin_w",
      ...atWaypoint(196, 1.4),
      length: 6.5,
      width: 2.2,
      boostSec: 0.9,
      boostMult: 1.3,
      velocityKick: 4.0,
      cooldownSec: 1.1,
      style: "bus_lane",
    },
    // Watson St flat-out straight (twin boost zone!)
    {
      id: "cbdhd_boost_watson_1",
      ...atWaypoint(225, -1.2),
      length: 7.5,
      width: 2.5,
      boostSec: 1.0,
      boostMult: 1.34,
      velocityKick: 4.4,
      cooldownSec: 1.1,
      style: "bus_lane",
    },
    {
      id: "cbdhd_boost_watson_2",
      ...atWaypoint(246, 1.2),
      length: 7.5,
      width: 2.5,
      boostSec: 1.0,
      boostMult: 1.34,
      velocityKick: 4.4,
      cooldownSec: 1.1,
      style: "chevron_pad",
    },
    // Lawrence St 850m Back Straight (twin turbo strips!)
    {
      id: "cbdhd_boost_lawrence_1",
      ...atWaypoint(278, 0),
      length: 8.0,
      width: 2.6,
      boostSec: 1.0,
      boostMult: 1.34,
      velocityKick: 4.5,
      cooldownSec: 1.1,
      style: "bus_lane",
    },
    {
      id: "cbdhd_boost_lawrence_2",
      ...atWaypoint(314, -1.4),
      length: 8.0,
      width: 2.6,
      boostSec: 1.0,
      boostMult: 1.34,
      velocityKick: 4.5,
      cooldownSec: 1.1,
      style: "chevron_pad",
    },
    // Lawrence / High St Oval Roundabout exit brick apex
    {
      id: "cbdhd_boost_oval_apex",
      ...atWaypoint(344, 1.2),
      length: 6.0,
      width: 2.2,
      boostSec: 0.85,
      boostMult: 1.3,
      velocityKick: 3.8,
      cooldownSec: 1.1,
      style: "brick_apex",
    },
  ];

  // 7 Exciting Launch Ramps (Spacebar mid-air 360° barrel-roll trick -> landing boost!)
  const ramps: TrackRampDef[] = [
    {
      id: "cbdhd_ramp_high",
      ...atWaypoint(21, 1.4),
      length: 3.4,
      width: 3.0,
      height: 0.72,
      launchAngleRad: 0.34,
      minLaunchVy: 5.2,
      maxLaunchVy: 6.4,
      minEntrySpeed: 7.0,
      style: "roadworks_plate",
    },
    {
      id: "cbdhd_ramp_kmart",
      ...atWaypoint(79, 0.8),
      length: 3.6,
      width: 3.2,
      height: 0.76,
      launchAngleRad: 0.35,
      minLaunchVy: 5.4,
      maxLaunchVy: 6.6,
      minEntrySpeed: 7.0,
      style: "tabletop",
    },
    {
      id: "cbdhd_ramp_church_exit",
      ...atWaypoint(126, 0),
      length: 3.2,
      width: 3.0,
      height: 0.68,
      launchAngleRad: 0.33,
      minLaunchVy: 5.0,
      maxLaunchVy: 6.2,
      minEntrySpeed: 6.8,
      style: "brick_wedge",
    },
    {
      id: "cbdhd_ramp_smythe",
      ...atWaypoint(174, -1.0),
      length: 2.8,
      width: 2.8,
      height: 0.58,
      launchAngleRad: 0.31,
      minLaunchVy: 4.5,
      maxLaunchVy: 5.6,
      minEntrySpeed: 6.2,
      style: "curb_hop",
    },
    {
      id: "cbdhd_ramp_watson",
      ...atWaypoint(236, 0),
      length: 3.8,
      width: 3.4,
      height: 0.8,
      launchAngleRad: 0.36,
      minLaunchVy: 5.6,
      maxLaunchVy: 6.8,
      minEntrySpeed: 7.2,
      style: "tabletop",
    },
    {
      id: "cbdhd_ramp_lawrence",
      ...atWaypoint(296, 0.8),
      length: 3.8,
      width: 3.4,
      height: 0.82,
      launchAngleRad: 0.36,
      minLaunchVy: 5.6,
      maxLaunchVy: 6.8,
      minEntrySpeed: 7.2,
      style: "roadworks_plate",
    },
    {
      id: "cbdhd_ramp_finish_sprint",
      ...atWaypoint(351, 0),
      length: 3.2,
      width: 3.0,
      height: 0.7,
      launchAngleRad: 0.34,
      minLaunchVy: 5.2,
      maxLaunchVy: 6.3,
      minEntrySpeed: 7.0,
      style: "brick_wedge",
    },
  ];

  // 5 Static Road Hazards (off-center grates & puddles so alert drivers can pick the dry line)
  const staticHazards: StaticTrackHazardDef[] = [
    {
      id: "cbdhd_grate_high",
      kind: "drain_grate",
      ...atWaypoint(16, 1.9),
      length: 5.2,
      width: 2.2,
      speedMult: 0.84,
      gripMult: 0.62,
    },
    {
      id: "cbdhd_puddle_elgin_e",
      kind: "puddle",
      ...atWaypoint(54, 1.6),
      length: 5.0,
      width: 3.0,
      speedMult: 0.88,
      gripMult: 0.52,
    },
    {
      id: "cbdhd_grate_south",
      kind: "drain_grate",
      ...atWaypoint(110, -1.8),
      length: 5.2,
      width: 2.2,
      speedMult: 0.84,
      gripMult: 0.62,
    },
    {
      id: "cbdhd_puddle_aldi",
      kind: "puddle",
      ...atWaypoint(204, -1.5),
      length: 5.0,
      width: 3.2,
      speedMult: 0.88,
      gripMult: 0.52,
    },
    {
      id: "cbdhd_grate_lawrence",
      kind: "drain_grate",
      ...atWaypoint(286, -1.8),
      length: 5.4,
      width: 2.2,
      speedMult: 0.84,
      gripMult: 0.62,
    },
  ];

  // 4 Deterministic Moving Hazards (zero RNG -> 100% LAN synchronized!)
  const makeCrossTrackHazard = (
    id: string,
    kind: DynamicTrackHazardDef["kind"],
    wpIdx: number,
    halfSpan: number,
    periodSec: number,
    phaseOffsetSec: number,
    radius: number,
    impact: DynamicTrackHazardDef["impact"]
  ): DynamicTrackHazardDef => {
    const w = waypoints[wpIdx % n];
    const nm = normals[wpIdx % n];
    return {
      id,
      kind,
      x1: Number((w.x - nm.rx * halfSpan * ws).toFixed(2)),
      z1: Number((w.z - nm.rz * halfSpan * ws).toFixed(2)),
      x2: Number((w.x + nm.rx * halfSpan * ws).toFixed(2)),
      z2: Number((w.z + nm.rz * halfSpan * ws).toFixed(2)),
      periodSec,
      phaseOffsetSec,
      endPauseFrac: 0.14,
      radius,
      height: 1.15,
      impact,
    };
  };

  const makePatrolHazard = (
    id: string,
    kind: DynamicTrackHazardDef["kind"],
    wpStart: number,
    wpEnd: number,
    lat: number,
    periodSec: number,
    phaseOffsetSec: number
  ): DynamicTrackHazardDef => {
    const a = atWaypoint(wpStart, lat);
    const b = atWaypoint(wpEnd, lat);
    return {
      id,
      kind,
      x1: a.x,
      z1: a.z,
      x2: b.x,
      z2: b.z,
      periodSec,
      phaseOffsetSec,
      endPauseFrac: 0.06,
      radius: 1.05,
      height: 1.25,
      impact: "spinout_short",
    };
  };

  const dynamicHazards: DynamicTrackHazardDef[] = [
    makeCrossTrackHazard("cbdhd_espresso_high", "espresso_cart", 25, 3.8, 5.4, 0.4, 0.72, "bump_slow"),
    makePatrolHazard("cbdhd_sweeper_south", "street_sweeper", 96, 114, 2.0, 22.0, 1.5),
    makeCrossTrackHazard("cbdhd_espresso_elgin", "espresso_cart", 192, 3.8, 5.8, 1.2, 0.72, "bump_slow"),
    makePatrolHazard("cbdhd_sweeper_lawrence", "street_sweeper", 300, 322, 2.1, 24.0, 3.0),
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
      for (let offset = -10; offset <= 10; offset++) {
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
      if (bestDistSq < 256) {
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

  // Suppress edge cones across open corner/carpark shortcut entries & exits
  const shortcutConeGapIndices = new Set<number>();
  // High St -> Elgin Blvd East apex cut
  addRange(shortcutConeGapIndices, 35, 39);
  // Hovell St -> South St NE Kmart corner carpark cut
  addRange(shortcutConeGapIndices, 84, 88);
  // Smythe / Elgin Borderwelln roundabout apex
  addRange(shortcutConeGapIndices, 181, 186);
  // Watson -> Lawrence SW corner cut
  addRange(shortcutConeGapIndices, 255, 260);

  return {
    trackId: "wodonga-cbd-hd",
    worldData,
    normals,
    laneHalfWidth: CBD_HD_LANE_HALF_WIDTH * ws,
    roadLift: 0,
    shortcutConeGapIndices,
  };
}
