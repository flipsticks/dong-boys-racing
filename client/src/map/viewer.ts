/**
 * Standalone interactive viewer for Belvoir Park Playground (`client/map-viewer.html`).
 * Uses the exact lighting, sky, fog, and DPR cap from `STYLE_GUIDE.md`.
 */

import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { buildBelvoirParkMap, buildWodongaCbdHdMap, buildWodongaCbdMap } from "./index";
import type { BuiltMap } from "./types";

type CameraMode = "orbit" | "topdown" | "flyover" | "lap";
type MapId = "wodonga-cbd" | "belvoir-park" | "wodonga-cbd-hd";

interface ZonePreset {
  pos: [number, number, number];
  target: [number, number, number];
  fov?: number;
}

const ZONE_PRESETS: Record<string, ZonePreset> = {
  // Wodonga CBD Full 3D Grand Tour presets
  hd_high_street: { pos: [78, 9, 158], target: [26, 4, 72], fov: 54 },
  hd_elgin_east: { pos: [18, 12, 8], target: [148, 4, -5], fov: 54 },
  hd_church_rab: { pos: [-122, 16, -214], target: [-186, 3, -210], fov: 54 },
  hd_smythe_aldi: { pos: [-372, 22, 118], target: [-470, 4, 195], fov: 54 },
  hd_lawrence_oval: { pos: [298, 28, 448], target: [228, 4, 378], fov: 54 },
  hd_aerial: { pos: [-160, 420, 480], target: [-160, 0, 140], fov: 52 },
  // Wodonga CBD Circuit presets
  watertower: { pos: [-112, 34, 286], target: [-64, 6, 222] },
  high_south: { pos: [-96, 22, 165], target: [-74, 3, 75] },
  high_north: { pos: [-102, 24, -45], target: [-78, 4, -145] },
  elgin: { pos: [-40, 26, -150], target: [28, 4, -165] },
  palm_rab: { pos: [145, 28, -72], target: [108, 3, -110] },
  hovell_civic: { pos: [-44, 30, 128], target: [24, 5, 138] },
  // Belvoir Park Playground — 8-Angle Street-View & Ground-Truth Inspection Suite
  photo_vista: { pos: [-25.8, 2.95, 6.9], target: [-9.0, 1.5, -3.5], fov: 56 },
  sv_north_ramp: { pos: [-12.2, 6.6, -1.2], target: [-18.2, 1.4, -9.2], fov: 50 },
  sv_nw_tower: { pos: [-9.0, 1.85, -3.5], target: [-16.2, 1.9, -6.6], fov: 56 },
  sv_ne_pavilion: { pos: [-10.8, 1.75, -9.2], target: [-3.5, 1.8, -18.0], fov: 56 },
  sv_east_toddler: { pos: [-1.8, 1.75, 1.2], target: [-15.8, 1.7, -1.8], fov: 56 },
  sv_west_boardwalk: { pos: [-14.2, 1.75, -0.5], target: [-25.5, 1.7, 2.2], fov: 56 },
  sv_main_fort_east: { pos: [-7.5, 1.75, 0.5], target: [-17.0, 2.2, 8.8], fov: 56 },
  stage1_aerial: { pos: [-13.5, 58, -1.5], target: [-13.5, 0, -2.0], fov: 50 },
  // Belvoir Park Playground — Park Zone Presets
  stage2: { pos: [-112, 24, 2], target: [-86, 2.5, -20] },
  creek: { pos: [-72, 22, 28], target: [-52, 1.5, -6] },
  stage1: { pos: [12, 22, 20], target: [-10, 1.8, -4] },
  south: { pos: [-8, 22, 66], target: [-32, 1.5, 38] },
  garden: { pos: [38, 22, -46], target: [18.6, 0.5, -71] },
  carpark: { pos: [92, 28, -8], target: [62, 1.0, -24] },
};

