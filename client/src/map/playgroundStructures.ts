/**
 * High-fidelity, flat-shaded, vertex-colored low-poly hero builders for
 * **The Belvoir Park Playground** (Stage 1, Stage 2, Creek Bridge & South Open Zone).
 *
 * Ground-level geometry, beam profiles, handrails, balustrade infill, under-deck
 * play spaces, retaining walls, leaf canopy skeletons, 4-sail pinwheel, Monolith
 * tower, Park Warrior U-loop course, twin flying foxes, Spider-Web dome, snake
 * swing, Liberty Swing pergola compound, and 14m N-S multi-bay climber are
 * cross-verified against:
 *   - Google Maps 360° Street View photo spheres (Jan 2018 Stage 1 + May 2026 Huon St)
 *   - Official City of Wodonga Stage 2 gallery photos & renders (May 2023)
 *   - 9.5 cm/px Nearmap orthophoto (`2026-08-15`) & `belvoir-park-osm.json`
 *
 * All parts merge into just **2 draw calls** (`structuresMesh` + `cablesMesh`)
 * using matte `STYLE_GUIDE.md` materials (`flatShading: true`, roughness 0.85–0.88).
 */

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { BOARDWALK_PATHS, STAGE1_ROOFS, type Pt2 } from "./osmData";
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

  // Steel & Architectural Trim (verified from Street View!)
  blackSteel: 0x262a2e,
  charcoalSteel: 0x2f353b,
  slateBluePost: 0x4b5c6e,
  galvSteel: 0x9aa4ad,
  stainlessSteel: 0xc8d0d6,
  darkSteel: 0x464e56,

  // Stage 1 Roofs, Canopies, Walls & Play Equipment (verified from Scouts A, B, E!)
  creamRoof: 0xe6e4da,
  creamTrim: 0xcac6b6,
  sageRoof: 0x8fa88a,
  sageTrim: 0x6f876b,
  leafTop: 0xaec9b4,
  leafDark: 0x465248,
  gumLeafPlaque: 0x85a38e,
  sailGreenW: 0x48ad58,
  sailTealNE: 0x32798a,
  sailGreenSE: 0x4db85e,
  wallYellow: 0xe4b838,
  sageSlide: 0x6d9968,
  sageWall: 0x799672,
  slideSilver: 0xc2cbd1,
  tunnelBlue: 0x2f70a8,
  panelRed: 0xc83e32,
  playBeige: 0xdfd3bc,
  purplePost: 0x6c4c96,
  limeCap: 0x7ec242,
  toddlerYellow: 0xe8c232,
  ropeCream: 0xe5dfd0,
  ropeOrange: 0xd96b2c,

  // Stage 2 Official Wodonga 2023 Colours (verified from Scout F!)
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
  // Mosaic perforated tile palette (grey, charcoal, terracotta orange, cream, sky blue)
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

function paint(geo: THREE.BufferGeometry, colorHex: number, xf?: Xform): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (xf?.sx !== undefined || xf?.sy !== undefined || xf?.sz !== undefined) {
    g.scale(xf.sx ?? 1, xf.sy ?? 1, xf.sz ?? 1);
  }
  if (xf?.rx) g.rotateX(xf.rx);
  if (xf?.ry) g.rotateY(xf.ry);
  if (xf?.rz) g.rotateZ(xf.rz);
  if (xf?.tx || xf?.ty || xf?.tz) g.translate(xf.tx ?? 0, xf.ty ?? 0, xf.tz ?? 0);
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
  g.computeVertexNormals();
  return g;
}

function box(w: number, h: number, d: number, color: number, xf?: Xform): THREE.BufferGeometry {
  return paint(new THREE.BoxGeometry(w, h, d), color, xf);
}

function cyl(rt: number, rb: number, h: number, seg: number, color: number, xf?: Xform): THREE.BufferGeometry {
  return paint(new THREE.CylinderGeometry(rt, rb, h, seg), color, xf);
}

function beamBetween(
  a: THREE.Vector3,
  b: THREE.Vector3,
  thickness: number,
  color: number,
  radialSeg = 4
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

/** Add a flat-shaded low-poly timber balustrade along an elevated polyline segment. */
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
  const dx = x2 - x1;
  const dz = z2 - z1;
  const dy = y2 - y1;
  const yaw = Math.atan2(-dz, dx);
  const segLen3 = Math.hypot(len, dy);
  const slope = Math.atan2(dy, len);
  const mx = (x1 + x2) * 0.5;
  const my = (y1 + y2) * 0.5;
  const mz = (z1 + z2) * 0.5;
  parts.push(
    box(segLen3, 0.08, 0.13, postColor, { tx: mx, ty: my + railHeight - 0.02, tz: mz, ry: yaw, rz: slope }),
    box(segLen3, 0.07, 0.07, railColor, { tx: mx, ty: my + railHeight * 0.62, tz: mz, ry: yaw, rz: slope }),
    box(segLen3, 0.07, 0.07, railColor, { tx: mx, ty: my + railHeight * 0.30, tz: mz, ry: yaw, rz: slope })
  );
}

/** Add black powder-coated steel vertical-picket balustrade along a fort/deck edge. */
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
  picketColor = COL.weatheredTimber,
  addStainlessHandrail = true,
  inboardOffset?: { nx: number; nz: number }
) {
  const len = Math.hypot(x2 - x1, z2 - z1);
  if (len < 0.25) return;
  const dx = x2 - x1;
  const dz = z2 - z1;
  const dy = y2 - y1;
  const yaw = Math.atan2(-dz, dx);
  const segLen3 = Math.hypot(len, dy);
  const slope = Math.atan2(dy, len);
  const mx = (x1 + x2) * 0.5;
  const my = (y1 + y2) * 0.5;
  const mz = (z1 + z2) * 0.5;

  // Square capped steel posts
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
  // Backing horizontal rails
  parts.push(
    box(segLen3, 0.06, 0.06, postColor, { tx: mx, ty: my + railHeight * 0.85, tz: mz, ry: yaw, rz: slope }),
    box(segLen3, 0.06, 0.06, postColor, { tx: mx, ty: my + railHeight * 0.20, tz: mz, ry: yaw, rz: slope })
  );
  // Uneven-top weathered vertical timber pickets (crisp spacing for clean low-poly readability)
  const picketCount = Math.max(2, Math.floor(len / 0.38));
  for (let i = 1; i < picketCount; i++) {
    const t = i / picketCount;
    const px = x1 + dx * t;
    const py = y1 + dy * t;
    const pz = z1 + dz * t;
    const hVar = picketColor === COL.weatheredTimber ? ((i * 37) % 5) * 0.025 - 0.05 : 0;
    const ph = railHeight - 0.06 + hVar;
    parts.push(
      box(0.065, ph, 0.04, i % 3 === 0 && picketColor === COL.weatheredTimber ? COL.weatheredTimberDark : picketColor, {
        tx: px, ty: py + 0.06 + ph * 0.5, tz: pz, ry: yaw,
      })
    );
  }
  // Offset brushed stainless tubular handrail
  if (addStainlessHandrail) {
    const ox = (inboardOffset?.nx ?? 0) * 0.09;
    const oz = (inboardOffset?.nz ?? 0) * 0.09;
    parts.push(
      beamBetween(
        new THREE.Vector3(x1 + ox, y1 + railHeight * 0.88, z1 + oz),
        new THREE.Vector3(x2 + ox, y2 + railHeight * 0.88, z2 + oz),
        0.055,
        COL.stainlessSteel,
        6
      )
    );
  }
}

/**
 * Build a **continuous, seamlessly mitered** elevated timber boardwalk along a polyline!
 * Computes true mitered left/right vertex positions at every bend so there are ZERO
 * pie-slice corner gaps, ZERO overlapping corner posts, and continuous handrails.
 */
