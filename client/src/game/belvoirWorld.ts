import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { ScaleOverrides, SurfaceType } from "@dbr/shared";
import { buildBelvoirParkMap, type BuiltMap } from "../map";
import type { ProvingGroundData } from "../gameplay/sim/provingGround";
import {
  createEskyPadInstancedRenderer,
  createEskyQuestionBadgeTexture,
  type EskyPadInstancedRenderer,
} from "../models/esky";
import {
  createTrackFeatureVisuals,
  type TrackFeatureVisuals,
} from "./trackFeatureMeshes";
import {
  CLEAR_CORRIDOR_RADIUS,
  KERB_WIDTH,
  RC_TRACK_HALF_WIDTH,
  createBelvoirWorldData,
  getTrackSurfaceForSegment,
} from "./worlds/belvoirWorldData";

export { RC_TRACK_HALF_WIDTH, getTrackSurfaceForSegment };

export interface BelvoirPlayableWorld {
  builtMap: BuiltMap;
  worldData: ProvingGroundData;
  overlayGroup: THREE.Group;
  eskyRenderer: EskyPadInstancedRenderer;
  trackFeatures: TrackFeatureVisuals;
  /** Backwards-compatibility map (idle Eskies are rendered via `eskyRenderer`). */
  itemCrateMeshes: Map<string, THREE.Group>;
  setPadAvailable(padId: string, available: boolean): void;
  update(elapsedSec: number, dt: number): void;
  dispose(): void;
}

const KERB_HEIGHT = 0.075;

function createCheckeredBannerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const sq = 16;
  for (let y = 0; y < canvas.height; y += sq) {
    for (let x = 0; x < canvas.width; x += sq) {
      const dark = ((x / sq) + (y / sq)) % 2 === 0;
      ctx.fillStyle = dark ? "#18202B" : "#F8FAFC";
      ctx.fillRect(x, y, sq, sq);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Creates an RC-scaled low-poly orange witch's hat (traffic cone) with square base + white band. */
function createWitchHatConeTemplate(): {
  baseGeo: THREE.BufferGeometry;
  coneGeo: THREE.BufferGeometry;
  bandGeo: THREE.BufferGeometry;
} {
  const baseGeo = new THREE.BoxGeometry(0.28, 0.04, 0.28);
  baseGeo.translate(0, 0.02, 0);

  const coneGeo = new THREE.ConeGeometry(0.125, 0.36, 7);
  coneGeo.translate(0, 0.20, 0);

  const bandGeo = new THREE.CylinderGeometry(0.062, 0.088, 0.08, 7, 1, true);
  bandGeo.translate(0, 0.22, 0);

  return { baseGeo, coneGeo, bandGeo };
}

function makeVertexColoredBox(
  w: number,
  h: number,
  d: number,
  colorHex: number,
  tx = 0,
  ty = 0,
  tz = 0,
  rz = 0
): THREE.BufferGeometry {
  const raw = new THREE.BoxGeometry(w, h, d);
  const geo = raw.toNonIndexed();
  raw.dispose();
  if (geo.getAttribute("uv")) geo.deleteAttribute("uv");
  if (rz !== 0) geo.rotateZ(rz);
  if (tx !== 0 || ty !== 0 || tz !== 0) geo.translate(tx, ty, tz);
  geo.computeVertexNormals();

  const count = geo.attributes.position.count;
  const col = new THREE.Color(colorHex);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geo;
}

function extractContiguousGapSpans(
  gapIndices: ReadonlySet<number>,
  n: number
): Array<{ startIdx: number; endIdx: number }> {
  if (gapIndices.size === 0 || n === 0) return [];
  const sorted = Array.from(gapIndices)
    .map((idx) => ((idx % n) + n) % n)
    .sort((a, b) => a - b);

  const spans: Array<{ startIdx: number; endIdx: number }> = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    const curr = sorted[i];
    if (curr === prev) continue;
    if (curr === prev + 1) {
      prev = curr;
    } else {
      spans.push({ startIdx: start, endIdx: prev });
      start = curr;
      prev = curr;
    }
  }
  spans.push({ startIdx: start, endIdx: prev });
  return spans;
}

/**
 * Builds a single low-poly bright-yellow angled chevron signpost marker in world space,
 * with dark double chevrons pointing toward `side` (+1 right/inside, -1 left/outside).
 */
function buildShortcutChevronSignpostParts(
  wx: number,
  wy: number,
  wz: number,
  fx: number,
  fz: number,
  side: 1 | -1
): THREE.BufferGeometry[] {
  // Yaw faces -Z along (fx, fz), so +Z faces approaching drivers and +X points along track right (+rx, +rz)
  const yaw = Math.atan2(-fx, -fz) - side * 0.35;
  const parts: THREE.BufferGeometry[] = [
    // Grounded charcoal steel base plate + post
    makeVertexColoredBox(0.20, 0.04, 0.20, 0x1e293b, 0, 0.02, 0),
    makeVertexColoredBox(0.065, 0.54, 0.065, 0x1e293b, 0, 0.29, 0),
    // Bright-yellow chevron signpost board
    makeVertexColoredBox(0.56, 0.34, 0.05, 0xfacc15, 0, 0.60, 0),
  ];

  // Double dark-charcoal chevron arrows protruding cleanly on both front (+Z) and back (-Z) faces
  for (const cx of [-0.105, 0.105]) {
    parts.push(
      makeVertexColoredBox(0.16, 0.042, 0.068, 0x111827, cx, 0.652, 0, -side * 0.75),
      makeVertexColoredBox(0.16, 0.042, 0.068, 0x111827, cx, 0.548, 0, side * 0.75)
    );
  }

  for (const part of parts) {
    part.rotateY(yaw);
    part.translate(wx, wy, wz);
  }
  return parts;
}

/**
 * Builds the real Belvoir Park Playground 3D scene for 0.25x RC car racing:
 *  - Pure world data from `createBelvoirWorldData()` (zero duplicated physics/surface math)
 *  - Clears all non-track props within 4.2m and renders multi-surface track ribbon + kerbs
 *  - RC-scaled orange witch's hats with clean shortcut gateways + bright-yellow chevron signposts
 *  - Instanced floating Aussie Esky '?' item crates (3 draw calls total)
 *  - Batched interactive track features (ramps, boost strips, dynamic hazards)
 */
export function createBelvoirPlayableWorld(
  scale?: Partial<ScaleOverrides>
): BelvoirPlayableWorld {
  const pure = createBelvoirWorldData(scale);
  const { worldData, normals, laneHalfWidth, roadLift, shortcutConeGapIndices } = pure;
  const track = worldData.track;
  const waypoints = track.waypoints;
  const n = waypoints.length;
  const cp0 = track.checkpoints[0];
  const coneOffset = laneHalfWidth + KERB_WIDTH + 0.08;

  const builtMap = buildBelvoirParkMap({
    showRaceLine: false,
    clearTrackCorridorRadius: CLEAR_CORRIDOR_RADIUS,
    ...(scale ? { scale } : {}),
  });

  // ── Visual Overlay: Track Ribbon + Kerbs + Cones + Shortcut Signposts + Eskies + Features ──
  const overlayGroup = new THREE.Group();
  overlayGroup.name = "belvoir_rc_track_overlay";
  const disposables: Array<{ dispose(): void }> = [];

  // 1. Multi-Surface Track Strip Mesh (Bitumen / Packed Dirt / Loose Sand + crisp Split-Line seams!)
  {
    const roadPositions: number[] = [];
    const roadColors: number[] = [];
    const subCols = 6; // 6 quads across width (3 left half, 3 right half for sharp split-line corner seam)

    const colBitumen = new THREE.Color("#525B66");
    const colBitumenAlt = new THREE.Color("#4C5560");
    const colDirt = new THREE.Color("#A87C4F");
    const colDirtAlt = new THREE.Color("#9B7045");
    const colSand = new THREE.Color("#DFC186");
    const colSandAlt = new THREE.Color("#D4B476");

    const colorForSurface = (surf: SurfaceType, segIdx: number, colIdx: number): THREE.Color => {
      const alt = (segIdx + colIdx) % 2 === 0;
      if (surf === "path_dirt") return alt ? colDirt : colDirtAlt;
      if (surf === "sand_playground") return alt ? colSand : colSandAlt;
      return alt ? colBitumen : colBitumenAlt;
    };

    const pushVert = (x: number, y: number, z: number, c: THREE.Color) => {
      roadPositions.push(x, y, z);
      roadColors.push(c.r, c.g, c.b);
    };

    for (let i = 0; i < n; i++) {
      const a = waypoints[i];
      const b = waypoints[(i + 1) % n];
      const na = normals[i];
      const nb = normals[(i + 1) % n];

      for (let c = 0; c < subCols; c++) {
        const u0 = (c / subCols) * 2 - 1;
        const u1 = ((c + 1) / subCols) * 2 - 1;
        const uMid = (u0 + u1) * 0.5;
        const surf = getTrackSurfaceForSegment(i, uMid * laneHalfWidth);
        const col = colorForSurface(surf, i, c);

        const a0x = a.x + na.rx * (laneHalfWidth * u0);
        const a0z = a.z + na.rz * (laneHalfWidth * u0);
        const a1x = a.x + na.rx * (laneHalfWidth * u1);
        const a1z = a.z + na.rz * (laneHalfWidth * u1);

        const b0x = b.x + nb.rx * (laneHalfWidth * u0);
        const b0z = b.z + nb.rz * (laneHalfWidth * u0);
        const b1x = b.x + nb.rx * (laneHalfWidth * u1);
        const b1z = b.z + nb.rz * (laneHalfWidth * u1);

        const a0y = builtMap.getGroundHeightAt(a0x, a0z) + roadLift;
        const a1y = builtMap.getGroundHeightAt(a1x, a1z) + roadLift;
        const b0y = builtMap.getGroundHeightAt(b0x, b0z) + roadLift;
        const b1y = builtMap.getGroundHeightAt(b1x, b1z) + roadLift;

        pushVert(a0x, a0y, a0z, col);
        pushVert(a1x, a1y, a1z, col);
        pushVert(b0x, b0y, b0z, col);

        pushVert(a1x, a1y, a1z, col);
        pushVert(b1x, b1y, b1z, col);
        pushVert(b0x, b0y, b0z, col);
      }
    }

    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute("position", new THREE.Float32BufferAttribute(roadPositions, 3));
    roadGeo.setAttribute("color", new THREE.Float32BufferAttribute(roadColors, 3));
    roadGeo.computeVertexNormals();

    const roadMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.9,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -6,
      polygonOffsetUnits: -6,
    });
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.name = "rc_packed_track_surface";
    roadMesh.receiveShadow = true;
    overlayGroup.add(roadMesh);
    disposables.push(roadGeo, roadMat);
  }

  // 2. Crisp White Shoulder Lines hugging inside edge of kerbs
  {
    for (const side of [-1, 1] as const) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= n; i++) {
        const idx = i % n;
        const curr = waypoints[idx];
        const norm = normals[idx];
        const px = curr.x + norm.rx * (laneHalfWidth - 0.14) * side;
        const pz = curr.z + norm.rz * (laneHalfWidth - 0.14) * side;
        const py = builtMap.getGroundHeightAt(px, pz) + roadLift + 0.018;
        pts.push(new THREE.Vector3(px, py, pz));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({ color: "#F7F7F2", transparent: true, opacity: 0.82 });
      overlayGroup.add(new THREE.Line(geo, mat));
      disposables.push(geo, mat);
    }
  }

  // 3. Low 3D Alternating Red-and-White Racing Kerbs hugging both sides of the road (1 draw call)
  {
    const kerbPositions: number[] = [];
    const kerbColors: number[] = [];
    const kerbIndices: number[] = [];
    const redCol = new THREE.Color("#D9383A");
    const whiteCol = new THREE.Color("#F7F7F2");

    let vCursor = 0;
    for (const side of [-1, 1] as const) {
      const innerOff = laneHalfWidth * side;
      const outerOff = (laneHalfWidth + KERB_WIDTH) * side;

      for (let i = 0; i < n; i++) {
        const a = waypoints[i];
        const b = waypoints[(i + 1) % n];
        const na = normals[i];
        const nb = normals[(i + 1) % n];

        const axIn = a.x + na.rx * innerOff;
        const azIn = a.z + na.rz * innerOff;
        const axOut = a.x + na.rx * outerOff;
        const azOut = a.z + na.rz * outerOff;

        const bxIn = b.x + nb.rx * innerOff;
        const bzIn = b.z + nb.rz * innerOff;
        const bxOut = b.x + nb.rx * outerOff;
        const bzOut = b.z + nb.rz * outerOff;

        const ayIn = builtMap.getGroundHeightAt(axIn, azIn) + roadLift;
        const ayOut = builtMap.getGroundHeightAt(axOut, azOut) + roadLift;
        const byIn = builtMap.getGroundHeightAt(bxIn, bzIn) + roadLift;
        const byOut = builtMap.getGroundHeightAt(bxOut, bzOut) + roadLift;

        const col = i % 2 === 0 ? redCol : whiteCol;

        // Top sloped kerb face + outer vertical lip anchored cleanly into terrain
        const v0 = vCursor;
        const verts: Array<[number, number, number]> = [
          [axIn, ayIn + 0.008, azIn], // 0: A inner low
          [axOut, ayOut + KERB_HEIGHT, azOut], // 1: A outer crest
          [bxIn, byIn + 0.008, bzIn], // 2: B inner low
          [bxOut, byOut + KERB_HEIGHT, bzOut], // 3: B outer crest
          [axOut, ayOut - 0.14, azOut], // 4: A outer base
          [bxOut, byOut - 0.14, bzOut], // 5: B outer base
        ];
        for (const [vx, vy, vz] of verts) {
          kerbPositions.push(vx, vy, vz);
          kerbColors.push(col.r, col.g, col.b);
        }
        vCursor += 6;

        if (side === 1) {
          kerbIndices.push(v0 + 0, v0 + 1, v0 + 2, v0 + 1, v0 + 3, v0 + 2);
          kerbIndices.push(v0 + 1, v0 + 4, v0 + 3, v0 + 4, v0 + 5, v0 + 3);
        } else {
          kerbIndices.push(v0 + 0, v0 + 2, v0 + 1, v0 + 1, v0 + 2, v0 + 3);
          kerbIndices.push(v0 + 1, v0 + 3, v0 + 4, v0 + 4, v0 + 3, v0 + 5);
        }
      }
    }

    const kerbGeo = new THREE.BufferGeometry();
    kerbGeo.setAttribute("position", new THREE.Float32BufferAttribute(kerbPositions, 3));
    kerbGeo.setAttribute("color", new THREE.Float32BufferAttribute(kerbColors, 3));
    kerbGeo.setIndex(kerbIndices);
    kerbGeo.computeVertexNormals();

    const kerbMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.72,
      metalness: 0.02,
    });
    const kerbMesh = new THREE.Mesh(kerbGeo, kerbMat);
    kerbMesh.name = "rc_racing_kerbs";
    kerbMesh.receiveShadow = true;
    kerbMesh.castShadow = true;
    overlayGroup.add(kerbMesh);
    disposables.push(kerbGeo, kerbMat);
  }

  // 4. RC-Scaled Orange Witch's Hats along the outside of kerbs (skipping inner cones at shortcut gaps)
  {
    const { baseGeo, coneGeo, bandGeo } = createWitchHatConeTemplate();
    const baseMat = new THREE.MeshStandardMaterial({ color: "#1E293B", flatShading: true, roughness: 0.85 });
    const coneMat = new THREE.MeshStandardMaterial({ color: "#F97316", flatShading: true, roughness: 0.55 });
    const bandMat = new THREE.MeshStandardMaterial({ color: "#F8FAFC", flatShading: true, roughness: 0.45 });

    const conePositions: Array<[number, number, number]> = [];
    const coneStride = 3; // Every ~6.3m so corners read clearly at RC height
    for (let i = 0; i < n; i += coneStride) {
      const curr = waypoints[i];
      const norm = normals[i];
      for (const side of [-1, 1] as const) {
        // Skip inner edge cones across deliberate shortcut openings
        if (side === 1 && shortcutConeGapIndices.has(i)) continue;
        const cx = curr.x + norm.rx * coneOffset * side;
        const cz = curr.z + norm.rz * coneOffset * side;
        if (builtMap.getSurfaceAt(cx, cz) === "water_oob") continue;
        const cy = builtMap.getGroundHeightAt(cx, cz);
        conePositions.push([cx, cy, cz]);
      }
    }

    const baseInst = new THREE.InstancedMesh(baseGeo, baseMat, conePositions.length);
    const coneInst = new THREE.InstancedMesh(coneGeo, coneMat, conePositions.length);
    const bandInst = new THREE.InstancedMesh(bandGeo, bandMat, conePositions.length);
    const dummy = new THREE.Object3D();

    conePositions.forEach(([x, y, z], idx) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, idx * 0.45, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      baseInst.setMatrixAt(idx, dummy.matrix);
      coneInst.setMatrixAt(idx, dummy.matrix);
      bandInst.setMatrixAt(idx, dummy.matrix);
    });
    baseInst.instanceMatrix.needsUpdate = true;
    coneInst.instanceMatrix.needsUpdate = true;
    bandInst.instanceMatrix.needsUpdate = true;
    coneInst.castShadow = true;

    overlayGroup.add(baseInst, coneInst, bandInst);
    disposables.push(baseGeo, coneGeo, bandGeo, baseMat, coneMat, bandMat);
  }

  // 5. Bright-Yellow Angled Chevron Signpost Markers flanking each shortcut entry gateway (1 draw call)
  {
    const gapSpans = extractContiguousGapSpans(shortcutConeGapIndices, n);
    const signParts: THREE.BufferGeometry[] = [];
    const signOffset = coneOffset + 0.08;

    // Even spans in shortcutConeGapIndices are shortcut entries (odd spans are exits)
    for (let s = 0; s < gapSpans.length; s += 2) {
      const span = gapSpans[s];
      const flankIndices = [(span.startIdx - 1 + n) % n, (span.endIdx + 1) % n];
      for (const wpIdx of flankIndices) {
        const wp = waypoints[wpIdx];
        const norm = normals[wpIdx];
        const sx = wp.x + norm.rx * signOffset;
        const sz = wp.z + norm.rz * signOffset;
        if (builtMap.getSurfaceAt(sx, sz) === "water_oob") continue;
        const sy = builtMap.getGroundHeightAt(sx, sz);
        signParts.push(
          ...buildShortcutChevronSignpostParts(sx, sy, sz, norm.fx, norm.fz, 1)
        );
      }
    }

    if (signParts.length > 0) {
      const mergedSignGeo = mergeGeometries(signParts, false);
      for (const part of signParts) part.dispose();
      if (mergedSignGeo) {
        const signMat = new THREE.MeshStandardMaterial({
          vertexColors: true,
          flatShading: true,
          roughness: 0.48,
          metalness: 0.06,
        });
        const signMesh = new THREE.Mesh(mergedSignGeo, signMat);
        signMesh.name = "belvoir_shortcut_signposts";
        signMesh.castShadow = true;
        signMesh.receiveShadow = true;
        overlayGroup.add(signMesh);
        disposables.push(mergedSignGeo, signMat);
      }
    }
  }

  // 6. RC-Scaled Checkered Start / Finish Gantry Arch + Full-Width Checkered Strip at Checkpoint 0
  if (cp0) {
    const archGroup = new THREE.Group();
    const archYaw = Math.atan2(-cp0.forward.x, -cp0.forward.z);
    archGroup.position.set(cp0.center.x, cp0.center.y + roadLift, cp0.center.z);
    archGroup.rotation.y = archYaw;

    const spanHalf = laneHalfWidth + KERB_WIDTH + 0.15;
    const pillarGeo = new THREE.BoxGeometry(0.24, 2.05, 0.24);
    const pillarMat = new THREE.MeshStandardMaterial({ color: "#E11D48", flatShading: true, roughness: 0.55 });
    const bannerTex = createCheckeredBannerTexture();
    const bannerGeo = new THREE.BoxGeometry(spanHalf * 2 + 0.3, 0.52, 0.26);
    const bannerMat = new THREE.MeshStandardMaterial({ map: bannerTex, flatShading: true, roughness: 0.5 });

    const leftPillar = new THREE.Mesh(pillarGeo, pillarMat);
    leftPillar.position.set(-spanHalf, 1.02, 0);
    leftPillar.castShadow = true;
    const rightPillar = new THREE.Mesh(pillarGeo, pillarMat);
    rightPillar.position.set(spanHalf, 1.02, 0);
    rightPillar.castShadow = true;
    const banner = new THREE.Mesh(bannerGeo, bannerMat);
    banner.position.set(0, 1.98, 0);
    banner.castShadow = true;

    archGroup.add(leftPillar, rightPillar, banner);
    overlayGroup.add(archGroup);

    // Full-width checkered Start/Finish strip conforming cleanly above the dark tarmac
    const stripGeo = new THREE.PlaneGeometry(laneHalfWidth * 2 - 0.16, 1.15, 8, 2);
    stripGeo.rotateX(-Math.PI / 2);
    stripGeo.rotateY(archYaw);
    const sp = stripGeo.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < sp.count; i++) {
      const wx = cp0.center.x + sp.getX(i);
      const wz = cp0.center.z + sp.getZ(i);
      const wy = builtMap.getGroundHeightAt(wx, wz) + roadLift + 0.022;
      sp.setXYZ(i, wx, wy, wz);
    }
    sp.needsUpdate = true;
    stripGeo.computeVertexNormals();
    const stripMat = new THREE.MeshStandardMaterial({
      map: bannerTex,
      flatShading: true,
      roughness: 0.86,
      polygonOffset: true,
      polygonOffsetFactor: -8,
      polygonOffsetUnits: -8,
    });
    const stripMesh = new THREE.Mesh(stripGeo, stripMat);
    stripMesh.receiveShadow = true;
    overlayGroup.add(stripMesh);

    disposables.push(pillarGeo, pillarMat, bannerTex, bannerGeo, bannerMat, stripGeo, stripMat);
  }

  // 7. Instanced Floating Spinning Aussie Esky '?' Item Crates (3 draw calls total)
  const badgeTex = createEskyQuestionBadgeTexture();
  disposables.push(badgeTex);
  const eskyRenderer = createEskyPadInstancedRenderer(
    track.itemPads.map((pad) => ({
      id: pad.id,
      x: pad.position.x,
      y: pad.position.y,
      z: pad.position.z,
    })),
    0.34,
    badgeTex
  );
  overlayGroup.add(eskyRenderer.group);
  const itemCrateMeshes = new Map<string, THREE.Group>();

  // 8. Interactive Track Features (Ramps, Boost Strips, Static & Dynamic Hazards)
  const trackFeatures = createTrackFeatureVisuals(
    worldData.track,
    (x, z) => worldData.getHeightAt(x, z)
  );
  overlayGroup.add(trackFeatures.group);

  return {
    builtMap,
    worldData,
    overlayGroup,
    eskyRenderer,
    trackFeatures,
    itemCrateMeshes,
    setPadAvailable(padId: string, available: boolean) {
      eskyRenderer.setPadVisible(padId, available);
    },
    update(elapsedSec: number, dt: number) {
      builtMap.update(elapsedSec);
      eskyRenderer.update(elapsedSec);
      trackFeatures.update(elapsedSec, dt);
    },
    dispose() {
      eskyRenderer.dispose();
      trackFeatures.dispose();
      builtMap.dispose();
      for (const d of disposables) d.dispose();
    },
  };
}
