import { getCarById, getCarColor, getPowerUpById, type TuningPresetId } from "@dbr/shared";
import { computeAiInput } from "./aiDriver";
import {
  activatePowerUp,
  rollDemoPowerUp,
  stepDelayedActivationsAndMelee,
  stepHazards,
} from "./powerups";
import { createProvingGround, type ProvingGroundData } from "./provingGround";
import { stepTrackMechanics } from "./trackMechanics";
import {
  DEFAULT_PHYSICS_PARAMS,
  DEMO_CAR_SPECS,
  DEMO_POWERUP_IDS,
  getDemoCarSpec,
  type DemoPowerUpId,
  type DemoTuningId,
  type DriverInput,
  type HazardIdCounter,
  type PhysicsParams,
  type RaceRosterEntry,
  type SimCarState,
  type SimEvent,
  type SimHazard,
  type SimItemPad,
} from "./types";
import {
  resolveCarToCarCollisions,
  StaticColliderGrid,
  stepVehicle,
} from "./vehiclePhysics";

const IDLE_INPUT: DriverInput = {
  steer: 0,
  throttle: 0,
  reverse: 0,
  brakeDrift: false,
  usePowerUp: false,
};

/**
 * Complete pure headless 60 Hz race simulation.
 * Zero Three.js or DOM imports — usable by solo client, sandbox, and the Node.js LAN server.
 */
export class RaceSimulation {
  readonly world: ProvingGroundData;
  readonly initialParams: PhysicsParams;
  params: PhysicsParams;
  cars: SimCarState[] = [];
  hazards: SimHazard[] = [];
  itemPads: SimItemPad[] = [];
  events: SimEvent[] = [];

  aiEnabled = true;
  elapsedSec = 0;
  targetLaps = 3;
  raceElapsedMs = 0;

  /** Snappy 3-2-1-GO! race start countdown (0.85s per beat = 2.55s total). */
  countdownSec = 0;
  countdownStage: 3 | 2 | 1 | 0 = 0;

  /** Player lap timer & best lap telemetry (seconds). */
  currentLapTimeSec = 0;
  bestLapTimeSec: number | null = null;

  private readonly finishWpIdx: number;
  private readonly colliderGrid: StaticColliderGrid;
  private readonly hazardIdCounter: HazardIdCounter = { next: 1 };
  private readonly soloInputMap = new Map<string, DriverInput>();
  private readonly useHeldByCar = new Map<string, boolean>();
  private readonly sortedCars: SimCarState[] = [];
  private readonly newlyFinished: SimCarState[] = [];
  private rouletteCycleIndex = 0;

  constructor(
    initialPlayerTuning: DemoTuningId = "speed",
    world?: ProvingGroundData,
    paramOverrides?: Partial<PhysicsParams>
  ) {
    this.world = world ?? createProvingGround();
    this.initialParams = { ...DEFAULT_PHYSICS_PARAMS, ...(paramOverrides ?? {}) };
    this.params = { ...this.initialParams };
    const cp0 = this.world.track.checkpoints[0];
    this.finishWpIdx = cp0
      ? this.world.getClosestWaypointIndex(cp0.center.x, cp0.center.z)
      : 0;
    this.colliderGrid = new StaticColliderGrid(this.world.track.colliders, 12);
    this.reset(initialPlayerTuning);
  }

  get player(): SimCarState {
    return this.cars[0];
  }

  reset(playerTuning: TuningPresetId = this.cars[0]?.tuningId ?? "speed"): void {
    const laneSpan = Math.min(4.2, (this.world.track.waypoints[0]?.halfWidth ?? 9.0) * 0.3);
    const aiLanes = [-laneSpan, 0.2, laneSpan];

    const roster: RaceRosterEntry[] = [
      // Start player in 4th grid slot so you immediately see rivals ahead & can test overtakes/comebacks!
      {
        id: "player",
        name: "YOU",
        carId: "mx5_nd",
        colorId: "red",
        tuningId: playerTuning,
        isBot: false,
        slotIndex: 3,
        laneOffset: 0,
      },
      {
        id: "ai_1",
        name: "AI • Veloce",
        carId: "subaru_xv",
        colorId: "orange",
        tuningId: "speed",
        isBot: true,
        slotIndex: 0,
        laneOffset: aiLanes[0],
      },
      {
        id: "ai_2",
        name: "AI • Torque",
        carId: "commodore_2006",
        colorId: "blue",
        tuningId: "acceleration",
        isBot: true,
        slotIndex: 1,
        laneOffset: aiLanes[1],
      },
      {
        id: "ai_3",
        name: "AI • Apex",
        carId: "hilux_2020",
        colorId: "white",
        tuningId: "handling",
        isBot: true,
        slotIndex: 2,
        laneOffset: aiLanes[2],
      },
    ];

    this.resetWithRoster(roster, { targetLaps: this.targetLaps, countdownSec: 2.55 }, true);
  }

