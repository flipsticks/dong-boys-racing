import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { ScaleOverrides } from "@dbr/shared";
import { buildWodongaCbdMap } from "../map";
import {
  createEskyPadInstancedRenderer,
  createEskyQuestionBadgeTexture,
} from "../models/esky";
import { createTrackFeatureVisuals } from "./trackFeatureMeshes";
import type { BelvoirPlayableWorld } from "./belvoirWorld";
import { createWodongaCbdWorldData } from "./worlds/wodongaCbdWorldData";

export type WodongaCbdPlayableWorld = BelvoirPlayableWorld;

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
  const yaw = Math.atan2(-fx, -fz) - side * 0.35;
  const parts: THREE.BufferGeometry[] = [
    makeVertexColoredBox(0.22, 0.04, 0.22, 0x1e293b, 0, 0.02, 0),
    makeVertexColoredBox(0.07, 0.58, 0.07, 0x1e293b, 0, 0.31, 0),
    makeVertexColoredBox(0.60, 0.36, 0.05, 0xfacc15, 0, 0.64, 0),
  ];

  for (const cx of [-0.115, 0.115]) {
    parts.push(
      makeVertexColoredBox(0.17, 0.044, 0.07, 0x111827, cx, 0.695, 0, -side * 0.75),
      makeVertexColoredBox(0.17, 0.044, 0.07, 0x111827, cx, 0.585, 0, side * 0.75)
    );
  }

  for (const part of parts) {
    part.rotateY(yaw);
    part.translate(wx, wy, wz);
  }
  return parts;
}

/**
 * Builds the playable 1:1 Wodonga CBD Street Circuit world ready for 0.25x RC racing:
 *  - Pure world data from `createWodongaCbdWorldData()` (zero duplicated physics/feature math)
 *  - Full low-poly Wodonga CBD (High St, Elgin Blvd, Palm Roundabout, Hovell St,
 *    The Cube, Hyphen, Water Tower & Lawrence St Roundabout)
 *  - Checkered RC Start/Finish gantry + road strip on High St
 *  - Corner-guiding orange RC witch's hats with clean shortcut gateways + bright-yellow chevron signposts
 *  - Instanced floating Aussie Esky '?' item crates (3 draw calls total)
 *  - Batched interactive track features (ramps, boost strips, static & dynamic hazards)
 */
