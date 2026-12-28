import * as THREE from "three";
import { createPlaceholderCarRig } from "./view/carPlaceholders";

/**
 * 3-panel visual comparison of side-pouring Solo-style yellow lemonade cans
 * viewed from the exact behind-the-car chase camera perspective.
 */

const sodaYellowMat = new THREE.MeshStandardMaterial({
  color: "#FACC15",
  roughness: 0.3,
  metalness: 0.16,
  flatShading: true,
});
const sodaStripeMat = new THREE.MeshStandardMaterial({
  color: "#166534",
  roughness: 0.4,
  metalness: 0.08,
  flatShading: true,
});
const canSilverMat = new THREE.MeshStandardMaterial({
  color: "#E2E8F0",
  roughness: 0.25,
  metalness: 0.45,
  flatShading: true,
});
const fizzStreamMat = new THREE.MeshBasicMaterial({
  color: "#FEF08A",
  transparent: true,
  opacity: 0.86,
});
const fizzFoamMat = new THREE.MeshBasicMaterial({
  color: "#FFFFFF",
  transparent: true,
  opacity: 0.92,
});

function buildSoloCan(scale = 1.15): THREE.Group {
  const can = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.98, 10), sodaYellowMat);
  body.castShadow = true;
  can.add(body);

  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.332, 0.332, 0.28, 10), sodaStripeMat);
  stripe.position.y = 0.05;
  can.add(stripe);

  const topRim = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.32, 0.08, 10), canSilverMat);
  topRim.position.y = 0.52;
  can.add(topRim);

  const botRim = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.28, 0.08, 10), canSilverMat);
  botRim.position.y = -0.52;
  can.add(botRim);

  const tab = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.24), canSilverMat);
  tab.position.set(0, 0.58, 0.02);
  tab.rotation.x = 0.9;
  can.add(tab);

  can.scale.setScalar(scale);
  return can;
}

function addSplashBubbles(parent: THREE.Group, cx: number, cy: number, cz: number): void {
  const offsets: Array<[number, number, number, number, boolean]> = [
    [0.0, 0.05, 0.0, 0.22, true],
    [-0.22, 0.16, 0.14, 0.13, false],
    [0.18, 0.22, -0.12, 0.12, true],
    [-0.14, 0.28, -0.18, 0.1, false],
    [0.24, 0.12, 0.18, 0.11, true],
    [-0.08, 0.35, 0.06, 0.09, true],
  ];
  for (const [dx, dy, dz, r, white] of offsets) {
    const b = new THREE.Mesh(
      new THREE.OctahedronGeometry(r, 0),
      white ? fizzFoamMat : fizzStreamMat
    );
    b.position.set(cx + dx, cy + dy, cz + dz);
    parent.add(b);
  }
}

// ATTEMPT 1: High Side-Hover Pour (Right Shoulder -> Roof/Cabin, rotated 90° around Z)
function buildAttempt1(): THREE.Group {
  const g = new THREE.Group();
  const can = buildSoloCan(1.22);
  // Placed off the right side (+X), tilted around +Z so top mouth aims LEFT & DOWN into the roof!
  can.position.set(1.55, 2.55, 0.2);
  can.rotation.set(0.12, 0, 2.08);
  g.add(can);

  // Straight angled fizzy pour stream from can mouth (~0.98, 2.25) down to roof (~0.18, 1.05)
  const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.22, 1.55, 8), fizzStreamMat);
  stream.position.set(0.56, 1.62, 0.2);
  stream.rotation.z = -0.58;
  g.add(stream);

  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.11, 1.48, 7), fizzFoamMat);
  core.position.set(0.56, 1.62, 0.2);
  core.rotation.z = -0.58;
  g.add(core);

  addSplashBubbles(g, 0.12, 1.15, 0.2);
  return g;
}

