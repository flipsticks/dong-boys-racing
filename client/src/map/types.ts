import type { ScaleOverrides, SurfaceType, TrackDefinition } from "@dbr/shared";
import type * as THREE from "three";

export type PropId =
  // Foliage & Nature
  | "pine_tree"
  | "gum_tree"
  | "deciduous_tree"
  | "bush_cluster"
  | "flower_daisy"
  | "flower_marigold"
  | "grass_tuft"
  | "boulder_a"
  | "boulder_b"
  | "creek_boulder"
  | "climbing_boulder"
  | "stepping_stone"
  | "hollow_log"
  | "tree_stump"
  // Playground Equipment (Stage 1 & Stage 2)
  | "climbing_tower"
  | "twisted_slide"
  | "wave_slide"
  | "flying_fox_post"
  | "ninja_obstacle"
  | "swing_set"
  | "basket_swing"
  | "liberty_swing"
  | "carousel_wheelchair"
  | "spinner_donut"
  | "seesaw_spinner"
  | "spider_dome"
  | "pyramid_climber"
  | "boat_play_structure"
  | "outdoor_gym_station"
  | "leaf_canopy"
  | "shade_sail_tri"
  | "shade_sail_quad"
  // Park Structures & Furnishings
  | "fence_rail"
  | "safety_fence_low"
  | "boardwalk_post"
  | "park_bench"
  | "picnic_table"
  | "bbq_shelter"
  | "small_gazebo"
  | "toilet_block"
  | "drinking_fountain"
  | "waste_basket"
  | "bike_rack"
  | "woodfired_oven"
  | "parking_bollard"
  // Race Dressing (optional overlay)
  | "start_arch"
  | "boost_chevron"
  | "traffic_cone";

export interface PropAsset {
  /** InstancedMesh-ready merged geometry (vertexColors recommended for 1 draw call per prop). */
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

export interface PropProvider {
  getPropGeometry(propId: PropId): PropAsset | null;
  createPropMesh?(propId: PropId): THREE.Object3D | null;
}

export interface MapBuildOptions {
  scale?: Partial<ScaleOverrides>;
  propProvider?: PropProvider;
  /** Whether to show the subtle checkered start/finish strip on the ground. Defaults to true. */
  showRaceLine?: boolean;
  /**
   * Optional radius (m) around the racing loop centerline to clear all park props
   * (bushes, trees, tufts, flowers, stumps, etc.) and sink overlapping concrete paths
   * so an external RC track ribbon sits cleanly with zero poke-throughs.
   */
  clearTrackCorridorRadius?: number;
}

export interface SpatialQuery {
  /** O(1) rasterized lookup used every physics frame by gameplay & server. */
  getSurfaceAt(x: number, z: number, currentY?: number): SurfaceType;
  /** Interpolated height lookup matching terrain, elevated boardwalks, fort decks, ramps & slides. */
  getGroundHeightAt(x: number, z: number, currentY?: number): number;
  /** Closest safe respawn point on the default playground loop for water OOB recovery. */
  getNearestRespawn(x: number, z: number): { x: number; y: number; z: number; yaw: number };
}

export interface BuiltMap extends SpatialQuery {
  root: THREE.Group;
  track: TrackDefinition;
  /** Animated props hook (water shimmer, gentle breeze on shade/flag). */
  update(timeSec: number): void;
  stats: { drawCalls: number; triangles: number; instanceCount: number };
  dispose(): void;
}
