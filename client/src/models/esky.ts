import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createPowerUpMesh, type ActiveId } from "./powerups";

const LID_HINGE_POS = new THREE.Vector3(0, 0.49, -0.59);
const LID_HINGE_OFFSET_MAT = new THREE.Matrix4().makeTranslation(
  LID_HINGE_POS.x,
  LID_HINGE_POS.y,
  LID_HINGE_POS.z
);
const ZERO_MATRIX = new THREE.Matrix4().makeScale(0, 0, 0);

interface SharedEskyAssets {
  tubGeo: THREE.BufferGeometry;
  lidGeo: THREE.BufferGeometry;
  badgeGeo: THREE.BufferGeometry;
  eskyVertexMat: THREE.MeshStandardMaterial;
}

let cachedEskyAssets: SharedEskyAssets | null = null;
let cachedDefaultBadgeTex: THREE.CanvasTexture | null = null;
const cachedBadgeMats = new WeakMap<THREE.CanvasTexture, THREE.MeshStandardMaterial>();

function makeColoredBox(
  w: number,
  h: number,
  d: number,
  hex: string,
  x: number,
  y: number,
  z: number
): THREE.BufferGeometry {
  const raw = new THREE.BoxGeometry(w, h, d);
  const geo = raw.toNonIndexed();
  raw.dispose();
  geo.deleteAttribute("uv");
  geo.translate(x, y, z);
  geo.computeVertexNormals();

  const count = geo.attributes.position.count;
  const col = new THREE.Color(hex);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geo;
}

function getSharedEskyAssets(): SharedEskyAssets {
  if (cachedEskyAssets) return cachedEskyAssets;

  // 1. Merged cooler tub (base foot + 4 walls + left/right carry handles & mounts)
  const tubParts: THREE.BufferGeometry[] = [
    // Lower cooler tub recessed base foot
    makeColoredBox(1.74, 0.14, 1.06, "#154A8A", 0, -0.5, 0),
  ];
  for (const side of [-1, 1]) {
    // Four walls keep the inside visible after the lid lifts
    tubParts.push(makeColoredBox(1.86, 0.94, 0.09, "#1D63B8", 0, 0.02, side * 0.545));
    tubParts.push(makeColoredBox(0.09, 0.94, 1.0, "#1D63B8", side * 0.885, 0.02, 0));
    // Classic white side carry handles (grip + 2 mounts per side)
    tubParts.push(makeColoredBox(0.14, 0.14, 0.62, "#F7F7F2", side * 1.04, 0.28, 0));
    for (const zEnd of [-0.24, 0.24]) {
      tubParts.push(makeColoredBox(0.16, 0.18, 0.12, "#F7F7F2", side * 0.97, 0.34, zEnd));
    }
  }
  const tubGeo = mergeGeometries(tubParts, false)!;
  for (const p of tubParts) p.dispose();
  tubGeo.userData.shared = true;

  // 2. Merged hinged lid (lid + molded top deck + front clasp/latch) in hinge-local space
  const lidParts: THREE.BufferGeometry[] = [
    makeColoredBox(1.96, 0.24, 1.28, "#F7F7F2", 0, 0.58 - LID_HINGE_POS.y, 0 - LID_HINGE_POS.z),
    makeColoredBox(1.66, 0.09, 0.98, "#F7F7F2", 0, 0.72 - LID_HINGE_POS.y, 0 - LID_HINGE_POS.z),
    makeColoredBox(0.32, 0.22, 0.12, "#CBD5E1", 0, 0.48 - LID_HINGE_POS.y, 0.64 - LID_HINGE_POS.z),
  ];
  const lidGeo = mergeGeometries(lidParts, false)!;
  for (const p of lidParts) p.dispose();
  lidGeo.userData.shared = true;

  // 3. Merged front & back '?' badges (preserves UVs)
  const frontBadge = new THREE.PlaneGeometry(0.66, 0.66);
  frontBadge.translate(0, 0.02, 0.6);
  const backBadge = new THREE.PlaneGeometry(0.66, 0.66);
  backBadge.rotateY(Math.PI);
  backBadge.translate(0, 0.02, -0.6);
  const badgeGeo = mergeGeometries([frontBadge, backBadge], false)!;
  frontBadge.dispose();
  backBadge.dispose();
  badgeGeo.userData.shared = true;

  const eskyVertexMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.44,
    metalness: 0.06,
    flatShading: true,
  });
  eskyVertexMat.userData.shared = true;

  cachedEskyAssets = { tubGeo, lidGeo, badgeGeo, eskyVertexMat };
  return cachedEskyAssets;
}