// ATTEMPT 2: Pit-Stop Side Fuel-Cap Refuel (Low Beside Right Fender, pouring into side flank)
function buildAttempt2(): THREE.Group {
  const g = new THREE.Group();
  const can = buildSoloCan(1.18);
  // Positioned lower beside right rear fender, tilted sideways directly into the car's flank!
  can.position.set(1.88, 1.68, 0.55);
  can.rotation.set(0.08, 0, 1.92);
  g.add(can);

  // Short pressurized gush right into the side of the car body (~0.88, 0.85)
  const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.24, 1.08, 8), fizzStreamMat);
  stream.position.set(1.14, 1.16, 0.55);
  stream.rotation.z = -0.78;
  g.add(stream);

  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.13, 1.0, 7), fizzFoamMat);
  core.position.set(1.14, 1.16, 0.55);
  core.rotation.z = -0.78;
  g.add(core);

  addSplashBubbles(g, 0.82, 0.86, 0.55);
  return g;
}

// ATTEMPT 3: Hero Waterfall Arc Pour (Oversized Can High-Right -> Curved Waterfall into Rear Deck)
function buildAttempt3(): THREE.Group {
  const g = new THREE.Group();
  const can = buildSoloCan(1.36);
  can.position.set(1.85, 2.75, 0.45);
  can.rotation.set(0.15, 0.15, 2.25);
  g.add(can);

  // Curved multi-segment waterfall arc from can mouth -> center rear deck
  const arcPts: Array<[number, number, number, number]> = [
    [1.22, 2.42, 0.08, -1.15],
    [0.86, 2.18, 0.12, -0.78],
    [0.54, 1.78, 0.15, -0.45],
    [0.34, 1.32, 0.19, -0.2],
  ];
  for (const [ax, ay, rad, rz] of arcPts) {
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.82, rad * 1.12, 0.54, 8), fizzStreamMat);
    seg.position.set(ax, ay, 0.45);
    seg.rotation.z = rz;
    g.add(seg);

    const inner = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.4, rad * 0.55, 0.5, 6), fizzFoamMat);
    inner.position.set(ax, ay, 0.45);
    inner.rotation.z = rz;
    g.add(inner);
  }

  addSplashBubbles(g, 0.22, 0.96, 0.45);
  return g;
}

function mountAttempt(containerId: string, pourEffect: THREE.Group): void {
  const el = document.getElementById(containerId);
  if (!el) return;

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(el.clientWidth, el.clientHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  el.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#D8E7B8");

  // Match the exact behind-the-car chase camera view!
  const camera = new THREE.PerspectiveCamera(54, el.clientWidth / el.clientHeight, 0.1, 150);
  camera.position.set(0, 3.6, 7.6);
  camera.lookAt(0.35, 1.35, -0.4);

  scene.add(new THREE.HemisphereLight("#EBF5FF", "#8FA85A", 1.0));
  const key = new THREE.DirectionalLight("#FFF7E0", 1.35);
  key.position.set(12, 22, 10);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -8;
  key.shadow.camera.right = 8;
  key.shadow.camera.top = 8;
  key.shadow.camera.bottom = -8;
  scene.add(key);

  // Asphalt road + grass shoulders
  const grass = new THREE.Mesh(
    new THREE.PlaneGeometry(80, 80),
    new THREE.MeshStandardMaterial({ color: "#A4C36A", roughness: 0.92, flatShading: true })
  );
  grass.rotation.x = -Math.PI / 2;
  grass.position.y = -0.02;
  scene.add(grass);

  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 80),
    new THREE.MeshStandardMaterial({ color: "#525B66", roughness: 0.9, flatShading: true })
  );
  road.rotation.x = -Math.PI / 2;
  road.receiveShadow = true;
  scene.add(road);

  const rig = createPlaceholderCarRig("wedge_gt", "#C92A2A", "#FF5A26", "#F7F7F2");
  scene.add(rig.root);
  scene.add(pourEffect);

  // Subtle living bob while displaying live
  let t = 0;
  function animate(): void {
    requestAnimationFrame(animate);
    t += 0.04;
    pourEffect.position.y = Math.sin(t * 2.2) * 0.04;
    renderer.render(scene, camera);
  }
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

mountAttempt("attempt-1", buildAttempt1());
mountAttempt("attempt-2", buildAttempt2());
mountAttempt("attempt-3", buildAttempt3());