const BELVOIR_STAGE1_INSPECT_ZONES = new Set([
  "photo_vista",
  "sv_north_ramp",
  "sv_nw_tower",
  "sv_ne_pavilion",
  "sv_east_toddler",
  "sv_west_boardwalk",
  "sv_main_fort_east",
  "stage1_aerial",
]);

const canvas = document.getElementById("app") as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

// Exact STYLE_GUIDE.md atmosphere
const scene = new THREE.Scene();
scene.background = new THREE.Color("#D8E7B8");
const fog = new THREE.Fog("#D8E5B8", 130, 380);
scene.fog = fog;

const camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.25, 900);
camera.position.set(-34, 88, 126);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.target.set(-34, 0, 8);
// Allow eye-level street-view cameras to look slightly upward at towers/forts
controls.maxPolarAngle = Math.PI * 0.62;
controls.update();

// Exact STYLE_GUIDE.md lighting
const hemi = new THREE.HemisphereLight("#EBF5FF", "#8FA85A", 0.95);
scene.add(hemi);

const sun = new THREE.DirectionalLight("#FFF7E0", 1.35);
sun.position.set(85, 120, 65);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 20;
sun.shadow.camera.far = 360;
const d = 135;
sun.shadow.camera.left = -d;
sun.shadow.camera.right = d;
sun.shadow.camera.top = d;
sun.shadow.camera.bottom = -d;
sun.shadow.bias = -0.0003;
sun.shadow.normalBias = 0.04;
scene.add(sun);
scene.add(sun.target);

function updateShadowFrustum(centerX: number, centerZ: number, halfExtent: number) {
  sun.target.position.set(centerX * worldScale, 0, centerZ * worldScale);
  sun.position.set((centerX + 70) * worldScale, 115 * worldScale, (centerZ + 55) * worldScale);
  const s = halfExtent * worldScale;
  sun.shadow.camera.left = -s;
  sun.shadow.camera.right = s;
  sun.shadow.camera.top = s;
  sun.shadow.camera.bottom = -s;
  sun.shadow.camera.updateProjectionMatrix();
  sun.target.updateMatrixWorld();
}

// State
let activeMap: MapId = "wodonga-cbd";
let worldScale = 1.0;
let trackWidthScale = 1.0;
let cameraMode: CameraMode = "orbit";
let builtMap: BuiltMap | null = null;

// Debug overlay groups
const grpTrack = new THREE.Group();
const grpPads = new THREE.Group();
const grpColliders = new THREE.Group();
const grpSurface = new THREE.Group();
grpTrack.visible = false;
grpPads.visible = false;
grpColliders.visible = false;
grpSurface.visible = false;
scene.add(grpTrack, grpPads, grpColliders, grpSurface);

function clearGroup(g: THREE.Group) {
  while (g.children.length > 0) {
    const child = g.children.pop()!;
    if ((child as THREE.Mesh).geometry) (child as THREE.Mesh).geometry.dispose();
    const mat = (child as THREE.Mesh).material;
    if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
    else if (mat) mat.dispose();
  }
}