function getDefaultBadgeTexture(): THREE.CanvasTexture {
  if (!cachedDefaultBadgeTex) {
    cachedDefaultBadgeTex = createEskyQuestionBadgeTexture();
  }
  return cachedDefaultBadgeTex;
}

function getSharedBadgeMat(badgeTex?: THREE.CanvasTexture): THREE.MeshStandardMaterial {
  const tex = badgeTex ?? getDefaultBadgeTexture();
  let mat = cachedBadgeMats.get(tex);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.4,
      flatShading: true,
    });
    mat.userData.shared = true;
    cachedBadgeMats.set(tex, mat);
  }
  return mat;
}

export function createEskyQuestionBadgeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  // Classic Aussie blue background with crisp white border & subtle '?' badge
  ctx.fillStyle = "#1D63B8";
  ctx.fillRect(0, 0, 128, 128);

  // Rounded white plaque in the center
  ctx.fillStyle = "#F7F7F2";
  ctx.beginPath();
  ctx.roundRect(20, 20, 88, 88, 18);
  ctx.fill();

  ctx.strokeStyle = "#93C5FD";
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.fillStyle = "#1D63B8";
  ctx.font = "900 72px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("?", 64, 68);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Low-poly Aussie Esky cooler built from 3 shared merged BufferGeometries & 2 shared materials
 * (3 draw calls total instead of 15, zero per-instance geometry/material allocation).
 */
export function createEskyCoolerMesh(badgeTex?: THREE.CanvasTexture): THREE.Group {
  const { tubGeo, lidGeo, badgeGeo, eskyVertexMat } = getSharedEskyAssets();
  const badgeMat = getSharedBadgeMat(badgeTex);

  const esky = new THREE.Group();

  const tub = new THREE.Mesh(tubGeo, eskyVertexMat);
  tub.name = "esky_tub";
  tub.castShadow = true;
  esky.add(tub);

  const badges = new THREE.Mesh(badgeGeo, badgeMat);
  badges.name = "esky_badges";
  esky.add(badges);

  const hinge = new THREE.Group();
  hinge.name = "esky_lid";
  hinge.position.copy(LID_HINGE_POS);
  esky.add(hinge);

  const lid = new THREE.Mesh(lidGeo, eskyVertexMat);
  lid.name = "esky_lid_mesh";
  lid.castShadow = true;
  hinge.add(lid);

  return esky;
}

export interface EskyPadPlacement {
  id: string;
  x: number;
  y: number;
  z: number;
}

/**
 * Renders ALL idle spinning/bobbing Eskies on the map in 3 InstancedMesh draw calls total
 * (tubIm + lidIm + badgeIm = 3 draw calls for 28–32 Eskies instead of 420–480!).
 */
export class EskyPadInstancedRenderer {
  readonly group = new THREE.Group();
  readonly tubIm: THREE.InstancedMesh;
  readonly lidIm: THREE.InstancedMesh;
  readonly badgeIm: THREE.InstancedMesh;

  private readonly placements: readonly EskyPadPlacement[];
  private readonly idToIndex = new Map<string, number>();
  private readonly visibleFlags: Uint8Array;
  private readonly hiddenApplied: Uint8Array;
  private readonly scale: number;
  private readonly dummy = new THREE.Object3D();
  private readonly lidMatrix = new THREE.Matrix4();
  private visibilityDirty = true;