export function createWodongaCbdPlayableWorld(
  scale?: Partial<ScaleOverrides>
): WodongaCbdPlayableWorld {
  const pure = createWodongaCbdWorldData(scale);
  const { worldData, normals, laneHalfWidth, roadLift, shortcutConeGapIndices } = pure;
  const track = worldData.track;
  const waypoints = track.waypoints;
  const n = waypoints.length;
  const cp0 = track.checkpoints[0];

  const builtMap = buildWodongaCbdMap({
    showRaceLine: false,
    ...(scale ? { scale } : {}),
  });

  // --- Visual Street-Circuit Race Overlays ---
  const overlayGroup = new THREE.Group();
  overlayGroup.name = "WodongaCbdRaceOverlays";
  const disposables: Array<{ dispose(): void }> = [];

  // 1. Checkered RC Start/Finish Gantry & Road Strip on High Street
  if (cp0) {
    const archGroup = new THREE.Group();
    const gy = builtMap.getGroundHeightAt(cp0.center.x, cp0.center.z) + roadLift;
    const archYaw = Math.atan2(-cp0.forward.x, -cp0.forward.z);
    archGroup.position.set(cp0.center.x, gy, cp0.center.z);
    archGroup.rotation.y = archYaw;

    const spanHalf = laneHalfWidth + 0.4;
    const pillarGeo = new THREE.BoxGeometry(0.28, 2.35, 0.28);
    const pillarMat = new THREE.MeshStandardMaterial({ color: "#E11D48", flatShading: true, roughness: 0.55 });
    const bannerTex = createCheckeredBannerTexture();
    const bannerGeo = new THREE.BoxGeometry(spanHalf * 2 + 0.35, 0.56, 0.28);
    const bannerMat = new THREE.MeshStandardMaterial({ map: bannerTex, flatShading: true, roughness: 0.5 });

    const leftPillar = new THREE.Mesh(pillarGeo, pillarMat);
    leftPillar.position.set(-spanHalf, 1.17, 0);
    leftPillar.castShadow = true;
    const rightPillar = new THREE.Mesh(pillarGeo, pillarMat);
    rightPillar.position.set(spanHalf, 1.17, 0);
    rightPillar.castShadow = true;
    const banner = new THREE.Mesh(bannerGeo, bannerMat);
    banner.position.set(0, 2.28, 0);
    banner.castShadow = true;

    archGroup.add(leftPillar, rightPillar, banner);
    overlayGroup.add(archGroup);

    // Checkered road finish strip flush over High St asphalt
    const stripGeo = new THREE.PlaneGeometry(laneHalfWidth * 2, 1.25);
    stripGeo.rotateX(-Math.PI / 2);
    stripGeo.rotateY(archYaw);
    stripGeo.translate(cp0.center.x, gy + 0.055, cp0.center.z);
    const stripMat = new THREE.MeshStandardMaterial({
      map: bannerTex,
      flatShading: true,
      roughness: 0.85,
      polygonOffset: true,
      polygonOffsetFactor: -6,
      polygonOffsetUnits: -6,
    });
    const stripMesh = new THREE.Mesh(stripGeo, stripMat);
    stripMesh.receiveShadow = true;
    overlayGroup.add(stripMesh);

    disposables.push(pillarGeo, pillarMat, bannerTex, bannerGeo, bannerMat, stripGeo, stripMat);
  }

  // 2. Corner-guiding Orange RC Witch's Hats (skipping edge cones across shortcut gateways)
  const conePositions: Array<{ x: number; y: number; z: number }> = [];
  const coneOffset = laneHalfWidth + 0.35;
  for (let i = 0; i < n; i++) {
    // Skip edge cones across deliberate shortcut openings (High St, Mann Central, Cube Plaza)
    if (shortcutConeGapIndices.has(i)) continue;

    const prev = waypoints[(i - 1 + n) % n];
    const curr = waypoints[i];
    const next = waypoints[(i + 1) % n];
    const ax = curr.x - prev.x;
    const az = curr.z - prev.z;
    const bx = next.x - curr.x;
    const bz = next.z - curr.z;
    const al = Math.hypot(ax, az) || 1;
    const bl = Math.hypot(bx, bz) || 1;
    const curv = Math.abs((ax * bz - az * bx) / (al * bl));

    const isCorner = curv > 0.032;
    if (!isCorner && i % 4 !== 0) continue;

    const norm = normals[i];
    for (const side of [-1, 1] as const) {
      const cx = curr.x + norm.rx * coneOffset * side;
      const cz = curr.z + norm.rz * coneOffset * side;
      // Only place cones on paved road edges (skip inside roundabout grass islands)
      if (builtMap.getSurfaceAt(cx, cz) !== "path_paved") continue;
      const cy = builtMap.getGroundHeightAt(cx, cz);
      conePositions.push({ x: cx, y: cy, z: cz });
    }
  }

  if (conePositions.length > 0) {
    const baseGeo = new THREE.BoxGeometry(0.32, 0.05, 0.32);
    const bodyGeo = new THREE.ConeGeometry(0.13, 0.38, 6);
    const bandGeo = new THREE.CylinderGeometry(0.068, 0.095, 0.085, 6);
    const orangeMat = new THREE.MeshStandardMaterial({ color: "#F97316", flatShading: true, roughness: 0.72 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: "#F8FAFC", flatShading: true, roughness: 0.65 });

    const baseInst = new THREE.InstancedMesh(baseGeo, orangeMat, conePositions.length);
    const bodyInst = new THREE.InstancedMesh(bodyGeo, orangeMat, conePositions.length);
    const bandInst = new THREE.InstancedMesh(bandGeo, whiteMat, conePositions.length);
    bodyInst.castShadow = true;

    const dummy = new THREE.Object3D();
    conePositions.forEach((p, idx) => {
      dummy.position.set(p.x, p.y + 0.025, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      baseInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(p.x, p.y + 0.21, p.z);
      dummy.updateMatrix();
      bodyInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(p.x, p.y + 0.22, p.z);
      dummy.updateMatrix();
      bandInst.setMatrixAt(idx, dummy.matrix);
    });
    baseInst.instanceMatrix.needsUpdate = true;
    bodyInst.instanceMatrix.needsUpdate = true;
    bandInst.instanceMatrix.needsUpdate = true;
    overlayGroup.add(baseInst, bodyInst, bandInst);
    disposables.push(baseGeo, bodyGeo, bandGeo, orangeMat, whiteMat);
  }

  // 3. Bright-Yellow Angled Chevron Signpost Markers flanking each shortcut entry gateway (1 draw call)
  {
    const gapSpans = extractContiguousGapSpans(shortcutConeGapIndices, n);
    const signParts: THREE.BufferGeometry[] = [];
    const signOffset = coneOffset + 0.12;
    const shortcutFeatures: Array<{ x: number; z: number }> = [
      ...(track.ramps ?? []),
      ...(track.boostStrips ?? []),
    ];

    // Even spans are shortcut entries, paired with odd spans (exits)
    for (let s = 0; s < gapSpans.length; s += 2) {
      const entrySpan = gapSpans[s];
      const exitSpan = gapSpans[s + 1] ?? entrySpan;
      const entryMidIdx = Math.floor((entrySpan.startIdx + entrySpan.endIdx) * 0.5) % n;
      const exitMidIdx = Math.floor((exitSpan.startIdx + exitSpan.endIdx) * 0.5) % n;
      const entryWp = waypoints[entryMidIdx];
      const exitWp = waypoints[exitMidIdx];
      const entryNorm = normals[entryMidIdx];

      // Determine which side (+1 right or -1 left) the shortcut opens toward via nearest track feature
      const pairMidX = (entryWp.x + exitWp.x) * 0.5;
      const pairMidZ = (entryWp.z + exitWp.z) * 0.5;
      let side: 1 | -1 = 1;
      let bestDistSq = Infinity;
      for (const feat of shortcutFeatures) {
        const dx = feat.x - pairMidX;
        const dz = feat.z - pairMidZ;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          const lateral = (feat.x - entryWp.x) * entryNorm.rx + (feat.z - entryWp.z) * entryNorm.rz;
          if (Math.abs(lateral) > 0.2) {
            side = lateral > 0 ? 1 : -1;
          }
        }
      }

      const flankIndices = [(entrySpan.startIdx - 1 + n) % n, (entrySpan.endIdx + 1) % n];
      for (const wpIdx of flankIndices) {
        const wp = waypoints[wpIdx];
        const norm = normals[wpIdx];
        const sx = wp.x + norm.rx * signOffset * side;
        const sz = wp.z + norm.rz * signOffset * side;
        if (builtMap.getSurfaceAt(sx, sz) === "water_oob") continue;
        const sy = builtMap.getGroundHeightAt(sx, sz);
        signParts.push(
          ...buildShortcutChevronSignpostParts(sx, sy, sz, norm.fx, norm.fz, side)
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
        signMesh.name = "cbd_shortcut_signposts";
        signMesh.castShadow = true;
        signMesh.receiveShadow = true;
        overlayGroup.add(signMesh);
        disposables.push(mergedSignGeo, signMat);
      }
    }
  }

  // 4. Instanced Floating Spinning Aussie Esky '?' Item Crates (3 draw calls total)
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

  // 5. Interactive Track Features (Ramps, Boost Strips, Static & Dynamic Hazards)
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