function buildDebugOverlays(map: BuiltMap) {
  clearGroup(grpTrack);
  clearGroup(grpPads);
  clearGroup(grpColliders);
  clearGroup(grpSurface);

  const track = map.track;
  const ws = worldScale;

  // 1. Track spline + checkpoints
  const pts = track.waypoints.map((w) => new THREE.Vector3(w.x, w.y + 0.35 * ws, w.z));
  pts.push(pts[0].clone());
  const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
  const lineMat = new THREE.LineBasicMaterial({ color: 0xff5a26 });
  grpTrack.add(new THREE.Line(lineGeo, lineMat));

  const cpMatNorm = new THREE.MeshBasicMaterial({ color: 0x2563eb, transparent: true, opacity: 0.45, side: THREE.DoubleSide });
  const cpMatFin = new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.65, side: THREE.DoubleSide });
  for (const cp of track.checkpoints) {
    const geo = new THREE.PlaneGeometry(cp.width, 2.8 * ws);
    const mesh = new THREE.Mesh(geo, cp.isFinishLine ? cpMatFin : cpMatNorm);
    mesh.position.set(cp.center.x, cp.center.y + 1.45 * ws, cp.center.z);
    mesh.rotation.y = Math.atan2(cp.forward.x, cp.forward.z);
    grpTrack.add(mesh);
  }

  // 2. Start grid slots & item pads (batched InstancedMesh = 2 draw calls)
  const dbgDummy = new THREE.Object3D();
  const slotGeo = new THREE.BoxGeometry(1.8 * ws, 0.45 * ws, 3.6 * ws);
  const slotIm = new THREE.InstancedMesh(slotGeo, new THREE.MeshBasicMaterial({ color: 0x16a34a }), track.startSlots.length);
  track.startSlots.forEach((slot, i) => {
    dbgDummy.position.set(slot.position.x, slot.position.y + 0.25 * ws, slot.position.z);
    dbgDummy.rotation.set(0, slot.yaw, 0);
    dbgDummy.scale.set(1, 1, 1);
    dbgDummy.updateMatrix();
    slotIm.setMatrixAt(i, dbgDummy.matrix);
  });
  slotIm.instanceMatrix.needsUpdate = true;
  grpPads.add(slotIm);

  const padGeo = new THREE.BoxGeometry(1.0 * ws, 1.0 * ws, 1.0 * ws);
  const padIm = new THREE.InstancedMesh(padGeo, new THREE.MeshBasicMaterial({ color: 0xf59e0b }), track.itemPads.length);
  track.itemPads.forEach((pad, i) => {
    dbgDummy.position.set(pad.position.x, pad.position.y, pad.position.z);
    dbgDummy.rotation.set(0.4, 0.7, 0.2);
    dbgDummy.scale.set(1, 1, 1);
    dbgDummy.updateMatrix();
    padIm.setMatrixAt(i, dbgDummy.matrix);
  });
  padIm.instanceMatrix.needsUpdate = true;
  grpPads.add(padIm);

  // 3. Colliders (batched InstancedMesh = 1 draw call for all circles + 1 for segments)
  const circles = track.colliders.filter((c) => c.kind === "circle");
  if (circles.length > 0) {
    const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 8);
    const cylIm = new THREE.InstancedMesh(cylGeo, new THREE.MeshBasicMaterial({ color: 0xdc2626, wireframe: true }), circles.length);
    circles.forEach((col, i) => {
      if (col.kind !== "circle") return;
      dbgDummy.position.set(col.x, map.getGroundHeightAt(col.x, col.z) + col.height * 0.5, col.z);
      dbgDummy.rotation.set(0, 0, 0);
      dbgDummy.scale.set(col.radius, col.height, col.radius);
      dbgDummy.updateMatrix();
      cylIm.setMatrixAt(i, dbgDummy.matrix);
    });
    cylIm.instanceMatrix.needsUpdate = true;
    grpColliders.add(cylIm);
  }
  const sMat = new THREE.LineBasicMaterial({ color: 0xef4444 });
  const segPts: THREE.Vector3[] = [];
  for (const col of track.colliders) {
    if (col.kind !== "segment") continue;
    const y1 = map.getGroundHeightAt(col.x1, col.z1) + 0.5 * ws;
    const y2 = map.getGroundHeightAt(col.x2, col.z2) + 0.5 * ws;
    segPts.push(new THREE.Vector3(col.x1, y1, col.z1), new THREE.Vector3(col.x2, y2, col.z2));
  }
  if (segPts.length > 0) {
    grpColliders.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(segPts), sMat));
  }

  // 4. Surface grid overlay (sampled every 4m for visual debugging)
  const step = 4.0 * ws;
  const minX = track.bounds.minX;
  const maxX = track.bounds.maxX;
  const minZ = track.bounds.minZ;
  const maxZ = track.bounds.maxZ;
  const cellGeo = new THREE.PlaneGeometry(step * 0.88, step * 0.88);
  cellGeo.rotateX(-Math.PI / 2);
  const cols = Math.floor((maxX - minX) / step);
  const rows = Math.floor((maxZ - minZ) / step);
  const total = cols * rows;
  const im = new THREE.InstancedMesh(
    cellGeo,
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false }),
    total
  );
  const surfColor = new THREE.Color();
  const dummy = new THREE.Object3D();
  const colorMap: Record<string, number> = {
    grass: 0x65a30d,
    path_paved: 0xd1d5db,
    path_dirt: 0x92400e,
    boardwalk: 0x7c2d12,
    sand_playground: 0xfbbf24,
    water_oob: 0x0284c7,
  };
  let idx = 0;
  for (let rz = 0; rz < rows; rz++) {
    for (let cx = 0; cx < cols; cx++) {
      const x = minX + cx * step;
      const z = minZ + rz * step;
      const surf = map.getSurfaceAt(x, z);
      const y = map.getGroundHeightAt(x, z) + 0.14 * ws;
      dummy.position.set(x, y, z);
      dummy.updateMatrix();
      im.setMatrixAt(idx, dummy.matrix);
      surfColor.setHex(colorMap[surf] ?? 0xffffff);
      im.setColorAt(idx, surfColor);
      idx++;
    }
  }
  im.instanceMatrix.needsUpdate = true;
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
  grpSurface.add(im);
}

