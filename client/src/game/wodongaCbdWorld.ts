import * as THREE from "three";
import type { ItemPadDef, StartSlotDef, SurfaceType, TrackDefinition, TrackWaypoint } from "@dbr/shared";
import { buildWodongaCbdMap } from "../map";
import type { ProvingGroundData } from "../gameplay/sim/provingGround";
import {
  createEskyCoolerMesh,
  createEskyQuestionBadgeTexture,
} from "../models/esky";
import type { BelvoirPlayableWorld } from "./belvoirWorld";

/** Half-width (m) of the street-circuit lane inside the RC witch's hats on Wodonga CBD. */
const CBD_LANE_HALF_WIDTH = 4.2;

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

/**
 * Builds the playable 1:1 Wodonga CBD Street Circuit world ready for 0.25x RC racing:
 *  - Full low-poly Wodonga CBD (High St, Elgin Blvd, Palm Roundabout, Hovell St,
 *    The Cube, Hyphen, Water Tower & Lawrence St Roundabout)
 *  - Tight RC-scaled 8-car staggered starting grid behind High St Start/Finish
 *  - Checkered RC Start/Finish gantry + road strip
 *  - Corner-guiding orange RC witch's hats on sweeping turns & roundabout entries
 *  - 8 rows of 4 floating spinning hinged Aussie Esky '?' item crates
 */
