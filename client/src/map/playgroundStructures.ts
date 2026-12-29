/**
 * Photo-accurate, material-bucketed hero playground builders for
 * **The Belvoir Park Playground** (Stage 1, Stage 2, Creek Bridge & South Open Zone).
 *
 * Stage 1 is rebuilt to match the real-world SW elevated boardwalk photo vantage
 * (`[-25.8, 2.95, 6.9] -> [-9.0, 1.50, -3.5]`, FOV 56°), using procedural PBR
 * materials from `./playgroundTextures` merged into ~14–16 clean material buckets:
 *   - Finely-tessellated woodchip mulch courtyard & organic black wet-pour rubber pads
 *   - Perforated mosaic tile ribbon path & turquoise EPDM softfall zone
 *   - Weathered timber elevated boardwalks, flush bridge, and 4-log-post tower
 *   - Corrugated galvanized iron barrel-vault & hipped roofs with exposed charcoal rafters
 *   - Parametric 18-step W-section glossy dark forest-green double-wave slide & cream slide
 *   - 3 lime-green interactive sensory panels w/ 3D wooden labyrinth wheel & chrome bars
 *   - Red-and-black catenary rope hammock on royal-purple posts w/ teal domed caps
 *   - Hinged black chain-link gate & curved fence arc
 *   - 10×10 hyperbolic-paraboloid emerald & cerulean shade sails on tall white masts
 *   - Central sapling in black wire tree guard, purple-leaf plum tree, 5 leaf canopies,
 *     yellow curved retaining wall, yellow toddler slide & black A-frame swing set
 *
 * Stage 2 (Monolith Tower, Ninja Warrior U-Course, Twin Flying Foxes, Spider-Web Dome,
 * Spinny Dish, Snake Swing), Creek Footbridge, and South Open Playground (Liberty Swing,
 * Multi-Bay Climber) remain intact and cleanly merged.
 */

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  BOARDWALK_PATHS,
  STAGE1_PLAYGROUND_POLY,
  pointInPolygon,
  type Pt2,
} from "./osmData";
import { createPlaygroundMaterialKit } from "./playgroundTextures";
import {
  STAGE1_MOSAIC_HALF_WIDTH,
  computeLeafCanopyEaveClearance,
  computePurplePlumStairClearance,
  computeStage1TopologyCoords,
  createEmptyStage1Manifest,
  sampleStage1MosaicPathPolyline,
  type Pt3,
  type Stage1TopologyCoords,
  type Stage1TopologyManifest,
} from "./validateStage1Geometry";
import { sampleBaseTerrainHeight } from "./zones";

const COL = {
  // Timber palette (Stage 1 weathered silver-brown vs warm creek cedar vs jarrah logs)
  weatheredTimber: 0x8e867c,
  weatheredTimberDark: 0x726a61,
  cedarDeckA: 0x7c5c43,
  cedarDeckB: 0x6b4e38,
  darkTimber: 0x4b382a,
  handrail: 0x5c4432,
  warmLog: 0x86674a,
  labyrinthWood: 0xc2a26b,
  labyrinthGroove: 0x634b2b,

  // Steel & Architectural Trim
  blackSteel: 0x22272c,
  charcoalSteel: 0x262d33,
  slateBluePost: 0x3b4854,
  galvSteel: 0x9aa4ad,
  stainlessSteel: 0xd8e0e6,
  darkSteel: 0x464e56,
  whiteMast: 0xeceff2,

  // Stage 1 Photo-Accurate Palette
  slideForestGreen: 0x153d2c,
  slideCream: 0xd5dcce,
  slideGrabBar: 0xf0c628,
  toddlerYellow: 0xf0c628,
  wallYellow: 0xe8be2e,
  sailEmerald: 0x3ee06b,
  sailCerulean: 0x24aee6,
  sailLime: 0x48dc72,
  purplePost: 0x4e3e91,
  tealCap: 0x179982,
  limePanelBack: 0x8eb828,
  sageCubby: 0x6f8f88,
  sensoryGrey: 0x9aa2a8,
  blackboard: 0x23272c,
  crawlBlue: 0x2564b8,
  crawlFrameBlue: 0x2e4159,
  lomandraA: 0x526b32,
  lomandraB: 0x6c8744,
  lomandraDry: 0x9c9160,
  concreteStep: 0xc9c6bc,
  leafTop: 0xa8c2ae,
  leafUnder: 0x383f3a,
  plumLeafDark: 0x5c2733,
  plumLeafMid: 0x783544,
  plumLeafDeep: 0x4c202a,
  saplingLeafA: 0x6d9444,
  saplingLeafB: 0x8ab058,
  mulchDark: 0x3a2b20,
  gumLeafPlaque: 0x79967f,

  // Legacy / Stage 2 Official Wodonga 2023 Colours
  sageWall: 0x799672,
  panelRed: 0xc83e32,
  ropeCream: 0xe5dfd0,
  monolithGreen: 0x6c8557,
  monolithYellow: 0xe6bf34,
  monolithBatten: 0x8c6343,
  ninjaLime: 0x7dc944,
  ninjaBlack: 0x282d32,
  ninjaTread: 0x474d54,
  ropeTan: 0xc2aa82,
  slideOrange: 0xe06f2c,
  slideYellow: 0xdfc147,
  padGreen: 0x54a85a,
  mosaicColors: [0x595e63, 0x363a3f, 0xd4713b, 0xe2dac8, 0x6ba7cf],
};

interface Xform {
  tx?: number;
  ty?: number;
  tz?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

interface MaterialBuckets {
  woodchipMulch: THREE.BufferGeometry[];
  mosaicTilePath: THREE.BufferGeometry[];
  turquoiseSoftfall: THREE.BufferGeometry[];
  blackRubber: THREE.BufferGeometry[];
  corrugatedRoof: THREE.BufferGeometry[];
  weatheredTimber: THREE.BufferGeometry[];
  timberLog: THREE.BufferGeometry[];
  leafCanopy: THREE.BufferGeometry[];
  underDeckPanels: THREE.BufferGeometry[];
  archSteel: THREE.BufferGeometry[];
  glossySlide: THREE.BufferGeometry[];
  chainLink: THREE.BufferGeometry[];
  ropeHammock: THREE.BufferGeometry[];
  sensoryPanels: THREE.BufferGeometry[];
  shadeSail: THREE.BufferGeometry[];
  treeGuard: THREE.BufferGeometry[];
  flatVertex: THREE.BufferGeometry[];
  cables: THREE.BufferGeometry[];
}

function applyXform(g: THREE.BufferGeometry, xf?: Xform) {
  if (!xf) return;
  if (xf.sx !== undefined || xf.sy !== undefined || xf.sz !== undefined) {
    g.scale(xf.sx ?? 1, xf.sy ?? 1, xf.sz ?? 1);
  }
  // Apply local pitch (rx) and local slope/roll (rz) BEFORE world yaw (ry)!
  if (xf.rx) g.rotateX(xf.rx);
  if (xf.rz) g.rotateZ(xf.rz);
  if (xf.ry) g.rotateY(xf.ry);
  if (xf.tx || xf.ty || xf.tz) g.translate(xf.tx ?? 0, xf.ty ?? 0, xf.tz ?? 0);
}

/** Vertex-colored geometry (NO UV) for `archSteelMat`, `glossySlideMat`, `flatVertexMat`, `cablesMat`. */
function paint(geo: THREE.BufferGeometry, colorHex: number, xf?: Xform, keepSmoothNormals = false): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  applyXform(g, xf);
  if (g.getAttribute("uv")) g.deleteAttribute("uv");
  const count = g.getAttribute("position").count;
  const col = new THREE.Color(colorHex);
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    arr[i * 3] = col.r;
    arr[i * 3 + 1] = col.g;
    arr[i * 3 + 2] = col.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
  if (!keepSmoothNormals || !g.getAttribute("normal")) {
    g.computeVertexNormals();
  }
  return g;
}

/** Textured geometry (keeps UV, NO color) for textured non-vertex-colored materials. */
function makeTextured(
  geo: THREE.BufferGeometry,
  xf?: Xform,
  uvScaleU = 1,
  uvScaleV = 1,
  keepSmoothNormals = false
): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  applyXform(g, xf);
  if (g.getAttribute("color")) g.deleteAttribute("color");
  const uv = g.getAttribute("uv") as THREE.BufferAttribute | undefined;
  if (uv && (uvScaleU !== 1 || uvScaleV !== 1)) {
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * uvScaleU, uv.getY(i) * uvScaleV);
    }
    uv.needsUpdate = true;
  } else if (!uv) {
    const count = g.getAttribute("position").count;
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  if (!keepSmoothNormals || !g.getAttribute("normal")) {
    g.computeVertexNormals();
  }
  return g;
}

/** Normalize attributes cleanly per bucket before `mergeGeometries`. */
function mergeBucket(
  geoms: THREE.BufferGeometry[],
  mode: "vertex" | "textured" | "textured_vertex",
  worldScale: number
): THREE.BufferGeometry | null {
  if (geoms.length === 0) return null;
  const normalized: THREE.BufferGeometry[] = [];
  for (const raw of geoms) {
    const g = raw.index ? raw.toNonIndexed() : raw;
    const count = g.getAttribute("position")?.count ?? 0;
    if (count === 0) {
      g.dispose();
      continue;
    }
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    // Strip any stray attributes
    for (const key of Object.keys(g.attributes)) {
      if (key === "position" || key === "normal") continue;
      if (key === "color" && (mode === "vertex" || mode === "textured_vertex")) continue;
      if (key === "uv" && (mode === "textured" || mode === "textured_vertex")) continue;
      g.deleteAttribute(key);
    }
    if ((mode === "vertex" || mode === "textured_vertex") && !g.getAttribute("color")) {
      const arr = new Float32Array(count * 3).fill(1);
      g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
    }
    if ((mode === "textured" || mode === "textured_vertex") && !g.getAttribute("uv")) {
      const arr = new Float32Array(count * 2);
      g.setAttribute("uv", new THREE.BufferAttribute(arr, 2));
    }
    normalized.push(g);
  }
  if (normalized.length === 0) return null;
  const merged = mergeGeometries(normalized, false);
  for (const g of normalized) g.dispose();
  if (!merged) return null;
  if (worldScale !== 1) merged.scale(worldScale, worldScale, worldScale);
  merged.computeBoundingSphere();
  return merged;
}

function box(w: number, h: number, d: number, color: number, xf?: Xform): THREE.BufferGeometry {
  return paint(new THREE.BoxGeometry(w, h, d), color, xf);
}

function texBox(
  w: number,
  h: number,
  d: number,
  xf?: Xform,
  uvScaleU = 1,
  uvScaleV = 1
): THREE.BufferGeometry {
  return makeTextured(new THREE.BoxGeometry(w, h, d), xf, uvScaleU, uvScaleV);
}

function cyl(rt: number, rb: number, h: number, seg: number, color: number, xf?: Xform): THREE.BufferGeometry {
  return paint(new THREE.CylinderGeometry(rt, rb, h, seg), color, xf);
}

function beamBetween(
  a: THREE.Vector3,
  b: THREE.Vector3,
  thickness: number,
  color: number,
  radialSeg = 6
): THREE.BufferGeometry {
  const len = a.distanceTo(b);
  if (len < 0.01) return box(0.05, 0.05, 0.05, color, { tx: a.x, ty: a.y, tz: a.z });
  const g = new THREE.CylinderGeometry(thickness * 0.5, thickness * 0.5, len, radialSeg);
  const q = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    b.clone().sub(a).normalize()
  );
  g.applyQuaternion(q);
  const mid = a.clone().add(b).multiplyScalar(0.5);
  g.translate(mid.x, mid.y, mid.z);
  return paint(g, color);
}

function texBeamBetween(
  a: THREE.Vector3,
  b: THREE.Vector3,
  width: number,
  height: number,
  uvScaleU = 1,
  uvScaleV = 1
): THREE.BufferGeometry {
  const len = a.distanceTo(b);
  if (len < 0.01) return texBox(0.05, 0.05, 0.05, { tx: a.x, ty: a.y, tz: a.z });
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const horiz = Math.hypot(dx, dz) || 1e-6;
  const yaw = Math.atan2(-dz, dx);
  const slope = Math.atan2(dy, horiz);
  const mid = a.clone().add(b).multiplyScalar(0.5);
  return texBox(
    len,
    height,
    width,
    { tx: mid.x, ty: mid.y, tz: mid.z, ry: yaw, rz: slope },
    len * uvScaleU,
    uvScaleV
  );
}

function triFace(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, color: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z], 3));
  return paint(g, color);
}

function quadFace(
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  d: THREE.Vector3,
  color: number
): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      [
        a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z,
        a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z,
      ],
      3
    )
  );
  return paint(g, color);
}

function texQuadFace(
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  d: THREE.Vector3,
  ua: [number, number],
  ub: [number, number],
  uc: [number, number],
  ud: [number, number]
): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      [
        a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z,
        a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z,
      ],
      3
    )
  );
  g.setAttribute(
    "uv",
    new THREE.Float32BufferAttribute(
      [
        ua[0], ua[1], ub[0], ub[1], uc[0], uc[1],
        ua[0], ua[1], uc[0], uc[1], ud[0], ud[1],
      ],
      2
    )
  );
  g.computeVertexNormals();
  return g;
}

function texTriFace(
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  ua: [number, number],
  ub: [number, number],
  uc: [number, number]
): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z], 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute([ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]], 2));
  g.computeVertexNormals();
  return g;
}

/** Textured + vertex-colored quad (for `leafCanopyMat` and `shadeSailMat` in `"textured_vertex"` mode). */
function texColoredQuadFace(
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  d: THREE.Vector3,
  ua: [number, number],
  ub: [number, number],
  uc: [number, number],
  ud: [number, number],
  colorHex: number
): THREE.BufferGeometry {
  const g = texQuadFace(a, b, c, d, ua, ub, uc, ud);
  const col = new THREE.Color(colorHex);
  const arr = new Float32Array(6 * 3);
  for (let i = 0; i < 6; i++) {
    arr[i * 3] = col.r;
    arr[i * 3 + 1] = col.g;
    arr[i * 3 + 2] = col.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
  return g;
}

/**
 * Exact 3D vertex-sheared solid prism between `(x1, y1, z1)` and `(x2, y2, z2)` spanning
 * `[y1 + yBot .. y1 + yTop]` at start and `[y2 + yBot .. y2 + yTop]` at end, with horizontal
 * half-thickness `halfThick`. Uses ZERO Euler rotations — mathematically impossible to invert slope!
 */
function addSlopedSolidPrism(
  target: THREE.BufferGeometry[],
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number,
  yBot: number,
  yTop: number,
  halfThick: number,
  colorHex: number
) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const hLen = Math.hypot(dx, dz);
  if (hLen < 1e-4) return;
  // Right horizontal unit normal perpendicular to (dx, dz) when +Y is up
  const nx = -dz / hLen;
  const nz = dx / hLen;
  const ox = nx * halfThick;
  const oz = nz * halfThick;

  const r0b = [x1 + ox, y1 + yBot, z1 + oz];
  const r1b = [x2 + ox, y2 + yBot, z2 + oz];
  const r1t = [x2 + ox, y2 + yTop, z2 + oz];
  const r0t = [x1 + ox, y1 + yTop, z1 + oz];

  const l0b = [x1 - ox, y1 + yBot, z1 - oz];
  const l1b = [x2 - ox, y2 + yBot, z2 - oz];
  const l1t = [x2 - ox, y2 + yTop, z2 - oz];
  const l0t = [x1 - ox, y1 + yTop, z1 - oz];

  const pos: number[] = [];
  const pushQuad = (a: number[], b: number[], c: number[], d: number[]) => {
    pos.push(
      a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2],
      a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]
    );
  };

  // All 6 faces with outward normals:
  pushQuad(r0b, r1b, r1t, r0t); // +n right face
  pushQuad(l1b, l0b, l0t, l1t); // -n left face
  pushQuad(l0t, r0t, r1t, l1t); // +Y top face
  pushQuad(r0b, l0b, l1b, r1b); // -Y bottom face
  pushQuad(l0b, r0b, r0t, l0t); // -u start cap
  pushQuad(r1b, l1b, l1t, r1t); // +u end cap

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  target.push(paint(g, colorHex));
}

/**
 * Exact 3D vertex-sheared textured wall prism between `(x1, y1, z1)` and `(x2, y2, z2)` with
 * plumb vertical UVs (`u: 0..hLen*uvScaleU` along horizontal span, `v: 0..uvScaleV` vertically).
 * Uses ZERO Euler rotations — vertical timber slats stay plumb & locked to any slope!
 */
function addSlopedTexturedWall(
  target: THREE.BufferGeometry[],
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number,
  yBot: number,
  yTop: number,
  halfThick: number,
  uvScaleU = 1.15,
  uvScaleV = 1.0
) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const hLen = Math.hypot(dx, dz);
  if (hLen < 1e-4) return;
  const nx = -dz / hLen;
  const nz = dx / hLen;
  const ox = nx * halfThick;
  const oz = nz * halfThick;

  const r0b = [x1 + ox, y1 + yBot, z1 + oz];
  const r1b = [x2 + ox, y2 + yBot, z2 + oz];
  const r1t = [x2 + ox, y2 + yTop, z2 + oz];
  const r0t = [x1 + ox, y1 + yTop, z1 + oz];

  const l0b = [x1 - ox, y1 + yBot, z1 - oz];
  const l1b = [x2 - ox, y2 + yBot, z2 - oz];
  const l1t = [x2 - ox, y2 + yTop, z2 - oz];
  const l0t = [x1 - ox, y1 + yTop, z1 - oz];

  const uMax = Math.max(0.25, hLen * uvScaleU);
  const vMax = uvScaleV;
  const tU = Math.max(0.08, halfThick * 2 * uvScaleU);

  const pos: number[] = [];
  const uvs: number[] = [];
  const pushQuad = (
    a: number[],
    b: number[],
    c: number[],
    d: number[],
    ua: [number, number],
    ub: [number, number],
    uc: [number, number],
    ud: [number, number]
  ) => {
    pos.push(
      a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2],
      a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]
    );
    uvs.push(
      ua[0], ua[1], ub[0], ub[1], uc[0], uc[1],
      ua[0], ua[1], uc[0], uc[1], ud[0], ud[1]
    );
  };

  pushQuad(r0b, r1b, r1t, r0t, [0, 0], [uMax, 0], [uMax, vMax], [0, vMax]);
  pushQuad(l1b, l0b, l0t, l1t, [0, 0], [uMax, 0], [uMax, vMax], [0, vMax]);
  pushQuad(l0t, r0t, r1t, l1t, [0, 0], [tU, 0], [tU, uMax], [0, uMax]);
  pushQuad(r0b, l0b, l1b, r1b, [0, 0], [tU, 0], [tU, uMax], [0, uMax]);
  pushQuad(l0b, r0b, r0t, l0t, [0, 0], [tU, 0], [tU, vMax], [0, vMax]);
  pushQuad(r1b, l1b, l1t, r1t, [0, 0], [tU, 0], [tU, vMax], [0, vMax]);

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  target.push(g);
}

/** Nearest point on a closed polygon perimeter for crisp non-jagged grid clipping. */
function nearestPointOnPolygon(x: number, z: number, poly: Pt2[]): Pt2 {
  let bestD2 = Infinity;
  let bx = x;
  let bz = z;
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const abx = b[0] - a[0];
    const abz = b[1] - a[1];
    const len2 = abx * abx + abz * abz;
    const t = len2 < 1e-8 ? 0 : Math.max(0, Math.min(1, ((x - a[0]) * abx + (z - a[1]) * abz) / len2));
    const px = a[0] + abx * t;
    const pz = a[1] + abz * t;
    const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (d2 < bestD2) {
      bestD2 = d2;
      bx = px;
      bz = pz;
    }
  }
  return [bx, bz];
}

// ═════════════════════════════════════════════════════════════════════════════
//  STAGE 1 PHOTO-ACCURATE BUILDERS
// ═════════════════════════════════════════════════════════════════════════════

