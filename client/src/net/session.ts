import {
  DEFAULT_SCALE_OVERRIDES,
  GAME_CONFIG,
  RC_PHYSICS_PARAMS,
  type CarColorId,
  type CarId,
  type LobbyPlayerState,
  type LobbySnapshot,
  type NetSimEvent,
  type PlayableTrackId,
  type PowerUpId,
  type RacePhase,
  type RaceResultEntry,
  type RaceStateSnapshot,
  type ScaleOverrides,
  type ServerMessage,
  type TuningPresetId,
} from "@dbr/shared";
import {
  DEFAULT_PHYSICS_PARAMS,
  DEMO_POWERUP_IDS,
  RaceSimulation,
  StaticColliderGrid,
  type DemoPowerUpId,
  type DriverInput,
  type PhysicsParams,
  type ProvingGroundData,
  type RaceRosterEntry,
  type SimCarState,
  type SimEvent,
  type SimHazard,
  type SimItemPad,
} from "../gameplay/sim";
import {
  RemoteSnapshotInterpolator,
  type WorldItemPadMeta,
} from "./interpolator";
import { LocalCarPredictor, type CarIdentityMeta } from "./predictor";
import { LanWsClient, type LanWsClientOptions } from "./wsClient";

export type SessionMode = "solo" | "explorer" | "host" | "join";

export interface LobbyUpdatePatch {
  name?: string;
  carId?: CarId;
  colorId?: CarColorId;
  tuningId?: TuningPresetId;
  ready?: boolean;
}

export interface HostSettingsPatch {
  trackId?: PlayableTrackId;
  laps?: number;
  botCount?: number;
  scaleOverrides?: Partial<ScaleOverrides>;
}

export interface SessionFrameState {
  cars: SimCarState[];
  localCar: SimCarState;
  hazards: SimHazard[];
  itemPads: SimItemPad[];
  events: SimEvent[];
  countdownStage: 3 | 2 | 1 | 0;
  elapsedSec: number;
  finishGraceRemainingSec: number | null;
  phase: RacePhase;
  /** Fixed-step render interpolation alpha (0..1) for smooth 60/120 Hz car/camera rigs. */
  renderAlpha: number;
}

export interface GameSession {
  readonly mode: SessionMode;
  readonly connected: boolean;
  readonly localPlayerId: string;
  readonly isHost: boolean;
  readonly rttMs: number;
  readonly lobby: LobbySnapshot;
  readonly phase: RacePhase;
  readonly results: RaceResultEntry[] | null;

  updateLobby(patch: LobbyUpdatePatch): void;
  updateHostSettings(patch: HostSettingsPatch): void;
  startRace(): void;
  returnToLobby(): void;
  sendInput(input: DriverInput, lookBack: boolean): void;
  stepRender(frameDt: number): SessionFrameState;

  onLobbyChange(cb: (lobby: LobbySnapshot) => void): () => void;
  onPhaseChange(cb: (phase: RacePhase) => void): () => void;
  onResults(cb: (results: RaceResultEntry[]) => void): () => void;
  onError(cb: (message: string) => void): () => void;

  dispose(): void;
}

// ---------------------------------------------------------------------------
// Optional Electron Embedded Host Desktop Bridge (`window.dbrDesktop`)
// ---------------------------------------------------------------------------

export interface DesktopHostInfo {
  running: boolean;
  port: number;
  lanUrl?: string;
  mdnsUrl?: string;
  lanIps?: string[];
  lanQrSvg?: string;
}

export interface DesktopBridge {
  isDesktop?: boolean;
  startHostServer?: (opts?: { port?: number }) => Promise<DesktopHostInfo>;
  stopHostServer?: () => Promise<void>;
  getHostStatus?: () => Promise<DesktopHostInfo>;
  openExternal?: (url: string) => Promise<void> | void;
}

/** Detects the optional Electron embedded-host preload bridge (`window.dbrDesktop`). */
export function getDesktopBridge(): DesktopBridge | null {
  if (typeof window === "undefined") return null;
  const candidate = (window as Window & { dbrDesktop?: DesktopBridge }).dbrDesktop;
  return candidate && typeof candidate === "object" ? candidate : null;
}

// ---------------------------------------------------------------------------
// Shared Wodonga Bot Roster & Helpers
// ---------------------------------------------------------------------------

export interface WodongaBotProfile {
  id: string;
  name: string;
  carId: CarId;
  colorId: CarColorId;
  tuningId: TuningPresetId;
}

