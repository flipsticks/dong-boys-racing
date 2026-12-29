import {
  GAME_CONFIG,
  getCarById,
  getCarColor,
  type ActiveHazardSnapshot,
  type CarSnapshot,
  type LobbyPlayerState,
  type PowerUpId,
  type RacePhase,
  type RaceStateSnapshot,
  type SurfaceType,
} from "@dbr/shared";
import {
  DEMO_POWERUP_IDS,
  SURFACE_PROPERTIES,
  getDemoCarSpec,
  type DemoPowerUpId,
  type SimCarState,
  type SimHazard,
  type SimItemPad,
} from "../gameplay/sim";

const MAX_SNAPSHOT_BUFFER = 12;
const MAX_DEAD_RECKON_MS = 150;
const TELEPORT_SNAP_DIST_SQ = 8.0 * 8.0;

interface RemoteCarVisualCache {
  accelFwd: number;
  accelLat: number;
  wheelSpin: number;
  airTrickAnimSec: number;
  lastAirTrickDone: boolean;
}

export interface WorldItemPadMeta {
  id: string;
  x: number;
  y: number;
  z: number;
  respawnSec: number;
}

export interface InterpolatorSampleOptions {
  /** Skip this playerId (e.g. locally predicted car). */
  excludePlayerId?: string;
  /** Used to flag `isPlayer` accurately on output cars. */
  localPlayerId?: string;
  /** Lobby roster metadata for car model, paint color, tuning & display name. */
  playersById?: ReadonlyMap<string, LobbyPlayerState>;
  /** Static pad positions from the active track world to hydrate `ItemPadSnapshot`s. */
  worldItemPads?: readonly WorldItemPadMeta[];
}

export interface InterpolatedSnapshotSample {
  hasData: boolean;
  renderServerTimeMs: number;
  phase: RacePhase;
  countdownRemainingSec: number;
  elapsedRaceMs: number;
  finishGraceRemainingSec: number | null;
  cars: SimCarState[];
  hazards: SimHazard[];
  itemPads: SimItemPad[];
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function wrapAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** Shortest-angle interpolation wrapped to `[-π, π]`. */
function slerpYaw(a: number, b: number, t: number): number {
  const diff = wrapAngle(b - a);
  return wrapAngle(a + diff * t);
}

function isDemoPowerUpId(id: PowerUpId | null | undefined): id is DemoPowerUpId {
  return id !== null && id !== undefined && (DEMO_POWERUP_IDS as readonly string[]).includes(id);
}

/**
 * Buffers the last 12 authoritative `RaceStateSnapshot`s and samples remote cars,
 * active hazards, and item pads at `renderServerTimeMs = (now + clockOffset) - 80ms`,
 * with smooth linear dead-reckoning capped at 150ms during Wi-Fi jitter.
 */
export class RemoteSnapshotInterpolator {
  private readonly buffer: RaceStateSnapshot[] = [];
  private readonly visualCache = new Map<string, RemoteCarVisualCache>();

  get snapshotCount(): number {
    return this.buffer.length;
  }

  get latestSnapshot(): RaceStateSnapshot | null {
    return this.buffer.length > 0 ? this.buffer[this.buffer.length - 1] : null;
  }

  pushSnapshot(snapshot: RaceStateSnapshot): void {
    const latest = this.latestSnapshot;
    if (latest) {
      // Detect fresh race restart where tick counter resets
      const tickReset = snapshot.serverTick + 30 < latest.serverTick;
      if (!tickReset && snapshot.serverTick <= latest.serverTick) {
        return;
      }
      if (tickReset) {
        this.buffer.length = 0;
      }
    }

    this.buffer.push(snapshot);
    if (this.buffer.length > MAX_SNAPSHOT_BUFFER) {
      this.buffer.shift();
    }
  }

  clear(): void {
    this.buffer.length = 0;
    this.visualCache.clear();
  }

