/**
 * Runtime-tunable game, scale, network, and performance constants.
 *
 * Scale policy: Belvoir Park is built in real 1:1 meters from OSM.
 * Cars are normalized to canonical length (~4.0 units, forward = -Z, ground = y=0)
 * and scaled at runtime via CAR_VISUAL_SCALE / CAR_COLLISION_SCALE so the team
 * can dial in "true tiny RC" vs "chunky arcade kart" feel without remodeling.
 */

export const GAME_CONFIG = {
  /** Multiplier applied to OSM meter coordinates (1.0 = real 1:1 meters). */
  WORLD_SCALE: 1.0,
  /** Visual scale multiplier for RC car meshes (e.g., 0.45 tiny RC, 1.0 compact, 1.5 kart). */
  CAR_VISUAL_SCALE: 1.0,
  /** Collision radius/box scale multiplier (defaults in lockstep with visual scale). */
  CAR_COLLISION_SCALE: 1.0,
  /** Track ribbon width multiplier applied to primary racing paths. */
  TRACK_WIDTH_SCALE: 1.0,

  /** Simulation & networking rates. */
  PHYSICS_HZ: 60,
  SERVER_TICK_HZ: 30,
  SNAPSHOT_INTERPOLATION_DELAY_MS: 80,

  /** Race defaults (humans-first; optional AI bots in Phase 2). */
  MAX_PLAYERS: 8,
  DEFAULT_LAPS: 3,
  MIN_LAPS: 1,
  MAX_LAPS: 9,
  COUNTDOWN_SECONDS: 3,
  DEFAULT_SERVER_PORT: 3000,

  /** MacBook Neo target budgets (Apple A18 Pro, 5-core GPU, 8 GB RAM, fanless 60 Hz). */
  PERF_BUDGET: {
    TARGET_FPS: 60,
    MAX_PIXEL_RATIO: 1.5,
    SHADOW_MAP_SIZE: 1024,
    MAX_DRAW_CALLS: 180,
    MAX_CAR_TRIS: 1500,
    MAX_POWERUP_TRIS: 400,
    MAX_PROP_TRIS: 300,
  },
} as const;

export interface ScaleOverrides {
  worldScale: number;
  carVisualScale: number;
  carCollisionScale: number;
  trackWidthScale: number;
}

export const DEFAULT_SCALE_OVERRIDES: ScaleOverrides = {
  worldScale: GAME_CONFIG.WORLD_SCALE,
  carVisualScale: GAME_CONFIG.CAR_VISUAL_SCALE,
  carCollisionScale: GAME_CONFIG.CAR_COLLISION_SCALE,
  trackWidthScale: GAME_CONFIG.TRACK_WIDTH_SCALE,
};

/** Default visual/physical scale multiplier for 1:4 RC cars on 1:1 meter maps. */
export const RC_CAR_SCALE = 0.25;

/** High-energy brushless RC physics parameters (shared between client & authoritative server). */
export const RC_PHYSICS_PARAMS = {
  entityScale: RC_CAR_SCALE,
  carRadius: 0.38,
  baseTopSpeed: 17.5,
  baseAcceleration: 14.8,
  brakeDeceleration: 26.0,
  maxReverseSpeed: 7.2,
  coastDeceleration: 6.0,
  baseSteerRate: 2.65,
  lateralGrip: 10.8,
  hopImpulse: 1.9,
  gravity: 16.5,
  hudKmhScale: 3.6,
} as const;
