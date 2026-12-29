import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { CarRig } from "../../models/cars/mx5";
import {
  fizzCan as createDetailedFizzCan,
  sunscreen as createDetailedSunscreenCan,
  thong as createDetailedThong,
} from "../../models/powerups";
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
  sunscreenCanGroup: THREE.Group;
  sunscreenMistCone: THREE.Mesh;
  sodaCanGroup: THREE.Group;
  sodaCanTiltPivot: THREE.Group;
  sodaCanTab: THREE.Mesh;
  sodaPourStream: THREE.Group;
  flameGroup: THREE.Group;
  fizzStreamGroup: THREE.Group;
  thongPivot: THREE.Group;
  /** Local-space anchor of the car's hinged petrol cap so Fizz Turbo pours straight into it! */
  fizzTargetPos?: THREE.Vector3;
  starTrekShieldGroup?: THREE.Group;
  starTrekShieldMat?: THREE.ShaderMaterial;
  /** Toggle between "startrek" (Option 1 body-hugging Fresnel skin) and "silhouette" (Option 2 outline glow only). */
  shieldStyle?: "startrek" | "silhouette" | "sphere";
  /** Pre-collected body/wheel meshes for sunscreen silhouette layer 29 (eliminates per-frame traverse). */
  shieldLayerMeshes: THREE.Object3D[];
  lastShieldLayerOn: boolean;
  carEffects?: CarRig["effects"];
  // Smoothed base body attitude & air-trick animation state
  bodyPitch?: number;
  bodyRoll?: number;
  bodyYaw?: number;
  airTrickMaxSec?: number;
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
  color: "#FFFDF5",
  emissive: "#FDE68A",
  emissiveIntensity: 0.32,
  roughness: 0.22,
  transparent: true,
  opacity: 0.36,
  flatShading: true,
  depthWrite: false,
});

const sharedFlameOuterMat = new THREE.MeshBasicMaterial({
  color: "#FF5A26",
});

const sharedFlameInnerMat = new THREE.MeshBasicMaterial({
  color: "#FEF08A",
});

const sharedFizzOuterMat = new THREE.MeshBasicMaterial({
  color: "#FEF08A",
  transparent: true,
  opacity: 0.78,
});

const sharedFizzCoreMat = new THREE.MeshBasicMaterial({
  color: "#FFFFFF",
  transparent: true,
  opacity: 0.9,
});

const sharedSprayMistMat = new THREE.MeshBasicMaterial({
  color: "#FFFFFF",
  transparent: true,
  opacity: 0.45,
  depthWrite: false,
  side: THREE.DoubleSide,
});

const sharedSodaYellowMat = new THREE.MeshStandardMaterial({
  color: "#FACC15",
  roughness: 0.32,
  metalness: 0.18,
  flatShading: true,
});

const sharedSodaStripeMat = new THREE.MeshStandardMaterial({
  color: "#166534",
  roughness: 0.4,
  metalness: 0.1,
  flatShading: true,
});

const sharedCanSilverMat = new THREE.MeshStandardMaterial({
  color: "#E2E8F0",
  roughness: 0.28,
  metalness: 0.45,
  flatShading: true,
});

const sharedSunscreenBodyMat = new THREE.MeshStandardMaterial({
  color: "#FDE047",
  roughness: 0.38,
  flatShading: true,
});

const sharedSunscreenBandMat = new THREE.MeshStandardMaterial({
  color: "#0284C7",
  roughness: 0.42,
  flatShading: true,
});

const sharedSunscreenCapMat = new THREE.MeshStandardMaterial({
  color: "#F8FAFC",
  roughness: 0.45,
  flatShading: true,
});

const sharedThongBlueMat = new THREE.MeshStandardMaterial({
  color: "#0EA5E9",
  roughness: 0.55,
  flatShading: true,
});

const sharedThongDarkBlueMat = new THREE.MeshStandardMaterial({
  color: "#0369A1",
  roughness: 0.65,
  flatShading: true,
});

const sharedThongWhiteMat = new THREE.MeshStandardMaterial({
  color: "#F8FAFC",
  roughness: 0.5,
  flatShading: true,
});

const sharedThongStrapMat = new THREE.MeshStandardMaterial({
  color: "#FACC15",
  roughness: 0.42,
  flatShading: true,
});

for (const sharedMat of [
  sharedTrimMat,
  sharedGlassMat,
  sharedRimMat,
  sharedAntennaRodMat,
  sharedShadowMat,
  sharedShieldMat,
  sharedFlameOuterMat,
  sharedFlameInnerMat,
  sharedFizzOuterMat,
  sharedFizzCoreMat,
  sharedSprayMistMat,
  sharedSodaYellowMat,
  sharedSodaStripeMat,
  sharedCanSilverMat,
  sharedSunscreenBodyMat,
  sharedSunscreenBandMat,
  sharedSunscreenCapMat,
  sharedThongBlueMat,
  sharedThongDarkBlueMat,
  sharedThongWhiteMat,
  sharedThongStrapMat,
]) {
  sharedMat.userData.shared = true;
}

