/**
 * Pure Node-safe playable world data for Belvoir Park Playground.
 * Zero Three.js or DOM imports so both the authoritative 60 Hz LAN server
 * and the browser client share identical physics, surfaces, ramps, boost strips,
 * shortcuts, and deterministic dynamic hazards.
 */

import {
  DEFAULT_SCALE_OVERRIDES,
  type BoostStripDef,
  type DynamicTrackHazardDef,
  type ItemPadDef,
  type ScaleOverrides,
  type StartSlotDef,
  type SurfaceType,
  type TrackDefinition,
  type TrackRampDef,
  type TrackWaypoint,
} from "@dbr/shared";
import { createBelvoirTrackData, createSpatialQuery } from "../../map/trackData";
import { samplePlaygroundSurface } from "../../map/playgroundColliders";
import type { ProvingGroundData } from "../../gameplay/sim/provingGround";
import { sampleTrackRamp } from "../../gameplay/sim/trackMechanics";
import type { PlayableWorldData } from "./registry";

/** Half-width (m) of the packed RC racing strip inside the red-and-white kerbs & witch's hats. */
export const RC_TRACK_HALF_WIDTH = 2.65;
export const KERB_WIDTH = 0.34;
export const ROAD_LIFT = 0.085;
export const CLEAR_CORRIDOR_RADIUS = 4.2;

const SURFACE_CODE_OUTSIDE = 0;
const SURFACE_CODE_BITUMEN = 1;
const SURFACE_CODE_DIRT = 2;
const SURFACE_CODE_SAND = 3;

function surfaceToGridCode(s: SurfaceType): number {
  if (s === "path_dirt") return SURFACE_CODE_DIRT;
  if (s === "sand_playground") return SURFACE_CODE_SAND;
  return SURFACE_CODE_BITUMEN;
}

function gridCodeToSurface(code: number): SurfaceType {
  if (code === SURFACE_CODE_DIRT) return "path_dirt";
  if (code === SURFACE_CODE_SAND) return "sand_playground";
  return "path_paved";
}

/** Distance and signed lateral offset from point (px, pz) to closed waypoint loop centerline. */
function projectOntoTrackCenterline(
  px: number,
  pz: number,
  waypoints: readonly TrackWaypoint[]
): { dist: number; wpIdx: number; signedLateral: number } {
  const n = waypoints.length;
  let minDistSq = Infinity;
  let bestWp = 0;
  let bestSigned = 0;
  for (let i = 0; i < n; i++) {
    const a = waypoints[i];
    const b = waypoints[(i + 1) % n];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const lenSq = abx * abx + abz * abz || 1e-6;
    const t = Math.max(0, Math.min(1, ((px - a.x) * abx + (pz - a.z) * abz) / lenSq));
    const cx = a.x + abx * t;
    const cz = a.z + abz * t;
    const dx = px - cx;
    const dz = pz - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 < minDistSq) {
      minDistSq = d2;
      bestWp = i;
      const len = Math.sqrt(lenSq);
      // Right-hand normal of clockwise loop (points toward inside of loop)
      const rx = -abz / len;
      const rz = abx / len;
      bestSigned = dx * rx + dz * rz;
    }
  }
  return { dist: Math.sqrt(minDistSq), wpIdx: bestWp, signedLateral: bestSigned };
}

function distanceToTrackCenterline(
  px: number,
  pz: number,
  waypoints: readonly TrackWaypoint[]
): number {
  return projectOntoTrackCenterline(px, pz, waypoints).dist;
}

/**
 * Multi-surface Belvoir Park track layout matching the real park zones:
 *  - North lakeside promenade & West BBQ/Monolith straight: Bitumen (100% grip — Speed domain)
 *  - Stage 1 East Playground sweep (wp 46..81): SPLIT-LINE CORNER — Loose Sand inside apex vs Bitumen outside
 *  - South Open Playground loop (wp 82..119): Full-width Packed Dirt rally sector
 *  - West Liberty Swing sweep (wp 120..137): SPLIT-LINE CORNER — Packed Dirt inside apex vs Bitumen outside
 */
