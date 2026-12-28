import * as THREE from "three";
import type { SimCarState } from "../sim/types";

/**
 * Spring-damped behind-the-car 3D chase camera:
 *  - Tracks smoothly behind car's -Z forward axis
 *  - Subtle lateral drift swing so slides feel dramatic & readable
 *  - Dynamic FOV kick (62° -> 74°) during mini-turbos and LiPo Turbo boosts
 *  - Supports look-back (`C` key)
 */
export class ChaseCameraController {
  private currentPos = new THREE.Vector3();
  private currentLookAt = new THREE.Vector3();
  private smoothedYaw = 0;
  private initialized = false;

  reset(car: SimCarState): void {
    this.smoothedYaw = car.yaw;
    const fx = -Math.sin(car.yaw);
    const fz = -Math.cos(car.yaw);
    this.currentPos.set(car.x - fx * 10.5, car.y + 4.8, car.z - fz * 10.5);
    this.currentLookAt.set(car.x + fx * 6, car.y + 1.4, car.z + fz * 6);
    this.initialized = true;
  }

  update(camera: THREE.PerspectiveCamera, car: SimCarState, lookBack: boolean, dt: number): void {
    if (!this.initialized) {
      this.reset(car);
    }

    // Shortest-angle yaw follow so camera glides smoothly behind drifts
    let yawDiff = car.yaw - this.smoothedYaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    const yawFollowRate = car.drifting ? 5.2 : 8.5;
    this.smoothedYaw += yawDiff * Math.min(1, dt * yawFollowRate);

    const fx = -Math.sin(this.smoothedYaw);
    const fz = -Math.cos(this.smoothedYaw);
    const rx = Math.cos(this.smoothedYaw);
    const rz = -Math.sin(this.smoothedYaw);

    const dirSign = lookBack ? -1 : 1;
    const boostExtraDist = car.boostSec > 0 ? 1.25 : 0;
    const camDist = 10.2 + boostExtraDist;
    const camHeight = 4.6;
    const driftLateralOffset = car.drifting && !lookBack ? car.driftDir * 1.45 : 0;

    const targetPos = new THREE.Vector3(
      car.x - fx * camDist * dirSign + rx * driftLateralOffset,
      car.y + camHeight,
      car.z - fz * camDist * dirSign + rz * driftLateralOffset
    );

    const targetLook = new THREE.Vector3(
      car.x + fx * 7.5 * dirSign,
      car.y + 1.35,
      car.z + fz * 7.5 * dirSign
    );

    const posAlpha = Math.min(1, dt * 10.5);
    const lookAlpha = Math.min(1, dt * 14.0);
    this.currentPos.lerp(targetPos, posAlpha);
    this.currentLookAt.lerp(targetLook, lookAlpha);

    camera.position.copy(this.currentPos);
    camera.lookAt(this.currentLookAt);

    // FOV boost kick
    const targetFov = car.boostSec > 0 ? (car.boostSource === "lipo_turbo" ? 76 : 71) : 62;
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 7.5);
      camera.updateProjectionMatrix();
    }
  }
}
