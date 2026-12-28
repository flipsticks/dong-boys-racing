import * as THREE from "three";
import { buildBelvoirParkMap, type BuiltMap } from "../map";
import type { ProvingGroundData } from "../gameplay/sim/provingGround";
import {
  createEskyCoolerMesh,
  createEskyQuestionBadgeTexture,
} from "../gameplay/view/arenaMesh";

export interface BelvoirPlayableWorld {
  builtMap: BuiltMap;
  worldData: ProvingGroundData;
  overlayGroup: THREE.Group;
  itemCrateMeshes: Map<string, THREE.Group>;
  dispose(): void;
}

/**
 * Builds the real Belvoir Park Playground 3D scene, adapts its spatial queries
 * to `ProvingGroundData` for `RaceSimulation`, and overlays a clear rough-track
 * visual ribbon (subtle chalk edges, outer guide cones, start/finish arch, and
 * floating Aussie Esky '?' item crates) so drivers can easily read the cleared
 * loop through the park.
 */
export function createBelvoirPlayableWorld(): BelvoirPlayableWorld {
  const builtMap = buildBelvoirParkMap({ showRaceLine: true });
  const { track } = builtMap;
  const waypoints = track.waypoints;
  const n = waypoints.length;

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
    getSurfaceAt(x: number, z: number) {
      return builtMap.getSurfaceAt(x, z);
    },
    getHeightAt(x: number, z: number) {
      return builtMap.getGroundHeightAt(x, z);
    },
    getNearestRespawn(x: number, z: number) {
      const r = builtMap.getNearestRespawn(x, z);
      return {
        position: { x: r.x, y: r.y, z: r.z },
        yaw: r.yaw,
      };
    },
    getClosestWaypointIndex,
  };

  // ── Rough Track Visual Overlay ────────────────────────────────────────────
  const overlayGroup = new THREE.Group();
  overlayGroup.name = "belvoir_rough_track_overlay";
  const disposables: Array<{ dispose(): void }> = [];

  // 1. Subtle painted chalk edge lines along the cleared rough-track corridor (±3.4m)
  const guideHalfWidth = 3.4;
  for (const side of [-1, 1] as const) {
    const linePts: THREE.Vector3[] = [];
    for (let i = 0; i <= n; i++) {
      const prev = waypoints[(i - 1 + n) % n];
      const curr = waypoints[i % n];
      const next = waypoints[(i + 1) % n];
      const fx = next.x - prev.x;
      const fz = next.z - prev.z;
      const len = Math.hypot(fx, fz) || 1;
      const rx = -fz / len;
      const rz = fx / len;
      const px = curr.x + rx * guideHalfWidth * side;
      const pz = curr.z + rz * guideHalfWidth * side;
      const py = builtMap.getGroundHeightAt(px, pz) + 0.14;
      linePts.push(new THREE.Vector3(px, py, pz));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(linePts);
    const mat = new THREE.LineDashedMaterial({
      color: side === -1 ? "#FFFDF5" : "#FFE066",
      dashSize: 2.2,
      gapSize: 1.4,
      transparent: true,
      opacity: 0.72,
    });
    const line = new THREE.Line(geo, mat);
    line.computeLineDistances();
    overlayGroup.add(line);
    disposables.push(geo, mat);
  }

  // 2. Low-poly orange/white guide cones on the outer edges (outside the clear path!)
  const coneGeo = new THREE.ConeGeometry(0.26, 0.72, 6);
  coneGeo.translate(0, 0.36, 0);
  const coneMat = new THREE.MeshStandardMaterial({
    color: "#F97316",
    flatShading: true,
    roughness: 0.65,
  });
  const conePositions: Array<[number, number, number]> = [];
  const coneStride = 7;
  for (let i = 0; i < n; i += coneStride) {
    const prev = waypoints[(i - 1 + n) % n];
    const curr = waypoints[i];
    const next = waypoints[(i + 1) % n];
    const fx = next.x - prev.x;
    const fz = next.z - prev.z;
    const len = Math.hypot(fx, fz) || 1;
    const rx = -fz / len;
    const rz = fx / len;
    for (const side of [-1, 1] as const) {
      const cx = curr.x + rx * (guideHalfWidth + 0.45) * side;
      const cz = curr.z + rz * (guideHalfWidth + 0.45) * side;
      if (builtMap.getSurfaceAt(cx, cz) === "water_oob") continue;
      const cy = builtMap.getGroundHeightAt(cx, cz);
      conePositions.push([cx, cy, cz]);
    }
  }
  const coneInst = new THREE.InstancedMesh(coneGeo, coneMat, conePositions.length);
  const dummy = new THREE.Object3D();
  conePositions.forEach(([x, y, z], idx) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, idx * 0.7, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    coneInst.setMatrixAt(idx, dummy.matrix);
  });
  coneInst.instanceMatrix.needsUpdate = true;
  coneInst.castShadow = true;
  overlayGroup.add(coneInst);
  disposables.push(coneGeo, coneMat);

  // 3. Overhead Start / Finish Arch at Checkpoint 0 (wide clear span: 9.6m)
  const cp0 = track.checkpoints[0];
  if (cp0) {
    const archGroup = new THREE.Group();
    const archYaw = Math.atan2(-cp0.forward.x, -cp0.forward.z);
    archGroup.position.set(cp0.center.x, cp0.center.y, cp0.center.z);
    archGroup.rotation.y = archYaw;

    const pillarGeo = new THREE.BoxGeometry(0.55, 5.2, 0.55);
    const pillarMat = new THREE.MeshStandardMaterial({ color: "#E11D48", flatShading: true, roughness: 0.55 });
    const bannerGeo = new THREE.BoxGeometry(10.2, 1.15, 0.55);
    const bannerMat = new THREE.MeshStandardMaterial({ color: "#1E293B", flatShading: true, roughness: 0.5 });

    const leftPillar = new THREE.Mesh(pillarGeo, pillarMat);
    leftPillar.position.set(-4.8, 2.6, 0);
    leftPillar.castShadow = true;
    const rightPillar = new THREE.Mesh(pillarGeo, pillarMat);
    rightPillar.position.set(4.8, 2.6, 0);
    rightPillar.castShadow = true;
    const banner = new THREE.Mesh(bannerGeo, bannerMat);
    banner.position.set(0, 5.0, 0);
    banner.castShadow = true;

    archGroup.add(leftPillar, rightPillar, banner);
    overlayGroup.add(archGroup);
    disposables.push(pillarGeo, pillarMat, bannerGeo, bannerMat);
  }

  // 4. Floating spinning Aussie Esky '?' Item Crates
  const badgeTex = createEskyQuestionBadgeTexture();
  disposables.push(badgeTex);
  const itemCrateMeshes = new Map<string, THREE.Group>();
  for (const pad of track.itemPads) {
    const crate = createEskyCoolerMesh(badgeTex);
    crate.position.set(pad.position.x, pad.position.y + 0.5, pad.position.z);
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
