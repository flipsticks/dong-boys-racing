import type {
  DynamicTrackHazardDef,
  TrackRampDef,
} from "@dbr/shared";
import type {
  PhysicsParams,
  ProvingGroundQuery,
  SimCarState,
  SimEvent,
} from "./types";

/**
 * Pure, deterministic, Node-safe track mechanics (ramps, boost strips, static &
 * dynamic environmental hazards). Uses `elapsedSec` only — ZERO `Math.random()`.
 */

export interface DynamicHazardPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  phase01: number;
  active: boolean;
  activeArcAngle?: number;
}

export interface RampSample {
  onRamp: boolean;
  ramp: TrackRampDef | null;
  y: number;
  progress: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function wrap01(v: number): number {
  const m = v % 1;
  return m < 0 ? m + 1 : m;
}

/**
 * Ping-pong position in [0, 1] with optional pause fraction at each endpoint.
 * Returns normalized position `u`, travel direction (`1` forward, `-1` backward), and whether moving.
 */
function evalPingPong(
  phase01: number,
  endPauseFrac = 0
): { u: number; dir: 1 | -1; moving: boolean } {
  const pause = clamp(endPauseFrac, 0, 0.45);
  const moveFrac = Math.max(0.05, 1 - pause);
  const isForward = phase01 < 0.5;
  const halfPhase = isForward ? phase01 * 2 : (phase01 - 0.5) * 2;
  if (halfPhase < pause) {
    return { u: isForward ? 0 : 1, dir: isForward ? 1 : -1, moving: false };
  }
  const t = clamp((halfPhase - pause) / moveFrac, 0, 1);
  return {
    u: isForward ? t : 1 - t,
    dir: isForward ? 1 : -1,
    moving: true,
  };
}

/**
 * Stateless, deterministic pose evaluation for all 6 dynamic environmental hazards.
 * Identical on server and client for any given `elapsedSec` and `followerIdx`.
 */
export function evalDynamicHazard(
  def: DynamicTrackHazardDef,
  elapsedSec: number,
  followerIdx = 0
): DynamicHazardPose {
  const period = Math.max(0.25, def.periodSec);
  const spacing = def.followerSpacingSec ?? 0.35;
  const t = elapsedSec + def.phaseOffsetSec - followerIdx * spacing;
  const phase01 = wrap01(t / period);

  const dx = def.x2 - def.x1;
  const dz = def.z2 - def.z1;
  const segLen = Math.hypot(dx, dz) || 1;
  const dirX = dx / segLen;
  const dirZ = dz / segLen;
  const fwdYaw = Math.atan2(-dirX, -dirZ);
  const revYaw = Math.atan2(dirX, dirZ);

  switch (def.kind) {
    case "duck_crossing": {
      const pp = evalPingPong(phase01, def.endPauseFrac ?? 0.12);
      const waddleY = pp.moving ? Math.abs(Math.sin(t * 9.5)) * 0.045 : 0;
      return {
        x: def.x1 + dx * pp.u,
        y: waddleY,
        z: def.z1 + dz * pp.u,
        yaw: pp.dir > 0 ? fwdYaw : revYaw,
        phase01,
        active: true,
      };
    }

    case "sprinkler_sweep": {
      const baseAngle = Math.atan2(dz, dx);
      const sweepOffset = Math.sin(phase01 * Math.PI * 2) * 0.75;
      const jetAngle = baseAngle + sweepOffset;
      const jetReach = segLen > 0.25 ? segLen : Math.max(1.5, def.radius * 2.5);
      const jx = Math.cos(jetAngle);
      const jz = Math.sin(jetAngle);
      const pauseFrac = clamp(def.endPauseFrac ?? 0, 0, 0.5);
      const active = pauseFrac <= 0 || phase01 < 1 - pauseFrac;
      return {
        x: def.x1 + jx * jetReach,
        y: 0.25,
        z: def.z1 + jz * jetReach,
        yaw: Math.atan2(-jx, -jz),
        phase01,
        active,
        activeArcAngle: sweepOffset,
      };
    }

    case "park_magpie": {
      const perchY = Math.max(4.5, def.height * 5.0);
      if (phase01 < 0.55) {
        // Perch phase (0..0.55)
        return {
          x: def.x1,
          y: perchY,
          z: def.z1,
          yaw: fwdYaw,
          phase01,
          active: false,
        };
      }
      if (phase01 < 0.72) {
        // Warning shadow descent (0.55..0.72)
        const u = (phase01 - 0.55) / 0.17;
        return {
          x: def.x1 + dx * (u * 0.2),
          y: perchY + (1.8 - perchY) * u,
          z: def.z1 + dz * (u * 0.2),
          yaw: fwdYaw,
          phase01,
          active: false,
        };
      }
      if (phase01 < 0.92) {
        // Low swoop strike zone across track (0.72..0.92)
        const s = (phase01 - 0.72) / 0.20;
        const dip = Math.sin(s * Math.PI);
        return {
          x: def.x1 + dx * (0.2 + s * 0.75),
          y: 0.22 + (1 - dip) * 0.55,
          z: def.z1 + dz * (0.2 + s * 0.75),
          yaw: fwdYaw,
          phase01,
          active: true,
        };
      }
      // Climb back up (0.92..1.0)
      const c = (phase01 - 0.92) / 0.08;
      return {
        x: def.x1 + dx * (0.95 + c * 0.05),
        y: 0.77 + (perchY - 0.77) * c,
        z: def.z1 + dz * (0.95 + c * 0.05),
        yaw: fwdYaw,
        phase01,
        active: false,
      };
    }

    case "bouncing_ball": {
      const pp = evalPingPong(phase01, def.endPauseFrac ?? 0);
      const bounceHeight = Math.max(0.85, def.height * 1.8);
      const y = Math.abs(Math.sin(phase01 * Math.PI * 4)) * bounceHeight;
      return {
        x: def.x1 + dx * pp.u,
        y,
        z: def.z1 + dz * pp.u,
        yaw: pp.dir > 0 ? fwdYaw : revYaw,
        phase01,
        active: true,
      };
    }

    case "espresso_cart": {
      const pp = evalPingPong(phase01, def.endPauseFrac ?? 0.14);
      return {
        x: def.x1 + dx * pp.u,
        y: 0,
        z: def.z1 + dz * pp.u,
        yaw: pp.dir > 0 ? fwdYaw : revYaw,
        phase01,
        active: true,
      };
    }

    case "street_sweeper": {
      const pp = evalPingPong(phase01, def.endPauseFrac ?? 0.08);
      return {
        x: def.x1 + dx * pp.u,
        y: 0,
        z: def.z1 + dz * pp.u,
        yaw: pp.dir > 0 ? fwdYaw : revYaw,
        phase01,
        active: true,
      };
    }
  }
}

/**
 * Samples smooth ramp elevation at `(x, z)` when inside a ramp footprint and
 * reachable from `currentY` (`rampY <= (currentY ?? Infinity) + 0.45`).
 */
export function sampleTrackRamp(
  x: number,
  z: number,
  currentY: number | undefined,
  ramps: readonly TrackRampDef[] | undefined,
  baseHeightFn: (x: number, z: number) => number
): RampSample {
  const baseY = baseHeightFn(x, z);
  if (!ramps || ramps.length === 0) {
    return { onRamp: false, ramp: null, y: baseY, progress: 0 };
  }

  const maxAllowedY = currentY !== undefined ? currentY + 0.45 : Infinity;
  let bestRamp: TrackRampDef | null = null;
  let bestY = baseY;
  let bestProgress = 0;

  for (let i = 0; i < ramps.length; i++) {
    const r = ramps[i];
    const dirLen = Math.hypot(r.dirX, r.dirZ) || 1;
    const ux = r.dirX / dirLen;
    const uz = r.dirZ / dirLen;
    const rx = -uz;
    const rz = ux;

    const dx = x - r.x;
    const dz = z - r.z;
    const along = dx * ux + dz * uz;
    const halfLen = r.length * 0.5;
    if (along < -halfLen || along > halfLen) continue;

    const across = dx * rx + dz * rz;
    const halfWid = r.width * 0.5;
    if (across < -halfWid || across > halfWid) continue;

    const progress = clamp((along + halfLen) / Math.max(0.01, r.length), 0, 1);

    let elevFrac: number;
    if (r.style === "tabletop") {
      // Smooth climb over first 38%, flat deck across top to far launch lip
      elevFrac = progress < 0.38 ? progress / 0.38 : 1.0;
    } else if (r.style === "curb_hop") {
      // Snappy curved kicker lip
      elevFrac = Math.pow(progress, 1.15);
    } else {
      // timber_kicker, roadworks_plate, brick_wedge: crisp steady ramp incline
      elevFrac = progress;
    }

    const rampY = baseY + r.height * elevFrac;
    if (rampY <= maxAllowedY && (!bestRamp || rampY > bestY)) {
      bestRamp = r;
      bestY = rampY;
      bestProgress = progress;
    }
  }

  if (bestRamp) {
    return { onRamp: true, ramp: bestRamp, y: bestY, progress: bestProgress };
  }
  return { onRamp: false, ramp: null, y: baseY, progress: 0 };
}

function consumePolyShield(car: SimCarState): boolean {
  const idx = car.activeBuffs.findIndex((b) => b.id === "poly_shield" && b.remainingSec > 0);
  if (idx >= 0) {
    car.activeBuffs.splice(idx, 1);
    return true;
  }
  return false;
}

/**
 * Evaluates boost strips, static hazards, and dynamic environmental hazards for one car.
 */
export function stepTrackMechanics(
  car: SimCarState,
  world: ProvingGroundQuery,
  params: PhysicsParams,
  elapsedSec: number,
  dt: number,
  events: SimEvent[]
): void {
  // Tick per-car cooldowns
  if (car.envHazardCooldownSec > 0) {
    car.envHazardCooldownSec = Math.max(0, car.envHazardCooldownSec - dt);
  }
  for (const padId of Object.keys(car.boostPadCooldowns)) {
    const rem = car.boostPadCooldowns[padId] - dt;
    if (rem <= 0) {
      delete car.boostPadCooldowns[padId];
    } else {
      car.boostPadCooldowns[padId] = rem;
    }
  }

  const track = world.track;
  const boostStrips = track.boostStrips;
  const staticHazards = track.staticHazards;
  const dynamicHazards = track.dynamicHazards;
  if (
    (!boostStrips || boostStrips.length === 0) &&
    (!staticHazards || staticHazards.length === 0) &&
    (!dynamicHazards || dynamicHazards.length === 0)
  ) {
    return;
  }

  const baseGroundY = world.getHeightAt(car.x, car.z, car.y);
  const rampSample =
    track.ramps && track.ramps.length > 0
      ? sampleTrackRamp(car.x, car.z, car.y, track.ramps, (sx, sz) => world.getHeightAt(sx, sz, car.y))
      : null;
  const groundY = rampSample && rampSample.onRamp ? rampSample.y : baseGroundY;
  const isGrounded = car.y <= groundY + 0.16;

  const fx = -Math.sin(car.yaw);
  const fz = -Math.cos(car.yaw);

  // 1. Boost Strips (grounded only, forward aligned, per-car cooldown)
  if (isGrounded && car.spinoutSec <= 0 && boostStrips && boostStrips.length > 0) {
    for (let i = 0; i < boostStrips.length; i++) {
      const strip = boostStrips[i];
      if ((car.boostPadCooldowns[strip.id] ?? 0) > 0) continue;

      const dirLen = Math.hypot(strip.dirX, strip.dirZ) || 1;
      const ux = strip.dirX / dirLen;
      const uz = strip.dirZ / dirLen;
      // Must be reasonably aligned with boost direction
      if (fx * ux + fz * uz < 0.25) continue;

      const rx = -uz;
      const rz = ux;
      const dx = car.x - strip.x;
      const dz = car.z - strip.z;
      const along = dx * ux + dz * uz;
      const across = dx * rx + dz * rz;
      if (
        Math.abs(along) <= strip.length * 0.5 + params.carRadius * 0.5 &&
        Math.abs(across) <= strip.width * 0.5 + params.carRadius * 0.5
      ) {
        car.boostPadCooldowns[strip.id] = strip.cooldownSec;
        if (strip.boostSec > car.boostSec || strip.boostMult > car.boostMult) {
          car.boostSec = Math.max(car.boostSec, strip.boostSec);
          car.boostMult = Math.max(car.boostMult, strip.boostMult);
          if (car.boostSource !== "lipo_turbo") {
            car.boostSource = "boost_pad";
          }
        }
        if (strip.velocityKick > 0) {
          car.vx += fx * strip.velocityKick;
          car.vz += fz * strip.velocityKick;
        }
        events.push({ type: "boost_pad", carId: car.id, padId: strip.id });
      }
    }
  }

  // 2. Static Track Hazards (puddle, drain_grate, rumble_strip)
  if (isGrounded && staticHazards && staticHazards.length > 0) {
    for (let i = 0; i < staticHazards.length; i++) {
      const sh = staticHazards[i];
      if (sh.cycleSec && sh.cycleSec > 0) {
        const p01 = wrap01((elapsedSec + (sh.phaseOffsetSec ?? 0)) / sh.cycleSec);
        if (p01 > (sh.activeFrac ?? 0.5)) continue;
      }

      const dirLen = Math.hypot(sh.dirX, sh.dirZ) || 1;
      const ux = sh.dirX / dirLen;
      const uz = sh.dirZ / dirLen;
      const rx = -uz;
      const rz = ux;
      const dx = car.x - sh.x;
      const dz = car.z - sh.z;
      const along = dx * ux + dz * uz;
      const across = dx * rx + dz * rz;

      if (
        Math.abs(along) <= sh.length * 0.5 + params.carRadius * 0.4 &&
        Math.abs(across) <= sh.width * 0.5 + params.carRadius * 0.4
      ) {
        if (car.boostSec <= 0 && sh.speedMult < 1) {
          const speed = Math.hypot(car.vx, car.vz);
          const targetCap = params.baseTopSpeed * sh.speedMult;
          if (speed > targetCap) {
            const damp = Math.exp(-4.8 * (1 - sh.speedMult) * dt);
            car.vx *= damp;
            car.vz *= damp;
          }
        }
        if (sh.gripMult < 1) {
          car.effectiveGrip = clamp(car.effectiveGrip * sh.gripMult, 0.1, 1.0);
        }
        if (sh.kind === "puddle" && sh.gripMult < 0.78) {
          car.hydroplaneSec = Math.max(car.hydroplaneSec, 0.35);
        } else if (sh.kind === "drain_grate" && sh.gripMult < 0.72) {
          car.hydroplaneSec = Math.max(car.hydroplaneSec, 0.2);
        }
      }
    }
  }

  // 3. Dynamic Environmental Hazards (respects Sunblock Shield & airborne jump clearance)
  if (car.envHazardCooldownSec <= 0 && dynamicHazards && dynamicHazards.length > 0) {
    const carAlt = car.y - baseGroundY;
    for (let i = 0; i < dynamicHazards.length; i++) {
      const dh = dynamicHazards[i];
      // Airborne jump clearance above hazard height
      if (car.y > baseGroundY + dh.height) continue;

      const count = 1 + Math.max(0, dh.followerCount ?? 0);
      const hitDist = dh.radius + params.carRadius;
      const hitDistSq = hitDist * hitDist;
      let struck = false;

      for (let f = 0; f < count; f++) {
        const pose = evalDynamicHazard(dh, elapsedSec, f);
        if (!pose.active) continue;

        // Vertical clearance if hazard (e.g., bouncing ball) is currently high above the car roof
        if (pose.y > carAlt + 1.35 * params.entityScale + dh.height * 0.5) continue;

        let closestX = pose.x;
        let closestZ = pose.z;
        let distSq: number;

        if (dh.kind === "sprinkler_sweep") {
          // Check distance to the sweeping water jet segment (x1,z1) -> (pose.x,pose.z)
          const abx = pose.x - dh.x1;
          const abz = pose.z - dh.z1;
          const abLenSq = abx * abx + abz * abz || 1;
          const t = clamp(((car.x - dh.x1) * abx + (car.z - dh.z1) * abz) / abLenSq, 0, 1);
          closestX = dh.x1 + abx * t;
          closestZ = dh.z1 + abz * t;
          const dx = car.x - closestX;
          const dz = car.z - closestZ;
          distSq = dx * dx + dz * dz;
        } else {
          const dx = car.x - pose.x;
          const dz = car.z - pose.z;
          distSq = dx * dx + dz * dz;
        }

        if (distSq <= hitDistSq) {
          car.envHazardCooldownSec = 0.9;
          if (consumePolyShield(car)) {
            events.push({
              type: "shield_block",
              carId: car.id,
              attackerPowerUp: dh.kind === "park_magpie" ? "swooping_magpie" : "safety_cone",
            });
          } else {
            if (dh.impact === "bump_slow") {
              const dx = car.x - closestX;
              const dz = car.z - closestZ;
              const d = Math.hypot(dx, dz) || 1;
              const push = Math.max(0, hitDist - d);
              car.x += (dx / d) * push;
              car.z += (dz / d) * push;
              car.vx = car.vx * 0.55 + (dx / d) * 2.2 * (params.baseTopSpeed / 31);
              car.vz = car.vz * 0.55 + (dz / d) * 2.2 * (params.baseTopSpeed / 31);
              car.vy = Math.max(car.vy, 1.4 * Math.sqrt(params.entityScale));
            } else if (dh.impact === "spinout_short") {
              car.spinoutSec = Math.max(car.spinoutSec, 0.85);
              car.vx *= 0.48;
              car.vz *= 0.48;
              car.vy = Math.max(car.vy, 3.2 * Math.sqrt(params.entityScale));
            } else if (dh.impact === "hydroplane") {
              car.hydroplaneSec = Math.max(car.hydroplaneSec, 0.7);
              car.vx *= 0.82;
              car.vz *= 0.82;
            }
            events.push({
              type: "env_hazard_hit",
              carId: car.id,
              hazardId: dh.id,
              kind: dh.kind,
              impact: dh.impact,
            });
          }
          struck = true;
          break;
        }
      }

      if (struck) break;
    }
  }
}
