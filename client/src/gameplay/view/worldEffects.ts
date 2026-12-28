import * as THREE from "three";
import {
  gumStick as createDetailedGumStick,
  magpie as createDetailedMagpie,
  rollingSnag as createDetailedRollingSnag,
  snagBread as createDetailedSnagBread,
} from "../../models/powerups";
import type { DemoPowerUpId, SimCarState, SimHazard } from "../sim/types";

/**
 * Low-poly 3D hazard/projectile models:
 *  - Bunnings Snag (safety_cone): diagonally folded white bread, grilled snag,
 *    tomato sauce squiggle, and spilling caramelised onions on the track
 *  - Homing Magpie (homing_duck): single sleek low-flying Aussie magpie
 *  - Magpie Swarm (swooping_magpie): flock of 6 Aussie magpies that circle 1st place
 *    and dive-bomb together
 * Plus a single-draw-call InstancedMesh particle pool for drift sparks, dust,
 * SPF sunblock spray mist, and fizzy Solo-style lemonade splashes & rear jet bubbles.
 */

const breadWhiteMat = new THREE.MeshStandardMaterial({
  color: "#FFFDF7",
  roughness: 0.82,
  flatShading: true,
});
const breadCrustMat = new THREE.MeshStandardMaterial({
  color: "#D49B54",
  roughness: 0.85,
  flatShading: true,
});
const snagMat = new THREE.MeshStandardMaterial({
  color: "#C8523B",
  roughness: 0.46,
  flatShading: true,
});
const snagCharMat = new THREE.MeshStandardMaterial({
  color: "#7A2E1D",
  roughness: 0.72,
  flatShading: true,
});
const sauceRedMat = new THREE.MeshStandardMaterial({
  color: "#EF233C",
  roughness: 0.25,
  flatShading: true,
});
const mustardMat = new THREE.MeshStandardMaterial({
  color: "#FACC15",
  roughness: 0.3,
  flatShading: true,
});
const onionGoldMat = new THREE.MeshStandardMaterial({
  color: "#D99B38",
  roughness: 0.24,
  flatShading: true,
});
const onionCaramelMat = new THREE.MeshStandardMaterial({
  color: "#B46A22",
  roughness: 0.22,
  flatShading: true,
});
const onionDeepMat = new THREE.MeshStandardMaterial({
  color: "#8D4B16",
  roughness: 0.26,
  flatShading: true,
});
const onionSlickMat = new THREE.MeshStandardMaterial({
  color: "#C48A3B",
  roughness: 0.16,
  transparent: true,
  opacity: 0.36,
  depthWrite: false,
});

const stickBarkMat = new THREE.MeshStandardMaterial({
  color: "#7C5032",
  roughness: 0.86,
  flatShading: true,
});
const stickPaleMat = new THREE.MeshStandardMaterial({
  color: "#A97B50",
  roughness: 0.82,
  flatShading: true,
});
const gumLeafMat = new THREE.MeshStandardMaterial({
  color: "#65A30D",
  roughness: 0.65,
  flatShading: true,
});

const creamMat = new THREE.MeshStandardMaterial({
  color: "#F7F7F2",
  roughness: 0.68,
  flatShading: true,
});
const magpieBlackMat = new THREE.MeshStandardMaterial({
  color: "#1E293B",
  roughness: 0.68,
  flatShading: true,
});
const reticleRedMat = new THREE.MeshBasicMaterial({
  color: "#EF4444",
  transparent: true,
  opacity: 0.72,
  side: THREE.DoubleSide,
});

/** Creates a curved, glistening caramelised onion strip (2–3 thin angled ribbon segments). */
function createCaramelisedOnionStrip(length: number, mat: THREE.Material, curl = 0.42): THREE.Group {
  const strip = new THREE.Group();
  const segLen = length * 0.42;
  const segA = new THREE.Mesh(new THREE.BoxGeometry(segLen, 0.045, 0.095), mat);
  segA.position.set(-segLen * 0.72, 0, 0.04);
  segA.rotation.y = curl;
  segA.castShadow = true;

  const segB = new THREE.Mesh(new THREE.BoxGeometry(segLen * 0.9, 0.048, 0.095), mat);
  segB.position.set(0, 0.01, -0.02);
  segB.castShadow = true;

  const segC = new THREE.Mesh(new THREE.BoxGeometry(segLen, 0.045, 0.09), mat);
  segC.position.set(segLen * 0.72, 0, 0.04);
  segC.rotation.y = -curl;
  segC.castShadow = true;

  strip.add(segA, segB, segC);
  return strip;
}