function rebuildMap() {
  if (builtMap) {
    scene.remove(builtMap.root);
    builtMap.dispose();
  }
  builtMap =
    activeMap === "wodonga-cbd-hd"
      ? buildWodongaCbdHdMap({ scale: { worldScale, trackWidthScale } })
      : activeMap === "wodonga-cbd"
      ? buildWodongaCbdMap({ scale: { worldScale, trackWidthScale } })
      : buildBelvoirParkMap({ scale: { worldScale, trackWidthScale } });
  scene.add(builtMap.root);
  if (activeMap === "belvoir-park") {
    scene.background = new THREE.Color("#7BC1F4");
    fog.color.set("#B8DDF6");
    fog.near = 145 * worldScale;
    fog.far = 420 * worldScale;
    hemi.color.set("#F4F9FF");
    hemi.groundColor.set("#D9C9A3");
    hemi.intensity = 1.3;
    sun.intensity = 1.45;
    renderer.toneMappingExposure = 1.12;
    camera.far = 900;
    camera.updateProjectionMatrix();
    updateShadowFrustum(-25, -4, 105);
  } else if (activeMap === "wodonga-cbd-hd") {
    scene.background = new THREE.Color("#BFDDF5");
    fog.color.set("#D2E5F3");
    fog.near = 340 * worldScale;
    fog.far = 1150 * worldScale;
    hemi.color.set("#F7FBFF");
    hemi.groundColor.set("#94A3B4");
    hemi.intensity = 1.28;
    sun.intensity = 1.48;
    renderer.toneMappingExposure = 1.08;
    camera.far = 1600;
    camera.updateProjectionMatrix();
    updateShadowFrustum(-150, 140, 220);
  } else {
    scene.background = new THREE.Color("#D8E7B8");
    fog.color.set("#D8E5B8");
    fog.near = 240 * worldScale;
    fog.far = 760 * worldScale;
    hemi.color.set("#EBF5FF");
    hemi.groundColor.set("#8FA85A");
    hemi.intensity = 0.95;
    sun.intensity = 1.35;
    renderer.toneMappingExposure = 1.0;
    camera.far = 900;
    camera.updateProjectionMatrix();
    updateShadowFrustum(0, 0, 135);
  }
  buildDebugOverlays(builtMap);
  updateStaticStats();
}