/** Builds an oversized low-poly Classic Aussie Double-Plugger Thong extending toward -Z from its heel pivot. */
function createAussieThongMesh(): THREE.Group {
  const pivot = new THREE.Group();

  // Contoured flip-flop sole (heel near z=-0.65, narrow arch, wide rounded toe pad out at z=-2.45)
  const heelTop = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.14, 0.85), sharedThongBlueMat);
  heelTop.position.set(0, 0.09, -0.78);
  heelTop.castShadow = true;
  pivot.add(heelTop);

  const heelStripe = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.08, 0.87), sharedThongWhiteMat);
  heelStripe.position.set(0, 0.0, -0.78);
  pivot.add(heelStripe);

  const heelBot = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.1, 0.84), sharedThongDarkBlueMat);
  heelBot.position.set(0, -0.08, -0.78);
  pivot.add(heelBot);

  // Rounded heel back cap
  const heelCap = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.44, 0.3, 8), sharedThongBlueMat);
  heelCap.position.set(0, 0.01, -0.36);
  heelCap.castShadow = true;
  pivot.add(heelCap);

  // Midfoot / arch section
  const midTop = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.14, 0.85), sharedThongBlueMat);
  midTop.position.set(0, 0.09, -1.52);
  midTop.castShadow = true;
  pivot.add(midTop);

  const midStripe = new THREE.Mesh(new THREE.BoxGeometry(1.09, 0.08, 0.87), sharedThongWhiteMat);
  midStripe.position.set(0, 0.0, -1.52);
  pivot.add(midStripe);

  const midBot = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.1, 0.84), sharedThongDarkBlueMat);
  midBot.position.set(0, -0.08, -1.52);
  pivot.add(midBot);

  // Wide rounded toe pad
  const toePad = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.64, 0.15, 10), sharedThongBlueMat);
  toePad.position.set(0, 0.09, -2.18);
  toePad.scale.set(1.0, 1.0, 1.12);
  toePad.castShadow = true;
  pivot.add(toePad);

  const toeStripe = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.67, 0.08, 10), sharedThongWhiteMat);
  toeStripe.position.set(0, 0.0, -2.18);
  toeStripe.scale.set(1.0, 1.0, 1.12);
  pivot.add(toeStripe);

  const toeBot = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.62, 0.1, 10), sharedThongDarkBlueMat);
  toeBot.position.set(0, -0.08, -2.18);
  toeBot.scale.set(1.0, 1.0, 1.12);
  pivot.add(toeBot);

  // Classic Aussie yellow/gold Double-Plugger Y-strap on top of sole
  const toePost = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.36, 7), sharedThongStrapMat);
  toePost.position.set(-0.08, 0.28, -2.14);
  toePost.castShadow = true;
  pivot.add(toePost);

  const leftStrap = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.12, 1.08), sharedThongStrapMat);
  leftStrap.position.set(-0.34, 0.34, -1.68);
  leftStrap.rotation.set(-0.22, -0.44, 0.18);
  leftStrap.castShadow = true;
  pivot.add(leftStrap);

  const rightStrap = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.12, 1.12), sharedThongStrapMat);
  rightStrap.position.set(0.24, 0.34, -1.68);
  rightStrap.rotation.set(-0.22, 0.52, -0.18);
  rightStrap.castShadow = true;
  pivot.add(rightStrap);

  // Double-plugger side plugs anchoring strap into sole
  for (const [px, pz] of [
    [-0.5, -1.24],
    [0.48, -1.24],
  ] as Array<[number, number]>) {
    const plug = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.22, 6), sharedThongStrapMat);
    plug.position.set(px, 0.14, pz);
    pivot.add(plug);
  }

  return pivot;
}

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

  // Pre-collect car meshes eligible for sunscreen silhouette layer 29 before attaching transient power-ups
  const shieldLayerMeshes: THREE.Object3D[] = [];
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj !== blobShadow) {
      shieldLayerMeshes.push(obj);
    }
  });

  const attachments = createPowerUpAttachments(root, bodyGroup, frontZ, exhaustZ);

  return {
    archetype,
    root,
    bodyGroup,
    bodyMeshes,
    wheels: { fl: wheelFL, fr: wheelFR, rl: wheelRL, rr: wheelRR },
    antennaPivot,
    blobShadow,
    ...attachments,
    shieldLayerMeshes,
    lastShieldLayerOn: false,
    bodyPitch: 0,
    bodyRoll: 0,
    bodyYaw: 0,
    airTrickMaxSec: 0,
    antennaVelX: 0,
    antennaVelZ: 0,
    antennaRotX: 0,
    antennaRotZ: 0,
    prevVx: 0,
    prevVz: 0,
  };
}

interface PowerUpAttachments {
  shieldMesh: THREE.Mesh;
  sunscreenCanGroup: THREE.Group;
  sunscreenMistCone: THREE.Mesh;
  sodaCanGroup: THREE.Group;
  sodaCanTiltPivot: THREE.Group;
  sodaCanTab: THREE.Mesh;
  sodaPourStream: THREE.Group;
  flameGroup: THREE.Group;
  fizzStreamGroup: THREE.Group;
  thongPivot: THREE.Group;
}

