import * as THREE from "three";
import type { ItemPadDef, StartSlotDef, SurfaceType, TrackDefinition, TrackWaypoint } from "@dbr/shared";
import { buildBelvoirParkMap, type BuiltMap } from "../map";
import { samplePlaygroundSurface } from "../map/playgroundColliders";
import type { ProvingGroundData } from "../gameplay/sim/provingGround";
import {
  createEskyCoolerMesh,
  createEskyQuestionBadgeTexture,
} from "../models/esky";

export interface BelvoirPlayableWorld {
  builtMap: BuiltMap;
  worldData: ProvingGroundData;
  overlayGroup: THREE.Group;
  itemCrateMeshes: Map<string, THREE.Group>;
  dispose(): void;
}

/** Half-width (m) of the packed RC racing strip inside the red-and-white kerbs & witch's hats. */
export const RC_TRACK_HALF_WIDTH = 2.65;
const KERB_WIDTH = 0.34;
const KERB_HEIGHT = 0.075;
const CONE_OFFSET = RC_TRACK_HALF_WIDTH + KERB_WIDTH + 0.08;

/** Distance and signed lateral offset from point (px, pz) to closed waypoint loop centerline. */
function projectOntoTrackCenterline(
  px: number,
  pz: number,
  waypoints: readonly TrackWaypoint[]
): { dist: number; wpIdx: number; signedLateral: number } {
  const n = waypoints.length;
  let minDistSq = Infinity;
  let bestWp = 0;
  let bestSigned = 0;
  for (let i = 0; i < n; i++) {
    const a = waypoints[i];
    const b = waypoints[(i + 1) % n];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const lenSq = abx * abx + abz * abz || 1e-6;
    const t = Math.max(0, Math.min(1, ((px - a.x) * abx + (pz - a.z) * abz) / lenSq));
    const cx = a.x + abx * t;
    const cz = a.z + abz * t;
    const dx = px - cx;
    const dz = pz - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 < minDistSq) {
      minDistSq = d2;
      bestWp = i;
      const len = Math.sqrt(lenSq);
      // Right-hand normal of clockwise loop (points toward inside of loop!)
      const rx = -abz / len;
      const rz = abx / len;
      bestSigned = dx * rx + dz * rz;
    }
  }
  return { dist: Math.sqrt(minDistSq), wpIdx: bestWp, signedLateral: bestSigned };
}

function distanceToTrackCenterline(px: number, pz: number, waypoints: readonly TrackWaypoint[]): number {
  return projectOntoTrackCenterline(px, pz, waypoints).dist;
}

/**
 * Multi-surface Belvoir Park track layout matching the real park zones:
 *  - North lakeside promenade & West BBQ/Monolith straight: Bitumen (100% grip — Speed domain)
 *  - Stage 1 East Playground sweep (wp 46..81): SPLIT-LINE CORNER — Loose Sand inside apex (Handling shortcut) vs Bitumen outside!
 *  - South Open Playground loop (wp 82..119): Full-width Packed Dirt rally sector!
 *  - West Liberty Swing sweep (wp 120..137): SPLIT-LINE CORNER — Packed Dirt inside apex vs Bitumen outside!
 */
export function getTrackSurfaceForSegment(wpIdx: number, signedLateral: number): SurfaceType {
  // Split-Line Corner #1: Stage 1 East Playground (Loose Sand inside right half, Bitumen outside left half)
  if (wpIdx >= 46 && wpIdx <= 81) {
    return signedLateral > 0.05 ? "sand_playground" : "path_paved";
  }
  // South Open Playground full-width Packed Dirt rally section
  if (wpIdx >= 82 && wpIdx <= 119) {
    return "path_dirt";
  }
  // Split-Line Corner #2: West Liberty Swing sweep (Packed Dirt inside apex, Bitumen outside)
  if (wpIdx >= 120 && wpIdx <= 137) {
    return signedLateral > 0.05 ? "path_dirt" : "path_paved";
  }
  return "path_paved";
}

const SURFACE_CODE_OUTSIDE = 0;
const SURFACE_CODE_BITUMEN = 1;
const SURFACE_CODE_DIRT = 2;
const SURFACE_CODE_SAND = 3;

function surfaceToGridCode(s: SurfaceType): number {
  if (s === "path_dirt") return SURFACE_CODE_DIRT;
  if (s === "sand_playground") return SURFACE_CODE_SAND;
  return SURFACE_CODE_BITUMEN;
}

function gridCodeToSurface(code: number): SurfaceType {
  if (code === SURFACE_CODE_DIRT) return "path_dirt";
  if (code === SURFACE_CODE_SAND) return "sand_playground";
  return "path_paved";
}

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

