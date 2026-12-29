import {
  GAME_CONFIG,
  getCarById,
  getCarColor,
  type CarColorId,
  type CarId,
  type CarSnapshot,
  type PowerUpId,
  type TuningPresetId,
} from "@dbr/shared";
import {
  DEMO_POWERUP_IDS,
  SURFACE_PROPERTIES,
  getDemoCarSpec,
  stepVehicle,
  type DemoPowerUpId,
  type DriverInput,
  type PhysicsParams,
  type ProvingGroundData,
  type SimCarState,
  type SimEvent,
  type StaticColliderGrid,
} from "../gameplay/sim";

const FIXED_DT = 1 / GAME_CONFIG.PHYSICS_HZ;
const INPUT_RING_CAPACITY = 120;
const IGNORE_ERROR_METERS = 0.04;
const SNAP_ERROR_METERS = 2.5;
const VISUAL_ERROR_DECAY_RATE = 18;

const IDLE_INPUT: DriverInput = {
  steer: 0,
  throttle: 0,
  reverse: 0,
  brakeDrift: false,
  usePowerUp: false,
};

export interface PredictedInputEntry {
  seq: number;
  input: DriverInput;
}

export interface VisualErrorOffset {
  dx: number;
  dy: number;
  dz: number;
  dYaw: number;
}

export interface CarIdentityMeta {
  id: string;
  name: string;
  carId: CarId;
  colorId: CarColorId;
  tuningId: TuningPresetId;
  isBot?: boolean;
}

function wrapAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function isDemoPowerUpId(id: PowerUpId | null | undefined): id is DemoPowerUpId {
  return id !== null && id !== undefined && (DEMO_POWERUP_IDS as readonly string[]).includes(id);
}

/** Creates a complete, zero-NaN `SimCarState` initialized at a given track start slot. */
export function createInitialSimCarState(
  meta: CarIdentityMeta,
  world: ProvingGroundData,
  slotIndex = 0
): SimCarState {
  const slots = world.track.startSlots;
  const slot = slots[slotIndex % Math.max(1, slots.length)] ?? {
    slotIndex: 0,
    position: { x: 0, y: 0, z: 0 },
    yaw: 0,
  };
  const spec = getDemoCarSpec(meta.tuningId);
  const carDef = getCarById(meta.carId);
  const colorVar = getCarColor(carDef, meta.colorId);
  const wpIdx = world.getClosestWaypointIndex(slot.position.x, slot.position.z);

  return {
    id: meta.id,
    name: meta.name,
    isPlayer: !meta.isBot,
    isBot: Boolean(meta.isBot),
    carId: meta.carId,
    colorId: meta.colorId,
    tuningId: meta.tuningId,
    archetype: spec.archetype,
    bodyHex: colorVar.bodyHex,
    accentHex: colorVar.accentHex,
    stripeHex: spec.stripeHex,

    x: slot.position.x,
    y: slot.position.y,
    z: slot.position.z,
    yaw: slot.yaw,
    vx: 0,
    vy: 0,
    vz: 0,

    prevX: slot.position.x,
    prevY: slot.position.y,
    prevZ: slot.position.z,
    prevYaw: slot.yaw,
    prevSpinoutVisualYaw: 0,
    prevWheelSpin: 0,
    accelFwd: 0,
    accelLat: 0,

    speed: 0,
    forwardSpeed: 0,
    lateralSpeed: 0,
    steerAngle: 0,
    wheelSpin: 0,

    drifting: false,
    driftDir: 0,
    driftChargeSec: 0,
    driftTier: 0,
    driftChargeNormalized: 0,
    prevBrakeDrift: false,
    driftGraceSec: 0,
    braking: false,
    reversing: false,
    prevUsePowerUp: false,

    boostSec: 0,
    boostMult: 1.0,
    boostSource: "none",

    spinoutSec: 0,
    spinoutVisualYaw: 0,

    airtimeSec: 0,
    airTrickDone: false,
    airTrickAnimSec: 0,
    onRampId: null,
    boostPadCooldowns: {},
    envHazardCooldownSec: 0,
    hydroplaneSec: 0,

    rocketStartHoldSec: 0,
    finishedAtMs: null,
    lastAckInputSeq: 0,

    surface: "path_paved",
    surfaceLabel: "BITUMEN",
    roadGrip: 1.0,
    effectiveGrip: 1.0,
    offTrackSec: 0,
    cornerScrub: 0,
    groundPitch: 0,

    lap: 1,
    checkpoint: 0,
    maxCheckpointPassed: 0,
    waypointIndex: wpIdx,
    raceProgress: 0,
    place: slotIndex + 1,

    heldPowerUp: null,
    heldCharges: 0,
    rouletteSec: 0,
    rouletteTarget: null,
    rouletteDisplay: null,
    activeBuffs: [],

    sunblockSprayAnimSec: 0,
    sunblockPending: false,
    sodaPourAnimSec: 0,
    sodaTossAnimSec: 0,
    fizzTurboPending: false,

    thongActiveSec: 0,
    thongArmedForSlam: false,
    thongSwingPos: 0,
    thongSlamFired: false,
    thongForceRelease: false,
    thongScoopedVictimId: null,
    thongPinTimerSec: 0,
    thongHitCooldowns: {},

    aiLaneOffset: 0,
    aiUseCooldownSec: 0,
    aiStuckSec: 0,
    aiRecoverSec: 0,
  };
}