  resetWithRoster(
    roster: readonly RaceRosterEntry[],
    opts?: { targetLaps?: number; countdownSec?: number },
    useDemoSpecColors = false
  ): void {
    this.hazards = [];
    this.events = [];
    this.elapsedSec = 0;
    this.raceElapsedMs = 0;
    this.hazardIdCounter.next = 1;
    this.targetLaps = opts?.targetLaps ?? 3;
    this.countdownSec = opts?.countdownSec ?? 2.55;
    this.countdownStage =
      this.countdownSec > 1.7 ? 3 : this.countdownSec > 0.85 ? 2 : this.countdownSec > 0 ? 1 : 0;
    this.currentLapTimeSec = 0;
    this.bestLapTimeSec = null;
    if (this.countdownStage > 0) {
      this.events.push({ type: "countdown_tick", value: this.countdownStage });
    }

    // Initialize item pads from TrackDefinition
    this.itemPads = this.world.track.itemPads.map((pad) => ({
      id: pad.id,
      x: pad.position.x,
      y: pad.position.y,
      z: pad.position.z,
      available: true,
      respawnTimerSec: 0,
      respawnSec: pad.respawnSec,
    }));

    const slots = this.world.track.startSlots;
    const laneSpan = Math.min(4.2, (this.world.track.waypoints[0]?.halfWidth ?? 9.0) * 0.3);

    this.cars = roster.map((entry, idx) => {
      const slot = slots[entry.slotIndex % slots.length];
      const spec = getDemoCarSpec(entry.tuningId);
      const carDef = getCarById(entry.carId);
      const colorVar = getCarColor(carDef, entry.colorId);
      const wpIdx = this.world.getClosestWaypointIndex(slot.position.x, slot.position.z);
      const defaultLane = entry.isBot ? ((idx % 3) - 1) * laneSpan : 0;

      return {
        id: entry.id,
        name: entry.name,
        isPlayer: !entry.isBot,
        isBot: entry.isBot,
        carId: entry.carId,
        colorId: entry.colorId,
        tuningId: entry.tuningId,
        archetype: spec.archetype,
        bodyHex: useDemoSpecColors ? spec.bodyHex : colorVar.bodyHex,
        accentHex: useDemoSpecColors ? spec.accentHex : colorVar.accentHex,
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
        place: entry.slotIndex + 1,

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

        aiLaneOffset: entry.laneOffset ?? defaultLane,
        aiUseCooldownSec: 2.2,
        aiStuckSec: 0,
        aiRecoverSec: 0,
      };
    });

    this.updateProgressAndStandings();
  }

  /** Hot-swap the player's car tuning & visual archetype on the fly without losing position! */
  setPlayerTuning(tuningId: TuningPresetId): void {
    const spec = getDemoCarSpec(tuningId);
    const p = this.player;
    p.tuningId = tuningId;
    p.archetype = spec.archetype;
    p.bodyHex = spec.bodyHex;
    p.accentHex = spec.accentHex;
    p.stripeHex = spec.stripeHex;
  }

  /** Instant debug helper: grant a specific power-up directly to the player. */
  grantPlayerPowerUp(id: DemoPowerUpId): void {
    const p = this.player;
    const def = getPowerUpById(id);
    p.rouletteSec = 0;
    p.rouletteTarget = null;
    p.rouletteDisplay = id;
    p.heldPowerUp = id;
    p.heldCharges = def.charges;
    this.events.push({ type: "roulette_lock", carId: p.id, powerUpId: id });
  }

