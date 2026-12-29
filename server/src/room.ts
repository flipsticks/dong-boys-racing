import { randomUUID } from "node:crypto";
import {
  CAR_CATALOG,
  DEFAULT_SCALE_OVERRIDES,
  GAME_CONFIG,
  RC_PHYSICS_PARAMS,
  TRACK_CATALOG,
  TUNING_PRESETS,
  getCarById,
  getCarColor,
  type CarColorId,
  type CarId,
  type ClientMessage,
  type LobbyPlayerState,
  type LobbySnapshot,
  type PlayableTrackId,
  type PlayerInputPacket,
  type RacePhase,
  type RaceResultEntry,
  type ScaleOverrides,
  type ServerMessage,
  type TuningPresetId,
} from "@dbr/shared";
import { createPlayableWorldData } from "../../client/src/game/worlds/registry";
import { computeAiInput } from "../../client/src/gameplay/sim/aiDriver";
import { RaceSimulation } from "../../client/src/gameplay/sim/raceSim";
import type {
  DriverInput,
  RaceRosterEntry,
  SimEvent,
} from "../../client/src/gameplay/sim/types";
import type { LanDiscoveryInfo } from "./lanDiscovery";
import { encodeRaceResults, encodeRaceSnapshot } from "./snapshotCodec";

export interface ClientConnection {
  send(msg: ServerMessage): void;
  close?(code?: number, reason?: string): void;
}

interface BotProfile {
  name: string;
  carId: CarId;
  colorId: CarColorId;
  tuningId: TuningPresetId;
}

const WODONGA_BOT_ROSTER: readonly BotProfile[] = [
  { name: "Dazza (Baranduda)", carId: "commodore_2006", colorId: "blue", tuningId: "speed" },
  { name: "Shazza (High St)", carId: "subaru_xv", colorId: "orange", tuningId: "acceleration" },
  { name: "Bazza's HiLux", carId: "hilux_2020", colorId: "white", tuningId: "handling" },
  { name: "Kezza @ The Cube", carId: "mx5_nd", colorId: "red", tuningId: "balanced" },
  { name: "Mazza (Huon Hill)", carId: "falcon_2012", colorId: "light_blue", tuningId: "speed" },
  { name: "Tezza (3690)", carId: "festiva_1999", colorId: "green", tuningId: "handling" },
  { name: "Wazza (Birallee)", carId: "i30_2015", colorId: "orange", tuningId: "acceleration" },
  { name: "Jezza (Mann Central)", carId: "commodore_2006", colorId: "purple", tuningId: "balanced" },
  { name: "Bec (Bonegilla)", carId: "mx5_nd", colorId: "dark_green", tuningId: "handling" },
  { name: "Lachie (Gateway)", carId: "hilux_2020", colorId: "red", tuningId: "speed" },
] as const;

const FIXED_DT = 1 / GAME_CONFIG.PHYSICS_HZ;
const BROADCAST_EVERY_TICKS = Math.max(
  1,
  Math.round(GAME_CONFIG.PHYSICS_HZ / GAME_CONFIG.SERVER_TICK_HZ)
);
const SIM_POLL_INTERVAL_MS = 8;
const MAX_ACCUMULATOR_SEC = 0.1;
const RECONNECT_GRACE_MS = 30_000;
const EMPTY_ROOM_RESET_MS = 30_000;
const DISCONNECT_AI_TAKEOVER_MS = 1_500;
const FINISH_GRACE_SEC = 15.0;
const COUNTDOWN_DURATION_SEC = 2.55;

const IDLE_INPUT: DriverInput = {
  steer: 0,
  throttle: 0,
  reverse: 0,
  brakeDrift: false,
  usePowerUp: false,
};

interface HumanInputBuffer {
  lastReceivedSeq: number;
  current: DriverInput;
  latchedUseItem: boolean;
}

