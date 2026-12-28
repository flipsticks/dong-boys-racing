import * as THREE from "three";

/**
 * Interactive 5-panel Three.js showcase comparing 5 distinct low-poly
 * Bunnings Snag iterations under the game's exact daylight lighting & asphalt.
 */

const breadSoftMat = new THREE.MeshStandardMaterial({
  color: "#FFFDF7",
  roughness: 0.82,
  flatShading: true,
});
const breadCrustMat = new THREE.MeshStandardMaterial({
  color: "#D49B54",
  roughness: 0.85,
  flatShading: true,
});
// Appetizing warm terracotta/paprika grilled pork-beef BBQ snag (NOT muddy dark brown!)
const snagRosyMat = new THREE.MeshStandardMaterial({
  color: "#C8523B",
  roughness: 0.48,
  flatShading: true,
});
const snagWarmMat = new THREE.MeshStandardMaterial({
  color: "#D15D3E",
  roughness: 0.44,
  flatShading: true,
});
const grillMarkMat = new THREE.MeshStandardMaterial({
  color: "#7A2E1D",
  roughness: 0.72,
  flatShading: true,
});
const ketchupMat = new THREE.MeshStandardMaterial({
  color: "#EF233C",
  roughness: 0.25,
  flatShading: true,
});
const mustardMat = new THREE.MeshStandardMaterial({
  color: "#FACC15",
  roughness: 0.3,
  flatShading: true,
});
const onionIvoryMat = new THREE.MeshStandardMaterial({
  color: "#FEF3C7",
  roughness: 0.32,
  flatShading: true,
});
const onionGoldenMat = new THREE.MeshStandardMaterial({
  color: "#FBBF24",
  roughness: 0.35,
  flatShading: true,
});
const onionSlickMat = new THREE.MeshStandardMaterial({
  color: "#FDE68A",
  roughness: 0.18,
  transparent: true,
  opacity: 0.3,
  depthWrite: false,
});
const napkinWhiteMat = new THREE.MeshStandardMaterial({
  color: "#F8FAFC",
  roughness: 0.78,
  flatShading: true,
});
const bunningsGreenMat = new THREE.MeshStandardMaterial({
  color: "#0D5257",
  roughness: 0.55,
  flatShading: true,
});
const bunningsRedMat = new THREE.MeshStandardMaterial({
  color: "#D92D20",
  roughness: 0.5,
  flatShading: true,
});
const woodStickMat = new THREE.MeshStandardMaterial({
  color: "#E7CBA2",
  roughness: 0.8,
  flatShading: true,
});

function createFoldedBread(length = 1.45, cradleAngle = 0.72, widthHalf = 0.78): THREE.Group {
  // True V-cradle folded upward (`\/`) hinged cleanly along the bottom center crease!
  const g = new THREE.Group();
  for (const side of [-1, 1]) {
    const hinge = new THREE.Group();
    hinge.position.set(0, 0.08, 0);
    // Positive Z rotation lifts +X up; negative Z rotation lifts -X up -> V-shaped cradle!
    hinge.rotation.z = side * cradleAngle;

    const slice = new THREE.Mesh(new THREE.BoxGeometry(widthHalf, 0.12, length), breadSoftMat);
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
    g.add(hinge);
  }
  return g;
}

function createCleanSausage(
  radius = 0.24,
  length = 1.85,
  mat = snagRosyMat,
  withMustard = true
): THREE.Group {
  const g = new THREE.Group();
  // Smooth low-poly CapsuleGeometry for a plump appetizing BBQ sausage
  const capGeo = new THREE.CapsuleGeometry(radius, length - radius * 2, 5, 10);
  capGeo.rotateX(Math.PI / 2);
  const body = new THREE.Mesh(capGeo, mat);
  body.castShadow = true;
  g.add(body);

  // Subtle crisp angled grill char marks hugging the top of the snag
  for (const zOff of [-0.46, 0, 0.46]) {
    const mark = new THREE.Mesh(new THREE.BoxGeometry(radius * 1.28, 0.03, 0.08), grillMarkMat);
    mark.position.set(0, radius - 0.015, zOff);
    mark.rotation.y = 0.35;
    g.add(mark);
  }

  // Sleek red tomato sauce zigzag ribbon hugging the sausage top
  const pts = [-0.54, -0.27, 0, 0.27, 0.54];
  pts.forEach((z, idx) => {
    const seg = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.042, 0.31), ketchupMat);
    seg.position.set(idx % 2 === 0 ? -0.045 : 0.045, radius + 0.012, z);
    seg.rotation.y = idx % 2 === 0 ? 0.42 : -0.42;
    g.add(seg);
  });

  // Optional golden mustard zigzag hugging alongside the tomato sauce
  if (withMustard) {
    const mPts = [-0.4, -0.13, 0.13, 0.4];
    mPts.forEach((z, idx) => {
      const seg = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.038, 0.28), mustardMat);
      seg.position.set(idx % 2 === 0 ? 0.06 : -0.06, radius + 0.015, z);
      seg.rotation.y = idx % 2 === 0 ? -0.4 : 0.4;
      g.add(seg);
    });
  }

  return g;
}