/**
 * Client-side 60 Hz vehicle predictor + server snapshot reconciler with smooth
 * exponential visual error decay (`Math.exp(-18 * dt)`).
 */
export class LocalCarPredictor {
  car: SimCarState;
  readonly visualError: VisualErrorOffset = { dx: 0, dy: 0, dz: 0, dYaw: 0 };

  private readonly inputBuffer: PredictedInputEntry[] = [];
  private readonly replayScratchEvents: SimEvent[] = [];
  private lastAckInput: DriverInput = { ...IDLE_INPUT };
  private initialized = false;
  private renderCarCache: SimCarState;

  constructor(meta: CarIdentityMeta, world: ProvingGroundData, slotIndex = 0) {
    this.car = createInitialSimCarState(meta, world, slotIndex);
    this.renderCarCache = { ...this.car, activeBuffs: [] };
  }

  get isInitialized(): boolean {
    return this.initialized;
  }

  get pendingInputCount(): number {
    return this.inputBuffer.length;
  }

  /** Updates cosmetic / tuning identity metadata without disrupting prediction state. */
  syncIdentity(meta: CarIdentityMeta): void {
    const spec = getDemoCarSpec(meta.tuningId);
    const carDef = getCarById(meta.carId);
    const colorVar = getCarColor(carDef, meta.colorId);

    this.car.id = meta.id;
    this.car.name = meta.name;
    this.car.carId = meta.carId;
    this.car.colorId = meta.colorId;
    this.car.tuningId = meta.tuningId;
    this.car.isBot = Boolean(meta.isBot);
    this.car.isPlayer = !meta.isBot;
    this.car.archetype = spec.archetype;
    this.car.bodyHex = colorVar.bodyHex;
    this.car.accentHex = colorVar.accentHex;
    this.car.stripeHex = spec.stripeHex;
  }

  /** Resets prediction buffers & state for a fresh race or track change. */
  reset(meta: CarIdentityMeta, world: ProvingGroundData, slotIndex = 0): void {
    this.car = createInitialSimCarState(meta, world, slotIndex);
    this.renderCarCache = { ...this.car, activeBuffs: [] };
    this.inputBuffer.length = 0;
    this.lastAckInput = { ...IDLE_INPUT };
    this.visualError.dx = 0;
    this.visualError.dy = 0;
    this.visualError.dz = 0;
    this.visualError.dYaw = 0;
    this.initialized = false;
  }