  sample(
    serverClockOffsetMs: number,
    frameDt: number,
    options?: InterpolatorSampleOptions
  ): InterpolatedSnapshotSample {
    const renderServerTimeMs =
      performance.now() + serverClockOffsetMs - GAME_CONFIG.SNAPSHOT_INTERPOLATION_DELAY_MS;

    if (this.buffer.length === 0) {
      return {
        hasData: false,
        renderServerTimeMs,
        phase: "lobby",
        countdownRemainingSec: 0,
        elapsedRaceMs: 0,
        finishGraceRemainingSec: null,
        cars: [],
        hazards: [],
        itemPads: this.buildItemPads(undefined, options?.worldItemPads),
      };
    }

    const dtClamped = clamp(frameDt, 0, 0.05);
    const oldest = this.buffer[0];
    const latest = this.buffer[this.buffer.length - 1];

    // Case 1: Extrapolate forward linearly up to 150ms cap during Wi-Fi jitter
    if (renderServerTimeMs >= latest.serverTimeMs) {
      const extrapMs = Math.min(MAX_DEAD_RECKON_MS, renderServerTimeMs - latest.serverTimeMs);
      const extrapSec = extrapMs / 1000;
      const prevSnap = this.buffer.length >= 2 ? this.buffer[this.buffer.length - 2] : null;

      return this.buildExtrapolatedSample(
        latest,
        prevSnap,
        extrapSec,
        renderServerTimeMs,
        dtClamped,
        options
      );
    }

    // Case 2: Earlier than oldest buffered snapshot -> clamp to oldest
    if (renderServerTimeMs <= oldest.serverTimeMs) {
      return this.buildExtrapolatedSample(
        oldest,
        null,
        0,
        renderServerTimeMs,
        dtClamped,
        options
      );
    }

    // Case 3: Interpolate between bracketing snapshots [a, b]
    let a = oldest;
    let b = latest;
    for (let i = 0; i < this.buffer.length - 1; i++) {
      const cur = this.buffer[i];
      const next = this.buffer[i + 1];
      if (renderServerTimeMs >= cur.serverTimeMs && renderServerTimeMs <= next.serverTimeMs) {
        a = cur;
        b = next;
        break;
      }
    }

    const spanMs = Math.max(1, b.serverTimeMs - a.serverTimeMs);
    const t = clamp((renderServerTimeMs - a.serverTimeMs) / spanMs, 0, 1);
    const spanSec = spanMs / 1000;

    const aCarsById = new Map<string, CarSnapshot>();
    for (let i = 0; i < a.cars.length; i++) {
      aCarsById.set(a.cars[i].playerId, a.cars[i]);
    }

    const seenCarIds = new Set<string>();
    const cars: SimCarState[] = [];
    for (let i = 0; i < b.cars.length; i++) {
      const bCar = b.cars[i];
      if (options?.excludePlayerId && bCar.playerId === options.excludePlayerId) continue;
      seenCarIds.add(bCar.playerId);
      const aCar = aCarsById.get(bCar.playerId) ?? bCar;
      cars.push(this.interpolateCar(aCar, bCar, t, spanSec, dtClamped, options));
    }
    this.pruneVisualCache(seenCarIds);

    const aHazardsById = new Map<string, ActiveHazardSnapshot>();
    for (let i = 0; i < a.hazards.length; i++) {
      aHazardsById.set(a.hazards[i].hazardId, a.hazards[i]);
    }
    const hazards: SimHazard[] = [];
    for (let i = 0; i < b.hazards.length; i++) {
      const bHaz = b.hazards[i];
      const aHaz = aHazardsById.get(bHaz.hazardId) ?? bHaz;
      hazards.push(this.interpolateHazard(aHaz, bHaz, t));
    }

    const refSnap = t >= 0.5 ? b : a;
    const itemPads = this.buildItemPads(refSnap, options?.worldItemPads);

    return {
      hasData: true,
      renderServerTimeMs,
      phase: refSnap.phase,
      countdownRemainingSec: lerp(a.countdownRemainingSec, b.countdownRemainingSec, t),
      elapsedRaceMs: lerp(a.elapsedRaceMs, b.elapsedRaceMs, t),
      finishGraceRemainingSec:
        b.finishGraceRemainingSec !== undefined && a.finishGraceRemainingSec !== undefined
          ? lerp(a.finishGraceRemainingSec, b.finishGraceRemainingSec, t)
          : (refSnap.finishGraceRemainingSec ?? null),
      cars,
      hazards,
      itemPads,
    };
  }