function createOnionRing(radius = 0.26, tube = 0.06, golden = false): THREE.Mesh {
  const geo = new THREE.TorusGeometry(radius, tube, 5, 12);
  geo.rotateX(Math.PI / 2);
  const mesh = new THREE.Mesh(geo, golden ? onionGoldenMat : onionIvoryMat);
  // Slightly flattened so they read like real sautéed sliced onion rings lying flat
  mesh.scale.y = 0.55;
  mesh.castShadow = true;
  return mesh;
}

// OPTION 1: Classic Aussie BBQ Snag + Bright Spilled Onion Rings
function buildOption1(): THREE.Group {
  const g = new THREE.Group();

  const slickGeo = new THREE.CircleGeometry(1.42, 14);
  slickGeo.rotateX(-Math.PI / 2);
  const slick = new THREE.Mesh(slickGeo, onionSlickMat);
  slick.position.y = 0.02;
  g.add(slick);

  const snagHolder = new THREE.Group();
  snagHolder.position.y = 0.04;
  snagHolder.rotation.y = 0.42;
  snagHolder.add(createFoldedBread(1.42, 0.68, 0.78));

  const snag = createCleanSausage(0.24, 1.92, snagRosyMat, true);
  snag.position.set(0, 0.36, 0);
  snagHolder.add(snag);

  // Tucked bright onion rings peeking from under the snag inside the bread cradle
  for (const [x, z, gold] of [
    [-0.18, -0.46, false],
    [0.18, 0.08, true],
    [-0.16, 0.56, false],
  ] as Array<[number, number, boolean]>) {
    const r = createOnionRing(0.18, 0.045, gold);
    r.position.set(x, 0.32, z);
    r.rotation.z = x > 0 ? 0.35 : -0.35;
    snagHolder.add(r);
  }
  g.add(snagHolder);

  // Clean pale-ivory & golden onion rings spilled around the base
  const rings: Array<[number, number, number, boolean]> = [
    [0.85, 0.52, 0.26, false],
    [0.98, -0.2, 0.22, true],
    [-0.86, 0.44, 0.25, true],
    [-0.78, -0.52, 0.23, false],
    [0.2, 0.98, 0.24, false],
    [0.48, -0.88, 0.21, true],
  ];
  for (const [x, z, rad, gold] of rings) {
    const ring = createOnionRing(rad, 0.06, gold);
    ring.position.set(x, 0.07, z);
    g.add(ring);
  }
  return g;
}

// OPTION 2: Bunnings Paper Napkin Cradle + Fanned Onion Rings
function buildOption2(): THREE.Group {
  const g = new THREE.Group();

  const holder = new THREE.Group();
  holder.position.y = 0.04;
  holder.rotation.y = 0.35;

  // Crisp folded white paper napkin V-cradle with Bunnings green & red edge stripes
  for (const side of [-1, 1]) {
    const flap = new THREE.Group();
    flap.position.set(0, 0.03, 0);
    flap.rotation.z = side * 0.56;
    const paper = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.055, 1.58), napkinWhiteMat);
    paper.position.x = side * 0.48;
    paper.castShadow = true;
    flap.add(paper);

    const greenStripe = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.065, 1.59), bunningsGreenMat);
    greenStripe.position.x = side * 0.82;
    flap.add(greenStripe);

    const redStripe = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.068, 1.59), bunningsRedMat);
    redStripe.position.x = side * 0.66;
    flap.add(redStripe);

    holder.add(flap);
  }

  const bread = createFoldedBread(1.36, 0.72, 0.72);
  bread.position.y = 0.06;
  holder.add(bread);

  const snag = createCleanSausage(0.24, 1.88, snagWarmMat, false);
  snag.position.set(0, 0.42, 0);
  holder.add(snag);
  g.add(holder);

  // Fan of glossy golden/ivory onion rings spilling out from the front of the napkin
  const fan: Array<[number, number, number, boolean]> = [
    [0.52, 0.92, 0.27, false],
    [0.95, 0.45, 0.24, true],
    [0.05, 1.08, 0.25, true],
    [-0.55, 0.85, 0.26, false],
    [-0.92, 0.32, 0.22, true],
  ];
  for (const [x, z, rad, gold] of fan) {
    const ring = createOnionRing(rad, 0.062, gold);
    ring.position.set(x, 0.07, z);
    g.add(ring);
  }
  return g;
}