/** 1. Finely-tessellated Stage 1 woodchip courtyard clipped cleanly to STAGE1_PLAYGROUND_POLY. */
function addStage1WoodchipCourtyard(buckets: MaterialBuckets) {
  const poly = STAGE1_PLAYGROUND_POLY;
  const minX = -31.0;
  const maxX = 13.5;
  const minZ = -26.0;
  const maxZ = 18.2;
  const step = 0.9;
  const cols = Math.ceil((maxX - minX) / step);
  const rows = Math.ceil((maxZ - minZ) / step);

  const positions: number[] = [];
  const uvs: number[] = [];

  const inStage1 = (x: number, z: number) => z <= maxZ && (poly.length < 3 || pointInPolygon(x, z, poly));
  const snapIn = (x: number, z: number): Pt2 => {
    const cz = Math.min(z, maxZ);
    if (inStage1(x, cz)) return [x, cz];
    const [nx, nz] = nearestPointOnPolygon(x, cz, poly);
    return [nx, Math.min(nz, maxZ)];
  };

  const pushTri = (a: Pt2, b: Pt2, c: Pt2) => {
    const area2 = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]));
    if (area2 < 1e-4) return;
    const ya = sampleBaseTerrainHeight(a[0], a[1]) + 0.028;
    const yb = sampleBaseTerrainHeight(b[0], b[1]) + 0.028;
    const yc = sampleBaseTerrainHeight(c[0], c[1]) + 0.028;
    // Counter-clockwise in XZ (+Y normal): (a, c, b) when a=(x0,z0), b=(x1,z0), c=(x1,z1)
    positions.push(a[0], ya, a[1], c[0], yc, c[1], b[0], yb, b[1]);
    uvs.push(a[0] * 0.25, a[1] * 0.25, c[0] * 0.25, c[1] * 0.25, b[0] * 0.25, b[1] * 0.25);
  };

  for (let r = 0; r < rows; r++) {
    const z0 = minZ + r * step;
    const z1 = Math.min(maxZ, z0 + step);
    for (let c = 0; c < cols; c++) {
      const x0 = minX + c * step;
      const x1 = Math.min(maxX, x0 + step);
      const in00 = inStage1(x0, z0);
      const in10 = inStage1(x1, z0);
      const in11 = inStage1(x1, z1);
      const in01 = inStage1(x0, z1);
      if (!in00 && !in10 && !in11 && !in01) continue;

      const p00 = in00 ? ([x0, z0] as Pt2) : snapIn(x0, z0);
      const p10 = in10 ? ([x1, z0] as Pt2) : snapIn(x1, z0);
      const p11 = in11 ? ([x1, z1] as Pt2) : snapIn(x1, z1);
      const p01 = in01 ? ([x0, z1] as Pt2) : snapIn(x0, z1);

      pushTri(p00, p10, p11);
      pushTri(p00, p11, p01);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  buckets.woodchipMulch.push(geo);
}

/** 2. Organic curved black wet-pour rubber landing pads. */
function addOrganicBlackRubberPad(
  buckets: MaterialBuckets,
  cx: number,
  cz: number,
  rx: number,
  rz: number,
  rotY: number,
  wobbleAmp = 0.08,
  lift = 0.042
) {
  const rings = 4;
  const segs = 28;
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);

  const ptAt = (rIdx: number, sIdx: number): [number, number, number] => {
    const f = rIdx / rings;
    const a = (sIdx / segs) * Math.PI * 2;
    const wobble = 1 + wobbleAmp * (Math.sin(a * 2 + 0.6) * 0.65 + Math.cos(a * 3 - 0.4) * 0.35);
    const lx = Math.cos(a) * rx * f * wobble;
    const lz = Math.sin(a) * rz * f * wobble;
    const x = cx + lx * cos - lz * sin;
    const z = cz + lx * sin + lz * cos;
    const y = sampleBaseTerrainHeight(x, z) + lift;
    return [x, y, z];
  };

  const positions: number[] = [];
  const uvs: number[] = [];
  const pushTri = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
    positions.push(a[0], a[1], a[2], c[0], c[1], c[2], b[0], b[1], b[2]);
    uvs.push(a[0] * 0.4, a[2] * 0.4, c[0] * 0.4, c[2] * 0.4, b[0] * 0.4, b[2] * 0.4);
  };

  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segs; s++) {
      const a = ptAt(r, s);
      const b = ptAt(r + 1, s);
      const c = ptAt(r + 1, (s + 1) % segs);
      const d = ptAt(r, (s + 1) % segs);
      if (r === 0) {
        pushTri(a, b, c);
      } else {
        pushTri(a, b, c);
        pushTri(a, c, d);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  buckets.blackRubber.push(geo);
}

/** 3. Perforated Mosaic Tile Path ribbon with exact along-path UV (`u: 0..1`, `v: cumLen / 3.0`). */
function addStage1MosaicTilePath(buckets: MaterialBuckets) {
  const dense = sampleStage1MosaicPathPolyline(6);
  const halfW = STAGE1_MOSAIC_HALF_WIDTH;
  const leftV: THREE.Vector3[] = [];
  const rightV: THREE.Vector3[] = [];
  const cumLen: number[] = [0];
  let total = 0;

  for (let i = 0; i < dense.length; i++) {
    if (i > 0) {
      total += Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]);
      cumLen.push(total);
    }
    const prev = dense[Math.max(0, i - 1)];
    const next = dense[Math.min(dense.length - 1, i + 1)];
    const dx = next[0] - prev[0];
    const dz = next[1] - prev[1];
    const len = Math.hypot(dx, dz) || 1;
    // Left normal when looking forward along path
    const nx = dz / len;
    const nz = -dx / len;
    const [cx, cz] = dense[i];
    const lx = cx + nx * halfW;
    const lz = cz + nz * halfW;
    const rx = cx - nx * halfW;
    const rz = cz - nz * halfW;
    leftV.push(new THREE.Vector3(lx, sampleBaseTerrainHeight(lx, lz) + 0.046, lz));
    rightV.push(new THREE.Vector3(rx, sampleBaseTerrainHeight(rx, rz) + 0.046, rz));
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  for (let i = 0; i < dense.length - 1; i++) {
    const l0 = leftV[i];
    const r0 = rightV[i];
    const l1 = leftV[i + 1];
    const r1 = rightV[i + 1];
    const v0 = cumLen[i] / 3.0;
    const v1 = cumLen[i + 1] / 3.0;
    // Two upward-facing triangles
    positions.push(
      l0.x, l0.y, l0.z, r0.x, r0.y, r0.z, l1.x, l1.y, l1.z,
      r0.x, r0.y, r0.z, r1.x, r1.y, r1.z, l1.x, l1.y, l1.z
    );
    uvs.push(
      0, v0, 1, v0, 0, v1,
      1, v0, 1, v1, 0, v1
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  buckets.mosaicTilePath.push(geo);
}

/** 4. Turquoise EPDM softfall zone (`x: -8.5..+11.5, z: -6.5..+10.0`) + benches, toddler timber fort w/ bench & yellow slide, and A-frame swing set. */
function addStage1TurquoiseZone(buckets: MaterialBuckets, c: Stage1TopologyCoords, manifest?: Stage1TopologyManifest) {
  // Smooth organic curved boundary polygon enclosing the turquoise EPDM zone
  const poly: Pt2[] = [
    [-8.5, -1.0],
    [-7.8, -4.2],
    [-4.2, -6.1],
    [1.8, -6.5],
    [7.5, -5.6],
    [10.8, -2.5],
    [11.5, 2.2],
    [10.2, 6.8],
    [6.5, 9.4],
    [1.0, 10.0],
    [-3.4, 8.9],
    [-5.5, 5.6],
    [-7.2, 2.5],
  ];

  // Tessellate cleanly over a 0.9 m grid clipped to `poly` so it conforms smoothly to terrain
  const minX = -8.6;
  const maxX = 11.6;
  const minZ = -6.6;
  const maxZ = 10.1;
  const step = 0.9;
  const cols = Math.ceil((maxX - minX) / step);
  const rows = Math.ceil((maxZ - minZ) / step);
  const positions: number[] = [];
  const uvs: number[] = [];

  const snapIn = (x: number, z: number): Pt2 =>
    pointInPolygon(x, z, poly) ? [x, z] : nearestPointOnPolygon(x, z, poly);

  const pushTri = (a: Pt2, b: Pt2, c: Pt2) => {
    const area2 = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]));
    if (area2 < 1e-4) return;
    const ya = sampleBaseTerrainHeight(a[0], a[1]) + 0.038;
    const yb = sampleBaseTerrainHeight(b[0], b[1]) + 0.038;
    const yc = sampleBaseTerrainHeight(c[0], c[1]) + 0.038;
    positions.push(a[0], ya, a[1], c[0], yc, c[1], b[0], yb, b[1]);
    uvs.push(a[0] * 0.25, a[1] * 0.25, c[0] * 0.25, c[1] * 0.25, b[0] * 0.25, b[1] * 0.25);
  };

  for (let r = 0; r < rows; r++) {
    const z0 = minZ + r * step;
    const z1 = Math.min(maxZ, z0 + step);
    for (let c = 0; c < cols; c++) {
      const x0 = minX + c * step;
      const x1 = Math.min(maxX, x0 + step);
      const in00 = pointInPolygon(x0, z0, poly);
      const in10 = pointInPolygon(x1, z0, poly);
      const in11 = pointInPolygon(x1, z1, poly);
      const in01 = pointInPolygon(x0, z1, poly);
      if (!in00 && !in10 && !in11 && !in01) continue;
      const p00 = in00 ? ([x0, z0] as Pt2) : snapIn(x0, z0);
      const p10 = in10 ? ([x1, z0] as Pt2) : snapIn(x1, z0);
      const p11 = in11 ? ([x1, z1] as Pt2) : snapIn(x1, z1);
      const p01 = in01 ? ([x0, z1] as Pt2) : snapIn(x0, z1);
      pushTri(p00, p10, p11);
      pushTri(p00, p11, p01);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  buckets.turquoiseSoftfall.push(geo);

  // Low Timber Toddler Fort + Integrated Wooden Bench + Sage Corrugated Skirt + Bright Yellow Slide (`step_225.png`)
  {
    const [tx, tz] = c.toddlerFort.center;
    const gy = c.toddlerFort.baseG;
    const deckY = c.toddlerFort.deckY;
    const hw = c.toddlerFort.halfW; // 0.82 m (1.64 m wide)
    const hd = c.toddlerFort.halfD; // 0.78 m (1.56 m deep)

    // Weathered timber plank deck slab + outer edge fascia
    buckets.weatheredTimber.push(texBox(hw * 2, 0.14, hd * 2, { tx, ty: deckY - 0.07, tz }, 1.6, 1.5));

    // 4 heavy weathered timber corner support posts rising smoothly to balustrade height
    for (const sx of [-hw, hw]) {
      for (const sz of [-hd, hd]) {
        const postH = deckY - gy + 0.96;
        buckets.weatheredTimber.push(
          texBox(0.11, postH, 0.11, { tx: tx + sx, ty: gy + postH * 0.5, tz: tz + sz }, 0.3, 1.4)
        );
      }
    }

    // Sage-green vertical corrugated/ribbed lower skirt enclosing the under-deck bay (`step_225.png`)
    const skirtH = deckY - gy - 0.14;
    const skirtY = gy + skirtH * 0.5;
    buckets.flatVertex.push(
      box(hw * 2 - 0.10, skirtH, 0.05, COL.sageWall, { tx, ty: skirtY, tz: tz - hd + 0.04 }),
      box(hw * 2 - 0.10, skirtH, 0.05, COL.sageWall, { tx, ty: skirtY, tz: tz + hd - 0.04 }),
      box(0.05, skirtH, hd * 2 - 0.10, COL.sageWall, { tx: tx - hw + 0.04, ty: skirtY, tz })
    );
    // Subtle vertical corrugation ribs along the sage skirt
    for (let rx = -hw + 0.18; rx <= hw - 0.18; rx += 0.16) {
      buckets.flatVertex.push(
        box(0.025, skirtH - 0.04, 0.022, 0x678262, { tx: tx + rx, ty: skirtY, tz: tz + hd - 0.01 }),
        box(0.025, skirtH - 0.04, 0.022, 0x678262, { tx: tx + rx, ty: skirtY, tz: tz - hd + 0.01 })
      );
    }

    // Upper weathered vertical timber slat walls on North & South faces (exact 3D sheared prisms!)
    addWeatheredTimberSlatPanel(
      buckets,
      tx - hw, deckY, tz - hd,
      tx + hw, deckY, tz - hd,
      0.92, false, false, "none", manifest, "toddler_north_slat"
    );
    addWeatheredTimberSlatPanel(
      buckets,
      tx - hw, deckY, tz + hd,
      tx + hw, deckY, tz + hd,
      0.92, false, false, "none", manifest, "toddler_south_slat"
    );
    // West face: short weathered slat wing on north side, leaving bright yellow slide portal & handrails cleanly clear!
    addWeatheredTimberSlatPanel(
      buckets,
      tx - hw, deckY, tz - hd,
      tx - hw, deckY, tz - 0.32,
      0.92, false, true, "none", manifest, "toddler_west_wing"
    );
    // East end bay: black steel picket half-rail + open entry to 2 solid timber steps (`step_225.png`)
    addDenseSteelPicketBalustrade(
      buckets,
      tx + hw, deckY, tz - hd,
      tx + hw, deckY, tz - 0.08,
      0.92, 0.13, false, true, "none", manifest, "toddler_east_picket"
    );

    // 2 solid weathered timber access steps on east side connecting flush from woodchips to toddler deck!
    for (let st = 0; st < 2; st++) {
      const sy = gy + (st + 1) * ((deckY - gy) / 3);
      const sx = tx + hw + 0.54 - st * 0.30;
      buckets.weatheredTimber.push(
        texBox(0.32, 0.07, 0.88, { tx: sx, ty: sy, tz: tz + 0.34 }, 0.5, 0.9),
        texBox(0.06, sy - gy, 0.84, { tx: sx + 0.13, ty: gy + (sy - gy) * 0.5, tz: tz + 0.34 }, 0.3, 0.5)
      );
    }

    // Integrated wooden side bench shifted +0.45 m east along the south timber slat wall so it never crowds the yellow slide chute!
    const benchX = tx + 0.45;
    const benchZ = tz + hd + 0.26;
    const benchY = gy + 0.44;
    buckets.weatheredTimber.push(
      texBox(1.46, 0.065, 0.44, { tx: benchX, ty: benchY, tz: benchZ }, 1.5, 0.5),
      texBox(1.40, 0.08, 0.06, { tx: benchX, ty: benchY - 0.07, tz: benchZ + 0.14 }, 1.4, 0.2),
      texBox(0.10, 0.42, 0.10, { tx: benchX - 0.58, ty: gy + 0.21, tz: benchZ + 0.13 }, 0.3, 0.6),
      texBox(0.10, 0.42, 0.10, { tx: benchX + 0.58, ty: gy + 0.21, tz: benchZ + 0.13 }, 0.3, 0.6)
    );

    // Bright curved yellow toddler slide descending toward courtyard + DOUBLE yellow tubular safety handrails!
    const sStart = new THREE.Vector3(c.toddlerFort.slideStart.x, c.toddlerFort.slideStart.y, c.toddlerFort.slideStart.z);
    const sEnd = new THREE.Vector3(c.toddlerFort.slideEnd.x, c.toddlerFort.slideEnd.y, c.toddlerFort.slideEnd.z);
    addCurvedSingleSlide(buckets, sStart, sEnd, 0.60, COL.toddlerYellow, -0.08);

    // Iconic bright yellow curved tubular double handrails framing slide entry (`step_225.png`)
    for (const side of [-0.33, 0.33]) {
      const sz = sStart.z + side;
      const pPostBot = new THREE.Vector3(sStart.x + 0.04, deckY + 0.02, sz);
      const pPostTop = new THREE.Vector3(sStart.x + 0.04, deckY + 0.84, sz);
      const pMidCurve = new THREE.Vector3(sStart.x - 0.34, deckY + 0.56, sz);
      const pDownBot = new THREE.Vector3(sStart.x - 0.44, deckY + 0.06, sz);
      buckets.archSteel.push(
        beamBetween(pPostBot, pPostTop, 0.044, COL.toddlerYellow, 8),
        beamBetween(pPostTop, pMidCurve, 0.044, COL.toddlerYellow, 8),
        beamBetween(pMidCurve, pDownBot, 0.044, COL.toddlerYellow, 8)
      );
    }
    // Yellow top safety crossbar across toddler slide entry
    buckets.archSteel.push(
      beamBetween(
        new THREE.Vector3(sStart.x + 0.04, deckY + 0.84, sStart.z - 0.33),
        new THREE.Vector3(sStart.x + 0.04, deckY + 0.84, sStart.z + 0.33),
        0.046,
        COL.toddlerYellow,
        8
      )
    );
  }

  // Black A-Frame Swing Set at (+2.5, -3.2) under the green & blue shade sails
  {
    const sx = 2.5;
    const sz = -3.2;
    const gy = sampleBaseTerrainHeight(sx, sz);
    const rotY = -0.35;
    const cos = Math.cos(rotY);
    const sin = Math.sin(rotY);
    const loc = (lx: number, ly: number, lz: number) =>
      new THREE.Vector3(sx + lx * cos + lz * sin, gy + ly, sz - lx * sin + lz * cos);

    const topH = 2.65;
    const halfSpan = 2.35;
    const legSpread = 1.15;
    const topL = loc(-halfSpan, topH, 0);
    const topR = loc(halfSpan, topH, 0);
    // Top steel beam
    buckets.archSteel.push(beamBetween(topL, topR, 0.11, COL.blackSteel, 8));
    // A-frame legs at each end + mid-support
    for (const lx of [-halfSpan, 0, halfSpan]) {
      const topPt = loc(lx, topH, 0);
      buckets.archSteel.push(
        beamBetween(loc(lx, 0, -legSpread), topPt, 0.085, COL.blackSteel, 7),
        beamBetween(loc(lx, 0, legSpread), topPt, 0.085, COL.blackSteel, 7)
      );
    }
    // 3 hanging swings (chains + black rubber seats)
    for (const lx of [-1.45, -0.65, 1.15]) {
      const seatY = 0.62;
      for (const ox of [-0.22, 0.22]) {
        buckets.cables.push(beamBetween(loc(lx + ox, topH - 0.05, 0), loc(lx + ox, seatY, 0), 0.02, COL.stainlessSteel, 4));
      }
      const sp = loc(lx, seatY, 0);
      buckets.archSteel.push(box(0.5, 0.055, 0.24, COL.blackSteel, { tx: sp.x, ty: sp.y, tz: sp.z, ry: rotY }));
    }
  }

  // Dark park benches inside turquoise zone (matching the benches visible in the photo!)
  const benches: Array<[number, number, number]> = [
    [1.4, 0.6, -0.32],
    [5.2, 2.0, -0.45],
    [-1.4, 4.6, 0.55],
  ];
  for (const [bx, bz, ry] of benches) {
    const gy = sampleBaseTerrainHeight(bx, bz);
    buckets.archSteel.push(
      box(1.95, 0.07, 0.46, COL.charcoalSteel, { tx: bx, ty: gy + 0.46, tz: bz, ry }),
      box(1.95, 0.34, 0.06, COL.charcoalSteel, {
        tx: bx + Math.sin(ry) * 0.22,
        ty: gy + 0.72,
        tz: bz + Math.cos(ry) * 0.22,
        ry,
        rx: -0.15,
      }),
      box(0.08, 0.46, 0.44, COL.blackSteel, { tx: bx - Math.cos(ry) * 0.75, ty: gy + 0.23, tz: bz + Math.sin(ry) * 0.75, ry }),
      box(0.08, 0.46, 0.44, COL.blackSteel, { tx: bx + Math.cos(ry) * 0.75, ty: gy + 0.23, tz: bz - Math.sin(ry) * 0.75, ry })
    );
  }
}

/** Helper: brushed stainless tubular handrail offset slightly inward along horizontal normal with wall standoffs. */
function addStainlessTubularHandrail(
  buckets: MaterialBuckets,
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number,
  sideSign: 1 | -1,
  railHeight = 0.78,
  offsetDist = 0.085,
  withEndDReturns: "none" | "end" | "both" = "none"
) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len = Math.hypot(dx, dz);
  if (len < 0.25) return;
  const nx = (-dz / len) * sideSign;
  const nz = (dx / len) * sideSign;
  const a = new THREE.Vector3(x1 + nx * offsetDist, y1 + railHeight, z1 + nz * offsetDist);
  const b = new THREE.Vector3(x2 + nx * offsetDist, y2 + railHeight, z2 + nz * offsetDist);
  buckets.archSteel.push(beamBetween(a, b, 0.042, COL.stainlessSteel, 8));

  // Stainless standoff brackets at post intervals
  const brackets = Math.max(2, Math.round(len / 1.8) + 1);
  for (let i = 0; i < brackets; i++) {
    const t = brackets === 1 ? 0.5 : i / (brackets - 1);
    const pRail = a.clone().lerp(b, t);
    const pPost = new THREE.Vector3(x1 + dx * t, y1 + (y2 - y1) * t + railHeight, z1 + dz * t);
    buckets.archSteel.push(beamBetween(pPost, pRail, 0.024, COL.stainlessSteel, 6));
  }

  // Optional iconic Belvoir Park curved D-return handrail loops at stair foot (`step_89.png`)
  const addDReturn = (endPt: THREE.Vector3, dirX: number, dirZ: number, postBaseX: number, postBaseY: number, postBaseZ: number) => {
    const ext = new THREE.Vector3(endPt.x + dirX * 0.24, endPt.y, endPt.z + dirZ * 0.24);
    const drop = new THREE.Vector3(ext.x, ext.y - 0.14, ext.z);
    const back = new THREE.Vector3(postBaseX, postBaseY + railHeight - 0.14, postBaseZ);
    buckets.archSteel.push(
      beamBetween(endPt, ext, 0.042, COL.stainlessSteel, 8),
      beamBetween(ext, drop, 0.042, COL.stainlessSteel, 8),
      beamBetween(drop, back, 0.042, COL.stainlessSteel, 8)
    );
  };
  if (withEndDReturns === "end" || withEndDReturns === "both") {
    addDReturn(b, dx / len, dz / len, x2, y2, z2);
  }
  if (withEndDReturns === "both") {
    addDReturn(a, -dx / len, -dz / len, x1, y1, z1);
  }
}

/**
 * Clean vertical weathered timber slat balustrade panel built strictly with exact 3D vertex
 * sheared prisms (`addSlopedTexturedWall` + `addSlopedSolidPrism`) and plumb `+Y` slate-blue posts.
 * ZERO Euler rotations — mathematically impossible to invert slope or float at any heading!
 */
function addWeatheredTimberSlatPanel(
  buckets: MaterialBuckets,
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number,
  railHeight = 0.96,
  includeStartPost = true,
  includeEndPost = true,
  stainlessSide: "none" | "left" | "right" = "none",
  manifest?: Stage1TopologyManifest,
  spanId?: string
) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dz);
  if (len < 0.20) return;

  if (manifest && spanId) {
    manifest.railings.push({
      id: spanId,
      kind: "timber_slat",
      x1,
      y1,
      z1,
      x2,
      y2,
      z2,
      expectedY1: y1,
      expectedY2: y2,
      expectedMidY: (y1 + y2) * 0.5,
    });
  }

  // Plumb +Y slate-blue square steel posts clamped strictly to span endpoints & ~2.2 m intervals
  const spans = Math.max(1, Math.round(len / 2.2));
  for (let i = 0; i <= spans; i++) {
    if (i === 0 && !includeStartPost) continue;
    if (i === spans && !includeEndPost) continue;
    const t = i / spans;
    const px = x1 + dx * t;
    const py = y1 + dy * t;
    const pz = z1 + dz * t;
    buckets.archSteel.push(
      box(0.095, railHeight + 0.06, 0.095, COL.slateBluePost, { tx: px, ty: py + (railHeight + 0.06) * 0.5, tz: pz }),
      box(0.118, 0.025, 0.118, COL.blackSteel, { tx: px, ty: py + railHeight + 0.075, tz: pz })
    );
  }

  // Clamp infill & rails inward slightly from post centers so ZERO floating overhang ever occurs!
  const inset = Math.min(0.045, len * 0.10);
  const u0 = inset / len;
  const u1 = 1 - u0;
  const sx1 = x1 + dx * u0;
  const sy1 = y1 + dy * u0;
  const sz1 = z1 + dz * u0;
  const sx2 = x1 + dx * u1;
  const sy2 = y1 + dy * u1;
  const sz2 = z1 + dz * u1;

  // Exact 3D sheared weathered vertical timber slat panel slab (plumb vertical slats!)
  addSlopedTexturedWall(buckets.weatheredTimber, sx1, sy1, sz1, sx2, sy2, sz2, 0.08, railHeight - 0.04, 0.021, 1.15, 1.0);

  // Exact 3D sheared weathered timber top cap rail + charcoal steel backing rails
  addSlopedTexturedWall(buckets.weatheredTimber, sx1, sy1, sz1, sx2, sy2, sz2, railHeight - 0.02, railHeight + 0.04, 0.055, 0.7, 0.4);
  addSlopedSolidPrism(buckets.archSteel, sx1, sy1, sz1, sx2, sy2, sz2, railHeight * 0.84, railHeight * 0.84 + 0.045, 0.032, COL.charcoalSteel);
  addSlopedSolidPrism(buckets.archSteel, sx1, sy1, sz1, sx2, sy2, sz2, 0.075, 0.12, 0.032, COL.charcoalSteel);

  if (stainlessSide !== "none") {
    addStainlessTubularHandrail(buckets, x1, y1, z1, x2, y2, z2, stainlessSide === "right" ? 1 : -1, 0.78, 0.085, "none");
  }
}

/**
 * Crisp dense vertical black steel-picket balustrade (~13 cm spacing) on slate-blue posts,
 * built strictly with exact 3D vertex sheared prisms (`addSlopedSolidPrism`) and plumb `+Y` pickets.
 * ZERO Euler rotations — locked flush to every flat deck, sloped ramp, and staircase!
 */
function addDenseSteelPicketBalustrade(
  buckets: MaterialBuckets,
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number,
  railHeight = 1.02,
  picketSpacing = 0.135,
  includeStartPost = true,
  includeEndPost = true,
  stainlessSide: "none" | "left" | "right" = "none",
  manifest?: Stage1TopologyManifest,
  spanId?: string,
  dReturnMode: "none" | "end" | "both" = "none"
) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dz);
  if (len < 0.18) return;

  if (manifest && spanId) {
    manifest.railings.push({
      id: spanId,
      kind: "steel_picket",
      x1,
      y1,
      z1,
      x2,
      y2,
      z2,
      expectedY1: y1,
      expectedY2: y2,
      expectedMidY: (y1 + y2) * 0.5,
    });
  }

  // Plumb +Y slate-blue square steel posts clamped strictly at span endpoints & ~2.2 m intervals
  const spans = Math.max(1, Math.round(len / 2.2));
  for (let i = 0; i <= spans; i++) {
    if (i === 0 && !includeStartPost) continue;
    if (i === spans && !includeEndPost) continue;
    const t = i / spans;
    const px = x1 + dx * t;
    const py = y1 + dy * t;
    const pz = z1 + dz * t;
    buckets.archSteel.push(
      box(0.092, railHeight + 0.08, 0.092, COL.slateBluePost, { tx: px, ty: py + (railHeight + 0.08) * 0.5, tz: pz }),
      box(0.116, 0.025, 0.116, COL.blackSteel, { tx: px, ty: py + railHeight + 0.09, tz: pz })
    );
  }

  // Exact 3D sheared top & bottom black steel horizontal rails (ZERO Euler rotations!)
  addSlopedSolidPrism(buckets.archSteel, x1, y1, z1, x2, y2, z2, railHeight - 0.028, railHeight + 0.028, 0.032, COL.blackSteel);
  addSlopedSolidPrism(buckets.archSteel, x1, y1, z1, x2, y2, z2, 0.068, 0.112, 0.028, COL.blackSteel);

  // Plumb +Y dense black vertical steel pickets every ~13 cm interpolated exactly along lerp(y1, y2, t)!
  const count = Math.max(2, Math.floor(len / picketSpacing));
  const picketH = railHeight - 0.12;
  const yaw = Math.atan2(-dz, dx);
  for (let i = 1; i < count; i++) {
    const t = i / count;
    const px = x1 + dx * t;
    const py = y1 + dy * t;
    const pz = z1 + dz * t;
    buckets.archSteel.push(
      box(0.022, picketH, 0.022, COL.blackSteel, { tx: px, ty: py + 0.09 + picketH * 0.5, tz: pz, ry: yaw })
    );
  }

  if (stainlessSide !== "none") {
    addStainlessTubularHandrail(
      buckets,
      x1,
      y1,
      z1,
      x2,
      y2,
      z2,
      stainlessSide === "right" ? 1 : -1,
      Math.min(0.80, railHeight - 0.18),
      0.085,
      dReturnMode
    );
  }
}

/**
 * 5. West Elevated Boardwalk (`way/1082448472`, `deckY = 1.50 -> 1.55 m`) + Exact Vertex-Shared
 * Flush Bridge (`way/1559432849`) + Authentic Under-Deck Panels (`step_22.png`, `step_116.png`, `step_101.png`).
 */