  /**
   * Advances local car prediction by one fixed 60 Hz step (`1/60` s) using
   * `stepVehicle()` and records `{ seq, input }` in the 120-entry ring buffer.
   */
  predictStep(
    seq: number,
    input: DriverInput,
    world: ProvingGroundData,
    colliderGrid: StaticColliderGrid,
    params: PhysicsParams
  ): SimEvent[] {
    const copiedInput: DriverInput = {
      steer: input.steer,
      throttle: input.throttle,
      reverse: input.reverse,
      brakeDrift: input.brakeDrift,
      usePowerUp: input.usePowerUp,
    };

    if (this.inputBuffer.length >= INPUT_RING_CAPACITY) {
      this.inputBuffer.shift();
    }
    this.inputBuffer.push({ seq, input: copiedInput });

    this.snapshotPrevPose();

    const stepEvents: SimEvent[] = [];
    stepVehicle(this.car, copiedInput, FIXED_DT, params, world, stepEvents, colliderGrid);
    this.car.waypointIndex = world.getClosestWaypointIndex(this.car.x, this.car.z);
    return stepEvents;
  }

  /**
   * Reconciles local predicted state against an authoritative server `CarSnapshot`:
   *  1. Saves pre-reconcile pose
   *  2. Applies authoritative server pose, velocity, timers, buffs, power-up, roulette & race progress
   *  3. Drops buffered inputs with `seq <= snap.lastAckInputSeq`
   *  4. Replays remaining unacked inputs at fixed `1/60` s via `stepVehicle()`
   *  5. Computes `(dx, dy, dz, dYaw)` visual error:
   *     - `< 0.04m`      -> ignore
   *     - `0.04m..2.5m`  -> add to `visualError` (smoothed exponentially by `decayVisualError`)
   *     - `> 2.5m`       -> snap immediately (water respawn, Thong fling, teleport)
   */
  onServerSnapshot(
    snap: CarSnapshot,
    world: ProvingGroundData,
    colliderGrid: StaticColliderGrid,
    params: PhysicsParams,
    allowReplay = true
  ): void {
    const preX = this.car.x;
    const preY = this.car.y;
    const preZ = this.car.z;
    const preYaw = this.car.yaw;

    // Preserve purely cosmetic wheelSpin phase across server reconciles
    const savedWheelSpin = this.car.wheelSpin;
    const savedPrevWheelSpin = this.car.prevWheelSpin;

    this.applyAuthoritativeSnapshot(snap, world, params);

    // Drop all inputs acknowledged by the server
    let dropCount = 0;
    while (
      dropCount < this.inputBuffer.length &&
      this.inputBuffer[dropCount].seq <= snap.lastAckInputSeq
    ) {
      this.lastAckInput = this.inputBuffer[dropCount].input;
      dropCount++;
    }
    if (dropCount > 0) {
      this.inputBuffer.splice(0, dropCount);
    }

    // Replay remaining unacked inputs at fixed 60 Hz
    if (allowReplay && snap.finishedAtMs === null && this.inputBuffer.length > 0) {
      this.car.prevBrakeDrift = this.lastAckInput.brakeDrift;
      this.car.prevUsePowerUp = this.lastAckInput.usePowerUp;

      const lastIdx = this.inputBuffer.length - 1;
      for (let i = 0; i <= lastIdx; i++) {
        if (i === lastIdx) {
          this.snapshotPrevPose();
        }
        this.replayScratchEvents.length = 0;
        stepVehicle(
          this.car,
          this.inputBuffer[i].input,
          FIXED_DT,
          params,
          world,
          this.replayScratchEvents,
          colliderGrid
        );
      }
      this.car.waypointIndex = world.getClosestWaypointIndex(this.car.x, this.car.z);
    } else {
      this.snapshotPrevPose();
    }

    // Restore continuous wheelSpin phase so tires never jump backward
    this.car.wheelSpin = savedWheelSpin;
    this.car.prevWheelSpin = savedPrevWheelSpin;

    if (!this.initialized) {
      this.initialized = true;
      this.zeroVisualError();
      this.snapshotPrevPose();
      return;
    }

    const dx = preX - this.car.x;
    const dy = preY - this.car.y;
    const dz = preZ - this.car.z;
    const dYaw = wrapAngle(preYaw - this.car.yaw);
    const dist = Math.hypot(dx, dy, dz);

    if (dist > SNAP_ERROR_METERS) {
      this.zeroVisualError();
      this.snapshotPrevPose();
      return;
    }

    if (dist < IGNORE_ERROR_METERS && Math.abs(dYaw) < 0.02) {
      return;
    }

    this.visualError.dx += dx;
    this.visualError.dy += dy;
    this.visualError.dz += dz;
    this.visualError.dYaw = wrapAngle(this.visualError.dYaw + dYaw);

    // Clamp total accumulated error so repeated medium corrections never drift far
    const totalErr = Math.hypot(this.visualError.dx, this.visualError.dy, this.visualError.dz);
    if (totalErr > SNAP_ERROR_METERS) {
      this.zeroVisualError();
      this.snapshotPrevPose();
    }
  }