/**
 * Option 1's clean folded white bread + caramelised brown onion strips spilling out
 * (remains on the track as the persistent slip hazard after the sausage rolls away!).
 */
function createBunningsBreadAndOnionsMesh(): THREE.Group {
  const g = new THREE.Group();

  // Subtle glossy sautéed-onion oil sheen beneath the spilled strips
  const slickGeo = new THREE.CircleGeometry(1.42, 14);
  slickGeo.rotateX(-Math.PI / 2);
  const slick = new THREE.Mesh(slickGeo, onionSlickMat);
  slick.position.y = 0.025;
  g.add(slick);

  // Upward-folded V-cradle white bread slice (`\/`) whose left/right halves flop FLAT (~0.35s)
  // onto the asphalt right as the sausage rolls out!
  const breadGroup = new THREE.Group();
  breadGroup.name = "bread_group";
  breadGroup.position.y = 0.04;
  breadGroup.rotation.y = 0.36;

  const length = 1.44;
  const widthHalf = 0.78;
  const cradleAngle = 0.68;
  const onionMats = [onionGoldMat, onionCaramelMat, onionDeepMat];

  for (const side of [-1, 1]) {
    const hinge = new THREE.Group();
    hinge.name = side === -1 ? "bread_left" : "bread_right";
    hinge.position.set(0, 0.08, 0);
    hinge.rotation.z = side * cradleAngle;

    const slice = new THREE.Mesh(new THREE.BoxGeometry(widthHalf, 0.12, length), breadWhiteMat);
    slice.position.x = side * (widthHalf * 0.5);
    slice.castShadow = true;
    slice.receiveShadow = true;
    hinge.add(slice);

    const outerCrust = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, length + 0.04), breadCrustMat);
    outerCrust.position.x = side * (widthHalf + 0.02);
    hinge.add(outerCrust);

    for (const zEnd of [-length * 0.5, length * 0.5]) {
      const endCrust = new THREE.Mesh(new THREE.BoxGeometry(widthHalf + 0.06, 0.14, 0.09), breadCrustMat);
      endCrust.position.set(side * (widthHalf * 0.5), 0, zEnd);
      hinge.add(endCrust);
    }

    // Caramelised onion strips resting on each bread wing so they naturally flop flat with the slice!
    const wingStrips: Array<[number, number, number, number]> = [
      [side * 0.44, 0.24, side * 0.35, 0],
      [side * 0.48, -0.22, -side * 0.45, 1],
      [side * 0.62, 0.02, side * 1.15, 2],
    ];
    for (const [wx, wz, wry, mIdx] of wingStrips) {
      const s = createCaramelisedOnionStrip(0.64, onionMats[mIdx], 0.5);
      s.position.set(wx, 0.09, wz);
      s.rotation.y = wry;
      hinge.add(s);
    }

    breadGroup.add(hinge);
  }

  // Faint tomato sauce & mustard smears left down the center of the bread where the snag rolled out
  for (const [x, z, r, isMustard] of [
    [-0.08, -0.34, 0.35, false],
    [0.08, 0.04, -0.35, true],
    [-0.06, 0.36, 0.4, false],
  ] as Array<[number, number, number, boolean]>) {
    const smear = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.03, 0.36),
      isMustard ? mustardMat : sauceRedMat
    );
    smear.position.set(x, 0.145, z);
    smear.rotation.y = r;
    breadGroup.add(smear);
  }

  // Lush pile of caramelised golden-brown onion strips nestled down the center of the bread!
  const insideStrips: Array<[number, number, number, number, number, number]> = [
    [-0.08, 0.17, -0.52, 0.35, 0.06, 0.72],
    [0.12, 0.19, -0.34, -0.65, -0.06, 0.76],
    [-0.14, 0.2, -0.14, 0.92, 0.08, 0.78],
    [0.06, 0.21, 0.04, -0.35, -0.05, 0.8],
    [-0.1, 0.2, 0.22, 0.55, 0.06, 0.76],
    [0.14, 0.19, 0.4, -0.78, -0.06, 0.74],
    [-0.04, 0.17, 0.56, 0.25, 0.04, 0.68],
    [0.02, 0.23, -0.06, 1.38, 0.04, 0.74],
    [-0.05, 0.22, 0.16, -1.18, -0.05, 0.72],
  ];
  insideStrips.forEach(([x, y, z, ry, rz, len], idx) => {
    const strip = createCaramelisedOnionStrip(len, onionMats[idx % onionMats.length], 0.52);
    strip.position.set(x, y, z);
    strip.rotation.set(0.05, ry, rz);
    breadGroup.add(strip);
  });

  g.add(breadGroup);

  // Caramelised brown onion strips spilled out across the asphalt around the sides of the bread!
  const spilledStrips: Array<[number, number, number, number, number]> = [
    [0.78, 0.46, 0.45, 0.68, 0],
    [0.98, -0.08, 1.38, 0.64, 1],
    [0.64, -0.68, -0.62, 0.72, 2],
    [0.86, 0.18, 2.25, 0.58, 0],
    [-0.78, 0.52, 2.05, 0.66, 1],
    [-0.96, -0.14, 0.88, 0.7, 0],
    [-0.58, -0.74, -1.05, 0.62, 2],
    [0.16, 0.94, 0.22, 0.65, 1],
    [-0.28, 0.88, 1.65, 0.6, 0],
    [0.32, 0.68, -0.85, 0.56, 2],
  ];
  for (const [x, z, rot, len, matIdx] of spilledStrips) {
    const strip = createCaramelisedOnionStrip(len, onionMats[matIdx], 0.52);
    strip.position.set(x, 0.055, z);
    strip.rotation.y = rot;
    g.add(strip);
  }

  return g;
}

