/**
 * Pure Node-safe playable world registry shared by the authoritative 60 Hz LAN server
 * and the browser client. Zero Three.js or DOM imports.
 */

import type { PlayableTrackId, ScaleOverrides } from "@dbr/shared";
import type { ProvingGroundData } from "../../gameplay/sim/provingGround";
import { createBelvoirWorldData } from "./belvoirWorldData";
import { createWodongaCbdWorldData } from "./wodongaCbdWorldData";
import { createWodongaCbdHdWorldData } from "./wodongaCbdHdWorldData";

export interface PlayableWorldData {
  trackId: PlayableTrackId;
  worldData: ProvingGroundData;
  normals: ReadonlyArray<{ rx: number; rz: number; fx: number; fz: number }>;
  laneHalfWidth: number;
  roadLift: number;
  /** Waypoint indices where inner/outer edge cones should be suppressed for shortcut openings. */
  shortcutConeGapIndices: ReadonlySet<number>;
}

export function createPlayableWorldData(
  trackId: PlayableTrackId,
  scale?: Partial<ScaleOverrides>
): PlayableWorldData {
  if (trackId === "wodonga-cbd-hd") {
    return createWodongaCbdHdWorldData(scale);
  }
  if (trackId === "wodonga-cbd") {
    return createWodongaCbdWorldData(scale);
  }
  return createBelvoirWorldData(scale);
}

export { createBelvoirWorldData, createWodongaCbdWorldData, createWodongaCbdHdWorldData };
