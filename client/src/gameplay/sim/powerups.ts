import { getPowerUpById } from "@dbr/shared";
import {
  DEMO_POWERUP_IDS,
  type DemoPowerUpId,
  type HazardIdCounter,
  type PhysicsParams,
  type ProvingGroundQuery,
  type SimCarState,
  type SimEvent,
  type SimHazard,
} from "./types";
import { getForwardVector, getRightVector } from "./vehiclePhysics";

/**
 * Classic Comeback Mix — 6 tiered Aussie power-ups scaled by race position:
 *  1. safety_cone      (Bunnings Snag)   — 1st / Front defensive onion-slip drop
 *  2. poly_shield      (Sunblock Shield) — Front / Mid 0.85s SPF spray wind-up -> hit absorber
 *  3. lipo_turbo       (Fizz Turbo)      — Mid / Back 0.85s lemonade pour wind-up -> jet boost
 *  4. aussie_thong     (Aussie Thong)    — Mid / Back giant double-plugger overhead slapper
 *  5. homing_duck      (Homing Magpie)   — Mid / Back low-flying homing magpie on car ahead
 *  6. swooping_magpie  (Magpie Swarm)    — Last-place flock of 6 magpies circling & dive-bombing 1st
 *
 * TODO(cleanup): Rename internal DemoPowerUpId keys across branches after merge.
 */

