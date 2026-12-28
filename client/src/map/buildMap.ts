/**
 * 3D low-poly builder for **The Belvoir Park Playground & Immediate Surrounds**.
 * Matches `STYLE_GUIDE.md`, `docs/reference/style-reference.png`, the user's
 * aerial photo, and `docs/map-data/belvoir-park-osm.json`.
 */

import { DEFAULT_SCALE_OVERRIDES, type ScaleOverrides } from "@dbr/shared";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  CAR_PARK_AREAS,
  CELEBRATION_GARDEN_PATHS,
  ISLAND_BRIDGE,
  LAGOON_WATER,
  SCENE_BOUNDS,
  WALKWAY_PATHS,
  distanceToPolyline,
  pointInPolygon,
  type Pt2,
} from "./osmData";
import { buildPlaygroundHeroStructures } from "./playgroundStructures";
import { createDefaultPropProvider } from "./propProvider";
import { createBelvoirTrackData, createSpatialQuery } from "./trackData";
import type { BuiltMap, MapBuildOptions, PropId, PropProvider } from "./types";
import {
  SE_CREEK_SWALE,
  SOFTFALL_PADS,
  STAGE1_SENSORY_MOUND,
  STAGE2_LAWN_MOUND,
  buildFenceSegments,
  buildPlacedProps,
  getWalkwayBaseWidth,
  sampleBaseTerrainHeight,
  signedDistanceToLagoon,
} from "./zones";

const PALETTE = {
  meadowGreen: 0xa4c36a,
  springLawn: 0xb5d17b,
  dryGrass: 0xc2b878,
  bankEarth: 0x8d7b5c,
  swaleDark: 0x7b9454,
  concretePath: 0xc9cbc4,
  asphalt: 0x788189,
  bayLine: 0xebede7,
  boardwalk: 0x6e533e,
  lakeWater: 0x6ea8c4,
  foamTrim: 0xb8dde8,
};

function colorizeAndStripUV(geo: THREE.BufferGeometry, colorHex: number): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (g.getAttribute("uv")) g.deleteAttribute("uv");
  const count = g.getAttribute("position").count;
  const col = new THREE.Color(colorHex);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

/** Build a terrain-conforming flat polygon mesh in XZ space. */
function buildPolygonPadGeometry(
  pts: Pt2[],
  lift: number,
  colorHex: number,
  worldScale: number,
  flatY?: number
): THREE.BufferGeometry | null {
  if (pts.length < 3) return null;
  const shape = new THREE.Shape();
  // Rotate from XZ (x, z) to XY (x, -z) so rotateX(-PI/2) restores exact (x, 0, z)
  shape.moveTo(pts[0][0], -pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], -pts[i][1]);
  }
  const shapeGeo = new THREE.ShapeGeometry(shape, 1);
  shapeGeo.rotateX(-Math.PI / 2);

  const pos = shapeGeo.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = flatY !== undefined ? flatY : sampleBaseTerrainHeight(x, z) + lift;
    pos.setXYZ(i, x * worldScale, y * worldScale, z * worldScale);
  }
  pos.needsUpdate = true;
  return colorizeAndStripUV(shapeGeo, colorHex);
}