function createPowerUpAttachments(
  root: THREE.Group,
  bodyGroup: THREE.Group,
  frontZ: number,
  exhaustZ: number,
  bodyHex?: string,
  useDetailedModels = false,
  fizzTargetPos?: THREE.Vector3
): PowerUpAttachments {
  // Sunblock Shield translucent pearlescent SPF shell (hidden unless active)
  const shieldGeo = new THREE.IcosahedronGeometry(2.35, 1);
  const shieldMesh = new THREE.Mesh(shieldGeo, sharedShieldMat);
  shieldMesh.position.y = 0.95;
  shieldMesh.visible = false;
  root.add(shieldMesh);

  // Animated orbiting SPF 50+ Aerosol Sunscreen Can (plays on Sunblock Shield activation)
  const sunscreenCanGroup = new THREE.Group();
  if (useDetailedModels) {
    sunscreenCanGroup.add(createDetailedSunscreenCan());
  } else {
    const canBody = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.84, 8), sharedSunscreenBodyMat);
    canBody.castShadow = true;
    sunscreenCanGroup.add(canBody);

    const canBand = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.26, 8), sharedSunscreenBandMat);
    canBand.position.y = 0.04;
    sunscreenCanGroup.add(canBand);

    const canShoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.24, 0.16, 8), sharedSunscreenCapMat);
    canShoulder.position.y = 0.5;
    sunscreenCanGroup.add(canShoulder);

    const canNozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.14, 7), sharedSunscreenCapMat);
    canNozzle.position.y = 0.64;
    sunscreenCanGroup.add(canNozzle);
  }

  // Translucent spray mist cone shooting out from the nozzle toward the car (-Z in can local space)
  const mistGeo = new THREE.ConeGeometry(0.55, 1.55, 7, 1, true);
  mistGeo.rotateX(Math.PI / 2);
  mistGeo.translate(0, 0.64, -0.85);
  const sunscreenMistCone = new THREE.Mesh(mistGeo, sharedSprayMistMat);
  sunscreenCanGroup.add(sunscreenMistCone);

  sunscreenCanGroup.visible = false;
  root.add(sunscreenCanGroup);

  // Animated Solo-style Yellow Lemonade Soda Can — Hero Waterfall Arc Pour
  const sodaCanGroup = new THREE.Group();
  sodaCanGroup.position.set(1.85, 2.75, 0.45);

  const sodaCanTiltPivot = new THREE.Group();
  let sodaCanTab: THREE.Mesh;
  if (useDetailedModels) {
    const can = createDetailedFizzCan();
    sodaCanTiltPivot.add(can);
    sodaCanTab = (can.getObjectByName("soda_tab") as THREE.Mesh) ?? new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 0.2), sharedCanSilverMat);
  } else {
    const sodaBody = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.98, 10), sharedSodaYellowMat);
    sodaBody.castShadow = true;
    sodaCanTiltPivot.add(sodaBody);

    const sodaBand = new THREE.Mesh(new THREE.CylinderGeometry(0.332, 0.332, 0.28, 10), sharedSodaStripeMat);
    sodaBand.position.y = 0.05;
    sodaCanTiltPivot.add(sodaBand);

    const sodaTopRim = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.32, 0.08, 10), sharedCanSilverMat);
    sodaTopRim.position.y = 0.52;
    sodaCanTiltPivot.add(sodaTopRim);

    const sodaBotRim = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.28, 0.08, 10), sharedCanSilverMat);
    sodaBotRim.position.y = -0.52;
    sodaCanTiltPivot.add(sodaBotRim);

    sodaCanTab = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.24), sharedCanSilverMat);
    sodaCanTab.position.set(0, 0.58, 0.02);
    sodaCanTiltPivot.add(sodaCanTab);
  }

  sodaCanGroup.add(sodaCanTiltPivot);
  sodaCanGroup.visible = false;
  root.add(sodaCanGroup);

  const sodaPourStream = new THREE.Group();
  if (fizzTargetPos) {
    // Pour waterfall aimed directly down into the car's open Le Mans alloy petrol cap!
    const tx = fizzTargetPos.x;
    const ty = fizzTargetPos.y;
    const tz = fizzTargetPos.z;
    const capArcPts: Array<[number, number, number, number]> = [
      [tx + 0.56, ty + 1.02, 0.055, -0.78],
      [tx + 0.30, ty + 0.72, 0.072, -0.45],
      [tx + 0.11, ty + 0.40, 0.088, -0.22],
      [tx + 0.02, ty + 0.14, 0.10, -0.05],
    ];
    for (const [ax, ay, rad, rz] of capArcPts) {
      const seg = new THREE.Mesh(
        new THREE.CylinderGeometry(rad * 0.8, rad * 1.08, 0.38, 8),
        sharedFizzOuterMat
      );
      seg.position.set(ax, ay, tz);
      seg.rotation.z = rz;
      sodaPourStream.add(seg);

      const inner = new THREE.Mesh(
        new THREE.CylinderGeometry(rad * 0.42, rad * 0.56, 0.35, 6),
        sharedFizzCoreMat
      );
      inner.position.set(ax, ay, tz);
      inner.rotation.z = rz;
      sodaPourStream.add(inner);
    }
    for (const [dx, dy, dz, sr, white] of [
      [0.0, 0.09, 0.0, 0.11, true],
      [-0.07, 0.15, 0.05, 0.075, false],
      [0.09, 0.17, -0.05, 0.07, true],
      [0.02, 0.22, -0.06, 0.06, true],
    ] as const) {
      const bubble = new THREE.Mesh(
        new THREE.OctahedronGeometry(sr, 0),
        white ? sharedFizzCoreMat : sharedFizzOuterMat
      );
      bubble.position.set(tx + dx, ty + dy, tz + dz);
      sodaPourStream.add(bubble);
    }
    sodaPourStream.visible = false;
    bodyGroup.add(sodaPourStream);
  } else {
    const arcPts: Array<[number, number, number, number]> = [
      [1.22, 2.42, 0.08, -1.15],
      [0.86, 2.18, 0.12, -0.78],
      [0.54, 1.78, 0.15, -0.45],
      [0.34, 1.32, 0.19, -0.2],
    ];
    for (const [ax, ay, rad, rz] of arcPts) {
      const seg = new THREE.Mesh(
        new THREE.CylinderGeometry(rad * 0.82, rad * 1.12, 0.54, 8),
        sharedFizzOuterMat
      );
      seg.position.set(ax, ay, 0.45);
      seg.rotation.z = rz;
      sodaPourStream.add(seg);

      const inner = new THREE.Mesh(
        new THREE.CylinderGeometry(rad * 0.4, rad * 0.55, 0.5, 6),
        sharedFizzCoreMat
      );
      inner.position.set(ax, ay, 0.45);
      inner.rotation.z = rz;
      sodaPourStream.add(inner);
    }
    const splashOffsets: Array<[number, number, number, number, boolean]> = [
      [0.22, 1.01, 0.45, 0.22, true],
      [0.0, 1.12, 0.59, 0.13, false],
      [0.4, 1.18, 0.33, 0.12, true],
      [0.08, 1.24, 0.27, 0.1, false],
      [0.46, 1.08, 0.63, 0.11, true],
      [0.14, 1.31, 0.51, 0.09, true],
    ];
    for (const [sx, sy, sz, sr, white] of splashOffsets) {
      const bubble = new THREE.Mesh(
        new THREE.OctahedronGeometry(sr, 0),
        white ? sharedFizzCoreMat : sharedFizzOuterMat
      );
      bubble.position.set(sx, sy, sz);
      sodaPourStream.add(bubble);
    }
    sodaPourStream.visible = false;
    root.add(sodaPourStream);
  }

  // Drift mini-turbo exhaust flames (twin compact cones behind tail)
  const flameGroup = new THREE.Group();
  flameGroup.position.set(0, 0.48, exhaustZ);
  for (const xOff of [-0.36, 0.36]) {
    const outerGeo = new THREE.ConeGeometry(0.2, 0.95, 6);
    outerGeo.rotateX(Math.PI / 2);
    outerGeo.translate(xOff, 0, 0.45);
    const outer = new THREE.Mesh(outerGeo, sharedFlameOuterMat);
    flameGroup.add(outer);

    const innerGeo = new THREE.ConeGeometry(0.11, 0.58, 6);
    innerGeo.rotateX(Math.PI / 2);
    innerGeo.translate(xOff, 0, 0.28);
    const inner = new THREE.Mesh(innerGeo, sharedFlameInnerMat);
    flameGroup.add(inner);
  }
  flameGroup.visible = false;
  bodyGroup.add(flameGroup);

  // Fizz Turbo rear lemonade/water jet stream
  const fizzStreamGroup = new THREE.Group();
  fizzStreamGroup.position.set(0, 0.5, exhaustZ);
  for (const xOff of [-0.34, 0.34]) {
    const jetOuterGeo = new THREE.ConeGeometry(0.32, 2.35, 7);
    jetOuterGeo.rotateX(Math.PI / 2);
    jetOuterGeo.translate(xOff, 0, 1.15);
    const jetOuter = new THREE.Mesh(jetOuterGeo, sharedFizzOuterMat);
    fizzStreamGroup.add(jetOuter);

    const jetCoreGeo = new THREE.ConeGeometry(0.16, 1.7, 7);
    jetCoreGeo.rotateX(Math.PI / 2);
    jetCoreGeo.translate(xOff, 0, 0.85);
    const jetCore = new THREE.Mesh(jetCoreGeo, sharedFizzCoreMat);
    fizzStreamGroup.add(jetCore);
  }
  fizzStreamGroup.visible = false;
  bodyGroup.add(fizzStreamGroup);

  // Giant Classic Aussie Double-Plugger Thong mounted at front nose (body-matched complementary sole, zero floor clip!)
  const thongPivot = useDetailedModels
    ? createDetailedThong(bodyHex ?? "#C92A2A")
    : createAussieThongMesh();
  thongPivot.position.set(0, useDetailedModels ? 0.34 : 0.88, frontZ - (useDetailedModels ? 0.18 : 0.32));
  thongPivot.visible = false;
  bodyGroup.add(thongPivot);

  return {
    shieldMesh,
    sunscreenCanGroup,
    sunscreenMistCone,
    sodaCanGroup,
    sodaCanTiltPivot,
    sodaCanTab,
    sodaPourStream,
    flameGroup,
    fizzStreamGroup,
    thongPivot,
  };
}

