/**
 * Lightweight, flat-shaded, vertex-colored low-poly prop provider matching
 * `STYLE_GUIDE.md` and `docs/reference/style-reference.png`.
 *
 * Every prop merges into ONE vertex-colored BufferGeometry sharing a single
 * matte MeshStandardMaterial so `THREE.InstancedMesh` draws each prop type
 * in **1 draw call** — keeping the entire Belvoir Park Playground well under
 * the 150 map draw-call budget on MacBook Neo!
 *
 * When `feat/models` merges, pass its `PropProvider` to `buildBelvoirParkMap({ propProvider })`
 * to swap seamlessly.
 */

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { PropAsset, PropId, PropProvider } from "./types";

// Official STYLE_GUIDE.md Palette
const C = {
  meadowGreen: 0xa4c36a,
  springLawn: 0xb5d17b,
  sagePine: 0x748458,
  oliveCanopy: 0x5f7048,
  gumLeaf: 0x6f8452,
  gumBark: 0xc2b8a3,
  decidLight: 0x698849,
  decidDark: 0x4f6d3a,
  cedar: 0x6e533e,
  deepBark: 0x5b4332,
  granite: 0x828e9a,
  graniteLight: 0x9aa6b2,
  paleSlate: 0xb4c0cc,
  sand: 0xd8c39a,
  daisy: 0xf7f7f2,
  marigold: 0xe88b28,
  buttercup: 0xe2cc4b,
  signalOrange: 0xff5a26,
  charcoal: 0x2e3238,
  steel: 0x7e8891,
  tinRoof: 0xcfd6db,
  brick: 0xa86f58,
  slideBlue: 0x3b86b8,
  slideOrange: 0xe07030,
  ropeLime: 0x5f9d57,
  ropeRed: 0xc84e3f,
  sailWhite: 0xf2f2ec,
};

const FOLIAGE_PROP_IDS = new Set<PropId>(["gum_tree", "deciduous_tree", "pine_tree", "bush_cluster"]);

interface StylizedCanopyOpts {
  r: number;
  detail?: 0 | 1;
  octa?: boolean;
  tx?: number;
  ty?: number;
  tz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  shadowHex: number;
  midHex: number;
  sunlitHex: number;
  canopyMinY: number;
  canopyMaxY: number;
  seed: number;
  ripple?: number;
}

/**
 * Build a clean, flat-shaded low-poly faceted canopy cluster with deterministic
 * organic sculpting and a warm sunlit vertical vertex-color gradient
 * (`#7CA84A` sunlit crown -> `#4C752E` soft shaded underside).
 */
