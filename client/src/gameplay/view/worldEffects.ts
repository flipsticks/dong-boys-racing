import * as THREE from "three";
import {
  gumStick as createDetailedGumStick,
  magpie as createDetailedMagpie,
  rollingSnag as createDetailedRollingSnag,
  snagBread as createDetailedSnagBread,
} from "../../models/powerups";
import type { SimCarState, SimHazard } from "../sim/types";

/**
 * World visual managers for hazards, particles, and skidmarks:
 *  - HazardVisualManager: cached-template low-poly 3D hazard/projectile models
 *    (zero per-spawn BufferGeometry allocation & zero GPU buffer leaks!)
 *  - ParticlePool: single-draw-call InstancedMesh particle pool with dirty-upload
 *    skipping and full RC-scale + ground-elevation awareness
 *  - SkidmarkPool: single-draw-call InstancedMesh ring buffer for drift tire marks
 */

const reticleRedMat = new THREE.MeshBasicMaterial({
  color: "#EF4444",
  transparent: true,
  opacity: 0.72,
  side: THREE.DoubleSide,
});
reticleRedMat.userData.shared = true;

const reticleRingGeo = new THREE.RingGeometry(1.55, 2.2, 18);
reticleRingGeo.userData.shared = true;

const SWARM_BIRD_COUNT = 1;

// Lazy-cached shared hazard geometry templates (cloned via .clone(true) to share GPU buffers!)
let cachedRollingSnagTemplate: THREE.Group | null = null;
let cachedSnagBreadTemplate: THREE.Group | null = null;
let cachedGumStickTemplate: THREE.Group | null = null;
let cachedMagpieTemplate: THREE.Group | null = null;

function getRollingSnagTemplate(): THREE.Group {
  if (!cachedRollingSnagTemplate) cachedRollingSnagTemplate = createDetailedRollingSnag();
  return cachedRollingSnagTemplate;
}

function getSnagBreadTemplate(): THREE.Group {
  if (!cachedSnagBreadTemplate) cachedSnagBreadTemplate = createDetailedSnagBread();
  return cachedSnagBreadTemplate;
}

function getGumStickTemplate(): THREE.Group {
  if (!cachedGumStickTemplate) cachedGumStickTemplate = createDetailedGumStick();
  return cachedGumStickTemplate;
}

function getMagpieTemplate(): THREE.Group {
  if (!cachedMagpieTemplate) cachedMagpieTemplate = createDetailedMagpie(0.72);
  return cachedMagpieTemplate;
}

interface SwarmBirdRefs {
  bird: THREE.Object3D;
  wingL: THREE.Object3D | null;
  wingR: THREE.Object3D | null;
}

interface HazardChildRefs {
  rollBody?: THREE.Object3D | null;
  breadLeft?: THREE.Object3D | null;
  breadRight?: THREE.Object3D | null;
  gumStickSpin?: THREE.Object3D | null;
  flock?: THREE.Object3D | null;
  targetRing?: THREE.Object3D | null;
  birds?: SwarmBirdRefs[];
}

export class HazardVisualManager {
  readonly group = new THREE.Group();
  private meshes = new Map<string, THREE.Group>();
  private readonly activeIds = new Set<string>();
  private readonly scale: number;

  constructor(scale = 1.0) {
    this.scale = scale;
  }

