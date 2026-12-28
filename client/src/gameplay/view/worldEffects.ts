import * as THREE from "three";
import type { DemoPowerUpId, SimCarState, SimHazard } from "../sim/types";

/**
 * Low-poly 3D hazard/projectile models (Safety Cone, Homing Duck, Swooping Magpie)
 * plus a single-draw-call InstancedMesh particle pool for drift sparks, dust puffs, and boost embers.
 */

const coneOrangeMat = new THREE.MeshStandardMaterial({
  color: "#FF5A26",
  roughness: 0.65,
  flatShading: true,
});
const creamMat = new THREE.MeshStandardMaterial({
  color: "#F7F7F2",
  roughness: 0.7,
  flatShading: true,
});
const charcoalMat = new THREE.MeshStandardMaterial({
  color: "#2E3238",
  roughness: 0.85,
  flatShading: true,
});
const duckYellowMat = new THREE.MeshStandardMaterial({
  color: "#FACC15",
  roughness: 0.5,
  flatShading: true,
});
const magpieBlackMat = new THREE.MeshStandardMaterial({
  color: "#1E293B",
  roughness: 0.7,
  flatShading: true,
});
const reticleRedMat = new THREE.MeshBasicMaterial({
  color: "#EF4444",
  transparent: true,
  opacity: 0.68,
  side: THREE.DoubleSide,
});

function createSafetyConeMesh(): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.16, 1.25), charcoalMat);
  base.position.y = 0.08;
  base.castShadow = true;
  g.add(base);

  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.52, 1.45, 7), coneOrangeMat);
  cone.position.y = 0.86;
  cone.castShadow = true;
  g.add(cone);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 0.28, 7), creamMat);
  collar.position.y = 1.02;
  g.add(collar);
  return g;
}

function createHomingDuckMesh(): THREE.Group {
  const g = new THREE.Group();
  // Chunky low-poly rubber duck facing -Z
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.62, 1.25), duckYellowMat);
  body.position.set(0, 0.35, 0.05);
  body.castShadow = true;
  g.add(body);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.58, 0.68), duckYellowMat);
  head.position.set(0, 0.82, -0.35);
  head.castShadow = true;
  g.add(head);

  const beak = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.2, 0.4), coneOrangeMat);
  beak.position.set(0, 0.76, -0.82);
  g.add(beak);

  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.42, 5), duckYellowMat);
  tail.rotation.x = Math.PI * 0.32;
  tail.position.set(0, 0.62, 0.72);
  g.add(tail);

  return g;
}

function createSwoopingMagpieMesh(): THREE.Group {
  const g = new THREE.Group();
  // Iconic Aussie black-and-white magpie with flapping wings
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.55, 1.45), magpieBlackMat);
  body.castShadow = true;
  g.add(body);

  const whiteBack = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.16, 0.78), creamMat);
  whiteBack.position.set(0, 0.3, 0.1);
  g.add(whiteBack);

  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.55, 5), creamMat);
  beak.rotation.x = -Math.PI / 2;
  beak.position.set(0, 0.04, -0.95);
  g.add(beak);

  const leftWing = new THREE.Group();
  leftWing.name = "wing_l";
  leftWing.position.set(-0.35, 0.1, 0);
  const lwMesh = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 0.78), magpieBlackMat);
  lwMesh.position.set(-0.75, 0, 0);
  const lwStripe = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.14, 0.52), creamMat);
  lwStripe.position.set(-0.52, 0.02, 0);
  leftWing.add(lwMesh, lwStripe);
  g.add(leftWing);

  const rightWing = new THREE.Group();
  rightWing.name = "wing_r";
  rightWing.position.set(0.35, 0.1, 0);
  const rwMesh = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 0.78), magpieBlackMat);
  rwMesh.position.set(0.75, 0, 0);
  const rwStripe = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.14, 0.52), creamMat);
  rwStripe.position.set(0.52, 0.02, 0);
  rightWing.add(rwMesh, rwStripe);
  g.add(rightWing);

  // Target lock ring dropped onto the ground beneath the magpie
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.4, 2.0, 16), reticleRedMat);
  ring.name = "target_ring";
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = -3.8;
  g.add(ring);

  return g;
}

export class HazardVisualManager {
  readonly group = new THREE.Group();
  private meshes = new Map<string, THREE.Group>();

  sync(hazards: SimHazard[], timeSec: number): void {
    const activeIds = new Set<string>();

    for (const h of hazards) {
      activeIds.add(h.id);
      let mesh = this.meshes.get(h.id);
      if (!mesh) {
        mesh = this.buildMeshFor(h.powerUpId);
        this.meshes.set(h.id, mesh);
        this.group.add(mesh);
      }

      mesh.position.set(h.x, h.y, h.z);
      mesh.rotation.y = h.yaw;

      if (h.powerUpId === "swooping_magpie") {
        const flap = Math.sin(timeSec * 22) * 0.55;
        const wl = mesh.getObjectByName("wing_l");
        const wr = mesh.getObjectByName("wing_r");
        if (wl) wl.rotation.z = flap;
        if (wr) wr.rotation.z = -flap;
        const ring = mesh.getObjectByName("target_ring");
        if (ring) {
          ring.position.y = -h.y + 0.09;
          const pulse = 1.0 + Math.sin(timeSec * 18) * 0.15;
          ring.scale.setScalar(pulse);
        }
      }
    }

    for (const [id, mesh] of this.meshes.entries()) {
      if (!activeIds.has(id)) {
        this.group.remove(mesh);
        this.meshes.delete(id);
      }
    }
  }