export const WODONGA_BOT_ROSTER: readonly WodongaBotProfile[] = [
  { id: "bot_dazza", name: "Dazza • Belvoir", carId: "subaru_xv", colorId: "orange", tuningId: "speed" },
  { id: "bot_shazza", name: "Shazza • High St", carId: "commodore_2006", colorId: "blue", tuningId: "acceleration" },
  { id: "bot_bazza", name: "Bazza • Hume Weir", carId: "hilux_2020", colorId: "white", tuningId: "handling" },
  { id: "bot_kazza", name: "Kazza • Elgin Blvd", carId: "falcon_2012", colorId: "light_blue", tuningId: "speed" },
  { id: "bot_wazza", name: "Wazza • Leneva", carId: "festiva_1999", colorId: "green", tuningId: "handling" },
  { id: "bot_jazza", name: "Jazza • Bandiana", carId: "i30_2015", colorId: "orange", tuningId: "acceleration" },
  { id: "bot_mazza", name: "Mazza • Killara", carId: "mx5_nd", colorId: "dark_green", tuningId: "balanced" },
] as const;

const FIXED_DT = 1 / GAME_CONFIG.PHYSICS_HZ;
const INPUT_SEND_INTERVAL_SEC = 1 / GAME_CONFIG.SERVER_TICK_HZ;
const SOLO_LOCAL_ID = "local_player";

