import * as THREE from "three";
import type { DemoCarArchetype, SimCarState } from "../sim/types";

/**
 * Simple, visually distinct low-poly flat-shaded placeholder car rigs
 * matching the `CarRig` contract in docs/agents/01-models.md so teammate
 * MX-5 / XV models drop straight in with zero rewiring.
 *
 * Conventions: +X right, +Y up, -Z forward, ground contact y = 0.
 */
export interface GameplayCarRig {
  archetype: DemoCarArchetype;
  root: THREE.Group;
  bodyGroup: THREE.Group;
  bodyMeshes: THREE.Mesh[];
  wheels: {
    fl: THREE.Group;
    fr: THREE.Group;
    rl: THREE.Group;
    rr: THREE.Group;
  };
  antennaPivot: THREE.Group;
  blobShadow: THREE.Mesh;
  shieldMesh: THREE.Mesh;
  flameGroup: THREE.Group;
  // Antenna damped spring state
  antennaVelX: number;
  antennaVelZ: number;
  antennaRotX: number;
  antennaRotZ: number;
  prevVx: number;
  prevVz: number;
}

const sharedTrimMat = new THREE.MeshStandardMaterial({
  color: "#2E3238",
  roughness: 0.85,
  metalness: 0.04,
  flatShading: true,
});

const sharedGlassMat = new THREE.MeshStandardMaterial({
  color: "#4A5D70",
  roughness: 0.28,
  metalness: 0.08,
  flatShading: true,
});

const sharedRimMat = new THREE.MeshStandardMaterial({
  color: "#C8D0D8",
  roughness: 0.5,
  metalness: 0.08,
  flatShading: true,
});

const sharedAntennaRodMat = new THREE.MeshStandardMaterial({
  color: "#22252A",
  roughness: 0.8,
  flatShading: true,
});

const sharedShadowMat = new THREE.MeshBasicMaterial({
  color: "#1B2418",
  transparent: true,
  opacity: 0.32,
  depthWrite: false,
});

const sharedShieldMat = new THREE.MeshStandardMaterial({
  color: "#22D3EE",
  emissive: "#0891B2",
  emissiveIntensity: 0.45,
  roughness: 0.25,
  transparent: true,
  opacity: 0.34,
  flatShading: true,
  depthWrite: false,
});

const sharedFlameOuterMat = new THREE.MeshBasicMaterial({
  color: "#FF5A26",
});

const sharedFlameInnerMat = new THREE.MeshBasicMaterial({
  color: "#FEF08A",
});

function createWheel(radius: number, width: number): THREE.Group {
  const pivot = new THREE.Group();
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 10);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, sharedTrimMat);
  tire.castShadow = true;
  pivot.add(tire);

  const rimGeo = new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width + 0.03, 6);
  rimGeo.rotateZ(Math.PI / 2);
  const rim = new THREE.Mesh(rimGeo, sharedRimMat);
  pivot.add(rim);

  return pivot;
}