  sync(hazards: SimHazard[], timeSec: number, alpha = 1): void {
    this.activeIds.clear();

    for (const h of hazards) {
      this.activeIds.add(h.id);
      let mesh = this.meshes.get(h.id);
      if (!mesh) {
        mesh = this.buildMeshFor(h);
        mesh.scale.setScalar(this.scale);
        this.meshes.set(h.id, mesh);
        this.group.add(mesh);
      }

      const px = h.prevX !== undefined ? h.prevX + (h.x - h.prevX) * alpha : h.x;
      const py = h.prevY !== undefined ? h.prevY + (h.y - h.prevY) * alpha : h.y;
      const pz = h.prevZ !== undefined ? h.prevZ + (h.z - h.prevZ) * alpha : h.z;
      let yawDiff = h.yaw - (h.prevYaw ?? h.yaw);
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      const rYaw = (h.prevYaw ?? h.yaw) + yawDiff * alpha;

      mesh.position.set(px, py, pz);
      mesh.rotation.y = rYaw;

      const refs = mesh.userData.refs as HazardChildRefs | undefined;

      if (h.powerUpId === "safety_cone" && h.variant === "rolling_sausage") {
        const rollBody = refs?.rollBody;
        if (rollBody) {
          const prevRoll = h.prevRollAngle ?? h.rollAngle ?? 0;
          const rRoll = prevRoll + ((h.rollAngle ?? 0) - prevRoll) * alpha;
          rollBody.rotation.x = -rRoll;
        }
        // Shrink smoothly right before disappearing at the end of its roll
        const fadeScale = h.ttlSec < 0.28 ? Math.max(0.05, h.ttlSec / 0.28) : 1.0;
        mesh.scale.setScalar(this.scale * fadeScale);
      } else if (h.powerUpId === "safety_cone" && h.variant === "snag_bread") {
        // Animate the V-folded bread flopping open FLAT (~0.35s) onto the asphalt with a soft settle!
        const age = h.ageSec ?? 0;
        const flopDur = 0.35;
        let foldAngle = 0;
        if (age < flopDur) {
          const t = age / flopDur;
          // Gravity-accelerated flop downward from 0.68 rad -> 0
          foldAngle = 0.68 * (1 - t * t);
        } else {
          // Tiny soft settle bounce after hitting flat
          const post = age - flopDur;
          foldAngle = post < 0.35 ? Math.abs(Math.sin(post * 18)) * 0.07 * Math.exp(-post * 8) : 0;
        }
        const leftWing = refs?.breadLeft;
        const rightWing = refs?.breadRight;
        if (leftWing) {
          leftWing.rotation.z = -foldAngle;
          leftWing.position.y = 0.04 + (foldAngle / 0.68) * 0.04;
        }
        if (rightWing) {
          rightWing.rotation.z = foldAngle;
          rightWing.position.y = 0.04 + (foldAngle / 0.68) * 0.04;
        }
      } else if (h.powerUpId === "homing_duck") {
        // Spinning thrown Gum Stick — shrinks cleanly right at the end of its range
        const spin = refs?.gumStickSpin;
        if (spin) {
          spin.rotation.y = timeSec * 20;
          spin.rotation.x = Math.sin(timeSec * 14) * 0.28;
        }
        const maxRange = h.maxRangeMeters ?? 30.0;
        const dist = h.distanceTraveled ?? 0;
        const remain = maxRange - dist;
        const fadeScale = remain < 3.0 ? Math.max(0.08, remain / 3.0) : 1.0;
        mesh.scale.setScalar(this.scale * fadeScale);
      } else if (h.powerUpId === "swooping_magpie") {
        const birds = refs?.birds;
        if (birds) {
          for (let i = 0; i < birds.length; i++) {
            const { bird, wingL, wingR } = birds[i];
            const phaseOff = i * 1.15;

            if (h.phase === "travel") {
              const rank = Math.ceil(i / 2);
              const side = i === 0 ? 0 : i % 2 === 1 ? -1 : 1;
              bird.position.set(
                side * (rank * 1.15) + Math.sin(timeSec * 6 + phaseOff) * 0.22,
                (i % 2 === 0 ? 0.25 : -0.2) + Math.cos(timeSec * 7 + phaseOff) * 0.22,
                rank * 1.15
              );
              bird.rotation.set(-0.12, 0, Math.sin(timeSec * 5 + phaseOff) * 0.14);
            } else if (h.phase === "lock") {
              const orbitAngle = timeSec * 5.6 + (i / SWARM_BIRD_COUNT) * Math.PI * 2;
              const radius = 2.35 + Math.sin(timeSec * 7 + phaseOff) * 0.28;
              bird.position.set(
                Math.cos(orbitAngle) * radius,
                Math.sin(timeSec * 9 + phaseOff) * 0.45,
                Math.sin(orbitAngle) * radius
              );
              bird.rotation.set(-0.22, -orbitAngle, 0.35);
            } else {
              const diveAngle = timeSec * 9.5 + (i / SWARM_BIRD_COUNT) * Math.PI * 2;
              const shrinkRadius = Math.max(0.45, (h.y / 5.0) * 1.85);
              bird.position.set(
                Math.cos(diveAngle) * shrinkRadius,
                (i % 3) * 0.32,
                Math.sin(diveAngle) * shrinkRadius
              );
              bird.rotation.set(-0.85, -diveAngle, 0.22);
            }

            const flapSpeed = h.phase === "swoop" ? 30 : 22;
            const flap = Math.sin(timeSec * flapSpeed + phaseOff) * 0.58;
            if (wingL) wingL.rotation.z = flap;
            if (wingR) wingR.rotation.z = -flap;
          }
        }

        const ring = refs?.targetRing;
        if (ring) {
          ring.position.y = -h.y + 0.09;
          const pulse = (h.phase === "swoop" ? 0.78 : 1.05) + Math.sin(timeSec * 20) * 0.16;
          ring.scale.setScalar(pulse);
        }
      }
    }

    for (const [id, mesh] of this.meshes.entries()) {
      if (!this.activeIds.has(id)) {
        this.group.remove(mesh);
        this.meshes.delete(id);
      }
    }
  }