  /** Instant debug helper: trigger a placement-weighted roll as if in a specific rank. */
  rollPlayerPowerUpAsPlace(simulatedPlace: number): DemoPowerUpId {
    const rolled = rollDemoPowerUp(simulatedPlace, this.cars.length);
    this.grantPlayerPowerUp(rolled);
    return rolled;
  }

  /** Respawn any car cleanly back onto the closest track centerline waypoint. */
  respawnCar(carId: string): void {
    const p = this.cars.find((c) => c.id === carId);
    if (!p) return;
    const resp = this.world.getNearestRespawn(p.x, p.z);
    p.x = resp.position.x;
    p.y = resp.position.y;
    p.z = resp.position.z;
    p.yaw = resp.yaw;
    p.prevX = p.x;
    p.prevY = p.y;
    p.prevZ = p.z;
    p.prevYaw = p.yaw;
    p.prevSpinoutVisualYaw = 0;
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
    p.accelFwd = 0;
    p.accelLat = 0;
    p.spinoutSec = 0;
    p.drifting = false;
    p.driftTier = 0;
    p.driftChargeSec = 0;
    p.driftGraceSec = 0;
    p.braking = false;
    p.reversing = false;
    p.offTrackSec = 0;
    p.cornerScrub = 0;
    p.groundPitch = 0;
    p.airtimeSec = 0;
    p.airTrickDone = false;
    p.airTrickAnimSec = 0;
    p.hydroplaneSec = 0;
  }

  /** Respawn player cleanly back onto the closest track centerline waypoint. */
  respawnPlayer(): void {
    if (this.cars.length > 0) {
      this.respawnCar(this.player.id);
    }
  }

  /** Warp player to 1st or last place relative to the pack for quick comeback testing. */
  warpPlayerToPackPosition(position: "first" | "last"): void {
    const p = this.player;
    const aiCars = this.cars.filter((c) => c.id !== p.id);
    if (aiCars.length === 0) return;

    aiCars.sort((a, b) => b.raceProgress - a.raceProgress);
    const refCar = position === "first" ? aiCars[0] : aiCars[aiCars.length - 1];
    const waypoints = this.world.track.waypoints;
    const total = waypoints.length;
    const offsetWp = position === "first" ? 3 : -4;
    const targetIdx = (refCar.waypointIndex + offsetWp + total) % total;
    const wp = waypoints[targetIdx];
    const nextWp = waypoints[(targetIdx + 1) % total];
    const dx = nextWp.x - wp.x;
    const dz = nextWp.z - wp.z;
    const len = Math.hypot(dx, dz) || 1;
    const warpSpeed = this.params.baseTopSpeed * 0.65;

    p.x = wp.x;
    p.y = this.world.getHeightAt(wp.x, wp.z) + 0.15 * this.params.entityScale;
    p.z = wp.z;
    p.yaw = Math.atan2(-(dx / len), -(dz / len));
    p.prevX = p.x;
    p.prevY = p.y;
    p.prevZ = p.z;
    p.prevYaw = p.yaw;
    p.vx = (dx / len) * warpSpeed;
    p.vy = 0;
    p.vz = (dz / len) * warpSpeed;
    p.airtimeSec = 0;
    p.airTrickDone = false;
    p.hydroplaneSec = 0;
    p.lap = refCar.lap;
    p.maxCheckpointPassed = refCar.maxCheckpointPassed;
    p.checkpoint = refCar.checkpoint;
    p.waypointIndex = targetIdx;
    this.updateProgressAndStandings();
  }

