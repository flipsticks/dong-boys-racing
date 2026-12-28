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
}