interface HumanPlayerSlot {
  playerId: string;
  name: string;
  carId: CarId;
  colorId: CarColorId;
  tuningId: TuningPresetId;
  ready: boolean;
  isHost: boolean;
  connected: boolean;
  joinedAtMs: number;
  lastInputAtMs: number;
  disconnectedAtMs: number | null;
  conn: ClientConnection | null;
  graceTimer: ReturnType<typeof setTimeout> | null;
  input: HumanInputBuffer;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function sanitizeName(raw: unknown, fallback: string): string {
  if (typeof raw !== "string") return fallback;
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .trim()
    .slice(0, 20);
  return cleaned.length > 0 ? cleaned : fallback;
}

function isValidTrackId(id: unknown): id is PlayableTrackId {
  return typeof id === "string" && TRACK_CATALOG.some((t) => t.id === id);
}

function isValidCarId(id: unknown): id is CarId {
  return typeof id === "string" && CAR_CATALOG.some((c) => c.id === id);
}

function isValidTuningId(id: unknown): id is TuningPresetId {
  return typeof id === "string" && TUNING_PRESETS.some((t) => t.id === id);
}

export class RaceRoom {
  private phase: RacePhase = "lobby";
  private trackId: PlayableTrackId = "belvoir";
  private laps: number = GAME_CONFIG.DEFAULT_LAPS;
  private botCount = 3;
  private scaleOverrides: ScaleOverrides = { ...DEFAULT_SCALE_OVERRIDES };
  private lanInfo: LanDiscoveryInfo | null = null;

  private humans: HumanPlayerSlot[] = [];
  private connToPlayerId = new Map<ClientConnection, string>();
  private nextDefaultSlotCounter = 0;

  private sim: RaceSimulation | null = null;
  private simTimer: ReturnType<typeof setInterval> | null = null;
  private lastLoopHrNs = 0n;
  private accumulatorSec = 0;
  private serverTick = 0;
  private pendingEvents: SimEvent[] = [];
  private finishGraceRemainingSec: number | undefined = undefined;
  private lastResults: RaceResultEntry[] | null = null;
  private activeRaceBots: LobbyPlayerState[] = [];
  private emptyRoomTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly stepInputsScratch = new Map<string, DriverInput>();

  setLanInfo(info: LanDiscoveryInfo): void {
    this.lanInfo = info;
  }

  getPhase(): RacePhase {
    return this.phase;
  }

  getTrackId(): PlayableTrackId {
    return this.trackId;
  }

  getConnectedHumanCount(): number {
    let count = 0;
    for (const h of this.humans) {
      if (h.connected) count++;
    }
    return count;
  }

  getEffectiveBotCount(): number {
    const maxBots = Math.max(0, GAME_CONFIG.MAX_PLAYERS - this.humans.length);
    return clamp(this.botCount, 0, Math.min(7, maxBots));
  }

  private buildBotLobbyEntries(count: number): LobbyPlayerState[] {
    const bots: LobbyPlayerState[] = [];
    for (let i = 0; i < count; i++) {
      const profile = WODONGA_BOT_ROSTER[i % WODONGA_BOT_ROSTER.length];
      bots.push({
        playerId: `bot_${i + 1}`,
        name: profile.name,
        carId: profile.carId,
        colorId: profile.colorId,
        tuningId: profile.tuningId,
        ready: true,
        isHost: false,
        connected: true,
        isBot: true,
      });
    }
    return bots;
  }

  buildLobbySnapshot(): LobbySnapshot {
    const humanEntries: LobbyPlayerState[] = this.humans.map((h) => ({
      playerId: h.playerId,
      name: h.name,
      carId: h.carId,
      colorId: h.colorId,
      tuningId: h.tuningId,
      ready: h.ready,
      isHost: h.isHost,
      connected: h.connected,
      isBot: false,
    }));

    const botEntries =
      this.phase === "lobby"
        ? this.buildBotLobbyEntries(this.getEffectiveBotCount())
        : this.activeRaceBots;

    const snapshot: LobbySnapshot = {
      phase: this.phase,
      laps: this.laps,
      trackId: this.trackId,
      scaleOverrides: { ...this.scaleOverrides },
      players: [...humanEntries, ...botEntries],
      botCount: botEntries.length,
      maxPlayers: GAME_CONFIG.MAX_PLAYERS,
    };

    if (this.lanInfo) {
      snapshot.lanUrl = this.lanInfo.primaryLanUrl;
      snapshot.mdnsUrl = this.lanInfo.mdnsUrl;
      snapshot.lanIps = [...this.lanInfo.lanIps];
      if (this.lanInfo.qrSvg) {
        snapshot.lanQrSvg = this.lanInfo.qrSvg;
      }
    }

    return snapshot;
  }

