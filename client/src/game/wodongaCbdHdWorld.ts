import * as THREE from "three";
import type { ScaleOverrides } from "@dbr/shared";
import { buildWodongaCbdHdMap } from "../map";
import {
  createEskyPadInstancedRenderer,
  createEskyQuestionBadgeTexture,
} from "../models/esky";
import { createTrackFeatureVisuals } from "./trackFeatureMeshes";
import type { BelvoirPlayableWorld } from "./belvoirWorld";
import { createWodongaCbdHdWorldData } from "./worlds/wodongaCbdHdWorldData";

export type WodongaCbdHdPlayableWorld = BelvoirPlayableWorld;

function createCheckeredBannerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const sq = 16;
  for (let y = 0; y < canvas.height; y += sq) {
    for (let x = 0; x < canvas.width; x += sq) {
      const dark = (x / sq + y / sq) % 2 === 0;
      ctx.fillStyle = dark ? "#18202B" : "#F8FAFC";
      ctx.fillRect(x, y, sq, sq);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds the playable 1:1 **Wodonga CBD — Full 3D Grand Tour (`wodonga-cbd-hd`)** world:
 *  - Pure world data from `createWodongaCbdHdWorldData()` (shared with authoritative LAN server)
 *  - Full-fidelity chunked GLB of `Wodonga-CBD.blend` (zero decimation, <= 35 visible draw calls)
 *  - Checkered RC Start/Finish gantry + flush finish strip on High St South
 *  - Corner-guiding orange RC witch's hats (instanced, 3 draw calls total) + floating Aussie Esky
 *    `?` item crates (instanced, 3 draw calls total) + subtle glowing turn-chevron road arrows at
 *    every major street turn so navigating the 3.47 km 8-street Grand Tour feels intuitive & crisp!
 *  - Batched interactive track features (7 ramps, 13 boost strips, 5 static & 4 dynamic hazards)
 */
export function createWodongaCbdHdPlayableWorld(
  scale?: Partial<ScaleOverrides>
): WodongaCbdHdPlayableWorld {
  const pure = createWodongaCbdHdWorldData(scale);
  const { worldData, normals, laneHalfWidth, roadLift, shortcutConeGapIndices } = pure;
  const track = worldData.track;
  const waypoints = track.waypoints;
  const n = waypoints.length;
  const cp0 = track.checkpoints[0];

  const builtMap = buildWodongaCbdHdMap({
    showRaceLine: false,
    ...(scale ? { scale } : {}),
  });

  const overlayGroup = new THREE.Group();
  overlayGroup.name = "WodongaCbdHdRaceOverlays";
  const disposables: Array<{ dispose(): void }> = [];

  // 1. Checkered RC Start/Finish Gantry & Road Strip on High Street South
  if (cp0) {
    const archGroup = new THREE.Group();
    const gy = builtMap.getGroundHeightAt(cp0.center.x, cp0.center.z) + roadLift;
    const archYaw = Math.atan2(-cp0.forward.x, -cp0.forward.z);
    archGroup.position.set(cp0.center.x, gy, cp0.center.z);
    archGroup.rotation.y = archYaw;

    const spanHalf = laneHalfWidth + 0.45;
    const pillarGeo = new THREE.BoxGeometry(0.3, 2.5, 0.3);
    const pillarMat = new THREE.MeshStandardMaterial({
      color: "#006B4F",
      flatShading: true,
      roughness: 0.52,
    });
    const bannerTex = createCheckeredBannerTexture();
    const bannerGeo = new THREE.BoxGeometry(spanHalf * 2 + 0.4, 0.6, 0.3);
    const bannerMat = new THREE.MeshStandardMaterial({
      map: bannerTex,
      flatShading: true,
      roughness: 0.48,
    });

    const leftPillar = new THREE.Mesh(pillarGeo, pillarMat);
    leftPillar.position.set(-spanHalf, 1.25, 0);
    leftPillar.castShadow = true;
    const rightPillar = new THREE.Mesh(pillarGeo, pillarMat);
    rightPillar.position.set(spanHalf, 1.25, 0);
    rightPillar.castShadow = true;
    const banner = new THREE.Mesh(bannerGeo, bannerMat);
    banner.position.set(0, 2.42, 0);
    banner.castShadow = true;

    archGroup.add(leftPillar, rightPillar, banner);
    overlayGroup.add(archGroup);

    const stripGeo = new THREE.PlaneGeometry(laneHalfWidth * 2, 1.35);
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

  // 2. Corner-guiding Orange RC Witch's Hats + Turn Chevron Road Guides (instanced = 4 draw calls total!)
  const conePositions: Array<{ x: number; y: number; z: number }> = [];
  const arrowGuides: Array<{ x: number; y: number; z: number; yaw: number }> = [];
  const coneOffset = laneHalfWidth + 0.25;

  for (let i = 0; i < n; i++) {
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

    const isCorner = curv > 0.045;
    const norm = normals[i];

    // Place clean painted yellow chevron guide arrows on road surface at sharp corners & every ~60m
    if (isCorner || i % 6 === 0) {
      arrowGuides.push({
        x: curr.x,
        y: builtMap.getGroundHeightAt(curr.x, curr.z) + 0.045,
        z: curr.z,
        yaw: Math.atan2(-norm.fx, -norm.fz),
      });
    }

    if (!isCorner && i % 3 !== 0) continue;

    for (const side of [-1, 1] as const) {
      const cx = curr.x + norm.rx * coneOffset * side;
      const cz = curr.z + norm.rz * coneOffset * side;
      if (builtMap.getSurfaceAt(cx, cz) !== "path_paved") continue;
      const cy = builtMap.getGroundHeightAt(cx, cz);
      conePositions.push({ x: cx, y: cy, z: cz });
    }
  }

  if (conePositions.length > 0) {
    const baseGeo = new THREE.BoxGeometry(0.32, 0.05, 0.32);
    const bodyGeo = new THREE.ConeGeometry(0.13, 0.38, 6);
    const bandGeo = new THREE.CylinderGeometry(0.068, 0.095, 0.085, 6);
    const orangeMat = new THREE.MeshStandardMaterial({
      color: "#F97316",
      flatShading: true,
      roughness: 0.72,
    });
    const whiteMat = new THREE.MeshStandardMaterial({
      color: "#F8FAFC",
      flatShading: true,
      roughness: 0.65,
    });

    const baseInst = new THREE.InstancedMesh(baseGeo, orangeMat, conePositions.length);
    const bodyInst = new THREE.InstancedMesh(bodyGeo, orangeMat, conePositions.length);
    const bandInst = new THREE.InstancedMesh(bandGeo, whiteMat, conePositions.length);
    bodyInst.castShadow = true;

    const dummy = new THREE.Object3D();
    for (let idx = 0; idx < conePositions.length; idx++) {
      const p = conePositions[idx];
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
    }
    baseInst.instanceMatrix.needsUpdate = true;
    bodyInst.instanceMatrix.needsUpdate = true;
    bandInst.instanceMatrix.needsUpdate = true;
    overlayGroup.add(baseInst, bodyInst, bandInst);
    disposables.push(baseGeo, bodyGeo, bandGeo, orangeMat, whiteMat);
  }

  // Painted yellow road-direction chevron markers (1 draw call total for the entire 3.47 km circuit!)
  if (arrowGuides.length > 0) {
    const shape = new THREE.Shape();
    shape.moveTo(0, 1.35);
    shape.lineTo(1.25, -0.35);
    shape.lineTo(0.62, -0.35);
    shape.lineTo(0, 0.52);
    shape.lineTo(-0.62, -0.35);
    shape.lineTo(-1.25, -0.35);
    shape.closePath();

    const arrowGeo = new THREE.ShapeGeometry(shape);
    arrowGeo.rotateX(-Math.PI / 2);
    const arrowMat = new THREE.MeshBasicMaterial({
      color: "#FACC15",
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    const arrowInst = new THREE.InstancedMesh(arrowGeo, arrowMat, arrowGuides.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < arrowGuides.length; i++) {
      const a = arrowGuides[i];
      dummy.position.set(a.x, a.y, a.z);
      dummy.rotation.set(0, a.yaw, 0);
      dummy.updateMatrix();
      arrowInst.setMatrixAt(i, dummy.matrix);
    }
    arrowInst.instanceMatrix.needsUpdate = true;
    overlayGroup.add(arrowInst);
    disposables.push(arrowGeo, arrowMat);
  }

  // 3. Instanced Floating Spinning Aussie Esky '?' Item Crates (3 draw calls total)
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

  // 4. Interactive Track Features (7 Ramps, 13 Boost Strips, 5 Static & 4 Dynamic Hazards)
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
