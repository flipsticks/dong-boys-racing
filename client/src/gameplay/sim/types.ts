import type {
  ActiveBuffState,
  BoostSource,
  CarColorId,
  CarId,
  DynamicTrackHazardImpact,
  DynamicTrackHazardKind,
  PowerUpId,
  SurfaceType,
  TrackDefinition,
  TuningPresetId,
  Vec3,
} from "@dbr/shared";

/**
 * Pure simulation types — zero Three.js or DOM imports so the authoritative
 * Node.js LAN server can reuse this exact simulation core later.
 */

export type DemoTuningId = TuningPresetId;

export type DemoCarArchetype = "wedge_gt" | "rally_box" | "aero_kart";

export interface DemoCarSpec {
  tuningId: TuningPresetId;
  archetype: DemoCarArchetype;
  codeName: string;
  tagline: string;
  bodyHex: string;
  accentHex: string;
  stripeHex: string;
}

export const DEMO_CAR_SPECS: readonly DemoCarSpec[] = [
  {
    tuningId: "speed",
    archetype: "wedge_gt",
    codeName: "Veloce Wedge",
    tagline: "Long & low speedster — highest top speed, wide sweeping arcs.",
    bodyHex: "#C92A2A", // Soul Red (STYLE_GUIDE)
    accentHex: "#FF5A26",
    stripeHex: "#F7F7F2",
  },
  {
    tuningId: "acceleration",
    archetype: "rally_box",
    codeName: "Torque Box",
    tagline: "Chunky lifted rally hatch — explosive launch & recovery punch.",
    bodyHex: "#EA580C", // Sunshine Orange (STYLE_GUIDE)
    accentHex: "#FDBA74",
    stripeHex: "#2E3238",
  },
  {
    tuningId: "handling",
    archetype: "aero_kart",
    codeName: "Apex Wing",
    tagline: "Wide aero grip-kart — razor turn-in & glued drift control.",
    bodyHex: "#2563EB", // Racing Blue (STYLE_GUIDE)
    accentHex: "#60A5FA",
    stripeHex: "#E2CC4B",
  },
] as const;

const BALANCED_CAR_SPEC: DemoCarSpec = {
  tuningId: "balanced",
  archetype: "wedge_gt",
  codeName: "All-Rounder",
  tagline: "Balanced all-rounder — steady pace across bitumen, dirt & sand.",
  bodyHex: "#10B981",
  accentHex: "#6EE7B7",
  stripeHex: "#F7F7F2",
};

export function getDemoCarSpec(tuningId: TuningPresetId): DemoCarSpec {
  if (tuningId === "balanced") return BALANCED_CAR_SPEC;
  return DEMO_CAR_SPECS.find((s) => s.tuningId === tuningId) ?? DEMO_CAR_SPECS[0];
}

export const DEMO_POWERUP_IDS = [
  "safety_cone",
  "poly_shield",
  "lipo_turbo",
  "aussie_thong",
  "homing_duck",
  "swooping_magpie",
] as const;

export type DemoPowerUpId = (typeof DEMO_POWERUP_IDS)[number];

export interface SurfaceProperties {
  label: string;
  /** 0..1 base road grip level displayed on HUD & applied to lateral traction. */
  grip: number;
  /** Top-speed cap multiplier on this surface before Handling mitigation. */
  speedMultiplier: number;
  /** Acceleration multiplier on this surface before Handling mitigation. */
  accelMultiplier: number;
  /** Rolling drag multiplier on this surface before Handling mitigation. */
  dragMultiplier: number;
}

export const SURFACE_PROPERTIES: Record<SurfaceType, SurfaceProperties> = {
  path_paved: {
    label: "BITUMEN",
    grip: 1.0,
    speedMultiplier: 1.0,
    accelMultiplier: 1.0,
    dragMultiplier: 1.0,
  },
  boardwalk: {
    label: "TIMBER",
    grip: 0.92,
    speedMultiplier: 0.98,
    accelMultiplier: 0.96,
    dragMultiplier: 1.02,
  },
  path_dirt: {
    label: "PACKED DIRT",
    grip: 0.78,
    speedMultiplier: 0.80,
    accelMultiplier: 0.76,
    dragMultiplier: 1.24,
  },
  grass: {
    label: "THICK GRASS",
    grip: 0.65,
    speedMultiplier: 0.65,
    accelMultiplier: 0.68,
    dragMultiplier: 1.45,
  },
  sand_playground: {
    label: "LOOSE SAND",
    grip: 0.60,
    speedMultiplier: 0.68,
    accelMultiplier: 0.62,
    dragMultiplier: 1.50,
  },
  water_oob: {
    label: "WATER",
    grip: 0.15,
    speedMultiplier: 0.35,
    accelMultiplier: 0.40,
    dragMultiplier: 3.5,
  },
};