  handleMessage(conn: ClientConnection, msg: ClientMessage): void {
    switch (msg.type) {
      case "ping": {
        conn.send({
          type: "pong",
          clientTimeMs: typeof msg.clientTimeMs === "number" ? msg.clientTimeMs : 0,
          serverTimeMs: Date.now(),
        });
        return;
      }
      case "hello": {
        this.handleHello(conn, msg.name, msg.playerId);
        return;
      }
      case "lobby_update": {
        this.handleLobbyUpdate(conn, msg);
        return;
      }
      case "host_settings": {
        this.handleHostSettings(conn, msg);
        return;
      }
      case "host_start_race": {
        this.handleHostStartRace(conn);
        return;
      }
      case "host_return_to_lobby": {
        this.handleHostReturnToLobby(conn);
        return;
      }
      case "input": {
        this.handleInput(conn, msg.packet);
        return;
      }
      default: {
        conn.send({ type: "error", message: "Unknown message type." });
      }
    }
  }

  handleDisconnect(conn: ClientConnection): void {
    const playerId = this.connToPlayerId.get(conn);
    this.connToPlayerId.delete(conn);
    if (!playerId) return;

    const human = this.humans.find((h) => h.playerId === playerId);
    if (!human || human.conn !== conn) {
      // Stale connection already replaced by a reconnect
      return;
    }

    const now = Date.now();
    human.connected = false;
    human.conn = null;
    human.disconnectedAtMs = now;

    // Immediate host migration to next longest-connected human
    if (human.isHost) {
      human.isHost = false;
      this.assignHostToLongestConnected();
    }

    // 30s grace timer before purging the disconnected seat
    this.clearGraceTimer(human);
    human.graceTimer = setTimeout(() => {
      this.onReconnectGraceExpired(human.playerId);
    }, RECONNECT_GRACE_MS);

    // If room now has zero connected humans, schedule a 30s reset to lobby
    if (this.getConnectedHumanCount() === 0) {
      this.scheduleEmptyRoomReset();
    }

    this.broadcastLobbyState();
  }

  dispose(): void {
    this.stopSimLoop();
    this.clearEmptyRoomTimer();
    for (const h of this.humans) {
      this.clearGraceTimer(h);
      h.conn = null;
    }
    this.connToPlayerId.clear();
    this.humans = [];
    this.sim = null;
    this.activeRaceBots = [];
    this.pendingEvents = [];
    this.lastResults = null;
    this.finishGraceRemainingSec = undefined;
    this.phase = "lobby";
  }