const elFps = document.getElementById("stFps")!;
const elCalls = document.getElementById("stCalls")!;
const elBudget = document.getElementById("stBudget")!;
const elTris = document.getElementById("stTris")!;
const elInst = document.getElementById("stInst")!;
const elLen = document.getElementById("stLen")!;

function updateStaticStats() {
  if (!builtMap) return;
  elInst.textContent = builtMap.stats.instanceCount.toLocaleString();
  elLen.textContent = `${builtMap.track.totalLengthMeters.toFixed(0)} m`;
}

function setCameraPose(
  px: number,
  py: number,
  pz: number,
  tx: number,
  ty: number,
  tz: number
) {
  // Flush any residual OrbitControls damping/velocity before teleporting
  const prevDamping = controls.enableDamping;
  controls.enableDamping = false;
  controls.update();
  camera.position.set(px, py, pz);
  controls.target.set(tx, ty, tz);
  controls.update();
  controls.enableDamping = prevDamping;
}

function setActiveZoneButton(zoneKey: string | null) {
  document.querySelectorAll<HTMLButtonElement>("button[data-zone]").forEach((btn) => {
    btn.classList.toggle("active", zoneKey !== null && btn.dataset.zone === zoneKey);
  });
}

function setCameraMode(mode: CameraMode) {
  cameraMode = mode;
  document.querySelectorAll<HTMLButtonElement>("button[data-cam]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.cam === mode);
  });
  if (mode !== "orbit") {
    setActiveZoneButton(null);
  }
  if (mode === "topdown") {
    camera.fov = 52;
    camera.updateProjectionMatrix();
    if (activeMap === "wodonga-cbd-hd") {
      setCameraPose(-180 * worldScale, 980 * worldScale, 200.5 * worldScale, -180 * worldScale, 0, 200 * worldScale);
    } else if (activeMap === "wodonga-cbd") {
      setCameraPose(5 * worldScale, 460 * worldScale, 25.5 * worldScale, 5 * worldScale, 0, 25 * worldScale);
    } else {
      setCameraPose(-34 * worldScale, 175 * worldScale, 12.5 * worldScale, -34 * worldScale, 0, 12 * worldScale);
    }
  } else if (mode === "orbit") {
    controls.enableDamping = true;
  }
}