export interface PhysicsParams {
  /** Baseline top speed (m/s) before tuning preset multiplier (~30 m/s ≈ 108 arcade km/h). */
  baseTopSpeed: number;
  /** Baseline forward acceleration (m/s²). */
  baseAcceleration: number;
  /** Brake / Space straight-stop deceleration (m/s²). */
  brakeDeceleration: number;
  /** Max reverse speed (m/s). */
  maxReverseSpeed: number;
  /** Baseline natural coasting deceleration (m/s²). */
  coastDeceleration: number;
  /** Baseline yaw turn rate at optimal speed (rad/s). */
  baseSteerRate: number;
  /** Baseline lateral grip stiffness (higher = less sideways slide). */
  lateralGrip: number;
  /** Lateral grip multiplier while drifting (lower = more tail-out slide). */
  driftGripFactor: number;
  /** Extra turn authority while holding a drift. */
  driftSteerBonus: number;
  /** Upward impulse (m/s) on drift hop initiation. */
  hopImpulse: number;
  /** Gravity (m/s²). */
  gravity: number;
  /** Seconds of drifting required for Tier 1 (Amber) mini-turbo. */
  driftTier1Sec: number;
  /** Seconds of drifting required for Tier 2 (Cyan) super mini-turbo. */
  driftTier2Sec: number;
  /** Tier 1 mini-turbo duration (s). */
  miniTurbo1Sec: number;
  /** Tier 1 mini-turbo top-speed multiplier. */
  miniTurbo1Mult: number;
  /** Tier 2 super mini-turbo duration (s). */
  miniTurbo2Sec: number;
  /** Tier 2 super mini-turbo top-speed multiplier. */
  miniTurbo2Mult: number;
  /** LiPo Turbo power-up top-speed multiplier. */
  lipoBoostMult: number;
  /** Car collision radius (m). */
  carRadius: number;
  /** Visual/physical entity scale multiplier (1.0 = full car, 0.25 = RC car). */
  entityScale: number;
  /** Arcade speed display multiplier (converts m/s to arcade km/h on HUD). */
  hudKmhScale: number;
}

export const DEFAULT_PHYSICS_PARAMS: PhysicsParams = {
  baseTopSpeed: 31,
  baseAcceleration: 24,
  brakeDeceleration: 38,
  maxReverseSpeed: 12,
  coastDeceleration: 9.5,
  baseSteerRate: 2.35,
  lateralGrip: 9.2,
  driftGripFactor: 0.52,
  driftSteerBonus: 1.1,
  hopImpulse: 3.9,
  gravity: 26,
  driftTier1Sec: 0.85,
  driftTier2Sec: 1.85,
  miniTurbo1Sec: 0.5,
  miniTurbo1Mult: 1.11,
  miniTurbo2Sec: 0.9,
  miniTurbo2Mult: 1.19,
  lipoBoostMult: 1.42,
  carRadius: 1.45,
  entityScale: 1.0,
  hudKmhScale: 3.6,
};

export interface DriverInput {
  /** -1 = left (A), +1 = right (D). */
  steer: number;
  /** 0..1 forward throttle (W). */
  throttle: number;
  /** 0..1 reverse / brake (S). */
  reverse: number;
  /** Spacebar: brake when straight, hop + drift when steering at speed. */
  brakeDrift: boolean;
  /** Enter: edge-triggered or held power-up activation. */
  usePowerUp: boolean;
}

export interface RaceRosterEntry {
  id: string;
  name: string;
  carId: CarId;
  colorId: CarColorId;
  tuningId: TuningPresetId;
  isBot: boolean;
  slotIndex: number;
  laneOffset?: number;
}

export interface HazardIdCounter {
  next: number;
}

export interface SimCarState {
  id: string;
  name: string;
  isPlayer: boolean;
  isBot: boolean;
  carId: CarId;
  colorId: CarColorId;
  tuningId: TuningPresetId;
  archetype: DemoCarArchetype;
  bodyHex: string;
  accentHex: string;
  stripeHex: string;

  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vy: number;
  vz: number;