function addPlankedBoardwalk(
  parts: THREE.BufferGeometry[],
  pts: Pt2[],
  width: number,
  deckY: number,
  rampStartLen: number,
  rampEndLen: number,
  style: "stage1" | "creek" = "stage1"
) {
  if (pts.length < 2) return;
  let totalLen = 0;
  const cumLen: number[] = [0];
  for (let i = 0; i < pts.length - 1; i++) {
    totalLen += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    cumLen.push(totalLen);
  }
  if (totalLen < 0.3) return;

  const evalY = (s: number, cx: number, cz: number) => {
    const g = sampleBaseTerrainHeight(cx, cz);
    let f = 1;
    if (rampStartLen > 0 && s < rampStartLen) f = Math.min(f, s / rampStartLen);
    if (rampEndLen > 0 && totalLen - s < rampEndLen) f = Math.min(f, (totalLen - s) / rampEndLen);
    return g + 0.06 + (deckY - 0.06) * f;
  };

  const halfW = width * 0.5;
  const deckA = style === "stage1" ? COL.weatheredTimber : COL.cedarDeckA;
  const deckB = style === "stage1" ? COL.weatheredTimberDark : COL.cedarDeckB;
  const beamCol = style === "stage1" ? COL.slateBluePost : COL.darkTimber;

  // Compute true mitered left/right vertex offsets at every polyline vertex
  const leftV: THREE.Vector3[] = [];
  const rightV: THREE.Vector3[] = [];
  const centerY: number[] = [];

  for (let i = 0; i < pts.length; i++) {
    const [cx, cz] = pts[i];
    const y = evalY(cumLen[i], cx, cz);
    centerY.push(y);

    let nx = 0;
    let nz = 0;
    if (i === 0) {
      const dx = pts[1][0] - cx;
      const dz = pts[1][1] - cz;
      const l = Math.hypot(dx, dz) || 1;
      nx = -dz / l;
      nz = dx / l;
    } else if (i === pts.length - 1) {
      const dx = cx - pts[i - 1][0];
      const dz = cz - pts[i - 1][1];
      const l = Math.hypot(dx, dz) || 1;
      nx = -dz / l;
      nz = dx / l;
    } else {
      const dx1 = cx - pts[i - 1][0];
      const dz1 = cz - pts[i - 1][1];
      const l1 = Math.hypot(dx1, dz1) || 1;
      const n1x = -dz1 / l1;
      const n1z = dx1 / l1;

      const dx2 = pts[i + 1][0] - cx;
      const dz2 = pts[i + 1][1] - cz;
      const l2 = Math.hypot(dx2, dz2) || 1;
      const n2x = -dz2 / l2;
      const n2z = dx2 / l2;

      let mx = n1x + n2x;
      let mz = n1z + n2z;
      const ml = Math.hypot(mx, mz);
      if (ml < 0.01) {
        nx = n1x;
        nz = n1z;
      } else {
        mx /= ml;
        mz /= ml;
        const dot = Math.max(0.45, mx * n1x + mz * n1z);
        const miterScale = Math.min(1.65, 1 / dot);
        nx = mx * miterScale;
        nz = mz * miterScale;
      }
    }

    leftV.push(new THREE.Vector3(cx + nx * halfW, y, cz + nz * halfW));
    rightV.push(new THREE.Vector3(cx - nx * halfW, y, cz - nz * halfW));
  }

  // Build watertight continuous mitered timber deck (subdivided along each span for subtle plank tone variation!)
  const thick = 0.14;
  let plankIdx = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const l0 = leftV[i];
    const r0 = rightV[i];
    const l1 = leftV[i + 1];
    const r1 = rightV[i + 1];
    const segLen = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    const steps = Math.max(2, Math.round(segLen / 0.55));

    for (let k = 0; k < steps; k++) {
      const u0 = k / steps;
      const u1 = (k + 1) / steps;
      const aL = l0.clone().lerp(l1, u0);
      const aR = r0.clone().lerp(r1, u0);
      const bL = l0.clone().lerp(l1, u1);
      const bR = r0.clone().lerp(r1, u1);
      const col = plankIdx++ % 2 === 0 ? deckA : deckB;
      // Top deck face + outer side skirts (watertight solid deck slab!)
      parts.push(
        quadFace(aL, aR, bR, bL, col),
        quadFace(aL, bL, bL.clone().add(new THREE.Vector3(0, -thick, 0)), aL.clone().add(new THREE.Vector3(0, -thick, 0)), beamCol),
        quadFace(aR, aR.clone().add(new THREE.Vector3(0, -thick, 0)), bR.clone().add(new THREE.Vector3(0, -thick, 0)), bR, beamCol)
      );
    }

    // Twin continuous support legs at vertices down to terrain
    for (const edgePt of [l0, r0]) {
      const gy = sampleBaseTerrainHeight(edgePt.x, edgePt.z);
      const h = Math.max(0.15, edgePt.y - thick - gy);
      parts.push(box(0.15, h, 0.15, beamCol, { tx: edgePt.x, ty: gy + h * 0.5, tz: edgePt.z }));
    }
    if (i === pts.length - 2) {
      for (const edgePt of [l1, r1]) {
        const gy = sampleBaseTerrainHeight(edgePt.x, edgePt.z);
        const h = Math.max(0.15, edgePt.y - thick - gy);
        parts.push(box(0.15, h, 0.15, beamCol, { tx: edgePt.x, ty: gy + h * 0.5, tz: edgePt.z }));
      }
    }

    // Continuous mitered balustrades along exact shared leftV / rightV vertices!
    if (style === "stage1") {
      addVerticalPicketRail(parts, l0.x, l0.y, l0.z, l1.x, l1.y, l1.z, 0.96, COL.slateBluePost, COL.weatheredTimber, true);
      addVerticalPicketRail(parts, r0.x, r0.y, r0.z, r1.x, r1.y, r1.z, 0.96, COL.slateBluePost, COL.weatheredTimber, true);
    } else {
      addRailSegment(parts, l0.x, l0.y, l0.z, l1.x, l1.y, l1.z, 0.95, 1.5, COL.darkTimber, COL.handrail);
      addRailSegment(parts, r0.x, r0.y, r0.z, r1.x, r1.y, r1.z, 0.95, 1.5, COL.darkTimber, COL.handrail);
    }
  }
}

/** Add a straight staircase with twin stringers, treads, and side rails. */
function addTimberStairs(
  parts: THREE.BufferGeometry[],
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number,
  width = 1.4,
  railColor = COL.stainlessSteel
) {
  const len = Math.hypot(x2 - x1, z2 - z1);
  const steps = Math.max(4, Math.round(Math.abs(y2 - y1) / 0.22));
  const yaw = Math.atan2(-(z2 - z1), x2 - x1);
  const nx = -(z2 - z1) / (len || 1);
  const nz = (x2 - x1) / (len || 1);

  for (const side of [-1, 1]) {
    const off = side * (width * 0.5 - 0.06);
    parts.push(
      beamBetween(
        new THREE.Vector3(x1 + nx * off, y1, z1 + nz * off),
        new THREE.Vector3(x2 + nx * off, y2, z2 + nz * off),
        0.16, COL.darkTimber, 4
      ),
      beamBetween(
        new THREE.Vector3(x1 + nx * off, y1 + 0.88, z1 + nz * off),
        new THREE.Vector3(x2 + nx * off, y2 + 0.88, z2 + nz * off),
        0.055, railColor, 6
      ),
      box(0.09, 0.9, 0.09, COL.slateBluePost, { tx: x1 + nx * off, ty: y1 + 0.45, tz: z1 + nz * off }),
      box(0.09, 0.9, 0.09, COL.slateBluePost, { tx: x2 + nx * off, ty: y2 + 0.45, tz: z2 + nz * off })
    );
  }
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) / steps;
    const tx = x1 + (x2 - x1) * t;
    const ty = y1 + (y2 - y1) * t;
    const tz = z1 + (z2 - z1) * t;
    parts.push(box(0.28, 0.07, width - 0.1, COL.weatheredTimber, { tx, ty, tz, ry: yaw }));
  }
}

/** Add a flat-shaded low-poly chute slide between top (x1,y1,z1) and ground (x2,y2,z2). */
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
    // Yellow top U-grab bar at entry
    const barPos = a.clone().add(new THREE.Vector3(0, 0.72, 0));
    parts.push(box(0.08, 0.08, width * 0.9, COL.toddlerYellow, { tx: barPos.x, ty: barPos.y, tz: barPos.z, ry: Math.atan2(-dir.z, dir.x) }));
  }
}

/**
 * Build the curved east modular perforated tile ramp (`way/1559432842`) as a smooth,
 * mitered neutral-grey tile ribbon with the bright-yellow retaining wall & stainless
 * handrail on the INNER (WEST / sandpit) edge and black pool-picket fence + 6 sage
 * gumleaf plaques on the OUTER (EAST) edge!
 */