  /** Exponentially decays visual reconciliation error (`Math.exp(-18 * dt)`). */
  decayVisualError(dt: number): void {
    if (dt <= 0) return;
    const decay = Math.exp(-VISUAL_ERROR_DECAY_RATE * dt);
    this.visualError.dx *= decay;
    this.visualError.dy *= decay;
    this.visualError.dz *= decay;
    this.visualError.dYaw *= decay;

    if (Math.abs(this.visualError.dx) < 1e-4) this.visualError.dx = 0;
    if (Math.abs(this.visualError.dy) < 1e-4) this.visualError.dy = 0;
    if (Math.abs(this.visualError.dz) < 1e-4) this.visualError.dz = 0;
    if (Math.abs(this.visualError.dYaw) < 1e-4) this.visualError.dYaw = 0;
  }

  /**
   * Returns a render-ready `SimCarState` with `visualError` smoothly blended into
   * both `prev*` and current pose fields so sub-step interpolation stays pop-free.
   */
  getRenderCar(): SimCarState {
    const out = this.renderCarCache;
    Object.assign(out, this.car);
    out.x = this.car.x + this.visualError.dx;
    out.y = this.car.y + this.visualError.dy;
    out.z = this.car.z + this.visualError.dz;
    out.yaw = this.car.yaw + this.visualError.dYaw;
    out.prevX = this.car.prevX + this.visualError.dx;
    out.prevY = this.car.prevY + this.visualError.dy;
    out.prevZ = this.car.prevZ + this.visualError.dz;
    out.prevYaw = this.car.prevYaw + this.visualError.dYaw;
    return out;
  }