export function createWodongaCbdPlayableWorld(): BelvoirPlayableWorld {
  const builtMap = buildWodongaCbdMap();
  const baseTrack = builtMap.track;
  const n = baseTrack.waypoints.length;

  const waypoints: TrackWaypoint[] = baseTrack.waypoints.map((w) => ({
    ...w,
    halfWidth: CBD_LANE_HALF_WIDTH,
    surface: "path_paved",
  }));

  // Compute smooth right-normal and curvature at each waypoint
  const normals: Array<{ rx: number; rz: number; fx: number; fz: number; curv: number }> = [];
  for (let i = 0; i < n; i++) {
    const prev = waypoints[(i - 1 + n) % n];
    const curr = waypoints[i];
    const next = waypoints[(i + 1) % n];
    const fx = next.x - prev.x;
    const fz = next.z - prev.z;
    const len = Math.hypot(fx, fz) || 1;

    const ax = curr.x - prev.x;
    const az = curr.z - prev.z;
    const bx = next.x - curr.x;
    const bz = next.z - curr.z;
    const al = Math.hypot(ax, az) || 1;
    const bl = Math.hypot(bx, bz) || 1;
    const cross = (ax * bz - az * bx) / (al * bl);

    normals.push({
      fx: fx / len,
      fz: fz / len,
      rx: -fz / len,
      rz: fx / len,
      curv: Math.abs(cross),
    });
  }

  // Tight RC-scaled 8-car staggered starting grid behind Checkpoint 0 on High St
  const cp0 = baseTrack.checkpoints[0];
  const startSlots: StartSlotDef[] = [];
  if (cp0) {
    const fwd = cp0.forward;
    const right = { x: -fwd.z, z: fwd.x };
    const startYaw = Math.atan2(-fwd.x, -fwd.z);
    for (let slot = 0; slot < 8; slot++) {
      const row = Math.floor(slot / 2);
      const side = slot % 2 === 0 ? -1 : 1;
      const backDist = 1.65 + row * 1.55;
      const latOffset = side * 0.68;
      const sx = cp0.center.x - fwd.x * backDist + right.x * latOffset;
      const sz = cp0.center.z - fwd.z * backDist + right.z * latOffset;
      const sy = builtMap.getGroundHeightAt(sx, sz);
      startSlots.push({
        slotIndex: slot,
        position: { x: Number(sx.toFixed(3)), y: Number(sy.toFixed(3)), z: Number(sz.toFixed(3)) },
        yaw: Number(startYaw.toFixed(5)),
      });
    }
  }

  // 8 rows of 4 RC-spaced floating Aussie Esky item pads along High St, Elgin Blvd, Hovell St & Roundabouts
  const itemPads: ItemPadDef[] = [];
  const padFracs = [0.09, 0.21, 0.33, 0.45, 0.57, 0.69, 0.81, 0.92];
  padFracs.forEach((frac, rowIdx) => {
    const wpIdx = Math.floor(frac * n) % n;
    const curr = waypoints[wpIdx];
    const norm = normals[wpIdx];
    const cols = 4;
    for (let c = 0; c < cols; c++) {
      const offset = (c - (cols - 1) / 2) * 1.25;
      const px = curr.x + norm.rx * offset;
      const pz = curr.z + norm.rz * offset;
      const py = builtMap.getGroundHeightAt(px, pz);
      itemPads.push({
        id: `cbd_esky_r${rowIdx}_c${c}`,
        position: { x: Number(px.toFixed(3)), y: Number(py.toFixed(3)), z: Number(pz.toFixed(3)) },
        respawnSec: 6.0,
      });
    }
  });

  const track: TrackDefinition = {
    ...baseTrack,
    waypoints,
    startSlots: startSlots.length > 0 ? startSlots : baseTrack.startSlots,
    itemPads,
  };

  function getClosestWaypointIndex(x: number, z: number): number {
    let bestIdx = 0;
    let bestDistSq = Infinity;
    for (let i = 0; i < n; i++) {
      const w = waypoints[i];
      const dx = w.x - x;
      const dz = w.z - z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  const worldData: ProvingGroundData = {
    track,
    patches: [],
    arenaHalfWidth: Math.max(Math.abs(track.bounds.minX), Math.abs(track.bounds.maxX)),
    arenaHalfDepth: Math.max(Math.abs(track.bounds.minZ), Math.abs(track.bounds.maxZ)),
    getSurfaceAt(x: number, z: number): SurfaceType {
      return builtMap.getSurfaceAt(x, z);
    },
    getHeightAt(x: number, z: number): number {
      return builtMap.getGroundHeightAt(x, z);
    },
    getNearestRespawn(x: number, z: number) {
      const r = builtMap.getNearestRespawn(x, z);
      return { position: { x: r.x, y: r.y, z: r.z }, yaw: r.yaw };
    },
    getClosestWaypointIndex,
  };

  // --- Visual Street-Circuit Race Overlays ---
  const overlayGroup = new THREE.Group();
  overlayGroup.name = "WodongaCbdRaceOverlays";
  const disposables: Array<{ dispose(): void }> = [];

  // 1. Checkered RC Start/Finish Gantry & Road Strip on High Street
  if (cp0) {
    const archGroup = new THREE.Group();
    const gy = builtMap.getGroundHeightAt(cp0.center.x, cp0.center.z);
    const archYaw = Math.atan2(-cp0.forward.x, -cp0.forward.z);
    archGroup.position.set(cp0.center.x, gy, cp0.center.z);
    archGroup.rotation.y = archYaw;

    const spanHalf = CBD_LANE_HALF_WIDTH + 0.4;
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
    const stripGeo = new THREE.PlaneGeometry(CBD_LANE_HALF_WIDTH * 2, 1.25);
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

  // 2. Corner-guiding Orange RC Witch's Hats (1 instanced draw call for cone body + base + white band)
  // Placed along corners & roundabouts (and sparser along straights) to clearly mark street-circuit turns!
  const conePositions: Array<{ x: number; y: number; z: number }> = [];
  for (let i = 0; i < n; i++) {
    const isCorner = normals[i].curv > 0.032;
    if (!isCorner && i % 4 !== 0) continue;
    const curr = waypoints[i];
    const norm = normals[i];
    const offset = CBD_LANE_HALF_WIDTH + 0.35;
    for (const side of [-1, 1] as const) {
      const cx = curr.x + norm.rx * offset * side;
      const cz = curr.z + norm.rz * offset * side;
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

  // 3. RC-Scaled Floating Spinning Hinged Aussie Esky '?' Item Crates
  const badgeTex = createEskyQuestionBadgeTexture();
  disposables.push(badgeTex);
  const itemCrateMeshes = new Map<string, THREE.Group>();
  for (const pad of itemPads) {
    const crate = createEskyCoolerMesh(badgeTex);
    crate.scale.setScalar(0.34);
    crate.userData.restScale = 0.34;
    crate.position.set(pad.position.x, pad.position.y + 0.42, pad.position.z);
    overlayGroup.add(crate);
    itemCrateMeshes.set(pad.id, crate);
  }

  return {
    builtMap,
    worldData,
    overlayGroup,
    itemCrateMeshes,
    dispose() {
      builtMap.dispose();
      for (const d of disposables) d.dispose();
    },
  };
}