function addStage1WestBoardwalkAndBridge(
  buckets: MaterialBuckets,
  c: Stage1TopologyCoords,
  manifest: Stage1TopologyManifest
) {
  const { pts, cumLen, leftV: rawL, rightV: rawR, bridgeGapN, bridgeGapS, swCornerIdx } = c.westBoardwalk;
  const toV3 = (p: Pt3) => new THREE.Vector3(p.x, p.y, p.z);
  const leftV = rawL.map(toV3);
  const rightV = rawR.map(toV3);

  const deckThick = 0.16;
  const placedSupportKeys = new Set<string>();
  const addSupportLeg = (pt: THREE.Vector3) => {
    const key = `${Math.round(pt.x * 10)}_${Math.round(pt.z * 10)}`;
    if (placedSupportKeys.has(key)) return;
    placedSupportKeys.add(key);
    const gy = sampleBaseTerrainHeight(pt.x, pt.z);
    const h = Math.max(0.15, pt.y - deckThick - gy);
    buckets.archSteel.push(box(0.125, h, 0.125, COL.slateBluePost, { tx: pt.x, ty: gy + h * 0.5, tz: pt.z }));
  };

  // Flush pale-concrete entry threshold pad (2.6 × 1.6 m) at north end of NW boardwalk ramp (`[-13.91, -14.85]`)
  {
    const a = leftV[0];
    const b = rightV[0];
    const dir = leftV[1].clone().sub(leftV[0]);
    dir.y = 0;
    dir.normalize();
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const padDepth = 1.60;
    const padWidth = 2.60;
    const padCenter = mid.clone().addScaledVector(dir, -(padDepth * 0.5 - 0.06));
    const padGy = sampleBaseTerrainHeight(padCenter.x, padCenter.z);
    const padYaw = Math.atan2(-dir.z, dir.x);
    // Grounded pale-concrete slab flush with woodchips/path + subtle border bevel & expansion seam
    buckets.flatVertex.push(
      box(padDepth, 0.10, padWidth, COL.concreteStep, {
        tx: padCenter.x,
        ty: padGy + 0.012,
        tz: padCenter.z,
        ry: padYaw,
      }),
      box(padDepth - 0.14, 0.02, padWidth - 0.14, 0xd8d5cc, {
        tx: padCenter.x,
        ty: padGy + 0.056,
        tz: padCenter.z,
        ry: padYaw,
      })
    );
    // Flush bevel lip bridging pad surface directly up to the timber ramp edge (`leftV[0]..rightV[0]`)
    const lipL = a.clone().addScaledVector(dir, -0.22);
    const lipR = b.clone().addScaledVector(dir, -0.22);
    lipL.y = padGy + 0.062;
    lipR.y = padGy + 0.062;
    buckets.flatVertex.push(quadFace(lipL, lipR, b, a, COL.concreteStep));
  }

  for (let i = 0; i < pts.length - 1; i++) {
    const l0 = leftV[i];
    const r0 = rightV[i];
    const l1 = leftV[i + 1];
    const r1 = rightV[i + 1];
    const segLen = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);

    // Mitered weathered timber deck top + outer fascia skirts (textured!)
    const v0 = cumLen[i] * 0.55;
    const v1 = cumLen[i + 1] * 0.55;
    const l0b = l0.clone().add(new THREE.Vector3(0, -deckThick, 0));
    const r0b = r0.clone().add(new THREE.Vector3(0, -deckThick, 0));
    const l1b = l1.clone().add(new THREE.Vector3(0, -deckThick, 0));
    const r1b = r1.clone().add(new THREE.Vector3(0, -deckThick, 0));

    buckets.weatheredTimber.push(
      texQuadFace(l0, r0, r1, l1, [0, v0], [1.4, v0], [1.4, v1], [0, v1]),
      texQuadFace(l0, l1, l1b, l0b, [0, 0], [segLen * 0.5, 0], [segLen * 0.5, 0.2], [0, 0.2]),
      texQuadFace(r0, r0b, r1b, r1, [0, 0], [0, 0.2], [segLen * 0.5, 0.2], [segLen * 0.5, 0])
    );

    // Slate-blue vertical support legs cleanly deduplicated at vertices + mid-span on long legs
    addSupportLeg(l0);
    addSupportLeg(r0);
    if (segLen > 5.0) {
      addSupportLeg(l0.clone().lerp(l1, 0.5));
      addSupportLeg(r0.clone().lerp(r1, 0.5));
    }
    if (i === pts.length - 2) {
      addSupportLeg(l1);
      addSupportLeg(r1);
    }

    // Exact Belvoir Park railing progression (`step_22.png`, `step_116.png`, `step_101.png`):
    // - Seg 0 (NW climbing ramp): lower half dense black steel pickets -> upper half weathered timber slats,
    //   BOTH sides fitted with continuous brushed stainless tubular inner handrails!
    // - Seg 1 (upper NW ramp into Log Tower junction): weathered timber slats + continuous stainless handrail!
    // - Seg 2..5 (west boardwalk down to SW corner): weathered vertical timber slats on slate-blue posts!
    // - Seg 6..7 (SW corner -> flush Main Fort doorway): transitions cleanly to dense black vertical steel pickets!
    const isPicketLeg = i >= swCornerIdx;

    // For `leftV` (outer side, offset toward -n when looking i -> i+1): inner direction toward walkway center is +n ("right")!
    // For `rightV` (courtyard side): inner direction toward walkway center is -n ("left")!
    if (i === 0) {
      const splitT = 0.48;
      const lMid = l0.clone().lerp(l1, splitT);
      const rMid = r0.clone().lerp(r1, splitT);
      addDenseSteelPicketBalustrade(
        buckets, l0.x, l0.y, l0.z, lMid.x, lMid.y, lMid.z, 0.96, 0.135, true, true, "right", manifest, "bw_outer_0a"
      );
      addWeatheredTimberSlatPanel(
        buckets, lMid.x, lMid.y, lMid.z, l1.x, l1.y, l1.z, 0.96, false, true, "right", manifest, "bw_outer_0b"
      );
      addDenseSteelPicketBalustrade(
        buckets, r0.x, r0.y, r0.z, rMid.x, rMid.y, rMid.z, 0.96, 0.135, true, true, "left", manifest, "bw_inner_0a"
      );
      addWeatheredTimberSlatPanel(
        buckets, rMid.x, rMid.y, rMid.z, r1.x, r1.y, r1.z, 0.96, false, true, "left", manifest, "bw_inner_0b"
      );
    } else {
      const outerStainless: "none" | "right" = i === 1 ? "right" : "none";
      const innerStainless: "none" | "left" = i === 1 ? "left" : "none";

      // Outer (leftV) balustrade
      if (isPicketLeg) {
        addDenseSteelPicketBalustrade(
          buckets, l0.x, l0.y, l0.z, l1.x, l1.y, l1.z, 1.02, 0.135, false, i < pts.length - 2, "none", manifest, `bw_outer_${i}`
        );
      } else {
        addWeatheredTimberSlatPanel(
          buckets, l0.x, l0.y, l0.z, l1.x, l1.y, l1.z, 0.96, false, true, outerStainless, manifest, `bw_outer_${i}`
        );
      }

      // Inner/courtyard (rightV) balustrade: leave exact vertex-shared doorway at Log Tower Flush Bridge!
      if (i === 1) {
        const gN = toV3(bridgeGapN);
        addWeatheredTimberSlatPanel(
          buckets, r0.x, r0.y, r0.z, gN.x, gN.y, gN.z, 0.96, false, true, innerStainless, manifest, "bw_inner_1_pre_bridge"
        );
      } else if (i === 2) {
        const gS = toV3(bridgeGapS);
        addWeatheredTimberSlatPanel(
          buckets, gS.x, gS.y, gS.z, r1.x, r1.y, r1.z, 0.96, true, true, "none", manifest, "bw_inner_2_post_bridge"
        );
      } else if (isPicketLeg) {
        addDenseSteelPicketBalustrade(
          buckets, r0.x, r0.y, r0.z, r1.x, r1.y, r1.z, 1.02, 0.135, false, i < pts.length - 2, "none", manifest, `bw_inner_${i}`
        );
      } else {
        addWeatheredTimberSlatPanel(
          buckets, r0.x, r0.y, r0.z, r1.x, r1.y, r1.z, 0.96, false, true, "none", manifest, `bw_inner_${i}`
        );
      }
    }
  }

  // Exact Vertex-Shared Flush Bridge (`way/1559432849`) connecting West Boardwalk -> 4-Log Tower at exact y = 1.50 m!
  {
    const aL = toV3(c.flushBridge.bwN);
    const aR = toV3(c.flushBridge.bwS);
    const bR = toV3(c.flushBridge.towerS);
    const bL = toV3(c.flushBridge.towerN);
    const len = aL.distanceTo(bL);
    const drop = new THREE.Vector3(0, -deckThick, 0);

    buckets.weatheredTimber.push(
      texQuadFace(aL, aR, bR, bL, [0, 0], [1.2, 0], [1.2, len * 0.55], [0, len * 0.55]),
      texQuadFace(aL, bL, bL.clone().add(drop), aL.clone().add(drop), [0, 0], [1, 0], [1, 0.2], [0, 0.2]),
      texQuadFace(aR, aR.clone().add(drop), bR.clone().add(drop), bR, [0, 0], [0, 0.2], [1, 0.2], [1, 0])
    );
    // Side balustrades on north & south edges of flush bridge (wide open at both boardwalk & tower ends!)
    addWeatheredTimberSlatPanel(buckets, aL.x, aL.y, aL.z, bL.x, bL.y, bL.z, 0.96, false, false, "none", manifest, "bridge_north_rail");
    addWeatheredTimberSlatPanel(buckets, aR.x, aR.y, aR.z, bR.x, bR.y, bR.z, 0.96, false, false, "none", manifest, "bridge_south_rail");
  }

  // ── AUTHENTIC UNDER-BOARDWALK PANELS (`step_116.png`, `step_101.png`, `step_20_shot_1.png`) ──
  // Helper to mount a vertical flat textured panel directly beneath a boardwalk segment facing courtyard (+courtyardNormal)
  const mountUnderDeckAtlasPanel = (
    pA: THREE.Vector3,
    pB: THREE.Vector3,
    uMin: number,
    uMax: number,
    backHex: number
  ) => {
    const gyA = sampleBaseTerrainHeight(pA.x, pA.z);
    const gyB = sampleBaseTerrainHeight(pB.x, pB.z);
    const topA = pA.y - deckThick;
    const topB = pB.y - deckThick;
    const dir = new THREE.Vector3(pB.x - pA.x, 0, pB.z - pA.z).normalize();
    // Normal facing East/Courtyard when pA->pB runs North->South (+Z): (+dir.z, 0, -dir.x)
    const norm = new THREE.Vector3(dir.z, 0, -dir.x);
    const fOff = norm.clone().multiplyScalar(0.025);
    const bOff = norm.clone().multiplyScalar(-0.025);

    // Looking from the courtyard toward the panel (-norm), viewer-LEFT is pB and viewer-RIGHT is pA!
    // Ordering vertices (vBL=pB_bot, vBR=pA_bot, vTR=pA_top, vTL=pB_top) yields outward courtyard normal (+norm)
    // AND non-mirrored left-to-right UVs ([uMin..uMax]) for both the 1-10 number panel & speaking-tube panel!
    const vBL = new THREE.Vector3(pB.x, gyB + 0.02, pB.z).add(fOff);
    const vBR = new THREE.Vector3(pA.x, gyA + 0.02, pA.z).add(fOff);
    const vTR = new THREE.Vector3(pA.x, topA, pA.z).add(fOff);
    const vTL = new THREE.Vector3(pB.x, topB, pB.z).add(fOff);
    buckets.underDeckPanels.push(
      texQuadFace(vBL, vBR, vTR, vTL, [uMin, 0], [uMax, 0], [uMax, 1], [uMin, 1])
    );

    const bBL = new THREE.Vector3(pA.x, gyA + 0.02, pA.z).add(bOff);
    const bBR = new THREE.Vector3(pB.x, gyB + 0.02, pB.z).add(bOff);
    const bTR = new THREE.Vector3(pB.x, topB, pB.z).add(bOff);
    const bTL = new THREE.Vector3(pA.x, topA, pA.z).add(bOff);
    buckets.flatVertex.push(quadFace(bBL, bBR, bTR, bTL, backHex));
  };

  // 1. Under West Boardwalk (seg 5: rightV[5] -> rightV[6]):
  //    (a) Off-white `1–10` Raised Number Panel (`u: 0..0.5`) at t = 0.36..0.52 (`step_116.png`)
  {
    const nA = rightV[5].clone().lerp(rightV[6], 0.36);
    const nB = rightV[5].clone().lerp(rightV[6], 0.52);
    mountUnderDeckAtlasPanel(nA, nB, 0.0, 0.5, 0xddd7c6);
    addSupportLeg(nA);
    addSupportLeg(nB);
  }
  //    (b) Sage-Green Window-Cutout Cubby Wall with REAL 4-piece open square window & sill (`step_116.png`) at t = 0.62..0.86
  {
    const wA = rightV[5].clone().lerp(rightV[6], 0.62);
    const wB = rightV[5].clone().lerp(rightV[6], 0.86);
    const gy = sampleBaseTerrainHeight((wA.x + wB.x) * 0.5, (wA.z + wB.z) * 0.5);
    const wallTop = wA.y - deckThick;
    const wallH = wallTop - gy;
    // Left jamb (0..0.28), Right jamb (0.72..1.0), Bottom apron (0..0.34*H), Top lintel (0.82*H..H)
    const jL1 = wA.clone().lerp(wB, 0.28);
    const jR0 = wA.clone().lerp(wB, 0.72);
    addSlopedSolidPrism(buckets.flatVertex, wA.x, gy, wA.z, jL1.x, gy, jL1.z, 0.02, wallH, 0.038, COL.sageCubby);
    addSlopedSolidPrism(buckets.flatVertex, jR0.x, gy, jR0.z, wB.x, gy, wB.z, 0.02, wallH, 0.038, COL.sageCubby);
    addSlopedSolidPrism(buckets.flatVertex, jL1.x, gy, jL1.z, jR0.x, gy, jR0.z, 0.02, wallH * 0.34, 0.038, COL.sageCubby);
    addSlopedSolidPrism(buckets.flatVertex, jL1.x, gy, jL1.z, jR0.x, gy, jR0.z, wallH * 0.82, wallH, 0.038, COL.sageCubby);
    // Crisp projecting grey lintel/sill bars framing the open window cutout (`step_116.png`)
    addSlopedSolidPrism(buckets.archSteel, jL1.x, gy, jL1.z, jR0.x, gy, jR0.z, wallH * 0.81, wallH * 0.85, 0.062, COL.slateBluePost);
    addSlopedSolidPrism(buckets.archSteel, jL1.x, gy, jL1.z, jR0.x, gy, jR0.z, wallH * 0.32, wallH * 0.36, 0.056, COL.slateBluePost);
  }

  // 2. Under NW Boardwalk (seg 4: rightV[4] -> rightV[5], near double-wave slide):
  //    (a) Cream Speaking-Tube Tactile Wall (`u: 0.5..1.0`) + (b) White Horizontally Ribbed Tactile Panel (`step_20_shot_1.png`)
  {
    const sA = rightV[4].clone().lerp(rightV[5], 0.14);
    const sB = rightV[4].clone().lerp(rightV[5], 0.44);
    mountUnderDeckAtlasPanel(sA, sB, 0.5, 1.0, 0xe2dac4);

    const rA = rightV[4].clone().lerp(rightV[5], 0.50);
    const rB = rightV[4].clone().lerp(rightV[5], 0.82);
    const gy = sampleBaseTerrainHeight((rA.x + rB.x) * 0.5, (rA.z + rB.z) * 0.5);
    const topH = rA.y - deckThick - gy;
    addSlopedSolidPrism(buckets.flatVertex, rA.x, gy, rA.z, rB.x, gy, rB.z, 0.02, topH, 0.032, 0xeae7de);
    // 8 raised horizontal tactile ribs across the off-white sensory panel
    for (let k = 1; k <= 8; k++) {
      const ry = gy + 0.10 + (k / 9) * (topH - 0.18);
      addSlopedSolidPrism(buckets.flatVertex, rA.x, ry, rA.z, rB.x, ry, rB.z, -0.022, 0.022, 0.052, 0xd4d0c5);
    }
  }

  // 3. Boardwalk -> Main Fort Join (`seg 6/7` courtyard side, `step_101.png`):
  //    Tall Curved Grey Perforated Cutout Panel + Dark Matte Blackboard Panel!
  {
    const gStart = rightV[6].clone().lerp(rightV[7], 0.72);
    const gEnd = rightV[6].clone().lerp(rightV[7], 0.96);
    const gy = sampleBaseTerrainHeight(gStart.x, gStart.z);
    // Curved grey perforated sculptural wing rising from ground up past deck rail (`y = deckY + 1.08 m`)
    const segs = 6;
    const maxH = gEnd.y + 1.08 - gy;
    for (let s = 0; s < segs; s++) {
      const t0 = s / segs;
      const t1 = (s + 1) / segs;
      const p0 = gStart.clone().lerp(gEnd, t0);
      const p1 = gStart.clone().lerp(gEnd, t1);
      // Graceful curved fin top profile rising toward the Main Fort!
      const h0 = maxH * (0.58 + 0.42 * Math.sin(t0 * Math.PI * 0.55));
      const h1 = maxH * (0.58 + 0.42 * Math.sin(t1 * Math.PI * 0.55));
      const a0 = new THREE.Vector3(p0.x, gy + 0.02, p0.z);
      const a1 = new THREE.Vector3(p1.x, gy + 0.02, p1.z);
      const b1 = new THREE.Vector3(p1.x, gy + h1, p1.z);
      const b0 = new THREE.Vector3(p0.x, gy + h0, p0.z);
      buckets.flatVertex.push(
        quadFace(a0, a1, b1, b0, COL.sensoryGrey),
        quadFace(a1, a0, b0, b1, 0x848c92)
      );
      // Subtle circular perforation accent medallions along the curved grey fin
      if (s === 1 || s === 3 || s === 4) {
        const pm = p0.clone().lerp(p1, 0.5);
        buckets.archSteel.push(
          cyl(0.11, 0.11, 0.09, 10, COL.charcoalSteel, {
            tx: pm.x,
            ty: gy + h0 * 0.55,
            tz: pm.z,
            rx: Math.PI * 0.5,
          })
        );
      }
    }

    // Dark Matte Blackboard Panel standing cleanly beside the curved grey fin (`step_101.png`)
    const bbA = rightV[6].clone().lerp(rightV[7], 0.50);
    const bbB = rightV[6].clone().lerp(rightV[7], 0.68);
    const bbGy = sampleBaseTerrainHeight(bbA.x, bbA.z);
    addSlopedSolidPrism(buckets.archSteel, bbA.x, bbGy, bbA.z, bbB.x, bbGy, bbB.z, 0.04, bbA.y - deckThick - bbGy, 0.036, COL.blackboard);
    addSlopedSolidPrism(buckets.archSteel, bbA.x, bbGy, bbA.z, bbB.x, bbGy, bbB.z, 0.02, 0.07, 0.06, COL.slateBluePost);
  }
}

/** Smooth 16-seg solid corrugated galvanized iron barrel-vault roof + exposed charcoal steel purlins/rafters! */
function addCorrugatedBarrelVaultRoof(
  buckets: MaterialBuckets,
  ring: Pt2[],
  eavesY: number,
  archRise: number,
  overhang: number,
  purlinCount: number
) {
  if (ring.length < 4) return;
  const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length;
  const cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;

  // Expand each corner outward along its edge directions by `overhang`
  const eaves = ring.map(([x, z]) => {
    const vx = x - cx;
    const vz = z - cz;
    const l = Math.hypot(vx, vz) || 1;
    return new THREE.Vector3(x + (vx / l) * overhang, eavesY, z + (vz / l) * overhang);
  });

  const segs = 16;
  const thick = 0.055;
  const spanLength = eaves[0].distanceTo(eaves[3]);
  const spanArch = eaves[0].distanceTo(eaves[1]);

  const evalArch = (u: number, v: number, yOff = 0) => {
    const pA = eaves[0].clone().lerp(eaves[1], u);
    const pB = eaves[3].clone().lerp(eaves[2], u);
    const pt = pA.lerp(pB, v);
    pt.y += Math.sin(u * Math.PI) * archRise + yOff;
    return pt;
  };

  for (let i = 0; i < segs; i++) {
    const u0 = i / segs;
    const u1 = (i + 1) / segs;
    const a0 = evalArch(u0, 0, 0);
    const a1 = evalArch(u1, 0, 0);
    const b0 = evalArch(u0, 1, 0);
    const b1 = evalArch(u1, 1, 0);

    const a0d = evalArch(u0, 0, -thick);
    const a1d = evalArch(u1, 0, -thick);
    const b0d = evalArch(u0, 1, -thick);
    const b1d = evalArch(u1, 1, -thick);

    // Custom Orb corrugations in playgroundTextures.ts run along U and oscillate along V!
    // Map U across the arch (eaves -> ridge -> eaves) and V along roof length so ribs curve cleanly over the vault!
    const uTex0 = u0 * spanArch * 0.45;
    const uTex1 = u1 * spanArch * 0.45;
    const vTex0 = 0;
    const vTex1 = spanLength * 0.65;

    buckets.corrugatedRoof.push(
      // Top corrugated sheet
      texQuadFace(a0, a1, b1, b0, [uTex0, vTex0], [uTex1, vTex0], [uTex1, vTex1], [uTex0, vTex1]),
      // Underside corrugated sheet (clearly visible from below in the photo!)
      texQuadFace(b0d, b1d, a1d, a0d, [uTex0, vTex1], [uTex1, vTex1], [uTex1, vTex0], [uTex0, vTex0])
    );

    // Curved dark charcoal end-gable fascia arches at v=0 and v=1
    buckets.archSteel.push(
      beamBetween(a0d.clone().add(new THREE.Vector3(0, -0.05, 0)), a1d.clone().add(new THREE.Vector3(0, -0.05, 0)), 0.12, COL.charcoalSteel, 4),
      beamBetween(b0d.clone().add(new THREE.Vector3(0, -0.05, 0)), b1d.clone().add(new THREE.Vector3(0, -0.05, 0)), 0.12, COL.charcoalSteel, 4)
    );
  }

  // Exposed dark charcoal steel longitudinal purlins/rafters hugging the underside of the vault!
  for (let p = 0; p < purlinCount; p++) {
    const u = purlinCount === 1 ? 0.5 : p / (purlinCount - 1);
    const pStart = evalArch(u, 0.01, -thick - 0.065);
    const pEnd = evalArch(u, 0.99, -thick - 0.065);
    buckets.archSteel.push(beamBetween(pStart, pEnd, 0.095, COL.charcoalSteel, 4));
  }
}

/** 7. Iconic Dark Forest-Green Double-Wave Slide (20-step S-wave extrusion, wide 1.85 m twin-chute W-section!). */
function addDoubleWaveSlide(
  buckets: MaterialBuckets,
  start: THREE.Vector3,
  end: THREE.Vector3,
  totalWidth = 1.85,
  color = COL.slideForestGreen
) {
  const steps = 20;
  // 15-point deep sculpted W-shaped twin-chute cross-section: [normalizedX (-0.5..+0.5), yOffset (m)]
  const profile: Array<[number, number]> = [
    [-0.50, 0.27],
    [-0.46, 0.31],
    [-0.41, 0.12],
    [-0.34, 0.018],
    [-0.25, 0.0],
    [-0.16, 0.024],
    [-0.08, 0.14],
    [0.0, 0.255], // bold raised smooth center divider ridge
    [0.08, 0.14],
    [0.16, 0.024],
    [0.25, 0.0],
    [0.34, 0.018],
    [0.41, 0.12],
    [0.46, 0.31],
    [0.50, 0.27],
  ];

  const dirXZ = new THREE.Vector3(end.x - start.x, 0, end.z - start.z);
  const horizLen = dirXZ.length() || 1;
  dirXZ.divideScalar(horizLen);
  // Right vector perpendicular to slide run in XZ
  const right = new THREE.Vector3(-dirXZ.z, 0, dirXZ.x);

  // Evaluate smooth longitudinal spine with prominent mid-run S-wave crest & level flared scoop exit
  const evalSpine = (t: number): THREE.Vector3 => {
    const x = start.x + (end.x - start.x) * t;
    const z = start.z + (end.z - start.z) * t;
    const baseDrop = 0.5 - 0.5 * Math.cos(Math.min(1, t * 1.07) * Math.PI);
    const waveBump = 0.165 * Math.sin(t * Math.PI * 2.25 - 0.38) * Math.sin(t * Math.PI);
    const exitLevel = t > 0.84 ? ((t - 0.84) / 0.16) * 0.045 : 0;
    const y = start.y + (end.y - start.y) * baseDrop + waveBump + exitLevel;
    return new THREE.Vector3(x, y, z);
  };

  const ringsTop: THREE.Vector3[][] = [];
  const ringsBot: THREE.Vector3[][] = [];
  const shellThick = 0.072;

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const center = evalSpine(t);
    // Bold flared twin-scoop exit feet (t > 0.80) resting cleanly onto the black rubber pad
    const exitFrac = t > 0.80 ? (t - 0.80) / 0.20 : 0;
    const flare = 1.0 + exitFrac * exitFrac * 0.17;
    const w = totalWidth * flare;
    const curbScale = t > 0.85 ? 1 - ((t - 0.85) / 0.15) * 0.30 : 1.0;

    const topRow: THREE.Vector3[] = [];
    const botRow: THREE.Vector3[] = [];
    for (const [nx, py] of profile) {
      const p = center.clone().addScaledVector(right, nx * w);
      // Slight rounded twin-foot forward curl at the very exit lip
      const chuteDip = exitFrac > 0.5 && Math.abs(Math.abs(nx) - 0.25) < 0.14 ? (exitFrac - 0.5) * 0.14 : 0;
      p.addScaledVector(dirXZ, chuteDip);
      p.y += py * curbScale;
      topRow.push(p);
      botRow.push(new THREE.Vector3(p.x, p.y - shellThick, p.z));
    }
    ringsTop.push(topRow);
    ringsBot.push(botRow);
  }

  // Build indexed smooth-normal BufferGeometry so glossy specular highlights glide seamlessly down the wave!
  const nProf = profile.length;
  const verts: number[] = [];
  const indices: number[] = [];

  // Push top surface vertices [0 .. (steps+1)*nProf - 1]
  for (let i = 0; i <= steps; i++) {
    for (let j = 0; j < nProf; j++) {
      const p = ringsTop[i][j];
      verts.push(p.x, p.y, p.z);
    }
  }
  const botOffset = (steps + 1) * nProf;
  for (let i = 0; i <= steps; i++) {
    for (let j = 0; j < nProf; j++) {
      const p = ringsBot[i][j];
      verts.push(p.x, p.y, p.z);
    }
  }

  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < nProf - 1; j++) {
      const a = i * nProf + j;
      const b = a + 1;
      const c = (i + 1) * nProf + j + 1;
      const d = (i + 1) * nProf + j;
      // Top glossy surface (upward normal)
      indices.push(a, d, c, a, c, b);
      // Underside shell (downward normal)
      const ba = botOffset + a;
      const bb = botOffset + b;
      const bc = botOffset + c;
      const bd = botOffset + d;
      indices.push(ba, bc, bd, ba, bb, bc);
    }
    // Outer side edge stitch strips
    for (const j of [0, nProf - 1]) {
      const t0 = i * nProf + j;
      const t1 = (i + 1) * nProf + j;
      const b0 = botOffset + t0;
      const b1 = botOffset + t1;
      if (j === 0) indices.push(t0, b0, b1, t0, b1, t1);
      else indices.push(t0, t1, b1, t0, b1, b0);
    }
  }
  // Exit end cap
  for (let j = 0; j < nProf - 1; j++) {
    const t0 = steps * nProf + j;
    const t1 = t0 + 1;
    const b0 = botOffset + t0;
    const b1 = botOffset + t1;
    indices.push(t0, b0, b1, t0, b1, t1);
  }

  const smoothGeo = new THREE.BufferGeometry();
  smoothGeo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  smoothGeo.setIndex(indices);
  smoothGeo.computeVertexNormals(); // smooth normals BEFORE non-indexing!
  buckets.glossySlide.push(paint(smoothGeo, color, undefined, true));

  // Subtle dark charcoal under-slide steel pedestal supports
  for (const t of [0.46, 0.84]) {
    const sp = evalSpine(t);
    const gy = sampleBaseTerrainHeight(sp.x, sp.z);
    const h = Math.max(0.1, sp.y - shellThick - gy);
    for (const side of [-0.45, 0.45]) {
      const sx = sp.x + right.x * side;
      const sz = sp.z + right.z * side;
      buckets.archSteel.push(cyl(0.045, 0.05, h, 6, COL.charcoalSteel, { tx: sx, ty: gy + h * 0.5, tz: sz }));
    }
  }
}

/** Smooth curved single-chute glossy slide (used for Main Fort cream slide & yellow toddler slide). */
function addCurvedSingleSlide(
  buckets: MaterialBuckets,
  start: THREE.Vector3,
  end: THREE.Vector3,
  width: number,
  color: number,
  lateralCurve = 0.25
) {
  const steps = 14;
  const profile: Array<[number, number]> = [
    [-0.50, 0.24],
    [-0.45, 0.26],
    [-0.38, 0.08],
    [-0.22, 0.008],
    [0.0, 0.0],
    [0.22, 0.008],
    [0.38, 0.08],
    [0.45, 0.26],
    [0.50, 0.24],
  ];

  const dirXZ = new THREE.Vector3(end.x - start.x, 0, end.z - start.z);
  const len = dirXZ.length() || 1;
  dirXZ.divideScalar(len);
  const baseRight = new THREE.Vector3(-dirXZ.z, 0, dirXZ.x);

  const evalSpine = (t: number): THREE.Vector3 => {
    const bend = Math.sin(t * Math.PI) * lateralCurve;
    const x = start.x + (end.x - start.x) * t + baseRight.x * bend;
    const z = start.z + (end.z - start.z) * t + baseRight.z * bend;
    const drop = 0.5 - 0.5 * Math.cos(Math.min(1, t * 1.08) * Math.PI);
    const y = start.y + (end.y - start.y) * drop + (t > 0.85 ? 0.04 : 0);
    return new THREE.Vector3(x, y, z);
  };

  const nProf = profile.length;
  const verts: number[] = [];
  const indices: number[] = [];
  const thick = 0.055;

  const topPts: THREE.Vector3[][] = [];
  const botPts: THREE.Vector3[][] = [];

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const c = evalSpine(t);
    const cNext = evalSpine(Math.min(1, t + 0.02));
    const cPrev = evalSpine(Math.max(0, t - 0.02));
    const tan = new THREE.Vector3(cNext.x - cPrev.x, 0, cNext.z - cPrev.z).normalize();
    const right = new THREE.Vector3(-tan.z, 0, tan.x);
    const flare = t > 0.84 ? 1 + ((t - 0.84) / 0.16) * 0.12 : 1.0;

    const tRow: THREE.Vector3[] = [];
    const bRow: THREE.Vector3[] = [];
    for (const [nx, py] of profile) {
      const p = c.clone().addScaledVector(right, nx * width * flare);
      p.y += py;
      tRow.push(p);
      bRow.push(new THREE.Vector3(p.x, p.y - thick, p.z));
    }
    topPts.push(tRow);
    botPts.push(bRow);
  }

  for (let i = 0; i <= steps; i++) {
    for (let j = 0; j < nProf; j++) {
      verts.push(topPts[i][j].x, topPts[i][j].y, topPts[i][j].z);
    }
  }
  const botOffset = (steps + 1) * nProf;
  for (let i = 0; i <= steps; i++) {
    for (let j = 0; j < nProf; j++) {
      verts.push(botPts[i][j].x, botPts[i][j].y, botPts[i][j].z);
    }
  }

  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < nProf - 1; j++) {
      const a = i * nProf + j;
      const b = a + 1;
      const c = (i + 1) * nProf + j + 1;
      const d = (i + 1) * nProf + j;
      indices.push(a, d, c, a, c, b);
      indices.push(botOffset + a, botOffset + c, botOffset + d, botOffset + a, botOffset + b, botOffset + c);
    }
    for (const j of [0, nProf - 1]) {
      const t0 = i * nProf + j;
      const t1 = (i + 1) * nProf + j;
      const b0 = botOffset + t0;
      const b1 = botOffset + t1;
      if (j === 0) indices.push(t0, b0, b1, t0, b1, t1);
      else indices.push(t0, t1, b1, t0, b1, b0);
    }
  }
  for (let j = 0; j < nProf - 1; j++) {
    // Cap start entry (`i = 0`) cleanly so zero gap peeks between slide chute & timber deck fascia
    const s0 = j;
    const s1 = j + 1;
    indices.push(s0, s1, botOffset + s1, s0, botOffset + s1, botOffset + s0);
    // Cap exit lip (`i = steps`)
    const t0 = steps * nProf + j;
    const t1 = t0 + 1;
    indices.push(t0, botOffset + t0, botOffset + t1, t0, botOffset + t1, t1);
  }

  const smoothGeo = new THREE.BufferGeometry();
  smoothGeo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  smoothGeo.setIndex(indices);
  smoothGeo.computeVertexNormals();
  buckets.glossySlide.push(paint(smoothGeo, color, undefined, true));

  // Support leg near lower third
  const sp = evalSpine(0.76);
  const gy = sampleBaseTerrainHeight(sp.x, sp.z);
  const sh = Math.max(0.1, sp.y - thick - gy);
  buckets.archSteel.push(cyl(0.04, 0.045, sh, 6, COL.charcoalSteel, { tx: sp.x, ty: gy + sh * 0.5, tz: sp.z }));
}

