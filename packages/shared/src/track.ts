/**
 * Track & surface schema exported by `agent-map` and consumed by
 * `agent-gameplay` and `agent-networking`.
 *
 * Coordinate convention: Right-handed Three.js space
 *   +X = East, -Z = North, +Y = Up
 */

export type SurfaceType =
  | "path_paved"
  | "path_dirt"
  | "boardwalk"
  | "grass"
  | "sand_playground"
  | "water_oob";

export interface Vec2 {
  x: number;
  z: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface TrackWaypoint {
  x: number;
  y: number;
  z: number;
  /** Half-width of primary drivable surface at this sample (before TRACK_WIDTH_SCALE). */
  halfWidth: number;
  surface: SurfaceType;
}

export interface CheckpointDef {
  id: number;
  /** Center point of the checkpoint gate. */
  center: Vec3;
  /** Unit forward direction matching race direction. */
  forward: Vec3;
  /** Gate width across the track. */
  width: number;
  /** Gate trigger depth along forward axis. */
  depth: number;
  /** True for the start/finish line (always id === 0). */
  isFinishLine: boolean;
}

export interface ItemPadDef {
  id: string;
  position: Vec3;
  /** Respawn delay after a racer collects the floating crate. */
  respawnSec: number;
}

export interface StartSlotDef {
  slotIndex: number;
  position: Vec3;
  /** Yaw in radians; 0 faces -Z (matches canonical car forward). */
  yaw: number;
}

export type ColliderDef =
  | {
      id: string;
      kind: "circle";
      x: number;
      z: number;
      radius: number;
      height: number;
      /** Optional lower Y bound (m) for elevation-aware 3D multi-level collisions. */
      minY?: number;
      /** Optional upper Y bound (m) for elevation-aware 3D multi-level collisions. */
      maxY?: number;
      tag: "tree" | "boulder" | "pole" | "playground" | "prop";
    }
  | {
      id: string;
      kind: "segment";
      x1: number;
      z1: number;
      x2: number;
      z2: number;
      thickness: number;
      height: number;
      /** Optional lower Y bound (m) for elevation-aware 3D multi-level collisions. */
      minY?: number;
      /** Optional upper Y bound (m) for elevation-aware 3D multi-level collisions. */
      maxY?: number;
      tag: "fence" | "wall" | "rail" | "building";
    };

export interface TrackBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export type PlayableTrackId = "belvoir" | "wodonga-cbd" | "wodonga-cbd-hd";

export interface TrackCatalogEntry {
  id: PlayableTrackId;
  name: string;
  locationLabel: string;
  defaultLaps: number;
  lengthMeters: number;
  surfaceSummary: string;
}

export const TRACK_CATALOG: readonly TrackCatalogEntry[] = [
  {
    id: "belvoir",
    name: "Belvoir Park Playground",
    locationLabel: "Sumsion Gardens, Wodonga VIC",
    defaultLaps: 3,
    lengthMeters: 430,
    surfaceSummary: "Bitumen straights, packed dirt rally sweep & loose sand split-lines",
  },
  {
    id: "wodonga-cbd",
    name: "Wodonga CBD Street Circuit",
    locationLabel: "High St · Elgin Blvd · Hovell St · Lawrence St Roundabout, Wodonga VIC",
    defaultLaps: 3,
    lengthMeters: 1120,
    surfaceSummary: "High-speed bitumen avenues, brick apexes & roundabout chicanes",
  },
  {
    id: "wodonga-cbd-hd",
    name: "Wodonga CBD — Full 3D Grand Tour",
    locationLabel: "High St · Elgin · Hovell · South · Smythe · Watson · Lawrence, Wodonga VIC",
    defaultLaps: 1,
    lengthMeters: 3470,
    surfaceSummary: "Full-fidelity 3D CBD avenues, 4 roundabouts, jumps & car-park cuts",
  },
] as const;

export interface SpatialQuery {
  getSurfaceAt(x: number, z: number, currentY?: number): SurfaceType;
  getGroundHeightAt(x: number, z: number, currentY?: number): number;
  getNearestRespawn(x: number, z: number): { position: Vec3; yaw: number };
}

export type TrackRampStyle =
  | "timber_kicker"
  | "tabletop"
  | "roadworks_plate"
  | "brick_wedge"
  | "curb_hop";

export interface TrackRampDef {
  id: string;
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  length: number;
  width: number;
  height: number;
  launchAngleRad: number;
  minLaunchVy: number;
  maxLaunchVy: number;
  minEntrySpeed: number;
  style: TrackRampStyle;
}

export type BoostStripStyle = "chevron_pad" | "bus_lane" | "bike_lane" | "brick_apex";

export interface BoostStripDef {
  id: string;
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  length: number;
  width: number;
  boostSec: number;
  boostMult: number;
  velocityKick: number;
  cooldownSec: number;
  style: BoostStripStyle;
}

export type StaticTrackHazardKind = "puddle" | "drain_grate" | "rumble_strip";

export interface StaticTrackHazardDef {
  id: string;
  kind: StaticTrackHazardKind;
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  length: number;
  width: number;
  speedMult: number;
  gripMult: number;
  cycleSec?: number;
  activeFrac?: number;
  phaseOffsetSec?: number;
}

export type DynamicTrackHazardKind =
  | "duck_crossing"
  | "sprinkler_sweep"
  | "park_magpie"
  | "bouncing_ball"
  | "espresso_cart"
  | "street_sweeper";

export type DynamicTrackHazardImpact = "bump_slow" | "spinout_short" | "hydroplane";

export interface DynamicTrackHazardDef {
  id: string;
  kind: DynamicTrackHazardKind;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  periodSec: number;
  phaseOffsetSec: number;
  endPauseFrac?: number;
  followerCount?: number;
  followerSpacingSec?: number;
  radius: number;
  height: number;
  impact: DynamicTrackHazardImpact;
}

export interface TrackDefinition {
  id: string;
  name: string;
  locationLabel: string;
  totalLengthMeters: number;
  bounds: TrackBounds;
  /** Ordered closed spline samples representing the main racing loop. */
  waypoints: TrackWaypoint[];
  /** Ordered anti-cheat lap checkpoints (index 0 = start/finish line). */
  checkpoints: CheckpointDef[];
  /** Up to 8 starting grid positions behind checkpoint 0. */
  startSlots: StartSlotDef[];
  /** Floating '?' item-crate spawn locations. */
  itemPads: ItemPadDef[];
  /** Lightweight 2D/2.5D static colliders for snappy, low-CPU arcade collisions. */
  colliders: ColliderDef[];
  /** Optional jump ramps & tabletops layered onto the circuit. */
  ramps?: TrackRampDef[];
  /** Optional speed boost pads / painted express lanes. */
  boostStrips?: BoostStripDef[];
  /** Optional static road hazards (puddles, drain grates, rumble strips). */
  staticHazards?: StaticTrackHazardDef[];
  /** Optional deterministic moving environmental hazards. */
  dynamicHazards?: DynamicTrackHazardDef[];
}