// OPTION 3: Big Slippery Onion Ring Trap (Snag perched on a chunky cluster of onion rings!)
function buildOption3(): THREE.Group {
  const g = new THREE.Group();

  const slickGeo = new THREE.CircleGeometry(1.62, 16);
  slickGeo.rotateX(-Math.PI / 2);
  const slick = new THREE.Mesh(slickGeo, onionSlickMat);
  slick.position.y = 0.02;
  g.add(slick);

  // Oversized, super-readable overlapping onion rings forming the slip zone
  const bigRings: Array<[number, number, number, number, boolean]> = [
    [0.72, 0.58, 0.42, 0.085, false],
    [-0.78, 0.54, 0.4, 0.085, true],
    [0.88, -0.42, 0.38, 0.08, true],
    [-0.75, -0.58, 0.41, 0.085, false],
    [0.05, 0.98, 0.36, 0.08, false],
    [-0.08, -0.96, 0.35, 0.08, true],
  ];
  for (const [x, z, rad, tube, gold] of bigRings) {
    const ring = createOnionRing(rad, tube, gold);
    ring.position.set(x, 0.09, z);
    g.add(ring);
  }

  // Snag in folded bread perched on top of the oversized onion ring bed
  const snagTop = new THREE.Group();
  snagTop.position.set(0, 0.12, 0);
  snagTop.rotation.set(0.05, 0.45, -0.04);
  snagTop.add(createFoldedBread(1.38, 0.68, 0.74));

  const snag = createCleanSausage(0.24, 1.86, snagRosyMat, true);
  snag.position.set(0, 0.36, 0);
  snagTop.add(snag);
  g.add(snagTop);

  return g;
}

// OPTION 4: Bunnings-Green BBQ Paper Tray + Snag + Spilling Onions
function buildOption4(): THREE.Group {
  const g = new THREE.Group();

  const trayGroup = new THREE.Group();
  trayGroup.rotation.y = 0.3;

  // Classic Bunnings dark-green cardboard BBQ boat tray with white inner liner
  const trayBase = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.12, 2.05), bunningsGreenMat);
  trayBase.position.y = 0.08;
  trayBase.castShadow = true;
  trayBase.receiveShadow = true;
  trayGroup.add(trayBase);

  const trayLiner = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.04, 1.88), napkinWhiteMat);
  trayLiner.position.y = 0.15;
  trayGroup.add(trayLiner);

  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.34, 2.08), bunningsGreenMat);
    wall.position.set(side * 0.78, 0.22, 0);
    wall.rotation.z = -side * 0.28;
    wall.castShadow = true;
    trayGroup.add(wall);
  }
  for (const zEnd of [-1, 1]) {
    const endWall = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.3, 0.1), bunningsGreenMat);
    endWall.position.set(0, 0.2, zEnd * 1.02);
    endWall.rotation.x = zEnd * 0.24;
    trayGroup.add(endWall);
  }
  // Red accent trim band on front of tray
  const redTrim = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.09, 0.12), bunningsRedMat);
  redTrim.position.set(0, 0.26, 1.05);
  trayGroup.add(redTrim);

  // Folded bread + appetizing snag nestled inside the tray
  const bread = createFoldedBread(1.42, 0.64, 0.66);
  bread.position.y = 0.16;
  trayGroup.add(bread);

  const snag = createCleanSausage(0.24, 1.88, snagWarmMat, true);
  snag.position.set(0, 0.5, 0);
  trayGroup.add(snag);
  g.add(trayGroup);

  // Golden & ivory onion rings tumbling out over the rim onto the asphalt
  const spill: Array<[number, number, number, boolean]> = [
    [0.98, 0.65, 0.27, false],
    [1.15, 0.05, 0.24, true],
    [-0.95, 0.72, 0.25, true],
    [-1.12, -0.25, 0.23, false],
    [0.25, 1.32, 0.26, false],
    [-0.35, 1.24, 0.22, true],
  ];
  for (const [x, z, rad, gold] of spill) {
    const ring = createOnionRing(rad, 0.062, gold);
    ring.position.set(x, 0.07, z);
    g.add(ring);
  }
  return g;
}