/**
 * 6. 4-Log-Post Tower (`way/1559432841`, deck `y = 1.50 m`) + Roof-Clamped Logs (ZERO poke-through!)
 * + Integrated Flush East Balcony + Sloped Timber Walkway + 4 Solid Timber Steps + Low Timber Deck Pad (`step_89.png`)
 * + Wide Glossy Dark Forest-Green Double-Wave Slide w/ Bright Yellow Tubular Entry Grab Bar.
 */
function addStage1LogTower(
  buckets: MaterialBuckets,
  c: Stage1TopologyCoords,
  manifest: Stage1TopologyManifest
) {
  const lt = c.logTower;
  const ring = lt.ring;
  const deckY = lt.deckY;
  const roofEavesY = lt.roofEavesY;
  const toV3 = (p: Pt3) => new THREE.Vector3(p.x, p.y, p.z);

  // 4 massive smooth 14-seg weathered round hardwood log posts STRICTLY clamped beneath roof underside!
  ring.forEach(([x, z], idx) => {
    const gy = sampleBaseTerrainHeight(x, z);
    const topY = lt.logTopY; // strictly roofUndersideY - 0.02!
    const h = Math.max(0.5, topY - gy);
    const logGeo = new THREE.CylinderGeometry(0.165, 0.175, h, 14);
    buckets.timberLog.push(makeTextured(logGeo, { tx: x, ty: gy + h * 0.5, tz: z }, 1.0, 1.8, true));
    // Clean dark steel bracket cap tucked strictly under roof eaves (ZERO poke-through!)
    buckets.archSteel.push(
      box(0.28, 0.055, 0.28, COL.charcoalSteel, { tx: x, ty: topY - 0.015, tz: z })
    );
    manifest.roofPosts.push({
      id: `log_tower_log_${idx}`,
      x,
      z,
      postTopY: topY,
      roofUnderY: lt.roofUndersideY,
    });
  });

  // Gently cambered corrugated galvanized iron roof (16-seg, eaves y=4.15, archRise=0.20) + 5 dark charcoal rafters
  addCorrugatedBarrelVaultRoof(buckets, ring, roofEavesY, lt.roofArchRise, 0.48, 5);

  // Deck slab & fascia beams (weathered timber)
  const p0 = new THREE.Vector3(ring[0][0], deckY, ring[0][1]);
  const p1 = new THREE.Vector3(ring[1][0], deckY, ring[1][1]);
  const p2 = new THREE.Vector3(ring[2][0], deckY, ring[2][1]);
  const p3 = new THREE.Vector3(ring[3][0], deckY, ring[3][1]);
  const drop = new THREE.Vector3(0, -0.18, 0);
  buckets.weatheredTimber.push(texQuadFace(p0, p1, p2, p3, [0, 0], [2.2, 0], [2.2, 2.2], [0, 2.2]));
  const corners = [p0, p1, p2, p3];
  for (let i = 0; i < 4; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % 4];
    buckets.weatheredTimber.push(texQuadFace(a, b, b.clone().add(drop), a.clone().add(drop), [0, 0], [1.5, 0], [1.5, 0.2], [0, 0.2]));
  }

  // Tower Balustrades:
  // Edge 0->1 (North): full weathered timber slats
  addWeatheredTimberSlatPanel(buckets, p0.x, deckY, p0.z, p1.x, deckY, p1.z, 0.98, false, false, "none", manifest, "log_tower_north");
  // Edge 1->2 (East): 100% OPEN flush join straight onto the integrated East Balcony! (ZERO barrier!)
  // Edge 2->3 (South/SE facing double-wave slide): short timber wings + bright yellow tubular safety grab bar!
  const sL = p2.clone().lerp(p3, 0.12);
  const sR = p2.clone().lerp(p3, 0.76);
  addWeatheredTimberSlatPanel(buckets, p2.x, deckY, p2.z, sL.x, deckY, sL.z, 0.98, false, true, "none", manifest, "log_tower_south_l");
  addWeatheredTimberSlatPanel(buckets, sR.x, deckY, sR.z, p3.x, deckY, p3.z, 0.98, true, false, "none", manifest, "log_tower_south_r");
  buckets.archSteel.push(
    beamBetween(new THREE.Vector3(sL.x, deckY + 0.96, sL.z), new THREE.Vector3(sR.x, deckY + 0.96, sR.z), 0.064, COL.slideGrabBar, 8),
    beamBetween(new THREE.Vector3(sL.x, deckY + 0.68, sL.z), new THREE.Vector3(sR.x, deckY + 0.68, sR.z), 0.050, COL.slideGrabBar, 8),
    beamBetween(new THREE.Vector3(sL.x, deckY + 0.04, sL.z), new THREE.Vector3(sL.x, deckY + 0.98, sL.z), 0.058, COL.slideGrabBar, 6),
    beamBetween(new THREE.Vector3(sR.x, deckY + 0.04, sR.z), new THREE.Vector3(sR.x, deckY + 0.98, sR.z), 0.058, COL.slideGrabBar, 6)
  );
  // Edge 3->0 (West): open center doorway matching exact vertex-shared Flush Bridge (`westDoorS`..`westDoorN`)!
  const wA = toV3(lt.westDoorS);
  const wB = toV3(lt.westDoorN);
  addWeatheredTimberSlatPanel(buckets, p3.x, deckY, p3.z, wA.x, deckY, wA.z, 0.98, false, true, "none", manifest, "log_tower_west_s");
  addWeatheredTimberSlatPanel(buckets, wB.x, deckY, wB.z, p0.x, deckY, p0.z, 0.98, true, false, "none", manifest, "log_tower_west_n");

  // ── INTEGRATED FLUSH EAST BALCONY + SLOPED WALKWAY + 4 TIMBER STEPS + LOW TIMBER DECK PAD (`step_89.png`) ──
  const bal = c.logEastBalcony;
  const st = c.logEastStairs;
  const pad = c.logLowTimberPad;

  const b0 = toV3(bal.b0);
  const b1 = toV3(bal.b1);
  const b2 = toV3(bal.b2);
  const b3 = toV3(bal.b3);
  const stTopL = toV3(st.topL);
  const stTopR = toV3(st.topR);
  const stMidL = toV3(st.midL);
  const stMidR = toV3(st.midR);
  const stBotL = toV3(st.botL);
  const stBotR = toV3(st.botR);

  // Flush East Balcony deck slab & fascia beams (bolted directly onto Log Tower p1->p2 at exact y = 1.50 m!)
  buckets.weatheredTimber.push(
    texQuadFace(b0, b1, b2, b3, [0, 0], [1.4, 0], [1.4, 2.2], [0, 2.2]),
    texQuadFace(b0, b1, b1.clone().add(drop), b0.clone().add(drop), [0, 0], [1.2, 0], [1.2, 0.2], [0, 0.2]),
    texQuadFace(b1, b2, b2.clone().add(drop), b1.clone().add(drop), [0, 0], [2.0, 0], [2.0, 0.2], [0, 0.2]),
    texQuadFace(b2, b3, b3.clone().add(drop), b2.clone().add(drop), [0, 0], [1.2, 0], [1.2, 0.2], [0, 0.2])
  );
  // Slate-blue vertical support posts under outer balcony corners & stair portal posts
  for (const pt of [b1, b2, stTopL, stTopR, stMidL, stMidR]) {
    const gy = sampleBaseTerrainHeight(pt.x, pt.z);
    const h = Math.max(0.15, pt.y - 0.16 - gy);
    buckets.archSteel.push(box(0.11, h, 0.11, COL.slateBluePost, { tx: pt.x, ty: gy + h * 0.5, tz: pt.z }));
  }

  // Balcony dense black vertical steel picket balustrades + inner stainless handrails (`step_89.png`):
  // North edge b0 -> b1 (inner side toward balcony center is "right")
  addDenseSteelPicketBalustrade(buckets, b0.x, deckY, b0.z, b1.x, deckY, b1.z, 1.02, 0.13, false, true, "right", manifest, "balcony_north");
  // East edge North of stair opening: b1 -> stTopL (inner is "right")
  addDenseSteelPicketBalustrade(buckets, b1.x, deckY, b1.z, stTopL.x, deckY, stTopL.z, 1.02, 0.13, false, true, "right", manifest, "balcony_east_n");
  // East edge South of stair opening: stTopR -> b2 (inner is "right")
  addDenseSteelPicketBalustrade(buckets, stTopR.x, deckY, stTopR.z, b2.x, deckY, b2.z, 1.02, 0.13, true, true, "right", manifest, "balcony_east_s");
  // South edge b2 -> b3 (inner is "right")
  addDenseSteelPicketBalustrade(buckets, b2.x, deckY, b2.z, b3.x, deckY, b3.z, 1.02, 0.13, false, false, "right", manifest, "balcony_south");

  // Segment A: Sloped Weathered Timber Walkway (`stTopL/R -> stMidL/R`, 2.05 m) + heavy timber stringers (`step_89.png`)
  buckets.weatheredTimber.push(
    texQuadFace(stTopL, stMidL, stMidR, stTopR, [0, 0], [1.4, 0], [1.4, 1.2], [0, 1.2])
  );
  addSlopedTexturedWall(buckets.weatheredTimber, stTopL.x, stTopL.y, stTopL.z, stMidL.x, stMidL.y, stMidL.z, -0.22, 0.0, 0.048, 0.7, 0.3);
  addSlopedTexturedWall(buckets.weatheredTimber, stTopR.x, stTopR.y, stTopR.z, stMidR.x, stMidR.y, stMidR.z, -0.22, 0.0, 0.048, 0.7, 0.3);
  addDenseSteelPicketBalustrade(buckets, stTopL.x, stTopL.y, stTopL.z, stMidL.x, stMidL.y, stMidL.z, 1.02, 0.13, false, true, "right", manifest, "east_ramp_rail_n");
  addDenseSteelPicketBalustrade(buckets, stTopR.x, stTopR.y, stTopR.z, stMidR.x, stMidR.y, stMidR.z, 1.02, 0.13, false, true, "left", manifest, "east_ramp_rail_s");

  // Segment B: 4 Solid Weathered Timber Steps (`stMidL/R -> stBotL/R`, 1.40 m) + angled side stringers + D-return handrails (`step_89.png`)
  const stepN = st.stepCount;
  for (let s = 0; s < stepN; s++) {
    const t0 = s / stepN;
    const t1 = (s + 1) / stepN;
    // Step tread sits at height descending from stMidY toward lowPadY
    const treadY = stMidL.y + (stBotL.y - stMidL.y) * ((s + 0.85) / stepN);
    const nextY = s === stepN - 1 ? stBotL.y : stMidL.y + (stBotL.y - stMidL.y) * ((s + 1.85) / stepN);
    const riserBotY = Math.min(nextY, treadY - 0.14);

    const aL = stMidL.clone().lerp(stBotL, t0);
    const aR = stMidR.clone().lerp(stBotR, t0);
    const bL = stMidL.clone().lerp(stBotL, Math.min(1, t1 + 0.03)); // subtle timber tread nosing
    const bR = stMidR.clone().lerp(stBotR, Math.min(1, t1 + 0.03));
    aL.y = treadY;
    aR.y = treadY;
    bL.y = treadY;
    bR.y = treadY;
    const tDrop = new THREE.Vector3(0, -0.055, 0);

    // Solid tread top, nosing front edge & recessed timber riser face
    buckets.weatheredTimber.push(
      texQuadFace(aL, bL, bR, aR, [0, 0], [0.35, 0], [0.35, 1.2], [0, 1.2]),
      texQuadFace(bL, bR, bR.clone().add(tDrop), bL.clone().add(tDrop), [0, 0], [1.2, 0], [1.2, 0.12], [0, 0.12]),
      texQuadFace(
        new THREE.Vector3(bL.x, treadY - 0.055, bL.z),
        new THREE.Vector3(bR.x, treadY - 0.055, bR.z),
        new THREE.Vector3(bR.x, riserBotY, bR.z),
        new THREE.Vector3(bL.x, riserBotY, bL.z),
        [0, 0], [1.2, 0], [1.2, 0.25], [0, 0.25]
      )
    );
  }
  // Angled weathered timber stair stringers running cleanly down both sides of the 4 steps
  addSlopedTexturedWall(buckets.weatheredTimber, stMidL.x, stMidL.y, stMidL.z, stBotL.x, stBotL.y, stBotL.z, -0.22, 0.02, 0.052, 0.7, 0.3);
  addSlopedTexturedWall(buckets.weatheredTimber, stMidR.x, stMidR.y, stMidR.z, stBotR.x, stBotR.y, stBotR.z, -0.22, 0.02, 0.052, 0.7, 0.3);
  // Sloped black vertical steel picket stair balustrades + stainless handrails with iconic D-return loops at bottom newel posts!
  addDenseSteelPicketBalustrade(buckets, stMidL.x, stMidL.y, stMidL.z, stBotL.x, stBotL.y, stBotL.z, 1.00, 0.13, false, true, "right", manifest, "east_steps_rail_n", "end");
  addDenseSteelPicketBalustrade(buckets, stMidR.x, stMidR.y, stMidR.z, stBotR.x, stBotR.y, stBotR.z, 1.00, 0.13, false, true, "left", manifest, "east_steps_rail_s", "end");

  // Segment C: Low Square Weathered Timber Deck Pad (`2.2 × 2.0 m`, flush at `y = gy + 0.16 m`) (`step_89.png`)
  {
    const [pNW, pNE, pSE, pSW] = pad.corners.map(toV3);
    const padDrop = new THREE.Vector3(0, -0.20, 0);
    buckets.weatheredTimber.push(
      texQuadFace(pNW, pNE, pSE, pSW, [0, 0], [1.6, 0], [1.6, 1.8], [0, 1.8]),
      texQuadFace(pNW, pNE, pNE.clone().add(padDrop), pNW.clone().add(padDrop), [0, 0], [1.4, 0], [1.4, 0.2], [0, 0.2]),
      texQuadFace(pNE, pSE, pSE.clone().add(padDrop), pNE.clone().add(padDrop), [0, 0], [1.5, 0], [1.5, 0.2], [0, 0.2]),
      texQuadFace(pSE, pSW, pSW.clone().add(padDrop), pSE.clone().add(padDrop), [0, 0], [1.4, 0], [1.4, 0.2], [0, 0.2]),
      texQuadFace(pSW, pNW, pNW.clone().add(padDrop), pSW.clone().add(padDrop), [0, 0], [1.5, 0], [1.5, 0.2], [0, 0.2])
    );
    // Short black steel picket return rail along north edge of low timber pad (`step_89.png` right edge!)
    const padNorthReturnEnd = pNW.clone().lerp(pNE, 0.46);
    addDenseSteelPicketBalustrade(
      buckets,
      pNW.x, pNW.y, pNW.z,
      padNorthReturnEnd.x, padNorthReturnEnd.y, padNorthReturnEnd.z,
      0.92, 0.135, true, true, "right", manifest, "low_pad_north_return"
    );
  }

  // Iconic Wide Twin-Chute Dark Forest-Green Double-Wave Slide centered in south entry onto black wet-pour rubber mat!
  addDoubleWaveSlide(
    buckets,
    toV3(lt.slideStart),
    toV3(lt.slideEnd),
    1.85,
    COL.slideForestGreen
  );
}

/**
 * 8. Main Arched Fort (`way/1559432840`, deck `y = 1.55 m`):
 * - Crisp bright silver-grey barrel-vault corrugated roof w/ exposed dark charcoal steel purlins/rafters (`step_159.png`)
 * - 6 roof-clamped slate-blue/charcoal steel columns (ZERO poke-through!)
 * - Dense black vertical-picket steel balustrades
 * - Internal black steel-framed stairs rising from recessed rubber pad + royal-blue crawl tunnel (`step_101.png`)
 * - Vertical sage-green rock-climbing wall w/ 14 colorful 3D holds on SE/East edge (`step_159.png`)
 * - Pale-sage cream curved slide (`#D5DCCE`) descending NE onto compact black rubber pad!
 */
function addStage1MainFort(
  buckets: MaterialBuckets,
  c: Stage1TopologyCoords,
  manifest: Stage1TopologyManifest
) {
  const mf = c.mainFort;
  const ring = mf.ring;
  const deckY = mf.deckY;
  const toV3 = (p: Pt3) => new THREE.Vector3(p.x, p.y, p.z);

  const p0 = new THREE.Vector3(ring[0][0], deckY, ring[0][1]); // NW
  const p1 = new THREE.Vector3(ring[1][0], deckY, ring[1][1]); // NE
  const p2 = new THREE.Vector3(ring[2][0], deckY, ring[2][1]); // SE
  const p3 = new THREE.Vector3(ring[3][0], deckY, ring[3][1]); // SW

  // 6 slender slate-blue/charcoal steel columns strictly clamped beneath roof underside!
  for (const col of mf.colSpecs) {
    const [x, z] = col.pt;
    const gy = sampleBaseTerrainHeight(x, z);
    const h = Math.max(0.5, col.topY - gy);
    buckets.archSteel.push(
      box(0.145, h, 0.145, COL.slateBluePost, { tx: x, ty: gy + h * 0.5, tz: z }),
      box(0.24, 0.04, 0.24, COL.blackSteel, { tx: x, ty: gy + 0.02, tz: z }),
      box(0.22, 0.05, 0.22, COL.charcoalSteel, { tx: x, ty: col.topY - 0.02, tz: z })
    );
    manifest.roofPosts.push({
      id: col.id,
      x,
      z,
      postTopY: col.topY,
      roofUnderY: col.roofUnderY,
    });
  }

  // Crisp bright silver-grey barrel-vault corrugated galvanized roof w/ exposed dark charcoal purlins (`step_159.png`!)
  addCorrugatedBarrelVaultRoof(buckets, ring, mf.roofEavesY, mf.roofArchRise, 0.62, 6);

  // Weathered timber deck & crisp weathered timber edge fascia beams + dark charcoal underside stringers
  const drop = new THREE.Vector3(0, -0.22, 0);
  buckets.weatheredTimber.push(texQuadFace(p0, p1, p2, p3, [0, 0], [3.5, 0], [3.5, 5.5], [0, 5.5]));
  const corners = [p0, p1, p2, p3];
  for (let i = 0; i < 4; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % 4];
    const edgeLen = a.distanceTo(b);
    buckets.weatheredTimber.push(
      texQuadFace(a, b, b.clone().add(drop), a.clone().add(drop), [0, 0], [edgeLen * 0.5, 0], [edgeLen * 0.5, 0.22], [0, 0.22])
    );
    buckets.archSteel.push(
      beamBetween(
        a.clone().add(new THREE.Vector3(0, -0.24, 0)),
        b.clone().add(new THREE.Vector3(0, -0.24, 0)),
        0.09,
        COL.charcoalSteel,
        4
      )
    );
  }

  // Tight dark charcoal vertical-picket steel balustrades (~13 cm spacing) around all deck edges:
  // Edge 0->1 (North): open slide portal around (-17.17, 4.59) for pale-sage cream curved slide!
  const nL = p0.clone().lerp(p1, 0.18);
  const nR = p0.clone().lerp(p1, 0.42);
  addDenseSteelPicketBalustrade(buckets, p0.x, deckY, p0.z, nL.x, deckY, nL.z, 1.04, 0.13, false, true, "none", manifest, "main_north_l");
  addDenseSteelPicketBalustrade(buckets, nR.x, deckY, nR.z, p1.x, deckY, p1.z, 1.04, 0.13, true, false, "none", manifest, "main_north_r");
  buckets.archSteel.push(
    beamBetween(new THREE.Vector3(nL.x, deckY + 0.96, nL.z), new THREE.Vector3(nR.x, deckY + 0.96, nR.z), 0.055, COL.charcoalSteel, 6)
  );

  // Edge 1->2 (East): dense steel pickets with clean portal gap right behind climbing wall width (`step_159.png`)!
  const cwA = toV3(mf.climbWallStart);
  const cwB = toV3(mf.climbWallEnd);
  const cwDir = cwB.clone().sub(cwA);
  const cwLen = cwDir.length() || 1;
  const cwUnit = cwDir.clone().divideScalar(cwLen);
  // Outward normal pointing East from p1 -> p2: (+cwUnit.z, 0, -cwUnit.x)
  const cwOut = new THREE.Vector3(cwUnit.z, 0, -cwUnit.x);
  // Pull picket balustrade endpoints 0.06 m outside the climbing wall portal so ZERO pickets/posts poke through!
  const cwRailA = cwA.clone().addScaledVector(cwUnit, -0.06);
  const cwRailB = cwB.clone().addScaledVector(cwUnit, 0.06);
  addDenseSteelPicketBalustrade(buckets, p1.x, deckY, p1.z, cwRailA.x, deckY, cwRailA.z, 1.04, 0.13, false, true, "none", manifest, "main_east_n");
  addDenseSteelPicketBalustrade(buckets, cwRailB.x, deckY, cwRailB.z, p2.x, deckY, p2.z, 1.04, 0.13, true, false, "none", manifest, "main_east_s");

  // Vertical Sage-Green Rock-Climbing Wall w/ 14 colorful 3D holds mounted cleanly proud on SE/East edge (`step_159.png`)!
  {
    const gyCW = sampleBaseTerrainHeight((cwA.x + cwB.x) * 0.5, (cwA.z + cwB.z) * 0.5);
    const wallTopH = deckY + 0.65 - gyCW;
    const cwFaceA = cwA.clone().addScaledVector(cwOut, 0.065);
    const cwFaceB = cwB.clone().addScaledVector(cwOut, 0.065);
    addSlopedSolidPrism(buckets.flatVertex, cwFaceA.x, gyCW, cwFaceA.z, cwFaceB.x, gyCW, cwFaceB.z, 0.02, wallTopH, 0.055, COL.sageWall);
    // Clean horizontal top grab bar spanning the climbing-wall portal between the balustrade end posts
    buckets.archSteel.push(
      beamBetween(
        new THREE.Vector3(cwRailA.x, deckY + 0.98, cwRailA.z),
        new THREE.Vector3(cwRailB.x, deckY + 0.98, cwRailB.z),
        0.048,
        COL.charcoalSteel,
        6
      )
    );
    // 14 chunky 3D colorful climbing holds mounted cleanly proud on the outer (+East) face of the climbing wall!
    const holdPalette = [0xf0c628, 0xe06f2c, 0xc83e32, 0x3b86d1, 0x2f6b3c, 0xf0c628, 0xe06f2c];
    for (let hIdx = 0; hIdx < 14; hIdx++) {
      const row = Math.floor(hIdx / 3);
      const col = hIdx % 3;
      const u = 0.16 + col * 0.34 + ((row % 2) * 0.10 - 0.05);
      const v = 0.16 + (row / 4.8) * 0.78;
      const hp = cwFaceA.clone().lerp(cwFaceB, Math.min(0.90, Math.max(0.10, u)));
      hp.y = gyCW + 0.18 + v * (wallTopH - 0.30);
      hp.addScaledVector(cwOut, 0.075);
      buckets.flatVertex.push(
        paint(new THREE.DodecahedronGeometry(0.072, 0), holdPalette[hIdx % holdPalette.length], {
          tx: hp.x,
          ty: hp.y,
          tz: hp.z,
          sx: 1.2,
          sy: 0.85,
          sz: 1.1,
        })
      );
    }
  }

  // Edge 2->3 (South): full dense steel pickets
  addDenseSteelPicketBalustrade(buckets, p2.x, deckY, p2.z, p3.x, deckY, p3.z, 1.04, 0.13, false, false, "none", manifest, "main_south");

  // Edge 3->0 (West): exact vertex-shared open doorway at SW boardwalk junction (`westDoorS`..`westDoorN`)!
  const wDoorA = toV3(mf.westDoorS);
  const wDoorB = toV3(mf.westDoorN);
  addDenseSteelPicketBalustrade(buckets, p3.x, deckY, p3.z, wDoorA.x, deckY, wDoorA.z, 1.04, 0.13, false, true, "none", manifest, "main_west_s");
  addDenseSteelPicketBalustrade(buckets, wDoorB.x, deckY, wDoorB.z, p0.x, deckY, p0.z, 1.04, 0.13, true, false, "none", manifest, "main_west_n");

  // ── INTERNAL BLACK STEEL-FRAMED STAIRS UNDER MAIN FORT (`step_101.png`) ──
  {
    const sBot = toV3(mf.internalStairBot);
    const sTop = toV3(mf.internalStairTop);
    const dir = sTop.clone().sub(sBot);
    const hLen = Math.hypot(dir.x, dir.z) || 1;
    const nx = -dir.z / hLen;
    const nz = dir.x / hLen;
    const halfStairW = 0.56;
    const bL = new THREE.Vector3(sBot.x - nx * halfStairW, sBot.y, sBot.z - nz * halfStairW);
    const bR = new THREE.Vector3(sBot.x + nx * halfStairW, sBot.y, sBot.z + nz * halfStairW);
    const tL = new THREE.Vector3(sTop.x - nx * halfStairW, sTop.y, sTop.z - nz * halfStairW);
    const tR = new THREE.Vector3(sTop.x + nx * halfStairW, sTop.y, sTop.z + nz * halfStairW);

    // Twin black steel stringers (exact 3D sheared prisms!)
    addSlopedSolidPrism(buckets.archSteel, bL.x, bL.y, bL.z, tL.x, tL.y, tL.z, -0.14, 0.04, 0.035, COL.blackSteel);
    addSlopedSolidPrism(buckets.archSteel, bR.x, bR.y, bR.z, tR.x, tR.y, tR.z, -0.14, 0.04, 0.035, COL.blackSteel);
    // 8 black steel-framed stair treads
    const yaw = Math.atan2(-dir.z, dir.x);
    const numSteps = 8;
    for (let k = 1; k <= numSteps; k++) {
      const f = k / (numSteps + 0.5);
      const sp = sBot.clone().lerp(sTop, f);
      buckets.archSteel.push(
        box(0.28, 0.04, halfStairW * 2, COL.charcoalSteel, { tx: sp.x, ty: sp.y, tz: sp.z, ry: yaw })
      );
    }
    // Black vertical-picket stair guardrails on both sides (exact 3D sheared prisms!)
    addDenseSteelPicketBalustrade(buckets, bL.x, bL.y, bL.z, tL.x, tL.y, tL.z, 0.88, 0.14, true, true, "none", manifest, "main_int_stair_l");
    addDenseSteelPicketBalustrade(buckets, bR.x, bR.y, bR.z, tR.x, tR.y, tR.z, 0.88, 0.14, true, true, "none", manifest, "main_int_stair_r");
  }

  // ── ROYAL-BLUE CRAWL TUNNEL TUCKED UNDER SOUTH HALF OF MAIN FORT (`step_101.png`) ──
  {
    const [tx, tz] = mf.crawlTunnelCenter;
    const gy = sampleBaseTerrainHeight(tx, tz);
    const rotY = -0.22;
    const tunY = gy + 0.48;
    // Molded royal-blue crawl cylinder
    buckets.glossySlide.push(
      cyl(0.43, 0.43, 1.48, 14, COL.crawlBlue, { tx, ty: tunY, tz, rz: Math.PI * 0.5, ry: rotY })
    );
    // Dark slate-blue rectangular end bulkheads framing the crawl tunnel (`step_101.png`)
    const cos = Math.cos(rotY);
    const sin = Math.sin(rotY);
    for (const endOff of [-0.74, 0.74]) {
      const ex = tx + endOff * cos;
      const ez = tz - endOff * sin;
      buckets.archSteel.push(
        box(0.08, 0.96, 1.06, COL.crawlFrameBlue, { tx: ex, ty: gy + 0.48, tz: ez, ry: rotY }),
        cyl(0.36, 0.36, 0.11, 12, 0x162230, { tx: ex, ty: tunY, tz: ez, rz: Math.PI * 0.5, ry: rotY })
      );
    }
  }

  // Pale-Sage Cream Curved Slide (`#D5DCCE`) descending NE onto compact black rubber pad (`step_159.png`)!
  addCurvedSingleSlide(
    buckets,
    toV3(mf.creamSlideStart),
    toV3(mf.creamSlideEnd),
    0.86,
    COL.slideCream,
    -0.35
  );
}