export function createPlaceholderCarRig(
  archetype: DemoCarArchetype,
  bodyHex: string,
  accentHex: string,
  stripeHex: string
): GameplayCarRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: bodyHex,
    roughness: 0.52,
    metalness: 0.05,
    flatShading: true,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: stripeHex,
    roughness: 0.55,
    metalness: 0.04,
    flatShading: true,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 0.25,
    roughness: 0.4,
    flatShading: true,
  });

  const bodyMeshes: THREE.Mesh[] = [];
  const addBodyMesh = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.x = rx;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    bodyGroup.add(mesh);
    if (mat === bodyMat) bodyMeshes.push(mesh);
    return mesh;
  };

  let wheelRadius = 0.42;
  let wheelWidth = 0.34;
  let trackHalfW = 0.92;
  let frontZ = -1.28;
  let rearZ = 1.24;
  let antennaMount = new THREE.Vector3(0.45, 0.95, 1.45);
  let exhaustZ = 2.05;

  if (archetype === "wedge_gt") {
    // 1. TOP SPEED — Long, low-slung sleek red GT wedge with white racing stripe
    wheelRadius = 0.4;
    wheelWidth = 0.34;
    trackHalfW = 0.92;
    frontZ = -1.38;
    rearZ = 1.32;
    antennaMount.set(0.48, 0.88, 1.55);
    exhaustZ = 2.18;

    // Lower sleek chassis
    addBodyMesh(new THREE.BoxGeometry(1.76, 0.46, 4.15), bodyMat, 0, 0.56, 0);
    // Sloped nose hood
    addBodyMesh(new THREE.BoxGeometry(1.62, 0.24, 1.35), bodyMat, 0, 0.72, -1.32, 0.14);
    // Low fastback cabin
    addBodyMesh(new THREE.BoxGeometry(1.36, 0.42, 1.55), sharedGlassMat, 0, 0.96, 0.18);
    addBodyMesh(new THREE.BoxGeometry(1.24, 0.1, 1.0), bodyMat, 0, 1.19, 0.26);
    // Center white speed stripe
    addBodyMesh(new THREE.BoxGeometry(0.32, 0.04, 3.95), stripeMat, 0, 0.81, -0.02);
    // Rear ducktail lip
    addBodyMesh(new THREE.BoxGeometry(1.72, 0.16, 0.3), accentMat, 0, 0.86, 1.92, -0.2);
  } else if (archetype === "rally_box") {
    // 2. ACCELERATION — Chunky lifted orange rally box with roof rack & beefy tires
    wheelRadius = 0.48;
    wheelWidth = 0.42;
    trackHalfW = 0.96;
    frontZ = -1.22;
    rearZ = 1.22;
    antennaMount.set(-0.52, 1.54, 1.15);
    exhaustZ = 1.98;

    // Chunky lower body + dark cladding bumpers
    addBodyMesh(new THREE.BoxGeometry(1.86, 0.26, 3.82), sharedTrimMat, 0, 0.5, 0);
    addBodyMesh(new THREE.BoxGeometry(1.82, 0.56, 3.65), bodyMat, 0, 0.86, 0.04);
    // Upright boxy rally cabin
    addBodyMesh(new THREE.BoxGeometry(1.6, 0.54, 1.92), sharedGlassMat, 0, 1.32, 0.24);
    addBodyMesh(new THREE.BoxGeometry(1.64, 0.12, 1.96), bodyMat, 0, 1.6, 0.24);
    // Roof rails & front rally light bar
    addBodyMesh(new THREE.BoxGeometry(0.1, 0.12, 1.65), sharedTrimMat, -0.66, 1.7, 0.24);
    addBodyMesh(new THREE.BoxGeometry(0.1, 0.12, 1.65), sharedTrimMat, 0.66, 1.7, 0.24);
    addBodyMesh(new THREE.BoxGeometry(1.1, 0.16, 0.16), accentMat, 0, 0.94, -1.84);
  } else {
    // 3. HANDLING — Wide compact blue aero grip-kart with big splitter & high rear wing
    wheelRadius = 0.4;
    wheelWidth = 0.44;
    trackHalfW = 1.08;
    frontZ = -1.16;
    rearZ = 1.18;
    antennaMount.set(0.56, 0.82, 1.15);
    exhaustZ = 1.85;

    // Wide flat-floor sidepods
    addBodyMesh(new THREE.BoxGeometry(2.08, 0.34, 2.35), bodyMat, 0, 0.48, 0.05);
    // Narrow central nose & cockpit tub
    addBodyMesh(new THREE.BoxGeometry(1.12, 0.4, 3.45), bodyMat, 0, 0.56, -0.05);
    addBodyMesh(new THREE.BoxGeometry(0.96, 0.38, 1.18), sharedGlassMat, 0, 0.88, 0.12);
    // Yellow front aero splitter
    addBodyMesh(new THREE.BoxGeometry(2.16, 0.09, 0.46), stripeMat, 0, 0.32, -1.72);
    // High rear downforce wing (2 struts + wide wing plane)
    addBodyMesh(new THREE.BoxGeometry(0.1, 0.64, 0.26), sharedTrimMat, -0.62, 0.94, 1.54);
    addBodyMesh(new THREE.BoxGeometry(0.1, 0.64, 0.26), sharedTrimMat, 0.62, 0.94, 1.54);
    addBodyMesh(new THREE.BoxGeometry(2.14, 0.11, 0.52), stripeMat, 0, 1.28, 1.58, 0.16);
    addBodyMesh(new THREE.BoxGeometry(0.08, 0.32, 0.6), accentMat, -1.07, 1.28, 1.58);
    addBodyMesh(new THREE.BoxGeometry(0.08, 0.32, 0.6), accentMat, 1.07, 1.28, 1.58);
  }

  // Headlight markers on nose so facing direction is unmistakable
  const lightMat = new THREE.MeshBasicMaterial({ color: "#FEF9C3" });
  addBodyMesh(new THREE.BoxGeometry(0.32, 0.14, 0.08), lightMat, -0.54, 0.68, frontZ - 0.55);
  addBodyMesh(new THREE.BoxGeometry(0.32, 0.14, 0.08), lightMat, 0.54, 0.68, frontZ - 0.55);

  // Wheels (named pivots matching CarRig contract)
  const wheelFL = createWheel(wheelRadius, wheelWidth);
  wheelFL.name = "wheel_fl";
  wheelFL.position.set(-trackHalfW, wheelRadius, frontZ);

  const wheelFR = createWheel(wheelRadius, wheelWidth);
  wheelFR.name = "wheel_fr";
  wheelFR.position.set(trackHalfW, wheelRadius, frontZ);

  const wheelRL = createWheel(wheelRadius, wheelWidth);
  wheelRL.name = "wheel_rl";
  wheelRL.position.set(-trackHalfW, wheelRadius, rearZ);

  const wheelRR = createWheel(wheelRadius, wheelWidth);
  wheelRR.name = "wheel_rr";
  wheelRR.position.set(trackHalfW, wheelRadius, rearZ);

  root.add(wheelFL, wheelFR, wheelRL, wheelRR);

  // Flexible RC whip antenna with bright accent bobble tip
  const antennaPivot = new THREE.Group();
  antennaPivot.name = "antenna_pivot";
  antennaPivot.position.copy(antennaMount);

  const rodGeo = new THREE.CylinderGeometry(0.022, 0.036, 1.35, 5);
  rodGeo.translate(0, 0.675, 0);
  const rod = new THREE.Mesh(rodGeo, sharedAntennaRodMat);
  antennaPivot.add(rod);

  const tipGeo = new THREE.OctahedronGeometry(0.11, 0);
  const tip = new THREE.Mesh(tipGeo, accentMat);
  tip.position.set(0, 1.38, 0);
  antennaPivot.add(tip);

  bodyGroup.add(antennaPivot);

  // Grounded contact blob shadow
  const shadowGeo = new THREE.CircleGeometry(1.72, 14);
  shadowGeo.rotateX(-Math.PI / 2);
  shadowGeo.scale(0.84, 1, 1.35);
  const blobShadow = new THREE.Mesh(shadowGeo, sharedShadowMat);
  blobShadow.position.y = 0.04;
  root.add(blobShadow);

  // Poly Shield translucent low-poly bubble (hidden unless active)
  const shieldGeo = new THREE.IcosahedronGeometry(2.35, 1);
  const shieldMesh = new THREE.Mesh(shieldGeo, sharedShieldMat);
  shieldMesh.position.y = 0.95;
  shieldMesh.visible = false;
  root.add(shieldMesh);

  // Exhaust boost flames (twin cones behind tail)
  const flameGroup = new THREE.Group();
  flameGroup.position.set(0, 0.48, exhaustZ);
  for (const xOff of [-0.36, 0.36]) {
    const outerGeo = new THREE.ConeGeometry(0.24, 1.15, 6);
    outerGeo.rotateX(Math.PI / 2);
    outerGeo.translate(xOff, 0, 0.55);
    const outer = new THREE.Mesh(outerGeo, sharedFlameOuterMat);
    flameGroup.add(outer);

    const innerGeo = new THREE.ConeGeometry(0.13, 0.72, 6);
    innerGeo.rotateX(Math.PI / 2);
    innerGeo.translate(xOff, 0, 0.35);
    const inner = new THREE.Mesh(innerGeo, sharedFlameInnerMat);
    flameGroup.add(inner);
  }
  flameGroup.visible = false;
  bodyGroup.add(flameGroup);

  return {
    archetype,
    root,
    bodyGroup,
    bodyMeshes,
    wheels: { fl: wheelFL, fr: wheelFR, rl: wheelRL, rr: wheelRR },
    antennaPivot,
    blobShadow,
    shieldMesh,
    flameGroup,
    antennaVelX: 0,
    antennaVelZ: 0,
    antennaRotX: 0,
    antennaRotZ: 0,
    prevVx: 0,
    prevVz: 0,
  };
}

