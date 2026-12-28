import { getPowerUpById } from "@dbr/shared";
import { computeAiInput } from "./aiDriver";
import {
  activatePowerUp,
  rollDemoPowerUp,
  stepDelayedActivationsAndMelee,
  stepHazards,
} from "./powerups";
import { createProvingGround, type ProvingGroundData } from "./provingGround";
import {
  DEFAULT_PHYSICS_PARAMS,
  DEMO_CAR_SPECS,
  DEMO_POWERUP_IDS,
  getDemoCarSpec,
  type DemoPowerUpId,
  type DemoTuningId,
  type DriverInput,
  type PhysicsParams,
  type SimCarState,
  type SimEvent,
  type SimHazard,
  type SimItemPad,
} from "./types";
import { resolveCarToCarCollisions, stepVehicle } from "./vehiclePhysics";

/**
 * Complete pure headless 60 Hz race simulation.
 * Zero Three.js or DOM imports — usable by both sandbox.html and the Node.js LAN server.
 */
export class RaceSimulation {
  readonly world: ProvingGroundData;
  params: PhysicsParams;
  cars: SimCarState[] = [];
  hazards: SimHazard[] = [];
  itemPads: SimItemPad[] = [];
  events: SimEvent[] = [];

  aiEnabled = true;
  elapsedSec = 0;

  /** Snappy 3-2-1-GO! race start countdown (0.85s per beat = 2.55s total). */
  countdownSec = 0;
  countdownStage: 3 | 2 | 1 | 0 = 0;
  private rocketStartHoldSec = 0;

  /** Player lap timer & best lap telemetry (seconds). */
  currentLapTimeSec = 0;
  bestLapTimeSec: number | null = null;

  private rouletteCycleIndex = 0;

  constructor(
    initialPlayerTuning: DemoTuningId = "speed",
    world?: ProvingGroundData,
    paramOverrides?: Partial<PhysicsParams>
  ) {
    this.world = world ?? createProvingGround();
    this.params = { ...DEFAULT_PHYSICS_PARAMS, ...(paramOverrides ?? {}) };
    this.reset(initialPlayerTuning);
  }

  get player(): SimCarState {
    return this.cars[0];
  }

  reset(playerTuning: DemoTuningId = this.cars[0]?.tuningId ?? "speed"): void {
    this.hazards = [];
    this.events = [];
    this.elapsedSec = 0;
    this.countdownSec = 2.55;
    this.countdownStage = 3;
    this.rocketStartHoldSec = 0;
    this.currentLapTimeSec = 0;
    this.bestLapTimeSec = null;
    this.events.push({ type: "countdown_tick", value: 3 });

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

    // Spawn 1 human player + 3 AI pace cars covering all 3 tunings
    const slots = this.world.track.startSlots;
    const aiTunings: DemoTuningId[] = ["speed", "acceleration", "handling"];
    const aiNames = ["AI • Veloce", "AI • Torque", "AI • Apex"];
    const laneSpan = Math.min(4.2, (this.world.track.waypoints[0]?.halfWidth ?? 9.0) * 0.3);
    const aiLanes = [-laneSpan, 0.2, laneSpan];

    const roster: Array<{
      id: string;
      name: string;
      isPlayer: boolean;
      tuningId: DemoTuningId;
      slotIdx: number;
      laneOffset: number;
    }> = [
      // Start player in 4th grid slot so you immediately see rivals ahead & can test overtakes/comebacks!
      {
        id: "player",
        name: "YOU",
        isPlayer: true,
        tuningId: playerTuning,
        slotIdx: 3,
        laneOffset: 0,
      },
      {
        id: "ai_1",
        name: aiNames[0],
        isPlayer: false,
        tuningId: aiTunings[0],
        slotIdx: 0,
        laneOffset: aiLanes[0],
      },
      {
        id: "ai_2",
        name: aiNames[1],
        isPlayer: false,
        tuningId: aiTunings[1],
        slotIdx: 1,
        laneOffset: aiLanes[1],
      },
      {
        id: "ai_3",
        name: aiNames[2],
        isPlayer: false,
        tuningId: aiTunings[2],
        slotIdx: 2,
        laneOffset: aiLanes[2],
      },
    ];

    this.cars = roster.map((entry) => {
      const slot = slots[entry.slotIdx % slots.length];
      const spec = getDemoCarSpec(entry.tuningId);
      const wpIdx = this.world.getClosestWaypointIndex(slot.position.x, slot.position.z);
      return {
        id: entry.id,
        name: entry.name,
        isPlayer: entry.isPlayer,
        tuningId: spec.tuningId,
        archetype: spec.archetype,
        bodyHex: spec.bodyHex,
        accentHex: spec.accentHex,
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

        surface: "path_paved",
        surfaceLabel: "PAVED",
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
        place: entry.slotIdx + 1,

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

        aiLaneOffset: entry.laneOffset,
        aiUseCooldownSec: 2.2,
      };
    });

    this.updateProgressAndStandings();
  }