  private buildExtrapolatedSample(
    latest: RaceStateSnapshot,
    prevSnap: RaceStateSnapshot | null,
    extrapSec: number,
    renderServerTimeMs: number,
    frameDt: number,
    options?: InterpolatorSampleOptions
  ): InterpolatedSnapshotSample {
    const prevCarsById = new Map<string, CarSnapshot>();
    const spanSec =
      prevSnap !== null ? Math.max(0.01, (latest.serverTimeMs - prevSnap.serverTimeMs) / 1000) : 0;
    if (prevSnap) {
      for (let i = 0; i < prevSnap.cars.length; i++) {
        prevCarsById.set(prevSnap.cars[i].playerId, prevSnap.cars[i]);
      }
    }

    const seenCarIds = new Set<string>();
    const cars: SimCarState[] = [];
    for (let i = 0; i < latest.cars.length; i++) {
      const cur = latest.cars[i];
      if (options?.excludePlayerId && cur.playerId === options.excludePlayerId) continue;
      seenCarIds.add(cur.playerId);
      const prev = prevCarsById.get(cur.playerId) ?? null;
      cars.push(this.extrapolateCar(cur, prev, spanSec, extrapSec, frameDt, options));
    }
    this.pruneVisualCache(seenCarIds);

    const hazards: SimHazard[] = latest.hazards.map((h) => this.extrapolateHazard(h, extrapSec));
    const itemPads = this.buildItemPads(latest, options?.worldItemPads);

    return {
      hasData: true,
      renderServerTimeMs,
      phase: latest.phase,
      countdownRemainingSec: Math.max(0, latest.countdownRemainingSec - extrapSec),
      elapsedRaceMs: latest.elapsedRaceMs + extrapSec * 1000,
      finishGraceRemainingSec:
        latest.finishGraceRemainingSec !== undefined
          ? Math.max(0, latest.finishGraceRemainingSec - extrapSec)
          : null,
      cars,
      hazards,
      itemPads,
    };
  }

  private interpolateCar(
    a: CarSnapshot,
    b: CarSnapshot,
    t: number,
    spanSec: number,
    frameDt: number,
    options?: InterpolatorSampleOptions
  ): SimCarState {
    const ddx = b.x - a.x;
    const ddy = b.y - a.y;
    const ddz = b.z - a.z;
    const teleported = ddx * ddx + ddy * ddy + ddz * ddz > TELEPORT_SNAP_DIST_SQ;

    const x = teleported ? b.x : lerp(a.x, b.x, t);
    const y = teleported ? b.y : lerp(a.y, b.y, t);
    const z = teleported ? b.z : lerp(a.z, b.z, t);
    const vx = teleported ? b.vx : lerp(a.vx, b.vx, t);
    const vy = teleported ? b.vy : lerp(a.vy, b.vy, t);
    const vz = teleported ? b.vz : lerp(a.vz, b.vz, t);
    const yaw = teleported ? wrapAngle(b.yaw) : slerpYaw(a.yaw, b.yaw, t);
    const steerAngle = lerp(a.steerAngle, b.steerAngle, t);
    const groundPitch = lerp(a.groundPitch ?? 0, b.groundPitch ?? 0, t);
    const spinoutVisualYaw = lerp(a.spinoutVisualYaw ?? 0, b.spinoutVisualYaw ?? 0, t);
    const thongSwingPos = lerp(a.thongSwingPos ?? 0, b.thongSwingPos ?? 0, t);
    const speed = lerp(a.speed, b.speed, t);
    const driftCharge = lerp(a.driftCharge, b.driftCharge, t);

    const invDt = spanSec > 0.005 ? 1 / spanSec : 0;
    const axWorld = teleported ? 0 : (b.vx - a.vx) * invDt;
    const azWorld = teleported ? 0 : (b.vz - a.vz) * invDt;

    const ref = t >= 0.5 ? b : a;
    return this.hydrateCarState(
      ref,
      {
        x,
        y,
        z,
        yaw,
        vx,
        vy,
        vz,
        speed,
        steerAngle,
        groundPitch,
        spinoutVisualYaw,
        thongSwingPos,
        driftCharge,
        axWorld,
        azWorld,
      },
      frameDt,
      options
    );
  }