/**
 * Option 1's clean warm terracotta grilled BBQ sausage with tomato sauce & mustard zigzag.
 * Aligned along local X inside "roll_body" so rotating X rolls it smoothly across the road!
 */
function createRollingSausageMesh(): THREE.Group {
  const g = new THREE.Group();
  const rollBody = new THREE.Group();
  rollBody.name = "roll_body";

  // Plump smooth CapsuleGeometry aligned along local X (perpendicular to -Z roll travel)
  const capGeo = new THREE.CapsuleGeometry(0.24, 1.38, 5, 10);
  capGeo.rotateZ(Math.PI / 2);
  const body = new THREE.Mesh(capGeo, snagMat);
  body.castShadow = true;
  rollBody.add(body);

  // Crisp grill char marks along the sausage
  for (const xOff of [-0.46, 0, 0.46]) {
    const mark = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 0.3), snagCharMat);
    mark.position.set(xOff, 0.23, 0);
    mark.rotation.y = 0.35;
    rollBody.add(mark);
  }

  // Sleek red tomato sauce zigzag hugging the sausage
  const pts = [-0.54, -0.27, 0, 0.27, 0.54];
  pts.forEach((x, idx) => {
    const seg = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.042, 0.065), sauceRedMat);
    seg.position.set(x, 0.25, idx % 2 === 0 ? -0.045 : 0.045);
    seg.rotation.y = idx % 2 === 0 ? 0.42 : -0.42;
    rollBody.add(seg);
  });

  // Golden mustard zigzag hugging alongside the tomato sauce
  const mPts = [-0.4, -0.13, 0.13, 0.4];
  mPts.forEach((x, idx) => {
    const seg = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.038, 0.055), mustardMat);
    seg.position.set(x, 0.252, idx % 2 === 0 ? 0.06 : -0.06);
    seg.rotation.y = idx % 2 === 0 ? -0.4 : 0.4;
    rollBody.add(seg);
  });

  g.add(rollBody);
  return g;
}