  private handleHello(conn: ClientConnection, rawName: string, requestedPlayerId?: string): void {
    const now = Date.now();

    // Already bound to a player on this socket?
    const existingBoundId = this.connToPlayerId.get(conn);
    if (existingBoundId) {
      const boundHuman = this.humans.find((h) => h.playerId === existingBoundId);
      if (boundHuman) {
        boundHuman.name = sanitizeName(rawName, boundHuman.name);
        conn.send({
          type: "welcome",
          playerId: boundHuman.playerId,
          isHost: boundHuman.isHost,
          lobby: this.buildLobbySnapshot(),
        });
        this.broadcastLobbyState();
        return;
      }
    }

    // Attempt reconnect to an existing human seat (30s grace window or active takeover)
    if (typeof requestedPlayerId === "string" && requestedPlayerId.length > 0) {
      const existing = this.humans.find((h) => h.playerId === requestedPlayerId);
      if (existing) {
        this.clearGraceTimer(existing);
        this.clearEmptyRoomTimer();

        if (existing.conn && existing.conn !== conn) {
          this.connToPlayerId.delete(existing.conn);
          existing.conn.close?.(4000, "Replaced by newer session");
        }

        existing.conn = conn;
        existing.connected = true;
        existing.disconnectedAtMs = null;
        existing.lastInputAtMs = now;
        existing.input.lastReceivedSeq = -1;
        existing.input.latchedUseItem = false;
        existing.input.current = { ...IDLE_INPUT };
        existing.name = sanitizeName(rawName, existing.name);
        this.connToPlayerId.set(conn, existing.playerId);

        if (!this.humans.some((h) => h.isHost && h.connected)) {
          for (const h of this.humans) h.isHost = false;
          existing.isHost = true;
        }

        const lobby = this.buildLobbySnapshot();
        conn.send({
          type: "welcome",
          playerId: existing.playerId,
          isHost: existing.isHost,
          lobby,
        });
        this.broadcastLobbyState();

        // Catch reconnecting client up to active race or podium immediately
        if ((this.phase === "countdown" || this.phase === "racing") && this.sim) {
          conn.send({
            type: "race_snapshot",
            snapshot: encodeRaceSnapshot({
              sim: this.sim,
              serverTick: this.serverTick,
              serverTimeMs: now,
              phase: this.phase,
              finishGraceRemainingSec: this.finishGraceRemainingSec,
            }),
          });
        } else if (this.phase === "finished" && this.lastResults) {
          conn.send({
            type: "race_finished",
            results: this.lastResults,
          });
        }
        return;
      }
    }

    // Fresh join
    if (this.phase !== "lobby") {
      conn.send({
        type: "error",
        message: "Race in progress — wait for the host to return to the lobby to join.",
      });
      return;
    }

    if (this.humans.length >= GAME_CONFIG.MAX_PLAYERS) {
      conn.send({
        type: "error",
        message: `Room is full (max ${GAME_CONFIG.MAX_PLAYERS} racers).`,
      });
      return;
    }

    this.clearEmptyRoomTimer();

    const slotIdx = this.nextDefaultSlotCounter++;
    const defaultCar = CAR_CATALOG[slotIdx % CAR_CATALOG.length];
    const defaultColor = getCarColor(defaultCar, defaultCar.defaultColorId);
    const defaultTuning = TUNING_PRESETS[slotIdx % TUNING_PRESETS.length];
    const fallbackName = `Racer ${this.humans.length + 1}`;
    const hasConnectedHost = this.humans.some((h) => h.isHost && h.connected);

    const newHuman: HumanPlayerSlot = {
      playerId: `p_${randomUUID().slice(0, 8)}`,
      name: sanitizeName(rawName, fallbackName),
      carId: defaultCar.id,
      colorId: defaultColor.id,
      tuningId: defaultTuning.id,
      ready: false,
      isHost: !hasConnectedHost,
      connected: true,
      joinedAtMs: now,
      lastInputAtMs: now,
      disconnectedAtMs: null,
      conn,
      graceTimer: null,
      input: {
        lastReceivedSeq: -1,
        current: { ...IDLE_INPUT },
        latchedUseItem: false,
      },
    };

    if (newHuman.isHost) {
      for (const h of this.humans) h.isHost = false;
    }

    this.humans.push(newHuman);
    this.connToPlayerId.set(conn, newHuman.playerId);

    // Ensure humans + bots never exceeds MAX_PLAYERS
    this.botCount = this.getEffectiveBotCount();

    const lobby = this.buildLobbySnapshot();
    conn.send({
      type: "welcome",
      playerId: newHuman.playerId,
      isHost: newHuman.isHost,
      lobby,
    });
    this.broadcastLobbyState();
  }

  private handleLobbyUpdate(
    conn: ClientConnection,
    msg: Extract<ClientMessage, { type: "lobby_update" }>
  ): void {
    const human = this.requireHuman(conn);
    if (!human) return;

    if (this.phase !== "lobby") {
      conn.send({
        type: "error",
        message: "Cannot change garage selection while a race is active.",
      });
      return;
    }

    let nextName = human.name;
    let nextCarId = human.carId;
    let nextColorId = human.colorId;
    let nextTuningId = human.tuningId;
    let nextReady = human.ready;

    if (msg.name !== undefined) {
      nextName = sanitizeName(msg.name, human.name);
    }

    if (msg.carId !== undefined) {
      if (!isValidCarId(msg.carId)) {
        conn.send({ type: "error", message: `Unknown car id: ${String(msg.carId)}` });
        return;
      }
      const nextCar = getCarById(msg.carId);
      nextCarId = nextCar.id;
      if (msg.colorId === undefined) {
        const stillValid = nextCar.colors.some((c) => c.id === nextColorId);
        if (!stillValid) {
          nextColorId = nextCar.defaultColorId;
        }
      }
    }

    if (msg.colorId !== undefined) {
      const carDef = getCarById(nextCarId);
      const validColor = carDef.colors.find((c) => c.id === msg.colorId);
      if (!validColor) {
        conn.send({
          type: "error",
          message: `Invalid color '${String(msg.colorId)}' for ${carDef.displayName}.`,
        });
        return;
      }
      nextColorId = validColor.id;
    }

    if (msg.tuningId !== undefined) {
      if (!isValidTuningId(msg.tuningId)) {
        conn.send({ type: "error", message: `Unknown tuning preset: ${String(msg.tuningId)}` });
        return;
      }
      nextTuningId = msg.tuningId;
    }

    if (typeof msg.ready === "boolean") {
      nextReady = msg.ready;
    }

    human.name = nextName;
    human.carId = nextCarId;
    human.colorId = nextColorId;
    human.tuningId = nextTuningId;
    human.ready = nextReady;

    this.broadcastLobbyState();
  }