  private extrapolateCar(
    cur: CarSnapshot,
    prev: CarSnapshot | null,
    spanSec: number,
    extrapSec: number,
    frameDt: number,
    options?: InterpolatorSampleOptions
  ): SimCarState {
    const x = cur.x + cur.vx * extrapSec;
    const y = cur.y + cur.vy * extrapSec;
    const z = cur.z + cur.vz * extrapSec;
    const yaw = wrapAngle(cur.yaw);

    const invDt = prev && spanSec > 0.005 ? 1 / spanSec : 0;
    const axWorld = prev ? (cur.vx - prev.vx) * invDt : 0;
    const azWorld = prev ? (cur.vz - prev.vz) * invDt : 0;

    return this.hydrateCarState(
      cur,
      {
        x,
        y,
        z,
        yaw,
        vx: cur.vx,
        vy: cur.vy,
        vz: cur.vz,
        speed: cur.speed,
        steerAngle: cur.steerAngle,
        groundPitch: cur.groundPitch ?? 0,
        spinoutVisualYaw:
          (cur.spinoutVisualYaw ?? 0) + ((cur.spinoutSec ?? 0) > 0 ? extrapSec * 13.5 : 0),
        thongSwingPos: cur.thongSwingPos ?? 0,
        driftCharge: cur.driftCharge,
        axWorld,
        azWorld,
      },
      frameDt,
      options
    );
  }