/** Single low-poly Aussie black-and-white magpie unit (faces -Z). */
function createMagpieBirdMesh(scale = 1.0): THREE.Group {
  const bird = new THREE.Group();

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.42, 1.18), magpieBlackMat);
  body.castShadow = true;
  bird.add(body);

  // Iconic white back/neck patch & tail band
  const whiteBack = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.14, 0.64), creamMat);
  whiteBack.position.set(0, 0.24, 0.08);
  bird.add(whiteBack);

  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.48), creamMat);
  tail.position.set(0, 0.06, 0.72);
  bird.add(tail);

  const tailTip = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.09, 0.22), magpieBlackMat);
  tailTip.position.set(0, 0.06, 0.96);
  bird.add(tailTip);

  // Sharp pale grey-white beak
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.48, 5), creamMat);
  beak.rotation.x = -Math.PI / 2;
  beak.position.set(0, 0.02, -0.78);
  bird.add(beak);

  // Flapping black-and-white wings
  const leftWing = new THREE.Group();
  leftWing.name = "wing_l";
  leftWing.position.set(-0.28, 0.08, 0);
  const lwMesh = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.1, 0.64), magpieBlackMat);
  lwMesh.position.set(-0.61, 0, 0);
  const lwStripe = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.12, 0.42), creamMat);
  lwStripe.position.set(-0.42, 0.02, 0);
  leftWing.add(lwMesh, lwStripe);
  bird.add(leftWing);

  const rightWing = new THREE.Group();
  rightWing.name = "wing_r";
  rightWing.position.set(0.28, 0.08, 0);
  const rwMesh = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.1, 0.64), magpieBlackMat);
  rwMesh.position.set(0.61, 0, 0);
  const rwStripe = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.12, 0.42), creamMat);
  rwStripe.position.set(0.42, 0.02, 0);
  rightWing.add(rwMesh, rwStripe);
  bird.add(rightWing);

  bird.scale.setScalar(scale);
  return bird;
}

/** Wispy, twiggy spinning low-poly Aussie Gum Stick (forked slender branch + eucalyptus leaves). */
function createGumStickMesh(): THREE.Group {
  const g = new THREE.Group();
  const spinGroup = new THREE.Group();
  spinGroup.name = "gum_stick_spin";

  // Slender crooked main twig (3 tapering segments so it reads as a wispy gum twig!)
  const baseGeo = new THREE.CylinderGeometry(0.055, 0.075, 1.05, 5);
  baseGeo.rotateZ(Math.PI / 2);
  const baseSeg = new THREE.Mesh(baseGeo, stickBarkMat);
  baseSeg.position.set(-0.42, 0, 0);
  baseSeg.castShadow = true;
  spinGroup.add(baseSeg);

  const midGeo = new THREE.CylinderGeometry(0.042, 0.056, 0.92, 5);
  midGeo.rotateZ(Math.PI / 2);
  const midSeg = new THREE.Mesh(midGeo, stickPaleMat);
  midSeg.position.set(0.45, 0.04, 0.14);
  midSeg.rotation.set(0, -0.32, 0.08);
  midSeg.castShadow = true;
  spinGroup.add(midSeg);

  const tipGeo = new THREE.CylinderGeometry(0.022, 0.042, 0.62, 5);
  tipGeo.rotateZ(Math.PI / 2);
  const tipSeg = new THREE.Mesh(tipGeo, stickBarkMat);
  tipSeg.position.set(1.12, 0.08, 0.12);
  tipSeg.rotation.set(0, 0.36, -0.06);
  spinGroup.add(tipSeg);

  // Two delicate forked side sprigs
  const sprigAGeo = new THREE.CylinderGeometry(0.02, 0.036, 0.62, 5);
  sprigAGeo.rotateZ(Math.PI / 2);
  const sprigA = new THREE.Mesh(sprigAGeo, stickBarkMat);
  sprigA.position.set(-0.22, 0.06, -0.25);
  sprigA.rotation.set(0, 0.78, 0.12);
  sprigA.castShadow = true;
  spinGroup.add(sprigA);

  const sprigBGeo = new THREE.CylinderGeometry(0.018, 0.03, 0.48, 5);
  sprigBGeo.rotateZ(Math.PI / 2);
  const sprigB = new THREE.Mesh(sprigBGeo, stickPaleMat);
  sprigB.position.set(0.56, 0.05, 0.38);
  sprigB.rotation.set(0, -0.95, 0.08);
  spinGroup.add(sprigB);

  // Slender pointed Aussie eucalyptus leaves on the twig tips
  for (const [lx, ly, lz, lry] of [
    [-0.44, 0.11, -0.46, 0.55],
    [-0.32, 0.12, -0.52, -0.35],
    [0.72, 0.09, 0.55, -0.8],
    [1.36, 0.1, 0.04, 0.25],
  ] as Array<[number, number, number, number]>) {
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.035, 0.11), gumLeafMat);
    leaf.position.set(lx, ly, lz);
    leaf.rotation.y = lry;
    spinGroup.add(leaf);
  }

  g.add(spinGroup);
  return g;
}

const SWARM_BIRD_COUNT = 1;

