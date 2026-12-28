import type { DriverInput, ProvingGroundQuery, SimCarState } from "./types";
import { getForwardVector, getRightVector } from "./vehiclePhysics";

/**
 * Lightweight AI pace driver for the 3 dummy test racers.
 * Keeps the pack competitive around the player so position badges (1st..4th),
 * the circuit minimap, and Mario Kart comeback power-ups are always lively to test.
 */
export function computeAiInput(
  car: SimCarState,
  player: SimCarState,
  world: ProvingGroundQuery,
  dt: number,
  enabled: boolean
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

  const waypoints = world.track.waypoints;
  const total = waypoints.length;
  const lookAhead = 3;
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
  const { fx, fz } = getForwardVector(car.yaw);
  const { rx, rz } = getRightVector(car.yaw);

  const forwardDot = toX * fx + toZ * fz;
  const rightDot = toX * rx + toZ * rz;
  const angleToTarget = Math.atan2(rightDot, Math.max(0.5, forwardDot));

  const steer = Math.max(-1, Math.min(1, angleToTarget * 2.1));

  // Gentle rubber-banding relative to player so the field stays exciting
  const progressDiff = car.raceProgress - player.raceProgress;
  let throttle = 0.88;
  if (progressDiff > 0.28) {
    throttle = 0.72; // Don't run away half a lap ahead during testing
  } else if (progressDiff < -0.22) {
    throttle = 1.0; // Catch back up so the player has cars to battle
  }

  // Occasionally drift wide sweeping turns
  const sharpTurn = Math.abs(angleToTarget) > 0.42 && car.forwardSpeed > 15;

  // Use held power-up after a short natural delay
  let usePowerUp = false;
  if (car.heldPowerUp && car.rouletteSec <= 0) {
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
