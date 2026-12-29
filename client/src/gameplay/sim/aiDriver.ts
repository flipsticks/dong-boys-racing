import type { DriverInput, PhysicsParams, ProvingGroundQuery, SimCarState } from "./types";

/**
 * Lightweight AI pace driver for solo & LAN multiplayer bot racers.
 *  - Tracks median human `raceProgress` for fair multiplayer rubber-banding
 *  - Scales drift speed threshold and Aussie Thong melee range to `PhysicsParams`
 *  - Automatically recovers from wall-stuck states via brief reverse + countersteer
 */

const humanProgressScratch: number[] = [];

function computeReferenceProgress(
  referenceOrAllCars: SimCarState | readonly SimCarState[]
): number {
  if (!Array.isArray(referenceOrAllCars)) {
    return (referenceOrAllCars as SimCarState).raceProgress;
  }

  const cars = referenceOrAllCars as readonly SimCarState[];
  humanProgressScratch.length = 0;

  for (let i = 0; i < cars.length; i++) {
    const c = cars[i];
    if (!c.isBot) {
      humanProgressScratch.push(c.raceProgress);
    }
  }
  // Fallback if all cars are bots
  if (humanProgressScratch.length === 0) {
    for (let i = 0; i < cars.length; i++) {
      humanProgressScratch.push(cars[i].raceProgress);
    }
  }
  if (humanProgressScratch.length === 0) return 0;

  humanProgressScratch.sort((a, b) => a - b);
  const mid = humanProgressScratch.length >> 1;
  return humanProgressScratch.length % 2 === 1
    ? humanProgressScratch[mid]
    : (humanProgressScratch[mid - 1] + humanProgressScratch[mid]) * 0.5;
}

export function computeAiInput(
  car: SimCarState,
  referenceOrAllCars: SimCarState | readonly SimCarState[],
  world: ProvingGroundQuery,
  dt: number,
  enabled: boolean,
  params?: PhysicsParams
): DriverInput {
  if (!enabled) {
    return {
      steer: 0,
      throttle: 0,
      reverse: 0,
      brakeDrift: true,
      usePowerUp: false,
    };
  }

  const baseTopSpeed = params?.baseTopSpeed ?? 31;
  const entityScale = params?.entityScale ?? 1.0;

  const waypoints = world.track.waypoints;
  const total = waypoints.length;
  const lookAhead = Math.max(3, Math.round(total * 0.022));
  const targetIdx = (car.waypointIndex + lookAhead) % total;
  const nextIdx = (targetIdx + 1) % total;
  const wp = waypoints[targetIdx];
  const wpNext = waypoints[nextIdx];

  // Track right normal at waypoint so each AI follows its own lane offset
  const tdx = wpNext.x - wp.x;
  const tdz = wpNext.z - wp.z;
  const tLen = Math.hypot(tdx, tdz) || 1;
  const trackRx = -tdz / tLen;
  const trackRz = tdx / tLen;

  const aimX = wp.x + trackRx * car.aiLaneOffset;
  const aimZ = wp.z + trackRz * car.aiLaneOffset;

  const toX = aimX - car.x;
  const toZ = aimZ - car.z;
  const sinYaw = Math.sin(car.yaw);
  const cosYaw = Math.cos(car.yaw);
  const fx = -sinYaw;
  const fz = -cosYaw;
  const rx = cosYaw;
  const rz = -sinYaw;

  const forwardDot = toX * fx + toZ * fz;
  const rightDot = toX * rx + toZ * rz;
  const angleToTarget = Math.atan2(rightDot, Math.max(0.5, forwardDot));

  // Wall-stuck recovery: if wedged against a barrier for >1.4s, reverse + countersteer for 0.7s
  if (car.aiRecoverSec > 0) {
    car.aiRecoverSec = Math.max(0, car.aiRecoverSec - dt);
    return {
      steer: angleToTarget >= 0 ? -1 : 1,
      throttle: 0,
      reverse: 1,
      brakeDrift: false,
      usePowerUp: false,
    };
  }

  if (car.spinoutSec <= 0 && car.speed < baseTopSpeed * 0.09) {
    car.aiStuckSec += dt;
    if (car.aiStuckSec > 1.4) {
      car.aiRecoverSec = 0.7;
      car.aiStuckSec = 0;
      return {
        steer: angleToTarget >= 0 ? -1 : 1,
        throttle: 0,
        reverse: 1,
        brakeDrift: false,
        usePowerUp: false,
      };
    }
  } else if (car.speed > baseTopSpeed * 0.18) {
    car.aiStuckSec = Math.max(0, car.aiStuckSec - dt * 2);
  }

  const steer = Math.max(-1, Math.min(1, angleToTarget * 2.1));

  // Gentle rubber-banding relative to median human race progress
  const refProgress = computeReferenceProgress(referenceOrAllCars);
  const progressDiff = car.raceProgress - refProgress;
  let throttle = 0.88;
  if (progressDiff > 0.28) {
    throttle = 0.72;
  } else if (progressDiff < -0.22) {
    throttle = 1.0;
  }

  // Occasionally drift wide sweeping turns (scaled to params.baseTopSpeed)
  const sharpTurn = Math.abs(angleToTarget) > 0.42 && car.forwardSpeed > baseTopSpeed * 0.48;

  // Use held power-up after a short natural delay, or manually slam/release Aussie Thong!
  let usePowerUp = false;
  if (car.thongActiveSec > 0) {
    if (!car.thongArmedForSlam) {
      // Release once right after activation so manual slams arm cleanly
      usePowerUp = false;
    } else if (car.thongScoopedVictimId) {
      // Release quickly after pinning to fling victim behind!
      usePowerUp = car.thongPinTimerSec < 0.18;
    } else {
      // Slam down when close behind ANY rival ahead (scaled to entityScale!) or periodically
      const meleeRange = 7.0 * entityScale;
      let closeToRival = false;
      if (Array.isArray(referenceOrAllCars)) {
        const cars = referenceOrAllCars as readonly SimCarState[];
        for (let i = 0; i < cars.length; i++) {
          const rival = cars[i];
          if (rival.id === car.id) continue;
          const dxR = rival.x - car.x;
          const dzR = rival.z - car.z;
          const distR = Math.hypot(dxR, dzR);
          if (distR > 0.05 && distR < meleeRange) {
            const aheadDot = (dxR * fx + dzR * fz) / distR;
            if (aheadDot > 0.55) {
              closeToRival = true;
              break;
            }
          }
        }
      } else {
        const rival = referenceOrAllCars as SimCarState;
        const dxP = rival.x - car.x;
        const dzP = rival.z - car.z;
        const distP = Math.hypot(dxP, dzP);
        const aheadDot = distP > 0.05 ? (dxP * fx + dzP * fz) / distP : 0;
        closeToRival = distP < meleeRange && aheadDot > 0.55;
      }
      const periodicSlam = (car.thongActiveSec % 0.9) < 0.25;
      usePowerUp = closeToRival || periodicSlam;
    }
  } else if (car.heldPowerUp && car.rouletteSec <= 0) {
    car.aiUseCooldownSec -= dt;
    if (car.aiUseCooldownSec <= 0) {
      usePowerUp = true;
      car.aiUseCooldownSec = 2.0 + Math.random() * 2.5;
    }
  } else {
    car.aiUseCooldownSec = 1.8;
  }

  return {
    steer,
    throttle,
    reverse: 0,
    brakeDrift: sharpTurn,
    usePowerUp,
  };
}