  /** Hot-swap the player's car tuning & visual archetype on the fly without losing position! */
  setPlayerTuning(tuningId: DemoTuningId): void {
    const spec = getDemoCarSpec(tuningId);
    const p = this.player;
    p.tuningId = spec.tuningId;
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

  /** Respawn player cleanly back onto the closest track centerline waypoint. */
  respawnPlayer(): void {
    const p = this.player;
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
  }

  /** Warp player to 1st or 4th place relative to the pack for quick comeback testing. */
  warpPlayerToPackPosition(position: "first" | "last"): void {
    const p = this.player;
    const aiCars = this.cars.filter((c) => !c.isPlayer);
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

    p.x = wp.x;
    p.y = 0.15;
    p.z = wp.z;
    p.yaw = Math.atan2(-(dx / len), -(dz / len));
    p.prevX = p.x;
    p.prevY = p.y;
    p.prevZ = p.z;
    p.prevYaw = p.yaw;
    p.vx = (dx / len) * 16;
    p.vz = (dz / len) * 16;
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

  step(dt: number, playerInput: DriverInput): void {
    this.elapsedSec += dt;

    // 0. Snapshot previous poses for butter-smooth sub-step render interpolation
    for (const car of this.cars) {
      car.prevX = car.x;
      car.prevY = car.y;
      car.prevZ = car.z;
      car.prevYaw = car.yaw;
      car.prevSpinoutVisualYaw = car.spinoutVisualYaw;
      car.prevWheelSpin = car.wheelSpin;
    }

    // 0b. Handle 3-2-1-GO! starting grid countdown + Mario Kart Rocket Start timing!
    if (this.countdownSec > 0) {
      this.countdownSec = Math.max(0, this.countdownSec - dt);
      if (playerInput.throttle > 0.2) {
        this.rocketStartHoldSec += dt;
      } else {
        this.rocketStartHoldSec = 0;
      }

      const nextStage: 3 | 2 | 1 | 0 =
        this.countdownSec > 1.7 ? 3 : this.countdownSec > 0.85 ? 2 : this.countdownSec > 0 ? 1 : 0;
      if (nextStage !== this.countdownStage) {
        this.countdownStage = nextStage;
        this.events.push({ type: "countdown_tick", value: nextStage });
        if (nextStage === 0 && this.rocketStartHoldSec >= 0.08 && this.rocketStartHoldSec <= 1.45) {
          // Timed W hold on 2 -> 1 -> GO! Award a punchy Rocket Start boost!
          const p = this.player;
          p.boostSec = 0.85;
          p.boostMult = 1.24;
          p.boostSource = "mini_turbo";
          const fx = -Math.sin(p.yaw);
          const fz = -Math.cos(p.yaw);
          const launchSpeed = this.params.baseTopSpeed * 0.72;
          p.vx = fx * launchSpeed;
          p.vz = fz * launchSpeed;
          this.events.push({ type: "rocket_start", carId: p.id });
        }
      }
      // Keep cars cleanly on the starting grid until GO!
      for (const car of this.cars) {
        car.prevBrakeDrift = playerInput.brakeDrift;
        car.prevUsePowerUp = playerInput.usePowerUp;
      }
      return;
    }

    this.currentLapTimeSec += dt;

    // 1. Step every car (player + AI)
    const useHeldByCar = new Map<string, boolean>();
    for (const car of this.cars) {
      const input = car.isPlayer
        ? playerInput
        : computeAiInput(car, this.player, this.world, dt, this.aiEnabled);
      useHeldByCar.set(car.id, input.usePowerUp);

      // Edge-triggered power-up activation BEFORE prevUsePowerUp updates inside stepVehicle
      // (When Aussie Thong is active, Enter is dedicated exclusively to controlling the Thong)
      const useJustPressed = input.usePowerUp && !car.prevUsePowerUp;
      if (useJustPressed && car.thongActiveSec <= 0) {
        activatePowerUp(car, this.cars, this.hazards, this.params, this.world, this.events);
      }

      stepVehicle(car, input, dt, this.params, this.world, this.events);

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
    stepDelayedActivationsAndMelee(this.cars, useHeldByCar, dt, this.params, this.events);

    // 5. Active power-up hazards & projectiles
    stepHazards(this.hazards, this.cars, dt, this.params, this.world, this.events);

    // 6. Checkpoints, laps & real-time race standings (1st..4th)
    this.updateProgressAndStandings();
  }

  private stepItemPads(dt: number): void {
    // Generous pickup radius scaled with entityScale so clipping an Esky reliably grabs it!
    const pickupRadius = this.params.carRadius + 1.9 * this.params.entityScale;
    const pickupRadiusSq = pickupRadius * pickupRadius;

    for (const pad of this.itemPads) {
      if (!pad.available) {
        pad.respawnTimerSec -= dt;
        if (pad.respawnTimerSec <= 0) {
          pad.available = true;
          pad.respawnTimerSec = 0;
        }
        continue;
      }

      for (const car of this.cars) {
        // Don't pick up new Esky items while the 4.5s Aussie Thong is still active
        if (car.thongActiveSec > 0 || car.heldPowerUp || car.rouletteSec > 0) continue;
        const dx = car.x - pad.x;
        const dz = car.z - pad.z;
        if (dx * dx + dz * dz <= pickupRadiusSq) {
          pad.available = false;
          pad.respawnTimerSec = pad.respawnSec;
          if (!car.heldPowerUp && car.rouletteSec <= 0) {
            const rolled = rollDemoPowerUp(car.place, this.cars.length);
            car.rouletteTarget = rolled;
            car.rouletteSec = car.isPlayer ? 0.95 : 0.45;
            car.rouletteDisplay = DEMO_POWERUP_IDS[0];
            this.events.push({ type: "item_pickup", padId: pad.id, powerUpId: rolled, carId: car.id, x: pad.x, z: pad.z });
          }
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

    for (const car of this.cars) {
      // Closest waypoint for continuous progress
      const wpIdx = this.world.getClosestWaypointIndex(car.x, car.z);
      car.waypointIndex = wpIdx;

      // Checkpoint progression (must pass >= 70% of checkpoints before counting a lap)
      for (const cp of checkpoints) {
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
              if (car.isPlayer) {
                if (this.bestLapTimeSec === null || this.currentLapTimeSec < this.bestLapTimeSec) {
                  this.bestLapTimeSec = this.currentLapTimeSec;
                }
                this.currentLapTimeSec = 0;
              }
              this.events.push({ type: "lap_complete", carId: car.id, lap: car.lap });
            }
          } else if (cp.id <= car.maxCheckpointPassed + 2 && cp.id > car.maxCheckpointPassed) {
            car.checkpoint = cp.id;
            car.maxCheckpointPassed = cp.id;
          }
        }
      }

      // Compute smooth continuous raceProgress = (lap - 1) + normalizedLoopFraction
      const nextWp = waypoints[(wpIdx + 1) % totalWp];
      const currWp = waypoints[wpIdx];
      const segX = nextWp.x - currWp.x;
      const segZ = nextWp.z - currWp.z;
      const segLenSq = segX * segX + segZ * segZ || 1;
      const subT = Math.max(0, Math.min(1, ((car.x - currWp.x) * segX + (car.z - currWp.z) * segZ) / segLenSq));
      let loopFrac = (wpIdx + subT) / totalWp;
      // Behind start line on lap 1 before crossing checkpoint 1 should stay slightly negative rather than 0.96
      if (car.maxCheckpointPassed === 0 && loopFrac > 0.75) {
        loopFrac -= 1.0;
      }
      car.raceProgress = (car.lap - 1) + loopFrac;
    }

    // Rank all cars descending by raceProgress
    const sorted = [...this.cars].sort((a, b) => b.raceProgress - a.raceProgress);
    for (let i = 0; i < sorted.length; i++) {
      sorted[i].place = i + 1;
    }
  }
}

export { DEMO_CAR_SPECS, DEMO_POWERUP_IDS, DEFAULT_PHYSICS_PARAMS };