function addCurvedEastTileRamp(parts: THREE.BufferGeometry[], pts: Pt2[], width: number) {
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
    // pts run south-to-north (dz < 0), so (dz/l, -dx/l) points WEST (inward toward sandpit)!
    const inX = dz / l;
    const inZ = -dx / l;
    const y = sampleBaseTerrainHeight(cx, cz) + 0.11;
    westV.push(new THREE.Vector3(cx + inX * halfW, y, cz + inZ * halfW));
    eastV.push(new THREE.Vector3(cx - inX * halfW, y, cz - inZ * halfW));
    wallV.push(new THREE.Vector3(cx + inX * (halfW + 0.18), y, cz + inZ * (halfW + 0.18)));
    fenceV.push(new THREE.Vector3(cx - inX * (halfW + 0.16), y, cz - inZ * (halfW + 0.16)));
  }

  for (let i = 0; i < pts.length - 1; i++) {
    // Smooth mitered medium-grey modular tile ramp surface (no giant clown stripes!)
    parts.push(quadFace(westV[i], eastV[i], eastV[i + 1], westV[i + 1], i % 2 === 0 ? 0x6c7278 : 0x62686e));

    // Subtle small scattered accent tiles embedded flush
    const mid = westV[i].clone().add(eastV[i]).add(westV[i + 1]).add(eastV[i + 1]).multiplyScalar(0.25);
    const accCol = COL.mosaicColors[(i * 2 + 2) % COL.mosaicColors.length];
    parts.push(box(0.42, 0.02, 0.42, accCol, { tx: mid.x, ty: mid.y + 0.012, tz: mid.z }));

    // INNER (WEST / sandpit) bright-yellow painted concrete retaining wall + brushed stainless handrail!
    const wA = wallV[i];
    const wB = wallV[i + 1];
    const wLen = Math.hypot(wB.x - wA.x, wB.z - wA.z);
    const wYaw = Math.atan2(-(wB.z - wA.z), wB.x - wA.x);
    const wMid = wA.clone().add(wB).multiplyScalar(0.5);
    parts.push(
      box(wLen + 0.1, 0.58, 0.24, COL.wallYellow, { tx: wMid.x, ty: wMid.y + 0.22, tz: wMid.z, ry: wYaw }),
      beamBetween(
        new THREE.Vector3(wA.x, wA.y + 0.85, wA.z),
        new THREE.Vector3(wB.x, wB.y + 0.85, wB.z),
        0.055,
        COL.stainlessSteel,
        6
      )
    );

    // OUTER (EAST) black pool-picket fence + 6 sage-green laser-cut gumleaf plaques mounted directly on top rail!
    const fA = fenceV[i];
    const fB = fenceV[i + 1];
    addVerticalPicketRail(parts, fA.x, fA.y - 0.06, fA.z, fB.x, fB.y - 0.06, fB.z, 1.02, COL.blackSteel, COL.blackSteel, false);
    if (i >= 1 && i <= 6) {
      const fMid = fA.clone().add(fB).multiplyScalar(0.5);
      const fYaw = Math.atan2(-(fB.z - fA.z), fB.x - fA.x);
      parts.push(box(1.0, 0.42, 0.07, COL.gumLeafPlaque, { tx: fMid.x, ty: fMid.y + 1.12, tz: fMid.z, ry: fYaw }));
    }
  }
}

/** Add a solid 0.10m-thick curved barrel-vault corrugated roof (ZERO coplanar Z-fighting!). */
function addBarrelVaultRoof(
  parts: THREE.BufferGeometry[],
  ring: Pt2[],
  roofY: number,
  topColor: number,
  underColor: number,
  archRise = 0.85
) {
  if (ring.length < 4) return;
  const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length;
  const cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  const eaves = ring.map(([x, z]) => {
    const vx = x - cx;
    const vz = z - cz;
    const l = Math.hypot(vx, vz) || 1;
    return new THREE.Vector3(x + (vx / l) * 0.52, roofY, z + (vz / l) * 0.52);
  });
  const segs = 5;
  const thick = 0.11;
  for (let i = 0; i < segs; i++) {
    const u0 = i / segs;
    const u1 = (i + 1) / segs;
    const h0 = Math.sin(u0 * Math.PI) * archRise;
    const h1 = Math.sin(u1 * Math.PI) * archRise;
    const a0 = eaves[0].clone().lerp(eaves[1], u0).add(new THREE.Vector3(0, h0, 0));
    const a1 = eaves[0].clone().lerp(eaves[1], u1).add(new THREE.Vector3(0, h1, 0));
    const b0 = eaves[3].clone().lerp(eaves[2], u0).add(new THREE.Vector3(0, h0, 0));
    const b1 = eaves[3].clone().lerp(eaves[2], u1).add(new THREE.Vector3(0, h1, 0));
    // Solid thickness offset downward cleanly so top & bottom faces NEVER z-fight!
    const a0d = a0.clone().add(new THREE.Vector3(0, -thick, 0));
    const a1d = a1.clone().add(new THREE.Vector3(0, -thick, 0));
    const b0d = b0.clone().add(new THREE.Vector3(0, -thick, 0));
    const b1d = b1.clone().add(new THREE.Vector3(0, -thick, 0));
    parts.push(
      quadFace(a0, a1, b1, b0, topColor),
      quadFace(b0d, b1d, a1d, a0d, underColor),
      // End gable fascia strips
      quadFace(a0, a1, a1d, a0d, underColor),
      quadFace(b1, b0, b0d, b1d, underColor)
    );
  }
  for (let i = 0; i < 4; i++) {
    parts.push(beamBetween(eaves[i], eaves[(i + 1) % 4], 0.14, underColor, 4));
  }
}