export function getTrackSurfaceForSegment(wpIdx: number, signedLateral: number): SurfaceType {
  // Split-Line Corner #1: Stage 1 East Playground (Loose Sand inside right half, Bitumen outside left half)
  if (wpIdx >= 46 && wpIdx <= 81) {
    return signedLateral > 0.05 ? "sand_playground" : "path_paved";
  }
  // South Open Playground full-width Packed Dirt rally section
  if (wpIdx >= 82 && wpIdx <= 119) {
    return "path_dirt";
  }
  // Split-Line Corner #2: West Liberty Swing sweep (Packed Dirt inside apex, Bitumen outside)
  if (wpIdx >= 120 && wpIdx <= 137) {
    return signedLateral > 0.05 ? "path_dirt" : "path_paved";
  }
  return "path_paved";
}

function addRange(set: Set<number>, start: number, end: number): void {
  for (let i = start; i <= end; i++) set.add(i);
}

export function createBelvoirWorldData(scale?: Partial<ScaleOverrides>): PlayableWorldData {
  const ws = scale?.worldScale ?? DEFAULT_SCALE_OVERRIDES.worldScale;
  const baseTrack = createBelvoirTrackData(scale);
  const spatialQuery = createSpatialQuery(scale);
  const n = baseTrack.waypoints.length;

  // Update waypoint halfWidth and surface type to match Belvoir Park's Bitumen/Dirt/Sand layout
  const waypoints: TrackWaypoint[] = baseTrack.waypoints.map((w, idx) => ({
    ...w,
    halfWidth: RC_TRACK_HALF_WIDTH,
    surface: getTrackSurfaceForSegment(idx, 0),
  }));

  // Compute smooth forward & right-normal at every waypoint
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

  // Helper to place track features relative to a waypoint & signed lateral offset (+right = inside loop)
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

  // Tight RC-scaled 8-car staggered starting grid behind Checkpoint 0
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
      const sy = spatialQuery.getGroundHeightAt(sx, sz) + ROAD_LIFT;
      startSlots.push({
        slotIndex: slot,
        position: { x: Number(sx.toFixed(3)), y: Number(sy.toFixed(3)), z: Number(sz.toFixed(3)) },
        yaw: Number(startYaw.toFixed(5)),
      });
    }
  }

  // Interactive Boost Strips (3)
  const boostStrips: BoostStripDef[] = [
    {
      id: "belvoir_boost_lakeside",
      ...atWaypoint(7, 0),
      length: 4.2,
      width: 2.2,
      boostSec: 0.75,
      boostMult: 1.26,
      velocityKick: 3.2,
      cooldownSec: 1.2,
      style: "chevron_pad",
    },
    {
      id: "belvoir_boost_dirt_entry",
      ...atWaypoint(84, 0),
      length: 3.6,
      width: 2.2,
      boostSec: 0.7,
      boostMult: 1.24,
      velocityKick: 2.8,
      cooldownSec: 1.2,
      style: "chevron_pad",
    },
    {
      id: "belvoir_boost_liberty",
      ...atWaypoint(128, 1.25),
      length: 3.4,
      width: 1.8,
      boostSec: 0.65,
      boostMult: 1.24,
      velocityKick: 2.6,
      cooldownSec: 1.2,
      style: "chevron_pad",
    },
  ];

  // Interactive Launch Ramps (5)
  const shadeCutX = 15.5 * ws;
  const shadeCutZ = -4.2 * ws;
  const wp74 = waypoints[74 % n];
  const shadeDx = wp74.x - shadeCutX;
  const shadeDz = wp74.z - shadeCutZ;
  const shadeLen = Math.hypot(shadeDx, shadeDz) || 1;

  const southDirLen = Math.hypot(-0.96, 0.28) || 1;
  const tabletopPose = atWaypoint(145, 0);

  const ramps: TrackRampDef[] = [
    {
      id: "belvoir_ramp_stage1_sand",
      ...atWaypoint(49, 1.25),
      length: 2.6,
      width: 2.2,
      height: 0.55,
      launchAngleRad: 0.32,
      minLaunchVy: 4.2,
      maxLaunchVy: 5.6,
      minEntrySpeed: 6.0,
      style: "timber_kicker",
    },
    {
      id: "belvoir_ramp_shadesail_cut",
      x: Number(shadeCutX.toFixed(3)),
      z: Number(shadeCutZ.toFixed(3)),
      dirX: Number((shadeDx / shadeLen).toFixed(4)),
      dirZ: Number((shadeDz / shadeLen).toFixed(4)),
      length: 2.0,
      width: 2.0,
      height: 0.38,
      launchAngleRad: 0.28,
      minLaunchVy: 3.4,
      maxLaunchVy: 4.5,
      minEntrySpeed: 5.5,
      style: "curb_hop",
    },
    {
      id: "belvoir_ramp_south_cut",
      x: Number((-26.5 * ws).toFixed(3)),
      z: Number((53.8 * ws).toFixed(3)),
      dirX: Number((-0.96 / southDirLen).toFixed(4)),
      dirZ: Number((0.28 / southDirLen).toFixed(4)),
      length: 2.6,
      width: 2.4,
      height: 0.55,
      launchAngleRad: 0.32,
      minLaunchVy: 4.4,
      maxLaunchVy: 5.6,
      minEntrySpeed: 6.0,
      style: "timber_kicker",
    },
    {
      id: "belvoir_ramp_creek_tabletop",
      ...tabletopPose,
      length: 3.2,
      width: 4.2,
      height: 0.7,
      launchAngleRad: 0.34,
      minLaunchVy: 5.0,
      maxLaunchVy: 6.2,
      minEntrySpeed: 6.5,
      style: "tabletop",
    },
    {
      id: "belvoir_ramp_ninja_sprint",
      ...atWaypoint(193, 1.0),
      length: 2.6,
      width: 2.2,
      height: 0.52,
      launchAngleRad: 0.31,
      minLaunchVy: 4.3,
      maxLaunchVy: 5.5,
      minEntrySpeed: 6.0,
      style: "timber_kicker",
    },
  ];

  // Deterministic Dynamic Environmental Hazards (4)
  const dynamicHazards: DynamicTrackHazardDef[] = [
    {
      id: "belvoir_ducks_lagoon",
      kind: "duck_crossing",
      x1: -20.4 * ws,
      z1: -50.2 * ws,
      x2: -20.4 * ws,
      z2: -41.2 * ws,
      periodSec: 7.6,
      phaseOffsetSec: 0.4,
      endPauseFrac: 0.14,
      followerCount: 3,
      followerSpacingSec: 0.36,
      radius: 0.38,
      height: 0.45,
      impact: "bump_slow",
    },
    {
      id: "belvoir_sprinkler_gum",
      kind: "sprinkler_sweep",
      x1: 27.8 * ws,
      z1: -28.2 * ws,
      x2: 23.5 * ws,
      z2: -28.2 * ws,
      periodSec: 4.4,
      phaseOffsetSec: 1.1,
      radius: 2.3,
      height: 0.6,
      impact: "hydroplane",
    },
    {
      id: "belvoir_magpie_dirt",
      kind: "park_magpie",
      x1: -6.5 * ws,
      z1: 42.5 * ws,
      x2: -13.5 * ws,
      z2: 44.5 * ws,
      periodSec: 5.2,
      phaseOffsetSec: 0.7,
      radius: 0.55,
      height: 0.7,
      impact: "spinout_short",
    },
    {
      id: "belvoir_ball_south",
      kind: "bouncing_ball",
      x1: -24.0 * ws,
      z1: 62.5 * ws,
      x2: -27.0 * ws,
      z2: 70.5 * ws,
      periodSec: 3.6,
      phaseOffsetSec: 0.2,
      radius: 0.48,
      height: 0.55,
      impact: "bump_slow",
    },
  ];

  // RC-spaced item pad rows cleanly inside the 5.3m road strip + 1 Bonus Sky-Esky Crate past the tabletop!
  const itemPads: ItemPadDef[] = [];
  const rowIndices = [28, 56, 86, 114, 142, 170, 194];
  rowIndices.forEach((wpIdx, rowIdx) => {
    const curr = waypoints[wpIdx % n];
    const norm = normals[wpIdx % n];
    const cols = 4;
    for (let c = 0; c < cols; c++) {
      const offset = (c - (cols - 1) / 2) * 1.15;
      const px = curr.x + norm.rx * offset;
      const pz = curr.z + norm.rz * offset;
      const py = spatialQuery.getGroundHeightAt(px, pz) + ROAD_LIFT;
      itemPads.push({
        id: `rc_pad_r${rowIdx}_c${c}`,
        position: { x: Number(px.toFixed(3)), y: Number(py.toFixed(3)), z: Number(pz.toFixed(3)) },
        respawnSec: 6.0,
      });
    }
  });

  // Bonus elevated Sky-Esky Crate floating mid-air right past belvoir_ramp_creek_tabletop
  {
    const skyOffset = 3.8 * ws;
    const sx = tabletopPose.x + tabletopPose.dirX * skyOffset;
    const sz = tabletopPose.z + tabletopPose.dirZ * skyOffset;
    const groundY = spatialQuery.getGroundHeightAt(sx, sz) + ROAD_LIFT;
    itemPads.push({
      id: "rc_pad_sky_creek_tabletop",
      position: {
        x: Number(sx.toFixed(3)),
        y: Number((groundY + 1.15).toFixed(3)),
        z: Number(sz.toFixed(3)),
      },
      respawnSec: 6.0,
    });
  }

  // Remove colliders belonging to props cleared inside the 4.2m track corridor
  const clearedColliders = baseTrack.colliders.filter((c) => {
    if (c.kind === "circle" && c.id.startsWith("prop_")) {
      return distanceToTrackCenterline(c.x, c.z, waypoints) >= CLEAR_CORRIDOR_RADIUS;
    }
    return true;
  });

  const track: TrackDefinition = {
    ...baseTrack,
    waypoints,
    startSlots: startSlots.length > 0 ? startSlots : baseTrack.startSlots,
    itemPads,
    colliders: clearedColliders,
    ramps,
    boostStrips,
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

  // Inverted segment-AABB rasterizer for 0.5m track surface grid (<3ms startup vs ~600ms full scan)
  const gridMinX = Math.floor(track.bounds.minX) - 4;
  const gridMaxX = Math.ceil(track.bounds.maxX) + 4;
  const gridMinZ = Math.floor(track.bounds.minZ) - 4;
  const gridMaxZ = Math.ceil(track.bounds.maxZ) + 4;
  const gridStep = 0.5;
  const gridCols = Math.floor((gridMaxX - gridMinX) / gridStep) + 1;
  const gridRows = Math.floor((gridMaxZ - gridMinZ) / gridStep) + 1;
  const trackSurfaceGrid = new Uint8Array(gridCols * gridRows);
  const insideThreshold = RC_TRACK_HALF_WIDTH + KERB_WIDTH * 0.75;
  const insideThresholdSq = insideThreshold * insideThreshold;

  const minDistSqGrid = new Float32Array(gridCols * gridRows);
  minDistSqGrid.fill(Infinity);

  for (let i = 0; i < n; i++) {
    const a = waypoints[i];
    const b = waypoints[(i + 1) % n];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const lenSq = abx * abx + abz * abz || 1e-6;
    const len = Math.sqrt(lenSq);
    const rx = -abz / len;
    const rz = abx / len;

    const c0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - insideThreshold - gridMinX) / gridStep));
    const c1 = Math.min(gridCols - 1, Math.ceil((Math.max(a.x, b.x) + insideThreshold - gridMinX) / gridStep));
    const r0 = Math.max(0, Math.floor((Math.min(a.z, b.z) - insideThreshold - gridMinZ) / gridStep));
    const r1 = Math.min(gridRows - 1, Math.ceil((Math.max(a.z, b.z) + insideThreshold - gridMinZ) / gridStep));

    for (let rzIdx = r0; rzIdx <= r1; rzIdx++) {
      const z = gridMinZ + rzIdx * gridStep;
      const rowOff = rzIdx * gridCols;
      for (let cxIdx = c0; cxIdx <= c1; cxIdx++) {
        const x = gridMinX + cxIdx * gridStep;
        let t = ((x - a.x) * abx + (z - a.z) * abz) / lenSq;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
        const dx = x - (a.x + abx * t);
        const dz = z - (a.z + abz * t);
        const d2 = dx * dx + dz * dz;
        const cellIdx = rowOff + cxIdx;
        if (d2 <= insideThresholdSq && d2 < minDistSqGrid[cellIdx]) {
          minDistSqGrid[cellIdx] = d2;
          const signedLateral = dx * rx + dz * rz;
          trackSurfaceGrid[cellIdx] = surfaceToGridCode(getTrackSurfaceForSegment(i, signedLateral));
        }
      }
    }
  }

  function getTrackGridCode(x: number, z: number): number {
    const cx = Math.round((x - gridMinX) / gridStep);
    const cz = Math.round((z - gridMinZ) / gridStep);
    if (cx >= 0 && cx < gridCols && cz >= 0 && cz < gridRows) {
      return trackSurfaceGrid[cz * gridCols + cx];
    }
    const proj = projectOntoTrackCenterline(x, z, waypoints);
    if (proj.dist <= insideThreshold) {
      return surfaceToGridCode(getTrackSurfaceForSegment(proj.wpIdx, proj.signedLateral));
    }
    return SURFACE_CODE_OUTSIDE;
  }

  function getBaseHeightAt(x: number, z: number, currentY?: number): number {
    const baseY = spatialQuery.getGroundHeightAt(x, z, currentY);
    return getTrackGridCode(x, z) !== SURFACE_CODE_OUTSIDE ? baseY + ROAD_LIFT : baseY;
  }

  const worldData: ProvingGroundData = {
    track,
    patches: [],
    arenaHalfWidth: Math.max(Math.abs(track.bounds.minX), Math.abs(track.bounds.maxX)),
    arenaHalfDepth: Math.max(Math.abs(track.bounds.minZ), Math.abs(track.bounds.maxZ)),
    getSurfaceAt(x: number, z: number, currentY?: number): SurfaceType {
      const baseSurf = spatialQuery.getSurfaceAt(x, z, currentY);
      if (baseSurf === "water_oob") return "water_oob";
      // Inside the witch's hats & kerbs: exact Bitumen / Packed Dirt / Loose Sand surface
      const code = getTrackGridCode(x, z);
      if (code !== SURFACE_CODE_OUTSIDE) return gridCodeToSurface(code);
      // On an elevated playground boardwalk, fort deck, timber ramp, or slide: crisp full-grip surface
      const pg = samplePlaygroundSurface(
        x / ws,
        z / ws,
        currentY !== undefined ? currentY / ws : undefined
      );
      if (pg.onStructure) return pg.surface;
      // Outside the witch's hats: preserve park footpaths/boardwalks/sand, otherwise thick grass
      if (baseSurf === "path_paved" || baseSurf === "boardwalk" || baseSurf === "sand_playground") {
        return baseSurf;
      }
      return "grass";
    },
    getHeightAt(x: number, z: number, currentY?: number): number {
      return getBaseHeightAt(x, z, currentY);
    },
    getNearestRespawn(x: number, z: number) {
      const r = spatialQuery.getNearestRespawn(x, z);
      return {
        position: { x: r.x, y: r.y + ROAD_LIFT, z: r.z },
        yaw: r.yaw,
      };
    },
    getClosestWaypointIndex,
  };

  // Suppress inner witch's hats at shortcut openings (Stage 1 Shade-Sail & South Hairpin Blue Pad)
  const shortcutConeGapIndices = new Set<number>();
  addRange(shortcutConeGapIndices, 60, 62);
  addRange(shortcutConeGapIndices, 73, 75);
  addRange(shortcutConeGapIndices, 99, 102);
  addRange(shortcutConeGapIndices, 115, 117);

  return {
    trackId: "belvoir",
    worldData,
    normals,
    laneHalfWidth: RC_TRACK_HALF_WIDTH,
    roadLift: ROAD_LIFT,
    shortcutConeGapIndices,
  };
}
