import { getPowerUpById } from "@dbr/shared";
import {
  DEMO_POWERUP_IDS,
  type DemoPowerUpId,
  type PhysicsParams,
  type ProvingGroundQuery,
  type SimCarState,
  type SimEvent,
  type SimHazard,
} from "./types";
import { getForwardVector } from "./vehiclePhysics";

/**
 * Classic Comeback Mix — 5 tiered power-ups scaled by race position (Mario Kart style):
 *  1. safety_cone      (Trap)    — 1st / Front defensive drop
 *  2. poly_shield      (Defense) — Front / Mid hit absorber
 *  3. lipo_turbo       (Speed)   — Mid / Back burst + off-road drag immunity
 *  4. homing_duck      (Offense) — Mid / Back homing missile locking onto car ahead
 *  5. swooping_magpie  (Leader)  — Last-place Aussie blue-shell hunting 1st place
 */

export interface PlacementRollWeights {
  tier: "front" | "mid" | "back";
  weights: Record<DemoPowerUpId, number>;
}

export function getPlacementWeights(place: number, totalRacers: number): PlacementRollWeights {
  if (totalRacers <= 1 || place <= 1) {
    return {
      tier: "front",
      weights: {
        safety_cone: 48,
        poly_shield: 38,
        lipo_turbo: 14,
        homing_duck: 0,
        swooping_magpie: 0,
      },
    };
  }
  if (place >= totalRacers) {
    return {
      tier: "back",
      weights: {
        safety_cone: 0,
        poly_shield: 0,
        lipo_turbo: 24,
        homing_duck: 34,
        swooping_magpie: 42,
      },
    };
  }
  // Middle of the pack (2nd..3rd in a 4-car race)
  return {
    tier: "mid",
    weights: {
      safety_cone: 14,
      poly_shield: 22,
      lipo_turbo: 34,
      homing_duck: 24,
      swooping_magpie: 6,
    },
  };
}

export function rollDemoPowerUp(
  place: number,
  totalRacers: number,
  rng: () => number = Math.random
): DemoPowerUpId {
  const { weights } = getPlacementWeights(place, totalRacers);
  let total = 0;
  for (const id of DEMO_POWERUP_IDS) {
    total += weights[id];
  }
  let roll = rng() * total;
  for (const id of DEMO_POWERUP_IDS) {
    roll -= weights[id];
    if (roll <= 0) return id;
  }
  return "lipo_turbo";
}

export function hasActiveBuff(car: SimCarState, id: DemoPowerUpId): boolean {
  return car.activeBuffs.some((b) => b.id === id && b.remainingSec > 0);
}

function consumeShield(car: SimCarState): boolean {
  const idx = car.activeBuffs.findIndex((b) => b.id === "poly_shield" && b.remainingSec > 0);
  if (idx >= 0) {
    car.activeBuffs.splice(idx, 1);
    return true;
  }
  return false;
}

function applySpinoutOrBlock(
  target: SimCarState,
  source: DemoPowerUpId,
  durationSec: number,
  events: SimEvent[]
): void {
  if (consumeShield(target)) {
    events.push({ type: "shield_block", carId: target.id, attackerPowerUp: source });
    return;
  }
  target.spinoutSec = Math.max(target.spinoutSec, durationSec);
  target.vy = Math.max(target.vy, 5.2);
  target.vx *= 0.45;
  target.vz *= 0.45;
  events.push({ type: "spinout", carId: target.id, source });
}

function findNextCarAhead(shooter: SimCarState, cars: SimCarState[]): SimCarState | null {
  const others = cars.filter((c) => c.id !== shooter.id);
  if (others.length === 0) return null;

  // Prefer the racer immediately ahead in standings (place === shooter.place - 1)
  const aheadByPlace = others
    .filter((c) => c.place < shooter.place)
    .sort((a, b) => b.place - a.place);
  if (aheadByPlace.length > 0) return aheadByPlace[0];

  // Fallback (e.g., if shooter is in 1st): nearest rival spatially
  let best: SimCarState = others[0];
  let bestDistSq = Infinity;
  for (const c of others) {
    const dSq = (c.x - shooter.x) ** 2 + (c.z - shooter.z) ** 2;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = c;
    }
  }
  return best;
}

function findLeaderTarget(shooter: SimCarState, cars: SimCarState[]): SimCarState | null {
  const others = cars.filter((c) => c.id !== shooter.id);
  if (others.length === 0) return null;
  others.sort((a, b) => a.place - b.place);
  return others[0];
}

let nextHazardId = 1;