/** Add a raised fort / shelter anchored relative to local terrain height. */
function addStage1Fort(
  parts: THREE.BufferGeometry[],
  poly: Pt2[],
  relDeckY: number,
  relRoofY: number,
  roofHex: number,
  trimHex: number,
  variant: "main_arched" | "log_tower" | "nw_shelter"
) {
  const n =
    poly.length > 1 && Math.hypot(poly[0][0] - poly[poly.length - 1][0], poly[0][1] - poly[poly.length - 1][1]) < 0.05
      ? poly.length - 1
      : poly.length;
  if (n < 3) return;
  const ring = poly.slice(0, n);
  let cx = 0;
  let cz = 0;
  for (const [x, z] of ring) {
    cx += x;
    cz += z;
  }
  cx /= n;
  cz /= n;
  const baseG = sampleBaseTerrainHeight(cx, cz);
  const deckY = baseG + relDeckY;
  const roofY = baseG + relRoofY;

  // Columns
  for (const [x, z] of ring) {
    const gy = sampleBaseTerrainHeight(x, z);
    const h = roofY - gy;
    if (variant === "log_tower") {
      // 4 massive debarked natural timber log posts (Scouts A & B!)
      parts.push(cyl(0.22, 0.27, h, 8, COL.warmLog, { tx: x, ty: gy + h * 0.5, tz: z }));
    } else if (variant === "nw_shelter") {
      // Brown-stained square timber posts in galvanised steel U-shoes
      parts.push(
        box(0.22, h, 0.22, COL.cedarDeckB, { tx: x, ty: gy + h * 0.5, tz: z }),
        box(0.27, 0.26, 0.27, COL.galvSteel, { tx: x, ty: gy + 0.13, tz: z })
      );
    } else {
      // Dark steel round columns
      parts.push(cyl(0.14, 0.16, h, 7, COL.charcoalSteel, { tx: x, ty: gy + h * 0.5, tz: z }));
    }
  }

  // Elevated deck & balustrade (or slab floor + vertical slat half-walls for NW shelter)
  if (variant === "nw_shelter") {
    // Concrete floor pad at ground level + vertical timber slat lower infill on 2 back sides
    const centerF = new THREE.Vector3(cx, baseG + 0.06, cz);
    for (let i = 0; i < n; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % n];
      parts.push(
        triFace(centerF, new THREE.Vector3(a[0], baseG + 0.06, a[1]), new THREE.Vector3(b[0], baseG + 0.06, b[1]), 0xc5c4bc)
      );
      if (i === 0 || i === 3) {
        addVerticalPicketRail(parts, a[0], baseG + 0.06, a[1], b[0], baseG + 0.06, b[1], 1.15, COL.cedarDeckB, COL.cedarDeckA, false);
      }
    }
    // Two internal timber-slat picnic tables
    for (const off of [-1.25, 1.25]) {
      const tx = cx + off * 0.85;
      const tz = cz + off * 0.55;
      parts.push(
        box(2.0, 0.09, 0.85, COL.cedarDeckA, { tx, ty: baseG + 0.78, tz, ry: -0.52 }),
        box(2.0, 0.07, 0.28, COL.cedarDeckA, { tx: tx - 0.32, ty: baseG + 0.45, tz: tz + 0.56, ry: -0.52 }),
        box(2.0, 0.07, 0.28, COL.cedarDeckA, { tx: tx + 0.32, ty: baseG + 0.45, tz: tz - 0.56, ry: -0.52 })
      );
    }
    // Attached flat SE BBQ awning + double stainless steel electric BBQ cabinet (Scout B!)
    const ax = cx + 2.9;
    const az = cz + 2.8;
    parts.push(
      box(3.4, 0.14, 2.6, trimHex, { tx: ax, ty: baseG + 2.75, tz: az, ry: -0.52 }),
      box(0.14, 2.75, 0.14, COL.cedarDeckB, { tx: ax + 1.4, ty: baseG + 1.38, tz: az + 0.5 }),
      box(0.14, 2.75, 0.14, COL.cedarDeckB, { tx: ax + 0.2, ty: baseG + 1.38, tz: az + 1.6 }),
      // Double stainless steel BBQ cabinet
      box(1.9, 0.92, 0.85, COL.stainlessSteel, { tx: ax - 0.1, ty: baseG + 0.5, tz: az + 0.1, ry: -0.52 }),
      box(0.7, 0.06, 0.55, COL.blackSteel, { tx: ax - 0.45, ty: baseG + 0.98, tz: az - 0.1, ry: -0.52 }),
      box(0.7, 0.06, 0.55, COL.blackSteel, { tx: ax + 0.25, ty: baseG + 0.98, tz: az + 0.3, ry: -0.52 })
    );
  } else {
    const centerD = new THREE.Vector3(cx, deckY, cz);
    for (let i = 0; i < n; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % n];
      parts.push(
        triFace(centerD, new THREE.Vector3(a[0], deckY, a[1]), new THREE.Vector3(b[0], deckY, b[1]), COL.weatheredTimber),
        beamBetween(
          new THREE.Vector3(a[0], deckY - 0.16, a[1]),
          new THREE.Vector3(b[0], deckY - 0.16, b[1]),
          0.2,
          COL.darkTimber,
          4
        )
      );
      if (i !== 2) {
        addVerticalPicketRail(
          parts,
          a[0], deckY, a[1],
          b[0], deckY, b[1],
          0.95,
          COL.blackSteel,
          variant === "main_arched" ? COL.blackSteel : COL.weatheredTimber,
          false
        );
      }
    }
  }

  // Roofs
  if (variant === "main_arched") {
    addBarrelVaultRoof(parts, ring, roofY, COL.creamRoof, COL.charcoalSteel, 0.95);
    // Sage-green moulded rock-climbing wall w/ coloured holds on SE face
    parts.push(
      box(2.5, 2.1, 0.18, COL.sageWall, { tx: cx + 1.8, ty: baseG + 1.05, tz: cz + 4.3, ry: -0.22, rz: -0.14 }),
      box(0.18, 0.15, 0.22, COL.toddlerYellow, { tx: cx + 1.4, ty: baseG + 0.85, tz: cz + 4.45 }),
      box(0.18, 0.15, 0.22, COL.panelRed, { tx: cx + 2.1, ty: baseG + 1.35, tz: cz + 4.28 }),
      box(0.18, 0.15, 0.22, COL.tunnelBlue, { tx: cx + 1.7, ty: baseG + 1.7, tz: cz + 4.32 })
    );
    // Under-deck features (Scouts A, B, C, E!): 2 blue crawl tunnels, red play panel, sage cubby, tan "3" wall & PVC sensory dial wall
    parts.push(
      cyl(0.42, 0.42, 1.9, 8, COL.tunnelBlue, { tx: cx - 1.1, ty: baseG + 0.48, tz: cz + 0.9, rx: Math.PI / 2, rz: 0.22 }),
      cyl(0.42, 0.42, 1.9, 8, COL.tunnelBlue, { tx: cx + 0.3, ty: baseG + 0.48, tz: cz + 1.3, rx: Math.PI / 2, rz: -0.15 }),
      box(1.5, 1.1, 0.12, COL.panelRed, { tx: cx + 2.2, ty: baseG + 0.58, tz: cz - 1.2, ry: 0.22 }),
      box(1.6, 1.15, 0.12, COL.sageWall, { tx: cx - 2.3, ty: baseG + 0.6, tz: cz - 1.8, ry: -0.22 }),
      box(1.4, 1.15, 0.12, COL.playBeige, { tx: cx - 2.1, ty: baseG + 0.6, tz: cz + 2.0, ry: -0.22 }),
      // Tan sensory wall w/ white PVC talking pipes & circular dial faceplate
      box(1.8, 1.1, 0.12, COL.playBeige, { tx: cx + 0.2, ty: baseG + 0.58, tz: cz - 3.6, ry: -0.15 }),
      cyl(0.05, 0.05, 0.95, 5, 0xf2f2ec, { tx: cx - 0.3, ty: baseG + 0.68, tz: cz - 3.7 }),
      cyl(0.05, 0.05, 0.85, 5, 0xf2f2ec, { tx: cx + 0.1, ty: baseG + 0.62, tz: cz - 3.7 }),
      cyl(0.18, 0.18, 0.06, 8, COL.charcoalSteel, { tx: cx + 0.55, ty: baseG + 0.78, tz: cz - 3.7, rx: Math.PI / 2 })
    );
  } else if (variant === "log_tower") {
    addBarrelVaultRoof(parts, ring, roofY, COL.creamRoof, COL.creamTrim, 0.65);
    // Orange knotted-rope climbing net & yellow U-grab rail (Scout B!)
    for (let r = 0; r < 4; r++) {
      const y = baseG + 0.45 + r * 0.42;
      parts.push(beamBetween(new THREE.Vector3(cx - 1.2, y, cz + 1.65), new THREE.Vector3(cx + 0.8, y, cz + 1.65), 0.055, COL.ropeOrange, 4));
    }
    for (let c = 0; c < 4; c++) {
      const x = cx - 1.0 + c * 0.6;
      parts.push(beamBetween(new THREE.Vector3(x, baseG + 0.3, cz + 1.65), new THREE.Vector3(x, baseG + 1.85, cz + 1.65), 0.055, COL.ropeOrange, 4));
    }
    parts.push(box(1.1, 0.09, 0.09, COL.toddlerYellow, { tx: cx, ty: deckY + 0.9, tz: cz + 1.65 }));
  } else {
    // Pale sage-green / cream hipped corrugated roof w/ fascia trim
    const eaves = ring.map(([x, z]) => {
      const vx = x - cx;
      const vz = z - cz;
      const l = Math.hypot(vx, vz) || 1;
      return new THREE.Vector3(x + (vx / l) * 0.55, roofY, z + (vz / l) * 0.55);
    });
    const apex = new THREE.Vector3(cx, roofY + 1.55, cz);
    for (let i = 0; i < n; i++) {
      const a = eaves[i];
      const b = eaves[(i + 1) % n];
      parts.push(triFace(apex, a, b, roofHex), beamBetween(a, b, 0.16, trimHex, 4));
    }
  }
}

/**
 * Iconic eucalyptus leaf canopies: sunlit mint-sage top blade + dark olive-charcoal
 * ribbed skeleton underside on tall slate-blue angled steel stem poles (Scouts A & B!).
 */
function addLeafCanopy(parts: THREE.BufferGeometry[], x: number, z: number, rotY: number, scale = 1.0, height = 3.15) {
  const gy = sampleBaseTerrainHeight(x, z);
  const topY = gy + height;
  const shape = new THREE.Shape();
  shape.moveTo(0, -1.9 * scale);
  shape.quadraticCurveTo(1.5 * scale, -0.55 * scale, 1.0 * scale, 1.3 * scale);
  shape.quadraticCurveTo(0.2 * scale, 2.25 * scale, -0.35 * scale, 1.95 * scale);
  shape.quadraticCurveTo(-1.3 * scale, 0.4 * scale, 0, -1.9 * scale);

  const gTop = new THREE.ShapeGeometry(shape, 5);
  gTop.rotateX(-Math.PI / 2);
  gTop.rotateZ(0.11);
  parts.push(paint(gTop, COL.leafTop, { tx: x, ty: topY, tz: z, ry: rotY }));

  const gBot = new THREE.ShapeGeometry(shape, 5);
  gBot.rotateX(Math.PI / 2);
  gBot.rotateZ(0.11);
  parts.push(paint(gBot, COL.leafDark, { tx: x, ty: topY - 0.08, tz: z, ry: rotY }));

  // Dark olive-charcoal central spine beam + 4 transverse curved rib strips
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  const loc = (lx: number, ly: number, lz: number) =>
    new THREE.Vector3(x + lx * cos + lz * sin, topY + ly, z - lx * sin + lz * cos);
  parts.push(beamBetween(loc(0, -0.1, -1.75 * scale), loc(0, -0.02, 1.8 * scale), 0.13, COL.leafDark, 5));
  for (let i = 0; i < 4; i++) {
    const lz = (-1.1 + i * 0.78) * scale;
    const span = (1.15 - Math.abs(i - 1.5) * 0.25) * scale;
    parts.push(beamBetween(loc(-span, -0.12, lz), loc(span, -0.08, lz), 0.075, COL.leafDark, 4));
  }

  // Tall slate-blue/charcoal angled steel stem pole
  parts.push(
    beamBetween(
      new THREE.Vector3(x - Math.sin(rotY) * 0.35, gy, z - Math.cos(rotY) * 0.35),
      new THREE.Vector3(x, topY - 0.05, z),
      0.16,
      COL.slateBluePost,
      6
    )
  );
}

