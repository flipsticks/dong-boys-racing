/**
 * Client <-> Server WebSocket protocol contracts for LAN multiplayer.
 */

import type { CarColorId, CarId, TuningPresetId } from "./cars.js";
import type { ScaleOverrides } from "./config.js";
import type { PowerUpId } from "./powerups.js";
import type {
  DynamicTrackHazardImpact,
  DynamicTrackHazardKind,
  PlayableTrackId,
  SurfaceType,
} from "./track.js";

export type RacePhase = "lobby" | "countdown" | "racing" | "finished";

export type BoostSource = "none" | "mini_turbo" | "lipo_turbo" | "boost_pad" | "ramp_trick";

export type NetSimEvent =
  | { type: "countdown_tick"; value: 3 | 2 | 1 | 0 }
  | { type: "rocket_start"; carId: string }
  | { type: "hop"; carId: string }
  | { type: "drift_tier"; carId: string; tier: 1 | 2 }
  | { type: "mini_turbo"; carId: string; tier: 1 | 2 }
  | { type: "item_pickup"; padId: string; powerUpId: PowerUpId; carId: string; x: number; z: number }
  | { type: "roulette_lock"; carId: string; powerUpId: PowerUpId }
  | { type: "powerup_use"; carId: string; powerUpId: PowerUpId }
  | { type: "shield_ready"; carId: string }
  | { type: "fizz_boost_start"; carId: string }
  | { type: "thong_slap"; carId: string }
  | { type: "thong_hit"; attackerId: string; targetId: string }
  | { type: "shield_block"; carId: string; attackerPowerUp: PowerUpId }
  | { type: "spinout"; carId: string; source: PowerUpId }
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

export interface LobbyPlayerState {
  playerId: string;
  name: string;
  carId: CarId;
  colorId: CarColorId;
  tuningId: TuningPresetId;
  ready: boolean;
  isHost: boolean;
  connected: boolean;
  /** Phase 2 optional flag. */
  isBot?: boolean;
}

export interface PlayerInputPacket {
  seq: number;
  /** -1 (full left) to +1 (full right). */
  steer: number;
  /** 0 to 1. */
  throttle: number;
  /** 0 to 1. */
  brake: number;
  drift: boolean;
  useItem: boolean;
  lookBack: boolean;
  clientTimeMs: number;
}

export interface CarSnapshot {
  playerId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vy: number;
  vz: number;
  speed: number;
  steerAngle: number;
  drifting: boolean;
  driftCharge: number;
  lap: number;
  checkpoint: number;
  /** Normalized progress along total race for live standings. */
  raceProgress: number;
  place: number;
  finishedAtMs: number | null;
  heldPowerUp: PowerUpId | null;
  heldCharges: number;
  activeBuffs: ActiveBuffState[];
  lastAckInputSeq: number;

  // Backwards-compatible additive visual/telemetry fields
  driftDir?: -1 | 0 | 1;
  driftTier?: 0 | 1 | 2;
  braking?: boolean;
  reversing?: boolean;
  groundPitch?: number;
  spinoutSec?: number;
  spinoutVisualYaw?: number;
  boostSec?: number;
  boostSource?: BoostSource;
  rouletteSec?: number;
  rouletteDisplay?: PowerUpId | null;
  sunblockSprayAnimSec?: number;
  sodaPourAnimSec?: number;
  sodaTossAnimSec?: number;
  thongActiveSec?: number;
  thongSwingPos?: number;
  thongScoopedVictimId?: string | null;
  surface?: SurfaceType;
  airtimeSec?: number;
  airTrickDone?: boolean;
  hydroplaneSec?: number;
}

export interface ActiveBuffState {
  id: PowerUpId;
  remainingSec: number;
}

export interface ActiveHazardSnapshot {
  hazardId: string;
  powerUpId: PowerUpId;
  ownerId: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  ttlSec: number;

  // Backwards-compatible additive animation/projectile fields
  variant?: "snag_bread" | "rolling_sausage";
  targetId?: string | null;
  phase?: "travel" | "lock" | "swoop";
  rollAngle?: number;
  ageSec?: number;
  distanceTraveled?: number;
  maxRangeMeters?: number;
}

export interface ItemPadSnapshot {
  padId: string;
  available: boolean;
}

export interface RaceStateSnapshot {
  serverTick: number;
  serverTimeMs: number;
  phase: RacePhase;
  countdownRemainingSec: number;
  elapsedRaceMs: number;
  cars: CarSnapshot[];
  hazards: ActiveHazardSnapshot[];
  itemPads: ItemPadSnapshot[];
  finishGraceRemainingSec?: number;
  events?: NetSimEvent[];
}

export interface LobbySnapshot {
  phase: RacePhase;
  laps: number;
  trackId: string;
  scaleOverrides: ScaleOverrides;
  players: LobbyPlayerState[];
  lanUrl?: string;
  botCount?: number;
  maxPlayers?: number;
  mdnsUrl?: string;
  lanIps?: string[];
  lanQrSvg?: string;
}

export interface RaceResultEntry {
  playerId: string;
  name: string;
  carId: CarId;
  colorId: CarColorId;
  tuningId: TuningPresetId;
  place: number;
  finishTimeMs: number | null;
}

// ---------------------------------------------------------------------------
// Client -> Server Messages
// ---------------------------------------------------------------------------

export type ClientMessage =
  | { type: "hello"; name: string; playerId?: string }
  | { type: "lobby_update"; name?: string; carId?: CarId; colorId?: CarColorId; tuningId?: TuningPresetId; ready?: boolean }
  | {
      type: "host_settings";
      laps?: number;
      trackId?: PlayableTrackId;
      botCount?: number;
      scaleOverrides?: Partial<ScaleOverrides>;
    }
  | { type: "host_start_race" }
  | { type: "host_return_to_lobby" }
  | { type: "input"; packet: PlayerInputPacket }
  | { type: "ping"; clientTimeMs: number };

// ---------------------------------------------------------------------------
// Server -> Client Messages
// ---------------------------------------------------------------------------

export type ServerMessage =
  | { type: "welcome"; playerId: string; isHost: boolean; lobby: LobbySnapshot }
  | { type: "lobby_state"; lobby: LobbySnapshot }
  | { type: "race_snapshot"; snapshot: RaceStateSnapshot }
  | { type: "powerup_event"; event: "picked" | "activated" | "hit" | "blocked"; playerId: string; targetId?: string; powerUpId: PowerUpId }
  | { type: "race_finished"; results: RaceResultEntry[] }
  | { type: "pong"; clientTimeMs: number; serverTimeMs: number }
  | { type: "error"; message: string };