  private handleHostSettings(
    conn: ClientConnection,
    msg: Extract<ClientMessage, { type: "host_settings" }>
  ): void {
    const human = this.requireHost(conn);
    if (!human) return;

    if (this.phase !== "lobby") {
      conn.send({
        type: "error",
        message: "Race settings can only be changed in the lobby.",
      });
      return;
    }

    let nextTrackId = this.trackId;
    let nextLaps = this.laps;
    let nextBotCount = this.botCount;
    let nextScale = { ...this.scaleOverrides };

    if (msg.trackId !== undefined) {
      if (!isValidTrackId(msg.trackId)) {
        conn.send({ type: "error", message: `Unknown track: ${String(msg.trackId)}` });
        return;
      }
      nextTrackId = msg.trackId;
    }

    if (msg.laps !== undefined) {
      if (typeof msg.laps !== "number" || !Number.isFinite(msg.laps)) {
        conn.send({ type: "error", message: "Invalid lap count." });
        return;
      }
      nextLaps = clamp(Math.round(msg.laps), GAME_CONFIG.MIN_LAPS, GAME_CONFIG.MAX_LAPS);
    }

    if (msg.botCount !== undefined) {
      if (typeof msg.botCount !== "number" || !Number.isFinite(msg.botCount)) {
        conn.send({ type: "error", message: "Invalid bot count." });
        return;
      }
      const maxBots = Math.max(0, Math.min(7, GAME_CONFIG.MAX_PLAYERS - this.humans.length));
      nextBotCount = clamp(Math.round(msg.botCount), 0, maxBots);
    }

    if (msg.scaleOverrides) {
      const s = msg.scaleOverrides;
      if (typeof s.worldScale === "number" && Number.isFinite(s.worldScale)) {
        nextScale.worldScale = clamp(s.worldScale, 0.25, 4.0);
      }
      if (typeof s.carVisualScale === "number" && Number.isFinite(s.carVisualScale)) {
        nextScale.carVisualScale = clamp(s.carVisualScale, 0.25, 4.0);
      }
      if (typeof s.carCollisionScale === "number" && Number.isFinite(s.carCollisionScale)) {
        nextScale.carCollisionScale = clamp(s.carCollisionScale, 0.25, 4.0);
      }
      if (typeof s.trackWidthScale === "number" && Number.isFinite(s.trackWidthScale)) {
        nextScale.trackWidthScale = clamp(s.trackWidthScale, 0.4, 3.0);
      }
    }

    this.trackId = nextTrackId;
    this.laps = nextLaps;
    this.botCount = nextBotCount;
    this.scaleOverrides = nextScale;

    this.broadcastLobbyState();
  }