/** Helper: build a tensioned shade sail with concave catenary-curved edges between corners. */
function addCatenarySail(
  parts: THREE.BufferGeometry[],
  corners: THREE.Vector3[],
  color: number,
  sag = 0.24,
  edgePull = 0.14
) {
  const n = corners.length;
  const center = new THREE.Vector3();
  for (const c of corners) center.add(c);
  center.multiplyScalar(1 / n);
  center.y -= sag;

  for (let i = 0; i < n; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % n];
    // Pull edge midpoint inward toward center for authentic concave tensioned catenary silhouette!
    const mid = a.clone().add(b).multiplyScalar(0.5);
    mid.lerp(center, edgePull);
    parts.push(
      triFace(a, mid, center, color),
      triFace(mid, b, center, color)
    );
  }
}

/**
 * Exact Stage 1 three overlapping concave catenary-edged shade sails (matching Nearmap butterfly!).
 * Staggered heights with real tensioned inward edge curves — zero pyramid tent & zero walkway clashes!
 */
function addStage1ShadeSails(parts: THREE.BufferGeometry[], cableParts: THREE.BufferGeometry[]) {
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  // Sail 1: West Emerald Green Triangle
  const wA = v(-8.2, 3.6, -2.0);
  const wB = v(-0.6, 4.15, -5.8);
  const wC = v(-1.4, 4.25, 1.5);
  addCatenarySail(parts, [wA, wB, wC], COL.sailGreenW, 0.22, 0.16);

  // Sail 2: NE Ocean Teal Quad (staggered +0.35m higher so overlap is crisp!)
  const tA = v(-0.2, 4.55, -5.6);
  const tB = v(8.0, 3.85, -1.6);
  const tC = v(8.4, 4.1, 4.0);
  const tD = v(-1.0, 4.65, 1.6);
  addCatenarySail(parts, [tA, tB, tC, tD], COL.sailTealNE, 0.26, 0.14);

  // Sail 3: SE Lime-Emerald Triangle
  const sA = v(-1.2, 4.0, 1.8);
  const sB = v(8.2, 3.75, 4.2);
  const sC = v(0.4, 3.55, 9.8);
  addCatenarySail(parts, [sA, sB, sC], COL.sailGreenSE, 0.22, 0.16);

  // Clean black perimeter masts + shared central mast (all clear of walkways!)
  for (const pt of [wA, tA, tB, tC, sC, tD]) {
    const gy = sampleBaseTerrainHeight(pt.x, pt.z);
    const h = pt.y - gy + 0.15;
    parts.push(
      cyl(0.1, 0.12, h, 6, COL.blackSteel, { tx: pt.x, ty: gy + h * 0.5, tz: pt.z }),
      cyl(0.22, 0.24, 0.14, 6, 0x9aa4ad, { tx: pt.x, ty: gy + 0.07, tz: pt.z })
    );
    if (pt !== tD) {
      cableParts.push(beamBetween(pt, pt.clone().lerp(tD, 0.14), 0.032, COL.darkSteel, 4));
    }
  }
}

/** Street-View-verified Stage 1 ground-level craft features (cleanly placed, zero overlap!). */
function addStage1GroundCraft(parts: THREE.BufferGeometry[]) {
  // 1. Low Toddler Timber Fort in open SE sand zone (-6.5, 11.2): corrugated sage skirt, bench, bright yellow slide, rope ramp!
  {
    const tx = -6.5;
    const tz = 11.2;
    const gy = sampleBaseTerrainHeight(tx, tz);
    parts.push(
      box(3.0, 0.16, 2.6, COL.weatheredTimber, { tx, ty: gy + 0.9, tz }),
      box(2.94, 0.86, 2.54, COL.sageWall, { tx, ty: gy + 0.43, tz }),
      box(1.5, 0.1, 0.4, COL.warmLog, { tx: tx - 0.3, ty: gy + 0.46, tz: tz + 1.5 })
    );
    addVerticalPicketRail(parts, tx - 1.45, gy + 0.9, tz - 1.25, tx + 1.45, gy + 0.9, tz - 1.25, 0.8, COL.weatheredTimberDark, COL.weatheredTimber, false);
    addVerticalPicketRail(parts, tx + 1.45, gy + 0.9, tz - 1.25, tx + 1.45, gy + 0.9, tz + 1.25, 0.8, COL.weatheredTimberDark, COL.weatheredTimber, false);
    addStraightSlide(parts, tx - 1.45, gy + 0.9, tz + 0.15, tx - 3.45, gy + 0.12, tz + 0.15, 0.72, COL.toddlerYellow, false);
    // Braided cream rope handrail ramp heading north
    parts.push(
      box(1.05, 0.1, 2.2, COL.weatheredTimber, { tx: tx + 0.4, ty: gy + 0.46, tz: tz - 2.2, rx: 0.32 }),
      beamBetween(new THREE.Vector3(tx - 0.08, gy + 1.45, tz - 1.2), new THREE.Vector3(tx - 0.08, gy + 0.78, tz - 3.2), 0.07, COL.ropeCream, 5),
      beamBetween(new THREE.Vector3(tx + 0.88, gy + 1.45, tz - 1.2), new THREE.Vector3(tx + 0.88, gy + 0.78, tz - 3.2), 0.07, COL.ropeCream, 5)
    );
  }

  // 2. Sensory posts w/ red funnel talking tubes + purple-post hammock swing + yellow sand digger
  for (const [px, pz, postCol] of [
    [1.8, -5.0, COL.purplePost],
    [2.1, -3.2, COL.sageSlide],
    [-21.2, 13.8, COL.purplePost],
  ] as Array<[number, number, number]>) {
    const gy = sampleBaseTerrainHeight(px, pz);
    parts.push(
      cyl(0.08, 0.09, 1.55, 6, postCol, { tx: px, ty: gy + 0.78, tz: pz }),
      cyl(0.11, 0.11, 0.1, 6, COL.limeCap, { tx: px, ty: gy + 1.58, tz: pz }),
      cyl(0.14, 0.06, 0.18, 6, COL.panelRed, { tx: px + 0.12, ty: gy + 1.15, tz: pz, rz: -Math.PI / 2 })
    );
  }

  // Standalone yellow/black woven hammock swing on two purple posts with lime caps (-17.2, 16.5)
  {
    const hx = -17.2;
    const hz = 16.5;
    const gy = sampleBaseTerrainHeight(hx, hz);
    parts.push(
      cyl(0.1, 0.11, 2.25, 6, COL.purplePost, { tx: hx - 1.55, ty: gy + 1.12, tz: hz }),
      cyl(0.12, 0.12, 0.1, 6, COL.limeCap, { tx: hx - 1.55, ty: gy + 2.28, tz: hz }),
      cyl(0.1, 0.11, 2.25, 6, COL.purplePost, { tx: hx + 1.55, ty: gy + 1.12, tz: hz }),
      cyl(0.12, 0.12, 0.1, 6, COL.limeCap, { tx: hx + 1.55, ty: gy + 2.28, tz: hz }),
      box(2.35, 0.09, 0.9, COL.toddlerYellow, { tx: hx, ty: gy + 0.75, tz: hz }),
      box(2.2, 0.11, 0.4, COL.blackSteel, { tx: hx, ty: gy + 0.76, tz: hz }),
      beamBetween(new THREE.Vector3(hx - 1.5, gy + 1.7, hz), new THREE.Vector3(hx - 1.1, gy + 0.78, hz), 0.04, COL.blackSteel, 4),
      beamBetween(new THREE.Vector3(hx + 1.5, gy + 1.7, hz), new THREE.Vector3(hx + 1.1, gy + 0.78, hz), 0.04, COL.blackSteel, 4)
    );
  }

  // Pale yellow sand digger (-14.2, 16.6)
  {
    const dx = -14.2;
    const dz = 16.6;
    const gy = sampleBaseTerrainHeight(dx, dz);
    parts.push(
      cyl(0.08, 0.1, 0.75, 6, COL.toddlerYellow, { tx: dx, ty: gy + 0.38, tz: dz }),
      box(0.45, 0.12, 0.38, COL.toddlerYellow, { tx: dx, ty: gy + 0.75, tz: dz }),
      beamBetween(new THREE.Vector3(dx, gy + 0.75, dz), new THREE.Vector3(dx + 0.95, gy + 1.15, dz), 0.06, COL.blackSteel, 4),
      beamBetween(new THREE.Vector3(dx + 0.95, gy + 1.15, dz), new THREE.Vector3(dx + 1.4, gy + 0.55, dz), 0.06, COL.blackSteel, 4),
      box(0.28, 0.24, 0.26, COL.blackSteel, { tx: dx + 1.45, ty: gy + 0.48, tz: dz })
    );
  }

  // Curved timber-slat bench w/ ribbed sage-green base cladding + red sand-digger chutes
  {
    const bx = -2.2;
    const bz = -16.8;
    const gy = sampleBaseTerrainHeight(bx, bz);
    parts.push(
      box(3.4, 0.45, 0.55, COL.sageWall, { tx: bx, ty: gy + 0.22, tz: bz, ry: 0.35 }),
      box(3.5, 0.09, 0.62, COL.cedarDeckA, { tx: bx, ty: gy + 0.48, tz: bz, ry: 0.35 }),
      box(0.32, 0.85, 0.32, COL.panelRed, { tx: -0.4, ty: gy + 0.42, tz: -14.2, rz: 0.25 }),
      box(0.32, 0.85, 0.32, COL.panelRed, { tx: 1.0, ty: gy + 0.42, tz: -15.0, rz: -0.25 })
    );
  }

  // 3. Cleanly Placed Mosaic Tile Entry Plaza + Twin-Post Musical Chimes (fine subtle tiles!)
  {
    const px = -6.4;
    const pz = 19.0;
    const py = sampleBaseTerrainHeight(px, pz) + 0.056;
    parts.push(cyl(2.15, 2.2, 0.03, 16, 0xc8c5ba, { tx: px, ty: py - 0.014, tz: pz }));
    // Fine 6x6 subtle grey/charcoal/cream mosaic with sparse terracotta & sky-blue accents
    const subtlePalette = [0x6e7378, 0x52575c, 0xd8d3c6, 0x6e7378, 0xc97444, 0x6e7378, 0x52575c, 0x6da3c8];
    for (let ix = 0; ix < 6; ix++) {
      for (let iz = 0; iz < 6; iz++) {
        const dx = (ix - 2.5) * 0.44;
        const dz = (iz - 2.5) * 0.44;
        if (Math.hypot(dx, dz) > 1.72) continue;
        const col = subtlePalette[(ix * 5 + iz * 3) % subtlePalette.length];
        parts.push(box(0.4, 0.022, 0.4, col, { tx: px + dx, ty: py + 0.008, tz: pz + dz }));
      }
    }
    const gy = sampleBaseTerrainHeight(px, pz);
    // Twin square timber-post musical chimes panel
    parts.push(
      box(0.14, 1.55, 0.14, COL.cedarDeckB, { tx: px - 0.8, ty: gy + 0.78, tz: pz - 1.4 }),
      box(0.14, 1.55, 0.14, COL.cedarDeckB, { tx: px + 0.8, ty: gy + 0.78, tz: pz - 1.4 }),
      box(1.75, 0.14, 0.12, COL.cedarDeckB, { tx: px, ty: gy + 1.48, tz: pz - 1.4 })
    );
    for (let i = 0; i < 6; i++) {
      const h = 0.72 + (i % 3) * 0.16;
      parts.push(cyl(0.04, 0.04, h, 6, COL.stainlessSteel, { tx: px - 0.55 + i * 0.22, ty: gy + 0.95, tz: pz - 1.4 }));
    }
    // South gate twin black steel bollards & curved-top Wodonga rules sign
    parts.push(
      cyl(0.085, 0.085, 0.92, 6, COL.blackSteel, { tx: px + 2.2, ty: gy + 0.46, tz: pz + 0.9 }),
      cyl(0.085, 0.085, 0.92, 6, COL.blackSteel, { tx: px + 3.6, ty: gy + 0.46, tz: pz + 0.6 }),
      box(0.08, 1.45, 0.08, COL.blackSteel, { tx: px + 1.5, ty: gy + 0.72, tz: pz - 2.3 }),
      box(0.08, 1.45, 0.08, COL.blackSteel, { tx: px + 2.4, ty: gy + 0.72, tz: pz - 2.3 }),
      box(0.95, 0.85, 0.06, COL.blackSteel, { tx: px + 1.95, ty: gy + 1.25, tz: pz - 2.3 }),
      box(0.16, 0.85, 0.07, 0x4ca6e0, { tx: px + 2.32, ty: gy + 1.25, tz: pz - 2.3 })
    );
  }
}