/** Build a smooth terrain-conforming ribbon along a polyline. */
function buildRibbonGeometry(
  pts: Pt2[],
  width: number,
  lift: number,
  colorHex: number,
  worldScale: number,
  heightFn?: (x: number, z: number, s: number, totalLen: number) => number,
  thickness = 0
): THREE.BufferGeometry | null {
  if (pts.length < 2) return null;
  const halfW = width * 0.5;

  // Subdivide long straight segments slightly so ribbons hug mounds cleanly
  const dense: Pt2[] = [pts[0]];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const dist = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(1, Math.ceil(dist / 5.5));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      dense.push([ax + (bx - ax) * t, az + (bz - az) * t]);
    }
  }

  let totalLen = 0;
  const cumLen: number[] = [0];
  for (let i = 0; i < dense.length - 1; i++) {
    totalLen += Math.hypot(dense[i + 1][0] - dense[i][0], dense[i + 1][1] - dense[i][1]);
    cumLen.push(totalLen);
  }

  const positions: number[] = [];
  const leftPts: Array<[number, number, number]> = [];
  const rightPts: Array<[number, number, number]> = [];

  for (let i = 0; i < dense.length; i++) {
    const prev = dense[Math.max(0, i - 1)];
    const next = dense[Math.min(dense.length - 1, i + 1)];
    const dx = next[0] - prev[0];
    const dz = next[1] - prev[1];
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    const cx = dense[i][0];
    const cz = dense[i][1];
    const y = heightFn ? heightFn(cx, cz, cumLen[i], totalLen) : sampleBaseTerrainHeight(cx, cz) + lift;
    leftPts.push([(cx + nx * halfW) * worldScale, y * worldScale, (cz + nz * halfW) * worldScale]);
    rightPts.push([(cx - nx * halfW) * worldScale, y * worldScale, (cz - nz * halfW) * worldScale]);
  }

  const pushTri = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };

  for (let i = 0; i < dense.length - 1; i++) {
    const l0 = leftPts[i];
    const r0 = rightPts[i];
    const l1 = leftPts[i + 1];
    const r1 = rightPts[i + 1];
    pushTri(l0, r0, l1);
    pushTri(r0, r1, l1);

    if (thickness > 0) {
      const drop = thickness * worldScale;
      const l0b: [number, number, number] = [l0[0], l0[1] - drop, l0[2]];
      const r0b: [number, number, number] = [r0[0], r0[1] - drop, r0[2]];
      const l1b: [number, number, number] = [l1[0], l1[1] - drop, l1[2]];
      const r1b: [number, number, number] = [r1[0], r1[1] - drop, r1[2]];
      pushTri(l0, l1, l0b);
      pushTri(l1, l1b, l0b);
      pushTri(r0, r0b, r1);
      pushTri(r1, r0b, r1b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  return colorizeAndStripUV(geo, colorHex);
}

/** Build the faceted vertex-colored Belvoir Park heightfield terrain. */
function buildTerrainMesh(worldScale: number): THREE.Mesh {
  const width = SCENE_BOUNDS.maxX - SCENE_BOUNDS.minX;
  const depth = SCENE_BOUNDS.maxZ - SCENE_BOUNDS.minZ;
  const segX = 140;
  const segZ = 140;

  const baseGeo = new THREE.PlaneGeometry(width, depth, segX, segZ);
  baseGeo.rotateX(-Math.PI / 2);
  const cx = (SCENE_BOUNDS.minX + SCENE_BOUNDS.maxX) * 0.5;
  const cz = (SCENE_BOUNDS.minZ + SCENE_BOUNDS.maxZ) * 0.5;
  baseGeo.translate(cx, 0, cz);

  // Displace vertices before un-indexing so faces stay watertight
  const posIndexed = baseGeo.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < posIndexed.count; i++) {
    const x = posIndexed.getX(i);
    const z = posIndexed.getZ(i);
    const y = sampleBaseTerrainHeight(x, z);
    posIndexed.setXYZ(i, x * worldScale, y * worldScale, z * worldScale);
  }
  posIndexed.needsUpdate = true;

  // Convert to non-indexed for crisp per-face flat shading & vertex colours
  const geo = baseGeo.toNonIndexed();
  baseGeo.dispose();

  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);

  const cMeadow = new THREE.Color(PALETTE.meadowGreen);
  const cSpring = new THREE.Color(PALETTE.springLawn);
  const cDry = new THREE.Color(PALETTE.dryGrass);
  const cEarth = new THREE.Color(PALETTE.bankEarth);
  const cSwale = new THREE.Color(PALETTE.swaleDark);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i += 3) {
    const mx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / (3 * worldScale);
    const my = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / (3 * worldScale);
    const mz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / (3 * worldScale);

    const wd = signedDistanceToLagoon(mx, mz);
    tmp.copy(cMeadow);

    if (wd < 2.2) {
      tmp.copy(cEarth);
    } else if (my > 0.25) {
      tmp.lerp(cSpring, Math.min(1, my * 1.4));
    }

    // Subtle sunlit dry grass patch on SW open lawn matching the aerial photo!
    const dryDist = Math.hypot((mx + 68) / 36, (mz - 62) / 32);
    if (dryDist < 1.15 && wd > 3.0) {
      const patch = Math.max(0, 1 - dryDist / 1.15);
      const noise = 0.5 + 0.5 * Math.sin(mx * 0.17) * Math.cos(mz * 0.19);
      tmp.lerp(cDry, patch * (0.45 + 0.25 * noise));
    }

    // Subtle darker moss tint inside the SE drainage swale
    const swaleD = distanceToPolyline(mx, mz, SE_CREEK_SWALE);
    if (swaleD < 7.5 && wd > 2.5) {
      tmp.lerp(cSwale, (1 - swaleD / 7.5) * 0.55);
    }

    // Tiny deterministic facet variation matching hand-crafted low-poly charm
    const jitter = (Math.sin(mx * 12.7 + mz * 23.3) * 0.5) * 0.03;
    tmp.offsetHSL(0, 0, jitter);

    for (let k = 0; k < 3; k++) {
      colors[(i + k) * 3] = tmp.r;
      colors[(i + k) * 3 + 1] = tmp.g;
      colors[(i + k) * 3 + 2] = tmp.b;
    }
  }

  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.92,
    metalness: 0.0,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "belvoir_terrain";
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  return mesh;
}