/** Sync 3D car rig transform, wheel spin/steer, body pitch/roll, springy antenna, shield & flames. */
export function updateCarRigVisuals(rig: GameplayCarRig, car: SimCarState, dt: number, timeSec: number): void {
  rig.root.position.set(car.x, car.y, car.z);
  rig.root.rotation.y = car.yaw + car.spinoutVisualYaw;

  // Keep blob shadow glued to ground even when hopping
  rig.blobShadow.position.y = -car.y + 0.04;
  const shadowScale = Math.max(0.55, 1.0 - car.y * 0.18);
  rig.blobShadow.scale.set(shadowScale, 1, shadowScale);

  // Wheel steering & rolling
  rig.wheels.fl.rotation.y = car.steerAngle;
  rig.wheels.fr.rotation.y = car.steerAngle;
  // Local forward = -Z, so forward wheel spin is negative rotation.x
  const spin = -car.wheelSpin;
  rig.wheels.fl.children.forEach((c) => (c.rotation.x = spin));
  rig.wheels.fr.children.forEach((c) => (c.rotation.x = spin));
  rig.wheels.rl.rotation.x = spin;
  rig.wheels.rr.rotation.x = spin;

  // Compute local acceleration for squat/dive & springy whip antenna wobble
  const axWorld = (car.vx - rig.prevVx) / Math.max(0.008, dt);
  const azWorld = (car.vz - rig.prevVz) / Math.max(0.008, dt);
  rig.prevVx = car.vx;
  rig.prevVz = car.vz;

  const fx = -Math.sin(car.yaw);
  const fz = -Math.cos(car.yaw);
  const rx = Math.cos(car.yaw);
  const rz = -Math.sin(car.yaw);
  const localFwdAccel = axWorld * fx + azWorld * fz;
  const localLatAccel = axWorld * rx + azWorld * rz;

  // Subtle arcade body roll & pitch (squat on accel, lean into corners/drifts)
  const targetPitch = Math.max(-0.08, Math.min(0.09, localFwdAccel * 0.0022));
  const targetRoll = Math.max(
    -0.14,
    Math.min(0.14, -car.lateralSpeed * 0.015 + car.steerAngle * 0.11)
  );
  // Subtle drift yaw slip visual offset so the car visibly angles into the slide!
  const targetDriftYaw = car.drifting ? -car.driftDir * 0.22 : 0;

  rig.bodyGroup.rotation.x += (targetPitch - rig.bodyGroup.rotation.x) * Math.min(1, dt * 11);
  rig.bodyGroup.rotation.z += (targetRoll - rig.bodyGroup.rotation.z) * Math.min(1, dt * 11);
  rig.bodyGroup.rotation.y += (targetDriftYaw - rig.bodyGroup.rotation.y) * Math.min(1, dt * 10);

  // Damped harmonic oscillator for the flexible RC whip antenna!
  const stiffness = 135;
  const damping = 7.5;
  const forceX = Math.max(-28, Math.min(28, localFwdAccel * 0.45));
  const forceZ = Math.max(-28, Math.min(28, localLatAccel * 0.55));
  rig.antennaVelX += (-stiffness * rig.antennaRotX - damping * rig.antennaVelX + forceX) * dt;
  rig.antennaVelZ += (-stiffness * rig.antennaRotZ - damping * rig.antennaVelZ + forceZ) * dt;
  rig.antennaRotX = Math.max(-0.55, Math.min(0.55, rig.antennaRotX + rig.antennaVelX * dt));
  rig.antennaRotZ = Math.max(-0.55, Math.min(0.55, rig.antennaRotZ + rig.antennaVelZ * dt));
  rig.antennaPivot.rotation.x = rig.antennaRotX;
  rig.antennaPivot.rotation.z = rig.antennaRotZ;

  // Poly Shield bubble
  const hasShield = car.activeBuffs.some((b) => b.id === "poly_shield");
  rig.shieldMesh.visible = hasShield;
  if (hasShield) {
    rig.shieldMesh.rotation.y = timeSec * 1.4;
    rig.shieldMesh.rotation.x = Math.sin(timeSec * 2.1) * 0.25;
    const pulse = 1.0 + Math.sin(timeSec * 8) * 0.03;
    rig.shieldMesh.scale.setScalar(pulse);
  }

  // Boost exhaust flames
  const boosting = car.boostSec > 0;
  rig.flameGroup.visible = boosting;
  if (boosting) {
    const flicker = 0.85 + Math.sin(timeSec * 42) * 0.28;
    const scaleZ = car.boostSource === "lipo_turbo" ? 1.45 * flicker : 1.0 * flicker;
    rig.flameGroup.scale.set(1.0, 1.0, scaleZ);
  }
}