  dispose(): void {
    for (const mesh of this.meshes.values()) {
      this.group.remove(mesh);
    }
    this.meshes.clear();
    this.activeIds.clear();
    this.group.removeFromParent();
  }

  private buildMeshFor(h: SimHazard): THREE.Group {
    switch (h.powerUpId) {
      case "safety_cone": {
        if (h.variant === "rolling_sausage") {
          const mesh = getRollingSnagTemplate().clone(true);
          mesh.userData.refs = {
            rollBody: mesh.getObjectByName("roll_body") ?? null,
          } satisfies HazardChildRefs;
          return mesh;
        }
        const mesh = getSnagBreadTemplate().clone(true);
        mesh.userData.refs = {
          breadLeft: mesh.getObjectByName("bread_left") ?? null,
          breadRight: mesh.getObjectByName("bread_right") ?? null,
        } satisfies HazardChildRefs;
        return mesh;
      }
      case "homing_duck": {
        const mesh = getGumStickTemplate().clone(true);
        mesh.userData.refs = {
          gumStickSpin: mesh.getObjectByName("gum_stick_spin") ?? null,
        } satisfies HazardChildRefs;
        return mesh;
      }
      case "swooping_magpie": {
        const root = new THREE.Group();
        const flock = new THREE.Group();
        flock.name = "swarm_flock";
        const birds: SwarmBirdRefs[] = [];
        for (let i = 0; i < SWARM_BIRD_COUNT; i++) {
          const bird = getMagpieTemplate().clone(true);
          bird.name = `swarm_bird_${i}`;
          flock.add(bird);
          birds.push({
            bird,
            wingL: bird.getObjectByName("wing_l") ?? null,
            wingR: bird.getObjectByName("wing_r") ?? null,
          });
        }
        root.add(flock);
        const ring = new THREE.Mesh(reticleRingGeo, reticleRedMat);
        ring.name = "target_ring";
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = -4.6;
        root.add(ring);
        root.userData.refs = {
          flock,
          targetRing: ring,
          birds,
        } satisfies HazardChildRefs;
        return root;
      }
      default: {
        const mesh = getSnagBreadTemplate().clone(true);
        mesh.userData.refs = {
          breadLeft: mesh.getObjectByName("bread_left") ?? null,
          breadRight: mesh.getObjectByName("bread_right") ?? null,
        } satisfies HazardChildRefs;
        return mesh;
      }
    }
  }
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  floorY: number;
  age: number;
  life: number;
  size: number;
  color: THREE.Color;
}

