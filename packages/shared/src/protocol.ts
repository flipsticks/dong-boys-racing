/**
 * Client <-> Server WebSocket protocol contracts for LAN multiplayer.
 */

import type { CarColorId, CarId, TuningPresetId } from "./cars.js";
import type { ScaleOverrides } from "./config.js";
import type { PowerUpId } from "./powerups.js";

export type RacePhase = "lobby" | "countdown" | "racing" | "finished";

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
}

export interface LobbySnapshot {
  phase: RacePhase;
  laps: number;
  trackId: string;
  scaleOverrides: ScaleOverrides;
  players: LobbyPlayerState[];
  lanUrl?: string;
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
  | { type: "host_settings"; laps?: number; scaleOverrides?: Partial<ScaleOverrides> }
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