const CLEAR_CORRIDOR_RADIUS = 4.2;
const ROAD_LIFT = 0.085;

/**
 * Builds the real Belvoir Park Playground 3D scene for 0.25x RC car racing:
 *  - Clears all non-track props (bushes, tufts, flowers, stumps, rocks, trees) within 4.2m
 *  - Sinks overlapping concrete footpaths underneath so ZERO white streaks poke through
 *  - Smooth packed/paved track strip inside the witch's hats (100% fast/normal speed)
 *  - Low 3D red-and-white racing kerbs hugging both edges of the road
 *  - RC-scaled orange witch's hats outside the kerbs
 *  - RC-scaled checkered Start/Finish gantry & full-width checkered line + tight RC grid
 *  - RC-scaled floating Aussie Esky '?' item crates
 *  - Outside the witch's hats returns grass/park surface so off-track triggers the mild delayed slowdown
 */
export function createBelvoirPlayableWorld(): BelvoirPlayableWorld {
  const builtMap = buildBelvoirParkMap({
    showRaceLine: false,
    clearTrackCorridorRadius: CLEAR_CORRIDOR_RADIUS,
  });
  const baseTrack = builtMap.track;
  const n = baseTrack.waypoints.length;

  // Update waypoint halfWidth and surface type to match Belvoir Park's Bitumen/Dirt/Sand layout
  const waypoints: TrackWaypoint[] = baseTrack.waypoints.map((w, idx) => ({
    ...w,
    halfWidth: RC_TRACK_HALF_WIDTH,
    surface: getTrackSurfaceForSegment(idx, 0),
  }));

  // Compute smooth right-normal at every waypoint
  const normals: Array<{ rx: number; rz: number; fx: number; fz: number }> = [];
  for (let i = 0; i < n; i++) {
    const prev = waypoints[(i - 1 + n) % n];
    const next = waypoints[(i + 1) % n];
    const fx = next.x - prev.x;
    const fz = next.z - prev.z;
    const len = Math.hypot(fx, fz) || 1;
    normals.push({
      fx: fx / len,
      fz: fz / len,
      rx: -fz / len,
      rz: fx / len,
    });
  }

  // Build tight RC-scaled 8-car staggered starting grid behind Checkpoint 0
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
      const sy = builtMap.getGroundHeightAt(sx, sz) + ROAD_LIFT;
      startSlots.push({
        slotIndex: slot,
        position: { x: Number(sx.toFixed(3)), y: Number(sy.toFixed(3)), z: Number(sz.toFixed(3)) },
        yaw: Number(startYaw.toFixed(5)),
      });
    }
  }

  // Build RC-spaced item pad rows cleanly inside the 5.3m paved road strip
  const itemPads: ItemPadDef[] = [];
  const rowIndices = [28, 56, 86, 114, 142, 170, 194];
  rowIndices.forEach((wpIdx, rowIdx) => {
    const curr = waypoints[wpIdx % n];
    const norm = normals[wpIdx % n];
    const cols = 4;
    for (let c = 0; c < cols; c++) {
      const offset = (c - (cols - 1) / 2) * 1.15;
      const px = curr.x + norm.rx * offset;
      const pz = curr.z + norm.rz * offset;
      const py = builtMap.getGroundHeightAt(px, pz) + ROAD_LIFT;
      itemPads.push({
        id: `rc_pad_r${rowIdx}_c${c}`,
        position: { x: Number(px.toFixed(3)), y: Number(py.toFixed(3)), z: Number(pz.toFixed(3)) },
        respawnSec: 6.0,
      });
    }
  });

  // Remove colliders belonging to props cleared inside the 4.2m track corridor
  const clearedColliders = baseTrack.colliders.filter((c) => {
    if (c.kind === "circle" && c.id.startsWith("prop_")) {
      return distanceToTrackCenterline(c.x, c.z, waypoints) >= CLEAR_CORRIDOR_RADIUS;
    }
    return true;
  });

  const track: TrackDefinition = {
    ...baseTrack,
    waypoints,
    startSlots: startSlots.length > 0 ? startSlots : baseTrack.startSlots,
    itemPads,
    colliders: clearedColliders,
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

  // Pre-rasterize track surface (Bitumen / Packed Dirt / Loose Sand / Outside) onto a 0.5m grid for O(1) lookups!
  const gridMinX = Math.floor(track.bounds.minX) - 4;
  const gridMaxX = Math.ceil(track.bounds.maxX) + 4;
  const gridMinZ = Math.floor(track.bounds.minZ) - 4;
  const gridMaxZ = Math.ceil(track.bounds.maxZ) + 4;
  const gridStep = 0.5;
  const gridCols = Math.floor((gridMaxX - gridMinX) / gridStep) + 1;
  const gridRows = Math.floor((gridMaxZ - gridMinZ) / gridStep) + 1;
  const trackSurfaceGrid = new Uint8Array(gridCols * gridRows);
  const insideThreshold = RC_TRACK_HALF_WIDTH + KERB_WIDTH * 0.75;

  for (let rz = 0; rz < gridRows; rz++) {
    const z = gridMinZ + rz * gridStep;
    for (let cx = 0; cx < gridCols; cx++) {
      const x = gridMinX + cx * gridStep;
      const proj = projectOntoTrackCenterline(x, z, waypoints);
      if (proj.dist <= insideThreshold) {
        const surf = getTrackSurfaceForSegment(proj.wpIdx, proj.signedLateral);
        trackSurfaceGrid[rz * gridCols + cx] = surfaceToGridCode(surf);
      }
    }
  }

  function getTrackGridCode(x: number, z: number): number {
    const cx = Math.round((x - gridMinX) / gridStep);
    const cz = Math.round((z - gridMinZ) / gridStep);
    if (cx >= 0 && cx < gridCols && cz >= 0 && cz < gridRows) {
      return trackSurfaceGrid[cz * gridCols + cx];
    }
    const proj = projectOntoTrackCenterline(x, z, waypoints);
    if (proj.dist <= insideThreshold) {
      return surfaceToGridCode(getTrackSurfaceForSegment(proj.wpIdx, proj.signedLateral));
    }
    return SURFACE_CODE_OUTSIDE;
  }

  const worldData: ProvingGroundData = {
    track,
    patches: [],
    arenaHalfWidth: Math.max(Math.abs(track.bounds.minX), Math.abs(track.bounds.maxX)),
    arenaHalfDepth: Math.max(Math.abs(track.bounds.minZ), Math.abs(track.bounds.maxZ)),
    getSurfaceAt(x: number, z: number, currentY?: number): SurfaceType {
      const baseSurf = builtMap.getSurfaceAt(x, z);
      if (baseSurf === "water_oob") return "water_oob";
      // Inside the witch's hats & kerbs: exact Bitumen / Packed Dirt / Loose Sand surface!
      const code = getTrackGridCode(x, z);
      if (code !== SURFACE_CODE_OUTSIDE) return gridCodeToSurface(code);
      // On an elevated playground boardwalk, fort deck, timber ramp, or slide: crisp full-grip surface!
      const pg = samplePlaygroundSurface(x, z, currentY);
      if (pg.onStructure) return pg.surface;
      // Outside the witch's hats: preserve park footpaths/boardwalks/sand, otherwise thick grass
      if (baseSurf === "path_paved" || baseSurf === "boardwalk" || baseSurf === "sand_playground") {
        return baseSurf;
      }
      return "grass";
    },
    getHeightAt(x: number, z: number, currentY?: number): number {
      const baseY = builtMap.getGroundHeightAt(x, z, currentY);
      return getTrackGridCode(x, z) !== SURFACE_CODE_OUTSIDE ? baseY + ROAD_LIFT : baseY;
    },
    getNearestRespawn(x: number, z: number) {
      const r = builtMap.getNearestRespawn(x, z);
      return {
        position: { x: r.x, y: r.y + ROAD_LIFT, z: r.z },
        yaw: r.yaw,
      };
    },
    getClosestWaypointIndex,
  };

  // ── Visual Overlay: Packed Paved Ribbon + Red/White Kerbs + RC Cones ─────
  const overlayGroup = new THREE.Group();
  overlayGroup.name = "belvoir_rc_track_overlay";
  const disposables: Array<{ dispose(): void }> = [];

  // 1. Multi-Surface Track Strip Mesh (Bitumen / Packed Dirt / Loose Sand + crisp Split-Line seams!)
  {
    const roadPositions: number[] = [];
    const roadColors: number[] = [];
    const subCols = 6; // 6 quads across width (3 left half, 3 right half for sharp split-line corner seam!)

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
        const surf = getTrackSurfaceForSegment(i, uMid * RC_TRACK_HALF_WIDTH);
        const col = colorForSurface(surf, i, c);

        const a0x = a.x + na.rx * (RC_TRACK_HALF_WIDTH * u0);
        const a0z = a.z + na.rz * (RC_TRACK_HALF_WIDTH * u0);
        const a1x = a.x + na.rx * (RC_TRACK_HALF_WIDTH * u1);
        const a1z = a.z + na.rz * (RC_TRACK_HALF_WIDTH * u1);

        const b0x = b.x + nb.rx * (RC_TRACK_HALF_WIDTH * u0);
        const b0z = b.z + nb.rz * (RC_TRACK_HALF_WIDTH * u0);
        const b1x = b.x + nb.rx * (RC_TRACK_HALF_WIDTH * u1);
        const b1z = b.z + nb.rz * (RC_TRACK_HALF_WIDTH * u1);

        const a0y = builtMap.getGroundHeightAt(a0x, a0z) + ROAD_LIFT;
        const a1y = builtMap.getGroundHeightAt(a1x, a1z) + ROAD_LIFT;
        const b0y = builtMap.getGroundHeightAt(b0x, b0z) + ROAD_LIFT;
        const b1y = builtMap.getGroundHeightAt(b1x, b1z) + ROAD_LIFT;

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
        const px = curr.x + norm.rx * (RC_TRACK_HALF_WIDTH - 0.14) * side;
        const pz = curr.z + norm.rz * (RC_TRACK_HALF_WIDTH - 0.14) * side;
        const py = builtMap.getGroundHeightAt(px, pz) + ROAD_LIFT + 0.018;
        pts.push(new THREE.Vector3(px, py, pz));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({ color: "#F7F7F2", transparent: true, opacity: 0.82 });
      overlayGroup.add(new THREE.Line(geo, mat));
      disposables.push(geo, mat);
    }
  }

  // 3. Low 3D Alternating Red-and-White Racing Kerbs hugging both sides of the road (1 draw call!)
  {
    const kerbPositions: number[] = [];
    const kerbColors: number[] = [];
    const kerbIndices: number[] = [];
    const redCol = new THREE.Color("#D9383A");
    const whiteCol = new THREE.Color("#F7F7F2");

    let vCursor = 0;
    for (const side of [-1, 1] as const) {
      const innerOff = RC_TRACK_HALF_WIDTH * side;
      const outerOff = (RC_TRACK_HALF_WIDTH + KERB_WIDTH) * side;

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

        const ayIn = builtMap.getGroundHeightAt(axIn, azIn) + ROAD_LIFT;
        const ayOut = builtMap.getGroundHeightAt(axOut, azOut) + ROAD_LIFT;
        const byIn = builtMap.getGroundHeightAt(bxIn, bzIn) + ROAD_LIFT;
        const byOut = builtMap.getGroundHeightAt(bxOut, bzOut) + ROAD_LIFT;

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
          // Right kerb
          kerbIndices.push(v0 + 0, v0 + 1, v0 + 2, v0 + 1, v0 + 3, v0 + 2);
          kerbIndices.push(v0 + 1, v0 + 4, v0 + 3, v0 + 4, v0 + 5, v0 + 3);
        } else {
          // Left kerb (flip winding so normals face +Y and outward)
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

  // 4. RC-Scaled Orange Witch's Hats (Traffic Cones) along the outside of the kerbs!
  {
    const { baseGeo, coneGeo, bandGeo } = createWitchHatConeTemplate();
    const baseMat = new THREE.MeshStandardMaterial({ color: "#1E293B", flatShading: true, roughness: 0.85 });
    const coneMat = new THREE.MeshStandardMaterial({ color: "#F97316", flatShading: true, roughness: 0.55 });
    const bandMat = new THREE.MeshStandardMaterial({ color: "#F8FAFC", flatShading: true, roughness: 0.45 });

    const conePositions: Array<[number, number, number]> = [];
    const coneStride = 3; // Every ~6.3m so corners read clearly at RC height!
    for (let i = 0; i < n; i += coneStride) {
      const curr = waypoints[i];
      const norm = normals[i];
      for (const side of [-1, 1] as const) {
        const cx = curr.x + norm.rx * CONE_OFFSET * side;
        const cz = curr.z + norm.rz * CONE_OFFSET * side;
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

  // 5. RC-Scaled Checkered Start / Finish Gantry Arch + Full-Width Checkered Strip at Checkpoint 0
  if (cp0) {
    const archGroup = new THREE.Group();
    const archYaw = Math.atan2(-cp0.forward.x, -cp0.forward.z);
    archGroup.position.set(cp0.center.x, cp0.center.y + ROAD_LIFT, cp0.center.z);
    archGroup.rotation.y = archYaw;

    const spanHalf = RC_TRACK_HALF_WIDTH + KERB_WIDTH + 0.15;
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
    const stripGeo = new THREE.PlaneGeometry(RC_TRACK_HALF_WIDTH * 2 - 0.16, 1.15, 8, 2);
    stripGeo.rotateX(-Math.PI / 2);
    stripGeo.rotateY(archYaw);
    const sp = stripGeo.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < sp.count; i++) {
      const wx = cp0.center.x + sp.getX(i);
      const wz = cp0.center.z + sp.getZ(i);
      const wy = builtMap.getGroundHeightAt(wx, wz) + ROAD_LIFT + 0.022;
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

  // 6. RC-Scaled Floating Spinning Hinged Aussie Esky '?' Item Crates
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