export const SUNBLOCK_WINDUP_SEC = 0.85;
export const FIZZ_WINDUP_SEC = 0.55;
export const FIZZ_TOSS_SEC = 0.24;
export const THONG_DURATION_SEC = 4.5;
export const THONG_MAX_PIN_SEC = 0.7;
export const ROLLING_SAUSAGE_TTL_SEC = 0.55;
export const GUM_STICK_RANGE_M = 30.0;
export const GUM_STICK_REL_SPEED = 32.0;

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
        aussie_thong: 0,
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
        lipo_turbo: 18,
        aussie_thong: 24,
        homing_duck: 24,
        swooping_magpie: 34,
      },
    };
  }
  // Middle of the pack (2nd..3rd in a 4-car race)
  return {
    tier: "mid",
    weights: {
      safety_cone: 12,
      poly_shield: 18,
      lipo_turbo: 26,
      aussie_thong: 22,
      homing_duck: 17,
      swooping_magpie: 5,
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
  params: PhysicsParams,
  events: SimEvent[]
): void {
  if (consumeShield(target)) {
    events.push({ type: "shield_block", carId: target.id, attackerPowerUp: source });
    return;
  }
  target.spinoutSec = Math.max(target.spinoutSec, durationSec);
  target.vy = Math.max(target.vy, 5.2 * Math.sqrt(params.entityScale));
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

const fallbackHazardIdCounter: HazardIdCounter = { next: 1 };

export function activatePowerUp(
  car: SimCarState,
  cars: SimCarState[],
  hazards: SimHazard[],
  params: PhysicsParams,
  world: ProvingGroundQuery,
  events: SimEvent[],
  idCounter: HazardIdCounter = fallbackHazardIdCounter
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
      // Drop Bunnings Snag behind bumper:
      // 1) Folded bread + caramelised brown onion strips that quickly flops FLAT (~0.35s) as the snag rolls out
      // 2) Rolling BBQ sausage picking a random angle anywhere in the 180° arc behind the deployer!
      const sc = params.entityScale;
      const dropX = car.x - fx * 3.1 * sc;
      const dropZ = car.z - fz * 3.1 * sc;
      const groundY = world.getHeightAt(dropX, dropZ, car.y);
      hazards.push({
        id: `hz_${idCounter.next++}`,
        powerUpId: "safety_cone",
        variant: "snag_bread",
        ownerId: car.id,
        targetId: null,
        x: dropX,
        y: groundY,
        z: dropZ,
        vx: 0,
        vy: 0,
        vz: 0,
        yaw: car.yaw,
        ageSec: 0,
        radius: 0.95 * sc, // Tightly matches the bread itself so outer scattered onions don't cause false slips
        ttlSec: def.durationSec > 0 ? def.durationSec : 20,
        armDelaySec: 0.35,
        phase: "travel",
        lockTimerSec: 0,
        warnedTarget: false,
        waypointIndex: car.waypointIndex,
      });

      // Random 180° semicircle behind the deployer (-90° left .. 0° straight back .. +90° right)
      const { rx, rz } = getRightVector(car.yaw);
      const backArcAngle = (Math.random() - 0.5) * Math.PI;
      const dirX = -fx * Math.cos(backArcAngle) + rx * Math.sin(backArcAngle);
      const dirZ = -fz * Math.cos(backArcAngle) + rz * Math.sin(backArcAngle);
      const dirLen = Math.hypot(dirX, dirZ) || 1;
      const rollSpeed = 6.5 * (params.baseTopSpeed / 31);
      const rvx = (dirX / dirLen) * rollSpeed;
      const rvz = (dirZ / dirLen) * rollSpeed;

      hazards.push({
        id: `hz_${idCounter.next++}`,
        powerUpId: "safety_cone",
        variant: "rolling_sausage",
        ownerId: car.id,
        targetId: null,
        x: dropX + (dirX / dirLen) * 0.45 * sc,
        y: groundY + 0.3 * sc,
        z: dropZ + (dirZ / dirLen) * 0.45 * sc,
        vx: rvx,
        vy: 1.6 * Math.sqrt(sc),
        vz: rvz,
        yaw: Math.atan2(-rvx, -rvz),
        rollAngle: 0,
        ageSec: 0,
        radius: 0.95 * sc,
        ttlSec: ROLLING_SAUSAGE_TTL_SEC,
        armDelaySec: 0.25,
        phase: "travel",
        lockTimerSec: 0,
        warnedTarget: false,
        waypointIndex: car.waypointIndex,
      });
      return true;
    }

    case "poly_shield": {
      // Wind-up spray animation plays first (0.85s); protection activates once spray completes!
      car.sunblockSprayAnimSec = SUNBLOCK_WINDUP_SEC;
      car.sunblockPending = true;
      return true;
    }

    case "lipo_turbo": {
      // Wind-up soda crack & pour plays first (0.85s); boost & rear jet start once pour finishes!
      car.sodaPourAnimSec = FIZZ_WINDUP_SEC;
      car.sodaTossAnimSec = 0;
      car.fizzTurboPending = true;
      return true;
    }

    case "aussie_thong": {
      const dur = def.durationSec > 0 ? def.durationSec : THONG_DURATION_SEC;
      car.thongActiveSec = dur;
      car.thongArmedForSlam = false;
      car.thongSwingPos = 0;
      car.thongSlamFired = false;
      car.thongForceRelease = false;
      car.thongScoopedVictimId = null;
      car.thongPinTimerSec = 0;
      car.thongHitCooldowns = {};
      const existing = car.activeBuffs.find((b) => b.id === "aussie_thong");
      if (existing) {
        existing.remainingSec = dur;
      } else {
        car.activeBuffs.push({ id: "aussie_thong", remainingSec: dur });
      }
      return true;
    }

    case "homing_duck": {
      // Thrown Gum Stick: shoots straight ahead with light magnetism & disappears 30m out!
      const sc = params.entityScale;
      const baseSpeed = Math.max(0, car.forwardSpeed);
      const launchSpeed = baseSpeed + GUM_STICK_REL_SPEED;
      const sx = car.x + fx * 2.4 * sc;
      const sz = car.z + fz * 2.4 * sc;
      const sy = world.getHeightAt(sx, sz, car.y) + 0.55 * sc;
      hazards.push({
        id: `hz_${idCounter.next++}`,
        powerUpId: "homing_duck",
        ownerId: car.id,
        targetId: null,
        x: sx,
        y: sy,
        z: sz,
        prevX: sx,
        prevY: sy,
        prevZ: sz,
        prevYaw: car.yaw,
        vx: fx * launchSpeed,
        vy: 0,
        vz: fz * launchSpeed,
        yaw: car.yaw,
        ageSec: 0,
        distanceTraveled: 0,
        maxRangeMeters: GUM_STICK_RANGE_M,
        throwBaseSpeed: baseSpeed,
        radius: 1.25 * sc,
        ttlSec: 3.0,
        armDelaySec: 0.05,
        phase: "travel",
        lockTimerSec: 0,
        warnedTarget: false,
        waypointIndex: car.waypointIndex,
      });
      return true;
    }

    case "swooping_magpie": {
      // High-flying Magpie Swarm hunting 1st place
      const leader = findLeaderTarget(car, cars);
      const cruiseSpeed = 60;
      hazards.push({
        id: `hz_${idCounter.next++}`,
        powerUpId: "swooping_magpie",
        ownerId: car.id,
        targetId: leader ? leader.id : null,
        x: car.x + fx * 3.0 * params.entityScale,
        y: car.y + 5.6,
        z: car.z + fz * 3.0 * params.entityScale,
        vx: fx * cruiseSpeed,
        vy: 0,
        vz: fz * cruiseSpeed,
        yaw: car.yaw,
        radius: 2.0 * params.entityScale,
        ttlSec: 17.0,
        armDelaySec: 0.25,
        phase: "travel",
        lockTimerSec: 0,
        warnedTarget: false,
        waypointIndex: car.waypointIndex,
      });
      return true;
    }
  }
}