export function activatePowerUp(
  car: SimCarState,
  cars: SimCarState[],
  hazards: SimHazard[],
  params: PhysicsParams,
  world: ProvingGroundQuery,
  events: SimEvent[]
): boolean {
  if (!car.heldPowerUp || car.rouletteSec > 0) return false;
  const powerUpId = car.heldPowerUp;
  const def = getPowerUpById(powerUpId);

  car.heldCharges = Math.max(0, car.heldCharges - 1);
  if (car.heldCharges === 0) {
    car.heldPowerUp = null;
  }

  events.push({ type: "powerup_use", carId: car.id, powerUpId });
  const { fx, fz } = getForwardVector(car.yaw);

  switch (powerUpId) {
    case "safety_cone": {
      // Drop behind bumper
      const dropX = car.x - fx * 3.1;
      const dropZ = car.z - fz * 3.1;
      hazards.push({
        id: `hz_${nextHazardId++}`,
        powerUpId: "safety_cone",
        ownerId: car.id,
        targetId: null,
        x: dropX,
        y: world.getHeightAt(dropX, dropZ),
        z: dropZ,
        vx: 0,
        vy: 0,
        vz: 0,
        yaw: car.yaw,
        radius: 1.25,
        ttlSec: def.durationSec > 0 ? def.durationSec : 20,
        armDelaySec: 0.35,
        phase: "travel",
        warnedTarget: false,
        waypointIndex: car.waypointIndex,
      });
      return true;
    }

    case "poly_shield": {
      const existing = car.activeBuffs.find((b) => b.id === "poly_shield");
      const dur = def.durationSec > 0 ? def.durationSec : 8;
      if (existing) {
        existing.remainingSec = dur;
      } else {
        car.activeBuffs.push({ id: "poly_shield", remainingSec: dur });
      }
      return true;
    }

    case "lipo_turbo": {
      const dur = def.durationSec > 0 ? def.durationSec : 1.7;
      car.boostSec = Math.max(car.boostSec, dur);
      car.boostMult = Math.max(car.boostMult, params.lipoBoostMult);
      car.boostSource = "lipo_turbo";
      // Instant surge forward
      const boostKick = params.baseTopSpeed * params.lipoBoostMult * 0.92;
      const curForward = car.vx * fx + car.vz * fz;
      if (curForward < boostKick) {
        const delta = boostKick - curForward;
        car.vx += fx * delta * 0.72;
        car.vz += fz * delta * 0.72;
      }
      const existing = car.activeBuffs.find((b) => b.id === "lipo_turbo");
      if (existing) {
        existing.remainingSec = dur;
      } else {
        car.activeBuffs.push({ id: "lipo_turbo", remainingSec: dur });
      }
      return true;
    }

    case "homing_duck": {
      const target = findNextCarAhead(car, cars);
      const launchSpeed = 45;
      hazards.push({
        id: `hz_${nextHazardId++}`,
        powerUpId: "homing_duck",
        ownerId: car.id,
        targetId: target ? target.id : null,
        x: car.x + fx * 3.0,
        y: 0.55,
        z: car.z + fz * 3.0,
        vx: fx * launchSpeed,
        vy: 0,
        vz: fz * launchSpeed,
        yaw: car.yaw,
        radius: 1.25,
        ttlSec: 9.0,
        armDelaySec: 0.12,
        phase: "travel",
        warnedTarget: false,
        waypointIndex: car.waypointIndex,
      });
      return true;
    }

    case "swooping_magpie": {
      const leader = findLeaderTarget(car, cars);
      const cruiseSpeed = 58;
      hazards.push({
        id: `hz_${nextHazardId++}`,
        powerUpId: "swooping_magpie",
        ownerId: car.id,
        targetId: leader ? leader.id : null,
        x: car.x + fx * 3.0,
        y: 4.8,
        z: car.z + fz * 3.0,
        vx: fx * cruiseSpeed,
        vy: 0,
        vz: fz * cruiseSpeed,
        yaw: car.yaw,
        radius: 1.8,
        ttlSec: 16.0,
        armDelaySec: 0.25,
        phase: "travel",
        warnedTarget: false,
        waypointIndex: car.waypointIndex,
      });
      return true;
    }
  }
}

