import { getTuningPreset } from "@dbr/shared";
import type { ColliderDef, TrackRampDef } from "@dbr/shared";
import { sampleTrackRamp } from "./trackMechanics";
import {
  SURFACE_PROPERTIES,
  type DriverInput,
  type PhysicsParams,
  type ProvingGroundQuery,
  type SimCarState,
  type SimEvent,
} from "./types";

/**
 * Pure 60 Hz arcade RC vehicle physics.
 *
 * Conventions (STYLE_GUIDE.md):
 *  - Right-handed Three.js space: +X Right, +Y Up, -Z Forward
 *  - Forward unit vector for yaw:  fx = -sin(yaw), fz = -cos(yaw)
 *  - Right unit vector for yaw:    rx =  cos(yaw), rz = -sin(yaw)
 */

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function approach(current: number, target: number, maxDelta: number): number {
  if (current < target) return Math.min(current + maxDelta, target);
  if (current > target) return Math.max(current - maxDelta, target);
  return target;
}

export function getForwardVector(yaw: number): { fx: number; fz: number } {
  return { fx: -Math.sin(yaw), fz: -Math.cos(yaw) };
}

export function getRightVector(yaw: number): { rx: number; rz: number } {
  return { rx: Math.cos(yaw), rz: -Math.sin(yaw) };
}

/**
 * 2D Uniform Spatial Hash Grid for static colliders (`cellSize = 12m` default).
 * Uses integer cell keys and a `Uint32Array` stamp array for zero-allocation queries.
 */
export class StaticColliderGrid {
  readonly cellSize: number;
  private readonly invCellSize: number;
  private readonly colliders: readonly ColliderDef[];
  private readonly cells = new Map<number, number[]>();
  private readonly stamps: Uint32Array;
  private stampCounter = 1;

  constructor(colliders: readonly ColliderDef[], cellSize = 12) {
    this.cellSize = Math.max(1, cellSize);
    this.invCellSize = 1 / this.cellSize;
    this.colliders = colliders;
    this.stamps = new Uint32Array(colliders.length);

    for (let i = 0; i < colliders.length; i++) {
      const col = colliders[i];
      let minX: number;
      let maxX: number;
      let minZ: number;
      let maxZ: number;
      if (col.kind === "circle") {
        minX = col.x - col.radius;
        maxX = col.x + col.radius;
        minZ = col.z - col.radius;
        maxZ = col.z + col.radius;
      } else {
        const halfT = col.thickness * 0.5;
        minX = Math.min(col.x1, col.x2) - halfT;
        maxX = Math.max(col.x1, col.x2) + halfT;
        minZ = Math.min(col.z1, col.z2) - halfT;
        maxZ = Math.max(col.z1, col.z2) + halfT;
      }

      const cx0 = Math.floor(minX * this.invCellSize);
      const cx1 = Math.floor(maxX * this.invCellSize);
      const cz0 = Math.floor(minZ * this.invCellSize);
      const cz1 = Math.floor(maxZ * this.invCellSize);

      for (let cx = cx0; cx <= cx1; cx++) {
        for (let cz = cz0; cz <= cz1; cz++) {
          const key = ((cx + 32768) << 16) | ((cz + 32768) & 0xffff);
          let bucket = this.cells.get(key);
          if (!bucket) {
            bucket = [];
            this.cells.set(key, bucket);
          }
          bucket.push(i);
        }
      }
    }
  }

  /** Visits every unique static collider whose AABB overlaps the query box, with zero allocations. */
  forEachNear(
    x: number,
    z: number,
    radius: number,
    visitor: (col: ColliderDef) => void
  ): void {
    let stamp = this.stampCounter++;
    if (stamp === 0xffffffff) {
      this.stamps.fill(0);
      this.stampCounter = 2;
      stamp = 1;
    }

    const cx0 = Math.floor((x - radius) * this.invCellSize);
    const cx1 = Math.floor((x + radius) * this.invCellSize);
    const cz0 = Math.floor((z - radius) * this.invCellSize);
    const cz1 = Math.floor((z + radius) * this.invCellSize);

    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cz = cz0; cz <= cz1; cz++) {
        const key = ((cx + 32768) << 16) | ((cz + 32768) & 0xffff);
        const bucket = this.cells.get(key);
        if (!bucket) continue;
        for (let k = 0; k < bucket.length; k++) {
          const idx = bucket[k];
          if (this.stamps[idx] === stamp) continue;
          this.stamps[idx] = stamp;
          visitor(this.colliders[idx]);
        }
      }
    }
  }
}