/** NW Hipped Corrugated BBQ Pavilion (`way/1559432844`) w/ internal vertical timber-slat screen & attached left pergola (`step_16_shot_1.png`). */
function addStage1NwCorrugatedShelter(
  buckets: MaterialBuckets,
  c: Stage1TopologyCoords,
  manifest: Stage1TopologyManifest
) {
  const nw = c.nwShelter;
  const ring = nw.ring;
  const [cx, cz] = nw.center;
  const baseG = nw.baseG;
  const roofY = nw.roofY;

  // 4 square timber posts in galvanized steel shoes STRICTLY clamped beneath hipped roof!
  ring.forEach(([x, z], idx) => {
    const gy = sampleBaseTerrainHeight(x, z);
    const h = Math.max(0.5, nw.postTopY - gy);
    buckets.flatVertex.push(
      box(0.20, h, 0.20, COL.cedarDeckB, { tx: x, ty: gy + h * 0.5, tz: z }),
      box(0.25, 0.24, 0.25, COL.galvSteel, { tx: x, ty: gy + 0.12, tz: z })
    );
    manifest.roofPosts.push({
      id: `nw_shelter_post_${idx}`,
      x,
      z,
      postTopY: nw.postTopY,
      roofUnderY: nw.roofUnderY,
    });
  });

  // Concrete slab floor + two grounded picnic tables w/ dark charcoal steel A-frame/H-frame legs & crossbars!
  const floorY = nw.floorY;
  const centerF = new THREE.Vector3(cx, floorY, cz);
  for (let i = 0; i < 4; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % 4];
    buckets.flatVertex.push(
      triFace(centerF, new THREE.Vector3(a[0], floorY, a[1]), new THREE.Vector3(b[0], floorY, b[1]), 0xc5c4bc)
    );
  }
  for (const pt of nw.picnicTables) {
    const tx = pt.x;
    const tz = pt.z;
    const ry = pt.rotY;
    const cos = Math.cos(ry);
    const sin = Math.sin(ry);
    const pLoc = (lx: number, ly: number, lz: number) =>
      new THREE.Vector3(tx + lx * cos + lz * sin, baseG + ly, tz - lx * sin + lz * cos);

    const benchA = pLoc(0, 0.45, 0.65);
    const benchB = pLoc(0, 0.45, -0.65);
    // Timber tabletop + twin bench planks
    buckets.flatVertex.push(
      box(2.0, 0.09, 0.85, COL.cedarDeckA, { tx, ty: baseG + 0.78, tz, ry }),
      box(2.0, 0.07, 0.28, COL.cedarDeckA, { tx: benchA.x, ty: benchA.y, tz: benchA.z, ry }),
      box(2.0, 0.07, 0.28, COL.cedarDeckA, { tx: benchB.x, ty: benchB.y, tz: benchB.z, ry })
    );
    // Dark charcoal steel A-frame / H-frame legs + crossbars reaching firmly into the concrete floor slab (`baseG + 0.05`)!
    const legBotOff = pt.legBottomY - baseG;
    for (const lx of [-0.72, 0.72]) {
      const footN = pLoc(lx, legBotOff, -0.66);
      const footS = pLoc(lx, legBotOff, 0.66);
      buckets.archSteel.push(
        // Slanted A-frame legs from tabletop underside down into slab
        beamBetween(pLoc(lx, 0.74, -0.32), footN, 0.056, COL.charcoalSteel, 6),
        beamBetween(pLoc(lx, 0.74, 0.32), footS, 0.056, COL.charcoalSteel, 6),
        // Horizontal H-frame crossbar supporting both benches & tying A-frame together
        beamBetween(pLoc(lx, 0.415, -0.76), pLoc(lx, 0.415, 0.76), 0.054, COL.charcoalSteel, 6),
        // Vertical outer bench support legs grounded into concrete slab
        beamBetween(pLoc(lx, 0.415, -0.66), footN, 0.048, COL.charcoalSteel, 6),
        beamBetween(pLoc(lx, 0.415, 0.66), footS, 0.048, COL.charcoalSteel, 6),
        // Tabletop under-apron bar
        beamBetween(pLoc(lx, 0.73, -0.38), pLoc(lx, 0.73, 0.38), 0.048, COL.charcoalSteel, 6),
        // Slab anchor base plates seated flush on concrete floor (`floorY`)
        box(0.12, 0.025, 0.14, COL.blackSteel, { tx: footN.x, ty: floorY + 0.01, tz: footN.z, ry }),
        box(0.12, 0.025, 0.14, COL.blackSteel, { tx: footS.x, ty: floorY + 0.01, tz: footS.z, ry })
      );
    }
    // Longitudinal steel stretcher tying both A-frame end assemblies together
    buckets.archSteel.push(
      beamBetween(pLoc(-0.72, 0.415, 0), pLoc(0.72, 0.415, 0), 0.048, COL.charcoalSteel, 6)
    );
    manifest.picnicTables.push({
      id: pt.id,
      x: pt.x,
      z: pt.z,
      floorY: pt.floorY,
      legCount: pt.legCount,
      legBottomY: pt.legBottomY,
    });
  }

  // Internal vertical timber-slat screen enclosure along NW rear & NE side bays (`step_16_shot_1.png`)
  addSlopedTexturedWall(
    buckets.weatheredTimber,
    ring[0][0], baseG + 0.08, ring[0][1],
    ring[3][0], baseG + 0.08, ring[3][1],
    0.0, 1.95, 0.04, 1.25, 1.2
  );
  addSlopedTexturedWall(
    buckets.weatheredTimber,
    ring[0][0], baseG + 0.08, ring[0][1],
    ring[1][0], baseG + 0.08, ring[1][1],
    0.0, 1.95, 0.04, 1.25, 1.2
  );

  // Attached left flat steel-framed pergola projecting west from ring[3] -> ring[0] (`step_16_shot_1.png`)
  {
    const eDx = ring[3][0] - ring[2][0];
    const eDz = ring[3][1] - ring[2][1];
    const eLen = Math.hypot(eDx, eDz) || 1;
    const ux = eDx / eLen;
    const uz = eDz / eLen;
    const pergDepth = 3.2;
    const pergY = baseG + 2.75;
    const pA = new THREE.Vector3(ring[0][0], pergY, ring[0][1]);
    const pB = new THREE.Vector3(ring[3][0], pergY, ring[3][1]);
    const pC = new THREE.Vector3(ring[3][0] + ux * pergDepth, pergY, ring[3][1] + uz * pergDepth);
    const pD = new THREE.Vector3(ring[0][0] + ux * pergDepth, pergY, ring[0][1] + uz * pergDepth);
    // Outer charcoal steel pergola frame + 2 support columns + 7 slatted rafters
    buckets.archSteel.push(
      beamBetween(pA, pD, 0.13, COL.charcoalSteel, 4),
      beamBetween(pB, pC, 0.13, COL.charcoalSteel, 4),
      beamBetween(pD, pC, 0.13, COL.charcoalSteel, 4)
    );
    for (const pt of [pC, pD]) {
      const gy = sampleBaseTerrainHeight(pt.x, pt.z);
      const h = pergY - gy;
      buckets.archSteel.push(box(0.14, h, 0.14, COL.charcoalSteel, { tx: pt.x, ty: gy + h * 0.5, tz: pt.z }));
    }
    for (let r = 1; r <= 7; r++) {
      const t = r / 8;
      buckets.weatheredTimber.push(
        texBeamBetween(pA.clone().lerp(pB, t), pD.clone().lerp(pC, t), 0.08, 0.12, 0.6, 0.3)
      );
    }
  }

  // Hipped corrugated galvanized iron roof (`corrugatedRoofMat`) + dark fascia eaves!
  const eaves = ring.map(([x, z]) => {
    const vx = x - cx;
    const vz = z - cz;
    const l = Math.hypot(vx, vz) || 1;
    return new THREE.Vector3(x + (vx / l) * 0.6, roofY, z + (vz / l) * 0.6);
  });
  const apex = new THREE.Vector3(cx, roofY + 1.48, cz);
  for (let i = 0; i < 4; i++) {
    const a = eaves[i];
    const b = eaves[(i + 1) % 4];
    const edgeLen = a.distanceTo(b);
    buckets.corrugatedRoof.push(texTriFace(apex, a, b, [0, edgeLen * 0.32], [1.4, 0], [1.4, edgeLen * 0.65]));
    buckets.archSteel.push(beamBetween(a, b, 0.14, COL.charcoalSteel, 4));
  }
}

/** 9. 3 Vibrant Lime-Green Interactive Sensory Panels facing NNW into the courtyard! */
function addStage1SensoryPanels(buckets: MaterialBuckets) {
  // Positioned along (-20.2, 6.0) -> (-17.8, 3.3) so all 3 panels face clearly toward the courtyard & photo vista,
  // with panel 0 next to the hinged gate at (-17.8, 3.3), panel 1 in the center, and panel 2 on the right foreground!
  const pLeft = new THREE.Vector3(-17.8, 0, 3.3); // far/left end next to gate
  const pRight = new THREE.Vector3(-20.2, 0, 6.0); // near/right end next to Main Fort rail
  const dir = pRight.clone().sub(pLeft);
  const totalLen = dir.length(); // ~3.61 m = 3 panels * 1.12 m + 4 posts * 0.08 m
  const uDir = dir.clone().normalize();
  // Normal facing courtyard (WNW/NNW toward camera)
  const normal = new THREE.Vector3(-uDir.z, 0, uDir.x); // uDir = (-0.665, 0, +0.747) -> normal = (-0.747, 0, -0.665)
  const yaw = Math.atan2(-uDir.z, uDir.x);

  const panelH = 1.15;
  const kickH = 0.14;
  const panelCount = 3;

  // Low weathered timber kickboard underneath all 3 panels
  {
    const mid = pLeft.clone().add(pRight).multiplyScalar(0.5);
    const gy = sampleBaseTerrainHeight(mid.x, mid.z);
    buckets.weatheredTimber.push(
      texBox(totalLen + 0.1, kickH, 0.11, { tx: mid.x, ty: gy + kickH * 0.5, tz: mid.z, ry: yaw }, 3.0, 0.3)
    );
  }

  // 4 dark charcoal square steel posts with caps
  for (let i = 0; i <= panelCount; i++) {
    const t = i / panelCount;
    const pt = pLeft.clone().lerp(pRight, t);
    const gy = sampleBaseTerrainHeight(pt.x, pt.z);
    const postH = kickH + panelH + 0.06;
    buckets.archSteel.push(
      box(0.085, postH, 0.085, COL.charcoalSteel, { tx: pt.x, ty: gy + postH * 0.5, tz: pt.z, ry: yaw }),
      box(0.11, 0.025, 0.11, COL.blackSteel, { tx: pt.x, ty: gy + postH + 0.012, tz: pt.z, ry: yaw })
    );
  }

  // 3 Lime-Green Textured Sensory Panels (each mapping exact 1/3rd UV slice!)
  const panelGap = 0.045;
  const panelThick = 0.035;
  for (let i = 0; i < panelCount; i++) {
    const t0 = i / panelCount;
    const t1 = (i + 1) / panelCount;
    const aBase = pLeft.clone().lerp(pRight, t0).addScaledVector(uDir, panelGap);
    const bBase = pLeft.clone().lerp(pRight, t1).addScaledVector(uDir, -panelGap);
    const gyA = sampleBaseTerrainHeight(aBase.x, aBase.z);
    const gyB = sampleBaseTerrainHeight(bBase.x, bBase.z);

    // Front face (facing normal toward courtyard / camera)
    const fOff = normal.clone().multiplyScalar(panelThick * 0.5);
    const bOff = normal.clone().multiplyScalar(-panelThick * 0.5);

    const fBL = new THREE.Vector3(aBase.x, gyA + kickH, aBase.z).add(fOff);
    const fBR = new THREE.Vector3(bBase.x, gyB + kickH, bBase.z).add(fOff);
    const fTR = new THREE.Vector3(bBase.x, gyB + kickH + panelH, bBase.z).add(fOff);
    const fTL = new THREE.Vector3(aBase.x, gyA + kickH + panelH, aBase.z).add(fOff);

    const u0 = i / 3;
    const u1 = (i + 1) / 3;
    buckets.sensoryPanels.push(
      texQuadFace(fBL, fBR, fTR, fTL, [u0, 0], [u1, 0], [u1, 1], [u0, 1])
    );

    // Solid lime-green back face & top edge
    const bBL = new THREE.Vector3(aBase.x, gyA + kickH, aBase.z).add(bOff);
    const bBR = new THREE.Vector3(bBase.x, gyB + kickH, bBase.z).add(bOff);
    const bTR = new THREE.Vector3(bBase.x, gyB + kickH + panelH, bBase.z).add(bOff);
    const bTL = new THREE.Vector3(aBase.x, gyA + kickH + panelH, aBase.z).add(bOff);
    buckets.flatVertex.push(
      quadFace(bBR, bBL, bTL, bTR, COL.limePanelBack),
      quadFace(fTL, fTR, bTR, bTL, COL.limePanelBack)
    );

    // Center panel (i === 1): Real 3D raised tan wooden labyrinth wheel disc + 2 chrome horizontal bars!
    if (i === 1) {
      const midBase = aBase.clone().add(bBase).multiplyScalar(0.5);
      const gyMid = sampleBaseTerrainHeight(midBase.x, midBase.z);
      const wheelCenter = new THREE.Vector3(midBase.x, gyMid + kickH + panelH * 0.605, midBase.z)
        .addScaledVector(normal, panelThick * 0.5 + 0.032);

      // Align cylinder axis along `normal`
      const qFace = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
      const discGeo = new THREE.CylinderGeometry(0.30, 0.31, 0.06, 20);
      discGeo.applyQuaternion(qFace);
      discGeo.translate(wheelCenter.x, wheelCenter.y, wheelCenter.z);
      buckets.flatVertex.push(paint(discGeo, COL.labyrinthWood));

      // Concentric dark labyrinth track rings + center hub knob
      for (const rad of [0.22, 0.13, 0.05]) {
        const ringGeo = new THREE.CylinderGeometry(rad, rad, 0.068, 16);
        ringGeo.applyQuaternion(qFace);
        ringGeo.translate(wheelCenter.x, wheelCenter.y, wheelCenter.z);
        buckets.flatVertex.push(paint(ringGeo, rad === 0.05 ? COL.charcoalSteel : COL.labyrinthGroove));
      }

      // 2 shiny chrome horizontal slider bars below the wooden wheel
      for (const barYOff of [0.24, 0.15]) {
        const barCenter = new THREE.Vector3(midBase.x, gyMid + kickH + barYOff, midBase.z)
          .addScaledVector(normal, panelThick * 0.5 + 0.05);
        const barL = barCenter.clone().addScaledVector(uDir, -0.32);
        const barR = barCenter.clone().addScaledVector(uDir, 0.32);
        buckets.archSteel.push(
          beamBetween(barL, barR, 0.038, COL.stainlessSteel, 8),
          beamBetween(barL.clone().addScaledVector(normal, -0.05), barL, 0.025, COL.charcoalSteel, 5),
          beamBetween(barR.clone().addScaledVector(normal, -0.05), barR, 0.025, COL.charcoalSteel, 5)
        );
      }
    }
  }
}

/** 10. Red-and-Black Woven Rope Hammock on Royal-Purple Posts w/ Teal Domed Caps (`>= 1.0 m` clear of mosaic tile path!). */
function addStage1RopeHammock(buckets: MaterialBuckets, c: Stage1TopologyCoords) {
  const [x1, z1] = c.props.hammockP1;
  const [x2, z2] = c.props.hammockP2;
  const p1 = new THREE.Vector3(x1, sampleBaseTerrainHeight(x1, z1), z1);
  const p2 = new THREE.Vector3(x2, sampleBaseTerrainHeight(x2, z2), z2);
  const postH = 1.36;

  // Two royal-purple cylindrical steel posts (#4E3E91, r=0.075, h=1.36) + teal domed ball caps (#179982)
  for (const pt of [p1, p2]) {
    buckets.archSteel.push(
      cyl(0.075, 0.078, postH, 12, COL.purplePost, { tx: pt.x, ty: pt.y + postH * 0.5, tz: pt.z }),
      cyl(0.086, 0.086, 0.04, 12, COL.tealCap, { tx: pt.x, ty: pt.y + postH + 0.015, tz: pt.z }),
      paint(new THREE.SphereGeometry(0.082, 10, 8), COL.tealCap, { tx: pt.x, ty: pt.y + postH + 0.045, tz: pt.z })
    );
  }

  // Direction along hammock & perpendicular width axis
  const axis = new THREE.Vector3(p2.x - p1.x, 0, p2.z - p1.z);
  const span = axis.length(); // ~2.53 m
  const uAxis = axis.clone().normalize();
  const wAxis = new THREE.Vector3(-uAxis.z, 0, uAxis.x);

  const mid = p1.clone().add(p2).multiplyScalar(0.5);
  const netLen = 1.92;
  const netW = 1.04;
  const endY = mid.y + 0.88;
  const sag = 0.17;

  // Woven net corner points (no thick black spreader bar; hooked directly via short dark-silver chains!)
  const e1 = mid.clone().addScaledVector(uAxis, -netLen * 0.5);
  const e2 = mid.clone().addScaledVector(uAxis, netLen * 0.5);
  e1.y = endY;
  e2.y = endY;
  const e1L = e1.clone().addScaledVector(wAxis, -netW * 0.5);
  const e1R = e1.clone().addScaledVector(wAxis, netW * 0.5);
  const e2L = e2.clone().addScaledVector(wAxis, -netW * 0.5);
  const e2R = e2.clone().addScaledVector(wAxis, netW * 0.5);

  // Short dark-silver suspension chains hooked near top of purple posts (y ≈ 1.15 m) straight to woven net corners
  const darkSilverChain = 0x767f87;
  const hook1 = new THREE.Vector3(p1.x, p1.y + 1.15, p1.z);
  const hook2 = new THREE.Vector3(p2.x, p2.y + 1.15, p2.z);
  buckets.cables.push(
    beamBetween(hook1, e1L, 0.016, darkSilverChain, 5),
    beamBetween(hook1, e1R, 0.016, darkSilverChain, 5),
    beamBetween(hook2, e2L, 0.016, darkSilverChain, 5),
    beamBetween(hook2, e2R, 0.016, darkSilverChain, 5)
  );

  // Taut 8x6 slightly-sagging catenary mesh with `ropeHammockMat`!
  const segU = 8;
  const segV = 6;
  const grid: THREE.Vector3[][] = [];
  for (let iu = 0; iu <= segU; iu++) {
    const u = iu / segU;
    const row: THREE.Vector3[] = [];
    const sagU = 4 * u * (1 - u);
    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV;
      const sagV = 4 * v * (1 - v);
      const pos = mid
        .clone()
        .addScaledVector(uAxis, (u - 0.5) * netLen)
        .addScaledVector(wAxis, (v - 0.5) * netW);
      pos.y = endY - sag * (0.78 * sagU + 0.22 * sagU * sagV);
      row.push(pos);
    }
    grid.push(row);
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  for (let iu = 0; iu < segU; iu++) {
    for (let iv = 0; iv < segV; iv++) {
      const a = grid[iu][iv];
      const b = grid[iu + 1][iv];
      const c = grid[iu + 1][iv + 1];
      const d = grid[iu][iv + 1];
      const u0 = (iu / segU) * 2.2;
      const u1 = ((iu + 1) / segU) * 2.2;
      const v0 = (iv / segV) * 1.1;
      const v1 = ((iv + 1) / segV) * 1.1;
      positions.push(
        a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z,
        a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z
      );
      uvs.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
    }
  }
  const netGeo = new THREE.BufferGeometry();
  netGeo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  netGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  netGeo.computeVertexNormals();
  buckets.ropeHammock.push(netGeo);

  // Subtle unused variable guard
  void span;
}

/** 11. Curved Black Chain-Link Fence & Hinged Gate enclosing the turquoise softfall zone. */
function addStage1ChainLinkFenceAndGate(buckets: MaterialBuckets) {
  const fenceH = 1.12;

  const addChainLinkSpan = (aPt: Pt2, bPt: Pt2, isGate = false, includeStartPost = true) => {
    const ga = sampleBaseTerrainHeight(aPt[0], aPt[1]);
    const gb = sampleBaseTerrainHeight(bPt[0], bPt[1]);
    const a0 = new THREE.Vector3(aPt[0], ga + 0.05, aPt[1]);
    const b0 = new THREE.Vector3(bPt[0], gb + 0.05, bPt[1]);
    const a1 = new THREE.Vector3(aPt[0], ga + fenceH, aPt[1]);
    const b1 = new THREE.Vector3(bPt[0], gb + fenceH, bPt[1]);
    const len = Math.hypot(bPt[0] - aPt[0], bPt[1] - aPt[1]);
    if (len < 0.15) return;

    // Tubular black steel posts & top/bottom rails
    if (includeStartPost) {
      buckets.archSteel.push(
        cyl(0.032, 0.032, fenceH + 0.06, 6, COL.blackSteel, { tx: aPt[0], ty: ga + (fenceH + 0.06) * 0.5, tz: aPt[1] })
      );
    }
    buckets.archSteel.push(
      cyl(0.032, 0.032, fenceH + 0.06, 6, COL.blackSteel, { tx: bPt[0], ty: gb + (fenceH + 0.06) * 0.5, tz: bPt[1] }),
      beamBetween(a1, b1, isGate ? 0.045 : 0.038, COL.blackSteel, 6),
      beamBetween(a0, b0, isGate ? 0.042 : 0.034, COL.blackSteel, 6)
    );
    if (isGate) {
      // Gate side stiles & latch box
      buckets.archSteel.push(
        beamBetween(a0, a1, 0.042, COL.blackSteel, 6),
        beamBetween(b0, b1, 0.042, COL.blackSteel, 6),
        box(0.08, 0.14, 0.08, COL.charcoalSteel, { tx: bPt[0], ty: gb + fenceH * 0.82, tz: bPt[1] })
      );
    }

    // Single-quad alpha-cutout diamond wire mesh panel (`chainLinkMat`)
    const uScale = len * 1.15;
    const vScale = fenceH * 1.15;
    buckets.chainLink.push(texQuadFace(a0, b0, b1, a1, [0, 0], [uScale, 0], [uScale, vScale], [0, vScale]));
  };

  // Hinged gate beside mosaic path & sensory panels: (-17.8, 3.3) -> (-16.9, 2.4)
  addChainLinkSpan([-17.8, 3.3], [-16.9, 2.4], true, true);

  // Graceful curved chain-link fence arc enclosing the turquoise zone
  const frontArc: Pt2[] = [
    [-16.9, 2.4],
    [-14.3, 0.7],
    [-12.2, 0.6],
    [-9.5, 0.9],
    [-7.0, 2.4],
    [-5.2, 5.5],
    [-3.0, 8.8],
    [1.5, 9.7],
    [6.8, 8.8],
    [10.6, 5.4],
    [11.3, 0.2],
    [9.4, -4.6],
    [4.4, -6.3],
    [-1.2, -5.8],
  ];
  for (let i = 0; i < frontArc.length - 1; i++) {
    addChainLinkSpan(frontArc[i], frontArc[i + 1], false, i === 0 ? false : false);
  }
}