export function stepHazards(
  hazards: SimHazard[],
  cars: SimCarState[],
  dt: number,
  params: PhysicsParams,
  world: ProvingGroundQuery,
  events: SimEvent[]
): void {
  const waypoints = world.track.waypoints;

  for (let i = hazards.length - 1; i >= 0; i--) {
    const h = hazards[i];
    h.ttlSec -= dt;
    if (h.armDelaySec > 0) h.armDelaySec = Math.max(0, h.armDelaySec - dt);

    if (h.ttlSec <= 0) {
      hazards.splice(i, 1);
      continue;
    }

    if (h.powerUpId === "safety_cone") {
      // Stationary dropped trap — check car collision
      let hit = false;
      for (const car of cars) {
        if (h.armDelaySec > 0 && car.id === h.ownerId) continue;
        const dx = car.x - h.x;
        const dz = car.z - h.z;
        const r = params.carRadius + h.radius;
        if (dx * dx + dz * dz <= r * r && car.y < 1.3) {
          applySpinoutOrBlock(car, "safety_cone", 1.15, events);
          hit = true;
          break;
        }
      }
      if (hit) {
        hazards.splice(i, 1);
      }
      continue;
    }

    if (h.powerUpId === "homing_duck") {
      const target = cars.find((c) => c.id === h.targetId) ?? null;
      const speed = 46;
      if (target) {
        const dx = target.x - h.x;
        const dz = target.z - h.z;
        const dist = Math.hypot(dx, dz) || 1;
        // Blend current heading smoothly toward target
        const desiredVx = (dx / dist) * speed;
        const desiredVz = (dz / dist) * speed;
        const steerAlpha = Math.min(1, dt * 6.5);
        h.vx += (desiredVx - h.vx) * steerAlpha;
        h.vz += (desiredVz - h.vz) * steerAlpha;
        const curSpd = Math.hypot(h.vx, h.vz) || 1;
        h.vx = (h.vx / curSpd) * speed;
        h.vz = (h.vz / curSpd) * speed;
      }
      h.x += h.vx * dt;
      h.z += h.vz * dt;
      h.yaw = Math.atan2(-h.vx, -h.vz);
      h.y = 0.55 + Math.sin(h.ttlSec * 14) * 0.14;

      // Hit check against any car (ignoring owner briefly)
      let hit = false;
      for (const car of cars) {
        if (car.id === h.ownerId && h.armDelaySec > 0) continue;
        const dx = car.x - h.x;
        const dz = car.z - h.z;
        const r = params.carRadius + h.radius;
        if (dx * dx + dz * dz <= r * r) {
          applySpinoutOrBlock(car, "homing_duck", 1.25, events);
          hit = true;
          break;
        }
      }
      if (hit) {
        hazards.splice(i, 1);
      }
      continue;
    }

    if (h.powerUpId === "swooping_magpie") {
      // Dynamically keep locking onto whoever is currently in 1st (excluding owner if possible)
      let target = cars.find((c) => c.id === h.targetId) ?? null;
      if (!target) {
        const leader = cars
          .filter((c) => c.id !== h.ownerId)
          .sort((a, b) => a.place - b.place)[0];
        target = leader ?? null;
        h.targetId = target ? target.id : null;
      }

      if (!target) {
        hazards.splice(i, 1);
        continue;
      }

      const dxT = target.x - h.x;
      const dzT = target.z - h.z;
      const distToTarget = Math.hypot(dxT, dzT);

      if (distToTarget < 42 && !h.warnedTarget) {
        h.warnedTarget = true;
        events.push({ type: "magpie_warning", targetId: target.id, attackerId: h.ownerId });
      }

      if (h.phase === "travel") {
        // Follow track waypoints swiftly until within 30m of target, then lock directly!
        if (distToTarget < 30) {
          h.phase = "lock";
        } else {
          const nextIdx = (h.waypointIndex + 2) % waypoints.length;
          const wp = waypoints[nextIdx];
          const dxW = wp.x - h.x;
          const dzW = wp.z - h.z;
          const distW = Math.hypot(dxW, dzW);
          if (distW < 10) {
            h.waypointIndex = (h.waypointIndex + 1) % waypoints.length;
          }
          const dirX = distW > 0.1 ? dxW / distW : dxT / (distToTarget || 1);
          const dirZ = distW > 0.1 ? dzW / distW : dzT / (distToTarget || 1);
          const cruiseSpeed = 62;
          h.vx = dirX * cruiseSpeed;
          h.vz = dirZ * cruiseSpeed;
          h.x += h.vx * dt;
          h.z += h.vz * dt;
          h.y = 4.6 + Math.sin(h.ttlSec * 9) * 0.45;
          h.yaw = Math.atan2(-h.vx, -h.vz);
        }
      } else if (h.phase === "lock") {
        // Race straight over the leader's roof and dive!
        const chaseSpeed = 54;
        const nx = dxT / (distToTarget || 1);
        const nz = dzT / (distToTarget || 1);
        h.vx = nx * chaseSpeed;
        h.vz = nz * chaseSpeed;
        h.x += h.vx * dt;
        h.z += h.vz * dt;
        h.yaw = Math.atan2(-h.vx, -h.vz);
        if (distToTarget < 9) {
          h.phase = "swoop";
        } else {
          h.y = 4.2 + Math.sin(h.ttlSec * 12) * 0.3;
        }
      } else if (h.phase === "swoop") {
        // Dramatic dive bomb straight down onto the leader!
        h.x += (target.x - h.x) * Math.min(1, dt * 11);
        h.z += (target.z - h.z) * Math.min(1, dt * 11);
        h.y -= 13.5 * dt;
        h.yaw += dt * 10;
        if (h.y <= 0.9) {
          events.push({ type: "magpie_strike", targetId: target.id });
          applySpinoutOrBlock(target, "swooping_magpie", 1.65, events);
          hazards.splice(i, 1);
        }
      }
    }
  }
}
