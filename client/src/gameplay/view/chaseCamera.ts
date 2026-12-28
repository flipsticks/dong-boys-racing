import * as THREE from "three";
import type { SimCarState } from "../sim/types";

/**
 * Framerate-independent, rubber-band-free behind-the-car 3D chase camera:
 *  - Anchors cleanly to the sub-step interpolated car position (zero 60/120 Hz judder!)
 *  - Exponentially smooths camera yaw, vertical hop damping, drift swing, and boost pullback
 *  - Zero per-frame Vector3 allocations (no GC spikes)
 *  - Supports look-back (`C` key)
 */

function expAlpha(rate: number, dt: number): number {
  return 1 - Math.exp(-rate * dt);
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export class ChaseCameraController {
  private readonly scale: number;
  private smoothedYaw = 0;
  private smoothedY = 0;
  private smoothedBoostDist = 0;
  private smoothedDriftLat = 0;
  private initialized = false;

  // Pre-allocated scratch vectors (zero per-frame GC allocations)
  private camPos = new THREE.Vector3();
  private lookAtPos = new THREE.Vector3();

  constructor(scale = 1.0) {
    this.scale = scale;
  }

  reset(car: SimCarState): void {
    this.smoothedYaw = car.yaw;
    this.smoothedY = car.y;
    this.smoothedBoostDist = 0;
    this.smoothedDriftLat = 0;
    this.initialized = true;
  }

  update(
    camera: THREE.PerspectiveCamera,
    car: SimCarState,
    lookBack: boolean,
    dt: number,
    alpha = 1
  ): void {
    if (!this.initialized) {
      this.reset(car);
    }

    // Sub-step interpolated car pose so camera & car move in lockstep at native display Hz!
    const rxCar = car.prevX + (car.x - car.prevX) * alpha;
    const ryCar = car.prevY + (car.y - car.prevY) * alpha;
    const rzCar = car.prevZ + (car.z - car.prevZ) * alpha;
    const rYaw = lerpAngle(car.prevYaw, car.yaw, alpha);

    // Shortest-angle exponential yaw follow
    let yawDiff = rYaw - this.smoothedYaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    const yawRate = car.drifting ? 6.2 : 10.5;
    this.smoothedYaw += yawDiff * expAlpha(yawRate, dt);

    // Gently damp vertical hop bounce so tiny drift hops don't jolt the whole horizon
    this.smoothedY += (ryCar - this.smoothedY) * expAlpha(9.5, dt);

    const s = this.scale;
    // Smoothly spring boost pull-back & drift lateral swing without lagging longitudinal car XZ!
    const targetBoostDist = car.boostSec > 0 ? 1.25 * s : 0;
    this.smoothedBoostDist += (targetBoostDist - this.smoothedBoostDist) * expAlpha(8.0, dt);

    const targetDriftLat = car.drifting && !lookBack ? car.driftDir * 1.15 * s : 0;
    this.smoothedDriftLat += (targetDriftLat - this.smoothedDriftLat) * expAlpha(7.5, dt);

    const fx = -Math.sin(this.smoothedYaw);
    const fz = -Math.cos(this.smoothedYaw);
    const rightX = Math.cos(this.smoothedYaw);
    const rightZ = -Math.sin(this.smoothedYaw);

    const dirSign = lookBack ? -1 : 1;
    const camDist = 10.2 * s + this.smoothedBoostDist;
    const camHeight = 4.6 * s;

    this.camPos.set(
      rxCar - fx * camDist * dirSign + rightX * this.smoothedDriftLat,
      this.smoothedY + camHeight,
      rzCar - fz * camDist * dirSign + rightZ * this.smoothedDriftLat
    );

    this.lookAtPos.set(
      rxCar + fx * 7.5 * s * dirSign,
      this.smoothedY + 1.35 * s,
      rzCar + fz * 7.5 * s * dirSign
    );

    camera.position.copy(this.camPos);
    camera.lookAt(this.lookAtPos);

    // Smooth exponential FOV boost kick
    const targetFov = car.boostSec > 0 ? (car.boostSource === "lipo_turbo" ? 75 : 70) : 62;
    if (Math.abs(camera.fov - targetFov) > 0.04) {
      camera.fov += (targetFov - camera.fov) * expAlpha(8.5, dt);
      camera.updateProjectionMatrix();
    }
  }
}