/**
 * Steps delayed power-up wind-up animations (Sunblock Shield spray -> shield online,
 * Fizz Turbo soda pour -> boost online) and manual Aussie Thong melee control.
 */
export function stepDelayedActivationsAndMelee(
  cars: SimCarState[],
  useHeldByCar: ReadonlyMap<string, boolean>,
  dt: number,
  params: PhysicsParams,
  events: SimEvent[]
): void {
  for (const car of cars) {
    // 1. Sunblock Shield 0.85s spray wind-up -> activates protection when finished
    if (car.sunblockSprayAnimSec > 0) {
      car.sunblockSprayAnimSec = Math.max(0, car.sunblockSprayAnimSec - dt);
      if (car.sunblockSprayAnimSec === 0 && car.sunblockPending) {
        car.sunblockPending = false;
        const def = getPowerUpById("poly_shield");
        const dur = def.durationSec > 0 ? def.durationSec : 8;
        const existing = car.activeBuffs.find((b) => b.id === "poly_shield");
        if (existing) {
          existing.remainingSec = dur;
        } else {
          car.activeBuffs.push({ id: "poly_shield", remainingSec: dur });
        }
        events.push({ type: "shield_ready", carId: car.id });
      }
    }

    // 2. Fizz Turbo 0.85s soda crack & pour wind-up -> activates speed surge + toss-away
    if (car.sodaPourAnimSec > 0) {
      car.sodaPourAnimSec = Math.max(0, car.sodaPourAnimSec - dt);
      if (car.sodaPourAnimSec === 0 && car.fizzTurboPending) {
        car.fizzTurboPending = false;
        car.sodaTossAnimSec = FIZZ_TOSS_SEC;

        const def = getPowerUpById("lipo_turbo");
        const dur = def.durationSec > 0 ? def.durationSec : 1.75;
        car.boostSec = Math.max(car.boostSec, dur);
        car.boostMult = Math.max(car.boostMult, params.lipoBoostMult);
        car.boostSource = "lipo_turbo";

        const { fx, fz } = getForwardVector(car.yaw);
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
        events.push({ type: "fizz_boost_start", carId: car.id });
      }
    } else if (car.sodaTossAnimSec > 0) {
      car.sodaTossAnimSec = Math.max(0, car.sodaTossAnimSec - dt);
    }

    // 3. Manual Aussie Thong melee control (4.5s window):
    //    - Raised overhead while idle
    //    - Hold Enter to slam DOWN and pin/scoop an enemy car (up to 0.7s)
    //    - Release Enter (or hit 0.7s pin cap / timer end) to whip UP and fling them behind you!
    if (car.thongActiveSec > 0) {
      car.thongActiveSec = Math.max(0, car.thongActiveSec - dt);
      const enterHeld = useHeldByCar.get(car.id) ?? false;

      // Require releasing the initial activation Enter press before manual slamming begins
      if (!enterHeld) {
        car.thongArmedForSlam = true;
        car.thongForceRelease = false;
      }

      // Tick per-victim hit cooldowns
      for (const victimId of Object.keys(car.thongHitCooldowns)) {
        car.thongHitCooldowns[victimId] -= dt;
        if (car.thongHitCooldowns[victimId] <= 0) {
          delete car.thongHitCooldowns[victimId];
        }
      }

      const { fx, fz } = getForwardVector(car.yaw);
      const { rx, rz } = getRightVector(car.yaw);

      const wantsSlamDown = car.thongArmedForSlam && enterHeld && !car.thongForceRelease && car.thongActiveSec > 0;

      if (wantsSlamDown) {
        // Slam DOWN fast (~0.11s from 0 -> 1)
        car.thongSwingPos = Math.min(1, car.thongSwingPos + dt * 9.5);

        // Fire THWACK SFX & shockwave burst once as the thong smacks down
        if (car.thongSwingPos >= 0.85 && !car.thongSlamFired) {
          car.thongSlamFired = true;
          events.push({ type: "thong_slap", carId: car.id });
        }

        // Check for rival car in the strike zone while slamming/holding down
        const sc = params.entityScale;
        if (car.thongSwingPos >= 0.55 && !car.thongScoopedVictimId) {
          const strikeX = car.x + fx * 3.6 * sc;
          const strikeZ = car.z + fz * 3.6 * sc;
          const strikeRadius = 3.15 * sc;
          const maxDistSq = (strikeRadius + params.carRadius) ** 2;

          for (const victim of cars) {
            if (victim.id === car.id) continue;
            if (car.thongHitCooldowns[victim.id] > 0) continue;
            const dx = victim.x - strikeX;
            const dz = victim.z - strikeZ;
            if (dx * dx + dz * dz <= maxDistSq) {
              car.thongHitCooldowns[victim.id] = 1.05;
              if (consumeShield(victim)) {
                events.push({ type: "shield_block", carId: victim.id, attackerPowerUp: "aussie_thong" });
              } else {
                // Pin/scoop victim underneath the slammed thong!
                car.thongScoopedVictimId = victim.id;
                car.thongPinTimerSec = 0;
                victim.spinoutSec = Math.max(victim.spinoutSec, 1.4);
                victim.vx = car.vx * 0.8;
                victim.vz = car.vz * 0.8;
                events.push({ type: "spinout", carId: victim.id, source: "aussie_thong" });
              }
              break;
            }
          }
        }

        // Keep pinned victim squished right under the thong tip while Enter is held (up to 0.7s)
        if (car.thongScoopedVictimId) {
          car.thongPinTimerSec += dt;
          const scooped = cars.find((c) => c.id === car.thongScoopedVictimId);
          if (scooped) {
            const tipX = car.x + fx * 3.35 * sc;
            const tipZ = car.z + fz * 3.35 * sc;
            scooped.x += (tipX - scooped.x) * Math.min(1, dt * 18);
            scooped.z += (tipZ - scooped.z) * Math.min(1, dt * 18);
            scooped.y = Math.max(scooped.y, car.y + 0.25 * sc);
            scooped.vx = car.vx;
            scooped.vz = car.vz;
            scooped.spinoutSec = Math.max(scooped.spinoutSec, 0.9);
          }
          // Auto-release & fling if held past the 0.7s pin cap!
          if (car.thongPinTimerSec >= THONG_MAX_PIN_SEC) {
            car.thongForceRelease = true;
          }
        }
      } else {
        // Released Enter (or auto-released at 0.7s / timer end): whip thong back UP!
        car.thongSwingPos = Math.max(0, car.thongSwingPos - dt * 8.5);
        car.thongSlamFired = false;

        // If a rival was pinned under the thong, FLING them high over the roof & behind the player!
        if (car.thongScoopedVictimId) {
          const victim = cars.find((c) => c.id === car.thongScoopedVictimId);
          car.thongScoopedVictimId = null;
          car.thongPinTimerSec = 0;
          if (victim) {
            const lateralSign = Math.random() < 0.5 ? -1 : 1;
            const lateralKick = lateralSign * (2.6 + Math.random() * 1.4) * (params.baseTopSpeed / 31);
            // High arc clearing roof + strong backward launch
            victim.vy = 11.8 * Math.sqrt(params.entityScale);
            victim.y = Math.max(victim.y, car.y + 1.45 * params.entityScale);
            victim.vx = car.vx - fx * 22.0 * (params.baseTopSpeed / 31) + rx * lateralKick;
            victim.vz = car.vz - fz * 22.0 * (params.baseTopSpeed / 31) + rz * lateralKick;
            victim.spinoutSec = Math.max(victim.spinoutSec, 1.65);
            events.push({ type: "thong_hit", attackerId: car.id, targetId: victim.id });
          }
        }
      }

      // Clean up at end of 4.5s window (also fling any still-pinned victim cleanly with RC scaling!)
      if (car.thongActiveSec === 0) {
        if (car.thongScoopedVictimId) {
          const victim = cars.find((c) => c.id === car.thongScoopedVictimId);
          car.thongScoopedVictimId = null;
          if (victim) {
            const speedScale = params.baseTopSpeed / 31;
            const lateralSign = Math.random() < 0.5 ? -1 : 1;
            const lateralKick = lateralSign * (2.6 + Math.random() * 1.4) * speedScale;
            victim.vy = 11.8 * Math.sqrt(params.entityScale);
            victim.y = Math.max(victim.y, car.y + 1.45 * params.entityScale);
            victim.vx = car.vx - fx * 22.0 * speedScale + rx * lateralKick;
            victim.vz = car.vz - fz * 22.0 * speedScale + rz * lateralKick;
            victim.spinoutSec = Math.max(victim.spinoutSec, 1.65);
            events.push({ type: "thong_hit", attackerId: car.id, targetId: victim.id });
          }
        }
        car.thongArmedForSlam = false;
        car.thongSwingPos = 0;
        car.thongSlamFired = false;
        car.thongForceRelease = false;
        car.thongPinTimerSec = 0;
        car.thongHitCooldowns = {};
      }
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
    h.prevX = h.x;
    h.prevY = h.y;
    h.prevZ = h.z;
    h.prevYaw = h.yaw;
    h.prevRollAngle = h.rollAngle ?? 0;

    h.ttlSec -= dt;
    h.ageSec = (h.ageSec ?? 0) + dt;
    if (h.armDelaySec > 0) h.armDelaySec = Math.max(0, h.armDelaySec - dt);

    if (h.ttlSec <= 0) {
      hazards.splice(i, 1);
      continue;
    }

    if (h.powerUpId === "safety_cone") {
      if (h.variant === "rolling_sausage") {
        // Rolling BBQ sausage tumbling sideways/diagonally across the road before vanishing!
        const drag = Math.exp(-0.95 * dt);
        h.vx *= drag;
        h.vz *= drag;
        h.x += h.vx * dt;
        h.z += h.vz * dt;

        // Little bounce as it tumbles out of the bread onto the asphalt
        h.vy -= 22 * dt;
        h.y += h.vy * dt;
        const floorY = world.getHeightAt(h.x, h.z, h.y) + 0.24 * params.entityScale;
        if (h.y <= floorY) {
          h.y = floorY;
          h.vy = Math.abs(h.vy) > 1.2 ? -h.vy * 0.32 : 0;
        }
        const rollSpd = Math.hypot(h.vx, h.vz);
        h.rollAngle = (h.rollAngle ?? 0) + (rollSpd / Math.max(0.05, 0.24 * params.entityScale)) * dt;

        let hit = false;
        for (const car of cars) {
          if (h.armDelaySec > 0 && car.id === h.ownerId) continue;
          const dx = car.x - h.x;
          const dz = car.z - h.z;
          const r = params.carRadius + h.radius;
          if (dx * dx + dz * dz <= r * r && Math.abs(car.y - h.y) < 1.2 * params.entityScale) {
            applySpinoutOrBlock(car, "safety_cone", 1.25, params, events);
            hit = true;
            break;
          }
        }
        if (hit) {
          hazards.splice(i, 1);
        }
        continue;
      }

      // Stationary Bunnings bread + spilled caramelised onions trap
      let hit = false;
      for (const car of cars) {
        if (h.armDelaySec > 0 && car.id === h.ownerId) continue;
        const dx = car.x - h.x;
        const dz = car.z - h.z;
        const r = params.carRadius + h.radius;
        if (dx * dx + dz * dz <= r * r && Math.abs(car.y - h.y) < 1.2 * params.entityScale) {
          applySpinoutOrBlock(car, "safety_cone", 1.15, params, events);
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
      // Thrown Gum Stick: flies straight ahead with light magnetism toward rivals within 18m,
      // then disappears once it has traveled maxRange ahead relative to the car's throw speed!
      const speed = (h.throwBaseSpeed ?? 0) + GUM_STICK_REL_SPEED;
      const curLen = Math.hypot(h.vx, h.vz) || 1;
      const fwdX = h.vx / curLen;
      const fwdZ = h.vz / curLen;

      // Light magnetism toward the closest rival inside a forward cone within 18m
      let magnetTarget: SimCarState | null = null;
      let bestDist = 18.0;
      for (const c of cars) {
        if (c.id === h.ownerId) continue;
        const dx = c.x - h.x;
        const dz = c.z - h.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.1 && dist < bestDist) {
          const dot = (dx * fwdX + dz * fwdZ) / dist;
          if (dot > 0.45) {
            bestDist = dist;
            magnetTarget = c;
          }
        }
      }

      if (magnetTarget) {
        const dx = magnetTarget.x - h.x;
        const dz = magnetTarget.z - h.z;
        const dist = Math.hypot(dx, dz) || 1;
        const desiredVx = (dx / dist) * speed;
        const desiredVz = (dz / dist) * speed;
        // Subtle magnetism (3.8 vs heavy homing) so it gently curves onto nearby rivals ahead
        const steerAlpha = Math.min(1, dt * 3.8);
        h.vx += (desiredVx - h.vx) * steerAlpha;
        h.vz += (desiredVz - h.vz) * steerAlpha;
        const nSpd = Math.hypot(h.vx, h.vz) || 1;
        h.vx = (h.vx / nSpd) * speed;
        h.vz = (h.vz / nSpd) * speed;
      }

      h.x += h.vx * dt;
      h.z += h.vz * dt;
      h.yaw = Math.atan2(-h.vx, -h.vz);

      const maxRange = h.maxRangeMeters ?? GUM_STICK_RANGE_M;
      h.distanceTraveled = (h.distanceTraveled ?? 0) + GUM_STICK_REL_SPEED * dt;
      const progress = Math.min(1, h.distanceTraveled / maxRange);
      // Ground-relative natural arc across the throw scaled to RC entityScale
      const sc = params.entityScale;
      h.y = world.getHeightAt(h.x, h.z, h.y) + (0.55 + Math.sin(progress * Math.PI) * 0.45) * sc;

      // Hit check against rivals (elevation-aware)
      let hit = false;
      for (const car of cars) {
        if (car.id === h.ownerId && h.armDelaySec > 0) continue;
        const dx = car.x - h.x;
        const dz = car.z - h.z;
        const r = params.carRadius + h.radius;
        if (dx * dx + dz * dz <= r * r && Math.abs(car.y - h.y) < 1.6 * sc) {
          applySpinoutOrBlock(car, "homing_duck", 1.25, params, events);
          hit = true;
          break;
        }
      }
      if (hit || h.distanceTraveled >= maxRange) {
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
        // High-flying flock follows track waypoints swiftly until closing in on 1st place
        if (distToTarget < 28) {
          h.phase = "lock";
          h.lockTimerSec = 0;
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
          const baseY = Math.max(target.y, world.getHeightAt(h.x, h.z, h.y));
          h.y = baseY + 5.6 + Math.sin(h.ttlSec * 8) * 0.4;
          h.yaw = Math.atan2(-h.vx, -h.vz);
        }
      } else if (h.phase === "lock") {
        // Catch up right over the leader's roof and circle menacingly before dive-bombing together
        if (distToTarget > 5.5) {
          const chaseSpeed = 58;
          const nx = dxT / (distToTarget || 1);
          const nz = dzT / (distToTarget || 1);
          h.vx = nx * chaseSpeed;
          h.vz = nz * chaseSpeed;
          h.x += h.vx * dt;
          h.z += h.vz * dt;
          h.yaw = Math.atan2(-h.vx, -h.vz);
          h.y = target.y + 5.2 + Math.sin(h.ttlSec * 11) * 0.3;
        } else {
          // Hover directly over 1st place while the 6 magpies swirl in a tight ring
          h.x += (target.x - h.x) * Math.min(1, dt * 12);
          h.z += (target.z - h.z) * Math.min(1, dt * 12);
          h.y = target.y + 4.9 + Math.sin(h.ttlSec * 14) * 0.25;
          h.lockTimerSec += dt;
          if (h.lockTimerSec >= 1.05) {
            h.phase = "swoop";
          }
        }
      } else if (h.phase === "swoop") {
        // Dramatic combined dive-bomb straight down onto the leader (elevation-aware strike threshold!)
        h.x += (target.x - h.x) * Math.min(1, dt * 13);
        h.z += (target.z - h.z) * Math.min(1, dt * 13);
        h.y -= 15.0 * dt;
        h.yaw += dt * 11;
        if (h.y <= target.y + 0.65 * params.entityScale) {
          events.push({ type: "magpie_strike", targetId: target.id });
          applySpinoutOrBlock(target, "swooping_magpie", 1.65, params, events);
          hazards.splice(i, 1);
        }
      }
    }
  }
}