  private handleHostStartRace(conn: ClientConnection): void {
    const host = this.requireHost(conn);
    if (!host) return;

    if (this.phase !== "lobby") {
      conn.send({ type: "error", message: "A race is already underway." });
      return;
    }

    const connectedHumans = this.humans.filter((h) => h.connected);
    if (connectedHumans.length === 0) {
      conn.send({ type: "error", message: "No connected players to start a race." });
      return;
    }

    // Mario Kart Ready Gate:
    // - 1 connected human: auto-ready and start immediately!
    // - 2+ connected humans: ALL connected humans must have ready === true.
    if (connectedHumans.length === 1) {
      connectedHumans[0].ready = true;
    } else {
      const notReady = connectedHumans.filter((h) => !h.ready);
      if (notReady.length > 0) {
        const names = notReady.map((p) => p.name).join(", ");
        conn.send({
          type: "error",
          message: `Waiting for everyone to ready up: ${names}`,
        });
        return;
      }
    }

    // Drop any disconnected lobby ghosts before locking the starting grid
    for (const h of this.humans) {
      if (!h.connected) {
        this.clearGraceTimer(h);
      }
    }
    this.humans = connectedHumans;

    const effectiveBots = this.getEffectiveBotCount();
    this.activeRaceBots = this.buildBotLobbyEntries(effectiveBots);

    const { worldData } = createPlayableWorldData(this.trackId, this.scaleOverrides);
    const laneSpan = Math.min(4.2, (worldData.track.waypoints[0]?.halfWidth ?? 9.0) * 0.3);

    const roster: RaceRosterEntry[] = [];
    let slotIndex = 0;

    for (const h of this.humans) {
      h.input = {
        lastReceivedSeq: -1,
        current: { ...IDLE_INPUT },
        latchedUseItem: false,
      };
      h.lastInputAtMs = Date.now();
      roster.push({
        id: h.playerId,
        name: h.name,
        carId: h.carId,
        colorId: h.colorId,
        tuningId: h.tuningId,
        isBot: false,
        slotIndex: slotIndex++,
        laneOffset: 0,
      });
    }

    for (let i = 0; i < this.activeRaceBots.length; i++) {
      const bot = this.activeRaceBots[i];
      const laneOffset = ((i % 3) - 1) * laneSpan;
      roster.push({
        id: bot.playerId,
        name: bot.name,
        carId: bot.carId,
        colorId: bot.colorId,
        tuningId: bot.tuningId,
        isBot: true,
        slotIndex: slotIndex++,
        laneOffset,
      });
    }

    const sim = new RaceSimulation(roster[0].tuningId, worldData, RC_PHYSICS_PARAMS);
    sim.resetWithRoster(
      roster,
      {
        targetLaps: this.laps,
        countdownSec: COUNTDOWN_DURATION_SEC,
      },
      false
    );

    this.sim = sim;
    this.phase = "countdown";
    this.serverTick = 0;
    this.accumulatorSec = 0;
    this.finishGraceRemainingSec = undefined;
    this.lastResults = null;
    this.pendingEvents = sim.drainEvents();

    // Broadcast lobby state first so all clients know the locked roster & phase
    this.broadcastLobbyState();

    // Broadcast initial tick-0 snapshot immediately (includes countdown_tick: 3)
    this.broadcastSnapshot();

    this.startSimLoop();
  }

  private handleHostReturnToLobby(conn: ClientConnection): void {
    const host = this.requireHost(conn);
    if (!host) return;

    this.resetToLobbyKeepingSelections();
  }

  private handleInput(conn: ClientConnection, packet: PlayerInputPacket): void {
    if (this.phase !== "countdown" && this.phase !== "racing") return;
    if (!packet || typeof packet !== "object") return;

    const playerId = this.connToPlayerId.get(conn);
    if (!playerId) return;

    const human = this.humans.find((h) => h.playerId === playerId);
    if (!human || !human.connected) return;

    const seq = typeof packet.seq === "number" && Number.isFinite(packet.seq) ? Math.floor(packet.seq) : -1;
    if (seq < 0 || seq <= human.input.lastReceivedSeq) {
      return;
    }

    const steer =
      typeof packet.steer === "number" && Number.isFinite(packet.steer)
        ? clamp(packet.steer, -1, 1)
        : 0;
    const throttle =
      typeof packet.throttle === "number" && Number.isFinite(packet.throttle)
        ? clamp(packet.throttle, 0, 1)
        : 0;
    const brake =
      typeof packet.brake === "number" && Number.isFinite(packet.brake)
        ? clamp(packet.brake, 0, 1)
        : 0;
    const drift = Boolean(packet.drift);
    const useItem = Boolean(packet.useItem);

    human.input.lastReceivedSeq = seq;
    human.input.current = {
      steer,
      throttle,
      reverse: brake,
      brakeDrift: drift,
      usePowerUp: useItem,
    };

    // Edge latch: preserve quick item taps between 30 Hz packets until consumed by a sim tick
    if (useItem) {
      human.input.latchedUseItem = true;
    }

    human.lastInputAtMs = Date.now();
  }

  private startSimLoop(): void {
    this.stopSimLoop();
    this.lastLoopHrNs = process.hrtime.bigint();
    this.accumulatorSec = 0;

    this.simTimer = setInterval(() => {
      this.onLoopTick();
    }, SIM_POLL_INTERVAL_MS);
  }

  private stopSimLoop(): void {
    if (this.simTimer !== null) {
      clearInterval(this.simTimer);
      this.simTimer = null;
    }
  }