  /** Previous fixed-tick pose for butter-smooth render interpolation at 60/120 Hz. */
  prevX: number;
  prevY: number;
  prevZ: number;
  prevYaw: number;
  prevSpinoutVisualYaw: number;
  prevWheelSpin: number;

  /** Fixed-step local accelerations (m/s²) so body pitch/roll & whip antenna never jitter. */
  accelFwd: number;
  accelLat: number;

  /** Scalar ground speed (m/s). */
  speed: number;
  /** Signed forward velocity along car heading (m/s). */
  forwardSpeed: number;
  /** Signed lateral slip velocity (m/s). */
  lateralSpeed: number;
  /** Visual front-wheel steer angle (rad). */
  steerAngle: number;
  /** Wheel spin phase (rad). */
  wheelSpin: number;

  /** Current drift state. */
  drifting: boolean;
  /** -1 = drifting left, +1 = drifting right, 0 = not drifting. */
  driftDir: -1 | 0 | 1;
  driftChargeSec: number;
  /** 0 = none, 1 = amber mini-turbo ready, 2 = cyan super mini-turbo ready. */
  driftTier: 0 | 1 | 2;
  /** Normalized 0..1 progress across full drift charge. */
  driftChargeNormalized: number;
  /** Tracks previous frame Space state for hop edge-trigger. */
  prevBrakeDrift: boolean;
  /** Forgiving grace window (s) after pressing Space so Space-then-Steer still starts a drift cleanly. */
  driftGraceSec: number;
  /** True when actively braking (triggers bright red rear brake lights). */
  braking: boolean;
  /** True when actively reversing (triggers bright white reverse lamps). */
  reversing: boolean;
  /** Tracks previous frame Enter state for power-up edge-trigger. */
  prevUsePowerUp: boolean;

  /** Active boost timer & speed multiplier (from mini-turbo, LiPo Turbo, boost pad, or ramp trick). */
  boostSec: number;
  boostMult: number;
  boostSource: BoostSource;

  /** Active spin-out stun timer (seconds). */
  spinoutSec: number;
  spinoutVisualYaw: number;

  /** Ramp, airtime, trick & track-mechanic state. */
  airtimeSec: number;
  airTrickDone: boolean;
  airTrickAnimSec: number;
  onRampId: string | null;
  boostPadCooldowns: Record<string, number>;
  envHazardCooldownSec: number;
  hydroplaneSec: number;

  /** Per-car rocket-start hold timer during countdown. */
  rocketStartHoldSec: number;

  /** Race finish & network ack metadata. */
  finishedAtMs: number | null;
  lastAckInputSeq: number;

  /** Surface & grip telemetry for HUD. */
  surface: SurfaceType;
  surfaceLabel: string;
  /** Base surface road grip 0..1 (Paved 1.0, Dirt 0.8, Grass 0.58, Sand 0.4). */
  roadGrip: number;
  /** Effective traction 0..1 after accounting for drift/slip/spinout/boost. */
  effectiveGrip: number;
  /** Seconds spent continuously off-track on grass/sand (drives delayed mild slowdown). */
  offTrackSec: number;
  /** 0..1 intensity of vector cornering speed scrub (drives subtle tire-scrub dust/feedback). */
  cornerScrub: number;
  /** Visual ground/ramp pitch angle (rad, positive = nose up climbing ramp/slide). */
  groundPitch: number;

  /** Progress & race standings. */
  lap: number;
  checkpoint: number;
  maxCheckpointPassed: number;
  waypointIndex: number;
  raceProgress: number;
  place: number;

  /** Power-up inventory & roulette animation state. */
  heldPowerUp: DemoPowerUpId | null;
  heldCharges: number;
  rouletteSec: number;
  rouletteTarget: DemoPowerUpId | null;
  rouletteDisplay: DemoPowerUpId | null;
  activeBuffs: ActiveBuffState[];

  /** Wind-up animation timers & pending delayed activation flags for Sunblock Shield & Fizz Turbo. */
  sunblockSprayAnimSec: number;
  sunblockPending: boolean;
  sodaPourAnimSec: number;
  sodaTossAnimSec: number;
  fizzTurboPending: boolean;

  /** Active manual Aussie Thong melee slapper state (4.5s timer). */
  thongActiveSec: number;
  /** Must release initial activation Enter press before first manual slam triggers. */
  thongArmedForSlam: boolean;
  /** Visual & sim swing position: 0 = raised cocked overhead, 1 = slammed flat down. */
  thongSwingPos: number;
  /** True once the current press has struck ground (prevents repeating slap SFX while held). */
  thongSlamFired: boolean;
  /** True if currently forcing an upswing release after hitting the 0.7s pin hold cap. */
  thongForceRelease: boolean;
  /** Victim currently pinned/scooped under the slammed thong awaiting upswing release. */
  thongScoopedVictimId: string | null;
  /** Seconds the current victim has been held pinned under the thong (max 0.7s). */
  thongPinTimerSec: number;
  thongHitCooldowns: Record<string, number>;