function setActiveMap(mapId: MapId) {
  activeMap = mapId;
  document.querySelectorAll<HTMLButtonElement>("button[data-map]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.map === mapId);
  });
  setCameraMode("orbit");
  const titleEl = document.getElementById("hudTitle");
  const subEl = document.getElementById("hudSub");
  const zonesEl = document.getElementById("zoneButtons");
  if (mapId === "wodonga-cbd-hd") {
    if (titleEl) titleEl.textContent = "Wodonga CBD — Full 3D";
    if (subEl) subEl.textContent = "3.47 km Grand Tour · 8 Streets · 5 Roundabouts";
    if (zonesEl) {
      zonesEl.innerHTML = `
        <button data-zone="hd_high_street" class="zone-featured">High St Shopfronts (Street)</button>
        <button data-zone="hd_elgin_east">Elgin Blvd &amp; Henri's</button>
        <button data-zone="hd_church_rab">Church St Roundabout</button>
        <button data-zone="hd_smythe_aldi">Smythe St &amp; ALDI</button>
        <button data-zone="hd_lawrence_oval">Lawrence Oval Roundabout</button>
        <button data-zone="hd_aerial">Full City Aerial</button>
      `;
    }
    camera.fov = 54;
    camera.updateProjectionMatrix();
    setCameraPose(78 * worldScale, 9 * worldScale, 158 * worldScale, 26 * worldScale, 4 * worldScale, 72 * worldScale);
  } else if (mapId === "wodonga-cbd") {
    if (titleEl) titleEl.textContent = "Wodonga CBD Circuit";
    if (subEl) subEl.textContent = "High St · Elgin Blvd · Hovell St · Lawrence St Roundabout";
    if (zonesEl) {
      zonesEl.innerHTML = `
        <button data-zone="watertower">Water Tower &amp; Roundabout</button>
        <button data-zone="high_south">High St South &amp; Post</button>
        <button data-zone="high_north">High St North &amp; Plaza</button>
        <button data-zone="elgin">Elgin Blvd &amp; Mann Central</button>
        <button data-zone="palm_rab">Palm Roundabout</button>
        <button data-zone="hovell_civic">Hovell St &amp; The Cube</button>
      `;
    }
    camera.fov = 52;
    camera.updateProjectionMatrix();
    setCameraPose(-125 * worldScale, 82 * worldScale, 290 * worldScale, -20 * worldScale, 4 * worldScale, 40 * worldScale);
  } else {
    if (titleEl) titleEl.textContent = "Belvoir Park Playground";
    if (subEl) subEl.textContent = "Sumsion Gardens, Wodonga VIC · Open Arena";
    if (zonesEl) {
      zonesEl.innerHTML = `
        <div class="zone-group-label">Street-View &amp; Ground Truth</div>
        <button data-zone="photo_vista" class="zone-featured">Photo Vista (SW→NE)</button>
        <button data-zone="sv_north_ramp" class="zone-audit">Audit: North Ramp &amp; Tower</button>
        <button data-zone="sv_nw_tower" class="zone-sv">SV: 4-Log Tower &amp; Stairs</button>
        <button data-zone="sv_ne_pavilion" class="zone-sv">SV: Yellow Wall &amp; Pavilion</button>
        <button data-zone="sv_east_toddler" class="zone-sv">SV: Toddler Slide &amp; Forts</button>
        <button data-zone="sv_west_boardwalk" class="zone-sv">SV: West Boardwalk &amp; Panels</button>
        <button data-zone="sv_main_fort_east" class="zone-sv">SV: Main Fort &amp; Climb Wall</button>
        <button data-zone="stage1_aerial" class="zone-sv">Stage 1 Aerial (60m Match)</button>
        <div class="zone-group-label">Park Zones</div>
        <button data-zone="stage2">Stage 2 Tower &amp; Ninja</button>
        <button data-zone="creek">Creek Bridge &amp; Foxes</button>
        <button data-zone="stage1">Stage 1 Boardwalks</button>
        <button data-zone="south">South &amp; Spinners</button>
        <button data-zone="garden">Celebration Garden</button>
        <button data-zone="carpark">Huon Car Park</button>
      `;
    }
    camera.fov = 52;
    camera.updateProjectionMatrix();
    setCameraPose(-34 * worldScale, 88 * worldScale, 126 * worldScale, -34 * worldScale, 0, 8 * worldScale);
  }
  setActiveZoneButton(null);
  rebuildMap();
}

function goToZone(zoneKey: string) {
  const z = ZONE_PRESETS[zoneKey];
  if (!z) return;
  setCameraMode("orbit");
  camera.fov = z.fov ?? 52;
  camera.updateProjectionMatrix();
  setCameraPose(
    z.pos[0] * worldScale,
    z.pos[1] * worldScale,
    z.pos[2] * worldScale,
    z.target[0] * worldScale,
    z.target[1] * worldScale,
    z.target[2] * worldScale
  );
  setActiveZoneButton(zoneKey);
  if (BELVOIR_STAGE1_INSPECT_ZONES.has(zoneKey)) {
    updateShadowFrustum(-13.5, -2, 42);
  } else if (activeMap === "belvoir-park") {
    updateShadowFrustum(-25, -4, 105);
  }
}

function bindZoneButtons() {
  const zonesEl = document.getElementById("zoneButtons");
  if (!zonesEl) return;
  zonesEl.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-zone]");
    if (!btn || !btn.dataset.zone) return;
    goToZone(btn.dataset.zone);
  });
}