  private onLoopTick(): void {
    if (!this.sim || (this.phase !== "countdown" && this.phase !== "racing")) {
      this.stopSimLoop();
      return;
    }

    const nowHr = process.hrtime.bigint();
    const deltaSec = Number(nowHr - this.lastLoopHrNs) / 1e9;
    this.lastLoopHrNs = nowHr;

    this.accumulatorSec = Math.min(MAX_ACCUMULATOR_SEC, this.accumulatorSec + Math.max(0, deltaSec));

    while (this.accumulatorSec >= FIXED_DT) {
      this.accumulatorSec -= FIXED_DT;
      const finished = this.stepOnce();
      if (finished) {
        return;
      }

      if (this.serverTick % BROADCAST_EVERY_TICKS === 0) {
        this.broadcastSnapshot();
      }
    }
  }

  private stepOnce(): boolean {
    const sim = this.sim;
    if (!sim) return true;

    const nowMs = Date.now();
    this.stepInputsScratch.clear();

    for (const h of this.humans) {
      const car = sim.cars.find((c) => c.id === h.playerId);
      if (!car) continue;

      if (h.input.lastReceivedSeq >= 0) {
        car.lastAckInputSeq = h.input.lastReceivedSeq;
      }

      // Disconnected human in racing phase: after 1.5s of silence, hand car to gentle AI cruise
      const silentForMs = nowMs - (h.disconnectedAtMs ?? h.lastInputAtMs);
      if (!h.connected && this.phase === "racing" && silentForMs >= DISCONNECT_AI_TAKEOVER_MS) {
        const ai = computeAiInput(car, sim.cars, sim.world, FIXED_DT, true, sim.params);
        this.stepInputsScratch.set(h.playerId, {
          steer: ai.steer,
          throttle: Math.min(0.62, ai.throttle),
          reverse: ai.reverse,
          brakeDrift: false,
          usePowerUp: false,
        });
        continue;
      }

      if (!h.connected) {
        this.stepInputsScratch.set(h.playerId, IDLE_INPUT);
        continue;
      }

      const usePowerUp = h.input.current.usePowerUp || h.input.latchedUseItem;
      h.input.latchedUseItem = false;

      this.stepInputsScratch.set(h.playerId, {
        steer: h.input.current.steer,
        throttle: h.input.current.throttle,
        reverse: h.input.current.reverse,
        brakeDrift: h.input.current.brakeDrift,
        usePowerUp,
      });
    }

    sim.stepMulti(FIXED_DT, this.stepInputsScratch);
    this.serverTick += 1;

    const drained = sim.drainEvents();
    if (drained.length > 0) {
      for (let i = 0; i < drained.length; i++) {
        this.pendingEvents.push(drained[i]);
      }
    }

    if (this.phase === "countdown" && sim.countdownSec <= 0) {
      this.phase = "racing";
    }

    if (this.phase === "racing") {
      return this.checkRaceCompletion(sim);
    }

    return false;
  }

  private checkRaceCompletion(sim: RaceSimulation): boolean {
    const humanIds = new Set(this.humans.map((h) => h.playerId));
    const connectedHumanIds = new Set(
      this.humans.filter((h) => h.connected).map((h) => h.playerId)
    );

    let anyHumanFinished = false;
    let connectedHumanCount = 0;
    let connectedHumansFinished = 0;

    for (const car of sim.cars) {
      if (!humanIds.has(car.id)) continue;
      if (car.finishedAtMs !== null) {
        anyHumanFinished = true;
      }
      if (connectedHumanIds.has(car.id)) {
        connectedHumanCount++;
        if (car.finishedAtMs !== null) {
          connectedHumansFinished++;
        }
      }
    }

    if (anyHumanFinished && this.finishGraceRemainingSec === undefined) {
      this.finishGraceRemainingSec = FINISH_GRACE_SEC;
    }

    if (this.finishGraceRemainingSec !== undefined) {
      this.finishGraceRemainingSec = Math.max(0, this.finishGraceRemainingSec - FIXED_DT);
    }

    const allConnectedHumansDone =
      connectedHumanCount > 0 && connectedHumansFinished >= connectedHumanCount;
    const graceExpired =
      this.finishGraceRemainingSec !== undefined && this.finishGraceRemainingSec <= 0;

    if (allConnectedHumansDone || graceExpired) {
      this.phase = "finished";
      this.finishGraceRemainingSec = 0;
      this.stopSimLoop();

      // Send one final authoritative snapshot with remaining events (e.g. final car_finished)
      this.broadcastSnapshot();

      const results = encodeRaceResults(sim);
      this.lastResults = results;
      this.broadcast({ type: "race_finished", results });
      this.broadcastLobbyState();
      return true;
    }

    return false;
  }