/** Build a tiny crisp checkered canvas texture for the start/finish strip. */
function createCheckerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 32;
  const ctx = canvas.getContext("2d")!;
  const cellsX = 16;
  const cellsY = 4;
  const cw = canvas.width / cellsX;
  const ch = canvas.height / cellsY;
  for (let y = 0; y < cellsY; y++) {
    for (let x = 0; x < cellsX; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? "#2E3238" : "#F7F7F2";
      ctx.fillRect(x * cw, y * ch, cw, ch);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function countObjectStats(root: THREE.Object3D): {
  drawCalls: number;
  triangles: number;
  instanceCount: number;
} {
  let drawCalls = 0;
  let triangles = 0;
  let instanceCount = 0;

  root.traverse((obj) => {
    if ((obj as THREE.InstancedMesh).isInstancedMesh) {
      const im = obj as THREE.InstancedMesh;
      drawCalls += 1;
      instanceCount += im.count;
      const geo = im.geometry;
      const triPer = geo.index ? geo.index.count / 3 : (geo.getAttribute("position")?.count ?? 0) / 3;
      triangles += triPer * im.count;
    } else if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh;
      drawCalls += 1;
      const geo = m.geometry;
      triangles += geo.index ? geo.index.count / 3 : (geo.getAttribute("position")?.count ?? 0) / 3;
    }
  });

  return {
    drawCalls,
    triangles: Math.round(triangles),
    instanceCount,
  };
}

export function buildBelvoirParkMap(options?: MapBuildOptions): BuiltMap {
  const scale: ScaleOverrides = { ...DEFAULT_SCALE_OVERRIDES, ...(options?.scale ?? {}) };
  const ws = scale.worldScale;
  const provider: PropProvider = options?.propProvider ?? createDefaultPropProvider();
  const showRaceLine = options?.showRaceLine ?? true;

  const root = new THREE.Group();
  root.name = "belvoir_park_playground_map";

  const track = createBelvoirTrackData(scale);
  const query = createSpatialQuery(scale);

  // Track disposables cleanly
  const disposables: Array<{ dispose(): void }> = [];

  // ── 1. Base Heightfield Terrain ────────────────────────────────────────────
  const terrainMesh = buildTerrainMesh(ws);
  root.add(terrainMesh);
  disposables.push(terrainMesh.geometry, terrainMesh.material as THREE.Material);

  // ── 2. Belvoir Lagoon Water & Foam Shoreline Trim ──────────────────────────
  const waterY = -0.35 * ws;
  const waterMat = new THREE.MeshStandardMaterial({
    color: PALETTE.lakeWater,
    flatShading: true,
    roughness: 0.35,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  disposables.push(waterMat);

  let waterMesh: THREE.Mesh | null = null;
  let waterBasePositions: Float32Array | null = null;
  if (LAGOON_WATER.outer.length >= 3) {
    const outerShape = new THREE.Shape();
    outerShape.moveTo(LAGOON_WATER.outer[0][0], -LAGOON_WATER.outer[0][1]);
    for (let i = 1; i < LAGOON_WATER.outer.length; i++) {
      outerShape.lineTo(LAGOON_WATER.outer[i][0], -LAGOON_WATER.outer[i][1]);
    }
    for (const island of LAGOON_WATER.inners) {
      if (island.length < 3) continue;
      const hole = new THREE.Path();
      hole.moveTo(island[0][0], -island[0][1]);
      for (let i = 1; i < island.length; i++) {
        hole.lineTo(island[i][0], -island[i][1]);
      }
      outerShape.holes.push(hole);
    }
    const wGeo = new THREE.ShapeGeometry(outerShape, 1);
    wGeo.rotateX(-Math.PI / 2);
    wGeo.scale(ws, 1, ws);
    wGeo.translate(0, waterY, 0);
    wGeo.computeVertexNormals();
    waterBasePositions = new Float32Array((wGeo.getAttribute("position") as THREE.BufferAttribute).array);
    waterMesh = new THREE.Mesh(wGeo, waterMat);
    waterMesh.name = "belvoir_lagoon_water";
    waterMesh.receiveShadow = true;
    root.add(waterMesh);
    disposables.push(wGeo);

    // Pale foam shoreline trim hugging the full lagoon shore & eastern island
    const foamParts: THREE.BufferGeometry[] = [];
    if (LAGOON_WATER.outer.length >= 3) {
      const outerRing = [...LAGOON_WATER.outer, LAGOON_WATER.outer[0]];
      const fGeo = buildRibbonGeometry(
        outerRing,
        1.15,
        0,
        PALETTE.foamTrim,
        ws,
        () => -0.335
      );
      if (fGeo) foamParts.push(fGeo);
    }
    if (LAGOON_WATER.inners[0]) {
      const ring = [...LAGOON_WATER.inners[0], LAGOON_WATER.inners[0][0]];
      const iGeo = buildRibbonGeometry(ring, 0.9, 0, PALETTE.foamTrim, ws, () => -0.335);
      if (iGeo) foamParts.push(iGeo);
    }
    if (foamParts.length > 0) {
      const mergedFoam = mergeGeometries(foamParts, false)!;
      for (const p of foamParts) p.dispose();
      const foamMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        flatShading: true,
        roughness: 0.78,
        metalness: 0.0,
        side: THREE.DoubleSide,
      });
      const foamMesh = new THREE.Mesh(mergedFoam, foamMat);
      foamMesh.name = "belvoir_lagoon_foam";
      root.add(foamMesh);
      disposables.push(mergedFoam, foamMat);
    }
  }

  // Shared vertex-color matte material for merged ground pads / walkways / structures
  const groundMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.9,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  disposables.push(groundMat);

  // ── 3. Merged Softfall / Bark / Rubber / Garden Pads (1 draw call) ─────────
  const padParts: THREE.BufferGeometry[] = [];
  for (const pad of SOFTFALL_PADS) {
    const g = buildPolygonPadGeometry(pad.points, pad.lift, pad.colorHex, ws);
    if (g) padParts.push(g);
  }
  if (padParts.length > 0) {
    const mergedPads = mergeGeometries(padParts, false)!;
    for (const p of padParts) p.dispose();
    const mesh = new THREE.Mesh(mergedPads, groundMat);
    mesh.name = "playground_softfall_pads";
    mesh.receiveShadow = true;
    root.add(mesh);
    disposables.push(mergedPads);
  }

  // ── 4. Merged Concrete Walkways + Celebration Garden (1 draw call) ─────────
  const walkwayParts: THREE.BufferGeometry[] = [];
  for (const p of WALKWAY_PATHS) {
    const w = getWalkwayBaseWidth(p.highway) * (p.highway === "cycleway" ? Math.max(0.85, scale.trackWidthScale) : 1);
    const g = buildRibbonGeometry(p.points, w, 0.042, PALETTE.concretePath, ws);
    if (g) walkwayParts.push(g);
  }
  for (const p of CELEBRATION_GARDEN_PATHS) {
    const g = buildRibbonGeometry(p.points, 1.9, 0.046, PALETTE.concretePath, ws);
    if (g) walkwayParts.push(g);
  }
  if (walkwayParts.length > 0) {
    const mergedWalks = mergeGeometries(walkwayParts, false)!;
    for (const p of walkwayParts) p.dispose();
    const mesh = new THREE.Mesh(mergedWalks, groundMat);
    mesh.name = "park_walkways";
    mesh.receiveShadow = true;
    root.add(mesh);
    disposables.push(mergedWalks);
  }

  // ── 5. Merged Car Parks & Parking Bay Lines (1 draw call) ──────────────────
  const parkParts: THREE.BufferGeometry[] = [];
  for (const cp of CAR_PARK_AREAS) {
    const g = buildPolygonPadGeometry(cp.points, 0.036, PALETTE.asphalt, ws, 0.036);
    if (g) parkParts.push(g);
  }
  // White parking bay stripes clipped inside real OSM car park polygons
  const inAnyCarPark = (x: number, z: number) => CAR_PARK_AREAS.some((cp) => pointInPolygon(x, z, cp.points));
  const addStripe = (x1: number, z1: number, x2: number, z2: number, w = 0.16) => {
    if (!inAnyCarPark(x1, z1) || !inAnyCarPark(x2, z2)) return;
    const g = buildRibbonGeometry(
      [
        [x1, z1],
        [x2, z2],
      ],
      w,
      0.052,
      PALETTE.bayLine,
      ws,
      () => 0.052
    );
    if (g) parkParts.push(g);
  };
  // Huon St main car park & curved north diagonal bays
  for (let i = 0; i < 10; i++) {
    const bx = 48 + i * 4.5;
    const bz = -36 + i * 0.6;
    addStripe(bx, bz, bx + 2.2, bz + 4.4, 0.18);
    addStripe(bx + 2.5, bz + 9.0, bx + 4.7, bz + 13.4, 0.18);
    // North diagonal strip
    const dx = 56 + i * 4.0;
    const dz = -53.5 + i * 0.4;
    addStripe(dx, dz, dx + 1.8, dz + 4.0, 0.18);
  }
  // South car park stripes
  for (let i = 0; i < 6; i++) {
    const bz = 79 + i * 4.5;
    addStripe(-67, bz, -61, bz + 1.2, 0.16);
    addStripe(-48, bz, -42, bz + 1.2, 0.16);
  }
  if (parkParts.length > 0) {
    const mergedParks = mergeGeometries(parkParts, false)!;
    for (const p of parkParts) p.dispose();
    const mesh = new THREE.Mesh(mergedParks, groundMat);
    mesh.name = "car_parks";
    mesh.receiveShadow = true;
    root.add(mesh);
    disposables.push(mergedParks);
  }

  // ── 6. Hero Playground Structures, Cables, Island Bridge & Mound Kerbs ─────
  const hero = buildPlaygroundHeroStructures(ws);
  root.add(hero.structuresMesh, hero.cablesMesh);
  disposables.push(...hero.disposables);

  const bridgeKerbParts: THREE.BufferGeometry[] = [];
  // South Lagoon Island Footbridge (way/293645791) visible across the water!
  if (ISLAND_BRIDGE) {
    const bGeo = buildRibbonGeometry(
      ISLAND_BRIDGE.points,
      2.6,
      0,
      PALETTE.boardwalk,
      ws,
      (_cx, _cz, s, totalLen) => {
        const t = totalLen > 0 ? s / totalLen : 0.5;
        return 0.25 + Math.sin(t * Math.PI) * 0.75;
      },
      0.22
    );
    if (bGeo) bridgeKerbParts.push(bGeo);
  }

  // Subtle decorative kerb stones around the mounds (matching style-reference.png!)
  for (const mound of [STAGE2_LAWN_MOUND, STAGE1_SENSORY_MOUND]) {
    const n = 10;
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2;
      const sx = mound.x + Math.cos(ang) * (mound.rx * 0.92);
      const sz = mound.z + Math.sin(ang) * (mound.rz * 0.92);
      if (distanceToPolyline(sx, sz, WALKWAY_PATHS[0]?.points ?? []) < 2.0) continue;
      const st = new THREE.CylinderGeometry(0.55 * ws, 0.65 * ws, 0.14 * ws, 6);
      const sy = sampleBaseTerrainHeight(sx, sz) + 0.05;
      st.translate(sx * ws, sy * ws, sz * ws);
      bridgeKerbParts.push(colorizeAndStripUV(st, 0xb4c0cc));
    }
  }

  if (bridgeKerbParts.length > 0) {
    const mergedBridgeKerbs = mergeGeometries(bridgeKerbParts, false)!;
    for (const p of bridgeKerbParts) p.dispose();
    const mesh = new THREE.Mesh(mergedBridgeKerbs, groundMat);
    mesh.name = "island_bridge_and_kerbs";
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
    disposables.push(mergedBridgeKerbs);
  }

  // ── 7. Instanced Fences (matching real OSM Stage 1 + Stage 2 lake safety) ──
  const fences = buildFenceSegments();
  const stage1FenceMatrices: THREE.Matrix4[] = [];
  const safetyFenceMatrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  for (const f of fences) {
    const dx = f.x2 - f.x1;
    const dz = f.z2 - f.z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.4) continue;
    const segCount = Math.max(1, Math.round(len / 2.1));
    const yaw = Math.atan2(-dz, dx);
    for (let s = 0; s < segCount; s++) {
      const t = (s + 0.5) / segCount;
      const mx = f.x1 + dx * t;
      const mz = f.z1 + dz * t;
      const my = sampleBaseTerrainHeight(mx, mz);
      dummy.position.set(mx * ws, my * ws, mz * ws);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set((len / segCount / 2.05) * ws, ws, ws);
      dummy.updateMatrix();
      if (f.style === "safety_low") safetyFenceMatrices.push(dummy.matrix.clone());
      else stage1FenceMatrices.push(dummy.matrix.clone());
    }
  }

  const addInstancedGroup = (
    propId: PropId,
    matrices: THREE.Matrix4[],
    tints?: Array<number | undefined>,
    castShadow = true
  ) => {
    if (matrices.length === 0) return;
    const asset = provider.getPropGeometry(propId);
    if (!asset) return;
    const im = new THREE.InstancedMesh(asset.geometry, asset.material, matrices.length);
    im.name = `inst_${propId}`;
    im.castShadow = castShadow;
    im.receiveShadow = true;
    const hasTints = tints?.some((t) => t !== undefined) ?? false;
    const col = new THREE.Color();
    for (let i = 0; i < matrices.length; i++) {
      im.setMatrixAt(i, matrices[i]);
      if (hasTints) {
        const hex = tints?.[i];
        col.setHex(hex !== undefined ? hex : 0xffffff);
        im.setColorAt(i, col);
      }
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    root.add(im);
    disposables.push(im);
  };

  addInstancedGroup("fence_rail", stage1FenceMatrices, undefined, true);
  addInstancedGroup("safety_fence_low", safetyFenceMatrices, undefined, false);

  // ── 8. All Instanced Park & Playground Props (1 draw call per PropId!) ─────
  const placedProps = buildPlacedProps();
  const buckets = new Map<PropId, { matrices: THREE.Matrix4[]; tints: Array<number | undefined> }>();

  for (const p of placedProps) {
    let bucket = buckets.get(p.propId);
    if (!bucket) {
      bucket = { matrices: [], tints: [] };
      buckets.set(p.propId, bucket);
    }
    const y = p.y !== undefined ? p.y : sampleBaseTerrainHeight(p.x, p.z);
    dummy.position.set(p.x * ws, y * ws, p.z * ws);
    dummy.rotation.set(0, p.rotY, 0);
    dummy.scale.set((p.scaleX ?? 1) * ws, (p.scaleY ?? 1) * ws, (p.scaleZ ?? 1) * ws);
    dummy.updateMatrix();
    bucket.matrices.push(dummy.matrix.clone());
    bucket.tints.push(p.tintHex);
  }

  const noShadowProps = new Set<PropId>(["flower_daisy", "flower_marigold", "grass_tuft", "stepping_stone"]);
  for (const [propId, bucket] of buckets.entries()) {
    addInstancedGroup(propId, bucket.matrices, bucket.tints, !noShadowProps.has(propId));
  }

  // ── 9. Subtle Start / Finish Checkered Strip (1 draw call) ─────────────────
  if (showRaceLine && track.checkpoints.length > 0) {
    const cp0 = track.checkpoints[0];
    const tex = createCheckerTexture();
    const stripW = Math.min(cp0.width * 0.78, 4.1 * ws * Math.max(0.85, scale.trackWidthScale));
    const stripGeo = new THREE.PlaneGeometry(stripW, 1.8 * ws, 6, 1);
    stripGeo.rotateX(-Math.PI / 2);
    const yaw = Math.atan2(-cp0.forward.x, -cp0.forward.z);
    stripGeo.rotateY(yaw);
    // Conform each vertex across the strip cleanly above both terrain and concrete walkway
    const sp = stripGeo.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < sp.count; i++) {
      const wx = cp0.center.x + sp.getX(i);
      const wz = cp0.center.z + sp.getZ(i);
      const wy = sampleBaseTerrainHeight(wx / ws, wz / ws) * ws + 0.085 * ws;
      sp.setXYZ(i, wx, wy, wz);
    }
    sp.needsUpdate = true;
    stripGeo.computeVertexNormals();
    const stripMat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.78,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    const strip = new THREE.Mesh(stripGeo, stripMat);
    strip.name = "start_finish_strip";
    strip.receiveShadow = true;
    root.add(strip);
    disposables.push(tex, stripGeo, stripMat);
  }

  const stats = countObjectStats(root);

  return {
    root,
    track,
    getSurfaceAt: query.getSurfaceAt,
    getGroundHeightAt: query.getGroundHeightAt,
    getNearestRespawn: query.getNearestRespawn,
    update(timeSec: number) {
      // Gentle faceted ripple shimmer across Belvoir Lagoon
      if (waterMesh && waterBasePositions) {
        const pos = waterMesh.geometry.getAttribute("position") as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const bx = waterBasePositions[i * 3];
          const by = waterBasePositions[i * 3 + 1];
          const bz = waterBasePositions[i * 3 + 2];
          const ripple = Math.sin(timeSec * 1.4 + bx * 0.09 + bz * 0.07) * 0.045 * ws;
          pos.setY(i, by + ripple);
        }
        pos.needsUpdate = true;
      }
    },
    stats,
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