/**
 * Wrap any real low-poly `CarRig` from `client/src/models/` into a full `GameplayCarRig`
 * with body pitch/roll, wheel steer/spin, springy antenna, and all Aussie power-up visuals!
 */
export function wrapModelAsGameplayCarRig(
  archetype: DemoCarArchetype,
  model: CarRig,
  carLength = 4.2,
  bodyHex = "#C92A2A"
): GameplayCarRig {
  const root = new THREE.Group();
  root.name = `gameplay_${model.root.name}`;

  const bodyGroup = new THREE.Group();
  const wheelSet = new Set<THREE.Object3D>([
    model.wheels.fl,
    model.wheels.fr,
    model.wheels.rl,
    model.wheels.rr,
    model.blobShadow,
  ]);

  // Reparent body parts into bodyGroup (for pitch/roll/drift lean) while keeping wheels & shadow on root
  const children = [...model.root.children];
  for (const child of children) {
    if (wheelSet.has(child)) {
      root.add(child);
    } else {
      bodyGroup.add(child);
    }
  }
  root.add(bodyGroup);

  // Ensure meshes cast/receive soft daylight shadows & pre-collect layer-29 silhouette meshes
  const shieldLayerMeshes: THREE.Object3D[] = [];
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh && obj !== model.blobShadow) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      shieldLayerMeshes.push(obj);
    }
  });

  // Star Trek body-hugging deflector shield skin (tightly wraps the exact car body meshes, zero offset sphere!)
  const starTrekShieldMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        vec3 inflated = position + normalize(normal) * 0.036;
        vec4 mvPos = modelViewMatrix * vec4(inflated, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      void main() {
        float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
        float fresnel = pow(1.0 - ndotv, 1.85);
        // Subtle travelling Star Trek deflector energy ripple across the body panels
        float wave = 0.5 + 0.5 * sin(vLocalPos.z * 5.2 - uTime * 5.5 + vLocalPos.y * 3.0);
        float scan = pow(wave, 3.0) * 0.42;
        float hexGrid = 0.5 + 0.5 * sin(vLocalPos.x * 18.0) * sin(vLocalPos.z * 18.0);
        vec3 gold = vec3(1.0, 0.84, 0.34);
        vec3 cyan = vec3(0.45, 0.92, 1.0);
        vec3 col = mix(gold, cyan, 0.38 + 0.32 * fresnel + 0.2 * wave);
        float alpha = clamp(0.11 + fresnel * 0.78 + scan * (0.28 + 0.35 * fresnel) + hexGrid * fresnel * 0.16, 0.0, 0.92);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const starTrekShieldGroup = new THREE.Group();
  starTrekShieldGroup.name = "startrek_body_shield";
  const carMeshesToWrap: THREE.Mesh[] = [];
  const isExcludedFromShield = (obj: THREE.Object3D): boolean => {
    let cur: THREE.Object3D | null = obj;
    while (cur && cur !== bodyGroup) {
      if (
        cur.name.startsWith("fizz_") ||
        cur.name === "intake" ||
        cur.name.includes("antenna")
      ) {
        return true;
      }
      cur = cur.parent;
    }
    return false;
  };
  bodyGroup.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj !== model.blobShadow && !isExcludedFromShield(obj)) {
      carMeshesToWrap.push(obj);
    }
  });

  // Bake all static body meshes into 1 single BufferGeometry in bodyGroup local space (1 draw call!)
  bodyGroup.updateMatrixWorld(true);
  const bodyInvMatrix = new THREE.Matrix4().copy(bodyGroup.matrixWorld).invert();
  const relMatrix = new THREE.Matrix4();
  const shieldParts: THREE.BufferGeometry[] = [];
  for (const src of carMeshesToWrap) {
    const raw = src.geometry.index ? src.geometry.toNonIndexed() : src.geometry.clone();
    // Normalize attributes to strictly position + normal so mergeGeometries always succeeds
    for (const key of Object.keys(raw.attributes)) {
      if (key !== "position" && key !== "normal") {
        raw.deleteAttribute(key);
      }
    }
    if (!raw.attributes.normal) {
      raw.computeVertexNormals();
    }
    relMatrix.multiplyMatrices(bodyInvMatrix, src.matrixWorld);
    raw.applyMatrix4(relMatrix);
    shieldParts.push(raw);
  }
  if (shieldParts.length > 0) {
    const mergedShieldGeo = mergeGeometries(shieldParts, false);
    for (const p of shieldParts) p.dispose();
    if (mergedShieldGeo) {
      const shieldHull = new THREE.Mesh(mergedShieldGeo, starTrekShieldMat);
      shieldHull.name = "startrek_shield_hull";
      starTrekShieldGroup.add(shieldHull);
    }
  }
  starTrekShieldGroup.visible = false;
  bodyGroup.add(starTrekShieldGroup);

  const fizzTargetPos = model.effects?.filler
    ? model.effects.filler.position.clone()
    : undefined;
  const halfLen = carLength * 0.5;
  const attachments = createPowerUpAttachments(root, bodyGroup, -halfLen, halfLen + 0.05, bodyHex, true, fizzTargetPos);

  return {
    archetype,
    root,
    bodyGroup,
    bodyMeshes: model.bodyMeshes,
    wheels: model.wheels,
    antennaPivot: model.antennaPivot,
    blobShadow: model.blobShadow,
    ...attachments,
    fizzTargetPos,
    starTrekShieldGroup,
    starTrekShieldMat,
    shieldStyle: "startrek",
    shieldLayerMeshes,
    lastShieldLayerOn: false,
    carEffects: model.effects,
    bodyPitch: 0,
    bodyRoll: 0,
    bodyYaw: 0,
    airTrickMaxSec: 0,
    antennaVelX: 0,
    antennaVelZ: 0,
    antennaRotX: 0,
    antennaRotZ: 0,
    prevVx: 0,
    prevVz: 0,
  };
}