function buildStylizedCanopyLobe(o: StylizedCanopyOpts): THREE.BufferGeometry {
  const baseGeo = o.octa
    ? new THREE.OctahedronGeometry(o.r, o.detail ?? 1)
    : new THREE.IcosahedronGeometry(o.r, o.detail ?? 1);
  const geo = baseGeo.index ? baseGeo.toNonIndexed() : baseGeo;
  if (geo.getAttribute("uv")) geo.deleteAttribute("uv");

  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const ripple = o.ripple ?? 0.085;
  const phase = o.seed * 1.37;

  // Sculpt purely as a function of vertex direction so shared corners stay watertight
  for (let i = 0; i < pos.count; i++) {
    let vx = pos.getX(i);
    let vy = pos.getY(i);
    let vz = pos.getZ(i);
    const len = Math.hypot(vx, vy, vz) || 1;
    const ny = vy / len;
    const az = Math.atan2(vz, vx);
    const eq = Math.sqrt(Math.max(0, 1 - ny * ny));

    const radialScale =
      1.0 +
      ripple *
        eq *
        (0.6 * Math.sin(3 * az + phase) * Math.cos(2 * ny + phase * 0.5) +
          0.4 * Math.cos(2 * az - phase * 1.3 + ny * 2.3));

    vx *= radialScale;
    vz *= radialScale;
    vy *= 1.0 + ripple * 0.35 * Math.sin(2 * az + phase) * eq;
    pos.setXYZ(i, vx, vy, vz);
  }

  geo.scale(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1);
  if (o.rx) geo.rotateX(o.rx);
  if (o.ry) geo.rotateY(o.ry);
  if (o.rz) geo.rotateZ(o.rz);
  geo.translate(o.tx ?? 0, o.ty ?? 0, o.tz ?? 0);
  geo.computeVertexNormals();

  // Warm sunlit vertical gradient across flat-shaded facets (zero dark/black underside crush)
  const norm = geo.getAttribute("normal") as THREE.BufferAttribute;
  const cShadow = new THREE.Color(o.shadowHex);
  const cMid = new THREE.Color(o.midHex);
  const cSun = new THREE.Color(o.sunlitHex);
  const tmp = new THREE.Color();
  const colors = new Float32Array(pos.count * 3);
  const ySpan = Math.max(0.1, o.canopyMaxY - o.canopyMinY);

  for (let i = 0; i < pos.count; i++) {
    const wy = pos.getY(i);
    const nx = norm.getX(i);
    const ny = norm.getY(i);
    const nz = norm.getZ(i);

    const tGlobal = Math.max(0, Math.min(1, (wy - o.canopyMinY) / ySpan));
    const tNormal = Math.max(0, Math.min(1, ny * 0.5 + 0.5));
    const sunDot = Math.max(0, nx * 0.32 + ny * 0.86 - nz * 0.36);
    const t = Math.max(0, Math.min(1, tGlobal * 0.56 + tNormal * 0.28 + sunDot * 0.16));

    if (t < 0.5) {
      tmp.copy(cShadow).lerp(cMid, t * 2);
    } else {
      tmp.copy(cMid).lerp(cSun, (t - 0.5) * 2);
    }

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geo;
}

interface PineTierOpts {
  rBottom: number;
  rTop: number;
  h: number;
  seg: number;
  tx?: number;
  ty: number;
  tz?: number;
  ry?: number;
  scallop?: number;
  shadowHex: number;
  midHex: number;
  sunlitHex: number;
  canopyMinY: number;
  canopyMaxY: number;
  seed: number;
}

/** Build a clean flat-shaded faceted conifer tier with sunlit vertical vertex-color gradient. */
function buildStylizedPineTier(o: PineTierOpts): THREE.BufferGeometry {
  const baseGeo = new THREE.CylinderGeometry(o.rTop, o.rBottom, o.h, o.seg, 1, false);
  const geo = baseGeo.toNonIndexed();
  if (geo.getAttribute("uv")) geo.deleteAttribute("uv");

  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const halfH = o.h * 0.5;
  const scallop = o.scallop ?? 0.08;
  const phase = o.seed * 1.19;

  for (let i = 0; i < pos.count; i++) {
    let vx = pos.getX(i);
    let vy = pos.getY(i);
    let vz = pos.getZ(i);
    const r = Math.hypot(vx, vz);
    if (r > 0.001) {
      const hNorm = (vy + halfH) / o.h;
      const az = Math.atan2(vz, vx);
      const flare = 1.0 + scallop * (1.0 - hNorm * 0.7) * Math.sin(3 * az + phase);
      vx *= flare;
      vz *= flare;
      vy += Math.cos(2 * az - phase) * scallop * 0.25 * (1.0 - hNorm);
      pos.setXYZ(i, vx, vy, vz);
    }
  }

  if (o.ry) geo.rotateY(o.ry);
  geo.translate(o.tx ?? 0, o.ty, o.tz ?? 0);
  geo.computeVertexNormals();

  const norm = geo.getAttribute("normal") as THREE.BufferAttribute;
  const cShadow = new THREE.Color(o.shadowHex);
  const cMid = new THREE.Color(o.midHex);
  const cSun = new THREE.Color(o.sunlitHex);
  const tmp = new THREE.Color();
  const colors = new Float32Array(pos.count * 3);
  const ySpan = Math.max(0.1, o.canopyMaxY - o.canopyMinY);

  for (let i = 0; i < pos.count; i++) {
    const wy = pos.getY(i);
    const ny = norm.getY(i);
    const tGlobal = Math.max(0, Math.min(1, (wy - o.canopyMinY) / ySpan));
    const tNormal = Math.max(0, Math.min(1, ny * 0.5 + 0.5));
    const t = Math.max(0, Math.min(1, tGlobal * 0.68 + tNormal * 0.32));

    if (t < 0.5) {
      tmp.copy(cShadow).lerp(cMid, t * 2);
    } else {
      tmp.copy(cMid).lerp(cSun, (t - 0.5) * 2);
    }

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geo;
}

interface StylizedBranchOpts {
  rt: number;
  rb: number;
  h: number;
  radSeg: number;
  hSeg?: number;
  tx?: number;
  ty?: number;
  tz?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  baseHex: number;
  topHex: number;
  rootFlare?: number;
  curveX?: number;
  curveZ?: number;
  seed?: number;
}

/** Build a clean flat-shaded low-poly trunk/branch limb with gentle vertical tonal shading. */
function buildStylizedBranch(o: StylizedBranchOpts): THREE.BufferGeometry {
  const baseGeo = new THREE.CylinderGeometry(o.rt, o.rb, o.h, o.radSeg, o.hSeg ?? 1, false);
  const geo = baseGeo.toNonIndexed();
  if (geo.getAttribute("uv")) geo.deleteAttribute("uv");

  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const halfH = o.h * 0.5;
  const flare = o.rootFlare ?? 0;
  const curveX = o.curveX ?? 0;
  const curveZ = o.curveZ ?? 0;

  for (let i = 0; i < pos.count; i++) {
    let vx = pos.getX(i);
    const vy = pos.getY(i);
    let vz = pos.getZ(i);
    const hNorm = (vy + halfH) / o.h;

    if (flare > 0 && hNorm < 0.35) {
      const f = 1.0 - hNorm / 0.35;
      const az = Math.atan2(vz, vx);
      const buttress = 1.0 + flare * f * f * (0.78 + 0.22 * Math.cos(3 * az + (o.seed ?? 1)));
      vx *= buttress;
      vz *= buttress;
    }
    const bend = Math.sin(hNorm * Math.PI);
    vx += curveX * bend;
    vz += curveZ * bend;
    pos.setXYZ(i, vx, vy, vz);
  }

  if (o.rx) geo.rotateX(o.rx);
  if (o.ry) geo.rotateY(o.ry);
  if (o.rz) geo.rotateZ(o.rz);
  geo.translate(o.tx ?? 0, o.ty ?? 0, o.tz ?? 0);
  geo.computeVertexNormals();

  const cBase = new THREE.Color(o.baseHex);
  const cTop = new THREE.Color(o.topHex);
  const tmp = new THREE.Color();
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const wy = pos.getY(i);
    const t = Math.max(0, Math.min(1, wy / 4.2));
    tmp.copy(cBase).lerp(cTop, t);
    // Gentle soft ground-contact shade at root collar (never harsh black)
    if (wy < 0.55) {
      tmp.multiplyScalar(0.92 + 0.08 * Math.max(0, wy / 0.55));
    }

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geo;
}

function paint(
  geo: THREE.BufferGeometry,
  colorHex: number,
  options?: { tx?: number; ty?: number; tz?: number; rx?: number; ry?: number; rz?: number; sx?: number; sy?: number; sz?: number; jitter?: number; seed?: number }
): THREE.BufferGeometry {
  const nonIdx = geo.index ? geo.toNonIndexed() : geo.clone();
  if (options?.sx !== undefined || options?.sy !== undefined || options?.sz !== undefined) {
    nonIdx.scale(options.sx ?? 1, options.sy ?? 1, options.sz ?? 1);
  }
  if (options?.rx) nonIdx.rotateX(options.rx);
  if (options?.ry) nonIdx.rotateY(options.ry);
  if (options?.rz) nonIdx.rotateZ(options.rz);

  if (options?.jitter && options.jitter > 0) {
    const pos = nonIdx.getAttribute("position") as THREE.BufferAttribute;
    const j = options.jitter;
    const seed = options.seed ?? 13;
    // Hash vertex position so shared corners move identically (no cracks!)
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const h = Math.sin(vx * 12.9898 + vy * 78.233 + vz * 37.719 + seed) * 43758.5453;
      const hx = (h - Math.floor(h)) * 2 - 1;
      const h2 = Math.sin(vx * 39.346 + vy * 11.135 + vz * 83.155 + seed * 1.7) * 24634.6345;
      const hz = (h2 - Math.floor(h2)) * 2 - 1;
      pos.setXYZ(i, vx + hx * j, vy, vz + hz * j);
    }
    pos.needsUpdate = true;
  }

  if (options?.tx || options?.ty || options?.tz) {
    nonIdx.translate(options.tx ?? 0, options.ty ?? 0, options.tz ?? 0);
  }

  // Strip UVs if present to guarantee merge compatibility
  if (nonIdx.getAttribute("uv")) nonIdx.deleteAttribute("uv");

  const posCount = nonIdx.getAttribute("position").count;
  const col = new THREE.Color(colorHex);
  const colors = new Float32Array(posCount * 3);
  for (let i = 0; i < posCount; i++) {
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  nonIdx.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  nonIdx.computeVertexNormals();
  return nonIdx;
}

function finalize(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) {
    throw new Error("Failed to merge prop geometry parts");
  }
  merged.computeBoundingSphere();
  return merged;
}

function box(w: number, h: number, d: number, color: number, opts?: Parameters<typeof paint>[2]) {
  return paint(new THREE.BoxGeometry(w, h, d), color, opts);
}

function cyl(
  rt: number,
  rb: number,
  h: number,
  seg: number,
  color: number,
  opts?: Parameters<typeof paint>[2]
) {
  return paint(new THREE.CylinderGeometry(rt, rb, h, seg), color, opts);
}

function cone(r: number, h: number, seg: number, color: number, opts?: Parameters<typeof paint>[2]) {
  return paint(new THREE.ConeGeometry(r, h, seg), color, opts);
}

function ico(r: number, detail: number, color: number, opts?: Parameters<typeof paint>[2]) {
  return paint(new THREE.IcosahedronGeometry(r, detail), color, opts);
}

function buildGeometryFor(id: PropId): THREE.BufferGeometry {
  switch (id) {
    // ── Foliage & Nature (Clean flat-shaded stylized low-poly clusters, warm sunlit gradients) ──
    case "pine_tree":
      return finalize([
        // Warm cedar trunk (#6E533E)
        buildStylizedBranch({
          rt: 0.18, rb: 0.42, h: 4.4, radSeg: 6, hSeg: 2,
          ty: 2.2, baseHex: 0x624835, topHex: 0x775b45, rootFlare: 0.24, seed: 3,
        }),
        // 4 clean faceted low-poly conifer tiers with warm sunlit vertical gradient
        buildStylizedPineTier({
          rBottom: 2.28, rTop: 0.76, h: 2.05, seg: 7, ty: 2.75, scallop: 0.08,
          shadowHex: 0x4c752e, midHex: 0x638e3c, sunlitHex: 0x7ca84a,
          canopyMinY: 1.7, canopyMaxY: 7.4, seed: 101,
        }),
        buildStylizedPineTier({
          rBottom: 1.88, rTop: 0.58, h: 1.95, seg: 7, tx: 0.05, ty: 4.10, tz: -0.04, ry: 0.48, scallop: 0.075,
          shadowHex: 0x4e7830, midHex: 0x66923e, sunlitHex: 0x7fab4c,
          canopyMinY: 1.7, canopyMaxY: 7.4, seed: 102,
        }),
        buildStylizedPineTier({
          rBottom: 1.44, rTop: 0.36, h: 1.82, seg: 7, tx: -0.04, ty: 5.38, tz: 0.04, ry: 0.96, scallop: 0.065,
          shadowHex: 0x517c32, midHex: 0x6a9641, sunlitHex: 0x82ae4e,
          canopyMinY: 1.7, canopyMaxY: 7.4, seed: 103,
        }),
        buildStylizedPineTier({
          rBottom: 0.96, rTop: 0.03, h: 1.65, seg: 6, ty: 6.62, ry: 1.45, scallop: 0.05,
          shadowHex: 0x548034, midHex: 0x6e9a44, sunlitHex: 0x86b252,
          canopyMinY: 1.7, canopyMaxY: 7.4, seed: 104,
        }),
      ]);

    case "gum_tree":
      return finalize([
        // Pale cream-grey smooth eucalyptus forked trunk (#C8C0B2)
        buildStylizedBranch({
          rt: 0.30, rb: 0.48, h: 2.8, radSeg: 6, hSeg: 2,
          tx: 0.0, ty: 1.35, tz: 0.0, rz: 0.06, curveX: 0.12, curveZ: -0.06,
          baseHex: 0xbcb3a4, topHex: 0xc8c0b2, rootFlare: 0.28, seed: 11,
        }),
        buildStylizedBranch({
          rt: 0.16, rb: 0.28, h: 2.35, radSeg: 5, hSeg: 1,
          tx: -0.18, ty: 3.65, tz: 0.05, rz: 0.18, rx: 0.08,
          baseHex: 0xc4bcb0, topHex: 0xd1cabd, seed: 12,
        }),
        buildStylizedBranch({
          rt: 0.11, rb: 0.20, h: 2.45, radSeg: 5, hSeg: 1,
          tx: 0.88, ty: 3.78, tz: 0.32, rz: -0.62, rx: 0.22,
          baseHex: 0xc2bab0, topHex: 0xd0c9bc, seed: 13,
        }),
        buildStylizedBranch({
          rt: 0.10, rb: 0.19, h: 2.25, radSeg: 5, hSeg: 1,
          tx: -0.92, ty: 3.62, tz: -0.28, rz: 0.58, rx: -0.20,
          baseHex: 0xc0b8ac, topHex: 0xcec7ba, seed: 14,
        }),
        buildStylizedBranch({
          rt: 0.09, rb: 0.16, h: 1.95, radSeg: 5, hSeg: 1,
          tx: 0.18, ty: 4.05, tz: -0.78, rx: -0.52, rz: -0.14,
          baseHex: 0xc4bcb0, topHex: 0xd2cbbe, seed: 15,
        }),
        // 6 sculpted flat-shaded low-poly eucalyptus crown clusters (#7CA84A -> #4C752E)
        buildStylizedCanopyLobe({
          r: 1.88, detail: 1, tx: 0.05, ty: 5.55, tz: 0.0, sx: 1.12, sy: 0.62, sz: 1.06,
          shadowHex: 0x4c752e, midHex: 0x65903d, sunlitHex: 0x7ca84a,
          canopyMinY: 4.0, canopyMaxY: 7.2, seed: 201, ripple: 0.09,
        }),
        buildStylizedCanopyLobe({
          r: 1.48, detail: 1, tx: 1.62, ty: 5.15, tz: 0.52, sx: 1.12, sy: 0.58, sz: 0.98, rz: -0.10,
          shadowHex: 0x4c752e, midHex: 0x67923f, sunlitHex: 0x7faa4c,
          canopyMinY: 4.0, canopyMaxY: 7.2, seed: 202, ripple: 0.09,
        }),
        buildStylizedCanopyLobe({
          r: 1.42, detail: 1, tx: -1.55, ty: 4.98, tz: -0.40, sx: 1.10, sy: 0.58, sz: 1.0, rz: 0.10,
          shadowHex: 0x4a722d, midHex: 0x638d3b, sunlitHex: 0x7aa548,
          canopyMinY: 4.0, canopyMaxY: 7.2, seed: 203, ripple: 0.09,
        }),
        buildStylizedCanopyLobe({
          r: 1.35, octa: true, detail: 1, tx: 0.35, ty: 5.28, tz: -1.34, sx: 1.08, sy: 0.58, sz: 1.02,
          shadowHex: 0x4c752e, midHex: 0x65903d, sunlitHex: 0x7ca84a,
          canopyMinY: 4.0, canopyMaxY: 7.2, seed: 204, ripple: 0.08,
        }),
        buildStylizedCanopyLobe({
          r: 1.30, octa: true, detail: 1, tx: -0.54, ty: 5.08, tz: 1.28, sx: 1.06, sy: 0.56, sz: 1.04,
          shadowHex: 0x4b742e, midHex: 0x648f3c, sunlitHex: 0x7ca84a,
          canopyMinY: 4.0, canopyMaxY: 7.2, seed: 205, ripple: 0.08,
        }),
        buildStylizedCanopyLobe({
          r: 1.34, octa: true, detail: 1, tx: -0.10, ty: 6.38, tz: 0.10, sx: 1.10, sy: 0.60, sz: 1.04,
          shadowHex: 0x527d33, midHex: 0x6d9843, sunlitHex: 0x84b050,
          canopyMinY: 4.0, canopyMaxY: 7.2, seed: 207, ripple: 0.08,
        }),
      ]);

    case "deciduous_tree":
      return finalize([
        // Warm cedar trunk + 3 forked limbs (#6E533E)
        buildStylizedBranch({
          rt: 0.30, rb: 0.48, h: 2.65, radSeg: 6, hSeg: 2,
          ty: 1.32, curveX: -0.06, curveZ: 0.05,
          baseHex: 0x624835, topHex: 0x745843, rootFlare: 0.28, seed: 21,
        }),
        buildStylizedBranch({
          rt: 0.11, rb: 0.19, h: 1.75, radSeg: 5, hSeg: 1,
          tx: 0.58, ty: 3.05, tz: 0.28, rz: -0.52, rx: 0.24,
          baseHex: 0x6a4f3b, topHex: 0x785c46, seed: 22,
        }),
        buildStylizedBranch({
          rt: 0.11, rb: 0.19, h: 1.70, radSeg: 5, hSeg: 1,
          tx: -0.62, ty: 2.98, tz: -0.22, rz: 0.54, rx: -0.20,
          baseHex: 0x6a4f3b, topHex: 0x785c46, seed: 23,
        }),
        buildStylizedBranch({
          rt: 0.10, rb: 0.17, h: 1.65, radSeg: 5, hSeg: 1,
          tx: 0.05, ty: 3.12, tz: -0.55, rx: -0.48,
          baseHex: 0x6a4f3b, topHex: 0x785c46, seed: 24,
        }),
        // 6 sculpted flat-shaded low-poly deciduous crown clusters (#7CA84A -> #4C752E)
        buildStylizedCanopyLobe({
          r: 1.92, detail: 1, tx: 0.0, ty: 4.58, tz: 0.0, sx: 1.04, sy: 0.80, sz: 1.02,
          shadowHex: 0x4c752e, midHex: 0x64903c, sunlitHex: 0x7ca84a,
          canopyMinY: 3.0, canopyMaxY: 6.7, seed: 301, ripple: 0.08,
        }),
        buildStylizedCanopyLobe({
          r: 1.46, detail: 1, tx: 1.28, ty: 4.45, tz: 0.44, sx: 1.04, sy: 0.78, sz: 1.0,
          shadowHex: 0x4c752e, midHex: 0x67933e, sunlitHex: 0x80ac4d,
          canopyMinY: 3.0, canopyMaxY: 6.7, seed: 302, ripple: 0.08,
        }),
        buildStylizedCanopyLobe({
          r: 1.42, detail: 1, tx: -1.26, ty: 4.35, tz: -0.32, sx: 1.02, sy: 0.78, sz: 1.02,
          shadowHex: 0x4a722d, midHex: 0x628d3a, sunlitHex: 0x7aa548,
          canopyMinY: 3.0, canopyMaxY: 6.7, seed: 303, ripple: 0.08,
        }),
        buildStylizedCanopyLobe({
          r: 1.38, octa: true, detail: 1, tx: 0.24, ty: 4.50, tz: -1.22, sx: 1.04, sy: 0.76, sz: 1.0,
          shadowHex: 0x4c752e, midHex: 0x64903c, sunlitHex: 0x7ca84a,
          canopyMinY: 3.0, canopyMaxY: 6.7, seed: 304, ripple: 0.08,
        }),
        buildStylizedCanopyLobe({
          r: 1.34, octa: true, detail: 1, tx: -0.34, ty: 4.28, tz: 1.20, sx: 1.02, sy: 0.74, sz: 1.02,
          shadowHex: 0x4b742e, midHex: 0x638e3b, sunlitHex: 0x7ca84a,
          canopyMinY: 3.0, canopyMaxY: 6.7, seed: 305, ripple: 0.08,
        }),
        buildStylizedCanopyLobe({
          r: 1.42, octa: true, detail: 1, tx: -0.10, ty: 5.62, tz: 0.14, sx: 1.06, sy: 0.76, sz: 1.02,
          shadowHex: 0x527d33, midHex: 0x6d9943, sunlitHex: 0x86b252,
          canopyMinY: 3.0, canopyMaxY: 6.7, seed: 307, ripple: 0.07,
        }),
      ]);

    case "bush_cluster":
      return finalize([
        // 5-lobe clean flat-shaded low-poly garden shrub cluster (#7CA84A -> #4C752E)
        buildStylizedCanopyLobe({
          r: 0.86, detail: 1, tx: 0.0, ty: 0.56, tz: 0.0, sx: 1.08, sy: 0.72, sz: 1.02,
          shadowHex: 0x4c752e, midHex: 0x66923e, sunlitHex: 0x7ca84a,
          canopyMinY: 0.0, canopyMaxY: 1.35, seed: 401, ripple: 0.09,
        }),
        buildStylizedCanopyLobe({
          r: 0.70, octa: true, detail: 1, tx: -0.58, ty: 0.44, tz: 0.24, sx: 1.06, sy: 0.70, sz: 0.98,
          shadowHex: 0x4a722d, midHex: 0x638d3b, sunlitHex: 0x7aa648,
          canopyMinY: 0.0, canopyMaxY: 1.35, seed: 402, ripple: 0.09,
        }),
        buildStylizedCanopyLobe({
          r: 0.66, octa: true, detail: 1, tx: 0.56, ty: 0.46, tz: -0.18, sx: 1.04, sy: 0.72, sz: 1.02,
          shadowHex: 0x4c752e, midHex: 0x68943f, sunlitHex: 0x80ac4d,
          canopyMinY: 0.0, canopyMaxY: 1.35, seed: 403, ripple: 0.09,
        }),
        buildStylizedCanopyLobe({
          r: 0.58, octa: true, detail: 1, tx: 0.18, ty: 0.40, tz: 0.52, sx: 1.05, sy: 0.66, sz: 1.0,
          shadowHex: 0x4b742e, midHex: 0x64903c, sunlitHex: 0x7ca84a,
          canopyMinY: 0.0, canopyMaxY: 1.35, seed: 404, ripple: 0.09,
        }),
        buildStylizedCanopyLobe({
          r: 0.56, octa: true, detail: 1, tx: -0.14, ty: 0.78, tz: -0.16, sx: 1.04, sy: 0.68, sz: 1.02,
          shadowHex: 0x527d33, midHex: 0x6e9a44, sunlitHex: 0x86b252,
          canopyMinY: 0.0, canopyMaxY: 1.35, seed: 405, ripple: 0.08,
        }),
      ]);

    case "flower_daisy": {
      const parts = [cyl(0.03, 0.03, 0.28, 4, C.oliveCanopy, { ty: 0.14 })];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        parts.push(
          box(0.08, 0.025, 0.16, C.daisy, {
            tx: Math.cos(a) * 0.1,
            ty: 0.29,
            tz: Math.sin(a) * 0.1,
            ry: -a + Math.PI / 2,
          })
        );
      }
      parts.push(cyl(0.06, 0.06, 0.04, 6, C.buttercup, { ty: 0.30 }));
      return finalize(parts);
    }

    case "flower_marigold": {
      const parts = [cyl(0.035, 0.035, 0.36, 4, C.oliveCanopy, { ty: 0.18 })];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        parts.push(
          box(0.09, 0.04, 0.16, C.marigold, {
            tx: Math.cos(a) * 0.11,
            ty: 0.38,
            tz: Math.sin(a) * 0.11,
            ry: -a + Math.PI / 2,
            rx: 0.18,
          })
        );
      }
      parts.push(ico(0.08, 0, C.buttercup, { ty: 0.4 }));
      return finalize(parts);
    }

    case "grass_tuft":
      return finalize([
        cone(0.11, 0.45, 4, C.springLawn, { tx: -0.1, ty: 0.2, rz: 0.28 }),
        cone(0.11, 0.52, 4, C.meadowGreen, { tx: 0.02, ty: 0.24, rx: -0.15 }),
        cone(0.1, 0.4, 4, C.springLawn, { tx: 0.12, ty: 0.18, rz: -0.32 }),
      ]);

    case "boulder_a":
      return finalize([ico(1.0, 0, C.granite, { ty: 0.45, sx: 1.2, sy: 0.78, sz: 0.95, jitter: 0.14, seed: 41 })]);

    case "boulder_b":
      return finalize([ico(0.88, 0, C.graniteLight, { ty: 0.4, sx: 1.05, sy: 0.85, sz: 1.2, jitter: 0.12, seed: 42 })]);

    case "creek_boulder":
      return finalize([
        ico(0.68, 0, C.graniteLight, { ty: 0.24, sx: 1.38, sy: 0.48, sz: 0.96, jitter: 0.09, seed: 45 }),
      ]);

    case "climbing_boulder":
      // Two-tone faceted wood-grain climbing boulder (Wodonga Stage 2 official render!)
      return finalize([
        ico(2.2, 1, 0x8c6343, { ty: 1.15, sx: 1.24, sy: 0.92, sz: 0.98, jitter: 0.22, seed: 51 }),
        ico(1.45, 0, 0x8a8278, { tx: 0.72, ty: 1.92, sx: 1.05, sy: 0.85, sz: 0.92, jitter: 0.14, seed: 52 }),
        ico(1.05, 0, 0x383d42, { tx: -0.45, ty: 2.38, sx: 1.15, sy: 0.52, sz: 0.95, jitter: 0.1, seed: 53 }),
        // Yellow, off-white/cream & charcoal resin climbing holds
        box(0.22, 0.16, 0.18, 0xe8c232, { tx: 0.92, ty: 1.05, tz: 1.95 }),
        box(0.2, 0.16, 0.18, 0xece8dc, { tx: -0.42, ty: 1.58, tz: 1.85 }),
        box(0.2, 0.16, 0.18, 0x262a2e, { tx: 0.22, ty: 2.22, tz: 1.48 }),
        box(0.22, 0.16, 0.18, 0xe8c232, { tx: -1.12, ty: 0.98, tz: 1.65 }),
        box(0.18, 0.15, 0.16, 0xece8dc, { tx: 1.45, ty: 1.65, tz: 1.1 }),
      ]);

    case "stepping_stone":
      return finalize([cyl(0.58, 0.64, 0.14, 7, C.paleSlate, { ty: 0.07, jitter: 0.08, seed: 61 })]);

    case "hollow_log":
      return finalize([
        cyl(0.45, 0.48, 2.8, 7, C.cedar, { ty: 0.42, rz: Math.PI / 2, jitter: 0.04, seed: 71 }),
        // Dark hollow ends
        cyl(0.32, 0.32, 0.08, 6, C.deepBark, { tx: 1.38, ty: 0.42, rz: Math.PI / 2 }),
        cyl(0.32, 0.32, 0.08, 6, C.deepBark, { tx: -1.38, ty: 0.42, rz: Math.PI / 2 }),
        // Signature yellow shelf fungi (matching style-reference.png!)
        cyl(0.22, 0.14, 0.07, 6, C.buttercup, { tx: -0.35, ty: 0.86, tz: 0.12 }),
        cyl(0.18, 0.12, 0.06, 6, C.buttercup, { tx: 0.15, ty: 0.85, tz: -0.1 }),
        cyl(0.14, 0.1, 0.06, 6, C.buttercup, { tx: 0.48, ty: 0.82, tz: 0.18 }),
      ]);

    case "tree_stump":
      return finalize([
        cyl(0.46, 0.68, 0.62, 7, C.deepBark, { ty: 0.31, jitter: 0.05, seed: 81 }),
        cyl(0.42, 0.42, 0.05, 7, C.sand, { ty: 0.62 }),
      ]);

    // ── Playground Equipment (Stage 1 & Stage 2) ────────────────────────────
    case "climbing_tower": {
      // Iconic 7.3m Belvoir Park Monolith climbing tower!
      const parts: THREE.BufferGeometry[] = [];
      const h = 7.3;
      const hw = 1.65;
      // 4 sturdy steel/timber corner posts
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          parts.push(box(0.28, h, 0.28, C.charcoal, { tx: sx * hw, ty: h * 0.5, tz: sz * hw }));
        }
      }
      // Tiered platforms
      parts.push(
        box(3.5, 0.25, 3.5, C.cedar, { ty: 2.2 }),
        box(3.5, 0.25, 3.5, C.cedar, { ty: 4.5 }),
        box(3.7, 0.28, 3.7, C.cedar, { ty: 6.7 }),
        // Slanted bright skillion roof cap
        box(4.2, 0.24, 4.2, C.slideOrange, { ty: 7.55, rx: 0.14 }),
        // Mid enclosure panels with peep holes (colourful side slats)
        box(3.2, 1.5, 0.14, C.slideBlue, { tx: 0, ty: 3.1, tz: -hw }),
        box(0.14, 1.5, 3.2, C.ropeLime, { tx: -hw, ty: 5.4, tz: 0 }),
        box(3.2, 1.2, 0.14, C.buttercup, { tx: 0, ty: 5.3, tz: hw }),
        // Climbing wall lower face
        box(2.8, 2.2, 0.16, C.graniteLight, { tx: hw, ty: 1.1, tz: 0, ry: Math.PI / 2 })
      );
      return finalize(parts);
    }

    case "twisted_slide": {
      // 4m spiral slide descending cleanly from the Monolith tower
      const parts: THREE.BufferGeometry[] = [];
      const steps = 12;
      for (let i = 0; i < steps; i++) {
        const t = i / (steps - 1);
        const angle = t * Math.PI * 1.45;
        const rad = 1.1 + t * 1.4;
        const y = 4.0 * (1 - t) + 0.35;
        parts.push(
          box(1.1, 0.28, 0.85, C.signalOrange, {
            tx: Math.cos(angle) * rad * 0.55,
            ty: y,
            tz: Math.sin(angle) * rad * 0.55,
            ry: -angle,
            rx: 0.35,
          })
        );
      }
      // Central steel support pole & entry landing post
      parts.push(cyl(0.18, 0.22, 4.1, 6, C.steel, { ty: 2.05 }));
      return finalize(parts);
    }

    case "wave_slide":
      return finalize([
        // Elevated landing deck + twin rails
        box(1.8, 0.18, 1.5, C.cedar, { tx: 0, ty: 1.75, tz: -1.1 }),
        box(0.16, 2.2, 0.16, C.steel, { tx: -0.82, ty: 1.1, tz: -1.75 }),
        box(0.16, 2.2, 0.16, C.steel, { tx: 0.82, ty: 1.1, tz: -1.75 }),
        // Chute segments forming a wave slide
        box(1.25, 0.22, 1.5, C.slideBlue, { tx: 0, ty: 1.35, tz: 0.0, rx: 0.45 }),
        box(1.25, 0.22, 1.3, C.slideBlue, { tx: 0, ty: 0.82, tz: 1.15, rx: 0.22 }),
        box(1.25, 0.22, 1.35, C.slideBlue, { tx: 0, ty: 0.42, tz: 2.2, rx: 0.4 }),
      ]);

    case "flying_fox_post":
      return finalize([
        // A-frame launch/landing steel & timber arch
        cyl(0.13, 0.16, 3.6, 6, C.steel, { tx: -0.85, ty: 1.7, rz: -0.18 }),
        cyl(0.13, 0.16, 3.6, 6, C.steel, { tx: 0.85, ty: 1.7, rz: 0.18 }),
        box(1.6, 0.22, 0.35, C.signalOrange, { ty: 3.3 }),
        // Small wooden launch deck
        box(1.6, 0.18, 1.2, C.cedar, { ty: 0.75 }),
      ]);

    case "ninja_obstacle":
      return finalize([
        cyl(0.12, 0.14, 2.9, 6, C.charcoal, { tx: -1.8, ty: 1.45 }),
        cyl(0.12, 0.14, 2.9, 6, C.charcoal, { tx: 1.8, ty: 1.45 }),
        box(3.9, 0.18, 0.18, C.signalOrange, { ty: 2.85 }),
        // Hanging rings / monkey bars
        cyl(0.06, 0.06, 0.55, 5, C.buttercup, { tx: -0.9, ty: 2.48 }),
        cyl(0.06, 0.06, 0.55, 5, C.buttercup, { tx: 0.0, ty: 2.48 }),
        cyl(0.06, 0.06, 0.55, 5, C.buttercup, { tx: 0.9, ty: 2.48 }),
        // Stepping beam underneath
        box(3.2, 0.22, 0.34, C.cedar, { ty: 0.45 }),
      ]);

    case "swing_set": {
      // Dark plum-brown square steel A-frame w/ yellow end-caps + flat/bucket seats + grey wear mat!
      const plum = 0x3b2c32;
      const yellowCap = 0xe8c232;
      return finalize([
        // Perforated grey rubber wear mat beneath swings
        box(4.6, 0.04, 2.2, 0x767d84, { ty: 0.02 }),
        // Angled square-section A-frame legs
        box(0.14, 3.25, 0.14, plum, { tx: -2.1, ty: 1.52, rx: 0.22 }),
        box(0.14, 3.25, 0.14, plum, { tx: -2.1, ty: 1.52, rx: -0.22 }),
        box(0.14, 3.25, 0.14, plum, { tx: 2.1, ty: 1.52, rx: 0.22 }),
        box(0.14, 3.25, 0.14, plum, { tx: 2.1, ty: 1.52, rx: -0.22 }),
        // Square steel top beam + yellow end-caps
        box(4.65, 0.16, 0.16, plum, { ty: 3.0 }),
        box(0.18, 0.19, 0.19, yellowCap, { tx: -2.28, ty: 3.0 }),
        box(0.18, 0.19, 0.19, yellowCap, { tx: 2.28, ty: 3.0 }),
        box(0.18, 0.06, 0.18, yellowCap, { tx: -2.1, ty: 3.12 }),
        box(0.18, 0.06, 0.18, yellowCap, { tx: 2.1, ty: 3.12 }),
        // Flat black sling seat
        box(0.55, 0.08, 0.28, 0x22262a, { tx: -0.8, ty: 0.72 }),
        cyl(0.024, 0.024, 2.25, 4, 0xaab2b8, { tx: -1.04, ty: 1.84 }),
        cyl(0.024, 0.024, 2.25, 4, 0xaab2b8, { tx: -0.56, ty: 1.84 }),
        // Black infant bucket toddler seat
        cyl(0.28, 0.22, 0.34, 8, 0x22262a, { tx: 0.8, ty: 0.82 }),
        cyl(0.024, 0.024, 2.08, 4, 0xaab2b8, { tx: 0.56, ty: 1.92 }),
        cyl(0.024, 0.024, 2.08, 4, 0xaab2b8, { tx: 1.04, ty: 1.92 }),
      ]);
    }

    case "basket_swing": {
      // Dark plum-brown A-frame w/ yellow caps + yellow-and-black woven nest seat!
      const plum = 0x3b2c32;
      const yellowCap = 0xe8c232;
      return finalize([
        box(0.14, 3.35, 0.14, plum, { tx: -1.75, ty: 1.56, rx: 0.22 }),
        box(0.14, 3.35, 0.14, plum, { tx: -1.75, ty: 1.56, rx: -0.22 }),
        box(0.14, 3.35, 0.14, plum, { tx: 1.75, ty: 1.56, rx: 0.22 }),
        box(0.14, 3.35, 0.14, plum, { tx: 1.75, ty: 1.56, rx: -0.22 }),
        box(3.85, 0.16, 0.16, plum, { ty: 3.08 }),
        box(0.18, 0.19, 0.19, yellowCap, { tx: -1.9, ty: 3.08 }),
        box(0.18, 0.19, 0.19, yellowCap, { tx: 1.9, ty: 3.08 }),
        // Yellow outer rim + black inner woven web
        paint(new THREE.TorusGeometry(0.76, 0.09, 6, 12), yellowCap, { ty: 0.88, rx: Math.PI / 2 }),
        cyl(0.68, 0.62, 0.1, 10, 0x22262a, { ty: 0.86 }),
        cyl(0.028, 0.028, 2.22, 4, 0x22262a, { tx: -0.62, ty: 1.98, rz: -0.24 }),
        cyl(0.028, 0.028, 2.22, 4, 0x22262a, { tx: 0.62, ty: 1.98, rz: 0.24 }),
        cyl(0.028, 0.028, 2.22, 4, 0x22262a, { tx: -0.35, ty: 1.98, rz: -0.14, rx: 0.22 }),
        cyl(0.028, 0.028, 2.22, 4, 0x22262a, { tx: 0.35, ty: 1.98, rz: 0.14, rx: -0.22 }),
      ]);
    }

    case "liberty_swing":
      return finalize([
        // Accessible wheelchair Liberty Swing frame
        box(0.18, 3.1, 0.18, C.slideBlue, { tx: -1.5, ty: 1.55, tz: -1.1 }),
        box(0.18, 3.1, 0.18, C.slideBlue, { tx: -1.5, ty: 1.55, tz: 1.1 }),
        box(0.18, 3.1, 0.18, C.slideBlue, { tx: 1.5, ty: 1.55, tz: -1.1 }),
        box(0.18, 3.1, 0.18, C.slideBlue, { tx: 1.5, ty: 1.55, tz: 1.1 }),
        box(3.3, 0.22, 0.22, C.buttercup, { ty: 3.0 }),
        // Wheelchair platform carriage
        box(1.2, 0.16, 1.4, C.steel, { ty: 0.45 }),
        box(1.2, 0.75, 0.1, C.signalOrange, { ty: 0.85, tz: -0.68 }),
      ]);

    case "carousel_wheelchair":
      // Flush silver checker-plate carousel with BRIGHT YELLOW loop handrails (Wodonga official photo!)
      return finalize([
        cyl(2.08, 2.12, 0.14, 14, 0x363b40, { ty: 0.07 }),
        cyl(1.94, 1.94, 0.18, 14, 0xb8c2ca, { ty: 0.10 }),
        cyl(0.22, 0.28, 0.82, 8, 0x363b40, { ty: 0.49 }),
        // Bright yellow tubular steel loop handrails & curved wheelchair support frames
        box(1.75, 0.09, 0.09, 0xe6bf34, { tx: -0.95, ty: 1.02, tz: 0 }),
        box(1.75, 0.09, 0.09, 0xe6bf34, { tx: 0.95, ty: 1.02, tz: 0 }),
        box(1.75, 0.07, 0.07, 0xe6bf34, { tx: -0.95, ty: 0.62, tz: 0 }),
        box(1.75, 0.07, 0.07, 0xe6bf34, { tx: 0.95, ty: 0.62, tz: 0 }),
        cyl(0.06, 0.06, 0.96, 6, 0xe6bf34, { tx: -1.75, ty: 0.54 }),
        cyl(0.06, 0.06, 0.96, 6, 0xe6bf34, { tx: 1.75, ty: 0.54 }),
        cyl(0.06, 0.06, 0.96, 6, 0xe6bf34, { tx: -0.15, ty: 0.54 }),
        cyl(0.06, 0.06, 0.96, 6, 0xe6bf34, { tx: 0.15, ty: 0.54 }),
        // Curved bench/wheelchair stops
        box(0.09, 0.5, 0.85, 0xe6bf34, { tx: -1.1, ty: 0.42, tz: 0.75, ry: 0.35 }),
        box(0.09, 0.5, 0.85, 0xe6bf34, { tx: 1.1, ty: 0.42, tz: -0.75, ry: 0.35 }),
      ]);

    case "spinner_donut":
      // Tilted ring/donut spinner iconic to Belvoir Park!
      return finalize([
        cyl(0.16, 0.22, 0.55, 6, C.charcoal, { ty: 0.28 }),
        paint(new THREE.TorusGeometry(0.95, 0.16, 6, 12), C.signalOrange, {
          ty: 0.72,
          rx: Math.PI / 2 + 0.34,
          rz: 0.15,
        }),
        cyl(0.25, 0.25, 0.16, 8, C.steel, { ty: 0.68, rx: 0.34, rz: 0.15 }),
      ]);

    case "seesaw_spinner":
      // Multi-rider spinning seesaw with seats & handles
      return finalize([
        cyl(0.18, 0.24, 0.62, 6, C.charcoal, { ty: 0.31 }),
        box(3.4, 0.14, 0.22, C.steel, { ty: 0.66, rz: 0.14 }),
        box(0.45, 0.1, 0.38, C.slideBlue, { tx: -1.45, ty: 0.54 }),
        box(0.45, 0.1, 0.38, C.signalOrange, { tx: 1.45, ty: 0.9 }),
        cyl(0.04, 0.04, 0.35, 5, C.charcoal, { tx: -1.15, ty: 0.76 }),
        cyl(0.04, 0.04, 0.35, 5, C.charcoal, { tx: 1.15, ty: 1.1 }),
      ]);

    case "spider_dome":
      return finalize([
        cyl(0.4, 0.4, 0.18, 6, C.signalOrange, { ty: 3.4 }),
        cone(3.1, 3.3, 6, C.graniteLight, { ty: 1.65 }),
      ]);

    case "pyramid_climber":
      return finalize([
        cyl(0.16, 0.2, 5.4, 6, C.steel, { ty: 2.7 }),
        cone(2.9, 5.1, 8, C.ropeRed, { ty: 2.55 }),
        cyl(0.25, 0.25, 0.25, 6, C.buttercup, { ty: 5.42 }),
      ]);

    case "boat_play_structure":
      // Red timber/panel play boat shaded by leaf canopies against the curved yellow wall (Scout C!)
      return finalize([
        box(1.85, 0.78, 3.6, 0xc83e32, { ty: 0.4 }),
        cone(1.28, 1.8, 4, 0xc83e32, { ty: 0.42, tz: -2.5, rx: -Math.PI / 2, ry: Math.PI / 4, sy: 0.62 }),
        box(1.92, 0.16, 3.7, 0x8e867c, { ty: 0.85 }),
        cyl(0.09, 0.11, 2.75, 5, 0x262a2e, { ty: 1.9, tz: -0.4 }),
        box(0.08, 1.0, 1.25, C.sailWhite, { ty: 2.5, tz: 0.2 }),
        // Yellow steering wheel rim / accent
        cyl(0.24, 0.24, 0.06, 8, 0xe8c232, { ty: 1.25, tz: -1.1, rx: Math.PI / 3 }),
      ]);

    case "outdoor_gym_station":
      // a_space Fit for Parks: dark charcoal frame + bright lime-green moving accents!
      return finalize([
        box(0.65, 0.08, 0.65, 0x2e3338, { ty: 0.04 }),
        cyl(0.09, 0.1, 1.85, 6, 0x2e3338, { ty: 0.92 }),
        box(1.25, 0.1, 0.1, 0x7dc944, { ty: 1.55 }),
        box(0.08, 0.85, 0.08, 0x7dc944, { tx: -0.45, ty: 1.12, tz: 0.25, rx: 0.22 }),
        box(0.08, 0.85, 0.08, 0x7dc944, { tx: 0.45, ty: 1.12, tz: 0.25, rx: -0.22 }),
        box(0.65, 0.12, 0.45, 0x2e3338, { ty: 0.65, tz: 0.42 }),
      ]);

    case "leaf_canopy":
      return finalize([
        cyl(0.1, 0.12, 3.2, 6, C.charcoal, { ty: 1.6 }),
        cyl(1.75, 1.75, 0.12, 6, 0xbbd9c9, { ty: 3.2, sx: 0.8, sz: 1.35, rz: 0.1 }),
      ]);

    case "shade_sail_tri":
      // Pure white sail canopy tinted per instance; ultra-dark posts resist tint bleed!
      return finalize([
        cyl(0.09, 0.11, 3.9, 5, 0x22262a, { tx: -3.2, ty: 1.95, tz: -2.2 }),
        cyl(0.09, 0.11, 4.3, 5, 0x22262a, { tx: 3.4, ty: 2.15, tz: -1.8 }),
        cyl(0.09, 0.11, 3.6, 5, 0x22262a, { tx: 0.2, ty: 1.8, tz: 3.6 }),
        cyl(4.2, 4.2, 0.12, 3, C.sailWhite, { ty: 3.92, rx: 0.06, rz: -0.05 }),
      ]);

    case "shade_sail_quad":
      // Pure white sail canopy tinted per instance; ultra-dark posts resist tint bleed!
      return finalize([
        cyl(0.09, 0.11, 4.0, 5, 0x22262a, { tx: -3.2, ty: 2.0, tz: -2.8 }),
        cyl(0.09, 0.11, 4.2, 5, 0x22262a, { tx: 3.2, ty: 2.1, tz: -2.8 }),
        cyl(0.09, 0.11, 3.8, 5, 0x22262a, { tx: 3.2, ty: 1.9, tz: 2.8 }),
        cyl(0.09, 0.11, 4.1, 5, 0x22262a, { tx: -3.2, ty: 2.05, tz: 2.8 }),
        box(6.7, 0.12, 5.9, C.sailWhite, { ty: 3.95, rx: 0.04, rz: 0.03 }),
      ]);

    // ── Park Structures & Furnishings ───────────────────────────────────────
    case "fence_rail": {
      // Stage 1 black powder-coated vertical-picket pool-style steel fence (Scouts A, B, E!)
      const parts: THREE.BufferGeometry[] = [
        box(0.1, 1.12, 0.1, 0x262a2e, { tx: -1.0, ty: 0.56 }),
        box(0.13, 0.03, 0.13, 0x262a2e, { tx: -1.0, ty: 1.13 }),
        box(0.1, 1.12, 0.1, 0x262a2e, { tx: 1.0, ty: 0.56 }),
        box(0.13, 0.03, 0.13, 0x262a2e, { tx: 1.0, ty: 1.13 }),
        box(2.08, 0.055, 0.055, 0x262a2e, { ty: 1.0 }),
        box(2.08, 0.055, 0.055, 0x262a2e, { ty: 0.14 }),
      ];
      for (let i = -3; i <= 3; i++) {
        parts.push(box(0.035, 0.86, 0.035, 0x262a2e, { tx: i * 0.25, ty: 0.57 }));
      }
      return finalize(parts);
    }

    case "safety_fence_low":
      // Low black tubular steel & chain-link/wire-mesh see-through lake fence (Scouts A, E, F!)
      return finalize([
        cyl(0.045, 0.045, 0.96, 5, 0x262a2e, { tx: -1.0, ty: 0.48 }),
        cyl(0.045, 0.045, 0.96, 5, 0x262a2e, { tx: 1.0, ty: 0.48 }),
        box(2.08, 0.055, 0.055, 0x262a2e, { ty: 0.92 }),
        box(2.08, 0.045, 0.045, 0x262a2e, { ty: 0.12 }),
        box(2.08, 0.03, 0.03, 0x3c4248, { ty: 0.52 }),
        // Slim diagonal criss-cross wire-mesh cues
        box(2.0, 0.022, 0.022, 0x3c4248, { tx: -0.35, ty: 0.52, rz: 0.48, sx: 0.72 }),
        box(2.0, 0.022, 0.022, 0x3c4248, { tx: -0.35, ty: 0.52, rz: -0.48, sx: 0.72 }),
        box(2.0, 0.022, 0.022, 0x3c4248, { tx: 0.35, ty: 0.52, rz: 0.48, sx: 0.72 }),
        box(2.0, 0.022, 0.022, 0x3c4248, { tx: 0.35, ty: 0.52, rz: -0.48, sx: 0.72 }),
      ]);

    case "boardwalk_post":
      return finalize([
        box(0.16, 1.05, 0.16, C.cedar, { ty: 0.52 }),
        box(0.2, 0.08, 0.2, C.deepBark, { ty: 1.06 }),
      ]);

    case "park_bench":
      // Warm reddish-brown slatted timber bench w/ curved silver/galvanised steel armrests & legs!
      return finalize([
        box(1.9, 0.09, 0.46, 0x7d4c36, { ty: 0.46 }),
        box(1.9, 0.34, 0.08, 0x7d4c36, { ty: 0.78, tz: -0.22, rx: -0.16 }),
        box(0.09, 0.46, 0.42, 0x9aa4ad, { tx: -0.82, ty: 0.23 }),
        box(0.09, 0.46, 0.42, 0x9aa4ad, { tx: 0.82, ty: 0.23 }),
        // Curved armrest bars
        box(0.07, 0.24, 0.38, 0x9aa4ad, { tx: -0.88, ty: 0.62, tz: -0.02 }),
        box(0.07, 0.24, 0.38, 0x9aa4ad, { tx: 0.88, ty: 0.62, tz: -0.02 }),
      ]);

    case "picnic_table":
      return finalize([
        box(2.2, 0.1, 0.9, C.cedar, { ty: 0.78 }),
        box(2.2, 0.08, 0.32, C.cedar, { ty: 0.46, tz: -0.68 }),
        box(2.2, 0.08, 0.32, C.cedar, { ty: 0.46, tz: 0.68 }),
        box(0.12, 0.76, 1.5, C.charcoal, { tx: -0.82, ty: 0.38 }),
        box(0.12, 0.76, 1.5, C.charcoal, { tx: 0.82, ty: 0.38 }),
      ]);

    case "bbq_shelter":
      return finalize([
        box(0.2, 2.7, 0.2, C.charcoal, { tx: -2.6, ty: 1.35, tz: -1.9 }),
        box(0.2, 2.7, 0.2, C.charcoal, { tx: 2.6, ty: 1.35, tz: -1.9 }),
        box(0.2, 2.7, 0.2, C.charcoal, { tx: 2.6, ty: 1.35, tz: 1.9 }),
        box(0.2, 2.7, 0.2, C.charcoal, { tx: -2.6, ty: 1.35, tz: 1.9 }),
        // Slate-grey skillion/gable roof matching Stage 2 accessible BBQ shelter
        box(6.2, 0.18, 4.9, 0x7c868f, { ty: 2.95, rx: 0.08 }),
        box(6.3, 0.12, 0.18, C.charcoal, { ty: 3.15, tz: -2.42 }),
        // BBQ hotplate plinth
        box(1.3, 0.92, 0.85, C.granite, { tx: -1.2, ty: 0.46 }),
        box(1.0, 0.06, 0.6, C.charcoal, { tx: -1.2, ty: 0.94 }),
      ]);

    case "small_gazebo":
      // Olive/sage corrugated hipped roof + 4 square hardwood posts + half-height vertical timber balustrades on 2 sides!
      return finalize([
        box(0.15, 2.55, 0.15, 0x6b4e38, { tx: -1.45, ty: 1.27, tz: -1.45 }),
        box(0.15, 2.55, 0.15, 0x6b4e38, { tx: 1.45, ty: 1.27, tz: -1.45 }),
        box(0.15, 2.55, 0.15, 0x6b4e38, { tx: 1.45, ty: 1.27, tz: 1.45 }),
        box(0.15, 2.55, 0.15, 0x6b4e38, { tx: -1.45, ty: 1.27, tz: 1.45 }),
        // Half-height vertical slatted balustrade rails on 2 adjacent sides
        box(2.85, 0.08, 0.08, 0x6b4e38, { ty: 0.92, tz: -1.45 }),
        box(2.85, 0.72, 0.05, 0x7d5d44, { ty: 0.54, tz: -1.45 }),
        box(0.08, 0.08, 2.85, 0x6b4e38, { tx: -1.45, ty: 0.92 }),
        box(0.05, 0.72, 2.85, 0x7d5d44, { tx: -1.45, ty: 0.54 }),
        // Internal picnic bench
        box(1.5, 0.08, 0.7, 0x7d5d44, { ty: 0.72 }),
        box(1.5, 0.07, 0.25, 0x7d5d44, { ty: 0.44, tz: -0.52 }),
        box(1.5, 0.07, 0.25, 0x7d5d44, { ty: 0.44, tz: 0.52 }),
        // Olive-sage hipped roof
        cone(2.65, 1.18, 4, 0x7d9178, { ty: 3.1, ry: Math.PI / 4 }),
      ]);

    case "toilet_block": {
      // Sumsion Gardens Public Toilets (May 2026 Street View): dark charcoal vertical-rib cladding, blue signage, timber awning, clipped hedge!
      const parts: THREE.BufferGeometry[] = [
        box(6.8, 2.9, 4.8, 0x34393f, { ty: 1.45 }),
        // Subtle vertical corrugated rib pilasters
        box(7.0, 0.35, 5.0, 0x262a2e, { ty: 0.17 }),
        box(0.16, 2.85, 4.88, 0x2a2e33, { tx: -2.4 }),
        box(0.16, 2.85, 4.88, 0x2a2e33, { tx: 0.0 }),
        box(0.16, 2.85, 4.88, 0x2a2e33, { tx: 2.4 }),
        // Sloped corrugated skillion metal roof
        box(7.8, 0.22, 5.9, 0xbcc4ca, { ty: 3.16, rx: 0.1 }),
        // Timber-post skillion pergola awning along front facade
        box(7.0, 0.12, 1.35, 0x7c5a40, { ty: 2.52, tz: 2.95, rx: 0.12 }),
        box(0.16, 2.45, 0.16, 0x6b4e38, { tx: -3.2, ty: 1.22, tz: 3.55 }),
        box(0.16, 2.45, 0.16, 0x6b4e38, { tx: 0.0, ty: 1.22, tz: 3.55 }),
        box(0.16, 2.45, 0.16, 0x6b4e38, { tx: 3.2, ty: 1.22, tz: 3.55 }),
        // Blue door signage panels
        box(0.95, 2.05, 0.1, 0x464e56, { tx: -1.45, ty: 1.02, tz: 2.43 }),
        box(0.95, 2.05, 0.1, 0x464e56, { tx: 1.45, ty: 1.02, tz: 2.43 }),
        box(0.42, 0.42, 0.13, 0x2e77b8, { tx: -1.45, ty: 1.55, tz: 2.44 }),
        box(0.42, 0.42, 0.13, 0x2e77b8, { tx: 1.45, ty: 1.55, tz: 2.44 }),
        // Low clipped green hedge along base
        box(7.4, 0.58, 0.65, 0x536d40, { ty: 0.29, tz: -2.85 }),
      ];
      return finalize(parts);
    }

    case "drinking_fountain":
      return finalize([
        cyl(0.12, 0.15, 0.95, 6, 0xb8c2ca, { ty: 0.48 }),
        cyl(0.24, 0.16, 0.12, 8, C.paleSlate, { ty: 0.96 }),
      ]);

    case "waste_basket":
      // Dual charcoal perforated-steel bin enclosure on short legs w/ sloped light-grey hood & red/yellow front trim!
      return finalize([
        box(0.08, 0.14, 0.08, 0x262a2e, { tx: -0.42, ty: 0.07, tz: -0.18 }),
        box(0.08, 0.14, 0.08, 0x262a2e, { tx: 0.42, ty: 0.07, tz: -0.18 }),
        box(0.08, 0.14, 0.08, 0x262a2e, { tx: -0.42, ty: 0.07, tz: 0.18 }),
        box(0.08, 0.14, 0.08, 0x262a2e, { tx: 0.42, ty: 0.07, tz: 0.18 }),
        box(1.02, 0.86, 0.48, 0x32373d, { ty: 0.56 }),
        box(1.06, 0.18, 0.54, 0xb8c0c6, { ty: 1.06, rx: 0.12 }),
        // Red & yellow recycling front chute trims
        box(0.38, 0.16, 0.06, 0xc83e32, { tx: -0.25, ty: 0.86, tz: 0.25 }),
        box(0.38, 0.16, 0.06, 0xe4b838, { tx: 0.25, ty: 0.86, tz: 0.25 }),
      ]);

    case "bike_rack":
      // Stainless-steel inverted-U (pi-shaped) bike rack hoop (May 2026 Street View!)
      return finalize([
        cyl(0.045, 0.045, 0.82, 6, 0xc0c8ce, { tx: -0.42, ty: 0.41 }),
        cyl(0.045, 0.045, 0.82, 6, 0xc0c8ce, { tx: 0.42, ty: 0.41 }),
        cyl(0.045, 0.045, 0.92, 6, 0xc0c8ce, { ty: 0.82, rz: Math.PI / 2 }),
      ]);

    case "woodfired_oven":
      // White rendered arched community wood-fired oven w/ dark firebox & timber canopy (May 2026 Street View!)
      return finalize([
        box(2.7, 0.98, 2.3, 0xeceae2, { ty: 0.49 }),
        ico(1.02, 1, 0xeceae2, { ty: 1.32, sy: 0.82, jitter: 0.04, seed: 91 }),
        box(0.68, 0.54, 0.24, 0x2b2f35, { ty: 1.22, tz: 0.92 }),
        cyl(0.16, 0.18, 1.45, 6, 0x2b2f35, { ty: 2.55, tz: -0.35 }),
        // Stainless steel prep side bench
        box(1.15, 0.08, 0.85, 0xbec6cc, { tx: 1.9, ty: 0.9, tz: 0 }),
        box(0.1, 0.88, 0.1, 0x363b40, { tx: 2.38, ty: 0.44, tz: -0.34 }),
        box(0.1, 0.88, 0.1, 0x363b40, { tx: 2.38, ty: 0.44, tz: 0.34 }),
        // Timber posts & corrugated canopy roof
        box(0.16, 3.0, 0.16, 0x6b4e38, { tx: -1.6, ty: 1.5, tz: -1.35 }),
        box(0.16, 3.0, 0.16, 0x6b4e38, { tx: 2.45, ty: 1.5, tz: -1.35 }),
        box(0.16, 3.0, 0.16, 0x6b4e38, { tx: -1.6, ty: 1.5, tz: 1.35 }),
        box(0.16, 3.0, 0.16, 0x6b4e38, { tx: 2.45, ty: 1.5, tz: 1.35 }),
        box(4.6, 0.16, 3.3, 0xbcc4ca, { tx: 0.42, ty: 3.08, rx: 0.08 }),
      ]);

    case "parking_bollard":
      return finalize([
        cyl(0.1, 0.12, 0.88, 6, C.cedar, { ty: 0.44 }),
        cyl(0.105, 0.105, 0.12, 6, C.buttercup, { ty: 0.72 }),
      ]);

    // ── Race Dressing (optional overlay) ────────────────────────────────────
    case "start_arch":
      return finalize([
        box(0.42, 4.6, 0.42, C.cedar, { tx: -5.2, ty: 2.3 }),
        box(0.42, 4.6, 0.42, C.cedar, { tx: 5.2, ty: 2.3 }),
        box(11.0, 0.85, 0.38, C.charcoal, { ty: 4.55 }),
        box(2.0, 0.87, 0.4, C.daisy, { tx: -3.2, ty: 4.55 }),
        box(2.0, 0.87, 0.4, C.daisy, { tx: 0.8, ty: 4.55 }),
        box(2.0, 0.87, 0.4, C.daisy, { tx: 4.0, ty: 4.55 }),
      ]);

    case "boost_chevron":
      return finalize([
        box(1.5, 0.06, 0.5, C.signalOrange, { tx: -0.55, ty: 0.03, ry: -0.55 }),
        box(1.5, 0.06, 0.5, C.signalOrange, { tx: 0.55, ty: 0.03, ry: 0.55 }),
      ]);

    case "traffic_cone":
      return finalize([
        box(0.44, 0.06, 0.44, C.charcoal, { ty: 0.03 }),
        cone(0.16, 0.58, 6, C.signalOrange, { ty: 0.32 }),
        cyl(0.085, 0.12, 0.12, 6, C.daisy, { ty: 0.32 }),
      ]);
  }
}

export function createDefaultPropProvider(): PropProvider {
  const sharedMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.88,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });

  const foliageMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.88,
    metalness: 0.0,
    side: THREE.FrontSide,
  });

  const cache = new Map<PropId, PropAsset>();

  return {
    getPropGeometry(propId: PropId): PropAsset {
      let existing = cache.get(propId);
      if (!existing) {
        existing = {
          geometry: buildGeometryFor(propId),
          material: FOLIAGE_PROP_IDS.has(propId) ? foliageMaterial : sharedMaterial,
        };
        cache.set(propId, existing);
      }
      return existing;
    },
    createPropMesh(propId: PropId): THREE.Object3D {
      const asset = this.getPropGeometry(propId);
      if (!asset) return new THREE.Group();
      const mesh = new THREE.Mesh(asset.geometry, asset.material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    },
  };
}