  private hydrateCarState(
    ref: CarSnapshot,
    pose: {
      x: number;
      y: number;
      z: number;
      yaw: number;
      vx: number;
      vy: number;
      vz: number;
      speed: number;
      steerAngle: number;
      groundPitch: number;
      spinoutVisualYaw: number;
      thongSwingPos: number;
      driftCharge: number;
      axWorld: number;
      azWorld: number;
    },
    frameDt: number,
    options?: InterpolatorSampleOptions
  ): SimCarState {
    const playerMeta = options?.playersById?.get(ref.playerId);
    const carId = playerMeta?.carId ?? "mx5_nd";
    const colorId = playerMeta?.colorId ?? "red";
    const tuningId = playerMeta?.tuningId ?? "balanced";
    const spec = getDemoCarSpec(tuningId);
    const carDef = getCarById(carId);
    const colorVar = getCarColor(carDef, colorId);

    const fx = -Math.sin(pose.yaw);
    const fz = -Math.cos(pose.yaw);
    const rx = Math.cos(pose.yaw);
    const rz = -Math.sin(pose.yaw);
    const forwardSpeed = pose.vx * fx + pose.vz * fz;
    const lateralSpeed = pose.vx * rx + pose.vz * rz;

    // Synthesize lively suspension & whip-antenna accelerations with exponential smoothing
    const rawAccelFwd = clamp(pose.axWorld * fx + pose.azWorld * fz, -30, 30);
    const rawAccelLat = clamp(pose.axWorld * rx + pose.azWorld * rz, -30, 30);

    let cache = this.visualCache.get(ref.playerId);
    if (!cache) {
      cache = {
        accelFwd: rawAccelFwd,
        accelLat: rawAccelLat,
        wheelSpin: 0,
        airTrickAnimSec: 0,
        lastAirTrickDone: false,
      };
      this.visualCache.set(ref.playerId, cache);
    }

    const smooth = 1 - Math.exp(-14 * Math.max(0.001, frameDt));
    cache.accelFwd += (rawAccelFwd - cache.accelFwd) * smooth;
    cache.accelLat += (rawAccelLat - cache.accelLat) * smooth;
    cache.wheelSpin += (forwardSpeed / 0.38) * frameDt;

    const airTrickDone = Boolean(ref.airTrickDone);
    if (airTrickDone && !cache.lastAirTrickDone) {
      cache.airTrickAnimSec = 0.45;
    } else if (cache.airTrickAnimSec > 0) {
      cache.airTrickAnimSec = Math.max(0, cache.airTrickAnimSec - frameDt);
    }
    cache.lastAirTrickDone = airTrickDone;

    const surface: SurfaceType = ref.surface ?? "path_paved";
    const surfProps = SURFACE_PROPERTIES[surface];
    const isBot = Boolean(playerMeta?.isBot);
    const isLocalPlayer = options?.localPlayerId
      ? ref.playerId === options.localPlayerId
      : !isBot;

    return {
      id: ref.playerId,
      name: playerMeta?.name ?? ref.playerId,
      isPlayer: isLocalPlayer,
      isBot,
      carId,
      colorId,
      tuningId,
      archetype: spec.archetype,
      bodyHex: colorVar.bodyHex,
      accentHex: colorVar.accentHex,
      stripeHex: spec.stripeHex,

      x: pose.x,
      y: pose.y,
      z: pose.z,
      yaw: pose.yaw,
      vx: pose.vx,
      vy: pose.vy,
      vz: pose.vz,

      // Already evaluated at exact renderServerTimeMs -> prev* === current*
      prevX: pose.x,
      prevY: pose.y,
      prevZ: pose.z,
      prevYaw: pose.yaw,
      prevSpinoutVisualYaw: pose.spinoutVisualYaw,
      prevWheelSpin: cache.wheelSpin,

      accelFwd: cache.accelFwd,
      accelLat: cache.accelLat,

      speed: pose.speed,
      forwardSpeed,
      lateralSpeed,
      steerAngle: pose.steerAngle,
      wheelSpin: cache.wheelSpin,

      drifting: ref.drifting,
      driftDir: ref.driftDir ?? 0,
      driftChargeSec: pose.driftCharge * 1.85,
      driftTier: ref.driftTier ?? 0,
      driftChargeNormalized: pose.driftCharge,
      prevBrakeDrift: ref.drifting,
      driftGraceSec: 0,
      braking: Boolean(ref.braking),
      reversing: Boolean(ref.reversing),
      prevUsePowerUp: false,

      boostSec: ref.boostSec ?? 0,
      boostMult: (ref.boostSec ?? 0) > 0 ? 1.2 : 1.0,
      boostSource: ref.boostSource ?? "none",

      spinoutSec: ref.spinoutSec ?? 0,
      spinoutVisualYaw: pose.spinoutVisualYaw,

      airtimeSec: ref.airtimeSec ?? 0,
      airTrickDone,
      airTrickAnimSec: cache.airTrickAnimSec,
      onRampId: null,
      boostPadCooldowns: {},
      envHazardCooldownSec: 0,
      hydroplaneSec: ref.hydroplaneSec ?? 0,

      rocketStartHoldSec: 0,
      finishedAtMs: ref.finishedAtMs,
      lastAckInputSeq: ref.lastAckInputSeq,

      surface,
      surfaceLabel: surfProps.label,
      roadGrip: surfProps.grip,
      effectiveGrip: surfProps.grip,
      offTrackSec: 0,
      cornerScrub: 0,
      groundPitch: pose.groundPitch,

      lap: ref.lap,
      checkpoint: ref.checkpoint,
      maxCheckpointPassed: ref.checkpoint,
      waypointIndex: 0,
      raceProgress: ref.raceProgress,
      place: ref.place,

      heldPowerUp: isDemoPowerUpId(ref.heldPowerUp) ? ref.heldPowerUp : null,
      heldCharges: ref.heldCharges,
      rouletteSec: ref.rouletteSec ?? 0,
      rouletteTarget: null,
      rouletteDisplay: isDemoPowerUpId(ref.rouletteDisplay) ? ref.rouletteDisplay : null,
      activeBuffs: ref.activeBuffs.map((b) => ({ id: b.id, remainingSec: b.remainingSec })),

      sunblockSprayAnimSec: ref.sunblockSprayAnimSec ?? 0,
      sunblockPending: false,
      sodaPourAnimSec: ref.sodaPourAnimSec ?? 0,
      sodaTossAnimSec: ref.sodaTossAnimSec ?? 0,
      fizzTurboPending: false,

      thongActiveSec: ref.thongActiveSec ?? 0,
      thongArmedForSlam: false,
      thongSwingPos: pose.thongSwingPos,
      thongSlamFired: false,
      thongForceRelease: false,
      thongScoopedVictimId: ref.thongScoopedVictimId ?? null,
      thongPinTimerSec: 0,
      thongHitCooldowns: {},

      aiLaneOffset: 0,
      aiUseCooldownSec: 0,
      aiStuckSec: 0,
      aiRecoverSec: 0,
    };
  }