  constructor(
    positions: readonly EskyPadPlacement[],
    scale = 1.0,
    badgeTex?: THREE.CanvasTexture
  ) {
    const { tubGeo, lidGeo, badgeGeo, eskyVertexMat } = getSharedEskyAssets();
    const badgeMat = getSharedBadgeMat(badgeTex);

    this.placements = positions;
    this.scale = scale;
    const count = Math.max(1, positions.length);
    this.visibleFlags = new Uint8Array(positions.length);
    this.hiddenApplied = new Uint8Array(positions.length);

    this.tubIm = new THREE.InstancedMesh(tubGeo, eskyVertexMat, count);
    this.lidIm = new THREE.InstancedMesh(lidGeo, eskyVertexMat, count);
    this.badgeIm = new THREE.InstancedMesh(badgeGeo, badgeMat, count);

    this.tubIm.castShadow = true;
    this.lidIm.castShadow = true;
    this.tubIm.frustumCulled = false;
    this.lidIm.frustumCulled = false;
    this.badgeIm.frustumCulled = false;
    this.tubIm.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.lidIm.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.badgeIm.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    if (positions.length === 0) {
      this.tubIm.count = 0;
      this.lidIm.count = 0;
      this.badgeIm.count = 0;
    }

    for (let i = 0; i < positions.length; i++) {
      this.idToIndex.set(positions[i].id, i);
      this.visibleFlags[i] = 1;
      this.hiddenApplied[i] = 0;
    }

    this.group.name = "esky_pads_instanced";
    this.group.add(this.tubIm, this.lidIm, this.badgeIm);
    this.update(0);
  }

  setPadVisible(padId: string, visible: boolean): void {
    const idx = this.idToIndex.get(padId);
    if (idx === undefined) return;
    const next = visible ? 1 : 0;
    if (this.visibleFlags[idx] === next) return;
    this.visibleFlags[idx] = next;
    if (next === 0) {
      this.hiddenApplied[idx] = 0;
    }
    this.visibilityDirty = true;
  }

  update(timeSec: number): void {
    const n = this.placements.length;
    if (n === 0) return;

    let anyUpdated = this.visibilityDirty;
    for (let i = 0; i < n; i++) {
      if (this.visibleFlags[i] === 0) {
        if (this.hiddenApplied[i] === 0) {
          this.tubIm.setMatrixAt(i, ZERO_MATRIX);
          this.lidIm.setMatrixAt(i, ZERO_MATRIX);
          this.badgeIm.setMatrixAt(i, ZERO_MATRIX);
          this.hiddenApplied[i] = 1;
          anyUpdated = true;
        }
        continue;
      }

      const pad = this.placements[i];
      this.dummy.position.set(
        pad.x,
        pad.y + 0.42 + Math.sin(timeSec * 3.4 + pad.x) * 0.08,
        pad.z
      );
      this.dummy.rotation.set(
        Math.sin(timeSec * 2.6 + pad.z) * 0.18,
        timeSec * 2.0 + pad.x * 0.1,
        0
      );
      this.dummy.scale.setScalar(this.scale);
      this.dummy.updateMatrix();

      this.tubIm.setMatrixAt(i, this.dummy.matrix);
      this.badgeIm.setMatrixAt(i, this.dummy.matrix);
      this.lidMatrix.multiplyMatrices(this.dummy.matrix, LID_HINGE_OFFSET_MAT);
      this.lidIm.setMatrixAt(i, this.lidMatrix);
      anyUpdated = true;
    }

    if (anyUpdated) {
      this.tubIm.instanceMatrix.needsUpdate = true;
      this.lidIm.instanceMatrix.needsUpdate = true;
      this.badgeIm.instanceMatrix.needsUpdate = true;
      this.visibilityDirty = false;
    }
  }