/** 12. Smooth 10×10 Hyperbolic-Paraboloid Emerald & Cerulean Shade Sails on Tall WHITE Masts! */
function addStage1HyparShadeSails(buckets: MaterialBuckets) {
  const addHyparSail = (
    p00: THREE.Vector3,
    p10: THREE.Vector3,
    p11: THREE.Vector3,
    p01: THREE.Vector3,
    colorHex: number
  ) => {
    const segs = 10;
    const center = p00.clone().add(p10).add(p11).add(p01).multiplyScalar(0.25);
    const grid: THREE.Vector3[][] = [];

    for (let iu = 0; iu <= segs; iu++) {
      const u = iu / segs;
      const row: THREE.Vector3[] = [];
      for (let iv = 0; iv <= segs; iv++) {
        const v = iv / segs;
        // Bilinear hyperbolic paraboloid patch
        const top = p00.clone().lerp(p10, u);
        const bot = p01.clone().lerp(p11, u);
        const pt = top.lerp(bot, v);
        // Parabolic concave edge pull inward toward center along all 4 edges!
        const edgePullU = 4 * u * (1 - u);
        const edgePullV = 4 * v * (1 - v);
        const boundaryWeight = Math.max((1 - edgePullV) * edgePullU, (1 - edgePullU) * edgePullV);
        pt.lerp(center, boundaryWeight * 0.14);
        // Subtle taut upward/downward tension curve in middle
        pt.y -= 0.08 * edgePullU * edgePullV;
        row.push(pt);
      }
      grid.push(row);
    }

    const positions: number[] = [];
    const uvs: number[] = [];
    const colors: number[] = [];
    const col = new THREE.Color(colorHex);

    const pushVert = (p: THREE.Vector3, u: number, v: number) => {
      positions.push(p.x, p.y, p.z);
      uvs.push(u, v);
      colors.push(col.r, col.g, col.b);
    };

    for (let iu = 0; iu < segs; iu++) {
      for (let iv = 0; iv < segs; iv++) {
        const a = grid[iu][iv];
        const b = grid[iu + 1][iv];
        const c = grid[iu + 1][iv + 1];
        const d = grid[iu][iv + 1];
        const u0 = iu / segs;
        const u1 = (iu + 1) / segs;
        const v0 = iv / segs;
        const v1 = (iv + 1) / segs;
        pushVert(a, u0, v0);
        pushVert(b, u1, v0);
        pushVert(c, u1, v1);
        pushVert(a, u0, v0);
        pushVert(c, u1, v1);
        pushVert(d, u0, v1);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    buckets.shadeSail.push(geo);
  };

  // Sail 1: Vivid Emerald Green (#38C760) — west/left over turquoise zone (hypar corner twist!)
  const g00 = new THREE.Vector3(-6.2, 4.75, -4.6);
  const g10 = new THREE.Vector3(1.6, 4.10, -5.8);
  const g11 = new THREE.Vector3(0.6, 4.80, 2.2);
  const g01 = new THREE.Vector3(-6.6, 3.85, 1.4);
  addHyparSail(g00, g10, g11, g01, COL.sailEmerald);

  // Sail 2: Cerulean Ocean Blue (#1F8AC0) — overlapping higher to the east!
  const b00 = new THREE.Vector3(-0.3, 4.55, -5.4);
  const b10 = new THREE.Vector3(8.4, 4.95, -2.0);
  const b11 = new THREE.Vector3(8.2, 4.05, 4.4);
  const b01 = new THREE.Vector3(-0.6, 5.05, 2.4);
  addHyparSail(b00, b10, b11, b01, COL.sailCerulean);

  // Sail 3: SE Lime-Green (#42C264) — south-east over benches!
  const l00 = new THREE.Vector3(-0.8, 4.35, 2.5);
  const l10 = new THREE.Vector3(8.0, 4.55, 4.6);
  const l11 = new THREE.Vector3(4.8, 3.90, 9.6);
  const l01 = new THREE.Vector3(-2.4, 4.65, 8.8);
  addHyparSail(l00, l10, l11, l01, COL.sailLime);

  // Tall slightly-angled WHITE cylindrical steel masts (#ECEFF2, Ø 0.17 m, height 4.6–5.1 m) w/ collar footings!
  const sailCenter = new THREE.Vector3(1.2, 0, 1.6);
  const masts: Array<{ top: THREE.Vector3; hExtra: number; extraCorners?: THREE.Vector3[] }> = [
    { top: g00, hExtra: 0.25 },
    { top: g10, hExtra: 0.55, extraCorners: [b00] },
    { top: g01, hExtra: 0.75 },
    { top: b10, hExtra: 0.20 },
    { top: b11, hExtra: 0.60, extraCorners: [l10] },
    { top: b01, hExtra: 0.15, extraCorners: [g11, l00] },
    { top: l11, hExtra: 0.70 },
    { top: l01, hExtra: 0.25 },
  ];

  for (const m of masts) {
    const gy = sampleBaseTerrainHeight(m.top.x, m.top.z);
    // Slight architectural outward lean (~0.24 m at top) away from sail centroid
    const out = new THREE.Vector3(m.top.x - sailCenter.x, 0, m.top.z - sailCenter.z).normalize();
    const basePt = new THREE.Vector3(m.top.x - out.x * 0.22, gy, m.top.z - out.z * 0.22);
    const mastTop = new THREE.Vector3(m.top.x + out.x * 0.06, Math.max(gy + 4.6, m.top.y + m.hExtra), m.top.z + out.z * 0.06);
    const anchorPt = basePt.clone().lerp(mastTop, 0.975);
    buckets.archSteel.push(
      beamBetween(basePt, mastTop, 0.17, COL.whiteMast, 10),
      cyl(0.14, 0.16, 0.14, 10, COL.galvSteel, { tx: basePt.x, ty: gy + 0.07, tz: basePt.z }),
      // Galvanized tension-cable anchor collar cleanly seated ON the white mast
      cyl(0.115, 0.115, 0.07, 10, COL.galvSteel, { tx: anchorPt.x, ty: anchorPt.y, tz: anchorPt.z })
    );
    // Clean stainless tension cable connecting each sail corner directly to the anchor collar ON its white mast (ZERO protrusion!)
    buckets.cables.push(beamBetween(m.top, anchorPt, 0.028, COL.stainlessSteel, 4));
    for (const extra of m.extraCorners ?? []) {
      const tMast = Math.min(0.96, Math.max(0.75, (extra.y - gy) / Math.max(0.5, mastTop.y - gy)));
      const extraAnchor = basePt.clone().lerp(mastTop, tMast);
      buckets.archSteel.push(
        cyl(0.112, 0.112, 0.06, 10, COL.galvSteel, { tx: extraAnchor.x, ty: extraAnchor.y, tz: extraAnchor.z })
      );
      buckets.cables.push(beamBetween(extra, extraAnchor, 0.026, COL.stainlessSteel, 4));
    }
  }
}

/** 13. Central Sapling in Black Wire Tree Guard (`>= 0.55 m` clear of mosaic tile path, bare trunk inside 1.50 m cage). */
function addStage1CentralSapling(buckets: MaterialBuckets, c: Stage1TopologyCoords) {
  const spec = c.props.centralSaplingSpec;
  const x = spec.x;
  const z = spec.z;
  const gy = spec.baseG;

  // Dark mulch ring
  buckets.flatVertex.push(cyl(0.50, 0.54, 0.05, 12, COL.mulchDark, { tx: x, ty: gy + 0.038, tz: z }));

  // 1.50 m tall x 0.78 m Ø open wire cylinder with `treeGuardMat` (top strictly at `gy + 1.50 m`)
  const guardGeo = new THREE.CylinderGeometry(0.39, 0.39, spec.cageHeight, 16, 1, true);
  buckets.treeGuard.push(makeTextured(guardGeo, { tx: x, ty: gy + spec.cageHeight * 0.5, tz: z }, 3.2, 1.5, true));

  // 3 thin black vertical stakes supporting wire tree guard
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    const sx = x + Math.cos(a) * 0.40;
    const sz = z + Math.sin(a) * 0.40;
    buckets.archSteel.push(cyl(0.018, 0.02, spec.cageHeight + 0.04, 6, COL.blackSteel, { tx: sx, ty: gy + (spec.cageHeight + 0.04) * 0.5, tz: sz }));
  }

  // Slender young gum sapling: BARE trunk inside 1.50 m wire cage; ALL branching twigs & airy leaf sprigs start >= 1.66 m!
  const trunkMid = new THREE.Vector3(x + 0.02, gy + 1.66, z - 0.01);
  const trunkTop = new THREE.Vector3(x - 0.02, gy + 2.70, z + 0.02);
  buckets.flatVertex.push(
    beamBetween(new THREE.Vector3(x, gy, z), trunkMid, 0.048, 0x867560, 6),
    beamBetween(trunkMid, trunkTop, 0.026, 0x867560, 5),
    // Delicate slender branching eucalyptus twigs strictly above 1.66 m!
    beamBetween(new THREE.Vector3(x + 0.02, gy + 1.66, z), new THREE.Vector3(x + 0.28, gy + 1.94, z + 0.18), 0.016, 0x867560, 4),
    beamBetween(new THREE.Vector3(x + 0.01, gy + 1.78, z - 0.01), new THREE.Vector3(x - 0.30, gy + 2.08, z - 0.18), 0.016, 0x867560, 4),
    beamBetween(new THREE.Vector3(x + 0.01, gy + 1.96, z), new THREE.Vector3(x + 0.26, gy + 2.26, z - 0.20), 0.015, 0x867560, 4),
    beamBetween(new THREE.Vector3(x, gy + 2.16, z + 0.01), new THREE.Vector3(x - 0.24, gy + 2.46, z + 0.20), 0.014, 0x867560, 4)
  );
  // Airy layered olive-green eucalyptus leaf sprigs spanning 1.66 .. 2.75 m cleanly above the 1.50 m cage rim!
  for (const sp of spec.sprigs) {
    buckets.flatVertex.push(
      paint(new THREE.IcosahedronGeometry(sp.rad, 1), sp.tone === "A" ? COL.saplingLeafA : COL.saplingLeafB, {
        tx: x + sp.ox,
        ty: gy + sp.oy,
        tz: z + sp.oz,
        ry: sp.rotY * 5.0,
        sx: 1.24,
        sy: sp.sy,
        sz: 1.08,
      })
    );
  }
}

/** 14. Rich Burgundy/Purple-Leaf Ornamental Plum Tree at (-10.4, -9.1) cleanly clear of east stair rail (`>= 0.6 m`). */
function addStage1PurplePlumTree(buckets: MaterialBuckets, c: Stage1TopologyCoords) {
  const spec = c.props.purplePlumSpec;
  const x = spec.x;
  const z = spec.z;
  const gy = spec.baseG;

  // Dark bark trunk splitting into 3 limbs
  const fork = new THREE.Vector3(x, gy + 1.55, z);
  buckets.flatVertex.push(
    cyl(0.14, 0.19, 1.65, 8, 0x4a3530, { tx: x, ty: gy + 0.82, tz: z }),
    beamBetween(fork, new THREE.Vector3(x - 0.58, gy + 2.65, z + 0.36), 0.11, 0x4a3530, 6),
    beamBetween(fork, new THREE.Vector3(x + 0.70, gy + 2.70, z - 0.35), 0.11, 0x4a3530, 6),
    beamBetween(fork, new THREE.Vector3(x + 0.05, gy + 2.90, z + 0.15), 0.10, 0x4a3530, 6)
  );

  // Smooth multi-lobe ornamental burgundy/plum foliage crown (shared single source of truth with validator!)
  for (const lobe of spec.lobes) {
    const col =
      lobe.tone === "dark" ? COL.plumLeafDark : lobe.tone === "deep" ? COL.plumLeafDeep : COL.plumLeafMid;
    buckets.flatVertex.push(
      paint(new THREE.IcosahedronGeometry(lobe.rad, 2), col, {
        tx: x + lobe.ox,
        ty: gy + lobe.oy,
        tz: z + lobe.oz,
        sy: lobe.sy,
      })
    );
  }
}

/** 14b. Courtyard Polish: Brushed Stainless Cylindrical Drinking Fountain + Strappy Lomandra Grass Clumps (`step_225.png`). */
function addLomandraGrassClump(buckets: MaterialBuckets, x: number, z: number, scale = 1.0, seed = 1) {
  const gy = sampleBaseTerrainHeight(x, z);
  const blades = 12;
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2 + seed * 0.73 + (i % 3) * 0.14;
    const h = (0.42 + ((i * 7 + seed * 13) % 5) * 0.085) * scale;
    const spread = (0.28 + ((i * 3 + seed) % 4) * 0.07) * scale;
    const col = i % 5 === 0 ? COL.lomandraDry : i % 2 === 0 ? COL.lomandraA : COL.lomandraB;
    const base = new THREE.Vector3(x + Math.cos(a) * 0.06 * scale, gy + 0.02, z + Math.sin(a) * 0.06 * scale);
    const mid = new THREE.Vector3(x + Math.cos(a) * spread * 0.55, gy + h * 0.78, z + Math.sin(a) * spread * 0.55);
    const tip = new THREE.Vector3(x + Math.cos(a) * spread, gy + h * 0.45, z + Math.sin(a) * spread);
    const perp = new THREE.Vector3(-Math.sin(a) * 0.032 * scale, 0, Math.cos(a) * 0.032 * scale);
    const bL = base.clone().sub(perp);
    const bR = base.clone().add(perp);
    const mL = mid.clone().sub(perp.clone().multiplyScalar(0.65));
    const mR = mid.clone().add(perp.clone().multiplyScalar(0.65));
    // Double-sided narrow arching grass strap
    buckets.flatVertex.push(
      quadFace(bL, bR, mR, mL, col),
      quadFace(bR, bL, mL, mR, col),
      triFace(mL, mR, tip, col),
      triFace(mR, mL, tip, col)
    );
  }
}

function addStage1DrinkingFountainAndGrasses(buckets: MaterialBuckets, c: Stage1TopologyCoords) {
  // Brushed stainless cylindrical drinking fountain beside mosaic tile path (`step_225.png`)
  {
    const [fx, fz] = c.props.drinkingFountain;
    const gy = sampleBaseTerrainHeight(fx, fz);
    // Concrete footing pad + cylindrical stainless pedestal + recessed basin rim + bubbler nozzle & push button
    buckets.flatVertex.push(cyl(0.32, 0.35, 0.04, 12, COL.concreteStep, { tx: fx, ty: gy + 0.02, tz: fz }));
    buckets.archSteel.push(
      cyl(0.145, 0.15, 0.90, 14, COL.stainlessSteel, { tx: fx, ty: gy + 0.47, tz: fz }),
      cyl(0.16, 0.155, 0.045, 14, 0xc3ccd4, { tx: fx, ty: gy + 0.92, tz: fz }),
      cyl(0.115, 0.115, 0.03, 12, 0x8d97a0, { tx: fx, ty: gy + 0.935, tz: fz }),
      cyl(0.024, 0.028, 0.09, 8, COL.stainlessSteel, { tx: fx + 0.055, ty: gy + 0.97, tz: fz, rz: 0.35 }),
      cyl(0.022, 0.022, 0.035, 8, COL.charcoalSteel, { tx: fx - 0.145, ty: gy + 0.80, tz: fz, rz: Math.PI * 0.5 }),
      // Lower side dog bowl flange
      cyl(0.12, 0.11, 0.06, 10, COL.stainlessSteel, { tx: fx + 0.19, ty: gy + 0.12, tz: fz })
    );
  }

  // Strappy green Lomandra grass clumps in mulched beds beside toddler fort/fountain, central sapling & yellow retaining wall (`step_225.png`)
  const grassSpots: Array<[number, number, number, number]> = [
    // Mulched bed between drinking fountain & toddler deck/Log Tower (`step_225.png`)
    [-8.6, -2.5, 1.15, 1],
    [-7.8, -2.9, 1.25, 2],
    [-7.0, -3.2, 1.10, 3],
    [-8.2, -3.4, 1.05, 4],
    [-6.2, -3.5, 1.15, 5],
    // Near central sapling & low timber pad border
    [-10.6, -2.6, 0.92, 6],
    [-12.1, -2.4, 0.88, 7],
    // Mulched garden beds along the curved golden-yellow retaining wall
    [3.8, -8.5, 1.15, 8],
    [4.2, -11.2, 1.20, 9],
    [4.3, -14.2, 1.15, 10],
    [3.6, -17.0, 1.10, 11],
    [2.2, -19.2, 1.05, 12],
    [0.6, -20.8, 1.00, 13],
  ];
  for (const [gx, gz, sc, sd] of grassSpots) {
    const gy = sampleBaseTerrainHeight(gx, gz);
    buckets.flatVertex.push(cyl(0.45 * sc, 0.50 * sc, 0.035, 8, COL.mulchDark, { tx: gx, ty: gy + 0.032, tz: gz }));
    addLomandraGrassClump(buckets, gx, gz, sc, sd);
  }
}

/** 15. Perforated Eucalyptus Leaf Canopy (~3.8m × 2.1m) using `leafCanopyMat` (`alphaTest: 0.42`, vertex-colored top/underside) on tall slate-blue pole! */
function addSleekLeafCanopy(
  buckets: MaterialBuckets,
  x: number,
  z: number,
  rotY: number,
  scale = 1.0,
  height = 3.15
) {
  const gy = sampleBaseTerrainHeight(x, z);
  const topY = gy + height;
  const halfL = 1.90 * scale; // ~3.8 m total leaf length
  const halfW = 1.05 * scale; // ~2.1 m total leaf width
  const thick = 0.075;

  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  const loc = (lx: number, ly: number, lz: number) =>
    new THREE.Vector3(x + lx * cos + lz * sin, topY + ly, z - lx * sin + lz * cos);

  // Smooth teardrop/gum-leaf outline along spine v in [0..1] (v=0 rounded base, v=1 tapered eucalyptus tip)
  const segs = 12;
  const evalLeafProfile = (v: number) => {
    const wFrac = Math.sin(Math.pow(v, 0.72) * Math.PI);
    const lz = (v - 0.45) * halfL * 2;
    const bendX = Math.sin(v * Math.PI) * 0.24 * scale;
    const archY = Math.sin(v * Math.PI) * 0.16 * scale;
    return { lz, bendX, archY, w: wFrac * halfW };
  };

  const leftTop: THREE.Vector3[] = [];
  const rightTop: THREE.Vector3[] = [];
  const spineTop: THREE.Vector3[] = [];
  const leftBot: THREE.Vector3[] = [];
  const rightBot: THREE.Vector3[] = [];
  const spineBot: THREE.Vector3[] = [];

  for (let i = 0; i <= segs; i++) {
    const v = i / segs;
    const { lz, bendX, archY, w } = evalLeafProfile(v);
    const edgeDrop = -0.05 * (w / (halfW || 1));
    spineTop.push(loc(bendX, archY + 0.03, lz));
    leftTop.push(loc(bendX - w, archY + edgeDrop, lz));
    rightTop.push(loc(bendX + w, archY + edgeDrop, lz));

    spineBot.push(loc(bendX, archY + 0.03 - thick, lz));
    leftBot.push(loc(bendX - w, archY + edgeDrop - thick, lz));
    rightBot.push(loc(bendX + w, archY + edgeDrop - thick, lz));
  }

  // Map exact [0..1] UV across the perforated eucalyptus-leaf texture (spine at u=0.5, edges at u=0 and u=1, length along v=0..1)!
  for (let i = 0; i < segs; i++) {
    const v0 = i / segs;
    const v1 = (i + 1) / segs;
    // Pale sage-mint perforated upper blade (`COL.leafTop`)
    buckets.leafCanopy.push(
      texColoredQuadFace(spineTop[i], leftTop[i], leftTop[i + 1], spineTop[i + 1], [0.5, v0], [0.0, v0], [0.0, v1], [0.5, v1], COL.leafTop),
      texColoredQuadFace(spineTop[i], spineTop[i + 1], rightTop[i + 1], rightTop[i], [0.5, v0], [0.5, v1], [1.0, v1], [1.0, v0], COL.leafTop)
    );
    // Dark charcoal perforated underside (`COL.leafUnder`) — sky shows cleanly through aligned cutouts!
    buckets.leafCanopy.push(
      texColoredQuadFace(spineBot[i], spineBot[i + 1], leftBot[i + 1], leftBot[i], [0.5, v0], [0.5, v1], [0.0, v1], [0.0, v0], COL.leafUnder),
      texColoredQuadFace(spineBot[i], rightBot[i], rightBot[i + 1], spineBot[i + 1], [0.5, v0], [1.0, v0], [1.0, v1], [0.5, v1], COL.leafUnder)
    );
    // Crisp dark charcoal rim edge around outer leaf silhouette
    buckets.archSteel.push(
      quadFace(leftTop[i], leftBot[i], leftBot[i + 1], leftTop[i + 1], COL.charcoalSteel),
      quadFace(rightTop[i], rightTop[i + 1], rightBot[i + 1], rightBot[i], COL.charcoalSteel)
    );
  }

  // Sculptural dark charcoal underside central spine & angled structural ribs
  for (let i = 0; i < segs; i++) {
    buckets.archSteel.push(
      beamBetween(
        spineBot[i].clone().add(new THREE.Vector3(0, -0.04, 0)),
        spineBot[i + 1].clone().add(new THREE.Vector3(0, -0.04, 0)),
        0.10,
        COL.charcoalSteel,
        5
      )
    );
  }
  for (const idx of [2, 5, 8]) {
    const sPt = spineBot[idx].clone().add(new THREE.Vector3(0, -0.045, 0));
    const tipIdx = Math.min(segs, idx + 1);
    const lPt = leftBot[tipIdx].clone().lerp(sPt, 0.08).add(new THREE.Vector3(0, -0.025, 0));
    const rPt = rightBot[tipIdx].clone().lerp(sPt, 0.08).add(new THREE.Vector3(0, -0.025, 0));
    buckets.archSteel.push(
      beamBetween(sPt, lPt, 0.052, COL.charcoalSteel, 4),
      beamBetween(sPt, rPt, 0.052, COL.charcoalSteel, 4)
    );
  }

  // Tall slate-blue steel support pole anchored cleanly to underside spine center (`step_225.png`!)
  const poleTop = spineBot[Math.floor(segs * 0.45)];
  const poleH = Math.max(0.5, poleTop.y - gy);
  buckets.archSteel.push(
    cyl(0.085, 0.095, poleH, 10, COL.slateBluePost, { tx: poleTop.x, ty: gy + poleH * 0.5, tz: poleTop.z }),
    cyl(0.14, 0.16, 0.08, 10, COL.blackSteel, { tx: poleTop.x, ty: gy + 0.04, tz: poleTop.z })
  );
}

/** Bright golden-yellow curved retaining wall (`way/1559432842`) + stepped concrete staircase + stainless handrail + outer black fence. */
function addCurvedYellowRetainingWall(buckets: MaterialBuckets, pts: Pt2[], width: number) {
  if (pts.length < 2) return;
  const halfW = width * 0.5;
  const westV: THREE.Vector3[] = [];
  const eastV: THREE.Vector3[] = [];
  const wallV: THREE.Vector3[] = [];
  const fenceV: THREE.Vector3[] = [];

  for (let i = 0; i < pts.length; i++) {
    const [cx, cz] = pts[i];
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const dx = next[0] - prev[0];
    const dz = next[1] - prev[1];
    const l = Math.hypot(dx, dz) || 1;
    const inX = dz / l;
    const inZ = -dx / l;
    const y = sampleBaseTerrainHeight(cx, cz) + 0.11;
    westV.push(new THREE.Vector3(cx + inX * halfW, y, cz + inZ * halfW));
    eastV.push(new THREE.Vector3(cx - inX * halfW, y, cz - inZ * halfW));
    wallV.push(new THREE.Vector3(cx + inX * (halfW + 0.18), y, cz + inZ * (halfW + 0.18)));
    fenceV.push(new THREE.Vector3(cx - inX * (halfW + 0.16), y, cz - inZ * (halfW + 0.16)));
  }

  for (let i = 0; i < pts.length - 1; i++) {
    buckets.flatVertex.push(quadFace(westV[i], eastV[i], eastV[i + 1], westV[i + 1], i % 2 === 0 ? 0x6c7278 : 0x62686e));

    // Bright golden-yellow retaining wall (#E8BE2E) grounded deep into terrain (h = 0.86, centered at w.y + 0.14) + stainless handrail
    const wA = wallV[i];
    const wB = wallV[i + 1];
    addSlopedSolidPrism(buckets.flatVertex, wA.x, wA.y, wA.z, wB.x, wB.y, wB.z, -0.29, 0.57, 0.12, COL.wallYellow);
    buckets.archSteel.push(
      beamBetween(
        new THREE.Vector3(wA.x, wA.y + 0.88, wA.z),
        new THREE.Vector3(wB.x, wB.y + 0.88, wB.z),
        0.05,
        COL.stainlessSteel,
        6
      )
    );
    // Vertical stainless support stanchions anchored cleanly into the yellow wall cap (zero floating handrail!)
    if (i === 0 || i % 2 === 0) {
      buckets.archSteel.push(
        cyl(0.024, 0.024, 0.36, 6, COL.stainlessSteel, { tx: wA.x, ty: wA.y + 0.71, tz: wA.z }),
        cyl(0.048, 0.052, 0.03, 8, COL.galvSteel, { tx: wA.x, ty: wA.y + 0.575, tz: wA.z })
      );
    }
    if (i === pts.length - 2) {
      // Neat vertical stainless end-post & base flange collar at the bottom termination of the yellow-wall handrail!
      buckets.archSteel.push(
        cyl(0.026, 0.026, 0.36, 8, COL.stainlessSteel, { tx: wB.x, ty: wB.y + 0.71, tz: wB.z }),
        cyl(0.052, 0.056, 0.035, 8, COL.galvSteel, { tx: wB.x, ty: wB.y + 0.575, tz: wB.z })
      );
    }

    // Outer dark steel fence + sage gumleaf plaques
    const fA = fenceV[i];
    const fB = fenceV[i + 1];
    addDenseSteelPicketBalustrade(buckets, fA.x, fA.y - 0.06, fA.z, fB.x, fB.y - 0.06, fB.z, 1.0, 0.24, i === 0, true);
    if (i >= 1 && i <= 6) {
      const fMid = fA.clone().add(fB).multiplyScalar(0.5);
      const fYaw = Math.atan2(-(fB.z - fA.z), fB.x - fA.x);
      buckets.flatVertex.push(box(0.95, 0.40, 0.06, COL.gumLeafPlaque, { tx: fMid.x, ty: fMid.y + 1.12, tz: fMid.z, ry: fYaw }));
    }
  }

  // Stepped concrete staircase with yellow cheek walls & stainless handrails leading up toward NW BBQ Pavilion (`step_89.png` right background!)
  {
    const stairBase = new THREE.Vector3(-1.4, sampleBaseTerrainHeight(-1.4, -18.2), -18.2);
    const stairTop = new THREE.Vector3(-4.2, sampleBaseTerrainHeight(-4.2, -20.2) + 0.72, -20.2);
    const sDir = stairTop.clone().sub(stairBase);
    const sLen = Math.hypot(sDir.x, sDir.z) || 1;
    const nx = -sDir.z / sLen;
    const nz = sDir.x / sLen;
    const halfStW = 0.85;
    const yaw = Math.atan2(-sDir.z, sDir.x);
    const steps = 6;
    for (let k = 0; k < steps; k++) {
      const f = (k + 0.5) / steps;
      const sp = stairBase.clone().lerp(stairTop, f);
      const stepH = (stairTop.y - stairBase.y) / steps;
      buckets.flatVertex.push(
        box(sLen / steps + 0.04, stepH * (k + 1) + 0.06, halfStW * 2, COL.concreteStep, {
          tx: sp.x,
          ty: stairBase.y + (stepH * (k + 1) + 0.06) * 0.5,
          tz: sp.z,
          ry: yaw,
        })
      );
    }
    // Yellow stepped retaining cheek walls + brushed stainless tubular handrails on both sides
    for (const side of [-1, 1] as const) {
      const ax = stairBase.x + nx * (halfStW + 0.12) * side;
      const az = stairBase.z + nz * (halfStW + 0.12) * side;
      const bx = stairTop.x + nx * (halfStW + 0.12) * side;
      const bz = stairTop.z + nz * (halfStW + 0.12) * side;
      addSlopedSolidPrism(buckets.flatVertex, ax, stairBase.y, az, bx, stairTop.y, bz, -0.04, 0.34, 0.10, COL.wallYellow);
      buckets.archSteel.push(
        beamBetween(new THREE.Vector3(ax, stairBase.y + 0.92, az), new THREE.Vector3(bx, stairTop.y + 0.92, bz), 0.046, COL.stainlessSteel, 8),
        cyl(0.028, 0.028, 0.62, 6, COL.stainlessSteel, { tx: ax, ty: stairBase.y + 0.62, tz: az }),
        cyl(0.028, 0.028, 0.62, 6, COL.stainlessSteel, { tx: bx, ty: stairTop.y + 0.62, tz: bz })
      );
    }
  }
}