// UI wiring
document.querySelectorAll<HTMLButtonElement>("button[data-map]").forEach((btn) => {
  btn.addEventListener("click", () => setActiveMap(btn.dataset.map as MapId));
});

document.querySelectorAll<HTMLButtonElement>("button[data-cam]").forEach((btn) => {
  btn.addEventListener("click", () => setCameraMode(btn.dataset.cam as CameraMode));
});

bindZoneButtons();

(document.getElementById("chkTrack") as HTMLInputElement).addEventListener("change", (e) => {
  grpTrack.visible = (e.target as HTMLInputElement).checked;
});
(document.getElementById("chkPads") as HTMLInputElement).addEventListener("change", (e) => {
  grpPads.visible = (e.target as HTMLInputElement).checked;
});
(document.getElementById("chkColliders") as HTMLInputElement).addEventListener("change", (e) => {
  grpColliders.visible = (e.target as HTMLInputElement).checked;
});
(document.getElementById("chkSurface") as HTMLInputElement).addEventListener("change", (e) => {
  grpSurface.visible = (e.target as HTMLInputElement).checked;
});
(document.getElementById("chkShadows") as HTMLInputElement).addEventListener("change", (e) => {
  const on = (e.target as HTMLInputElement).checked;
  renderer.shadowMap.enabled = on;
  sun.castShadow = on;
  scene.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      const mat = (o as THREE.Mesh).material;
      if (Array.isArray(mat)) mat.forEach((m) => (m.needsUpdate = true));
      else if (mat) mat.needsUpdate = true;
    }
  });
});

const sldWs = document.getElementById("sldWorldScale") as HTMLInputElement;
const sldTw = document.getElementById("sldTrackWidth") as HTMLInputElement;
const valWs = document.getElementById("valWorldScale")!;
const valTw = document.getElementById("valTrackWidth")!;

sldWs.addEventListener("input", () => {
  worldScale = Number(sldWs.value);
  valWs.textContent = `${worldScale.toFixed(2)}×`;
  rebuildMap();
});
sldTw.addEventListener("input", () => {
  trackWidthScale = Number(sldTw.value);
  valTw.textContent = `${trackWidthScale.toFixed(2)}×`;
  rebuildMap();
});

const hudPanel = document.getElementById("hudPanel")!;
const btnToggle = document.getElementById("btnTogglePanel")!;
const panelBody = document.getElementById("panelBody")!;

function setPanelCollapsed(collapsed: boolean) {
  panelBody.classList.toggle("collapsed", collapsed);
  hudPanel.classList.toggle("is-collapsed", collapsed);
  btnToggle.textContent = collapsed ? "Show" : "Hide";
}

btnToggle.addEventListener("click", () => {
  setPanelCollapsed(!panelBody.classList.contains("collapsed"));
});

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Expose minimal test handle for automated QA verification
declare global {
  interface Window {
    __dbrMapViewer?: {
      setMap: (mapId: MapId) => void;
      setCameraMode: (m: CameraMode) => void;
      goZone: (zone: string) => void;
      setPanelCollapsed: (collapsed: boolean) => void;
      setOverlay: (key: "track" | "pads" | "colliders" | "surface", val: boolean) => void;
      getStats: () => {
        drawCalls: number;
        triangles: number;
        staticDrawCalls: number;
        instanceCount: number;
        loopMeters: number;
      };
    };
  }
}

window.__dbrMapViewer = {
  setMap: setActiveMap,
  setCameraMode,
  goZone: goToZone,
  setPanelCollapsed,
  setOverlay(key, val) {
    if (key === "track") {
      grpTrack.visible = val;
      (document.getElementById("chkTrack") as HTMLInputElement).checked = val;
    } else if (key === "pads") {
      grpPads.visible = val;
      (document.getElementById("chkPads") as HTMLInputElement).checked = val;
    } else if (key === "colliders") {
      grpColliders.visible = val;
      (document.getElementById("chkColliders") as HTMLInputElement).checked = val;
    } else if (key === "surface") {
      grpSurface.visible = val;
      (document.getElementById("chkSurface") as HTMLInputElement).checked = val;
    }
  },
  getStats() {
    return {
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      staticDrawCalls: builtMap?.stats.drawCalls ?? 0,
      instanceCount: builtMap?.stats.instanceCount ?? 0,
      loopMeters: builtMap?.track.totalLengthMeters ?? 0,
    };
  },
};