const IDLE_INPUT: DriverInput = {
  steer: 0,
  throttle: 0,
  reverse: 0,
  brakeDrift: false,
  usePowerUp: false,
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function isDemoPowerUpId(id: PowerUpId): id is DemoPowerUpId {
  return (DEMO_POWERUP_IDS as readonly string[]).includes(id);
}

/** Converts an authoritative server `NetSimEvent` into a client `SimEvent` for audio/HUD/particles. */
export function mapNetSimEvent(ev: NetSimEvent): SimEvent | null {
  switch (ev.type) {
    case "item_pickup":
      return isDemoPowerUpId(ev.powerUpId)
        ? { type: "item_pickup", padId: ev.padId, powerUpId: ev.powerUpId, carId: ev.carId, x: ev.x, z: ev.z }
        : null;
    case "roulette_lock":
      return isDemoPowerUpId(ev.powerUpId)
        ? { type: "roulette_lock", carId: ev.carId, powerUpId: ev.powerUpId }
        : null;
    case "powerup_use":
      return isDemoPowerUpId(ev.powerUpId)
        ? { type: "powerup_use", carId: ev.carId, powerUpId: ev.powerUpId }
        : null;
    case "shield_block":
      return isDemoPowerUpId(ev.attackerPowerUp)
        ? { type: "shield_block", carId: ev.carId, attackerPowerUp: ev.attackerPowerUp }
        : null;
    case "spinout":
      return isDemoPowerUpId(ev.source)
        ? { type: "spinout", carId: ev.carId, source: ev.source }
        : null;
    default:
      return ev;
  }
}

function extractWorldItemPads(world: ProvingGroundData): WorldItemPadMeta[] {
  return world.track.itemPads.map((p) => ({
    id: p.id,
    x: p.position.x,
    y: p.position.y,
    z: p.position.z,
    respawnSec: p.respawnSec,
  }));
}

function countdownSecToStage(countdownRemainingSec: number): 3 | 2 | 1 | 0 {
  if (countdownRemainingSec > 1.7) return 3;
  if (countdownRemainingSec > 0.85) return 2;
  if (countdownRemainingSec > 0) return 1;
  return 0;
}

// ---------------------------------------------------------------------------
// SoloSession (Solo Grand Prix & Park Explorer Free-Roam — 0 network overhead)
// ---------------------------------------------------------------------------

export interface SoloSessionOptions {
  mode?: "solo" | "explorer";
  world: ProvingGroundData;
  params?: Partial<PhysicsParams>;
  playerName?: string;
  carId?: CarId;
  colorId?: CarColorId;
  tuningId?: TuningPresetId;
  trackId?: PlayableTrackId;
  laps?: number;
  botCount?: number;
  /** If true, enters the track immediately on construction instead of waiting in `"lobby"`. */
  autoStart?: boolean;
}

export class SoloSession implements GameSession {
  readonly mode: "solo" | "explorer";
  readonly connected = true;
  readonly localPlayerId = SOLO_LOCAL_ID;
  readonly isHost = true;
  readonly rttMs = 0;

  private sim: RaceSimulation;
  private readonly simParamOverrides: Partial<PhysicsParams>;
  private _phase: RacePhase = "lobby";
  private _results: RaceResultEntry[] | null = null;
  private _lobby: LobbySnapshot;

  private latestInput: DriverInput = { ...IDLE_INPUT };
  private accumulator = 0;
  private disposed = false;

  private readonly lobbyListeners = new Set<(lobby: LobbySnapshot) => void>();
  private readonly phaseListeners = new Set<(phase: RacePhase) => void>();
  private readonly resultsListeners = new Set<(results: RaceResultEntry[]) => void>();
  private readonly errorListeners = new Set<(message: string) => void>();

  constructor(options: SoloSessionOptions) {
    this.mode = options.mode ?? "solo";
    this.simParamOverrides = { ...RC_PHYSICS_PARAMS, ...(options.params ?? {}) };

    const carId: CarId = options.carId ?? "mx5_nd";
    const colorId: CarColorId = options.colorId ?? "red";
    const tuningId: TuningPresetId = options.tuningId ?? "speed";
    const trackId: PlayableTrackId = options.trackId ?? "belvoir";
    const laps = clamp(
      Math.round(options.laps ?? GAME_CONFIG.DEFAULT_LAPS),
      GAME_CONFIG.MIN_LAPS,
      GAME_CONFIG.MAX_LAPS
    );
    const botCount =
      this.mode === "explorer"
        ? 0
        : clamp(Math.round(options.botCount ?? 3), 0, GAME_CONFIG.MAX_PLAYERS - 1);

    const localPlayer: LobbyPlayerState = {
      playerId: SOLO_LOCAL_ID,
      name: (options.playerName ?? "YOU").trim() || "YOU",
      carId,
      colorId,
      tuningId,
      ready: true,
      isHost: true,
      connected: true,
      isBot: false,
    };

    this._lobby = {
      phase: "lobby",
      laps,
      trackId,
      scaleOverrides: { ...DEFAULT_SCALE_OVERRIDES },
      players: [localPlayer, ...this.buildBotLobbyEntries(botCount)],
      botCount,
      maxPlayers: GAME_CONFIG.MAX_PLAYERS,
    };

    this.sim = new RaceSimulation(tuningId, options.world, this.simParamOverrides);
    this.rebuildSimulationFromLobby(false);

    if (options.autoStart) {
      this.startRace();
    }
  }

  get lobby(): LobbySnapshot {
    return this._lobby;
  }

  get phase(): RacePhase {
    return this._phase;
  }

  get results(): RaceResultEntry[] | null {
    return this._results;
  }

  /** Direct handle to the underlying local `RaceSimulation` (useful for explorer spot jumps/HUD). */
  get simulation(): RaceSimulation {
    return this.sim;
  }

  /** Replaces the active track world (e.g. switching between Belvoir Park & Wodonga CBD). */
  setWorld(world: ProvingGroundData): void {
    const localPlayer = this.getLocalLobbyPlayer();
    this.sim = new RaceSimulation(localPlayer.tuningId, world, this.simParamOverrides);
    this.rebuildSimulationFromLobby(this._phase !== "lobby");
  }

  respawnLocalCar(): void {
    this.sim.respawnCar(this.localPlayerId);
  }

  updateLobby(patch: LobbyUpdatePatch): void {
    if (this.disposed) return;
    const local = this.getLocalLobbyPlayer();
    if (patch.name !== undefined) {
      const cleaned = patch.name.trim();
      if (cleaned.length > 0) local.name = cleaned.slice(0, 24);
    }
    if (patch.carId !== undefined) local.carId = patch.carId;
    if (patch.colorId !== undefined) local.colorId = patch.colorId;
    if (patch.tuningId !== undefined) {
      local.tuningId = patch.tuningId;
      if (this._phase !== "lobby") {
        this.sim.setPlayerTuning(patch.tuningId);
      }
    }
    if (patch.ready !== undefined) local.ready = patch.ready;

    if (this._phase === "lobby") {
      this.rebuildSimulationFromLobby(false);
    }
    this.emitLobby();
  }

  updateHostSettings(patch: HostSettingsPatch): void {
    if (this.disposed) return;
    if (patch.trackId !== undefined) {
      this._lobby.trackId = patch.trackId;
    }
    if (patch.laps !== undefined) {
      this._lobby.laps = clamp(
        Math.round(patch.laps),
        GAME_CONFIG.MIN_LAPS,
        GAME_CONFIG.MAX_LAPS
      );
    }
    if (patch.botCount !== undefined) {
      const nextBots =
        this.mode === "explorer"
          ? 0
          : clamp(Math.round(patch.botCount), 0, GAME_CONFIG.MAX_PLAYERS - 1);
      this._lobby.botCount = nextBots;
      const local = this.getLocalLobbyPlayer();
      this._lobby.players = [local, ...this.buildBotLobbyEntries(nextBots)];
    }
    if (patch.scaleOverrides !== undefined) {
      this._lobby.scaleOverrides = {
        ...this._lobby.scaleOverrides,
        ...patch.scaleOverrides,
      };
    }

    if (this._phase === "lobby") {
      this.rebuildSimulationFromLobby(false);
    }
    this.emitLobby();
  }

  startRace(): void {
    if (this.disposed) return;
    this._results = null;
    this.accumulator = 0;
    this.rebuildSimulationFromLobby(true);

    const nextPhase: RacePhase = this.sim.countdownSec > 0 ? "countdown" : "racing";
    this.setPhase(nextPhase);
    this.emitLobby();
  }

  returnToLobby(): void {
    if (this.disposed) return;
    this._results = null;
    this.accumulator = 0;
    this.rebuildSimulationFromLobby(false);
    this.setPhase("lobby");
    this.emitLobby();
  }

  sendInput(input: DriverInput, _lookBack: boolean): void {
    this.latestInput = {
      steer: input.steer,
      throttle: input.throttle,
      reverse: input.reverse,
      brakeDrift: input.brakeDrift,
      usePowerUp: input.usePowerUp,
    };
  }

  stepRender(frameDt: number): SessionFrameState {
    const dt = clamp(frameDt, 0, 0.05);

    if (this._phase !== "lobby") {
      this.accumulator += dt;
      let steps = 0;
      while (this.accumulator >= FIXED_DT && steps < 4) {
        this.sim.step(FIXED_DT, this.latestInput);
        this.accumulator -= FIXED_DT;
        steps++;
      }
      if (steps === 4 && this.accumulator > FIXED_DT) {
        this.accumulator = 0;
      }

      if (this._phase === "countdown" && this.sim.countdownSec <= 0) {
        this.setPhase("racing");
      }

      // Solo Grand Prix: trigger instant Podium results as soon as local player crosses final finish line
      if (this.mode === "solo" && this._phase === "racing") {
        const localCar = this.findLocalCar();
        if (localCar.finishedAtMs !== null) {
          this.finalizeSoloResults();
        }
      }
    }

    const alpha = this._phase === "lobby" ? 1 : clamp(this.accumulator / FIXED_DT, 0, 1);
    const events = this.sim.drainEvents();
    const localCar = this.findLocalCar();

    return {
      cars: this.sim.cars,
      localCar,
      hazards: this.sim.hazards,
      itemPads: this.sim.itemPads,
      events,
      countdownStage: this.sim.countdownStage,
      elapsedSec: this.sim.elapsedSec,
      finishGraceRemainingSec: null,
      phase: this._phase,
      renderAlpha: alpha,
    };
  }

  onLobbyChange(cb: (lobby: LobbySnapshot) => void): () => void {
    this.lobbyListeners.add(cb);
    return () => this.lobbyListeners.delete(cb);
  }

  onPhaseChange(cb: (phase: RacePhase) => void): () => void {
    this.phaseListeners.add(cb);
    return () => this.phaseListeners.delete(cb);
  }

  onResults(cb: (results: RaceResultEntry[]) => void): () => void {
    this.resultsListeners.add(cb);
    return () => this.resultsListeners.delete(cb);
  }

  onError(cb: (message: string) => void): () => void {
    this.errorListeners.add(cb);
    return () => this.errorListeners.delete(cb);
  }

  dispose(): void {
    this.disposed = true;
    this.lobbyListeners.clear();
    this.phaseListeners.clear();
    this.resultsListeners.clear();
    this.errorListeners.clear();
  }

  private getLocalLobbyPlayer(): LobbyPlayerState {
    return this._lobby.players[0];
  }

  private findLocalCar(): SimCarState {
    return this.sim.cars.find((c) => c.id === this.localPlayerId) ?? this.sim.cars[0];
  }

  private buildBotLobbyEntries(count: number): LobbyPlayerState[] {
    const out: LobbyPlayerState[] = [];
    for (let i = 0; i < count; i++) {
      const bot = WODONGA_BOT_ROSTER[i % WODONGA_BOT_ROSTER.length];
      out.push({
        playerId: bot.id,
        name: bot.name,
        carId: bot.carId,
        colorId: bot.colorId,
        tuningId: bot.tuningId,
        ready: true,
        isHost: false,
        connected: true,
        isBot: true,
      });
    }
    return out;
  }

  private rebuildSimulationFromLobby(activeStart: boolean): void {
    const laneSpan = Math.min(4.2, (this.sim.world.track.waypoints[0]?.halfWidth ?? 9.0) * 0.3);
    const players = this.mode === "explorer" ? [this.getLocalLobbyPlayer()] : this._lobby.players;
    const total = players.length;

    // Place human at the back of the solo pack for exciting overtakes (slot 0 in explorer / 1-car)
    const roster: RaceRosterEntry[] = players.map((p, idx) => {
      const isHuman = !p.isBot;
      const slotIndex = isHuman ? Math.max(0, total - 1) : idx - 1;
      const laneOffset = isHuman ? 0 : (((idx - 1) % 3) - 1) * laneSpan;
      return {
        id: p.playerId,
        name: p.name,
        carId: p.carId,
        colorId: p.colorId,
        tuningId: p.tuningId,
        isBot: Boolean(p.isBot),
        slotIndex,
        laneOffset,
      };
    });

    const isExplorer = this.mode === "explorer";
    this.sim.aiEnabled = !isExplorer;
    this.sim.resetWithRoster(
      roster,
      {
        targetLaps: isExplorer ? 999 : this._lobby.laps,
        countdownSec: !activeStart || isExplorer ? 0 : 2.55,
      },
      false
    );
  }

  private finalizeSoloResults(): void {
    const sorted = [...this.sim.cars].sort((a, b) => a.place - b.place);
    const results: RaceResultEntry[] = sorted.map((c) => ({
      playerId: c.id,
      name: c.name,
      carId: c.carId,
      colorId: c.colorId,
      tuningId: c.tuningId,
      place: c.place,
      finishTimeMs: c.finishedAtMs,
    }));

    this._results = results;
    this.setPhase("finished");
    this.emitLobby();
    for (const cb of this.resultsListeners) {
      cb(results);
    }
  }

  private setPhase(phase: RacePhase): void {
    if (this._phase === phase) return;
    this._phase = phase;
    this._lobby.phase = phase;
    for (const cb of this.phaseListeners) {
      cb(phase);
    }
  }

  private emitLobby(): void {
    const snapshot: LobbySnapshot = {
      ...this._lobby,
      scaleOverrides: { ...this._lobby.scaleOverrides },
      players: this._lobby.players.map((p) => ({ ...p })),
    };
    for (const cb of this.lobbyListeners) {
      cb(snapshot);
    }
  }
}

// ---------------------------------------------------------------------------
// NetworkSession (LAN Host / Join over WebSocket + 60 Hz Prediction + 80ms Interp)
// ---------------------------------------------------------------------------

export interface NetworkSessionOptions {
  mode: "host" | "join";
  serverUrl: string;
  playerName: string;
  world: ProvingGroundData;
  params?: Partial<PhysicsParams>;
  initialCarId?: CarId;
  initialColorId?: CarColorId;
  initialTuningId?: TuningPresetId;
  wsOptions?: LanWsClientOptions;
  wsClient?: LanWsClient;
}

export class NetworkSession implements GameSession {
  readonly mode: "host" | "join";
  readonly wsClient: LanWsClient;
  readonly predictor: LocalCarPredictor;
  readonly interpolator: RemoteSnapshotInterpolator;

  private world: ProvingGroundData;
  private colliderGrid: StaticColliderGrid;
  private worldItemPads: WorldItemPadMeta[];
  private readonly params: PhysicsParams;

  private _localPlayerId = "";
  private _isHost: boolean;
  private _phase: RacePhase = "lobby";
  private _results: RaceResultEntry[] | null = null;
  private _lobby: LobbySnapshot;

  private playerName: string;
  private initialLobbyPatch: LobbyUpdatePatch | null;
  private sentInitialPatch = false;

  private latestInput: DriverInput = { ...IDLE_INPUT };
  private latestLookBack = false;
  private prevRawUsePowerUp = false;
  private latchedUseItemEdge = false;

  private inputSeq = 0;
  private physicsAccum = 0;
  private inputSendAccum = 0;
  private lastEventTick = -1;
  private pendingEvents: SimEvent[] = [];
  private finishGraceRemainingSec: number | null = null;
  private disposed = false;

  private readonly unsubs: Array<() => void> = [];
  private readonly lobbyListeners = new Set<(lobby: LobbySnapshot) => void>();
  private readonly phaseListeners = new Set<(phase: RacePhase) => void>();
  private readonly resultsListeners = new Set<(results: RaceResultEntry[]) => void>();
  private readonly errorListeners = new Set<(message: string) => void>();

  constructor(options: NetworkSessionOptions) {
    this.mode = options.mode;
    this._isHost = options.mode === "host";
    this.playerName = options.playerName.trim() || "Racer";
    this.world = options.world;
    this.colliderGrid = new StaticColliderGrid(options.world.track.colliders, 12);
    this.worldItemPads = extractWorldItemPads(options.world);
    this.params = {
      ...DEFAULT_PHYSICS_PARAMS,
      ...RC_PHYSICS_PARAMS,
      ...(options.params ?? {}),
    };

    const initialMeta: CarIdentityMeta = {
      id: "pending_local",
      name: this.playerName,
      carId: options.initialCarId ?? "mx5_nd",
      colorId: options.initialColorId ?? "red",
      tuningId: options.initialTuningId ?? "balanced",
      isBot: false,
    };

    this.initialLobbyPatch =
      options.initialCarId || options.initialColorId || options.initialTuningId
        ? {
            carId: options.initialCarId,
            colorId: options.initialColorId,
            tuningId: options.initialTuningId,
          }
        : null;

    this._lobby = {
      phase: "lobby",
      laps: GAME_CONFIG.DEFAULT_LAPS,
      trackId: "belvoir",
      scaleOverrides: { ...DEFAULT_SCALE_OVERRIDES },
      players: [],
      botCount: 0,
      maxPlayers: GAME_CONFIG.MAX_PLAYERS,
    };

    this.predictor = new LocalCarPredictor(initialMeta, this.world, 0);
    this.interpolator = new RemoteSnapshotInterpolator();
    this.wsClient = options.wsClient ?? new LanWsClient(options.wsOptions);

    if (this.wsClient.playerId) {
      this._localPlayerId = this.wsClient.playerId;
      this.predictor.syncIdentity({ ...initialMeta, id: this._localPlayerId });
    }

    this.unsubs.push(
      this.wsClient.onOpen(() => {
        this.wsClient.send({
          type: "hello",
          name: this.playerName,
          playerId: this.wsClient.playerId,
        });
      }),
      this.wsClient.onMessage((msg) => this.handleServerMessage(msg)),
      this.wsClient.onClose((info) => {
        if (!info.willReconnect && !this.disposed) {
          this.emitError("Lost connection to LAN host");
        }
        this.emitLobby();
      }),
      this.wsClient.onError((msg) => this.emitError(msg))
    );

    this.wsClient.connect(options.serverUrl);
  }

  get connected(): boolean {
    return this.wsClient.connected;
  }

  get localPlayerId(): string {
    return this._localPlayerId;
  }

  get isHost(): boolean {
    return this._isHost;
  }

  get rttMs(): number {
    return this.wsClient.rttMs;
  }

  get lobby(): LobbySnapshot {
    return this._lobby;
  }

  get phase(): RacePhase {
    return this._phase;
  }

  get results(): RaceResultEntry[] | null {
    return this._results;
  }

  /** Updates the local track geometry & spatial collider grid (e.g. when host changes track). */
  setWorld(world: ProvingGroundData): void {
    this.world = world;
    this.colliderGrid = new StaticColliderGrid(world.track.colliders, 12);
    this.worldItemPads = extractWorldItemPads(world);
    this.predictor.reset(this.getLocalCarMeta(), this.world, 0);
    this.interpolator.clear();
  }

  updateLobby(patch: LobbyUpdatePatch): void {
    if (this.disposed) return;
    if (patch.name !== undefined) {
      const cleaned = patch.name.trim();
      if (cleaned.length > 0) this.playerName = cleaned.slice(0, 24);
    }
    this.wsClient.send({
      type: "lobby_update",
      name: patch.name,
      carId: patch.carId,
      colorId: patch.colorId,
      tuningId: patch.tuningId,
      ready: patch.ready,
    });
  }

  updateHostSettings(patch: HostSettingsPatch): void {
    if (this.disposed) return;
    this.wsClient.send({
      type: "host_settings",
      laps: patch.laps,
      trackId: patch.trackId,
      botCount: patch.botCount,
      scaleOverrides: patch.scaleOverrides,
    });
  }

  startRace(): void {
    if (this.disposed) return;
    this.wsClient.send({ type: "host_start_race" });
  }

  returnToLobby(): void {
    if (this.disposed) return;
    this.wsClient.send({ type: "host_return_to_lobby" });
  }

  sendInput(input: DriverInput, lookBack: boolean): void {
    if (input.usePowerUp && !this.prevRawUsePowerUp) {
      this.latchedUseItemEdge = true;
    }
    this.prevRawUsePowerUp = input.usePowerUp;

    this.latestInput = {
      steer: input.steer,
      throttle: input.throttle,
      reverse: input.reverse,
      brakeDrift: input.brakeDrift,
      usePowerUp: input.usePowerUp,
    };
    this.latestLookBack = lookBack;
  }

  stepRender(frameDt: number): SessionFrameState {
    const dt = clamp(frameDt, 0, 0.05);

    // 1. Fixed 60 Hz client-side prediction for the local car while actively racing
    const canPredictLocal =
      this._phase === "racing" &&
      this.predictor.isInitialized &&
      this.predictor.car.finishedAtMs === null;

    if (canPredictLocal) {
      this.physicsAccum += dt;
      let steps = 0;
      while (this.physicsAccum >= FIXED_DT && steps < 4) {
        this.inputSeq += 1;
        this.predictor.predictStep(
          this.inputSeq,
          this.latestInput,
          this.world,
          this.colliderGrid,
          this.params
        );
        this.physicsAccum -= FIXED_DT;
        steps++;
      }
      if (steps === 4 && this.physicsAccum > FIXED_DT) {
        this.physicsAccum = 0;
      }
    } else {
      this.physicsAccum = 0;
    }

    // 2. Smoothly decay visual reconciliation error every frame
    this.predictor.decayVisualError(dt);

    // 3. Transmit PlayerInputPackets at 30 Hz during countdown & racing (latching useItem edges!)
    if (this._phase === "countdown" || this._phase === "racing") {
      this.inputSendAccum += dt;
      if (this.inputSendAccum >= INPUT_SEND_INTERVAL_SEC) {
        this.inputSendAccum %= INPUT_SEND_INTERVAL_SEC;
        if (!canPredictLocal) {
          this.inputSeq += 1;
        }
        const useItem = this.latestInput.usePowerUp || this.latchedUseItemEdge;
        this.latchedUseItemEdge = false;

        this.wsClient.send({
          type: "input",
          packet: {
            seq: this.inputSeq,
            steer: this.latestInput.steer,
            throttle: this.latestInput.throttle,
            brake: this.latestInput.reverse,
            drift: this.latestInput.brakeDrift,
            useItem,
            lookBack: this.latestLookBack,
            clientTimeMs: performance.now(),
          },
        });
      }
    } else {
      this.inputSendAccum = 0;
      this.latchedUseItemEdge = false;
    }

    // 4. Sample interpolated remote cars, hazards & item pads at (now + clockOffset) - 80ms
    const playersById = new Map<string, LobbyPlayerState>();
    for (let i = 0; i < this._lobby.players.length; i++) {
      const p = this._lobby.players[i];
      playersById.set(p.playerId, p);
    }

    const remoteSample = this.interpolator.sample(this.wsClient.serverClockOffsetMs, dt, {
      excludePlayerId: this._localPlayerId || undefined,
      localPlayerId: this._localPlayerId || undefined,
      playersById,
      worldItemPads: this.worldItemPads,
    });

    const localCar = this.predictor.getRenderCar();
    const cars: SimCarState[] = [localCar, ...remoteSample.cars];

    const events = this.pendingEvents.length > 0 ? this.pendingEvents.splice(0) : [];
    const renderAlpha = canPredictLocal ? clamp(this.physicsAccum / FIXED_DT, 0, 1) : 1;

    return {
      cars,
      localCar,
      hazards: remoteSample.hazards,
      itemPads: remoteSample.itemPads,
      events,
      countdownStage: countdownSecToStage(remoteSample.countdownRemainingSec),
      elapsedSec: remoteSample.elapsedRaceMs / 1000,
      finishGraceRemainingSec:
        remoteSample.finishGraceRemainingSec ?? this.finishGraceRemainingSec,
      phase: this._phase,
      renderAlpha,
    };
  }

  onLobbyChange(cb: (lobby: LobbySnapshot) => void): () => void {
    this.lobbyListeners.add(cb);
    return () => this.lobbyListeners.delete(cb);
  }

  onPhaseChange(cb: (phase: RacePhase) => void): () => void {
    this.phaseListeners.add(cb);
    return () => this.phaseListeners.delete(cb);
  }

  onResults(cb: (results: RaceResultEntry[]) => void): () => void {
    this.resultsListeners.add(cb);
    return () => this.resultsListeners.delete(cb);
  }

  onError(cb: (message: string) => void): () => void {
    this.errorListeners.add(cb);
    return () => this.errorListeners.delete(cb);
  }

  dispose(): void {
    this.disposed = true;
    for (const unsub of this.unsubs) {
      unsub();
    }
    this.unsubs.length = 0;
    this.wsClient.dispose();
    this.interpolator.clear();
    this.pendingEvents.length = 0;
    this.lobbyListeners.clear();
    this.phaseListeners.clear();
    this.resultsListeners.clear();
    this.errorListeners.clear();
  }

  private handleServerMessage(msg: ServerMessage): void {
    if (this.disposed) return;

    switch (msg.type) {
      case "welcome": {
        this._localPlayerId = msg.playerId;
        this._isHost = msg.isHost;
        this.applyLobbySnapshot(msg.lobby);
        this.predictor.syncIdentity(this.getLocalCarMeta());

        if (!this.sentInitialPatch && this.initialLobbyPatch) {
          this.sentInitialPatch = true;
          this.updateLobby(this.initialLobbyPatch);
        }
        break;
      }

      case "lobby_state": {
        this.applyLobbySnapshot(msg.lobby);
        break;
      }

      case "race_snapshot": {
        this.handleRaceSnapshot(msg.snapshot);
        break;
      }

      case "race_finished": {
        this._results = msg.results;
        this.setPhase("finished");
        for (const cb of this.resultsListeners) {
          cb(msg.results);
        }
        break;
      }

      case "error": {
        this.emitError(msg.message);
        break;
      }

      case "powerup_event":
      case "pong":
        break;
    }
  }

  private applyLobbySnapshot(lobby: LobbySnapshot): void {
    this._lobby = lobby;
    if (this._localPlayerId) {
      const me = lobby.players.find((p) => p.playerId === this._localPlayerId);
      if (me) {
        this._isHost = me.isHost;
        this.predictor.syncIdentity({
          id: me.playerId,
          name: me.name,
          carId: me.carId,
          colorId: me.colorId,
          tuningId: me.tuningId,
          isBot: false,
        });
      }
    }

    if (lobby.phase === "lobby" && this._phase !== "lobby") {
      this._results = null;
      this.finishGraceRemainingSec = null;
      this.lastEventTick = -1;
      this.pendingEvents.length = 0;
      this.interpolator.clear();
      this.predictor.reset(this.getLocalCarMeta(), this.world, 0);
    }

    this.setPhase(lobby.phase);
    this.emitLobby();
  }

  private handleRaceSnapshot(snapshot: RaceStateSnapshot): void {
    this.wsClient.observeServerTime(snapshot.serverTimeMs);

    // Reset event dedupe cursor if a fresh race starts
    if (snapshot.serverTick + 30 < this.lastEventTick) {
      this.lastEventTick = -1;
      this._results = null;
      this.predictor.reset(this.getLocalCarMeta(), this.world, 0);
    }

    this.interpolator.pushSnapshot(snapshot);
    this.finishGraceRemainingSec = snapshot.finishGraceRemainingSec ?? null;

    if (snapshot.phase !== this._phase) {
      if (snapshot.phase === "countdown") {
        this._results = null;
        this.predictor.reset(this.getLocalCarMeta(), this.world, 0);
      }
      this.setPhase(snapshot.phase);
    }

    // Reconcile local car prediction against authoritative server car snapshot
    if (this._localPlayerId) {
      const localSnap = snapshot.cars.find((c) => c.playerId === this._localPlayerId);
      if (localSnap) {
        this.predictor.syncIdentity(this.getLocalCarMeta());
        this.predictor.onServerSnapshot(
          localSnap,
          this.world,
          this.colliderGrid,
          this.params,
          snapshot.phase === "racing"
        );
      }
    }

    // Map authoritative server NetSimEvent[] -> client SimEvent[] (deduped by serverTick)
    if (snapshot.events && snapshot.events.length > 0 && snapshot.serverTick > this.lastEventTick) {
      this.lastEventTick = snapshot.serverTick;
      for (let i = 0; i < snapshot.events.length; i++) {
        const mapped = mapNetSimEvent(snapshot.events[i]);
        if (mapped) {
          this.pendingEvents.push(mapped);
        }
      }
    }
  }

  private getLocalCarMeta(): CarIdentityMeta {
    const me = this._lobby.players.find((p) => p.playerId === this._localPlayerId);
    if (me) {
      return {
        id: me.playerId,
        name: me.name,
        carId: me.carId,
        colorId: me.colorId,
        tuningId: me.tuningId,
        isBot: false,
      };
    }
    return {
      id: this._localPlayerId || "pending_local",
      name: this.playerName,
      carId: this.initialLobbyPatch?.carId ?? "mx5_nd",
      colorId: this.initialLobbyPatch?.colorId ?? "red",
      tuningId: this.initialLobbyPatch?.tuningId ?? "balanced",
      isBot: false,
    };
  }

  private setPhase(phase: RacePhase): void {
    if (this._phase === phase) return;
    this._phase = phase;
    this._lobby.phase = phase;
    for (const cb of this.phaseListeners) {
      cb(phase);
    }
  }

  private emitLobby(): void {
    for (const cb of this.lobbyListeners) {
      cb(this._lobby);
    }
  }

  private emitError(message: string): void {
    for (const cb of this.errorListeners) {
      cb(message);
    }
  }
}