function createMagpieSwarmMesh(): THREE.Group {
  const g = new THREE.Group();

  const flock = new THREE.Group();
  flock.name = "swarm_flock";
  // Single iconic Swooping Magpie (keeps the overhead circling delay + dive-bomb!)
  const bird = createMagpieBirdMesh(1.25);
  bird.name = "swarm_bird_0";
  flock.add(bird);
  g.add(flock);

  // Target lock ring dropped onto the ground beneath the magpie
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.55, 2.2, 18), reticleRedMat);
  ring.name = "target_ring";
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = -4.6;
  g.add(ring);

  return g;
}

export class HazardVisualManager {
  readonly group = new THREE.Group();
  private meshes = new Map<string, THREE.Group>();
  private readonly scale: number;

  constructor(scale = 1.0) {
    this.scale = scale;
  }

  sync(hazards: SimHazard[], timeSec: number, alpha = 1): void {
    const activeIds = new Set<string>();

    for (const h of hazards) {
      activeIds.add(h.id);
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

      if (h.powerUpId === "safety_cone" && h.variant === "rolling_sausage") {
        const rollBody = mesh.getObjectByName("roll_body");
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
        const leftWing = mesh.getObjectByName("bread_left");
        const rightWing = mesh.getObjectByName("bread_right");
        if (leftWing) {
          leftWing.rotation.z = -foldAngle;
          leftWing.position.y = 0.04 + (foldAngle / 0.68) * 0.04;
        }
        if (rightWing) {
          rightWing.rotation.z = foldAngle;
          rightWing.position.y = 0.04 + (foldAngle / 0.68) * 0.04;
        }
      } else if (h.powerUpId === "homing_duck") {
        // Spinning thrown Gum Stick — shrinks cleanly right at the end of its 10m range
        const spin = mesh.getObjectByName("gum_stick_spin");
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
        // Animate the 6-bird Magpie Swarm based on travel -> lock (circle) -> swoop (dive-bomb!)
        const flock = mesh.getObjectByName("swarm_flock");
        if (flock) {
          for (let i = 0; i < SWARM_BIRD_COUNT; i++) {
            const bird = flock.getObjectByName(`swarm_bird_${i}`);
            if (!bird) continue;
            const phaseOff = i * 1.15;

            if (h.phase === "travel") {
              // Tight dynamic V-formation flying high toward 1st place
              const rank = Math.ceil(i / 2);
              const side = i === 0 ? 0 : i % 2 === 1 ? -1 : 1;
              bird.position.set(
                side * (rank * 1.15) + Math.sin(timeSec * 6 + phaseOff) * 0.22,
                (i % 2 === 0 ? 0.25 : -0.2) + Math.cos(timeSec * 7 + phaseOff) * 0.22,
                rank * 1.15
              );
              bird.rotation.set(-0.12, 0, Math.sin(timeSec * 5 + phaseOff) * 0.14);
            } else if (h.phase === "lock") {
              // Swirling angry ring circling right above 1st place!
              const orbitAngle = timeSec * 5.6 + (i / SWARM_BIRD_COUNT) * Math.PI * 2;
              const radius = 2.35 + Math.sin(timeSec * 7 + phaseOff) * 0.28;
              bird.position.set(
                Math.cos(orbitAngle) * radius,
                Math.sin(timeSec * 9 + phaseOff) * 0.45,
                Math.sin(orbitAngle) * radius
              );
              // Face tangent to the orbit ring and bank inward
              bird.rotation.set(-0.22, -orbitAngle, 0.35);
            } else {
              // Tightening nose-down dive-bomb onto the leader together!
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
            const wl = bird.getObjectByName("wing_l");
            const wr = bird.getObjectByName("wing_r");
            if (wl) wl.rotation.z = flap;
            if (wr) wr.rotation.z = -flap;
          }
        }

        const ring = mesh.getObjectByName("target_ring");
        if (ring) {
          ring.position.y = -h.y + 0.09;
          const pulse = (h.phase === "swoop" ? 0.78 : 1.05) + Math.sin(timeSec * 20) * 0.16;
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

  private buildMeshFor(h: SimHazard): THREE.Group {
    switch (h.powerUpId) {
      case "safety_cone":
        return h.variant === "rolling_sausage"
          ? createDetailedRollingSnag()
          : createDetailedSnagBread();
      case "homing_duck":
        return createDetailedGumStick();
      case "swooping_magpie": {
        const root = new THREE.Group();
        const flock = new THREE.Group();
        flock.name = "swarm_flock";
        for (let i = 0; i < SWARM_BIRD_COUNT; i++) {
          const bird = createDetailedMagpie(0.72);
          bird.name = `swarm_bird_${i}`;
          flock.add(bird);
        }
        root.add(flock);
        const ring = new THREE.Mesh(new THREE.RingGeometry(1.55, 2.2, 18), reticleRedMat);
        ring.name = "target_ring";
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = -4.6;
        root.add(ring);
        return root;
      }
      default:
        return createDetailedSnagBread();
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

const MAX_PARTICLES = 260;

export class ParticlePool {
  readonly mesh: THREE.InstancedMesh;
  private particles: Particle[] = [];
  private cursor = 0;
  private dummy = new THREE.Object3D();
  private readonly scale: number;

  constructor(scale = 1.0) {
    this.scale = scale;
    const geo = new THREE.OctahedronGeometry(0.28 * scale, 0);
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
    //    or crisp orange sparks for drift mini-turbo
    if (car.boostSec > 0) {
      const ex = car.x - fx * 2.15;
      const ez = car.z - fz * 2.15;
      if (car.boostSource === "lipo_turbo") {
        for (let i = 0; i < 3; i++) {
          const fizzHex =
            i === 0 ? "#FEF08A" : i === 1 ? "#FFFFFF" : "#FDE047";
          const spread = (Math.random() - 0.5) * 0.75;
          this.spawn(
            ex + rx * spread,
            car.y + 0.48 + (Math.random() - 0.5) * 0.26,
            ez + rz * spread,
            -fx * (11 + Math.random() * 5) + (Math.random() - 0.5) * 2.6,
            1.2 + Math.random() * 1.8,
            -fz * (11 + Math.random() * 5) + (Math.random() - 0.5) * 2.6,
            0.28 + Math.random() * 0.14,
            0.95 + Math.random() * 0.35,
            fizzHex
          );
        }
      } else {
        this.spawn(
          ex + (Math.random() - 0.5) * 0.55,
          car.y + 0.45,
          ez + (Math.random() - 0.5) * 0.55,
          -fx * 7.5 + (Math.random() - 0.5) * 2,
          0.6 + Math.random() * 1.0,
          -fz * 7.5 + (Math.random() - 0.5) * 2,
          0.2,
          0.9,
          "#FF5A26"
        );
      }
    }

    // 5. Surface dust puffs on Dirt / Grass / Sand when moving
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

  /** Emits a frosty blue/white Esky ice-cube smash burst when grabbing a pickup! */
  emitEskySmashBurst(x: number, z: number): void {
    for (let i = 0; i < 14; i++) {
      const angle = (i / 14) * Math.PI * 2 + Math.random() * 0.25;
      const spd = 4.2 + Math.random() * 4.5;
      const hex = i % 3 === 0 ? "#7DD3FC" : i % 3 === 1 ? "#FFFFFF" : "#1D63B8";
      this.spawn(
        x + Math.cos(angle) * 0.35,
        0.95 + Math.random() * 0.4,
        z + Math.sin(angle) * 0.35,
        Math.cos(angle) * spd,
        3.2 + Math.random() * 2.8,
        Math.sin(angle) * spd,
        0.38 + Math.random() * 0.14,
        1.15,
        hex
      );
    }
  }

  /** Emits a shockwave burst of blue/yellow/white sparks when the Aussie Thong slaps down. */
  emitThongSlapBurst(car: SimCarState, bigHit = false): void {
    const fx = -Math.sin(car.yaw);
    const fz = -Math.cos(car.yaw);
    const cx = car.x + fx * 3.8;
    const cz = car.z + fz * 3.8;
    const count = bigHit ? 16 : 9;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.3;
      const spd = (bigHit ? 7.5 : 4.8) + Math.random() * 3.5;
      const hex = i % 3 === 0 ? "#0EA5E9" : i % 3 === 1 ? "#FACC15" : "#FFFFFF";
      this.spawn(
        cx + Math.cos(angle) * 0.4,
        car.y + 0.35,
        cz + Math.sin(angle) * 0.4,
        Math.cos(angle) * spd + car.vx * 0.35,
        (bigHit ? 4.2 : 2.4) + Math.random() * 2.2,
        Math.sin(angle) * spd + car.vz * 0.35,
        bigHit ? 0.42 : 0.28,
        bigHit ? 1.35 : 0.95,
        hex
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
}