const MAX_PARTICLES = 260;

export class ParticlePool {
  readonly mesh: THREE.InstancedMesh;
  private particles: Particle[] = [];
  private cursor = 0;
  private activeCount = 0;
  private dummy = new THREE.Object3D();
  private readonly scale: number;

  constructor(scale = 1.0) {
    this.scale = scale;
    const geo = new THREE.OctahedronGeometry(0.28 * scale, 0);
    const mat = new THREE.MeshBasicMaterial({ color: "#FFFFFF" });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX_PARTICLES);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;

    const white = new THREE.Color("#FFFFFF");
    this.dummy.position.set(0, -100, 0);
    this.dummy.scale.setScalar(0.001);
    this.dummy.updateMatrix();
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        floorY: 0.08,
        age: 0,
        life: 0.5,
        size: 0.01,
        color: new THREE.Color("#FFFFFF"),
      });
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, white);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  spawn(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size: number,
    hex: string
  ): void {
    const p = this.particles[this.cursor];
    this.cursor = (this.cursor + 1) % MAX_PARTICLES;
    if (!p.active) this.activeCount++;
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.floorY = Math.min(0.08, y - 0.5);
    p.age = 0;
    p.life = life;
    p.size = size;
    p.color.set(hex);
  }

  emitForCar(car: SimCarState): void {
    const s = this.scale;
    const fx = -Math.sin(car.yaw);
    const fz = -Math.cos(car.yaw);
    const rx = Math.cos(car.yaw);
    const rz = -Math.sin(car.yaw);

    // 1. Sunscreen Can Spray Mist (orbiting 0.85s wind-up spray around the car!)
    if (car.sunblockSprayAnimSec > 0) {
      const progress = 1 - Math.min(1, car.sunblockSprayAnimSec / 0.85);
      const orbitAngle = progress * Math.PI * 2.6;
      const localCanX = Math.cos(orbitAngle) * 2.15 * s;
      const localCanZ = Math.sin(orbitAngle) * 2.15 * s;
      const worldCanX = car.x + rx * localCanX - fx * localCanZ;
      const worldCanZ = car.z + rz * localCanX - fz * localCanZ;
      const worldCanY = car.y + (1.45 + Math.sin(progress * Math.PI * 4) * 0.2) * s;

      // Shoot 3 misty SPF white/cream droplets inward toward the car each frame
      const toCarX = (car.x - worldCanX) * 2.6;
      const toCarZ = (car.z - worldCanZ) * 2.6;
      for (let i = 0; i < 3; i++) {
        const mistHex = i === 0 ? "#FFFFFF" : i === 1 ? "#FEF9C3" : "#E0F2FE";
        this.spawn(
          worldCanX + (Math.random() - 0.5) * 0.25 * s,
          worldCanY + (Math.random() - 0.5) * 0.2 * s,
          worldCanZ + (Math.random() - 0.5) * 0.25 * s,
          toCarX + car.vx * 0.55 + (Math.random() - 0.5) * 2.6 * s,
          (-0.8 + (Math.random() - 0.5) * 2.0) * s,
          toCarZ + car.vz * 0.55 + (Math.random() - 0.5) * 2.6 * s,
          0.34 + Math.random() * 0.14,
          0.95 + Math.random() * 0.35,
          mistHex
        );
      }
    }

    // 2. Solo-Style Lemonade Can Crack & Pour Splash off the roof (snappy 0.55s pour)
    if (car.sodaPourAnimSec > 0) {
      const elapsed = 0.55 - car.sodaPourAnimSec;
      if (elapsed >= 0.12) {
        for (let i = 0; i < 3; i++) {
          const splashHex = Math.random() < 0.55 ? "#FEF08A" : Math.random() < 0.7 ? "#FFFFFF" : "#FDE047";
          this.spawn(
            car.x + (Math.random() - 0.5) * 0.9 * s,
            car.y + (1.15 + Math.random() * 0.45) * s,
            car.z + (Math.random() - 0.5) * 0.9 * s,
            car.vx * 0.65 + (Math.random() - 0.5) * 4.2 * s,
            (2.2 + Math.random() * 2.2) * s,
            car.vz * 0.65 + (Math.random() - 0.5) * 4.2 * s,
            0.28 + Math.random() * 0.14,
            0.88,
            splashHex
          );
        }
      }
    }

    // 3b. Subtle corner-scrub tire dust puffs when low-Handling cars scrub speed hard in turns
    if (!car.drifting && car.cornerScrub > 0.35 && Math.random() < car.cornerScrub * 0.65) {
      const scrubHex =
        car.surface === "sand_playground"
          ? "#E6CCA0"
          : car.surface === "path_dirt"
          ? "#B88C5E"
          : car.surface === "grass"
          ? "#7AA346"
          : "#CBD5E1";
      const side = (car.steerAngle > 0 ? 0.85 : -0.85) * s;
      const sx = car.x - fx * 1.15 * s + rx * side;
      const sz = car.z - fz * 1.15 * s + rz * side;
      this.spawn(
        sx,
        car.y + 0.16 * s,
        sz,
        -fx * (1.8 + Math.random() * 1.5) * s + (Math.random() - 0.5) * 1.6 * s,
        (0.7 + Math.random() * 0.9) * s,
        -fz * (1.8 + Math.random() * 1.5) * s + (Math.random() - 0.5) * 1.6 * s,
        0.24 + Math.random() * 0.12,
        0.55 + car.cornerScrub * 0.35,
        scrubHex
      );
    }

    // 3. Drift sparks from rear wheels (Amber Tier 1 -> Cyan Tier 2)
    if (car.drifting) {
      const sparkHex =
        car.driftTier === 2 ? "#22D3EE" : car.driftTier === 1 ? "#F59E0B" : "#FDE68A";
      const count = car.driftTier > 0 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const side = (i % 2 === 0 ? -0.9 : 0.9) * s;
        const sx = car.x - fx * 1.35 * s + rx * side;
        const sz = car.z - fz * 1.35 * s + rz * side;
        this.spawn(
          sx,
          car.y + 0.22 * s,
          sz,
          -fx * (4 + Math.random() * 4) * s + (Math.random() - 0.5) * 3 * s,
          (1.6 + Math.random() * 2.0) * s,
          -fz * (4 + Math.random() * 4) * s + (Math.random() - 0.5) * 3 * s,
          0.22 + Math.random() * 0.12,
          car.driftTier === 2 ? 1.05 : 0.8,
          sparkHex
        );
      }
    }

    // 4. Boost stream: Solo-style fizzy lemonade & white foam bubbles for Fizz Turbo,
    //    or crisp orange sparks for drift mini-turbo (RC-scaled!)
    if (car.boostSec > 0) {
      const ex = car.x - fx * 2.15 * s;
      const ez = car.z - fz * 2.15 * s;
      const velScale = Math.max(0.45, s);
      if (car.boostSource === "lipo_turbo") {
        for (let i = 0; i < 3; i++) {
          const fizzHex =
            i === 0 ? "#FEF08A" : i === 1 ? "#FFFFFF" : "#FDE047";
          const spread = (Math.random() - 0.5) * 0.75 * s;
          this.spawn(
            ex + rx * spread,
            car.y + (0.48 + (Math.random() - 0.5) * 0.26) * s,
            ez + rz * spread,
            -fx * (11 + Math.random() * 5) * velScale + (Math.random() - 0.5) * 2.6 * velScale,
            (1.2 + Math.random() * 1.8) * velScale,
            -fz * (11 + Math.random() * 5) * velScale + (Math.random() - 0.5) * 2.6 * velScale,
            0.28 + Math.random() * 0.14,
            0.95 + Math.random() * 0.35,
            fizzHex
          );
        }
      } else {
        this.spawn(
          ex + (Math.random() - 0.5) * 0.55 * s,
          car.y + 0.45 * s,
          ez + (Math.random() - 0.5) * 0.55 * s,
          -fx * 7.5 * velScale + (Math.random() - 0.5) * 2 * velScale,
          (0.6 + Math.random() * 1.0) * velScale,
          -fz * 7.5 * velScale + (Math.random() - 0.5) * 2 * velScale,
          0.2,
          0.9,
          "#FF5A26"
        );
      }
    }

    // 5. Surface dust puffs on Dirt / Grass / Sand when grounded & moving (ground-elevation aware!)
    const carElev = car as SimCarState & { groundY?: number; airborne?: boolean };
    const isGrounded =
      carElev.airborne !== undefined
        ? !carElev.airborne
        : carElev.groundY !== undefined
        ? car.y - carElev.groundY < 0.25 * s + 0.08
        : Math.abs(car.vy) < 0.8;
    const minDustSpeed = 5 * Math.max(0.45, s);
    if (car.speed > minDustSpeed && isGrounded && car.roadGrip < 0.85 && Math.random() < 0.55) {
      const dustHex =
        car.surface === "sand_playground"
          ? "#E5D3B0"
          : car.surface === "grass"
          ? "#8CB354"
          : "#C8B393";
      const side = (Math.random() < 0.5 ? -0.85 : 0.85) * s;
      const velScale = Math.max(0.45, s);
      this.spawn(
        car.x - fx * 1.3 * s + rx * side,
        car.y + 0.18 * s,
        car.z - fz * 1.3 * s + rz * side,
        (Math.random() - 0.5) * 2.2 * velScale,
        (1.1 + Math.random() * 1.2) * velScale,
        (Math.random() - 0.5) * 2.2 * velScale,
        0.42,
        1.1,
        dustHex
      );
    }
  }

  /** Emits a frosty blue/white Esky ice-cube smash burst when grabbing a pickup! */
  emitEskySmashBurst(x: number, z: number, y = 0): void {
    const s = this.scale;
    const burstScale = Math.max(0.45, s);
    for (let i = 0; i < 14; i++) {
      const angle = (i / 14) * Math.PI * 2 + Math.random() * 0.25;
      const spd = (4.2 + Math.random() * 4.5) * burstScale;
      const hex = i % 3 === 0 ? "#7DD3FC" : i % 3 === 1 ? "#FFFFFF" : "#1D63B8";
      this.spawn(
        x + Math.cos(angle) * 0.35 * s,
        y + (0.95 + Math.random() * 0.4) * burstScale,
        z + Math.sin(angle) * 0.35 * s,
        Math.cos(angle) * spd,
        (3.2 + Math.random() * 2.8) * burstScale,
        Math.sin(angle) * spd,
        0.38 + Math.random() * 0.14,
        1.15,
        hex
      );
    }
  }

  /** Emits a shockwave burst of blue/yellow/white sparks when the Aussie Thong slaps down. */
  emitThongSlapBurst(car: SimCarState, bigHit = false): void {
    const s = this.scale;
    const velScale = Math.max(0.4, s);
    const fx = -Math.sin(car.yaw);
    const fz = -Math.cos(car.yaw);
    const cx = car.x + fx * 3.8 * s;
    const cz = car.z + fz * 3.8 * s;
    const count = bigHit ? 16 : 9;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.3;
      const spd = ((bigHit ? 7.5 : 4.8) + Math.random() * 3.5) * velScale;
      const hex = i % 3 === 0 ? "#0EA5E9" : i % 3 === 1 ? "#FACC15" : "#FFFFFF";
      this.spawn(
        cx + Math.cos(angle) * 0.4 * s,
        car.y + 0.35 * s,
        cz + Math.sin(angle) * 0.4 * s,
        Math.cos(angle) * spd + car.vx * 0.35,
        ((bigHit ? 4.2 : 2.4) + Math.random() * 2.2) * velScale,
        Math.sin(angle) * spd + car.vz * 0.35,
        bigHit ? 0.42 : 0.28,
        bigHit ? 1.35 : 0.95,
        hex
      );
    }
  }

  update(dt: number): void {
    if (this.activeCount === 0) return;

    const gravity = 4.5 * Math.max(0.45, this.scale);
    let dirty = false;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirty = true;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        this.activeCount = Math.max(0, this.activeCount - 1);
        this.dummy.position.set(0, -100, 0);
        this.dummy.scale.setScalar(0.001);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= gravity * dt;

      const t = 1 - p.age / p.life;
      this.dummy.position.set(p.x, Math.max(p.floorY, p.y), p.z);
      this.dummy.rotation.set(p.age * 6, p.age * 8, 0);
      this.dummy.scale.setScalar(Math.max(0.05, p.size * t));
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, p.color);
    }

    if (dirty) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) {
        this.mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}