  /** Consume and clear all events generated since last drain. */
  drainEvents(): SimEvent[] {
    if (this.events.length === 0) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  /** Backwards-compatible single-player step wrapper around `stepMulti`. */
  step(dt: number, playerInput: DriverInput): void {
    this.soloInputMap.clear();
    if (this.cars.length > 0) {
      this.soloInputMap.set(this.cars[0].id, playerInput);
    }
    this.stepMulti(dt, this.soloInputMap);
  }

  /** Authoritative multi-player / multi-bot fixed-step simulation tick. */
  stepMulti(dt: number, inputsByCarId: ReadonlyMap<string, DriverInput>): void {
    this.elapsedSec += dt;

    // 0. Snapshot previous poses for butter-smooth sub-step render interpolation
    for (let i = 0; i < this.cars.length; i++) {
      const car = this.cars[i];
      car.prevX = car.x;
      car.prevY = car.y;
      car.prevZ = car.z;
      car.prevYaw = car.yaw;
      car.prevSpinoutVisualYaw = car.spinoutVisualYaw;
      car.prevWheelSpin = car.wheelSpin;
    }

    // 0b. Handle 3-2-1-GO! starting grid countdown + per-car Mario Kart Rocket Start timing!
    if (this.countdownSec > 0) {
      this.countdownSec = Math.max(0, this.countdownSec - dt);

      for (let i = 0; i < this.cars.length; i++) {
        const car = this.cars[i];
        const carInput = !car.isBot ? (inputsByCarId.get(car.id) ?? IDLE_INPUT) : IDLE_INPUT;
        if (!car.isBot) {
          if (carInput.throttle > 0.2) {
            car.rocketStartHoldSec += dt;
          } else {
            car.rocketStartHoldSec = 0;
          }
        }
        // Track each car's own button state (never bleed player buttons onto AI!)
        car.prevBrakeDrift = carInput.brakeDrift;
        car.prevUsePowerUp = carInput.usePowerUp;
      }

      const nextStage: 3 | 2 | 1 | 0 =
        this.countdownSec > 1.7 ? 3 : this.countdownSec > 0.85 ? 2 : this.countdownSec > 0 ? 1 : 0;
      if (nextStage !== this.countdownStage) {
        this.countdownStage = nextStage;
        this.events.push({ type: "countdown_tick", value: nextStage });
        if (nextStage === 0) {
          const launchSpeed = this.params.baseTopSpeed * 0.72;
          for (let i = 0; i < this.cars.length; i++) {
            const car = this.cars[i];
            if (!car.isBot && car.rocketStartHoldSec >= 0.08 && car.rocketStartHoldSec <= 1.45) {
              car.boostSec = 0.85;
              car.boostMult = 1.24;
              car.boostSource = "mini_turbo";
              const fx = -Math.sin(car.yaw);
              const fz = -Math.cos(car.yaw);
              car.vx = fx * launchSpeed;
              car.vz = fz * launchSpeed;
              this.events.push({ type: "rocket_start", carId: car.id });
            }
          }
        }
      }
      return;
    }

    this.raceElapsedMs += dt * 1000;
    this.currentLapTimeSec += dt;

    // 1. Step every car (humans + AI + finished autopilot cruise-down)
    this.useHeldByCar.clear();
    for (let i = 0; i < this.cars.length; i++) {
      const car = this.cars[i];
      let input: DriverInput;
      if (car.finishedAtMs !== null) {
        // Autopilot cruise-down after crossing the final finish line
        const ai = computeAiInput(car, this.cars, this.world, dt, true, this.params);
        input = {
          steer: ai.steer,
          throttle: Math.min(0.45, ai.throttle),
          reverse: ai.reverse,
          brakeDrift: false,
          usePowerUp: false,
        };
      } else if (car.isBot) {
        input = computeAiInput(car, this.cars, this.world, dt, this.aiEnabled, this.params);
      } else {
        input = inputsByCarId.get(car.id) ?? IDLE_INPUT;
      }

      this.useHeldByCar.set(car.id, input.usePowerUp);

      // Edge-triggered power-up activation BEFORE prevUsePowerUp updates inside stepVehicle
      const useJustPressed = input.usePowerUp && !car.prevUsePowerUp;
      if (useJustPressed && car.thongActiveSec <= 0 && car.finishedAtMs === null) {
        activatePowerUp(
          car,
          this.cars,
          this.hazards,
          this.params,
          this.world,
          this.events,
          this.hazardIdCounter
        );
      }

      stepVehicle(car, input, dt, this.params, this.world, this.events, this.colliderGrid);
      stepTrackMechanics(car, this.world, this.params, this.elapsedSec, dt, this.events);

      // Safe water OOB recovery (e.g., Belvoir Lagoon)
      if (car.surface === "water_oob") {
        const resp = this.world.getNearestRespawn(car.x, car.z);
        car.x = resp.position.x;
        car.y = resp.position.y;
        car.z = resp.position.z;
        car.yaw = resp.yaw;
        car.prevX = car.x;
        car.prevY = car.y;
        car.prevZ = car.z;
        car.prevYaw = car.yaw;
        car.vx = 0;
        car.vy = 0;
        car.vz = 0;
        car.drifting = false;
        car.driftTier = 0;
        car.driftChargeSec = 0;
        car.offTrackSec = 0;
        car.airtimeSec = 0;
        car.airTrickDone = false;
        car.hydroplaneSec = 0;
      }

      // Tick power-up roulette animation
      if (car.rouletteSec > 0) {
        car.rouletteSec = Math.max(0, car.rouletteSec - dt);
        this.rouletteCycleIndex++;
        if (this.rouletteCycleIndex % 4 === 0) {
          const idx = Math.floor(this.rouletteCycleIndex / 4) % DEMO_POWERUP_IDS.length;
          car.rouletteDisplay = DEMO_POWERUP_IDS[idx];
        }
        if (car.rouletteSec === 0 && car.rouletteTarget) {
          const def = getPowerUpById(car.rouletteTarget);
          car.heldPowerUp = car.rouletteTarget;
          car.heldCharges = def.charges;
          car.rouletteDisplay = car.rouletteTarget;
          car.rouletteTarget = null;
          this.events.push({
            type: "roulette_lock",
            carId: car.id,
            powerUpId: car.heldPowerUp,
          });
        }
      }
    }

    // 2. Car-to-car bouncy collisions
    resolveCarToCarCollisions(this.cars, this.params.carRadius, this.events);

    // 3. Item pad pickups & respawns
    this.stepItemPads(dt);

    // 4. Delayed wind-up power-up activations (Sunblock Shield / Fizz Turbo) & manual Aussie Thong melee
    stepDelayedActivationsAndMelee(this.cars, this.useHeldByCar, dt, this.params, this.events);

    // 5. Active power-up hazards & projectiles
    stepHazards(this.hazards, this.cars, dt, this.params, this.world, this.events);

    // 6. Checkpoints, laps, finish detection & real-time race standings
    this.updateProgressAndStandings();
  }

  private stepItemPads(dt: number): void {
    // Generous pickup radius scaled with entityScale so clipping an Esky reliably grabs it!
    const pickupRadius = this.params.carRadius + 1.9 * this.params.entityScale;
    const pickupRadiusSq = pickupRadius * pickupRadius;

    for (let p = 0; p < this.itemPads.length; p++) {
      const pad = this.itemPads[p];
      if (!pad.available) {
        pad.respawnTimerSec -= dt;
        if (pad.respawnTimerSec <= 0) {
          pad.available = true;
          pad.respawnTimerSec = 0;
        }
        continue;
      }

      for (let i = 0; i < this.cars.length; i++) {
        const car = this.cars[i];
        // Don't pick up new Esky items while finished or while the 4.5s Aussie Thong is still active
        if (car.finishedAtMs !== null || car.thongActiveSec > 0 || car.heldPowerUp || car.rouletteSec > 0) {
          continue;
        }
        const dx = car.x - pad.x;
        const dz = car.z - pad.z;
        if (dx * dx + dz * dz <= pickupRadiusSq) {
          pad.available = false;
          pad.respawnTimerSec = pad.respawnSec;
          const rolled = rollDemoPowerUp(car.place, this.cars.length);
          car.rouletteTarget = rolled;
          car.rouletteSec = !car.isBot ? 0.95 : 0.45;
          car.rouletteDisplay = DEMO_POWERUP_IDS[0];
          this.events.push({
            type: "item_pickup",
            padId: pad.id,
            powerUpId: rolled,
            carId: car.id,
            x: pad.x,
            z: pad.z,
          });
          break;
        }
      }
    }
  }

  private updateProgressAndStandings(): void {
    const waypoints = this.world.track.waypoints;
    const totalWp = waypoints.length;
    const checkpoints = this.world.track.checkpoints;
    const totalCp = checkpoints.length;
    this.newlyFinished.length = 0;

    for (let i = 0; i < this.cars.length; i++) {
      const car = this.cars[i];
      // Closest waypoint for continuous progress
      const wpIdx = this.world.getClosestWaypointIndex(car.x, car.z);
      car.waypointIndex = wpIdx;

      // Checkpoint progression (must pass >= 70% of checkpoints before counting a lap)
      if (car.finishedAtMs === null) {
        for (let c = 0; c < checkpoints.length; c++) {
          const cp = checkpoints[c];
          const dx = car.x - cp.center.x;
          const dz = car.z - cp.center.z;
          const along = dx * cp.forward.x + dz * cp.forward.z;
          const across = Math.abs(dx * -cp.forward.z + dz * cp.forward.x);
          if (Math.abs(along) <= cp.depth * 0.65 && across <= cp.width * 0.6) {
            if (cp.isFinishLine) {
              if (car.maxCheckpointPassed >= Math.floor(totalCp * 0.7)) {
                car.lap += 1;
                car.checkpoint = 0;
                car.maxCheckpointPassed = 0;
                if (i === 0) {
                  if (this.bestLapTimeSec === null || this.currentLapTimeSec < this.bestLapTimeSec) {
                    this.bestLapTimeSec = this.currentLapTimeSec;
                  }
                  this.currentLapTimeSec = 0;
                }
                this.events.push({ type: "lap_complete", carId: car.id, lap: car.lap });
                if (car.lap > this.targetLaps) {
                  car.finishedAtMs = Math.round(this.raceElapsedMs);
                  this.newlyFinished.push(car);
                }
              }
            } else if (cp.id <= car.maxCheckpointPassed + 2 && cp.id > car.maxCheckpointPassed) {
              car.checkpoint = cp.id;
              car.maxCheckpointPassed = cp.id;
            }
          }
        }
      }

      // Compute smooth continuous raceProgress = (lap - 1) + normalizedLoopFraction relative to finishWpIdx!
      const nextWp = waypoints[(wpIdx + 1) % totalWp];
      const currWp = waypoints[wpIdx];
      const segX = nextWp.x - currWp.x;
      const segZ = nextWp.z - currWp.z;
      const segLenSq = segX * segX + segZ * segZ || 1;
      const subT = Math.max(0, Math.min(1, ((car.x - currWp.x) * segX + (car.z - currWp.z) * segZ) / segLenSq));
      const relWp = (wpIdx - this.finishWpIdx + totalWp) % totalWp;
      let loopFrac = (relWp + subT) / totalWp;
      // Behind start line on lap 1 before crossing checkpoint 1 should stay slightly negative rather than ~0.96
      if (car.maxCheckpointPassed === 0 && loopFrac > 0.75) {
        loopFrac -= 1.0;
      }
      car.raceProgress = (car.lap - 1) + loopFrac;
    }

    // Reuse scratch sortedCars array (zero per-tick allocations):
    // Finished cars rank first by earliest finishTimeMs, then racing cars by raceProgress descending
    this.sortedCars.length = this.cars.length;
    for (let i = 0; i < this.cars.length; i++) {
      this.sortedCars[i] = this.cars[i];
    }
    this.sortedCars.sort((a, b) => {
      if (a.finishedAtMs !== null && b.finishedAtMs !== null) {
        return a.finishedAtMs - b.finishedAtMs;
      }
      if (a.finishedAtMs !== null) return -1;
      if (b.finishedAtMs !== null) return 1;
      return b.raceProgress - a.raceProgress;
    });

    for (let i = 0; i < this.sortedCars.length; i++) {
      this.sortedCars[i].place = i + 1;
    }

    for (let i = 0; i < this.newlyFinished.length; i++) {
      const car = this.newlyFinished[i];
      this.events.push({
        type: "car_finished",
        carId: car.id,
        place: car.place,
        finishTimeMs: car.finishedAtMs!,
      });
    }
  }
}

export { DEMO_CAR_SPECS, DEMO_POWERUP_IDS, DEFAULT_PHYSICS_PARAMS };