  private applyAuthoritativeSnapshot(
    snap: CarSnapshot,
    world: ProvingGroundData,
    params: PhysicsParams
  ): void {
    const car = this.car;

    car.x = snap.x;
    car.y = snap.y;
    car.z = snap.z;
    car.yaw = snap.yaw;
    car.vx = snap.vx;
    car.vy = snap.vy;
    car.vz = snap.vz;
    car.speed = snap.speed;
    car.steerAngle = snap.steerAngle;

    const fx = -Math.sin(snap.yaw);
    const fz = -Math.cos(snap.yaw);
    const rx = Math.cos(snap.yaw);
    const rz = -Math.sin(snap.yaw);
    car.forwardSpeed = snap.vx * fx + snap.vz * fz;
    car.lateralSpeed = snap.vx * rx + snap.vz * rz;

    car.drifting = snap.drifting;
    car.driftChargeNormalized = snap.driftCharge;
    car.driftChargeSec = snap.driftCharge * params.driftTier2Sec;
    if (snap.driftDir !== undefined) car.driftDir = snap.driftDir;
    if (snap.driftTier !== undefined) car.driftTier = snap.driftTier;
    if (snap.braking !== undefined) car.braking = snap.braking;
    if (snap.reversing !== undefined) car.reversing = snap.reversing;
    if (snap.groundPitch !== undefined) car.groundPitch = snap.groundPitch;

    if (snap.spinoutSec !== undefined) car.spinoutSec = snap.spinoutSec;
    if (snap.spinoutVisualYaw !== undefined) car.spinoutVisualYaw = snap.spinoutVisualYaw;

    if (snap.boostSec !== undefined) {
      car.boostSec = snap.boostSec;
      const src = snap.boostSource ?? car.boostSource;
      car.boostSource = snap.boostSec > 0 ? src : "none";
      if (snap.boostSec <= 0) {
        car.boostMult = 1.0;
      } else if (src === "lipo_turbo") {
        car.boostMult = params.lipoBoostMult;
      } else if (src === "mini_turbo") {
        car.boostMult = Math.max(car.boostMult, params.miniTurbo1Mult);
      } else {
        car.boostMult = Math.max(car.boostMult, 1.22);
      }
    }

    if (snap.surface !== undefined) {
      car.surface = snap.surface;
      const props = SURFACE_PROPERTIES[snap.surface];
      car.surfaceLabel = props.label;
      car.roadGrip = props.grip;
    }
    if (snap.airtimeSec !== undefined) car.airtimeSec = snap.airtimeSec;
    if (snap.airTrickDone !== undefined) car.airTrickDone = snap.airTrickDone;
    if (snap.hydroplaneSec !== undefined) car.hydroplaneSec = snap.hydroplaneSec;

    car.lap = snap.lap;
    car.checkpoint = snap.checkpoint;
    car.raceProgress = snap.raceProgress;
    car.place = snap.place;
    car.finishedAtMs = snap.finishedAtMs;
    car.lastAckInputSeq = snap.lastAckInputSeq;
    car.waypointIndex = world.getClosestWaypointIndex(car.x, car.z);

    car.heldPowerUp = isDemoPowerUpId(snap.heldPowerUp) ? snap.heldPowerUp : null;
    car.heldCharges = snap.heldCharges;
    car.activeBuffs = snap.activeBuffs.map((b) => ({
      id: b.id,
      remainingSec: b.remainingSec,
    }));

    if (snap.rouletteSec !== undefined) car.rouletteSec = snap.rouletteSec;
    if (snap.rouletteDisplay !== undefined) {
      car.rouletteDisplay = isDemoPowerUpId(snap.rouletteDisplay) ? snap.rouletteDisplay : null;
    }
    if (snap.sunblockSprayAnimSec !== undefined) car.sunblockSprayAnimSec = snap.sunblockSprayAnimSec;
    if (snap.sodaPourAnimSec !== undefined) car.sodaPourAnimSec = snap.sodaPourAnimSec;
    if (snap.sodaTossAnimSec !== undefined) car.sodaTossAnimSec = snap.sodaTossAnimSec;
    if (snap.thongActiveSec !== undefined) car.thongActiveSec = snap.thongActiveSec;
    if (snap.thongSwingPos !== undefined) car.thongSwingPos = snap.thongSwingPos;
    if (snap.thongScoopedVictimId !== undefined) {
      car.thongScoopedVictimId = snap.thongScoopedVictimId;
    }
  }

  private snapshotPrevPose(): void {
    this.car.prevX = this.car.x;
    this.car.prevY = this.car.y;
    this.car.prevZ = this.car.z;
    this.car.prevYaw = this.car.yaw;
    this.car.prevSpinoutVisualYaw = this.car.spinoutVisualYaw;
    this.car.prevWheelSpin = this.car.wheelSpin;
  }

  private zeroVisualError(): void {
    this.visualError.dx = 0;
    this.visualError.dy = 0;
    this.visualError.dz = 0;
    this.visualError.dYaw = 0;
  }
}