/**
 * Exact Belvoir Park 7.3 m Monolith Climbing Tower (Official Wodonga 2023 photos — Scout F!):
 * - Charcoal steel frame, black perforated mesh, warm-brown vertical timber battens
 * - Golden wattle decorative motif, sage/olive-green & charcoal multi-tier roof
 * - Convex acrylic dome peep-hole + sage/olive-green lookout box
 * - Bright yellow lower perforated panels/climbing walls/tunnel portals
 * - BOTH enclosed curved tube slides in SAGE/OLIVE-GREEN!
 */
function addStage2MonolithTower(parts: THREE.BufferGeometry[], cx: number, cz: number, rotY: number) {
  const gy = sampleBaseTerrainHeight(cx, cz);
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  const loc = (lx: number, ly: number, lz: number) =>
    new THREE.Vector3(cx + lx * cos + lz * sin, gy + ly, cz - lx * sin + lz * cos);

  const hx = 1.85;
  const hz = 1.35;
  const h = 7.3;

  // Black/charcoal corner steel columns
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const p = loc(sx * hx, h * 0.5, sz * hz);
      parts.push(box(0.28, h, 0.28, COL.blackSteel, { tx: p.x, ty: p.y, tz: p.z, ry: rotY }));
    }
  }
  // 3 internal decks + dark perforated mesh upper enclosure
  for (const dy of [1.8, 3.7, 5.5]) {
    const p = loc(0, dy, 0);
    parts.push(box(hx * 2, 0.22, hz * 2, COL.cedarDeckA, { tx: p.x, ty: p.y, tz: p.z, ry: rotY }));
  }
  const upperMesh = loc(0, 4.9, 0);
  parts.push(box(hx * 1.92, 3.8, hz * 1.92, 0x353b40, { tx: upperMesh.x, ty: upperMesh.y, tz: upperMesh.z, ry: rotY }));

  // Warm-brown vertical timber batten cladding on corners/faces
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
  // Golden wattle decorative motif (yellow dots on sage leaf tabs)
  for (const [lx, ly] of [[-0.9, 4.2], [-0.45, 4.8], [0.2, 5.1], [0.75, 4.4]] as Pt2[]) {
    const p = loc(lx, ly, -hz - 0.12);
    parts.push(
      box(0.32, 0.22, 0.06, COL.monolithGreen, { tx: p.x, ty: p.y, tz: p.z, ry: rotY }),
      cyl(0.11, 0.11, 0.08, 6, COL.monolithYellow, { tx: p.x, ty: p.y + 0.05, tz: p.z, rx: Math.PI / 2 })
    );
  }
  // Clear convex acrylic dome peep-hole + sage/olive-green lookout box
  const pDome = loc(0, 5.3, hz + 0.16);
  parts.push(cyl(0.55, 0.55, 0.22, 10, 0xd8e2e6, { tx: pDome.x, ty: pDome.y, tz: pDome.z, rx: Math.PI / 2, ry: rotY }));
  const pLook = loc(hx + 0.35, 4.9, 0);
  parts.push(box(0.85, 1.35, 1.9, COL.monolithGreen, { tx: pLook.x, ty: pLook.y, tz: pLook.z, ry: rotY }));

  // Bright yellow lower play panels, climbing wall & tunnel portal
  const pLowF = loc(0, 1.15, -hz - 0.06);
  const pLowS = loc(hx + 0.06, 1.25, 0);
  parts.push(
    box(3.3, 1.85, 0.14, COL.monolithYellow, { tx: pLowF.x, ty: pLowF.y, tz: pLowF.z, ry: rotY }),
    box(0.14, 2.05, 2.35, COL.monolithYellow, { tx: pLowS.x, ty: pLowS.y, tz: pLowS.z, ry: rotY }),
    cyl(0.52, 0.52, 0.22, 8, COL.blackSteel, { tx: pLowF.x, ty: gy + 0.85, tz: pLowF.z, rx: Math.PI / 2, ry: rotY })
  );

  // Sloped/stepped multi-tier roof cap (sage/olive-green + dark charcoal)
  const pRoof1 = loc(-0.35, h + 0.18, 0);
  const pRoof2 = loc(0.95, h - 0.22, 0);
  parts.push(
    box(3.4, 0.26, 3.3, COL.monolithGreen, { tx: pRoof1.x, ty: pRoof1.y, tz: pRoof1.z, ry: rotY, rx: 0.15 }),
    box(2.1, 0.24, 3.0, COL.blackSteel, { tx: pRoof2.x, ty: pRoof2.y, tz: pRoof2.z, ry: rotY, rx: -0.1 })
  );

  // Smaller enclosed sage/olive-green curved tube slide descending NW onto landing pad
  const tubeTop = loc(-hx, 3.2, -0.3);
  const tubeEnd = loc(-6.9, 0.35, -1.6);
  addStraightSlide(parts, tubeTop.x, tubeTop.y, tubeTop.z, tubeEnd.x, tubeEnd.y, tubeEnd.z, 1.02, COL.monolithGreen, true);

  // 4 m twisted sage/olive-green enclosed tube slide descending SE w/ silver steel stanchions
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
      if (i % 4 === 0) {
        parts.push(beamBetween(prevPt, cur, 1.08, COL.charcoalSteel, 8));
      }
    }
    if (i === 5 || i === 10) {
      const sh = Math.max(0.2, py - 0.35 - gy);
      parts.push(cyl(0.1, 0.12, sh, 6, COL.galvSteel, { tx: px, ty: gy + sh * 0.5, tz: pz }));
    }
    prevPt = cur;
  }
  parts.push(cyl(0.16, 0.2, 4.2, 6, COL.galvSteel, { tx: spiralOrigin.x, ty: gy + 2.1, tz: spiralOrigin.z }));
}