function sampleCombinedHeight(
  x: number,
  z: number,
  currentY: number | undefined,
  ramps: readonly TrackRampDef[] | undefined,
  world: ProvingGroundQuery
): number {
  if (!ramps || ramps.length === 0) {
    return world.getHeightAt(x, z, currentY);
  }
  return sampleTrackRamp(x, z, currentY, ramps, (sx, sz) => world.getHeightAt(sx, sz, currentY)).y;
}

export function stepVehicle(
  car: SimCarState,
  input: DriverInput,
  dt: number,
  params: PhysicsParams,
  world: ProvingGroundQuery,
  events: SimEvent[],
  colliderGrid?: StaticColliderGrid
): void {
  const preset = getTuningPreset(car.tuningId);
  const mult = preset.multipliers;
  const startVx = car.vx;
  const startVz = car.vz;
  const ramps = world.track.ramps;

  // 1. Sample current ground surface, multi-level elevation (including ramps) & Handling-mitigated grip
  const surface = world.getSurfaceAt(car.x, car.z, car.y);
  const prevRampSample =
    ramps && ramps.length > 0
      ? sampleTrackRamp(car.x, car.z, car.y, ramps, (sx, sz) => world.getHeightAt(sx, sz, car.y))
      : null;
  const groundY = prevRampSample ? prevRampSample.y : world.getHeightAt(car.x, car.z, car.y);
  const isGrounded = car.y <= groundY + 0.14;
  const surfProps = SURFACE_PROPERTIES[surface];

  // Higher Handling stat cuts low-grip surface penalties by up to 65% AND cuts cornering speed scrub!
  const handlingNorm = clamp((mult.handling - 0.74) / (1.26 - 0.74), 0, 1);
  const gripMitigation = handlingNorm * 0.65;
  const effectiveSurfaceGrip =
    surface === "water_oob"
      ? surfProps.grip
      : 1.0 - (1.0 - surfProps.grip) * (1.0 - gripMitigation * 0.75);

  car.surface = surface;
  car.surfaceLabel = surfProps.label;
  car.roadGrip = effectiveSurfaceGrip;

  // 2. Tick active buffs, boost, hydroplane & air-trick animation timers
  for (let i = car.activeBuffs.length - 1; i >= 0; i--) {
    car.activeBuffs[i].remainingSec -= dt;
    if (car.activeBuffs[i].remainingSec <= 0) {
      car.activeBuffs.splice(i, 1);
    }
  }

  if (car.boostSec > 0) {
    car.boostSec = Math.max(0, car.boostSec - dt);
    if (car.boostSec === 0) {
      car.boostMult = 1.0;
      car.boostSource = "none";
    }
  }

  if (car.hydroplaneSec > 0) {
    car.hydroplaneSec = Math.max(0, car.hydroplaneSec - dt);
  }
  if (car.airTrickAnimSec > 0) {
    car.airTrickAnimSec = Math.max(0, car.airTrickAnimSec - dt);
  }

  // 3. Handle spin-out stun state (from Safety Cone, Homing Duck, Swooping Magpie, or dynamic hazards)
  const spinningOut = car.spinoutSec > 0;
  if (spinningOut) {
    car.spinoutSec = Math.max(0, car.spinoutSec - dt);
    car.spinoutVisualYaw += dt * 13.5;
    car.drifting = false;
    car.driftDir = 0;
    car.driftChargeSec = 0;
    car.driftTier = 0;
    car.driftChargeNormalized = 0;
    // Heavy ground damping during spinout, light air drag while launched airborne (e.g. Aussie Thong fling!)
    const damp = car.y > groundY + 0.25 ? Math.exp(-0.55 * dt) : Math.exp(-3.4 * dt);
    car.vx *= damp;
    car.vz *= damp;
    car.effectiveGrip = 0.12;
  } else {
    car.spinoutVisualYaw = approach(car.spinoutVisualYaw, 0, dt * 16);
  }

  // 4. Compute local forward & lateral velocities (inlined trig — zero allocations!)
  const sinYaw = Math.sin(car.yaw);
  const cosYaw = Math.cos(car.yaw);
  const fx = -sinYaw;
  const fz = -cosYaw;
  const rx = cosYaw;
  const rz = -sinYaw;
  let vForward = car.vx * fx + car.vz * fz;
  let vLateral = car.vx * rx + car.vz * rz;

  const isBoosting = car.boostSec > 0;
  const isHydroplaning = car.hydroplaneSec > 0;
  // Off-track thick grass uses the 0.40s grace delay; on-track dirt & sand apply Handling-mitigated grip immediately
  const isDelayedGrass = surface === "grass";
  if (isDelayedGrass && !isBoosting) {
    car.offTrackSec += dt;
  } else {
    car.offTrackSec = Math.max(0, car.offTrackSec - dt * 4.5);
  }

  const OFF_TRACK_DELAY_SEC = 0.4;
  const OFF_TRACK_RAMP_SEC = 0.45;
  const mitigatedSpeedTarget = 1.0 - (1.0 - surfProps.speedMultiplier) * (1.0 - gripMitigation);
  const mitigatedAccelTarget = 1.0 - (1.0 - surfProps.accelMultiplier) * (1.0 - gripMitigation);
  const mitigatedDragTarget = 1.0 + (surfProps.dragMultiplier - 1.0) * (1.0 - gripMitigation);

  let surfaceSpeedMult = mitigatedSpeedTarget;
  let surfaceAccelMult = mitigatedAccelTarget;
  let surfaceDragMult = mitigatedDragTarget;

  if (isBoosting) {
    // Boosting powers cleanly over low-grip dirt, sand & grass!
    surfaceSpeedMult = Math.max(1.0, mitigatedSpeedTarget);
    surfaceAccelMult = Math.max(1.0, mitigatedAccelTarget);
    surfaceDragMult = 1.0;
  } else if (isDelayedGrass) {
    const slowFactor = clamp((car.offTrackSec - OFF_TRACK_DELAY_SEC) / OFF_TRACK_RAMP_SEC, 0, 1);
    surfaceSpeedMult = 1.0 + (mitigatedSpeedTarget - 1.0) * slowFactor;
    surfaceAccelMult = 1.0 + (mitigatedAccelTarget - 1.0) * slowFactor;
    surfaceDragMult = 1.0 + (mitigatedDragTarget - 1.0) * slowFactor;
  }

  const maxForwardSpeed =
    params.baseTopSpeed * mult.topSpeed * surfaceSpeedMult * (isBoosting ? car.boostMult : 1.0);
  const accelRate = params.baseAcceleration * mult.acceleration * surfaceAccelMult;

  const steerInput = clamp(input.steer, -1, 1);
  const throttle = clamp(input.throttle, 0, 1);
  const reverse = clamp(input.reverse, 0, 1);
  const spaceJustPressed = input.brakeDrift && !car.prevBrakeDrift;
  const spaceJustReleased = !input.brakeDrift && car.prevBrakeDrift;
  const speedRatio = params.baseTopSpeed / 31;

  car.braking = false;
  car.reversing = false;
  car.cornerScrub = 0;

  // Track airtime & Spacebar Air-Trick while airborne
  if (!isGrounded) {
    car.airtimeSec += dt;
    if (!spinningOut && !car.airTrickDone && car.airtimeSec >= 0.1 && spaceJustPressed) {
      car.airTrickDone = true;
      car.airTrickAnimSec = 0.45;
      events.push({ type: "air_trick", carId: car.id });
    }
  }

  if (!spinningOut) {
    // 5. Mario Kart Hop + Drift-Boost logic on Spacebar (relative to actual terrain/ramp groundY!)
    if (spaceJustPressed && isGrounded) {
      car.driftGraceSec = 0.35;
    } else if (!input.brakeDrift) {
      car.driftGraceSec = 0;
    } else if (car.driftGraceSec > 0) {
      car.driftGraceSec = Math.max(0, car.driftGraceSec - dt);
    }

    const canStartDrift =
      !car.drifting &&
      isGrounded &&
      input.brakeDrift &&
      car.driftGraceSec > 0 &&
      vForward > params.baseTopSpeed * 0.22 &&
      Math.abs(steerInput) > 0.12;

    if (canStartDrift) {
      car.drifting = true;
      car.driftDir = steerInput > 0 ? 1 : -1;
      car.driftGraceSec = 0;
      car.driftChargeSec = 0;
      car.driftTier = 0;
      car.vy = params.hopImpulse;
      events.push({ type: "hop", carId: car.id });
    }

    if (car.drifting) {
      // Keep drifting while Space held and moving forward fast enough
      if (!input.brakeDrift || vForward < params.baseTopSpeed * 0.15) {
        // Release mini-turbo if charged!
        if (spaceJustReleased && (car.driftTier === 1 || car.driftTier === 2)) {
          const tier: 1 | 2 = car.driftTier;
          const dur = tier === 2 ? params.miniTurbo2Sec : params.miniTurbo1Sec;
          const bMult =
            (tier === 2 ? params.miniTurbo2Mult : params.miniTurbo1Mult) *
            (0.92 + 0.08 * mult.boostPower);
          if (dur > car.boostSec || bMult > car.boostMult) {
            car.boostSec = dur;
            car.boostMult = bMult;
            car.boostSource = "mini_turbo";
          }
          // Modest velocity kick so drift mini-turbo feels snappy without overpowering items
          vForward = Math.max(vForward + (tier === 2 ? 3.2 : 1.8) * speedRatio, maxForwardSpeed * 0.86);
          events.push({ type: "mini_turbo", carId: car.id, tier });
        }
        car.drifting = false;
        car.driftDir = 0;
        car.driftChargeSec = 0;
        car.driftTier = 0;
        car.driftChargeNormalized = 0;
      } else if (isGrounded) {
        // Charge drift faster when steering deeper into the turn
        const intoTurn = steerInput * car.driftDir; // -1 (countersteer) .. +1 (tight)
        const chargeRate = 0.72 + Math.max(0, intoTurn) * 0.65;
        car.driftChargeSec += dt * chargeRate;
        car.driftChargeNormalized = clamp(car.driftChargeSec / params.driftTier2Sec, 0, 1);

        const prevTier = car.driftTier;
        if (car.driftChargeSec >= params.driftTier2Sec) {
          car.driftTier = 2;
        } else if (car.driftChargeSec >= params.driftTier1Sec) {
          car.driftTier = 1;
        }
        if (car.driftTier > prevTier && (car.driftTier === 1 || car.driftTier === 2)) {
          events.push({ type: "drift_tier", carId: car.id, tier: car.driftTier });
        }
      }
    }

    // 6. Longitudinal acceleration / braking / reverse + Vector Cornering Speed Scrub + Slope & Air Pitch
    let rawGrade = 0;
    if (isGrounded) {
      const probeDist = 0.38;
      const hAhead = sampleCombinedHeight(car.x + fx * probeDist, car.z + fz * probeDist, car.y, ramps, world);
      const hBehind = sampleCombinedHeight(car.x - fx * probeDist, car.z - fz * probeDist, car.y, ramps, world);
      rawGrade = clamp((hAhead - hBehind) / (probeDist * 2), -0.58, 0.58);
      const targetPitch = Math.atan(rawGrade);
      car.groundPitch += (targetPitch - car.groundPitch) * Math.min(1, dt * 14);
    } else {
      // Smooth airborne pitch tilt following vertical trajectory
      const airTargetPitch = clamp(Math.atan2(car.vy, Math.max(4.0, Math.abs(vForward))), -0.45, 0.55);
      car.groundPitch += (airTargetPitch - car.groundPitch) * Math.min(1, dt * 10);
    }

    // Turning hard projects forward momentum against lateral tire slip (sin β = |vLat|/|v| + steer load).
    const slipSin = Math.abs(vLateral) / Math.max(3.5, Math.hypot(vForward, vLateral));
    const turnLoad = clamp(Math.abs(steerInput) * 0.75 + slipSin * 0.75, 0, 1);
    const maxScrubFrac = 0.23 - handlingNorm * 0.18;
    const driftRelief = car.drifting ? 0.5 : 1.0;
    const speedFactor = clamp(Math.abs(vForward) / (params.baseTopSpeed * 0.45), 0, 1);
    const scrubFrac = isBoosting || !isGrounded ? 0 : maxScrubFrac * turnLoad * driftRelief * speedFactor;
    car.cornerScrub = clamp(scrubFrac / 0.16, 0, 1);
    // Downhill slopes (slides/ramps) allow thrilling extra downhill overspeed (+28% max)!
    const downhillBonus = rawGrade < -0.06 ? 1.0 + Math.min(0.28, -rawGrade * 0.65) : 1.0;
    const cornerSpeedCap = maxForwardSpeed * (1.0 - scrubFrac) * downhillBonus;

    const straightBraking = isGrounded && input.brakeDrift && !car.drifting;
    car.braking = straightBraking || (isGrounded && reverse > 0.05 && vForward > 0.8);
    car.reversing = isGrounded && reverse > 0.05 && vForward <= 0.8;

    if (isGrounded) {
      if (straightBraking) {
        vForward = approach(vForward, 0, params.brakeDeceleration * dt);
      } else if (throttle > 0.01) {
        const targetSpeed = cornerSpeedCap * throttle;
        if (vForward < targetSpeed) {
          const lowEndPunch = vForward < 8 ? 1.35 : 1.0;
          const boostAccel = isBoosting ? 1.75 : 1.0;
          vForward = Math.min(targetSpeed, vForward + accelRate * lowEndPunch * boostAccel * dt);
        } else {
          const scrubRate = params.coastDeceleration * (surfaceDragMult * 1.4 + scrubFrac * 6.5);
          vForward = approach(vForward, targetSpeed, scrubRate * dt);
        }
      } else if (reverse > 0.01) {
        if (vForward > 0.8) {
          vForward = approach(vForward, 0, params.brakeDeceleration * 0.9 * dt);
        } else {
          const maxRev = -params.maxReverseSpeed * reverse;
          vForward = Math.max(maxRev, vForward - accelRate * 0.85 * dt);
        }
      } else {
        vForward = approach(vForward, 0, params.coastDeceleration * surfaceDragMult * dt);
      }

      // Realistic slope gravity along heading
      if (Math.abs(rawGrade) > 0.05) {
        if (rawGrade < 0) {
          vForward = Math.min(cornerSpeedCap, vForward + -rawGrade * params.gravity * 0.78 * dt);
        } else if (!isBoosting) {
          vForward -= rawGrade * params.gravity * 0.44 * dt;
        }
      }

      // Energetic speed preservation while drifting
      if (car.drifting && throttle > 0.1) {
        vForward = Math.max(vForward, cornerSpeedCap * 0.84);
      }
    } else {
      // Gentle aerodynamic drag while airborne
      vForward *= Math.exp(-0.22 * dt);
    }

    // 7. Steering & Yaw Rate (22% authority while airborne for clean landing alignment)
    const speedNorm = clamp(Math.abs(vForward) / 9.0, 0, 1);
    const reverseSign = vForward >= -0.2 ? 1 : -1;
    const highSpeedStability = 1.0 - clamp((Math.abs(vForward) - 24) / 48, 0, 0.22);

    let yawRate = 0;
    if (!isGrounded) {
      yawRate =
        -steerInput *
        params.baseSteerRate *
        mult.handling *
        speedNorm *
        0.22;
    } else if (car.drifting) {
      const driftBias = car.driftDir * 0.52 + steerInput * 0.68;
      yawRate =
        -driftBias *
        params.baseSteerRate *
        mult.handling *
        params.driftSteerBonus *
        speedNorm;
    } else {
      yawRate =
        -steerInput *
        params.baseSteerRate *
        mult.handling *
        speedNorm *
        highSpeedStability *
        reverseSign *
        (0.55 + 0.45 * effectiveSurfaceGrip);
    }

    car.yaw += yawRate * dt;
    const targetWheelAngle = -steerInput * 0.48;
    car.steerAngle = approach(car.steerAngle, targetWheelAngle, dt * 8.0);

    // 8. Lateral grip & slip (includes hydroplane 0.48x low lateral grip multiplier)
    const hydroMult = isHydroplaning ? 0.48 : 1.0;
    const baseGrip = params.lateralGrip * effectiveSurfaceGrip * mult.driftGrip * hydroMult;
    const lateralStiffness = !isGrounded
      ? baseGrip * 0.14
      : car.drifting
      ? baseGrip * params.driftGripFactor
      : baseGrip * (isBoosting ? 1.15 : 1.0);

    if (car.drifting && isGrounded) {
      const targetSlide = -car.driftDir * clamp(vForward * 0.16, 1.4, 4.8);
      vLateral = approach(vLateral, targetSlide, dt * 8.0);
    }
    vLateral *= Math.exp(-lateralStiffness * dt);

    // Reconstruct world XZ velocity from updated heading (inlined trig)
    const nSin = Math.sin(car.yaw);
    const nCos = Math.cos(car.yaw);
    const nfx = -nSin;
    const nfz = -nCos;
    const nrx = nCos;
    const nrz = -nSin;
    car.vx = nfx * vForward + nrx * vLateral;
    car.vz = nfz * vForward + nrz * vLateral;

    // Effective grip reading (0..1) for the HUD Grip Gauge
    const slipPenalty = clamp(Math.abs(vLateral) / 14, 0, 0.35);
    const driftPenalty = car.drifting ? 0.22 : 0;
    const hydroPenalty = isHydroplaning ? 0.28 : 0;
    const boostGripBonus = isBoosting ? 0.08 : 0;
    car.effectiveGrip = clamp(
      effectiveSurfaceGrip - slipPenalty - driftPenalty - hydroPenalty + boostGripBonus,
      0.1,
      1.0
    );
  }

  // 9. Integrate XZ position, evaluate ramp lip launch & multi-level ground height + gravity
  car.x += car.vx * dt;
  car.z += car.vz * dt;

  const nextRampSample =
    ramps && ramps.length > 0
      ? sampleTrackRamp(car.x, car.z, car.y, ramps, (sx, sz) => world.getHeightAt(sx, sz, car.y))
      : null;
  const nextGroundY = nextRampSample ? nextRampSample.y : world.getHeightAt(car.x, car.z, car.y);
  car.onRampId = nextRampSample && nextRampSample.onRamp && nextRampSample.ramp ? nextRampSample.ramp.id : null;

  let launchedFromRamp = false;
  if (
    isGrounded &&
    prevRampSample &&
    prevRampSample.onRamp &&
    prevRampSample.ramp &&
    prevRampSample.progress >= 0.8 &&
    (!nextRampSample || !nextRampSample.onRamp || nextRampSample.ramp?.id !== prevRampSample.ramp.id)
  ) {
    const r = prevRampSample.ramp;
    const rLen = Math.hypot(r.dirX, r.dirZ) || 1;
    const rampFwdSpeed = car.vx * (r.dirX / rLen) + car.vz * (r.dirZ / rLen);
    if (rampFwdSpeed >= r.minEntrySpeed) {
      const launchVy = clamp(
        rampFwdSpeed * Math.tan(r.launchAngleRad) + 0.85,
        r.minLaunchVy,
        r.maxLaunchVy
      );
      car.vy = Math.max(car.vy, launchVy);
      car.drifting = false;
      car.driftDir = 0;
      car.driftChargeSec = 0;
      car.driftTier = 0;
      car.driftChargeNormalized = 0;
      launchedFromRamp = true;
      events.push({ type: "ramp_launch", carId: car.id, rampId: r.id, speed: rampFwdSpeed });
    }
  }

  car.vy -= params.gravity * dt;
  car.y += car.vy * dt;

  // Hug downhill slides smoothly (within 0.16m drop), while steeper lips & ramp launches stay airborne!
  const landed =
    car.y <= nextGroundY ||
    (!launchedFromRamp && isGrounded && car.vy <= 0.1 && nextGroundY < car.y && car.y - nextGroundY <= 0.16);

  if (landed) {
    // Check touchdown landing mini-boost after a jump!
    if (!isGrounded && car.airtimeSec > 0) {
      if (car.airTrickDone && !spinningOut) {
        const dur = 0.65;
        const bMult = 1.22;
        if (dur > car.boostSec || bMult > car.boostMult) {
          car.boostSec = Math.max(car.boostSec, dur);
          car.boostMult = Math.max(car.boostMult, bMult);
          if (car.boostSource !== "lipo_turbo") car.boostSource = "ramp_trick";
        }
        const lSin = Math.sin(car.yaw);
        const lCos = Math.cos(car.yaw);
        car.vx += -lSin * 2.4 * speedRatio;
        car.vz += -lCos * 2.4 * speedRatio;
        events.push({ type: "ramp_land_boost", carId: car.id, tricked: true });
      } else if (car.airtimeSec >= 0.3 && !spinningOut) {
        const dur = 0.35;
        const bMult = 1.12;
        if (dur > car.boostSec || bMult > car.boostMult) {
          car.boostSec = Math.max(car.boostSec, dur);
          car.boostMult = Math.max(car.boostMult, bMult);
          if (car.boostSource !== "lipo_turbo") car.boostSource = "ramp_trick";
        }
        const lSin = Math.sin(car.yaw);
        const lCos = Math.cos(car.yaw);
        car.vx += -lSin * 1.2 * speedRatio;
        car.vz += -lCos * 1.2 * speedRatio;
        events.push({ type: "ramp_land_boost", carId: car.id, tricked: false });
      }
      car.airtimeSec = 0;
      car.airTrickDone = false;
    } else if (car.airtimeSec > 0) {
      car.airtimeSec = 0;
      car.airTrickDone = false;
    }
    car.y = nextGroundY;
    car.vy = 0;
  }

  // 11. Elevation-aware 3D static collider resolution (spatial-hashed when grid provided!)
  resolveStaticCollisions(car, world.track.colliders, params.carRadius, params.entityScale, events, colliderGrid);

  // 12. Update telemetry & fixed-step accelerations (inlined trig)
  const fSin = Math.sin(car.yaw);
  const fCos = Math.cos(car.yaw);
  const ffx = -fSin;
  const ffz = -fCos;
  const frx = fCos;
  const frz = -fSin;
  const invDt = 1 / Math.max(0.001, dt);
  const axWorld = (car.vx - startVx) * invDt;
  const azWorld = (car.vz - startVz) * invDt;
  car.accelFwd = axWorld * ffx + azWorld * ffz;
  car.accelLat = axWorld * frx + azWorld * frz;

  car.forwardSpeed = car.vx * ffx + car.vz * ffz;
  car.lateralSpeed = car.vx * frx + car.vz * frz;
  car.speed = Math.hypot(car.vx, car.vz);
  car.wheelSpin += (car.forwardSpeed / 0.38) * dt;

  car.prevBrakeDrift = input.brakeDrift;
  car.prevUsePowerUp = input.usePowerUp;
}