  private interpolateHazard(
    a: ActiveHazardSnapshot,
    b: ActiveHazardSnapshot,
    t: number
  ): SimHazard {
    const x = lerp(a.x, b.x, t);
    const y = lerp(a.y, b.y, t);
    const z = lerp(a.z, b.z, t);
    const vx = lerp(a.vx, b.vx, t);
    const vz = lerp(a.vz, b.vz, t);
    const yaw = slerpYaw(a.yaw, b.yaw, t);
    const ttlSec = lerp(a.ttlSec, b.ttlSec, t);
    const rollAngle =
      a.rollAngle !== undefined && b.rollAngle !== undefined
        ? lerp(a.rollAngle, b.rollAngle, t)
        : (b.rollAngle ?? a.rollAngle);
    const ageSec =
      a.ageSec !== undefined && b.ageSec !== undefined
        ? lerp(a.ageSec, b.ageSec, t)
        : (b.ageSec ?? a.ageSec);
    const distanceTraveled =
      a.distanceTraveled !== undefined && b.distanceTraveled !== undefined
        ? lerp(a.distanceTraveled, b.distanceTraveled, t)
        : (b.distanceTraveled ?? a.distanceTraveled);

    const ref = t >= 0.5 ? b : a;
    return this.hydrateHazard(ref, x, y, z, vx, vz, yaw, ttlSec, rollAngle, ageSec, distanceTraveled);
  }

  private extrapolateHazard(h: ActiveHazardSnapshot, extrapSec: number): SimHazard {
    const x = h.x + h.vx * extrapSec;
    const z = h.z + h.vz * extrapSec;
    const ttlSec = Math.max(0, h.ttlSec - extrapSec);
    const ageSec = h.ageSec !== undefined ? h.ageSec + extrapSec : undefined;
    const speed = Math.hypot(h.vx, h.vz);
    const distanceTraveled =
      h.distanceTraveled !== undefined ? h.distanceTraveled + speed * extrapSec : undefined;
    const rollAngle =
      h.rollAngle !== undefined ? h.rollAngle + speed * extrapSec * 2.4 : undefined;

    return this.hydrateHazard(
      h,
      x,
      h.y,
      z,
      h.vx,
      h.vz,
      wrapAngle(h.yaw),
      ttlSec,
      rollAngle,
      ageSec,
      distanceTraveled
    );
  }

  private hydrateHazard(
    ref: ActiveHazardSnapshot,
    x: number,
    y: number,
    z: number,
    vx: number,
    vz: number,
    yaw: number,
    ttlSec: number,
    rollAngle: number | undefined,
    ageSec: number | undefined,
    distanceTraveled: number | undefined
  ): SimHazard {
    const powerUpId: DemoPowerUpId = isDemoPowerUpId(ref.powerUpId)
      ? ref.powerUpId
      : "safety_cone";

    return {
      id: ref.hazardId,
      powerUpId,
      variant: ref.variant,
      ownerId: ref.ownerId,
      targetId: ref.targetId ?? null,
      x,
      y,
      z,
      vx,
      vy: 0,
      vz,
      yaw,
      prevX: x,
      prevY: y,
      prevZ: z,
      prevYaw: yaw,
      prevRollAngle: rollAngle,
      rollAngle,
      ageSec,
      distanceTraveled,
      maxRangeMeters: ref.maxRangeMeters,
      radius: 0.35,
      ttlSec,
      armDelaySec: 0,
      phase: ref.phase ?? "travel",
      lockTimerSec: 0,
      warnedTarget: false,
      waypointIndex: 0,
    };
  }

  private buildItemPads(
    snap: RaceStateSnapshot | undefined,
    worldItemPads: readonly WorldItemPadMeta[] | undefined
  ): SimItemPad[] {
    const availById = new Map<string, boolean>();
    if (snap) {
      for (let i = 0; i < snap.itemPads.length; i++) {
        availById.set(snap.itemPads[i].padId, snap.itemPads[i].available);
      }
    }

    if (worldItemPads && worldItemPads.length > 0) {
      return worldItemPads.map((meta) => {
        const available = availById.get(meta.id) ?? true;
        return {
          id: meta.id,
          x: meta.x,
          y: meta.y,
          z: meta.z,
          available,
          respawnTimerSec: available ? 0 : meta.respawnSec,
          respawnSec: meta.respawnSec,
        };
      });
    }

    if (!snap) return [];
    return snap.itemPads.map((p) => ({
      id: p.padId,
      x: 0,
      y: 0,
      z: 0,
      available: p.available,
      respawnTimerSec: 0,
      respawnSec: 5,
    }));
  }

  private pruneVisualCache(activeIds: ReadonlySet<string>): void {
    for (const id of this.visualCache.keys()) {
      if (!activeIds.has(id)) {
        this.visualCache.delete(id);
      }
    }
  }
}