/**
 * Official Park Warrior U-loop Ninja Course (Scout F + Researcher H!):
 * 1) 5 black/charcoal angled Quin Steps + timer/leaderboard sign
 * 2) Lane 1 (north): lime zig-zag monkey ladder + black cargo net + suspended lime balance beam
 * 3) East U-turn: 7 staggered black/grey mushroom-top stepping pillars + lime domes
 * 4) Lane 2 (south): curved dual-ring hoop rig + 4 angled lime grab bars + parallel dip bars
 */
function addNinjaWarriorCourse(parts: THREE.BufferGeometry[]) {
  // 5 angled black/charcoal Quin Steps with dark-grey non-slip treads
  for (let i = 0; i < 5; i++) {
    const sx = -97.2 + i * 1.15;
    const sz = i % 2 === 0 ? -41.4 : -39.6;
    const gy = sampleBaseTerrainHeight(sx, sz);
    parts.push(
      box(0.82, 0.62, 0.98, COL.ninjaBlack, { tx: sx, ty: gy + 0.32, tz: sz, rx: i % 2 === 0 ? 0.36 : -0.36 }),
      box(0.76, 0.08, 0.9, COL.ninjaTread, { tx: sx, ty: gy + 0.61, tz: sz, rx: i % 2 === 0 ? 0.36 : -0.36 })
    );
  }

  // Twin parallel overhead rigs (black cylindrical posts w/ lime caps + lime top rails!)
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
      // Lane 1: zig-zag lime rungs + cable-suspended lime balance beam
      for (let rx = xStart + 0.9; rx < xEnd; rx += 1.35) {
        const gy = sampleBaseTerrainHeight(rx, laneZ);
        parts.push(cyl(0.055, 0.055, 2.1, 5, COL.ninjaLime, { tx: rx, ty: gy + h - 0.1, tz: laneZ, rx: Math.PI / 2 }));
      }
      parts.push(box(5.6, 0.2, 0.26, COL.ninjaLime, { tx: -84.2, ty: sampleBaseTerrainHeight(-84.2, laneZ) + 0.42, tz: laneZ }));
    } else {
      // Lane 2 (return): 4 hanging lime angled grab bars + ring traverse + dip exit bars
      for (let i = 0; i < 4; i++) {
        const gx = -89.2 + i * 2.2;
        const gy = sampleBaseTerrainHeight(gx, laneZ);
        parts.push(
          cyl(0.032, 0.032, 0.72, 4, COL.ninjaBlack, { tx: gx, ty: gy + h - 0.42, tz: laneZ }),
          cyl(0.06, 0.06, 0.95, 5, COL.ninjaLime, { tx: gx, ty: gy + h - 0.85, tz: laneZ, rx: i % 2 === 0 ? 0.4 : -0.4 })
        );
      }
      // Parallel exit/dip bars
      for (const dz of [-0.45, 0.45]) {
        parts.push(box(3.2, 0.09, 0.09, COL.ninjaLime, { tx: -92.6, ty: sampleBaseTerrainHeight(-92.6, laneZ) + 1.05, tz: laneZ + dz }));
      }
    }
  }

  // East U-turn: 7 staggered black/grey mushroom-top stepping pillars + lime domes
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

  // Dual-post charcoal/lime timer & leaderboard sign at west entry
  {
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
}

/**
 * Twin parallel flying foxes (Official Wodonga 2023 photos — Scout F!):
 * Simple silver-grey galvanised steel cylindrical goalpost frames + mounded
 * green/black wet-pour rubber launch hillock + black circular pommel disc seat!
 */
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

    // Low-profile sloped bright-green & charcoal wet-pour rubber launch mound (no giant black discs!)
    parts.push(
      cyl(1.2, 1.85, 0.36, 10, COL.padGreen, { tx: x1, ty: g1 + 0.18, tz: z1 }),
      cyl(0.95, 1.25, 0.08, 10, COL.ninjaBlack, { tx: x1, ty: g1 + 0.39, tz: z1 })
    );

    // North Launch galvanised steel goalpost frame
    for (const side of [-1, 1]) {
      parts.push(
        cyl(0.11, 0.12, top1 - g1, 7, COL.galvSteel, {
          tx: x1 + nx * side * 1.15,
          ty: (top1 + g1) * 0.5,
          tz: z1 + nz * side * 1.15,
        })
      );
    }
    parts.push(
      beamBetween(
        new THREE.Vector3(x1 - nx * 1.2, top1, z1 - nz * 1.2),
        new THREE.Vector3(x1 + nx * 1.2, top1, z1 + nz * 1.2),
        0.16,
        COL.galvSteel,
        7
      )
    );

    // South Landing galvanised steel goalpost frame
    for (const side of [-1, 1]) {
      parts.push(
        cyl(0.11, 0.12, top2 - g2, 7, COL.galvSteel, {
          tx: x2 + nx * side * 1.05,
          ty: (top2 + g2) * 0.5,
          tz: z2 + nz * side * 1.05,
        })
      );
    }
    parts.push(
      beamBetween(
        new THREE.Vector3(x2 - nx * 1.1, top2, z2 - nz * 1.1),
        new THREE.Vector3(x2 + nx * 1.1, top2, z2 + nz * 1.1),
        0.15,
        COL.galvSteel,
        7
      )
    );

    // Overhead steel cable + grey trolley + black sheathed chain + black circular pommel seat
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

/** 6-rib Spider-Web Spatial Rope Dome at (-72.0, +6.0). */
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

/**
 * Tilted Spinny Dish + Official Wodonga Rope Snake/Viking Swing (Scout F!):
 * Twin silver-grey galvanised steel goalpost frames + crisscrossed black hangers
 * suspending a thick tan/beige braided rope beam!
 */
function addSpinnyDishAndSnakeSwing(parts: THREE.BufferGeometry[], cx: number, cz: number) {
  const gy = sampleBaseTerrainHeight(cx, cz);
  // Tilted spinny dish
  parts.push(
    cyl(0.18, 0.22, 0.45, 6, COL.charcoalSteel, { tx: cx, ty: gy + 0.22, tz: cz }),
    cyl(1.45, 1.35, 0.14, 12, COL.slideOrange, { tx: cx, ty: gy + 0.48, tz: cz, rx: 0.18, rz: -0.1 }),
    cyl(1.1, 1.1, 0.16, 12, COL.padGreen, { tx: cx, ty: gy + 0.5, tz: cz, rx: 0.18, rz: -0.1 })
  );

  // Twin galvanised steel goalpost frames + thick tan braided rope snake swing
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
  // 5 crisscrossed black chain/sheathed hanger pairs + thick tan braided rope beam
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

/** South fenced Liberty Swing Compound with open slatted pergola overhead grid (Auditor G & Scout E!). */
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

  // Light concrete interior pad
  const pad = loc(0, 0.04, 0);
  parts.push(box(hw * 2, 0.06, hd * 2, 0xcac9c1, { tx: pad.x, ty: pad.y, tz: pad.z, ry: rotY }));

  // Black steel vertical-picket fence enclosure
  addVerticalPicketRail(parts, c0.x, gy, c0.z, c1.x, gy, c1.z, 1.15, COL.blackSteel, COL.blackSteel, false);
  addVerticalPicketRail(parts, c1.x, gy, c1.z, c2.x, gy, c2.z, 1.15, COL.blackSteel, COL.blackSteel, false);
  addVerticalPicketRail(parts, c2.x, gy, c2.z, gateL.x, gy, gateL.z, 1.15, COL.blackSteel, COL.blackSteel, false);
  addVerticalPicketRail(parts, gateR.x, gy, gateR.z, c3.x, gy, c3.z, 1.15, COL.blackSteel, COL.blackSteel, false);
  addVerticalPicketRail(parts, c3.x, gy, c3.z, c0.x, gy, c0.z, 1.15, COL.blackSteel, COL.blackSteel, false);

  // Open slatted pergola overhead grid roof (matching Nearmap slat shadow!)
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
    const pa = s0.clone().lerp(s1, t);
    const pb = s3.clone().lerp(s2, t);
    parts.push(beamBetween(pa, pb, 0.11, COL.cedarDeckA, 4));
  }
  for (const pt of [s0, s1, s2, s3]) {
    parts.push(cyl(0.11, 0.12, pt.y - gy, 6, COL.charcoalSteel, { tx: pt.x, ty: (pt.y + gy) * 0.5, tz: pt.z }));
  }

  // White/galvanised Liberty Swing frame + accessible carriage inside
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