// Init (honors optional ?map=belvoir-park|wodonga-cbd|wodonga-cbd-hd&zone=...&hide=1 query params!)
const params = new URLSearchParams(window.location.search);
const mapParam = params.get("map");
const initialMap: MapId =
  mapParam === "belvoir-park"
    ? "belvoir-park"
    : mapParam === "wodonga-cbd-hd"
    ? "wodonga-cbd-hd"
    : "wodonga-cbd";
setActiveMap(initialMap);
const initialZone = params.get("zone");
if (initialZone && ZONE_PRESETS[initialZone]) {
  goToZone(initialZone);
}
if (params.get("hide") === "1" || params.get("hide") === "true") {
  setPanelCollapsed(true);
}

let lastTime = performance.now();
let fpsFrames = 0;
let fpsAccum = 0;
let lapProgress = 0;

function animate(now: number) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;

  const tSec = now * 0.001;
  builtMap?.update(tSec);

  if (cameraMode === "flyover") {
    const ang = tSec * 0.14;
    const rad = (activeMap === "wodonga-cbd-hd" ? 360 : activeMap === "wodonga-cbd" ? 260 : 118) * worldScale;
    const cx = (activeMap === "wodonga-cbd-hd" ? -160 : activeMap === "wodonga-cbd" ? 0 : -14) * worldScale;
    const cz = (activeMap === "wodonga-cbd-hd" ? 160 : activeMap === "wodonga-cbd" ? 20 : -4) * worldScale;
    const h = (activeMap === "wodonga-cbd-hd" ? 150 : activeMap === "wodonga-cbd" ? 115 : 56) * worldScale;
    camera.position.set(cx + Math.cos(ang) * rad, h, cz + Math.sin(ang) * rad);
    controls.target.set(cx, 4 * worldScale, cz);
    controls.update();
  } else if (cameraMode === "lap" && builtMap) {
    const wps = builtMap.track.waypoints;
    lapProgress = (lapProgress + dt * 0.045) % 1;
    const fIdx = lapProgress * wps.length;
    const i0 = Math.floor(fIdx) % wps.length;
    const i1 = (i0 + 1) % wps.length;
    const iLook = (i0 + 5) % wps.length;
    const u = fIdx - Math.floor(fIdx);
    const px = wps[i0].x + (wps[i1].x - wps[i0].x) * u;
    const py = wps[i0].y + (wps[i1].y - wps[i0].y) * u + 2.4 * worldScale;
    const pz = wps[i0].z + (wps[i1].z - wps[i0].z) * u;
    camera.position.set(px, py, pz);
    camera.lookAt(wps[iLook].x, wps[iLook].y + 1.2 * worldScale, wps[iLook].z);
  } else {
    controls.update();
  }

  renderer.render(scene, camera);

  // Telemetry update
  fpsFrames++;
  fpsAccum += dt;
  if (fpsAccum >= 0.4) {
    const fps = Math.round(fpsFrames / fpsAccum);
    const calls = renderer.info.render.calls;
    elFps.textContent = String(fps);
    elCalls.textContent = String(calls);
    elCalls.className = calls > 150 ? "over-budget" : "ok-budget";
    elBudget.textContent = calls > 150 ? "(OVER 150!)" : "(≤150 OK)";
    elTris.textContent = renderer.info.render.triangles.toLocaleString();
    fpsFrames = 0;
    fpsAccum = 0;
  }
}

requestAnimationFrame(animate);