  private buildMeshFor(id: DemoPowerUpId): THREE.Group {
    switch (id) {
      case "safety_cone":
        return createSafetyConeMesh();
      case "homing_duck":
        return createHomingDuckMesh();
      case "swooping_magpie":
        return createSwoopingMagpieMesh();
      default:
        return createSafetyConeMesh();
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
  age: number;
  life: number;
  size: number;
  color: THREE.Color;
}

const MAX_PARTICLES = 180;

export class ParticlePool {
  readonly mesh: THREE.InstancedMesh;
  private particles: Particle[] = [];
  private cursor = 0;
  private dummy = new THREE.Object3D();

  constructor() {
    const geo = new THREE.OctahedronGeometry(0.28, 0);
    const mat = new THREE.MeshBasicMaterial({ color: "#FFFFFF" });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX_PARTICLES);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 0.5,
        size: 0.01,
        color: new THREE.Color("#FFFFFF"),
      });
      this.dummy.position.set(0, -100, 0);
      this.dummy.scale.setScalar(0.001);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, new THREE.Color("#FFFFFF"));
    }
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
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.age = 0;
    p.life = life;
    p.size = size;
    p.color.set(hex);
  }

  emitForCar(car: SimCarState): void {
    const fx = -Math.sin(car.yaw);
    const fz = -Math.cos(car.yaw);
    const rx = Math.cos(car.yaw);
    const rz = -Math.sin(car.yaw);

    // Drift sparks from rear wheels (Amber Tier 1 -> Cyan Tier 2!)
    if (car.drifting && car.y < 0.2) {
      const sparkHex =
        car.driftTier === 2 ? "#22D3EE" : car.driftTier === 1 ? "#F59E0B" : "#FDE68A";
      const count = car.driftTier > 0 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const side = i % 2 === 0 ? -0.9 : 0.9;
        const sx = car.x - fx * 1.35 + rx * side;
        const sz = car.z - fz * 1.35 + rz * side;
        this.spawn(
          sx,
          0.25,
          sz,
          -fx * (4 + Math.random() * 4) + (Math.random() - 0.5) * 3,
          1.8 + Math.random() * 2.4,
          -fz * (4 + Math.random() * 4) + (Math.random() - 0.5) * 3,
          0.24 + Math.random() * 0.14,
          car.driftTier === 2 ? 1.15 : 0.85,
          sparkHex
        );
      }
    }

    // Boost flame embers
    if (car.boostSec > 0) {
      const ex = car.x - fx * 2.1;
      const ez = car.z - fz * 2.1;
      this.spawn(
        ex + (Math.random() - 0.5) * 0.6,
        0.45,
        ez + (Math.random() - 0.5) * 0.6,
        -fx * 8 + (Math.random() - 0.5) * 2,
        0.7 + Math.random() * 1.2,
        -fz * 8 + (Math.random() - 0.5) * 2,
        0.22,
        1.05,
        car.boostSource === "lipo_turbo" ? "#06B6D4" : "#FF5A26"
      );
    }

    // Surface dust puffs on Dirt / Grass / Sand when moving
    if (car.speed > 5 && car.y < 0.2 && car.roadGrip < 0.85 && Math.random() < 0.55) {
      const dustHex =
        car.surface === "sand_playground"
          ? "#E5D3B0"
          : car.surface === "grass"
          ? "#8CB354"
          : "#C8B393";
      const side = Math.random() < 0.5 ? -0.85 : 0.85;
      this.spawn(
        car.x - fx * 1.3 + rx * side,
        0.2,
        car.z - fz * 1.3 + rz * side,
        (Math.random() - 0.5) * 2.2,
        1.1 + Math.random() * 1.2,
        (Math.random() - 0.5) * 2.2,
        0.42,
        1.1,
        dustHex
      );
    }
  }

  update(dt: number): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        this.dummy.position.set(0, -100, 0);
        this.dummy.scale.setScalar(0.001);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= 4.5 * dt;

      const t = 1 - p.age / p.life;
      this.dummy.position.set(p.x, Math.max(0.08, p.y), p.z);
      this.dummy.rotation.set(p.age * 6, p.age * 8, 0);
      this.dummy.scale.setScalar(Math.max(0.05, p.size * t));
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, p.color);
    }

    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) {
      this.mesh.instanceColor.needsUpdate = true;
    }
  }
}