function resolveSingleStaticCollider(
  car: SimCarState,
  col: ColliderDef,
  carRadius: number,
  carMinY: number,
  carMaxY: number,
  events: SimEvent[]
): void {
  if (col.minY !== undefined && carMaxY < col.minY) return;
  if (col.maxY !== undefined && carMinY > col.maxY) return;

  if (col.kind === "circle") {
    const dx = car.x - col.x;
    const dz = car.z - col.z;
    const minDist = carRadius + col.radius;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist && distSq > 1e-6) {
      const dist = Math.sqrt(distSq);
      const nx = dx / dist;
      const nz = dz / dist;
      const overlap = minDist - dist;
      car.x += nx * overlap;
      car.z += nz * overlap;
      const vn = car.vx * nx + car.vz * nz;
      if (vn < 0) {
        const bounce = 1.45;
        car.vx -= bounce * vn * nx;
        car.vz -= bounce * vn * nz;
        car.vx *= 0.84;
        car.vz *= 0.84;
        if (Math.abs(vn) > 3.0) {
          events.push({ type: "wall_bump", carId: car.id, intensity: clamp(Math.abs(vn) / 22, 0.2, 1) });
        }
      }
    }
  } else if (col.kind === "segment") {
    const abx = col.x2 - col.x1;
    const abz = col.z2 - col.z1;
    const abLenSq = abx * abx + abz * abz || 1;
    const t = clamp(((car.x - col.x1) * abx + (car.z - col.z1) * abz) / abLenSq, 0, 1);
    const px = col.x1 + abx * t;
    const pz = col.z1 + abz * t;
    const dx = car.x - px;
    const dz = car.z - pz;
    const minDist = carRadius + col.thickness * 0.5;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist && distSq > 1e-6) {
      const dist = Math.sqrt(distSq);
      const nx = dx / dist;
      const nz = dz / dist;
      const overlap = minDist - dist;
      car.x += nx * overlap;
      car.z += nz * overlap;
      const vn = car.vx * nx + car.vz * nz;
      if (vn < 0) {
        const bounce = 1.38;
        car.vx -= bounce * vn * nx;
        car.vz -= bounce * vn * nz;
        car.vx *= 0.85;
        car.vz *= 0.85;
        if (Math.abs(vn) > 3.0) {
          events.push({ type: "wall_bump", carId: car.id, intensity: clamp(Math.abs(vn) / 22, 0.2, 1) });
        }
      }
    }
  }
}