  /** AI lane bias, cooldowns & wall-stuck recovery timers. */
  aiLaneOffset: number;
  aiUseCooldownSec: number;
  aiStuckSec: number;
  aiRecoverSec: number;
}

export interface SimHazard {
  id: string;
  powerUpId: DemoPowerUpId;
  /** Optional visual/behavior sub-variant (e.g. Bunnings Snag bread vs rolling sausage). */
  variant?: "snag_bread" | "rolling_sausage";
  ownerId: string;
  targetId: string | null;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  /** Previous fixed-tick pose for smooth 60/120 Hz hazard interpolation. */
  prevX?: number;
  prevY?: number;
  prevZ?: number;
  prevYaw?: number;
  prevRollAngle?: number;
  /** Accumulated roll angle (rad) for tumbling hazards like the rolling sausage. */
  rollAngle?: number;
  /** Elapsed age (s) since spawn — drives animations like the bread flopping flat. */
  ageSec?: number;
  /** Relative distance traveled (m) ahead of thrower for bounded projectiles like Gum Stick. */
  distanceTraveled?: number;
  /** Maximum relative range (m) before disappearing (e.g. 10m for Gum Stick). */
  maxRangeMeters?: number;
  /** Forward speed (m/s) of thrower at launch so 10m range is measured ahead of moving car. */
  throwBaseSpeed?: number;
  radius: number;
  ttlSec: number;
  armDelaySec: number;
  /** Used by Magpie Swarm for tracking flight phase & overhead circling time. */
  phase: "travel" | "lock" | "swoop";
  lockTimerSec: number;
  warnedTarget: boolean;
  waypointIndex: number;
}

export interface SimItemPad {
  id: string;
  x: number;
  y: number;
  z: number;
  available: boolean;
  respawnTimerSec: number;
  respawnSec: number;
}

export type SimEvent =
  | { type: "countdown_tick"; value: 3 | 2 | 1 | 0 }
  | { type: "rocket_start"; carId: string }
  | { type: "hop"; carId: string }
  | { type: "drift_tier"; carId: string; tier: 1 | 2 }
  | { type: "mini_turbo"; carId: string; tier: 1 | 2 }
  | { type: "item_pickup"; padId: string; powerUpId: DemoPowerUpId; carId: string; x: number; z: number }
  | { type: "roulette_lock"; carId: string; powerUpId: DemoPowerUpId }
  | { type: "powerup_use"; carId: string; powerUpId: DemoPowerUpId }
  | { type: "shield_ready"; carId: string }
  | { type: "fizz_boost_start"; carId: string }
  | { type: "thong_slap"; carId: string }
  | { type: "thong_hit"; attackerId: string; targetId: string }
  | { type: "shield_block"; carId: string; attackerPowerUp: DemoPowerUpId }
  | { type: "spinout"; carId: string; source: DemoPowerUpId }
  | { type: "magpie_warning"; targetId: string; attackerId: string }
  | { type: "magpie_strike"; targetId: string }
  | { type: "wall_bump"; carId: string; intensity: number }
  | { type: "car_bump"; carA: string; carB: string; intensity: number }
  | { type: "lap_complete"; carId: string; lap: number }
  | { type: "ramp_launch"; carId: string; rampId: string; speed: number }
  | { type: "air_trick"; carId: string }
  | { type: "ramp_land_boost"; carId: string; tricked: boolean }
  | { type: "boost_pad"; carId: string; padId: string }
  | {
      type: "env_hazard_hit";
      carId: string;
      hazardId: string;
      kind: DynamicTrackHazardKind;
      impact: DynamicTrackHazardImpact;
    }
  | { type: "car_finished"; carId: string; place: number; finishTimeMs: number };

export interface ProvingGroundQuery {
  track: TrackDefinition;
  getSurfaceAt(x: number, z: number, currentY?: number): SurfaceType;
  getHeightAt(x: number, z: number, currentY?: number): number;
  getNearestRespawn(x: number, z: number): { position: Vec3; yaw: number };
  getClosestWaypointIndex(x: number, z: number): number;
}