/** South Entrance Mosaic Plaza & Musical Chimes (outside the Stage 1 photo vista, south entrance). */
function addStage1SouthEntryPlaza(buckets: MaterialBuckets) {
  const px = -6.4;
  const pz = 19.0;
  const py = sampleBaseTerrainHeight(px, pz) + 0.056;
  buckets.flatVertex.push(cyl(2.15, 2.2, 0.03, 16, 0xc8c5ba, { tx: px, ty: py - 0.014, tz: pz }));
  const subtlePalette = [0x6e7378, 0x52575c, 0xd8d3c6, 0x6e7378, 0xc97444, 0x6e7378, 0x52575c, 0x6da3c8];
  for (let ix = 0; ix < 6; ix++) {
    for (let iz = 0; iz < 6; iz++) {
      const dx = (ix - 2.5) * 0.44;
      const dz = (iz - 2.5) * 0.44;
      if (Math.hypot(dx, dz) > 1.72) continue;
      const col = subtlePalette[(ix * 5 + iz * 3) % subtlePalette.length];
      buckets.flatVertex.push(box(0.4, 0.022, 0.4, col, { tx: px + dx, ty: py + 0.008, tz: pz + dz }));
    }
  }
  const gy = sampleBaseTerrainHeight(px, pz);
  buckets.flatVertex.push(
    box(0.14, 1.55, 0.14, COL.cedarDeckB, { tx: px - 0.8, ty: gy + 0.78, tz: pz - 1.4 }),
    box(0.14, 1.55, 0.14, COL.cedarDeckB, { tx: px + 0.8, ty: gy + 0.78, tz: pz - 1.4 }),
    box(1.75, 0.14, 0.12, COL.cedarDeckB, { tx: px, ty: gy + 1.48, tz: pz - 1.4 })
  );
  for (let i = 0; i < 6; i++) {
    const h = 0.72 + (i % 3) * 0.16;
    buckets.archSteel.push(cyl(0.04, 0.04, h, 6, COL.stainlessSteel, { tx: px - 0.55 + i * 0.22, ty: gy + 0.95, tz: pz - 1.4 }));
  }
  buckets.archSteel.push(
    cyl(0.085, 0.085, 0.92, 6, COL.blackSteel, { tx: px + 2.2, ty: gy + 0.46, tz: pz + 0.9 }),
    cyl(0.085, 0.085, 0.92, 6, COL.blackSteel, { tx: px + 3.6, ty: gy + 0.46, tz: pz + 0.6 }),
    box(0.08, 1.45, 0.08, COL.blackSteel, { tx: px + 1.5, ty: gy + 0.72, tz: pz - 2.3 }),
    box(0.08, 1.45, 0.08, COL.blackSteel, { tx: px + 2.4, ty: gy + 0.72, tz: pz - 2.3 }),
    box(0.95, 0.85, 0.06, COL.blackSteel, { tx: px + 1.95, ty: gy + 1.25, tz: pz - 2.3 }),
    box(0.16, 0.85, 0.07, 0x4ca6e0, { tx: px + 2.32, ty: gy + 1.25, tz: pz - 2.3 })
  );
}

// ═════════════════════════════════════════════════════════════════════════════
//  STAGE 2, CREEK FOOTBRIDGE & SOUTH OPEN PLAYGROUND (INTACT & CLEAN)
// ═════════════════════════════════════════════════════════════════════════════

function addRailSegment(
  parts: THREE.BufferGeometry[],
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number,
  railHeight = 0.98,
  postSpacing = 1.45,
  postColor = COL.darkTimber,
  railColor = COL.handrail
) {
  const len = Math.hypot(x2 - x1, z2 - z1);
  if (len < 0.2) return;
  const count = Math.max(1, Math.round(len / postSpacing));
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const px = x1 + (x2 - x1) * t;
    const py = y1 + (y2 - y1) * t;
    const pz = z1 + (z2 - z1) * t;
    parts.push(box(0.11, railHeight, 0.11, postColor, { tx: px, ty: py + railHeight * 0.5, tz: pz }));
  }
  // Exact 3D vertex-sheared horizontal rails (ZERO Euler rotations!)
  addSlopedSolidPrism(parts, x1, y1, z1, x2, y2, z2, railHeight - 0.06, railHeight + 0.02, 0.065, postColor);
  addSlopedSolidPrism(parts, x1, y1, z1, x2, y2, z2, railHeight * 0.62 - 0.035, railHeight * 0.62 + 0.035, 0.035, railColor);
  addSlopedSolidPrism(parts, x1, y1, z1, x2, y2, z2, railHeight * 0.30 - 0.035, railHeight * 0.30 + 0.035, 0.035, railColor);
}

function addVerticalPicketRail(
  parts: THREE.BufferGeometry[],
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number,
  railHeight = 1.0,
  postColor = COL.slateBluePost,
  picketColor = COL.blackSteel
) {
  const len = Math.hypot(x2 - x1, z2 - z1);
  if (len < 0.25) return;
  const dx = x2 - x1;
  const dz = z2 - z1;
  const dy = y2 - y1;
  const yaw = Math.atan2(-dz, dx);

  const postCount = Math.max(1, Math.round(len / 1.8));
  for (let i = 0; i <= postCount; i++) {
    const t = i / postCount;
    const px = x1 + dx * t;
    const py = y1 + dy * t;
    const pz = z1 + dz * t;
    parts.push(
      box(0.11, railHeight + 0.08, 0.11, postColor, { tx: px, ty: py + (railHeight + 0.08) * 0.5, tz: pz }),
      box(0.15, 0.035, 0.15, postColor, { tx: px, ty: py + railHeight + 0.095, tz: pz })
    );
  }
  // Exact 3D vertex-sheared top & bottom rails (ZERO Euler rotations!)
  addSlopedSolidPrism(parts, x1, y1, z1, x2, y2, z2, railHeight * 0.85 - 0.03, railHeight * 0.85 + 0.03, 0.03, postColor);
  addSlopedSolidPrism(parts, x1, y1, z1, x2, y2, z2, railHeight * 0.20 - 0.03, railHeight * 0.20 + 0.03, 0.03, postColor);

  const picketCount = Math.max(2, Math.floor(len / 0.36));
  for (let i = 1; i < picketCount; i++) {
    const t = i / picketCount;
    const px = x1 + dx * t;
    const py = y1 + dy * t;
    const pz = z1 + dz * t;
    parts.push(box(0.055, railHeight - 0.08, 0.04, picketColor, { tx: px, ty: py + 0.06 + (railHeight - 0.08) * 0.5, tz: pz, ry: yaw }));
  }
}

function addCreekFootbridge(parts: THREE.BufferGeometry[]) {
  const pts: Pt2[] = [
    [-43.0, 11.8],
    [-35.5, 13.6],
  ];
  const width = 2.6;
  const halfW = width * 0.5;
  const deckY = 0.55;
  const rampLen = 1.8;
  const dx = pts[1][0] - pts[0][0];
  const dz = pts[1][1] - pts[0][1];
  const totalLen = Math.hypot(dx, dz);
  const nx = -dz / totalLen;
  const nz = dx / totalLen;

  const steps = 12;
  const thick = 0.14;
  const evalY = (s: number, cx: number, cz: number) => {
    const g = sampleBaseTerrainHeight(cx, cz);
    const f = Math.min(1, s / rampLen, (totalLen - s) / rampLen);
    return g + 0.06 + (deckY - 0.06) * f;
  };

  for (let k = 0; k < steps; k++) {
    const u0 = k / steps;
    const u1 = (k + 1) / steps;
    const cx0 = pts[0][0] + dx * u0;
    const cz0 = pts[0][1] + dz * u0;
    const cx1 = pts[0][0] + dx * u1;
    const cz1 = pts[0][1] + dz * u1;
    const y0 = evalY(u0 * totalLen, cx0, cz0);
    const y1 = evalY(u1 * totalLen, cx1, cz1);
    const aL = new THREE.Vector3(cx0 + nx * halfW, y0, cz0 + nz * halfW);
    const aR = new THREE.Vector3(cx0 - nx * halfW, y0, cz0 - nz * halfW);
    const bL = new THREE.Vector3(cx1 + nx * halfW, y1, cz1 + nz * halfW);
    const bR = new THREE.Vector3(cx1 - nx * halfW, y1, cz1 - nz * halfW);
    const col = k % 2 === 0 ? COL.cedarDeckA : COL.cedarDeckB;
    parts.push(
      quadFace(aL, aR, bR, bL, col),
      quadFace(aL, bL, bL.clone().add(new THREE.Vector3(0, -thick, 0)), aL.clone().add(new THREE.Vector3(0, -thick, 0)), COL.darkTimber),
      quadFace(aR, aR.clone().add(new THREE.Vector3(0, -thick, 0)), bR.clone().add(new THREE.Vector3(0, -thick, 0)), bR, COL.darkTimber)
    );
  }
  const yStart = evalY(0, pts[0][0], pts[0][1]);
  const yEnd = evalY(totalLen, pts[1][0], pts[1][1]);
  addRailSegment(parts, pts[0][0] + nx * halfW, yStart, pts[0][1] + nz * halfW, pts[1][0] + nx * halfW, yEnd, pts[1][1] + nz * halfW, 0.95, 1.5);
  addRailSegment(parts, pts[0][0] - nx * halfW, yStart, pts[0][1] - nz * halfW, pts[1][0] - nx * halfW, yEnd, pts[1][1] - nz * halfW, 0.95, 1.5);
}

function addStraightSlide(
  parts: THREE.BufferGeometry[],
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number,
  width: number,
  color: number,
  enclosed = false
) {
  const a = new THREE.Vector3(x1, y1, z1);
  const b = new THREE.Vector3(x2, y2, z2);
  const dir = b.clone().sub(a);
  const len = dir.length();
  if (len < 0.1) return;
  const mid = a.clone().add(b).multiplyScalar(0.5);
  const unitDir = dir.clone().normalize();
  const qAlign = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), unitDir);

  if (enclosed) {
    const tube = new THREE.CylinderGeometry(width * 0.52, width * 0.52, len, 8);
    tube.rotateZ(Math.PI * 0.5);
    tube.applyQuaternion(qAlign);
    tube.translate(mid.x, mid.y + 0.35, mid.z);
    parts.push(paint(tube, color));
    for (const endPt of [a, b]) {
      const cap = new THREE.CylinderGeometry(width * 0.58, width * 0.58, 0.16, 8);
      cap.rotateZ(Math.PI * 0.5);
      cap.applyQuaternion(qAlign);
      cap.translate(endPt.x, endPt.y + 0.35, endPt.z);
      parts.push(paint(cap, COL.charcoalSteel));
    }
    for (const u of [0.38, 0.72]) {
      const p = a.clone().lerp(b, u);
      const gy = sampleBaseTerrainHeight(p.x, p.z);
      const topY = p.y + 0.35 - width * 0.45;
      const sh = Math.max(0.15, topY - gy);
      parts.push(cyl(0.1, 0.12, sh, 6, COL.galvSteel, { tx: p.x, ty: gy + sh * 0.5, tz: p.z }));
    }
  } else {
    const base = new THREE.BoxGeometry(len, 0.14, width);
    base.applyQuaternion(qAlign);
    base.translate(mid.x, mid.y, mid.z);
    parts.push(paint(base, color));
    for (const side of [-1, 1]) {
      const wall = new THREE.BoxGeometry(len, 0.32, 0.11);
      wall.translate(0, 0.14, side * (width * 0.48));
      wall.applyQuaternion(qAlign);
      wall.translate(mid.x, mid.y, mid.z);
      parts.push(paint(wall, color));
    }
  }
}

function addStage2MonolithTower(parts: THREE.BufferGeometry[], cx: number, cz: number, rotY: number) {
  const gy = sampleBaseTerrainHeight(cx, cz);
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  const loc = (lx: number, ly: number, lz: number) =>
    new THREE.Vector3(cx + lx * cos + lz * sin, gy + ly, cz - lx * sin + lz * cos);

  const hx = 1.85;
  const hz = 1.35;
  const h = 7.3;

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const p = loc(sx * hx, h * 0.5, sz * hz);
      parts.push(box(0.28, h, 0.28, COL.blackSteel, { tx: p.x, ty: p.y, tz: p.z, ry: rotY }));
    }
  }
  for (const dy of [1.8, 3.7, 5.5]) {
    const p = loc(0, dy, 0);
    parts.push(box(hx * 2, 0.22, hz * 2, COL.cedarDeckA, { tx: p.x, ty: p.y, tz: p.z, ry: rotY }));
  }
  const upperMesh = loc(0, 4.9, 0);
  parts.push(box(hx * 1.92, 3.8, hz * 1.92, 0x353b40, { tx: upperMesh.x, ty: upperMesh.y, tz: upperMesh.z, ry: rotY }));

  for (let i = -3; i <= 3; i++) {
    const lx = i * 0.48;
    const col = i % 2 === 0 ? COL.monolithBatten : COL.cedarDeckB;
    const pf = loc(lx, 4.7, -hz - 0.04);
    const pb = loc(lx, 4.5, hz + 0.04);
    parts.push(
      box(0.28, 4.5, 0.12, col, { tx: pf.x, ty: pf.y, tz: pf.z, ry: rotY }),
      box(0.28, 4.1, 0.12, col, { tx: pb.x, ty: pb.y, tz: pb.z, ry: rotY })
    );
  }
  for (const [lx, ly] of [[-0.9, 4.2], [-0.45, 4.8], [0.2, 5.1], [0.75, 4.4]] as Pt2[]) {
    const p = loc(lx, ly, -hz - 0.12);
    parts.push(
      box(0.32, 0.22, 0.06, COL.monolithGreen, { tx: p.x, ty: p.y, tz: p.z, ry: rotY }),
      cyl(0.11, 0.11, 0.08, 6, COL.monolithYellow, { tx: p.x, ty: p.y + 0.05, tz: p.z, rx: Math.PI / 2 })
    );
  }
  const pDome = loc(0, 5.3, hz + 0.16);
  parts.push(cyl(0.55, 0.55, 0.22, 10, 0xd8e2e6, { tx: pDome.x, ty: pDome.y, tz: pDome.z, rx: Math.PI / 2, ry: rotY }));
  const pLook = loc(hx + 0.35, 4.9, 0);
  parts.push(box(0.85, 1.35, 1.9, COL.monolithGreen, { tx: pLook.x, ty: pLook.y, tz: pLook.z, ry: rotY }));

  const pLowF = loc(0, 1.15, -hz - 0.06);
  const pLowS = loc(hx + 0.06, 1.25, 0);
  parts.push(
    box(3.3, 1.85, 0.14, COL.monolithYellow, { tx: pLowF.x, ty: pLowF.y, tz: pLowF.z, ry: rotY }),
    box(0.14, 2.05, 2.35, COL.monolithYellow, { tx: pLowS.x, ty: pLowS.y, tz: pLowS.z, ry: rotY }),
    cyl(0.52, 0.52, 0.22, 8, COL.blackSteel, { tx: pLowF.x, ty: gy + 0.85, tz: pLowF.z, rx: Math.PI / 2, ry: rotY })
  );

  const pRoof1 = loc(-0.35, h + 0.18, 0);
  const pRoof2 = loc(0.95, h - 0.22, 0);
  parts.push(
    box(3.4, 0.26, 3.3, COL.monolithGreen, { tx: pRoof1.x, ty: pRoof1.y, tz: pRoof1.z, ry: rotY, rx: 0.15 }),
    box(2.1, 0.24, 3.0, COL.blackSteel, { tx: pRoof2.x, ty: pRoof2.y, tz: pRoof2.z, ry: rotY, rx: -0.1 })
  );

  const tubeTop = loc(-hx, 3.2, -0.3);
  const tubeEnd = loc(-6.9, 0.35, -1.6);
  addStraightSlide(parts, tubeTop.x, tubeTop.y, tubeTop.z, tubeEnd.x, tubeEnd.y, tubeEnd.z, 1.02, COL.monolithGreen, true);

  const spiralOrigin = loc(hx + 0.65, 0, 0.55);
  const segs = 14;
  let prevPt: THREE.Vector3 | null = null;
  for (let i = 0; i < segs; i++) {
    const t = i / (segs - 1);
    const a = t * Math.PI * 1.45;
    const rad = 1.0 + t * 1.25;
    const px = spiralOrigin.x + Math.cos(a + rotY) * rad * 0.72;
    const pz = spiralOrigin.z + Math.sin(a + rotY) * rad * 0.72;
    const py = gy + 4.0 * (1 - t) + 0.42;
    const cur = new THREE.Vector3(px, py, pz);
    if (prevPt) {
      parts.push(beamBetween(prevPt, cur, 0.96, COL.monolithGreen, 8));
      if (i % 4 === 0) parts.push(beamBetween(prevPt, cur, 1.08, COL.charcoalSteel, 8));
    }
    if (i === 5 || i === 10) {
      const sh = Math.max(0.2, py - 0.35 - gy);
      parts.push(cyl(0.1, 0.12, sh, 6, COL.galvSteel, { tx: px, ty: gy + sh * 0.5, tz: pz }));
    }
    prevPt = cur;
  }
  parts.push(cyl(0.16, 0.2, 4.2, 6, COL.galvSteel, { tx: spiralOrigin.x, ty: gy + 2.1, tz: spiralOrigin.z }));
}

function addNinjaWarriorCourse(parts: THREE.BufferGeometry[]) {
  for (let i = 0; i < 5; i++) {
    const sx = -97.2 + i * 1.15;
    const sz = i % 2 === 0 ? -41.4 : -39.6;
    const gy = sampleBaseTerrainHeight(sx, sz);
    parts.push(
      box(0.82, 0.62, 0.98, COL.ninjaBlack, { tx: sx, ty: gy + 0.32, tz: sz, rx: i % 2 === 0 ? 0.36 : -0.36 }),
      box(0.76, 0.08, 0.9, COL.ninjaTread, { tx: sx, ty: gy + 0.61, tz: sz, rx: i % 2 === 0 ? 0.36 : -0.36 })
    );
  }

  for (const laneZ of [-40.7, -35.9]) {
    const xStart = -90.5;
    const xEnd = -80.5;
    const postXs = [-90.5, -87.0, -83.5, -80.5];
    const h = 2.95;
    for (const px of postXs) {
      for (const dz of [-1.05, 1.05]) {
        const gy = sampleBaseTerrainHeight(px, laneZ + dz);
        parts.push(
          cyl(0.11, 0.12, h, 6, COL.ninjaBlack, { tx: px, ty: gy + h * 0.5, tz: laneZ + dz }),
          cyl(0.125, 0.125, 0.12, 6, COL.ninjaLime, { tx: px, ty: gy + h + 0.06, tz: laneZ + dz })
        );
      }
      parts.push(box(0.16, 0.16, 2.35, COL.ninjaLime, { tx: px, ty: sampleBaseTerrainHeight(px, laneZ) + h, tz: laneZ }));
    }
    for (const dz of [-1.05, 1.05]) {
      const gy = sampleBaseTerrainHeight(-85.5, laneZ + dz);
      parts.push(box(xEnd - xStart + 0.25, 0.16, 0.16, COL.ninjaLime, { tx: (xStart + xEnd) * 0.5, ty: gy + h, tz: laneZ + dz }));
    }
    if (laneZ < -38) {
      for (let rx = xStart + 0.9; rx < xEnd; rx += 1.35) {
        const gy = sampleBaseTerrainHeight(rx, laneZ);
        parts.push(cyl(0.055, 0.055, 2.1, 5, COL.ninjaLime, { tx: rx, ty: gy + h - 0.1, tz: laneZ, rx: Math.PI / 2 }));
      }
      parts.push(box(5.6, 0.2, 0.26, COL.ninjaLime, { tx: -84.2, ty: sampleBaseTerrainHeight(-84.2, laneZ) + 0.42, tz: laneZ }));
    } else {
      for (let i = 0; i < 4; i++) {
        const gx = -89.2 + i * 2.2;
        const gy = sampleBaseTerrainHeight(gx, laneZ);
        parts.push(
          cyl(0.032, 0.032, 0.72, 4, COL.ninjaBlack, { tx: gx, ty: gy + h - 0.42, tz: laneZ }),
          cyl(0.06, 0.06, 0.95, 5, COL.ninjaLime, { tx: gx, ty: gy + h - 0.85, tz: laneZ, rx: i % 2 === 0 ? 0.4 : -0.4 })
        );
      }
      for (const dz of [-0.45, 0.45]) {
        parts.push(box(3.2, 0.09, 0.09, COL.ninjaLime, { tx: -92.6, ty: sampleBaseTerrainHeight(-92.6, laneZ) + 1.05, tz: laneZ + dz }));
      }
    }
  }

  for (let i = 0; i < 7; i++) {
    const a = -Math.PI * 0.45 + (i / 6) * Math.PI * 0.9;
    const px = -79.4 + Math.cos(a) * 2.1;
    const pz = -38.3 + Math.sin(a) * 2.5;
    const gy = sampleBaseTerrainHeight(px, pz);
    const ph = 0.42 + (i % 3) * 0.14;
    parts.push(
      cyl(0.24, 0.22, ph, 7, COL.ninjaBlack, { tx: px, ty: gy + ph * 0.5, tz: pz }),
      cyl(0.32, 0.3, 0.1, 7, COL.ninjaTread, { tx: px, ty: gy + ph + 0.05, tz: pz })
    );
  }

  const sx = -98.4;
  const sz = -37.2;
  const gy = sampleBaseTerrainHeight(sx, sz);
  parts.push(
    cyl(0.08, 0.09, 1.85, 6, COL.ninjaBlack, { tx: sx, ty: gy + 0.92, tz: sz - 0.45 }),
    cyl(0.08, 0.09, 1.85, 6, COL.ninjaBlack, { tx: sx, ty: gy + 0.92, tz: sz + 0.45 }),
    box(0.12, 0.95, 1.05, COL.ninjaBlack, { tx: sx, ty: gy + 1.38, tz: sz }),
    box(0.14, 0.18, 0.95, COL.ninjaLime, { tx: sx, ty: gy + 1.72, tz: sz })
  );
}

function addTwinFlyingFoxes(parts: THREE.BufferGeometry[], cableParts: THREE.BufferGeometry[]) {
  const lanes: Array<[Pt2, Pt2]> = [
    [[-63.5, -36.5], [-56.5, -11.5]],
    [[-53.5, -36.5], [-47.5, -12.5]],
  ];

  for (const [[x1, z1], [x2, z2]] of lanes) {
    const g1 = sampleBaseTerrainHeight(x1, z1);
    const g2 = sampleBaseTerrainHeight(x2, z2);
    const top1 = g1 + 3.55;
    const top2 = g2 + 2.45;
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    const yaw = Math.atan2(-dz, dx);

    parts.push(
      cyl(1.2, 1.85, 0.36, 10, COL.padGreen, { tx: x1, ty: g1 + 0.18, tz: z1 }),
      cyl(0.95, 1.25, 0.08, 10, COL.ninjaBlack, { tx: x1, ty: g1 + 0.39, tz: z1 })
    );

    for (const side of [-1, 1]) {
      parts.push(
        cyl(0.11, 0.12, top1 - g1, 7, COL.galvSteel, {
          tx: x1 + nx * side * 1.15,
          ty: (top1 + g1) * 0.5,
          tz: z1 + nz * side * 1.15,
        }),
        cyl(0.11, 0.12, top2 - g2, 7, COL.galvSteel, {
          tx: x2 + nx * side * 1.05,
          ty: (top2 + g2) * 0.5,
          tz: z2 + nz * side * 1.05,
        })
      );
    }
    parts.push(
      beamBetween(new THREE.Vector3(x1 - nx * 1.2, top1, z1 - nz * 1.2), new THREE.Vector3(x1 + nx * 1.2, top1, z1 + nz * 1.2), 0.16, COL.galvSteel, 7),
      beamBetween(new THREE.Vector3(x2 - nx * 1.1, top2, z2 - nz * 1.1), new THREE.Vector3(x2 + nx * 1.1, top2, z2 + nz * 1.1), 0.15, COL.galvSteel, 7)
    );

    const pA = new THREE.Vector3(x1, top1 - 0.1, z1);
    const pB = new THREE.Vector3(x2, top2 - 0.1, z2);
    cableParts.push(beamBetween(pA, pB, 0.08, COL.charcoalSteel, 5));
    const mid = pA.clone().lerp(pB, 0.42);
    cableParts.push(
      box(0.32, 0.22, 0.2, COL.galvSteel, { tx: mid.x, ty: mid.y, tz: mid.z, ry: yaw }),
      beamBetween(mid, new THREE.Vector3(mid.x, mid.y - 1.35, mid.z), 0.055, COL.ninjaBlack, 5),
      cyl(0.26, 0.24, 0.12, 8, COL.ninjaBlack, { tx: mid.x, ty: mid.y - 1.4, tz: mid.z })
    );
  }
}

function addSpiderWebDome(parts: THREE.BufferGeometry[], cableParts: THREE.BufferGeometry[], cx: number, cz: number) {
  const gy = sampleBaseTerrainHeight(cx, cz);
  const rad = 3.45;
  const height = 3.55;
  const ribs = 6;
  const tiers = 4;
  const ribPts: THREE.Vector3[][] = [];
  for (let r = 0; r < ribs; r++) {
    const a = (r / ribs) * Math.PI * 2 + 0.25;
    const pts: THREE.Vector3[] = [];
    for (let t = 0; t <= tiers; t++) {
      const f = t / tiers;
      const cr = rad * Math.cos(f * Math.PI * 0.46);
      const cy = gy + height * Math.sin(f * Math.PI * 0.5);
      pts.push(new THREE.Vector3(cx + Math.cos(a) * cr, cy, cz + Math.sin(a) * cr));
    }
    ribPts.push(pts);
    for (let t = 0; t < tiers; t++) {
      parts.push(beamBetween(pts[t], pts[t + 1], 0.14, COL.ropeCream, 5));
    }
  }
  for (let t = 1; t < tiers; t++) {
    for (let r = 0; r < ribs; r++) {
      cableParts.push(beamBetween(ribPts[r][t], ribPts[(r + 1) % ribs][t], 0.06, COL.darkSteel, 4));
    }
  }
  parts.push(cyl(0.45, 0.45, 0.18, 8, COL.slideOrange, { tx: cx, ty: gy + height, tz: cz }));
}