/** Re-oriented **~14 m N–S** multi-bay climbing frame & stepping logs (Auditor G Nearmap fix!). */
function addSouthMultiBayClimber(parts: THREE.BufferGeometry[], cx: number, cz: number) {
  const gy = sampleBaseTerrainHeight(cx, cz);
  const deckZs = [cz - 5.5, cz, cz + 5.5];

  // 3 connected timber/steel deck towers running N-S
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

  // Arched overhead monkey bars connecting north & center + center & south bays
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

  // Slide off north deck & angled climbing wall off south deck
  addStraightSlide(parts, cx + 0.92, gy + 1.3, cz - 5.5, cx + 2.85, gy + 0.15, cz - 5.5, 0.82, COL.slideYellow, false);
  parts.push(box(1.5, 1.9, 0.16, COL.sageWall, { tx: cx, ty: gy + 0.92, tz: cz + 7.2, rx: -0.45 }));

  // 6 staggered wooden stepping logs flanking west/south
  for (let i = 0; i < 6; i++) {
    const lx = cx - 1.9 - (i % 2) * 0.75;
    const lz = cz - 4.0 + i * 1.95;
    const lh = 0.42 + (i % 3) * 0.16;
    parts.push(cyl(0.28, 0.3, lh, 7, COL.warmLog, { tx: lx, ty: gy + lh * 0.5, tz: lz }));
  }
}

export interface HeroBuildResult {
  structuresMesh: THREE.Mesh;
  cablesMesh: THREE.Mesh;
  disposables: Array<{ dispose(): void }>;
}

/**
 * Build all Street-View-verified & Nearmap-audited hero playground structures into just **2 draw calls**.
 */
export function buildPlaygroundHeroStructures(worldScale: number): HeroBuildResult {
  const parts: THREE.BufferGeometry[] = [];
  const cableParts: THREE.BufferGeometry[] = [];

  // 1. Stage 1 Continuous Mitered Boardwalks & Curved East Tile Ramp (skipping tiny overlapping OSM stubs!)
  for (const p of BOARDWALK_PATHS) {
    if (p.id === "way/1082448475" || p.id === "way/1559432850") continue;
    if (p.id === "way/1559432842") {
      addCurvedEastTileRamp(parts, p.points, 2.5);
    } else if (p.id === "way/1082448472") {
      // Continuous elevated boardwalk at y=1.25m meeting Main Fort FLUSH at south end & ramping gently down at NE end!
      addPlankedBoardwalk(parts, p.points, 3.0, 1.25, 7.0, 0, "stage1");
    } else {
      addPlankedBoardwalk(parts, p.points, 2.1, 0.35, 3.0, 3.0, "stage1");
    }
  }

  // 2. Wooden Plank Footbridge over Dry Rocky Creek (warm cedar planks + timber balustrade!)
  addPlankedBoardwalk(
    parts,
    [[-43.0, 11.8], [-35.5, 13.6]],
    2.6,
    0.55,
    1.8,
    1.8,
    "creek"
  );

  // 3. Stage 1 Elevated Roofed Forts & NW Picnic Shelter (unified flush deck heights!)
  STAGE1_ROOFS.forEach((area) => {
    if (area.id === "way/1559432840") {
      addStage1Fort(parts, area.points, 1.25, 3.65, COL.creamRoof, COL.creamTrim, "main_arched");
      const g = sampleBaseTerrainHeight(-17.41, 8.23);
      addStraightSlide(parts, -13.9, g + 1.25, 5.2, -10.8, g + 0.15, 3.6, 0.92, COL.sageSlide, false);
      addStraightSlide(parts, -14.8, g + 1.25, 12.6, -12.4, g + 0.15, 15.0, 0.88, COL.slideSilver, false);
    } else if (area.id === "way/1559432841") {
      addStage1Fort(parts, area.points, 1.35, 3.95, COL.creamRoof, COL.creamTrim, "log_tower");
      const g = sampleBaseTerrainHeight(-17.03, -7.33);
      addStraightSlide(parts, -15.4, g + 1.35, -7.2, -12.6, g + 0.15, -9.2, 0.88, COL.sageSlide, false);
      addTimberStairs(parts, -15.2, g + 1.35, -5.6, -12.2, g + 0.08, -4.4, 1.35, COL.stainlessSteel);
    } else if (area.id === "way/1559432844") {
      addStage1Fort(parts, area.points, 0.06, 3.25, COL.sageRoof, COL.sageTrim, "nw_shelter");
    }
  });

  // 4. Stage 1 Ground-Level Craft Details
  addStage1GroundCraft(parts);

  // 5. Stage 1 FIVE sculptural pale-mint eucalyptus leaf canopies (true Nearmap scale ~4.6m long!)
  addLeafCanopy(parts, -4.4, -16.2, 0.32, 1.32, 3.05);
  addLeafCanopy(parts, -4.7, -11.6, 0.42, 1.28, 3.35);
  addLeafCanopy(parts, -4.0, -7.2, 0.22, 1.24, 2.95);
  addLeafCanopy(parts, -0.2, -16.0, -0.48, 1.30, 3.25);
  addLeafCanopy(parts, 0.4, -11.4, -0.35, 1.28, 3.00);

  // 6. Stage 1 Exact 4-Sail Pinwheel Shade Canopy (clear of walkways!)
  addStage1ShadeSails(parts, cableParts);

  // 7. Stage 2 Hero Structures (exact Wodonga 2023 photos!)
  addStage2MonolithTower(parts, -91.5, -12.5, -0.42);
  addNinjaWarriorCourse(parts);
  addTwinFlyingFoxes(parts, cableParts);
  addSpiderWebDome(parts, cableParts, -72.0, 6.0);
  addSpinnyDishAndSnakeSwing(parts, -59.5, 1.5);

  // Dry creek timber agility beams / log steppers
  for (let i = 0; i < 6; i++) {
    const lx = -46.0 + i * 0.85;
    const lz = -30.5 + i * 1.15;
    const gy = sampleBaseTerrainHeight(lx, lz);
    parts.push(cyl(0.24, 0.28, 0.42 + (i % 2) * 0.16, 6, COL.warmLog, { tx: lx, ty: gy + 0.22, tz: lz }));
  }

  // 8. South Open Playground Hero Structures
  addLibertySwingCompound(parts, -43.5, 34.5, -0.56);
  addSouthMultiBayClimber(parts, -29.0, 29.0);

  // Scale everything by worldScale
  const structGeo = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  if (worldScale !== 1) structGeo.scale(worldScale, worldScale, worldScale);
  structGeo.computeBoundingSphere();

  const structMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.88,
    metalness: 0.03,
    side: THREE.DoubleSide,
  });

  const structuresMesh = new THREE.Mesh(structGeo, structMat);
  structuresMesh.name = "playground_hero_structures";
  structuresMesh.castShadow = true;
  structuresMesh.receiveShadow = true;

  const cablesGeo = mergeGeometries(cableParts, false)!;
  for (const c of cableParts) c.dispose();
  if (worldScale !== 1) cablesGeo.scale(worldScale, worldScale, worldScale);
  cablesGeo.computeBoundingSphere();

  const cablesMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.85,
    metalness: 0.06,
  });

  const cablesMesh = new THREE.Mesh(cablesGeo, cablesMat);
  cablesMesh.name = "playground_cables_and_nets";
  cablesMesh.castShadow = false;
  cablesMesh.receiveShadow = false;

  return {
    structuresMesh,
    cablesMesh,
    disposables: [structGeo, structMat, cablesGeo, cablesMat],
  };
}