function resolveStaticCollisions(
  car: SimCarState,
  colliders: ColliderDef[],
  carRadius: number,
  entityScale: number,
  events: SimEvent[],
  colliderGrid?: StaticColliderGrid
): void {
  const carMinY = car.y;
  const carMaxY = car.y + 1.55 * entityScale;

  if (colliderGrid) {
    colliderGrid.forEachNear(car.x, car.z, carRadius + 0.5, (col) => {
      resolveSingleStaticCollider(car, col, carRadius, carMinY, carMaxY, events);
    });
    return;
  }

  for (let i = 0; i < colliders.length; i++) {
    resolveSingleStaticCollider(car, colliders[i], carRadius, carMinY, carMaxY, events);
  }
}

export function resolveCarToCarCollisions(
  cars: SimCarState[],
  carRadius: number,
  events: SimEvent[]
): void {
  const minDist = carRadius * 2.0;
  const minDistSq = minDist * minDist;

  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      // Allow airborne cars (e.g. launched over your roof by the Aussie Thong!) to fly cleanly overhead
      if (Math.abs(a.y - b.y) > 1.25) continue;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDistSq && distSq > 1e-6) {
        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const nz = dz / dist;
        const overlap = (minDist - dist) * 0.5;
        a.x -= nx * overlap;
        a.z -= nz * overlap;
        b.x += nx * overlap;
        b.z += nz * overlap;

        const rvx = b.vx - a.vx;
        const rvz = b.vz - a.vz;
        const sepVel = rvx * nx + rvz * nz;
        if (sepVel < 0) {
          const impulse = -0.78 * sepVel;
          a.vx -= impulse * nx;
          a.vz -= impulse * nz;
          b.vx += impulse * nx;
          b.vz += impulse * nz;
          if (Math.abs(sepVel) > 2.5) {
            events.push({
              type: "car_bump",
              carA: a.id,
              carB: b.id,
              intensity: clamp(Math.abs(sepVel) / 18, 0.2, 1),
            });
          }
        }
      }
    }
  }
}