function addSpinnyDishAndSnakeSwing(parts: THREE.BufferGeometry[], cx: number, cz: number) {
  const gy = sampleBaseTerrainHeight(cx, cz);
  parts.push(
    cyl(0.18, 0.22, 0.45, 6, COL.charcoalSteel, { tx: cx, ty: gy + 0.22, tz: cz }),
    cyl(1.45, 1.35, 0.14, 12, COL.slideOrange, { tx: cx, ty: gy + 0.48, tz: cz, rx: 0.18, rz: -0.1 }),
    cyl(1.1, 1.1, 0.16, 12, COL.padGreen, { tx: cx, ty: gy + 0.5, tz: cz, rx: 0.18, rz: -0.1 })
  );

  const sx = cx + 2.0;
  const sz = cz - 0.6;
  const p0 = new THREE.Vector3(sx - 2.1, gy + 3.0, sz - 0.55);
  const p1 = new THREE.Vector3(sx + 2.1, gy + 3.0, sz + 0.55);
  for (const endPt of [p0, p1]) {
    parts.push(
      cyl(0.1, 0.11, 3.05, 6, COL.galvSteel, { tx: endPt.x - 0.18, ty: gy + 1.52, tz: endPt.z + 0.65 }),
      cyl(0.1, 0.11, 3.05, 6, COL.galvSteel, { tx: endPt.x + 0.18, ty: gy + 1.52, tz: endPt.z - 0.65 }),
      beamBetween(
        new THREE.Vector3(endPt.x - 0.18, gy + 3.0, endPt.z + 0.65),
        new THREE.Vector3(endPt.x + 0.18, gy + 3.0, endPt.z - 0.65),
        0.15,
        COL.galvSteel,
        6
      )
    );
  }
  const ropeL = new THREE.Vector3(sx - 1.55, gy + 0.92, sz - 0.4);
  const ropeR = new THREE.Vector3(sx + 1.55, gy + 0.92, sz + 0.4);
  parts.push(beamBetween(ropeL, ropeR, 0.28, COL.ropeTan, 7));
  for (let i = 0; i < 5; i++) {
    const t = i / 4;
    const basePt = ropeL.clone().lerp(ropeR, t);
    const topAnchor = p0.clone().lerp(p1, t);
    parts.push(
      beamBetween(new THREE.Vector3(topAnchor.x - 0.12, topAnchor.y, topAnchor.z + 0.42), basePt, 0.04, COL.ninjaBlack, 4),
      beamBetween(new THREE.Vector3(topAnchor.x + 0.12, topAnchor.y, topAnchor.z - 0.42), basePt, 0.04, COL.ninjaBlack, 4)
    );
  }
}

function addLibertySwingCompound(parts: THREE.BufferGeometry[], cx: number, cz: number, rotY: number) {
  const gy = sampleBaseTerrainHeight(cx, cz);
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  const loc = (lx: number, ly: number, lz: number) =>
    new THREE.Vector3(cx + lx * cos + lz * sin, gy + ly, cz - lx * sin + lz * cos);

  const hw = 5.0;
  const hd = 4.0;
  const c0 = loc(-hw, 0, -hd);
  const c1 = loc(hw, 0, -hd);
  const c2 = loc(hw, 0, hd);
  const c3 = loc(-hw, 0, hd);
  const gateL = loc(1.0, 0, hd);
  const gateR = loc(-1.5, 0, hd);

  const pad = loc(0, 0.04, 0);
  parts.push(box(hw * 2, 0.06, hd * 2, 0xcac9c1, { tx: pad.x, ty: pad.y, tz: pad.z, ry: rotY }));

  addVerticalPicketRail(parts, c0.x, gy, c0.z, c1.x, gy, c1.z, 1.15, COL.blackSteel, COL.blackSteel);
  addVerticalPicketRail(parts, c1.x, gy, c1.z, c2.x, gy, c2.z, 1.15, COL.blackSteel, COL.blackSteel);
  addVerticalPicketRail(parts, c2.x, gy, c2.z, gateL.x, gy, gateL.z, 1.15, COL.blackSteel, COL.blackSteel);
  addVerticalPicketRail(parts, gateR.x, gy, gateR.z, c3.x, gy, c3.z, 1.15, COL.blackSteel, COL.blackSteel);
  addVerticalPicketRail(parts, c3.x, gy, c3.z, c0.x, gy, c0.z, 1.15, COL.blackSteel, COL.blackSteel);

  const s0 = loc(-hw, 3.65, -hd);
  const s1 = loc(hw, 3.65, -hd);
  const s2 = loc(hw, 3.65, hd);
  const s3 = loc(-hw, 3.65, hd);
  parts.push(
    beamBetween(s0, s1, 0.18, COL.charcoalSteel, 4),
    beamBetween(s1, s2, 0.18, COL.charcoalSteel, 4),
    beamBetween(s2, s3, 0.18, COL.charcoalSteel, 4),
    beamBetween(s3, s0, 0.18, COL.charcoalSteel, 4)
  );
  for (let i = 1; i < 10; i++) {
    const t = i / 10;
    parts.push(beamBetween(s0.clone().lerp(s1, t), s3.clone().lerp(s2, t), 0.11, COL.cedarDeckA, 4));
  }
  for (const pt of [s0, s1, s2, s3]) {
    parts.push(cyl(0.11, 0.12, pt.y - gy, 6, COL.charcoalSteel, { tx: pt.x, ty: (pt.y + gy) * 0.5, tz: pt.z }));
  }

  const lc = loc(0, 0, 0);
  for (const sx of [-1.6, 1.6]) {
    for (const sz of [-1.2, 1.2]) {
      const p = loc(sx, 1.5, sz);
      parts.push(box(0.18, 3.0, 0.18, 0xe8e8e4, { tx: p.x, ty: p.y, tz: p.z, ry: rotY }));
    }
  }
  const top = loc(0, 3.0, 0);
  parts.push(
    box(3.5, 0.22, 0.22, 0xe8e8e4, { tx: top.x, ty: top.y, tz: top.z, ry: rotY }),
    box(1.3, 0.16, 1.5, COL.galvSteel, { tx: lc.x, ty: gy + 0.5, tz: lc.z, ry: rotY }),
    box(1.3, 0.8, 0.12, COL.slideOrange, { tx: lc.x, ty: gy + 0.9, tz: lc.z - 0.65, ry: rotY })
  );
}

function addSouthMultiBayClimber(parts: THREE.BufferGeometry[], cx: number, cz: number) {
  const gy = sampleBaseTerrainHeight(cx, cz);
  const deckZs = [cz - 5.5, cz, cz + 5.5];

  for (let i = 0; i < deckZs.length; i++) {
    const dz = deckZs[i];
    const dy = i === 1 ? 1.55 : 1.3;
    parts.push(
      box(1.85, 0.18, 1.85, COL.cedarDeckA, { tx: cx, ty: gy + dy, tz: dz }),
      box(0.15, 2.35, 0.15, COL.darkTimber, { tx: cx - 0.82, ty: gy + 1.18, tz: dz - 0.82 }),
      box(0.15, 2.35, 0.15, COL.darkTimber, { tx: cx + 0.82, ty: gy + 1.18, tz: dz - 0.82 }),
      box(0.15, 2.35, 0.15, COL.darkTimber, { tx: cx - 0.82, ty: gy + 1.18, tz: dz + 0.82 }),
      box(0.15, 2.35, 0.15, COL.darkTimber, { tx: cx + 0.82, ty: gy + 1.18, tz: dz + 0.82 })
    );
    addRailSegment(parts, cx - 0.82, gy + dy, dz - 0.82, cx - 0.82, gy + dy, dz + 0.82, 0.82, 1.5);
  }

  for (const segMidZ of [cz - 2.75, cz + 2.75]) {
    for (const dx of [-0.72, 0.72]) {
      parts.push(
        beamBetween(new THREE.Vector3(cx + dx, gy + 1.9, segMidZ - 1.9), new THREE.Vector3(cx + dx, gy + 2.8, segMidZ), 0.12, COL.galvSteel, 5),
        beamBetween(new THREE.Vector3(cx + dx, gy + 2.8, segMidZ), new THREE.Vector3(cx + dx, gy + 1.9, segMidZ + 1.9), 0.12, COL.galvSteel, 5)
      );
    }
    for (let k = -2; k <= 2; k++) {
      parts.push(
        cyl(0.05, 0.05, 1.44, 5, COL.slideOrange, {
          tx: cx,
          ty: gy + 2.72 - Math.abs(k) * 0.2,
          tz: segMidZ + k * 0.72,
          rz: Math.PI / 2,
        })
      );
    }
  }

  addStraightSlide(parts, cx + 0.92, gy + 1.3, cz - 5.5, cx + 2.85, gy + 0.15, cz - 5.5, 0.82, COL.slideYellow, false);
  parts.push(box(1.5, 1.9, 0.16, COL.sageWall, { tx: cx, ty: gy + 0.92, tz: cz + 7.2, rx: -0.45 }));

  for (let i = 0; i < 6; i++) {
    const lx = cx - 1.9 - (i % 2) * 0.75;
    const lz = cz - 4.0 + i * 1.95;
    const lh = 0.42 + (i % 3) * 0.16;
    parts.push(cyl(0.28, 0.3, lh, 7, COL.warmLog, { tx: lx, ty: gy + lh * 0.5, tz: lz }));
  }
}

// ═════════════════════════════════════════════════════════════════════════════
//  MAIN EXPORT
// ═════════════════════════════════════════════════════════════════════════════

export interface HeroBuildResult {
  group: THREE.Group;
  stage1Manifest: Stage1TopologyManifest;
  dispose(): void;
}

let lastStage1Manifest: Stage1TopologyManifest | null = null;

/** Inspect the live Stage 1 topology manifest captured during the most recent hero build. */
export function getLastStage1TopologyManifest(): Stage1TopologyManifest | null {
  return lastStage1Manifest;
}

/**
 * Build all photo-accurate Stage 1, Stage 2, Creek Footbridge, and South Open
 * Playground hero structures merged cleanly into ~18 PBR material buckets.
 */
export function buildPlaygroundHeroStructures(worldScale: number): HeroBuildResult {
  const kit = createPlaygroundMaterialKit();
  const c = computeStage1TopologyCoords();
  const manifest = createEmptyStage1Manifest();

  const buckets: MaterialBuckets = {
    woodchipMulch: [],
    mosaicTilePath: [],
    turquoiseSoftfall: [],
    blackRubber: [],
    corrugatedRoof: [],
    weatheredTimber: [],
    timberLog: [],
    leafCanopy: [],
    underDeckPanels: [],
    archSteel: [],
    glossySlide: [],
    chainLink: [],
    ropeHammock: [],
    sensoryPanels: [],
    shadeSail: [],
    treeGuard: [],
    flatVertex: [],
    cables: [],
  };

  // ── STAGE 1 PHOTO-ACCURATE, TOPOLOGY-LOCKED REBUILD ────────────────────────
  // 1. Finely-tessellated woodchip courtyard
  addStage1WoodchipCourtyard(buckets);

  // 2. Organic curved black wet-pour rubber landing pads
  addOrganicBlackRubberPad(buckets, -16.6, 8.1, 2.35, 3.15, -0.22, 0.08, 0.042); // Strictly under Main Fort deck & behind sensory panels
  addOrganicBlackRubberPad(buckets, -15.1, -1.9, 2.15, 1.65, -0.35, 0.08, 0.042); // Log Tower wide double-wave slide exit
  addOrganicBlackRubberPad(buckets, -14.95, 1.92, 0.96, 0.80, -0.30, 0.06, 0.042); // Main Fort pale-sage cream slide exit (clear of chain-link fence!)
  addOrganicBlackRubberPad(buckets, c.logLowTimberPad.center[0] - 1.1, c.logLowTimberPad.center[1] + 0.3, 2.1, 1.7, 0.30, 0.06, 0.040); // Under east steps & beside low timber pad (`step_89.png`)

  // 3. Perforated mosaic tile path
  addStage1MosaicTilePath(buckets);

  // 4. Turquoise EPDM softfall zone + low timber toddler fort w/ bench & yellow slide + black A-frame swing set + benches
  addStage1TurquoiseZone(buckets, c, manifest);

  // 5. West elevated boardwalk, exact vertex-shared flush bridge & authentic under-deck panels
  addStage1WestBoardwalkAndBridge(buckets, c, manifest);

  // 6, 7, 8, 15. Stage 1 forts (Main Arched Fort, 4-Log Tower w/ flush east balcony & stairs, NW BBQ Pavilion)
  addStage1MainFort(buckets, c, manifest);
  addStage1LogTower(buckets, c, manifest);
  addStage1NwCorrugatedShelter(buckets, c, manifest);

  // 9. 3 Vibrant lime-green interactive sensory panels w/ 3D wooden labyrinth wheel & chrome bars
  addStage1SensoryPanels(buckets);

  // 10. Red-and-black woven rope hammock on royal-purple posts w/ teal domed caps (`>= 1.0 m` clear of mosaic path)
  addStage1RopeHammock(buckets, c);

  // 11. Curved black chain-link fence & hinged gate
  addStage1ChainLinkFenceAndGate(buckets);

  // 12. Smooth 10x10 hyperbolic-paraboloid emerald & cerulean shade sails on tall WHITE masts
  addStage1HyparShadeSails(buckets);

  // 13. Central sapling in black wire tree guard
  addStage1CentralSapling(buckets, c);

  // 14. Dark purple-leaf ornamental plum tree + stainless drinking fountain + strappy Lomandra grass clumps
  addStage1PurplePlumTree(buckets, c);
  addStage1DrinkingFountainAndGrasses(buckets, c);

  // 15. 6 perforated eucalyptus leaf canopies (`leafCanopyMat`) on slate-blue poles + yellow retaining wall w/ concrete stairs + south plaza
  for (const lc of c.props.leafCanopies) {
    addSleekLeafCanopy(buckets, lc.x, lc.z, lc.rotY, lc.scale, lc.height);
  }

  for (const p of BOARDWALK_PATHS) {
    if (p.id === "way/1559432842") {
      addCurvedYellowRetainingWall(buckets, p.points, 2.5);
    }
  }
  addStage1SouthEntryPlaza(buckets);

  // Record deck/portal/prop topology onto live manifest so callers can validate live builds directly
  const bw0 = c.westBoardwalk.pts[0];
  manifest.decks.push(
    { id: "ground", label: "Courtyard Ground", deckY: 0, center: [-14, 0], isGround: true },
    { id: "west_boardwalk", label: "West Boardwalk (way/1082448472)", deckY: c.logTower.deckY, center: [-25.0, -2.0] },
    { id: "flush_bridge", label: "Flush Bridge (way/1559432849)", deckY: c.flushBridge.deckY, center: [-19.2, -7.4] },
    { id: "log_tower", label: "4-Log Tower (way/1559432841)", deckY: c.logTower.deckY, center: c.logTower.center },
    { id: "log_east_balcony", label: "4-Log Tower Flush East Balcony", deckY: c.logEastBalcony.deckY, center: [(c.logEastBalcony.b0.x + c.logEastBalcony.b2.x) * 0.5, (c.logEastBalcony.b0.z + c.logEastBalcony.b2.z) * 0.5] },
    { id: "log_east_stairs", label: "4-Log Tower East Sloped Walkway & 4 Timber Steps", deckY: c.logEastStairs.centerMid.y, center: [c.logEastStairs.centerMid.x, c.logEastStairs.centerMid.z] },
    { id: "log_low_timber_pad", label: "Low Square Weathered Timber Deck Pad", deckY: c.logLowTimberPad.deckY, center: c.logLowTimberPad.center },
    { id: "main_fort", label: "Main Arched Fort (way/1559432840)", deckY: c.mainFort.deckY, center: c.mainFort.center },
    { id: "toddler_fort", label: "Low Timber Toddler Fort & Bench", deckY: c.toddlerFort.deckY, center: c.toddlerFort.center }
  );
  manifest.portals.push(
    { id: "portal_ground_to_nw_ramp", fromId: "ground", toId: "west_boardwalk", x: bw0[0], z: bw0[1], yA: sampleBaseTerrainHeight(bw0[0], bw0[1]), yB: c.westBoardwalk.leftV[0].y, horizontalGapM: 0, isRampOrStair: true },
    { id: "portal_bw_to_flush_bridge", fromId: "west_boardwalk", toId: "flush_bridge", x: (c.flushBridge.bwN.x + c.flushBridge.bwS.x) * 0.5, z: (c.flushBridge.bwN.z + c.flushBridge.bwS.z) * 0.5, yA: c.westBoardwalk.rightV[2].y, yB: c.flushBridge.deckY, horizontalGapM: 0 },
    { id: "portal_flush_bridge_to_log_tower", fromId: "flush_bridge", toId: "log_tower", x: (c.flushBridge.towerN.x + c.flushBridge.towerS.x) * 0.5, z: (c.flushBridge.towerN.z + c.flushBridge.towerS.z) * 0.5, yA: c.flushBridge.deckY, yB: c.logTower.deckY, horizontalGapM: 0 },
    { id: "portal_log_tower_to_east_balcony", fromId: "log_tower", toId: "log_east_balcony", x: (c.logEastBalcony.b0.x + c.logEastBalcony.b3.x) * 0.5, z: (c.logEastBalcony.b0.z + c.logEastBalcony.b3.z) * 0.5, yA: c.logTower.deckY, yB: c.logEastBalcony.deckY, horizontalGapM: 0 },
    { id: "portal_east_balcony_to_stairs", fromId: "log_east_balcony", toId: "log_east_stairs", x: c.logEastStairs.centerTop.x, z: c.logEastStairs.centerTop.z, yA: c.logEastBalcony.deckY, yB: c.logEastStairs.centerTop.y, horizontalGapM: 0, isRampOrStair: true },
    { id: "portal_east_stairs_to_low_pad", fromId: "log_east_stairs", toId: "log_low_timber_pad", x: c.logEastStairs.centerBot.x, z: c.logEastStairs.centerBot.z, yA: c.logEastStairs.centerBot.y, yB: c.logLowTimberPad.deckY, horizontalGapM: 0, isRampOrStair: true },
    { id: "portal_low_pad_to_ground", fromId: "log_low_timber_pad", toId: "ground", x: c.logLowTimberPad.center[0], z: c.logLowTimberPad.center[1], yA: c.logLowTimberPad.deckY, yB: sampleBaseTerrainHeight(c.logLowTimberPad.center[0], c.logLowTimberPad.center[1]), horizontalGapM: 0 },
    { id: "portal_bw_to_main_fort", fromId: "west_boardwalk", toId: "main_fort", x: c.mainFort.westDoorMid[0], z: c.mainFort.westDoorMid[1], yA: c.westBoardwalk.leftV[c.westBoardwalk.leftV.length - 1].y, yB: c.mainFort.deckY, horizontalGapM: 0 },
    { id: "portal_main_fort_internal_stairs_to_ground", fromId: "main_fort", toId: "ground", x: c.mainFort.internalStairTop.x, z: c.mainFort.internalStairTop.z, yA: c.mainFort.deckY, yB: c.mainFort.internalStairBot.y, horizontalGapM: 0, isRampOrStair: true },
    { id: "portal_toddler_fort_steps_to_ground", fromId: "toddler_fort", toId: "ground", x: c.toddlerFort.stepEntryCenter[0], z: c.toddlerFort.stepEntryCenter[1], yA: c.toddlerFort.deckY, yB: c.toddlerFort.baseG, horizontalGapM: 0, isRampOrStair: true }
  );
  manifest.pathClearanceProps.push(
    { id: "hammock_post_1", x: c.props.hammockP1[0], z: c.props.hammockP1[1], minClearanceM: 0.55 },
    { id: "hammock_post_2", x: c.props.hammockP2[0], z: c.props.hammockP2[1], minClearanceM: 0.55 },
    { id: "drinking_fountain", x: c.props.drinkingFountain[0], z: c.props.drinkingFountain[1], minClearanceM: 0.45 },
    { id: "central_sapling", x: c.props.centralSapling[0], z: c.props.centralSapling[1], minClearanceM: 0.45 },
    { id: "purple_plum_tree", x: c.props.purplePlumTree[0], z: c.props.purplePlumTree[1], minClearanceM: 0.45 },
    { id: "sensory_panel_left", x: c.props.sensoryLeft[0], z: c.props.sensoryLeft[1], minClearanceM: 0.45 },
    { id: "sensory_panel_right", x: c.props.sensoryRight[0], z: c.props.sensoryRight[1], minClearanceM: 0.45 },
    { id: "low_timber_pad_center", x: c.logLowTimberPad.center[0], z: c.logLowTimberPad.center[1], minClearanceM: 0.45 },
    ...c.props.leafCanopies.map((lc) => ({ id: lc.id, x: lc.x, z: lc.z, minClearanceM: 0.45 }))
  );
  manifest.saplingGuard = {
    id: "central_sapling_cage_clearance",
    cageTopY: c.props.centralSaplingSpec.cageTopY,
    lowestFoliageY: c.props.centralSaplingSpec.lowestFoliageY,
    minClearanceM: 0.12,
  };
  for (const lc of c.props.leafCanopies) {
    manifest.canopyEaveChecks.push({
      id: `${lc.id}_vs_nw_eave`,
      minEdgeClearanceM: computeLeafCanopyEaveClearance(lc, c.nwShelter.eaveRing),
      requiredM: 0.50,
    });
  }
  manifest.plumStairChecks.push({
    id: "purple_plum_vs_east_stairs",
    minEdgeClearanceM: computePurplePlumStairClearance(c),
    requiredM: 0.50,
  });
  lastStage1Manifest = manifest;

  // ── STAGE 2, CREEK FOOTBRIDGE & SOUTH OPEN PLAYGROUND ──────────────────────
  addCreekFootbridge(buckets.flatVertex);
  addStage2MonolithTower(buckets.flatVertex, -91.5, -12.5, -0.42);
  addNinjaWarriorCourse(buckets.flatVertex);
  addTwinFlyingFoxes(buckets.flatVertex, buckets.cables);
  addSpiderWebDome(buckets.flatVertex, buckets.cables, -72.0, 6.0);
  addSpinnyDishAndSnakeSwing(buckets.flatVertex, -59.5, 1.5);

  for (let i = 0; i < 6; i++) {
    const lx = -46.0 + i * 0.85;
    const lz = -30.5 + i * 1.15;
    const gy = sampleBaseTerrainHeight(lx, lz);
    buckets.flatVertex.push(cyl(0.24, 0.28, 0.42 + (i % 2) * 0.16, 6, COL.warmLog, { tx: lx, ty: gy + 0.22, tz: lz }));
  }

  addLibertySwingCompound(buckets.flatVertex, -43.5, 34.5, -0.56);
  addSouthMultiBayClimber(buckets.flatVertex, -29.0, 29.0);

  // ── MERGE MATERIAL BUCKETS INTO CLEAN DRAW CALLS ───────────────────────────
  const group = new THREE.Group();
  group.name = "playground_hero_structures";
  const geometries: THREE.BufferGeometry[] = [];

  const specs: Array<{
    name: string;
    geoms: THREE.BufferGeometry[];
    mat: THREE.Material;
    mode: "vertex" | "textured" | "textured_vertex";
    castShadow: boolean;
    receiveShadow: boolean;
  }> = [
    { name: "stage1_woodchip_mulch", geoms: buckets.woodchipMulch, mat: kit.woodchipMulchMat, mode: "textured", castShadow: false, receiveShadow: true },
    { name: "stage1_mosaic_tile_path", geoms: buckets.mosaicTilePath, mat: kit.mosaicTilePathMat, mode: "textured", castShadow: false, receiveShadow: true },
    { name: "stage1_turquoise_softfall", geoms: buckets.turquoiseSoftfall, mat: kit.turquoiseSoftfallMat, mode: "textured", castShadow: false, receiveShadow: true },
    { name: "stage1_black_rubber_pads", geoms: buckets.blackRubber, mat: kit.blackRubberMat, mode: "textured", castShadow: false, receiveShadow: true },
    { name: "stage1_corrugated_roofs", geoms: buckets.corrugatedRoof, mat: kit.corrugatedRoofMat, mode: "textured", castShadow: true, receiveShadow: true },
    { name: "stage1_weathered_timber", geoms: buckets.weatheredTimber, mat: kit.weatheredTimberMat, mode: "textured", castShadow: true, receiveShadow: true },
    { name: "stage1_timber_logs", geoms: buckets.timberLog, mat: kit.timberLogMat, mode: "textured", castShadow: true, receiveShadow: true },
    { name: "stage1_leaf_canopies", geoms: buckets.leafCanopy, mat: kit.leafCanopyMat, mode: "textured_vertex", castShadow: true, receiveShadow: false },
    { name: "stage1_under_deck_panels", geoms: buckets.underDeckPanels, mat: kit.underDeckPanelsMat, mode: "textured", castShadow: true, receiveShadow: true },
    { name: "stage1_arch_steel", geoms: buckets.archSteel, mat: kit.archSteelMat, mode: "vertex", castShadow: true, receiveShadow: true },
    { name: "stage1_glossy_slides", geoms: buckets.glossySlide, mat: kit.glossySlideMat, mode: "vertex", castShadow: true, receiveShadow: true },
    { name: "stage1_chain_link", geoms: buckets.chainLink, mat: kit.chainLinkMat, mode: "textured", castShadow: false, receiveShadow: false },
    { name: "stage1_rope_hammock", geoms: buckets.ropeHammock, mat: kit.ropeHammockMat, mode: "textured", castShadow: true, receiveShadow: true },
    { name: "stage1_sensory_panels", geoms: buckets.sensoryPanels, mat: kit.sensoryPanelsMat, mode: "textured", castShadow: true, receiveShadow: true },
    // receiveShadow = false on thin overhead shade sails eliminates 100% of shadow-acne stripes!
    { name: "stage1_shade_sails", geoms: buckets.shadeSail, mat: kit.shadeSailMat, mode: "textured_vertex", castShadow: true, receiveShadow: false },
    { name: "stage1_tree_guard", geoms: buckets.treeGuard, mat: kit.treeGuardMat, mode: "textured", castShadow: false, receiveShadow: false },
    { name: "playground_flat_structures", geoms: buckets.flatVertex, mat: kit.flatVertexMat, mode: "vertex", castShadow: true, receiveShadow: true },
    { name: "playground_cables_and_nets", geoms: buckets.cables, mat: kit.cablesMat, mode: "vertex", castShadow: false, receiveShadow: false },
  ];

  for (const s of specs) {
    const merged = mergeBucket(s.geoms, s.mode, worldScale);
    if (!merged) continue;
    geometries.push(merged);
    const mesh = new THREE.Mesh(merged, s.mat);
    mesh.name = s.name;
    mesh.castShadow = s.castShadow;
    mesh.receiveShadow = s.receiveShadow;
    group.add(mesh);
  }

  const dispose = () => {
    for (const g of geometries) g.dispose();
    kit.dispose();
  };
  group.userData.dispose = dispose;

  return { group, stage1Manifest: manifest, dispose };
}