const MAX_SKIDMARKS = 260;

/**
 * Single-draw-call InstancedMesh ring buffer for drift tire skidmarks & surface ruts.
 * Stamps twin rear-wheel marks color-coded by road surface (asphalt / dirt / grass / sand).
 */
export class SkidmarkPool {
  readonly mesh: THREE.InstancedMesh;
  private cursor = 0;
  private dummy = new THREE.Object3D();
  private tmpColor = new THREE.Color();
  private stampSkip = 0;
  private readonly scale: number;

  constructor(scale = 1.0) {
    this.scale = scale;
    const geo = new THREE.PlaneGeometry(0.42 * scale, 0.92 * scale);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: "#FFFFFF",
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX_SKIDMARKS);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.clear();
  }

  clear(): void {
    this.cursor = 0;
    this.dummy.position.set(0, -100, 0);
    this.dummy.scale.setScalar(0.001);
    this.dummy.updateMatrix();
    this.tmpColor.set("#1E242B");
    for (let i = 0; i < MAX_SKIDMARKS; i++) {
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, this.tmpColor);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  emitForCar(car: SimCarState): void {
    const s = this.scale;
    const carElev = car as SimCarState & { airborne?: boolean };
    if (carElev.airborne) return;
    if (!(car.drifting || car.spinoutSec > 0) || car.speed < 2.2) return;
    this.stampSkip++;
    if (this.stampSkip % 2 !== 0) return; // Stamp every 2nd physics tick (~30 Hz) for crisp continuous tracks

    const fx = -Math.sin(car.yaw);
    const fz = -Math.cos(car.yaw);
    const rx = Math.cos(car.yaw);
    const rz = -Math.sin(car.yaw);

    const hex =
      car.surface === "path_paved"
        ? "#1C2128"
        : car.surface === "boardwalk"
        ? "#4C3726"
        : car.surface === "path_dirt"
        ? "#7D6548"
        : car.surface === "sand_playground"
        ? "#A68F68"
        : "#5D7A36";
    this.tmpColor.set(hex);

    for (const side of [-0.88 * s, 0.88 * s]) {
      const idx = this.cursor;
      this.cursor = (this.cursor + 1) % MAX_SKIDMARKS;
      this.dummy.position.set(
        car.x - fx * 1.25 * s + rx * side,
        car.y + 0.068,
        car.z - fz * 1.25 * s + rz * side
      );
      this.dummy.rotation.set(0, car.yaw, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(idx, this.dummy.matrix);
      this.mesh.setColorAt(idx, this.tmpColor);
    }

    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