  private resetToLobbyKeepingSelections(): void {
    this.stopSimLoop();
    this.phase = "lobby";
    this.sim = null;
    this.finishGraceRemainingSec = undefined;
    this.lastResults = null;
    this.pendingEvents = [];
    this.activeRaceBots = [];

    // Keep connected humans (and anyone still in reconnect grace); reset ready = false
    for (const h of this.humans) {
      h.ready = false;
      h.input = {
        lastReceivedSeq: -1,
        current: { ...IDLE_INPUT },
        latchedUseItem: false,
      };
    }

    if (!this.humans.some((h) => h.isHost && h.connected)) {
      this.assignHostToLongestConnected();
    }

    this.botCount = this.getEffectiveBotCount();
    this.broadcastLobbyState();
  }

  private onReconnectGraceExpired(playerId: string): void {
    const idx = this.humans.findIndex((h) => h.playerId === playerId);
    if (idx === -1) return;

    const human = this.humans[idx];
    human.graceTimer = null;
    if (human.connected) return;

    // Remove the expired player from the lobby roster. If a race is running, convert
    // their car to a bot so it continues driving smoothly instead of stalling on track.
    this.humans.splice(idx, 1);
    if (this.sim) {
      const car = this.sim.cars.find((c) => c.id === playerId);
      if (car) {
        car.isBot = true;
        car.isPlayer = false;
      }
    }

    if (!this.humans.some((h) => h.isHost && h.connected)) {
      this.assignHostToLongestConnected();
    }

    this.broadcastLobbyState();
  }

  private assignHostToLongestConnected(): void {
    let best: HumanPlayerSlot | null = null;
    for (const h of this.humans) {
      h.isHost = false;
      if (!h.connected) continue;
      if (!best || h.joinedAtMs < best.joinedAtMs) {
        best = h;
      }
    }
    if (best) {
      best.isHost = true;
    }
  }

  private scheduleEmptyRoomReset(): void {
    this.clearEmptyRoomTimer();
    this.emptyRoomTimer = setTimeout(() => {
      this.emptyRoomTimer = null;
      if (this.getConnectedHumanCount() > 0) return;

      this.stopSimLoop();
      for (const h of this.humans) {
        this.clearGraceTimer(h);
      }
      this.humans = [];
      this.activeRaceBots = [];
      this.sim = null;
      this.lastResults = null;
      this.pendingEvents = [];
      this.finishGraceRemainingSec = undefined;
      this.phase = "lobby";
    }, EMPTY_ROOM_RESET_MS);
  }

  private clearEmptyRoomTimer(): void {
    if (this.emptyRoomTimer !== null) {
      clearTimeout(this.emptyRoomTimer);
      this.emptyRoomTimer = null;
    }
  }

  private clearGraceTimer(human: HumanPlayerSlot): void {
    if (human.graceTimer !== null) {
      clearTimeout(human.graceTimer);
      human.graceTimer = null;
    }
  }

  private requireHuman(conn: ClientConnection): HumanPlayerSlot | null {
    const playerId = this.connToPlayerId.get(conn);
    if (!playerId) {
      conn.send({ type: "error", message: "You must send 'hello' before other actions." });
      return null;
    }
    const human = this.humans.find((h) => h.playerId === playerId);
    if (!human) {
      conn.send({ type: "error", message: "Session not found in room." });
      return null;
    }
    return human;
  }

  private requireHost(conn: ClientConnection): HumanPlayerSlot | null {
    const human = this.requireHuman(conn);
    if (!human) return null;
    if (!human.isHost) {
      conn.send({ type: "error", message: "Only the room host can do that." });
      return null;
    }
    return human;
  }

  private broadcastSnapshot(): void {
    if (!this.sim) return;
    const events = this.pendingEvents;
    this.pendingEvents = [];

    const snapshot = encodeRaceSnapshot({
      sim: this.sim,
      serverTick: this.serverTick,
      serverTimeMs: Date.now(),
      phase: this.phase,
      finishGraceRemainingSec: this.finishGraceRemainingSec,
      events,
    });

    this.broadcast({ type: "race_snapshot", snapshot });
  }

  private broadcastLobbyState(): void {
    this.broadcast({
      type: "lobby_state",
      lobby: this.buildLobbySnapshot(),
    });
  }

  private broadcast(msg: ServerMessage): void {
    for (const h of this.humans) {
      if (h.connected && h.conn) {
        h.conn.send(msg);
      }
    }
  }
}