/**
 * Safely dispose all per-instance GPU geometries & materials on a GameplayCarRig
 * while preserving shared module-level geometries and materials.
 */
export function disposeCarRig(rig: GameplayCarRig): void {
  const powerUpRoots = new Set<THREE.Object3D>([
    rig.sunscreenCanGroup,
    rig.sodaCanGroup,
    rig.thongPivot,
  ]);
  const isInsidePowerUpModel = (obj: THREE.Object3D): boolean => {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (powerUpRoots.has(cur)) return true;
      cur = cur.parent;
    }
    return false;
  };

  const disposedGeos = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();

  rig.root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const geo = obj.geometry;
    if (geo && !geo.userData?.shared && !disposedGeos.has(geo)) {
      geo.dispose();
      disposedGeos.add(geo);
    }
    const inPowerUp = isInsidePowerUpModel(obj);
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!mat || mat.userData?.shared || disposedMats.has(mat)) continue;
      // Preserve powerups.ts's module-shared vertex-colored paintMat
      if (inPowerUp && mat instanceof THREE.MeshStandardMaterial && mat.vertexColors) continue;
      mat.dispose();
      disposedMats.add(mat);
    }
  });

  if (rig.starTrekShieldMat && !disposedMats.has(rig.starTrekShieldMat)) {
    rig.starTrekShieldMat.dispose();
    disposedMats.add(rig.starTrekShieldMat);
  }

  rig.root.removeFromParent();
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/** Sync 3D car rig transform (sub-step interpolated!), wheel spin/steer, body pitch/roll, springy antenna & effects. */
export function updateCarRigVisuals(
  rig: GameplayCarRig,
  car: SimCarState,
  dt: number,
  timeSec: number,
  alpha = 1
): void {
  const rx = car.prevX + (car.x - car.prevX) * alpha;
  const ry = car.prevY + (car.y - car.prevY) * alpha;
  const rz = car.prevZ + (car.z - car.prevZ) * alpha;
  const rYaw = lerpAngle(car.prevYaw, car.yaw, alpha);
  const rSpinoutYaw =
    car.prevSpinoutVisualYaw + (car.spinoutVisualYaw - car.prevSpinoutVisualYaw) * alpha;
  const rWheelSpin = car.prevWheelSpin + (car.wheelSpin - car.prevWheelSpin) * alpha;

  rig.root.position.set(rx, ry, rz);
  rig.root.rotation.y = rYaw + rSpinoutYaw;

  // Keep blob shadow glued to ground
  const rigScale = rig.root.scale.x || 1;
  if (rigScale < 0.95) {
    rig.blobShadow.position.y = 0.04;
    rig.blobShadow.scale.set(1, 1, 1);
  } else {
    rig.blobShadow.position.y = -ry + 0.04;
    const shadowScale = Math.max(0.55, 1.0 - ry * 0.18);
    rig.blobShadow.scale.set(shadowScale, 1, shadowScale);
  }

  // Wheel steering & rolling
  rig.wheels.fl.rotation.y = car.steerAngle;
  rig.wheels.fr.rotation.y = car.steerAngle;
  // Local forward = -Z, so forward wheel spin is negative rotation.x
  const spin = -rWheelSpin;
  rig.wheels.fl.children.forEach((c) => (c.rotation.x = spin));
  rig.wheels.fr.children.forEach((c) => (c.rotation.x = spin));
  rig.wheels.rl.rotation.x = spin;
  rig.wheels.rr.rotation.x = spin;

  // Use fixed-step physics accelerations so pitch/roll & whip antenna NEVER twitch on 0-step render frames!
  const localFwdAccel = car.accelFwd;
  const localLatAccel = car.accelLat;

  // Subtle arcade body roll & pitch (squat on accel + ramp/slide slope pitch tilt!)
  const targetPitch = Math.max(-0.08, Math.min(0.09, localFwdAccel * 0.0022)) + car.groundPitch;
  const targetRoll = Math.max(
    -0.14,
    Math.min(0.14, -car.lateralSpeed * 0.015 + car.steerAngle * 0.11)
  );
  // Subtle drift yaw slip visual offset matching gentler drift feel
  const targetDriftYaw = car.drifting ? -car.driftDir * 0.16 : 0;

  const bodySmooth = 1 - Math.exp(-12.0 * dt);
  rig.bodyPitch = (rig.bodyPitch ?? rig.bodyGroup.rotation.x) + (targetPitch - (rig.bodyPitch ?? rig.bodyGroup.rotation.x)) * bodySmooth;
  rig.bodyRoll = (rig.bodyRoll ?? rig.bodyGroup.rotation.z) + (targetRoll - (rig.bodyRoll ?? rig.bodyGroup.rotation.z)) * bodySmooth;
  rig.bodyYaw = (rig.bodyYaw ?? rig.bodyGroup.rotation.y) + (targetDriftYaw - (rig.bodyYaw ?? rig.bodyGroup.rotation.y)) * bodySmooth;

  // Smooth Air-Trick 360° barrel-roll + whip visual when airborne ramp trick triggers!
  const carTrick = car as SimCarState & { airTrickAnimSec?: number; airTrickDir?: number };
  const trickSec = carTrick.airTrickAnimSec ?? 0;
  let trickPitch = 0;
  let trickRoll = 0;
  let trickYaw = 0;
  let trickLift = 0;
  if (trickSec > 0) {
    if (!rig.airTrickMaxSec || trickSec > rig.airTrickMaxSec) {
      rig.airTrickMaxSec = trickSec;
    }
    const progress = THREE.MathUtils.clamp(1 - trickSec / Math.max(0.05, rig.airTrickMaxSec), 0, 1);
    const ease =
      progress < 0.5
        ? 4 * progress * progress * progress
        : 1 - Math.pow(-2 * progress + 2, 3) / 2;
    const dir = carTrick.airTrickDir || 1;
    trickRoll = ease * Math.PI * 2 * dir;
    trickPitch = Math.sin(progress * Math.PI) * 0.28;
    trickYaw = Math.sin(progress * Math.PI * 2) * 0.22 * dir;
    trickLift = Math.sin(progress * Math.PI) * 0.34;
  } else {
    rig.airTrickMaxSec = 0;
  }

  rig.bodyGroup.rotation.x = rig.bodyPitch + trickPitch;
  rig.bodyGroup.rotation.z = rig.bodyRoll + trickRoll;
  rig.bodyGroup.rotation.y = rig.bodyYaw + trickYaw;
  rig.bodyGroup.position.y = trickLift;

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

  // Sunblock Shield: 0.85s orbiting Sunscreen Can spray wind-up -> shield pops on once active!
  const hasShield = car.activeBuffs.some((b) => b.id === "poly_shield");
  const sprayActive = car.sunblockSprayAnimSec > 0;
  rig.sunscreenCanGroup.visible = sprayActive;

  if (sprayActive) {
    const progress = 1 - Math.min(1, car.sunblockSprayAnimSec / 0.85);
    const orbitAngle = progress * Math.PI * 2.6;
    const radius = 2.15;
    const cx = Math.cos(orbitAngle) * radius;
    const cz = Math.sin(orbitAngle) * radius;
    const cy = 1.45 + Math.sin(progress * Math.PI * 4) * 0.2;
    rig.sunscreenCanGroup.position.set(cx, cy, cz);
    // Aim local -Z (spray nozzle & mist cone) directly inward toward the car center
    rig.sunscreenCanGroup.rotation.set(-0.24, Math.atan2(cx, cz), 0);
    const popScale =
      progress < 0.14 ? progress / 0.14 : progress > 0.86 ? (1 - progress) / 0.14 : 1.0;
    rig.sunscreenCanGroup.scale.setScalar(Math.max(0.05, popScale * 1.18));
    const mistPulse = 0.85 + Math.sin(timeSec * 48) * 0.22;
    rig.sunscreenMistCone.scale.set(mistPulse, mistPulse, 0.95 + Math.cos(timeSec * 36) * 0.15);
  }

  // Protection shield: Star Trek tight body-hugging aura (no offset sphere for real cars!)
  const style = rig.shieldStyle ?? "sphere";
  rig.shieldMesh.visible = hasShield && style === "sphere";
  if (rig.shieldMesh.visible) {
    rig.shieldMesh.rotation.y = timeSec * 1.15;
    rig.shieldMesh.rotation.x = Math.sin(timeSec * 1.9) * 0.2;
    const pulse = 1.0 + Math.sin(timeSec * 7) * 0.028;
    rig.shieldMesh.scale.setScalar(pulse);
  }
  if (rig.starTrekShieldGroup && rig.starTrekShieldMat) {
    rig.starTrekShieldGroup.visible = hasShield && style === "startrek";
    if (rig.starTrekShieldGroup.visible) {
      rig.starTrekShieldMat.uniforms.uTime.value = timeSec;
    }
  }

  // Solo-style Yellow Lemonade Soda Can — pours straight into each car's open Le Mans petrol cap!
  const pouring = car.sodaPourAnimSec > 0;
  const tossing = !pouring && car.sodaTossAnimSec > 0;
  const capTarget = rig.fizzTargetPos;
  const canBaseX = capTarget ? capTarget.x + 1.02 : 1.85;
  const canBaseY = capTarget ? capTarget.y + 1.48 : 2.75;
  const canBaseZ = capTarget ? capTarget.z : 0.45;
  const canScale = capTarget ? 1.08 : 1.36;

  rig.sodaCanGroup.visible = pouring || tossing;
  if (pouring) {
    const elapsed = 0.55 - car.sodaPourAnimSec;
    if (elapsed < 0.15) {
      // Phase 1 (0..0.15s): Can pops up above the open petrol cap & pull-tab cracks open!
      const t = elapsed / 0.15;
      const shake = Math.sin(elapsed * 110) * 0.05 * t;
      rig.sodaCanGroup.position.set(canBaseX + shake, canBaseY - 0.35 + t * 0.35, canBaseZ);
      rig.sodaCanGroup.scale.setScalar(canScale * (0.35 + t * 0.65));
      rig.sodaCanTiltPivot.rotation.set(0.1, 0.1, t * 0.35);
      rig.sodaCanTab.rotation.x = t > 0.45 ? 0.98 : 0;
      rig.sodaPourStream.visible = false;
    } else {
      // Phase 2 (0.15..0.55s): Tilts sideways pouring golden Fizz stream straight into the open petrol cap!
      const t = (elapsed - 0.15) / 0.4;
      const tiltEase = Math.min(1, t * 5.2);
      const bobY = Math.sin(elapsed * 26) * 0.04;
      rig.sodaCanGroup.position.set(canBaseX + Math.sin(elapsed * 22) * 0.03, canBaseY + bobY, canBaseZ);
      rig.sodaCanGroup.scale.setScalar(canScale);
      rig.sodaCanTiltPivot.rotation.set(0.12, 0.12, 0.35 + tiltEase * 1.9);
      rig.sodaCanTab.rotation.x = 0.98;
      rig.sodaPourStream.visible = tiltEase > 0.35;
      rig.sodaPourStream.position.y = bobY * 0.35;
      const streamPulse = 0.92 + Math.sin(timeSec * 52) * 0.12;
      rig.sodaPourStream.scale.set(streamPulse, 1.0, streamPulse);
    }
  } else if (tossing) {
    // Phase 3: Empty can flips away off to the right as Fizz Turbo blasts off
    const t = 1 - Math.min(1, car.sodaTossAnimSec / 0.24);
    rig.sodaCanGroup.position.set(canBaseX + t * 1.15, canBaseY + t * 0.85, canBaseZ + t * 0.6);
    rig.sodaCanGroup.scale.setScalar(Math.max(0.05, canScale * (1 - t)));
    rig.sodaCanTiltPivot.rotation.set(0.12, 0.12, 2.25 - t * 3.2);
    rig.sodaPourStream.visible = false;
  } else {
    rig.sodaPourStream.visible = false;
  }

  // Giant Aussie Double-Plugger Thong — manual control (raised overhead at 0 -> slammed flat parallel to floor at 1!)
  const thongActive = car.thongActiveSec > 0;
  rig.thongPivot.visible = thongActive;
  if (thongActive) {
    const elapsed = 4.5 - car.thongActiveSec;
    const growIn = Math.min(1, elapsed / 0.22);
    const shrinkOut = Math.min(1, car.thongActiveSec / 0.22);
    const isRealCar = rig.starTrekShieldGroup !== undefined;
    const giantScale = Math.max(0.1, Math.min(growIn, shrinkOut) * (isRealCar ? 1.28 : 1.48));
    rig.thongPivot.scale.setScalar(giantScale);

    // Map car.thongSwingPos: 0 = cocked high overhead (+1.35 rad), 1 = slammed flat (+0.03 rad, ZERO floor clipping!)
    const swing = car.thongSwingPos;
    const eased = swing * swing * (3 - 2 * swing);
    const idleBob = swing < 0.1 ? Math.sin(timeSec * 8) * 0.05 : 0;
    const pinQuiver = car.thongScoopedVictimId ? Math.sin(timeSec * 52) * 0.03 : 0;
    const pitch = isRealCar
      ? Math.max(0.03, 1.35 - eased * 1.32 + idleBob + pinQuiver)
      : 1.38 - eased * 1.66 + idleBob + pinQuiver;
    rig.thongPivot.rotation.set(pitch, 0, Math.sin(timeSec * 6) * 0.04);
  }

  // Live reactive rear brake lights, pulsing drift taillights, reverse lamps & HiLux hinged filler cap
  if (rig.carEffects) {
    rig.carEffects.lights(car.braking, car.reversing, car.drifting, timeSec);
    const capOpen =
      car.sodaPourAnimSec > 0
        ? Math.min(1, (0.55 - car.sodaPourAnimSec) / 0.14)
        : car.sodaTossAnimSec > 0
        ? Math.max(0, car.sodaTossAnimSec / 0.24)
        : 0;
    rig.carEffects.setCap(capOpen);
  }

  // Boost visuals: fizzy lemonade stream for Fizz Turbo vs. compact flames for drift mini-turbo
  const boosting = car.boostSec > 0;
  const isFizzTurbo = boosting && car.boostSource === "lipo_turbo";
  rig.fizzStreamGroup.visible = isFizzTurbo;
  rig.flameGroup.visible = boosting && !isFizzTurbo;

  if (isFizzTurbo) {
    const flicker = 0.88 + Math.sin(timeSec * 48) * 0.22;
    const wobble = 0.92 + Math.cos(timeSec * 36) * 0.14;
    rig.fizzStreamGroup.scale.set(wobble, wobble, 1.18 * flicker);
  } else if (boosting) {
    const flicker = 0.82 + Math.sin(timeSec * 42) * 0.22;
    rig.flameGroup.scale.set(0.9, 0.9, 0.85 * flicker);
  }
}