// OPTION 5: Stylized Comic Arcade Snag Boat + Mini Bunnings Green Flag
function buildOption5(): THREE.Group {
  const g = new THREE.Group();

  const slickGeo = new THREE.CircleGeometry(1.5, 14);
  slickGeo.rotateX(-Math.PI / 2);
  const slick = new THREE.Mesh(slickGeo, onionSlickMat);
  slick.position.y = 0.02;
  g.add(slick);

  const boat = new THREE.Group();
  boat.position.y = 0.04;
  boat.rotation.y = 0.35;

  // Chunkier upright taco-style white bread boat cradling the plump snag
  const bread = createFoldedBread(1.48, 0.92, 0.82);
  bread.position.y = 0.06;
  boat.add(bread);

  const snag = createCleanSausage(0.27, 1.98, snagWarmMat, true);
  snag.position.set(0, 0.48, 0);
  boat.add(snag);

  // Cute mini wooden toothpick skewer with a Bunnings-green & red pennant flag
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.88, 6), woodStickMat);
  pole.position.set(0.04, 0.94, -0.1);
  pole.rotation.z = -0.1;
  pole.castShadow = true;
  boat.add(pole);

  const flagGreen = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.3, 0.045), bunningsGreenMat);
  flagGreen.position.set(0.38, 1.2, -0.1);
  flagGreen.castShadow = true;
  boat.add(flagGreen);

  const flagRed = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.075, 0.055), bunningsRedMat);
  flagRed.position.set(0.38, 1.07, -0.1);
  boat.add(flagRed);

  g.add(boat);

  // Crisp bright onion rings bursting around the base
  const rings: Array<[number, number, number, boolean]> = [
    [0.86, 0.62, 0.28, false],
    [-0.82, 0.64, 0.26, true],
    [0.92, -0.45, 0.25, true],
    [-0.88, -0.48, 0.27, false],
    [0.08, 1.04, 0.26, false],
  ];
  for (const [x, z, rad, gold] of rings) {
    const ring = createOnionRing(rad, 0.068, gold);
    ring.position.set(x, 0.075, z);
    g.add(ring);
  }
  return g;
}

function mountPanel(containerId: string, model: THREE.Group): void {
  const el = document.getElementById(containerId);
  if (!el) return;

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(el.clientWidth, el.clientHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  el.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#C9D9A7");

  const camera = new THREE.PerspectiveCamera(42, el.clientWidth / el.clientHeight, 0.1, 100);
  camera.position.set(2.55, 2.5, 3.3);
  camera.lookAt(0, 0.58, 0.05);

  const hemi = new THREE.HemisphereLight("#F0F8FF", "#8FA85A", 1.05);
  scene.add(hemi);

  const key = new THREE.DirectionalLight("#FFF7E0", 1.4);
  key.position.set(5, 9, 5);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 25;
  key.shadow.camera.left = -3.5;
  key.shadow.camera.right = 3.5;
  key.shadow.camera.top = 3.5;
  key.shadow.camera.bottom = -3.5;
  key.shadow.bias = -0.0005;
  scene.add(key);

  // In-game paved road asphalt disc + meadow grass surround
  const grass = new THREE.Mesh(
    new THREE.PlaneGeometry(30, 30),
    new THREE.MeshStandardMaterial({ color: "#A4C36A", roughness: 0.92, flatShading: true })
  );
  grass.rotation.x = -Math.PI / 2;
  grass.position.y = -0.02;
  scene.add(grass);

  const road = new THREE.Mesh(
    new THREE.CylinderGeometry(2.8, 2.8, 0.04, 24),
    new THREE.MeshStandardMaterial({ color: "#525B66", roughness: 0.9, flatShading: true })
  );
  road.position.y = -0.02;
  road.receiveShadow = true;
  scene.add(road);

  scene.add(model);

  // Subtle slow turntable rotation so it also looks awesome live in-browser
  let angle = 0;
  function animate(): void {
    requestAnimationFrame(animate);
    angle += 0.006;
    model.rotation.y = Math.sin(angle) * 0.38;
    renderer.render(scene, camera);
  }
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

mountPanel("slot-1", buildOption1());
mountPanel("slot-2", buildOption2());
mountPanel("slot-3", buildOption3());
mountPanel("slot-4", buildOption4());
mountPanel("slot-5", buildOption5());