  dispose(): void {
    this.group.removeFromParent();
    this.tubIm.dispose();
    this.lidIm.dispose();
    this.badgeIm.dispose();
  }
}

export function createEskyPadInstancedRenderer(
  positions: readonly EskyPadPlacement[],
  scale = 1.0,
  badgeTex?: THREE.CanvasTexture
): EskyPadInstancedRenderer {
  return new EskyPadInstancedRenderer(positions, scale, badgeTex);
}

export function resetEsky(box: THREE.Group) {
  box.userData.restScale ??= box.scale.x;
  box.scale.setScalar(box.userData.restScale);
  box.visible = true;
  box.getObjectByName("esky_lid")!.rotation.x = 0;
}

// Progress follows the existing simulation clock. The visual never grants or consumes an item.
export class EskyPickup {
  readonly reward: THREE.Group;
  readonly hinge: THREE.Object3D;
  readonly origin = new THREE.Vector3();
  readonly box: THREE.Group;
  readonly id: ActiveId;
  private readonly thongHeel: THREE.Object3D | null;
  private readonly wingL: THREE.Object3D | null;
  private readonly wingR: THREE.Object3D | null;

  constructor(scene: THREE.Scene, box: THREE.Group, id: ActiveId, paint: string) {
    this.box = box;
    this.id = id;
    resetEsky(box);
    this.hinge = box.getObjectByName("esky_lid")!;
    box.getWorldPosition(this.origin);
    this.reward = createPowerUpMesh(id, "pickup", paint);
    this.thongHeel = id === "aussie_thong" ? this.reward.getObjectByName("thong_pivot") ?? null : null;
    this.wingL = id === "swooping_magpie" ? this.reward.getObjectByName("wing_l") ?? null : null;
    this.wingR = id === "swooping_magpie" ? this.reward.getObjectByName("wing_r") ?? null : null;
    scene.add(this.reward);
    this.update(0, this.origin);
  }

  update(progress: number, target: THREE.Vector3) {
    const t = THREE.MathUtils.clamp(progress, 0, 1);
    const smooth = THREE.MathUtils.smoothstep;
    this.hinge.rotation.x = -2.04 * smooth(t, 0, 0.24);
    const factor = this.box.userData.restScale;
    this.box.scale.setScalar(factor * (1 - smooth(t, 0.34, 0.58)));
    this.box.visible = t < 0.58;
    const item = this.reward;
    const rise = smooth(t, 0.125, 0.41);
    const follow = smooth(t, 0.17, 0.89);
    item.visible = t > 0.125 && t < 1;
    item.position.lerpVectors(this.origin, target, follow);
    item.position.y += factor * (1.62 * rise + 0.73 * Math.sin(Math.PI * follow)) * (1 - smooth(t, 0.59, 1));
    const size = {
      swooping_magpie: 0.49,
      aussie_thong: 0.58,
      homing_duck: 0.69,
      safety_cone: 0.68,
      lipo_turbo: 1.06,
      poly_shield: 1.04,
    }[this.id];
    const scale = factor * size * rise * (1 - smooth(t, 0.68, 1));
    item.scale.setScalar(scale);
    item.rotation.y = this.id === "swooping_magpie" ? Math.PI + 0.45 * t : t * 1.8;
    if (this.thongHeel) {
      this.thongHeel.rotation.x = 1.08;
      this.thongHeel.position.set(0, -1.21, 0.62);
    } else if (this.wingL && this.wingR) {
      const f = 0.48 * Math.sin(t * 21);
      this.wingL.rotation.z = -f;
      this.wingR.rotation.z = f;
    } else if (this.id === "homing_duck") {
      item.rotation.z = 0.73;
    }
  }

  dispose() {
    this.reward.removeFromParent();
    this.reward.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        if (o.name === "soda_tab") o.material.dispose();
      }
    });
  }
}
