import { getTuningPreset } from "@dbr/shared";
import type { ColliderDef } from "@dbr/shared";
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

export function stepVehicle(
  car: SimCarState,
  input: DriverInput,
  dt: number,
  params: PhysicsParams,
  world: ProvingGroundQuery,
  events: SimEvent[]
): void {
  const preset = getTuningPreset(car.tuningId);
  const mult = preset.multipliers;
  const startVx = car.vx;
  const startVz = car.vz;

  // 1. Sample current ground surface, multi-level elevation & Handling-mitigated road grip
  const surface = world.getSurfaceAt(car.x, car.z, car.y);
  const groundY = world.getHeightAt(car.x, car.z, car.y);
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

  // 2. Tick active buffs & boost timers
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

  // 3. Handle spin-out stun state (from Safety Cone, Homing Duck, or Swooping Magpie)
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

  // 4. Compute local forward & lateral velocities
  const { fx, fz } = getForwardVector(car.yaw);
  const { rx, rz } = getRightVector(car.yaw);
  let vForward = car.vx * fx + car.vz * fz;
  let vLateral = car.vx * rx + car.vz * rz;

  const isBoosting = car.boostSec > 0;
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

  if (!spinningOut) {
    // 5. Mario Kart Hop + Drift-Boost logic on Spacebar (relative to actual terrain groundY!)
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
      } else {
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

    // 6. Longitudinal acceleration / braking / reverse + Vector Cornering Speed Scrub + Realistic Slope Physics
    const probeDist = 0.38;
    const hAhead = world.getHeightAt(car.x + fx * probeDist, car.z + fz * probeDist, car.y);
    const hBehind = world.getHeightAt(car.x - fx * probeDist, car.z - fz * probeDist, car.y);
    const rawGrade = isGrounded ? clamp((hAhead - hBehind) / (probeDist * 2), -0.58, 0.58) : 0;
    const targetPitch = Math.atan(rawGrade);
    car.groundPitch += (targetPitch - car.groundPitch) * Math.min(1, dt * 14);

    // Turning hard projects forward momentum against lateral tire slip (sin β = |vLat|/|v| + steer load).
    // 1/5 Handling scrubs ~23% speed at full lock; 5/5 Handling scrubs only ~5%; clean drifting cuts scrub in half!
    const slipSin = Math.abs(vLateral) / Math.max(3.5, Math.hypot(vForward, vLateral));
    const turnLoad = clamp(Math.abs(steerInput) * 0.75 + slipSin * 0.75, 0, 1);
    const maxScrubFrac = 0.23 - handlingNorm * 0.18;
    const driftRelief = car.drifting ? 0.5 : 1.0;
    const speedFactor = clamp(Math.abs(vForward) / (params.baseTopSpeed * 0.45), 0, 1);
    const scrubFrac = isBoosting ? 0 : maxScrubFrac * turnLoad * driftRelief * speedFactor;
    car.cornerScrub = clamp(scrubFrac / 0.16, 0, 1);
    // Downhill slopes (slides/ramps) allow thrilling extra downhill overspeed (+28% max)!
    const downhillBonus = rawGrade < -0.06 ? 1.0 + Math.min(0.28, -rawGrade * 0.65) : 1.0;
    const cornerSpeedCap = maxForwardSpeed * (1.0 - scrubFrac) * downhillBonus;

    const straightBraking = input.brakeDrift && !car.drifting;
    car.braking = straightBraking || (reverse > 0.05 && vForward > 0.8);
    car.reversing = reverse > 0.05 && vForward <= 0.8;

    if (straightBraking) {
      vForward = approach(vForward, 0, params.brakeDeceleration * dt);
    } else if (throttle > 0.01) {
      const targetSpeed = cornerSpeedCap * throttle;
      if (vForward < targetSpeed) {
        // Extra snappy low-end torque so cars feel like punchy RC racers
        const lowEndPunch = vForward < 8 ? 1.35 : 1.0;
        const boostAccel = isBoosting ? 1.75 : 1.0;
        vForward = Math.min(targetSpeed, vForward + accelRate * lowEndPunch * boostAccel * dt);
      } else {
        // Smoothly bleed excess speed (vector cornering scrub, entering grass/dirt/sand, or post-boost)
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

    // Realistic slope gravity along heading: fast downhill boost on slides, uphill momentum challenge on climbs!
    if (isGrounded && Math.abs(rawGrade) > 0.05) {
      if (rawGrade < 0) {
        // Downhill slide/ramp gravity boost
        vForward = Math.min(cornerSpeedCap, vForward + -rawGrade * params.gravity * 0.78 * dt);
      } else if (!isBoosting) {
        // Steep uphill climb resistance (car needs momentum or throttle punch!)
        vForward -= rawGrade * params.gravity * 0.44 * dt;
      }
    }

    // Energetic speed preservation while drifting (still respects halved drift scrub!)
    if (car.drifting && throttle > 0.1) {
      vForward = Math.max(vForward, cornerSpeedCap * 0.84);
    }

    // 7. Steering & Yaw Rate
    const speedNorm = clamp(Math.abs(vForward) / 9.0, 0, 1);
    const reverseSign = vForward >= -0.2 ? 1 : -1;
    // Slight high-speed steering softening for stability while keeping handling preset crisp
    const highSpeedStability = 1.0 - clamp((Math.abs(vForward) - 24) / 48, 0, 0.22);

    let yawRate = 0;
    if (car.drifting) {
      // Responsive drift arc: crisp inward bite with easy countersteer modulation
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
    // Visual wheel steering angle
    const targetWheelAngle = -steerInput * 0.48;
    car.steerAngle = approach(car.steerAngle, targetWheelAngle, dt * 8.0);

    // 8. Lateral grip & slip
    const baseGrip = params.lateralGrip * effectiveSurfaceGrip * mult.driftGrip;
    const lateralStiffness = car.drifting
      ? baseGrip * params.driftGripFactor
      : baseGrip * (isBoosting ? 1.15 : 1.0);

    // Kick the tail out gently on drift while keeping it super controllable
    if (car.drifting) {
      const targetSlide = -car.driftDir * clamp(vForward * 0.16, 1.4, 4.8);
      vLateral = approach(vLateral, targetSlide, dt * 8.0);
    }
    vLateral *= Math.exp(-lateralStiffness * dt);

    // Reconstruct world XZ velocity from updated heading
    const newFwd = getForwardVector(car.yaw);
    const newRight = getRightVector(car.yaw);
    car.vx = newFwd.fx * vForward + newRight.rx * vLateral;
    car.vz = newFwd.fz * vForward + newRight.rz * vLateral;

    // Effective grip reading (0..1) for the HUD Grip Gauge!
    const slipPenalty = clamp(Math.abs(vLateral) / 14, 0, 0.35);
    const driftPenalty = car.drifting ? 0.22 : 0;
    const boostGripBonus = isBoosting ? 0.08 : 0;
    car.effectiveGrip = clamp(effectiveSurfaceGrip - slipPenalty - driftPenalty + boostGripBonus, 0.1, 1.0);
  }

  // 9. Integrate XZ position first, then sample multi-level ground height & gravity
  car.x += car.vx * dt;
  car.z += car.vz * dt;

  const nextGroundY = world.getHeightAt(car.x, car.z, car.y);
  car.vy -= params.gravity * dt;
  car.y += car.vy * dt;
  // Hug downhill slides smoothly (within 0.16m drop), while steeper lips launch into a clean RC jump!
  if (car.y <= nextGroundY || (isGrounded && car.vy <= 0.1 && nextGroundY < car.y && car.y - nextGroundY <= 0.16)) {
    car.y = nextGroundY;
    car.vy = 0;
  }

  // 11. Elevation-aware 3D static collider resolution (minY/maxY lets cars drive ON decks & UNDER overhead rails!)
  resolveStaticCollisions(car, world.track.colliders, params.carRadius, params.entityScale, events);

  // 12. Update telemetry & fixed-step accelerations (jitter-free body pitch/roll & antenna!)
  const finalFwd = getForwardVector(car.yaw);
  const finalRight = getRightVector(car.yaw);
  const axWorld = (car.vx - startVx) / Math.max(0.001, dt);
  const azWorld = (car.vz - startVz) / Math.max(0.001, dt);
  car.accelFwd = axWorld * finalFwd.fx + azWorld * finalFwd.fz;
  car.accelLat = axWorld * finalRight.rx + azWorld * finalRight.rz;

  car.forwardSpeed = car.vx * finalFwd.fx + car.vz * finalFwd.fz;
  car.lateralSpeed = car.vx * finalRight.rx + car.vz * finalRight.rz;
  car.speed = Math.hypot(car.vx, car.vz);
  car.wheelSpin += (car.forwardSpeed / 0.38) * dt;

  car.prevBrakeDrift = input.brakeDrift;
  car.prevUsePowerUp = input.usePowerUp;
}

function resolveStaticCollisions(
  car: SimCarState,
  colliders: ColliderDef[],
  carRadius: number,
  entityScale: number,
  events: SimEvent[]
): void {
  const carMinY = car.y;
  const carMaxY = car.y + 1.55 * entityScale;
  for (const col of colliders) {
    if (col.minY !== undefined && carMaxY < col.minY) continue;
    if (col.maxY !== undefined && carMinY > col.maxY) continue;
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
