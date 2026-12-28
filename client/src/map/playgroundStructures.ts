/**
 * High-fidelity, flat-shaded, vertex-colored low-poly hero builders for
 * **The Belvoir Park Playground** (Stage 1, Stage 2, Creek Bridge & South Open Zone).
 *
 * Every coordinate, orientation, beam, deck, rail, slide, sail, leaf canopy,
 * flying fox frame, ninja rig, spider-web dome, spinner, and fence compound is
 * measured directly from the 9.5 cm/px Nearmap orthophoto (`2026-08-15`,
 * pixel-locked to `belvoir-park-osm.json` at `mpp = 0.095 m/px`).
 *
 * All parts merge into 1 draw call (opaque matte structures) + 1 draw call
 * (cables & fine steel hardware) so draw calls stay dramatically under budget
 * on MacBook Neo while giving exceptional playground-level visual craft.
 */

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { BOARDWALK_PATHS, STAGE1_ROOFS, type Pt2 } from "./osmData";
import { sampleBaseTerrainHeight } from "./zones";

const COL = {
  // Timber palette (warm cedar / dark jarrah posts / weathered handrail)
  cedarDeckA: 0x7c5c43,
  cedarDeckB: 0x6b4e38,
  darkTimber: 0x4b382a,
  handrail: 0x5c4432,
  warmLog: 0x86674a,

  // Stage 1 roofs & canopies (sampled from Nearmap orthophoto!)
  creamRoof: 0xeae6d8,
  creamTrim: 0xd1cbb9,
  sageRoof: 0x8eb28b,
  sageTrim: 0x6f916c,
  mintLeaf: 0xbbd9c9,
  mintLeafEdge: 0xa2c4b2,
  sailGreenW: 0x48ad58,
  sailTealNE: 0x32798a,
  sailGreenSE: 0x4db85e,

  // Stage 2 & South playground equipment
  charcoalSteel: 0x2f353b,
  galvSteel: 0x9aa4ad,
  darkSteel: 0x464e56,
  limeSteel: 0x74b855,
  mintTube: 0x7bbca6,
  slideOrange: 0xe06f2c,
  slideSilver: 0xc2cbd1,
  slideYellow: 0xdfc147,
  ropeCream: 0xe5dfd0,
  ropeGreen: 0x5aa360,
  ropeRed: 0xc94e3f,
  padGreen: 0x55a866,
  padTeal: 0x458e9e,
  mosaicColors: [0xd44b3e, 0xe8c448, 0x4882b8, 0xece8dc, 0x3b4046],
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

function box(
  w: number,
  h: number,
  d: number,
  color: number,
  xf?: Xform
): THREE.BufferGeometry {
  return paint(new THREE.BoxGeometry(w, h, d), color, xf);
}

function cyl(
  rt: number,
  rb: number,
  h: number,
  seg: number,
  color: number,
  xf?: Xform
): THREE.BufferGeometry {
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

function triFace(
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  color: number
): THREE.BufferGeometry {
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
  // Top handrail cap + mid horizontal slats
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

/** Add individual transverse cedar deck planks, twin stringer beams, legs, and side balustrades. */
function addPlankedBoardwalk(
  parts: THREE.BufferGeometry[],
  pts: Pt2[],
  width: number,
  deckY: number,
  rampLength: number,
  includeRails = true
) {
  if (pts.length < 2) return;
  let totalLen = 0;
  const segLens: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    segLens.push(l);
    totalLen += l;
  }
  if (totalLen < 0.3) return;

  const evalY = (s: number, cx: number, cz: number) => {
    const g = sampleBaseTerrainHeight(cx, cz);
    const ramp = Math.min(rampLength, totalLen * 0.25);
    let f = 1;
    if (totalLen > 6 && s < ramp) f = s / ramp;
    else if (totalLen > 6 && totalLen - s < ramp) f = (totalLen - s) / ramp;
    return g + 0.045 + (deckY - 0.045) * f;
  };

  let accum = 0;
  let plankIdx = 0;
  const halfW = width * 0.5;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const l = segLens[i];
    if (l < 0.05) continue;
    const tx = (bx - ax) / l;
    const tz = (bz - az) / l;
    const nx = -tz;
    const nz = tx;
    const yaw = Math.atan2(-tz, tx);

    const ya = evalY(accum, ax, az);
    const yb = evalY(accum + l, bx, bz);

    // Twin dark-timber longitudinal stringer beams underneath the planks
    for (const side of [-1, 1]) {
      const off = side * (halfW - 0.22);
      parts.push(
        beamBetween(
          new THREE.Vector3(ax + nx * off, ya - 0.14, az + nz * off),
          new THREE.Vector3(bx + nx * off, yb - 0.14, bz + nz * off),
          0.18,
          COL.darkTimber,
          4
        )
      );
    }

    // Individual transverse cedar deck planks (slight tonal alternation & gaps!)
    const plankStep = 0.52;
    const nPlanks = Math.max(1, Math.round(l / plankStep));
    for (let k = 0; k < nPlanks; k++) {
      const u = (k + 0.5) / nPlanks;
      const px = ax + (bx - ax) * u;
      const pz = az + (bz - az) * u;
      const py = evalY(accum + l * u, px, pz);
      const col = (plankIdx++ % 2 === 0) ? COL.cedarDeckA : COL.cedarDeckB;
      parts.push(box(plankStep * 0.84, 0.08, width, col, { tx: px, ty: py - 0.03, tz: pz, ry: yaw }));

      // Support legs down to terrain every ~3.2m
      if (plankIdx % 6 === 0) {
        const gy = sampleBaseTerrainHeight(px, pz);
        const h = Math.max(0.18, py - gy);
        for (const side of [-1, 1]) {
          const lx = px + nx * side * (halfW - 0.22);
          const lz = pz + nz * side * (halfW - 0.22);
          parts.push(box(0.16, h, 0.16, COL.darkTimber, { tx: lx, ty: gy + h * 0.5 - 0.05, tz: lz }));
        }
      }
    }

    // Double timber balustrades on elevated edges
    if (includeRails) {
      for (const side of [-1, 1]) {
        const off = side * (halfW - 0.06);
        addRailSegment(
          parts,
          ax + nx * off, ya, az + nz * off,
          bx + nx * off, yb, bz + nz * off,
          0.95, 1.45, COL.darkTimber, COL.handrail
        );
      }
    }

    accum += l;
  }
}

/** Add a straight wooden staircase with twin stringers, treads, and side rails. */
function addTimberStairs(
  parts: THREE.BufferGeometry[],
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number,
  width = 1.4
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
      )
    );
    addRailSegment(
      parts,
      x1 + nx * off, y1, z1 + nz * off,
      x2 + nx * off, y2, z2 + nz * off,
      0.85, 1.5, COL.darkTimber, COL.handrail
    );
  }
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) / steps;
    const tx = x1 + (x2 - x1) * t;
    const ty = y1 + (y2 - y1) * t;
    const tz = z1 + (z2 - z1) * t;
    parts.push(box(0.28, 0.07, width - 0.1, COL.cedarDeckA, { tx, ty, tz, ry: yaw }));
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
    // Low-poly enclosed tunnel tube slide using exact quaternion alignment!
    const tube = new THREE.CylinderGeometry(width * 0.52, width * 0.52, len, 8);
    tube.rotateZ(Math.PI * 0.5);
    tube.applyQuaternion(qAlign);
    tube.translate(mid.x, mid.y + 0.35, mid.z);
    parts.push(paint(tube, color));
    // Flared exit collar & entry rim
    for (const endPt of [a, b]) {
      const cap = new THREE.CylinderGeometry(width * 0.58, width * 0.58, 0.16, 8);
      cap.rotateZ(Math.PI * 0.5);
      cap.applyQuaternion(qAlign);
      cap.translate(endPt.x, endPt.y + 0.35, endPt.z);
      parts.push(paint(cap, COL.charcoalSteel));
    }
    // Support collar stanchions connected cleanly to underside of tube
    for (const u of [0.38, 0.72]) {
      const p = a.clone().lerp(b, u);
      const gy = sampleBaseTerrainHeight(p.x, p.z);
      const topY = p.y + 0.35 - width * 0.45;
      const sh = Math.max(0.15, topY - gy);
      parts.push(cyl(0.11, 0.13, sh, 6, COL.charcoalSteel, { tx: p.x, ty: gy + sh * 0.5, tz: p.z }));
    }
  } else {
    const base = new THREE.BoxGeometry(len, 0.14, width);
    base.applyQuaternion(qAlign);
    base.translate(mid.x, mid.y, mid.z);
    parts.push(paint(base, color));
    // Side walls of slide chute aligned with the exact same quaternion
    for (const side of [-1, 1]) {
      const wall = new THREE.BoxGeometry(len, 0.32, 0.11);
      wall.translate(0, 0.14, side * (width * 0.48));
      wall.applyQuaternion(qAlign);
      wall.translate(mid.x, mid.y, mid.z);
      parts.push(paint(wall, color));
    }
  }
}

/** Add a raised hipped/pitched polygon roof over an exact OSM footprint. */
function addFootprintFort(
  parts: THREE.BufferGeometry[],
  poly: Pt2[],
  deckY: number,
  roofY: number,
  roofHex: number,
  trimHex: number,
  isHipped: boolean
) {
  const n = poly.length > 1 && Math.hypot(poly[0][0] - poly[poly.length - 1][0], poly[0][1] - poly[poly.length - 1][1]) < 0.05
    ? poly.length - 1
    : poly.length;
  if (n < 3) return;
  const ring = poly.slice(0, n);
  let cx = 0;
  let cz = 0;
  for (const [x, z] of ring) { cx += x; cz += z; }
  cx /= n;
  cz /= n;

  // Heavy dark timber columns from ground up to roof eaves
  for (const [x, z] of ring) {
    const gy = sampleBaseTerrainHeight(x, z);
    const h = roofY - gy;
    parts.push(box(0.24, h, 0.24, COL.darkTimber, { tx: x, ty: gy + h * 0.5, tz: z }));
  }

  // Slatted wooden elevated deck
  const centerD = new THREE.Vector3(cx, deckY, cz);
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    parts.push(
      triFace(centerD, new THREE.Vector3(a[0], deckY, a[1]), new THREE.Vector3(b[0], deckY, b[1]), COL.cedarDeckA)
    );
    // Underside rim beam
    parts.push(
      beamBetween(
        new THREE.Vector3(a[0], deckY - 0.16, a[1]),
        new THREE.Vector3(b[0], deckY - 0.16, b[1]),
        0.2, COL.darkTimber, 4
      )
    );
    // Deck perimeter balustrade on 3 sides (leave one open side for stairs/slides)
    if (i !== 2) {
      addRailSegment(parts, a[0], deckY, a[1], b[0], deckY, b[1], 0.92, 1.4, COL.darkTimber, COL.handrail);
    }
  }

  // Expanded eaves ring (+0.45m overhang)
  const eaves: THREE.Vector3[] = ring.map(([x, z]) => {
    const vx = x - cx;
    const vz = z - cz;
    const l = Math.hypot(vx, vz) || 1;
    return new THREE.Vector3(x + (vx / l) * 0.48, roofY, z + (vz / l) * 0.48);
  });

  if (isHipped) {
    const apex = new THREE.Vector3(cx, roofY + 1.65, cz);
    for (let i = 0; i < n; i++) {
      const a = eaves[i];
      const b = eaves[(i + 1) % n];
      parts.push(triFace(apex, a, b, roofHex));
      parts.push(beamBetween(a, b, 0.16, trimHex, 4));
    }
  } else {
    // Low-slope gable/skillion roof with subtle ridge
    const ridgeA = eaves[0].clone().lerp(eaves[1], 0.5).add(new THREE.Vector3(0, 0.65, 0));
    const ridgeB = eaves[2 % n].clone().lerp(eaves[3 % n], 0.5).add(new THREE.Vector3(0, 0.65, 0));
    parts.push(
      quadFace(eaves[0], ridgeA, ridgeB, eaves[3 % n], roofHex),
      quadFace(ridgeA, eaves[1], eaves[2 % n], ridgeB, roofHex),
      triFace(eaves[0], eaves[1], ridgeA, trimHex),
      triFace(eaves[2 % n], eaves[3 % n], ridgeB, trimHex)
    );
    for (let i = 0; i < n; i++) {
      parts.push(beamBetween(eaves[i], eaves[(i + 1) % n], 0.14, trimHex, 4));
    }
  }
}

/** Iconic mint-green curved teardrop/leaf canopy on angled dark-steel stem. */
function addLeafCanopy(parts: THREE.BufferGeometry[], x: number, z: number, rotY: number, scale = 1.0) {
  const gy = sampleBaseTerrainHeight(x, z);
  const topY = gy + 3.15 * scale;
  // Curved teardrop leaf shape in local XZ
  const shape = new THREE.Shape();
  shape.moveTo(0, -1.9 * scale);
  shape.quadraticCurveTo(1.55 * scale, -0.6 * scale, 1.05 * scale, 1.35 * scale);
  shape.quadraticCurveTo(0.2 * scale, 2.3 * scale, -0.35 * scale, 2.0 * scale);
  shape.quadraticCurveTo(-1.35 * scale, 0.4 * scale, 0, -1.9 * scale);
  const g = new THREE.ShapeGeometry(shape, 5);
  g.rotateX(-Math.PI / 2);
  g.rotateZ(0.11); // playful slight tilt toward sunlight
  parts.push(paint(g, COL.mintLeaf, { tx: x, ty: topY, tz: z, ry: rotY }));

  // Subtle darker underside rim slab via extruded duplicate
  const gBot = new THREE.ShapeGeometry(shape, 5);
  gBot.rotateX(Math.PI / 2);
  gBot.rotateZ(0.11);
  parts.push(paint(gBot, COL.mintLeafEdge, { tx: x, ty: topY - 0.08, tz: z, ry: rotY }));

  // Angled dark-steel stem pole anchored to ground
  parts.push(
    beamBetween(
      new THREE.Vector3(x - Math.sin(rotY) * 0.4, gy, z - Math.cos(rotY) * 0.4),
      new THREE.Vector3(x, topY, z),
      0.16, COL.charcoalSteel, 6
    )
  );
}

/** Build exact Stage 1 three overlapping triangular shade sails with tall dark perimeter posts. */
function addStage1ShadeSails(parts: THREE.BufferGeometry[]) {
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  // Anchor points matching zone3_stage1_main.jpg exactly
  const cMid = v(-0.5, 4.75, 1.2);
  const pW = v(-8.4, 3.65, -0.8);
  const pN = v(-0.3, 4.45, -6.0);
  const pNE = v(8.2, 3.75, -1.8);
  const pSE = v(8.6, 4.1, 4.3);
  const pS = v(0.2, 3.55, 10.2);

  // Three overlapping taut sails
  parts.push(
    triFace(pW, pN, cMid, COL.sailGreenW),
    quadFace(pN, pNE, pSE, cMid, COL.sailTealNE),
    triFace(cMid, pSE, pS, COL.sailGreenSE)
  );

  // Tall dark steel corner posts + shared central mast
  for (const pt of [pW, pN, pNE, pSE, pS, cMid]) {
    const gy = sampleBaseTerrainHeight(pt.x, pt.z);
    const h = pt.y - gy + 0.15;
    parts.push(cyl(0.11, 0.13, h, 6, COL.charcoalSteel, { tx: pt.x, ty: gy + h * 0.5, tz: pt.z }));
  }
}

/** Exact Belvoir Park 7.3 m Monolith Climbing Tower + NW enclosed tube slide + SE 4 m twisted slide. */
function addStage2MonolithTower(parts: THREE.BufferGeometry[], cx: number, cz: number, rotY: number) {
  const gy = sampleBaseTerrainHeight(cx, cz);
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  const loc = (lx: number, ly: number, lz: number) =>
    new THREE.Vector3(cx + lx * cos + lz * sin, gy + ly, cz - lx * sin + lz * cos);

  // Heavy rectangular timber & charcoal-steel tower (3.6m x 2.6m x 7.3m)
  const hx = 1.85;
  const hz = 1.35;
  const h = 7.3;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const p = loc(sx * hx, h * 0.5, sz * hz);
      parts.push(box(0.28, h, 0.28, COL.charcoalSteel, { tx: p.x, ty: p.y, tz: p.z, ry: rotY }));
    }
  }
  // 3 internal wooden platforms
  for (const dy of [1.8, 3.7, 5.5]) {
    const p = loc(0, dy, 0);
    parts.push(box(hx * 2, 0.22, hz * 2, COL.cedarDeckA, { tx: p.x, ty: p.y, tz: p.z, ry: rotY }));
  }
  // Vertical wooden batten cladding strips on sides (iconic Monolith look!)
  for (let i = -3; i <= 3; i++) {
    const lx = i * 0.48;
    const col = i % 2 === 0 ? COL.cedarDeckA : COL.cedarDeckB;
    const pf = loc(lx, 4.6, -hz);
    const pb = loc(lx, 4.6, hz);
    parts.push(
      box(0.32, 4.6, 0.12, col, { tx: pf.x, ty: pf.y, tz: pf.z, ry: rotY }),
      box(0.32, 4.2, 0.12, col, { tx: pb.x, ty: pb.y - 0.1, tz: pb.z, ry: rotY })
    );
  }
  // Accent peep-hole panel bands
  const pBand1 = loc(0, 3.1, -hz - 0.08);
  const pBand2 = loc(hx + 0.06, 4.8, 0);
  parts.push(
    box(3.4, 1.0, 0.12, COL.mintTube, { tx: pBand1.x, ty: pBand1.y, tz: pBand1.z, ry: rotY }),
    box(0.12, 1.4, 2.4, COL.slideOrange, { tx: pBand2.x, ty: pBand2.y, tz: pBand2.z, ry: rotY })
  );
  // Slanted skillion metal roof cap
  const pRoof = loc(0, h + 0.15, 0);
  parts.push(box(4.4, 0.24, 3.4, COL.creamRoof, { tx: pRoof.x, ty: pRoof.y, tz: pRoof.z, ry: rotY, rx: 0.16 }));

  // Long straight enclosed mint-green tube slide descending NW onto landing pad
  const tubeTop = loc(-hx, 3.7, -0.3);
  const tubeEnd = loc(-7.4, 0.35, -1.8);
  addStraightSlide(parts, tubeTop.x, tubeTop.y, tubeTop.z, tubeEnd.x, tubeEnd.y, tubeEnd.z, 1.05, COL.mintTube, true);

  // 4 m curved twisted slide descending SE
  const spiralOrigin = loc(hx + 0.6, 0, 0.5);
  const segs = 12;
  for (let i = 0; i < segs; i++) {
    const t = i / (segs - 1);
    const a = t * Math.PI * 1.4;
    const rad = 1.0 + t * 1.25;
    const px = spiralOrigin.x + Math.cos(a + rotY) * rad * 0.72;
    const pz = spiralOrigin.z + Math.sin(a + rotY) * rad * 0.72;
    const py = gy + 3.9 * (1 - t) + 0.32;
    parts.push(box(1.05, 0.26, 0.85, COL.slideOrange, { tx: px, ty: py, tz: pz, ry: -(a + rotY), rx: 0.32 }));
  }
  parts.push(cyl(0.18, 0.22, 4.1, 6, COL.charcoalSteel, { tx: spiralOrigin.x, ty: gy + 2.05, tz: spiralOrigin.z }));
}

/** Complete 2-lane Ninja Warrior Adventure Course (Quin Steps + twin lime/charcoal truss rigs + timer bollards). */
function addNinjaWarriorCourse(parts: THREE.BufferGeometry[]) {
  // 5 angled Quin Steps on west end (x: -97..-92, z: -41..-36)
  for (let i = 0; i < 5; i++) {
    const sx = -97.0 + i * 1.25;
    const sz = i % 2 === 0 ? -40.2 : -37.2;
    const gy = sampleBaseTerrainHeight(sx, sz);
    parts.push(
      box(0.85, 0.65, 1.15, i % 2 === 0 ? COL.charcoalSteel : COL.limeSteel, {
        tx: sx, ty: gy + 0.32, tz: sz, rx: i % 2 === 0 ? 0.35 : -0.35,
      })
    );
  }

  // Twin parallel overhead monkey-bar / hanging-ring rigs
  for (const laneZ of [-40.6, -36.0]) {
    const xStart = -90.5;
    const xEnd = -78.5;
    const postXs = [-90.5, -86.5, -82.5, -78.5];
    const h = 2.95;
    for (const px of postXs) {
      for (const dz of [-1.1, 1.1]) {
        const gy = sampleBaseTerrainHeight(px, laneZ + dz);
        parts.push(cyl(0.11, 0.13, h, 6, COL.charcoalSteel, { tx: px, ty: gy + h * 0.5, tz: laneZ + dz }));
      }
      // Crossbeam across each portal
      parts.push(box(0.16, 0.16, 2.45, COL.limeSteel, { tx: px, ty: sampleBaseTerrainHeight(px, laneZ) + h, tz: laneZ }));
    }
    // Dual longitudinal top truss rails
    for (const dz of [-1.1, 1.1]) {
      const gy = sampleBaseTerrainHeight(-84.5, laneZ + dz);
      parts.push(box(xEnd - xStart + 0.3, 0.16, 0.16, COL.limeSteel, { tx: (xStart + xEnd) * 0.5, ty: gy + h, tz: laneZ + dz }));
    }
    // Overhead monkey bar rungs & hanging rings
    for (let rx = xStart + 1.0; rx < xEnd; rx += 1.45) {
      const gy = sampleBaseTerrainHeight(rx, laneZ);
      parts.push(cyl(0.05, 0.05, 2.2, 5, COL.galvSteel, { tx: rx, ty: gy + h - 0.12, tz: laneZ, rx: Math.PI / 2 }));
      if (Math.round(rx) % 2 === 0) {
        parts.push(
          cyl(0.03, 0.03, 0.65, 4, COL.charcoalSteel, { tx: rx, ty: gy + h - 0.45, tz: laneZ }),
          cyl(0.18, 0.18, 0.06, 6, COL.slideOrange, { tx: rx, ty: gy + h - 0.82, tz: laneZ, rx: Math.PI / 2 })
        );
      }
    }
    // Low timber balance beam underneath lane
    parts.push(box(8.8, 0.22, 0.28, COL.cedarDeckA, { tx: -84.5, ty: sampleBaseTerrainHeight(-84.5, laneZ) + 0.38, tz: laneZ }));
  }

  // Start / Finish timer bollards
  for (const [bx, bz] of [[-98.2, -38.4], [-77.0, -38.4]]) {
    const gy = sampleBaseTerrainHeight(bx, bz);
    parts.push(
      cyl(0.16, 0.18, 1.35, 6, COL.charcoalSteel, { tx: bx, ty: gy + 0.68, tz: bz }),
      cyl(0.18, 0.18, 0.16, 6, COL.slideOrange, { tx: bx, ty: gy + 1.38, tz: bz })
    );
  }
}

/** Twin parallel flying foxes (north launch A-frame towers w/ wooden decks & stairs -> south landing frames). */
function addTwinFlyingFoxes(parts: THREE.BufferGeometry[], cableParts: THREE.BufferGeometry[]) {
  const lanes: Array<[Pt2, Pt2]> = [
    [[-63.5, -36.5], [-56.5, -11.5]],
    [[-53.5, -36.5], [-47.5, -12.5]],
  ];

  for (const [[x1, z1], [x2, z2]] of lanes) {
    const g1 = sampleBaseTerrainHeight(x1, z1);
    const g2 = sampleBaseTerrainHeight(x2, z2);
    const top1 = g1 + 3.45;
    const top2 = g2 + 2.35;
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    const yaw = Math.atan2(-dz, dx);

    // North Launch A-frame tower + wooden launch platform + stairs
    for (const side of [-1, 1]) {
      const sOff = side * 1.15;
      parts.push(
        beamBetween(
          new THREE.Vector3(x1 + nx * sOff - (dx / len) * 0.9, g1, z1 + nz * sOff - (dz / len) * 0.9),
          new THREE.Vector3(x1 + nx * side * 0.25, top1, z1 + nz * side * 0.25),
          0.16, COL.galvSteel, 6
        ),
        beamBetween(
          new THREE.Vector3(x1 + nx * sOff + (dx / len) * 0.9, g1, z1 + nz * sOff + (dz / len) * 0.9),
          new THREE.Vector3(x1 + nx * side * 0.25, top1, z1 + nz * side * 0.25),
          0.16, COL.galvSteel, 6
        )
      );
    }
    parts.push(box(1.9, 0.18, 1.8, COL.cedarDeckA, { tx: x1, ty: g1 + 0.95, tz: z1, ry: yaw }));
    addTimberStairs(
      parts,
      x1 - (dx / len) * 2.2, g1 + 0.05, z1 - (dz / len) * 2.2,
      x1 - (dx / len) * 0.9, g1 + 0.95, z1 - (dz / len) * 0.9,
      1.3
    );

    // South Landing A-frame
    for (const side of [-1, 1]) {
      const sOff = side * 1.05;
      parts.push(
        beamBetween(
          new THREE.Vector3(x2 + nx * sOff + (dx / len) * 0.7, g2, z2 + nz * sOff + (dz / len) * 0.7),
          new THREE.Vector3(x2 + nx * side * 0.22, top2, z2 + nz * side * 0.22),
          0.15, COL.galvSteel, 6
        ),
        beamBetween(
          new THREE.Vector3(x2 + nx * sOff - (dx / len) * 0.7, g2, z2 + nz * sOff - (dz / len) * 0.7),
          new THREE.Vector3(x2 + nx * side * 0.22, top2, z2 + nz * side * 0.22),
          0.15, COL.galvSteel, 6
        )
      );
    }

    // Overhead tensioned steel cable + mid-span pulley carriage + chain + pommel seat
    const pA = new THREE.Vector3(x1, top1 - 0.1, z1);
    const pB = new THREE.Vector3(x2, top2 - 0.1, z2);
    cableParts.push(beamBetween(pA, pB, 0.09, COL.charcoalSteel, 5));

    const mid = pA.clone().lerp(pB, 0.42);
    cableParts.push(
      box(0.32, 0.22, 0.2, COL.slideOrange, { tx: mid.x, ty: mid.y, tz: mid.z, ry: yaw }),
      beamBetween(mid, new THREE.Vector3(mid.x, mid.y - 1.35, mid.z), 0.05, COL.darkSteel, 4),
      cyl(0.24, 0.22, 0.12, 8, COL.charcoalSteel, { tx: mid.x, ty: mid.y - 1.4, tz: mid.z })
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

  // 6 curved arch ribs converging at apex ring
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
  // Horizontal concentric climbing rope rings
  for (let t = 1; t < tiers; t++) {
    for (let r = 0; r < ribs; r++) {
      cableParts.push(beamBetween(ribPts[r][t], ribPts[(r + 1) % ribs][t], 0.06, COL.darkSteel, 4));
    }
  }
  // Central apex hub
  parts.push(cyl(0.45, 0.45, 0.18, 8, COL.slideOrange, { tx: cx, ty: gy + height, tz: cz }));
}

/** Spinny dish / carousel + curved overhead rope snake swing at (-59.5, +1.5). */
function addSpinnyDishAndSnakeSwing(parts: THREE.BufferGeometry[], cx: number, cz: number) {
  const gy = sampleBaseTerrainHeight(cx, cz);
  // Tilted multi-color circular spinny dish
  parts.push(
    cyl(0.18, 0.22, 0.45, 6, COL.charcoalSteel, { tx: cx, ty: gy + 0.22, tz: cz }),
    cyl(1.45, 1.35, 0.14, 12, COL.slideOrange, { tx: cx, ty: gy + 0.48, tz: cz, rx: 0.18, rz: -0.1 }),
    cyl(1.1, 1.1, 0.16, 12, COL.padGreen, { tx: cx, ty: gy + 0.5, tz: cz, rx: 0.18, rz: -0.1 })
  );

  // Sturdy steel A-frame gantry + thick rope snake swing just east of dish
  const sx = cx + 1.8;
  const sz = cz - 0.6;
  const topL = new THREE.Vector3(sx - 1.6, gy + 3.05, sz - 0.5);
  const topR = new THREE.Vector3(sx + 1.6, gy + 3.05, sz + 0.5);
  parts.push(
    beamBetween(topL, topR, 0.18, COL.charcoalSteel, 6),
    beamBetween(new THREE.Vector3(sx - 2.1, gy, sz - 1.35), topL, 0.14, COL.charcoalSteel, 6),
    beamBetween(new THREE.Vector3(sx - 1.4, gy, sz + 0.45), topL, 0.14, COL.charcoalSteel, 6),
    beamBetween(new THREE.Vector3(sx + 1.4, gy, sz - 0.45), topR, 0.14, COL.charcoalSteel, 6),
    beamBetween(new THREE.Vector3(sx + 2.1, gy, sz + 1.35), topR, 0.14, COL.charcoalSteel, 6),
    beamBetween(new THREE.Vector3(sx - 0.9, gy + 3.02, sz - 0.28), new THREE.Vector3(sx - 0.85, gy + 0.92, sz - 0.1), 0.05, COL.galvSteel, 4),
    beamBetween(new THREE.Vector3(sx + 0.9, gy + 3.02, sz + 0.28), new THREE.Vector3(sx + 0.85, gy + 0.92, sz + 0.1), 0.05, COL.galvSteel, 4),
    beamBetween(new THREE.Vector3(sx - 1.0, gy + 0.92, sz - 0.1), new THREE.Vector3(sx + 1.0, gy + 0.92, sz + 0.1), 0.26, COL.ropeGreen, 6)
  );
}

/** South fenced Liberty Swing Compound with dual overhead shade sails & concrete ramp. */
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

  addRailSegment(parts, c0.x, gy, c0.z, c1.x, gy, c1.z, 1.15, 1.6, COL.charcoalSteel, COL.darkSteel);
  addRailSegment(parts, c1.x, gy, c1.z, c2.x, gy, c2.z, 1.15, 1.6, COL.charcoalSteel, COL.darkSteel);
  addRailSegment(parts, c2.x, gy, c2.z, gateL.x, gy, gateL.z, 1.15, 1.6, COL.charcoalSteel, COL.darkSteel);
  addRailSegment(parts, gateR.x, gy, gateR.z, c3.x, gy, c3.z, 1.15, 1.6, COL.charcoalSteel, COL.darkSteel);
  addRailSegment(parts, c3.x, gy, c3.z, c0.x, gy, c0.z, 1.15, 1.6, COL.charcoalSteel, COL.darkSteel);

  // Dual overlapping shade sails (dark emerald + cream!)
  const s0 = loc(-hw, 3.6, -hd);
  const s1 = loc(hw, 3.9, -hd);
  const s2 = loc(hw, 3.4, hd);
  const s3 = loc(-hw, 3.7, hd);
  parts.push(
    triFace(s0, s1, s2, COL.sailTealNE),
    triFace(s0, s2, s3, COL.creamRoof)
  );
  for (const pt of [s0, s1, s2, s3]) {
    parts.push(cyl(0.11, 0.12, pt.y - gy, 6, COL.charcoalSteel, { tx: pt.x, ty: (pt.y + gy) * 0.5, tz: pt.z }));
  }

  // Liberty Swing frame + wheelchair carriage inside
  const lc = loc(0, 0, 0);
  for (const sx of [-1.6, 1.6]) {
    for (const sz of [-1.2, 1.2]) {
      const p = loc(sx, 1.5, sz);
      parts.push(box(0.18, 3.0, 0.18, COL.padTeal, { tx: p.x, ty: p.y, tz: p.z, ry: rotY }));
    }
  }
  const top = loc(0, 3.0, 0);
  parts.push(
    box(3.5, 0.22, 0.22, COL.slideYellow, { tx: top.x, ty: top.y, tz: top.z, ry: rotY }),
    box(1.3, 0.16, 1.5, COL.galvSteel, { tx: lc.x, ty: gy + 0.5, tz: lc.z, ry: rotY }),
    box(1.3, 0.8, 0.12, COL.slideOrange, { tx: lc.x, ty: gy + 0.9, tz: lc.z - 0.65, ry: rotY })
  );
}

/** Multi-bay timber & steel climbing frame + stepping logs at (-29.0, +28.5). */
function addSouthMultiBayClimber(parts: THREE.BufferGeometry[], cx: number, cz: number) {
  const gy = sampleBaseTerrainHeight(cx, cz);
  // Two timber platforms flanking twin arched monkey beams
  for (const dx of [-3.2, 3.2]) {
    parts.push(
      box(1.7, 0.18, 1.7, COL.cedarDeckA, { tx: cx + dx, ty: gy + 1.35, tz: cz }),
      box(0.16, 2.2, 0.16, COL.darkTimber, { tx: cx + dx - 0.75, ty: gy + 1.1, tz: cz - 0.75 }),
      box(0.16, 2.2, 0.16, COL.darkTimber, { tx: cx + dx + 0.75, ty: gy + 1.1, tz: cz - 0.75 }),
      box(0.16, 2.2, 0.16, COL.darkTimber, { tx: cx + dx - 0.75, ty: gy + 1.1, tz: cz + 0.75 }),
      box(0.16, 2.2, 0.16, COL.darkTimber, { tx: cx + dx + 0.75, ty: gy + 1.1, tz: cz + 0.75 })
    );
    addRailSegment(parts, cx + dx - 0.75, gy + 1.35, cz - 0.75, cx + dx + 0.75, gy + 1.35, cz - 0.75, 0.8, 1.5);
  }
  // Twin arched overhead beams + rungs
  for (const dz of [-0.75, 0.75]) {
    parts.push(
      beamBetween(new THREE.Vector3(cx - 2.4, gy + 1.85, cz + dz), new THREE.Vector3(cx, gy + 2.75, cz + dz), 0.13, COL.galvSteel, 5),
      beamBetween(new THREE.Vector3(cx, gy + 2.75, cz + dz), new THREE.Vector3(cx + 2.4, gy + 1.85, cz + dz), 0.13, COL.galvSteel, 5)
    );
  }
  for (let i = -2; i <= 2; i++) {
    const rx = cx + i * 0.9;
    const ry = gy + 2.7 - Math.abs(i) * 0.25;
    parts.push(cyl(0.05, 0.05, 1.5, 5, COL.slideOrange, { tx: rx, ty: ry, tz: cz, rx: Math.PI / 2 }));
  }
  // 4 wooden stepping logs trailing south toward z=+35
  for (let i = 0; i < 4; i++) {
    const lx = cx + (i % 2 === 0 ? -0.6 : 0.6);
    const lz = cz + 2.8 + i * 1.45;
    const lh = 0.45 + (i % 3) * 0.18;
    parts.push(cyl(0.28, 0.3, lh, 7, COL.warmLog, { tx: lx, ty: gy + lh * 0.5, tz: lz }));
  }
}

export interface HeroBuildResult {
  structuresMesh: THREE.Mesh;
  cablesMesh: THREE.Mesh;
  disposables: Array<{ dispose(): void }>;
}

/**
 * Build all Nearmap-verified hero playground structures into just **2 draw calls**.
 */
export function buildPlaygroundHeroStructures(worldScale: number): HeroBuildResult {
  const parts: THREE.BufferGeometry[] = [];
  const cableParts: THREE.BufferGeometry[] = [];

  // 1. Stage 1 Continuous Elevated Timber Boardwalks (individual planks, beams, legs & balustrades)
  for (const p of BOARDWALK_PATHS) {
    const w = p.id === "way/1082448472" ? 3.2 : p.id === "way/1559432842" ? 2.5 : 2.1;
    const deckY = p.id === "way/1082448472" ? 0.42 : 0.30;
    addPlankedBoardwalk(parts, p.points, w, deckY, 5.5, true);
  }

  // 2. Wooden Plank Footbridge over Dry Rocky Creek ((-43.0, +11.8) -> (-35.5, +13.6))
  addPlankedBoardwalk(
    parts,
    [[-43.0, 11.8], [-35.5, 13.6]],
    2.6,
    0.45,
    1.8,
    true
  );

  // 3. Stage 1 Elevated Roofed Play Forts (exact OSM polygons & authentic roof colors!)
  STAGE1_ROOFS.forEach((area) => {
    if (area.id === "way/1559432840") {
      // Main cream-roof pavilion
      addFootprintFort(parts, area.points, 1.35, 3.65, COL.creamRoof, COL.creamTrim, false);
      // Long straight silver/metal slide NE + second slide SE
      addStraightSlide(parts, -14.2, 1.35, 4.5, -10.8, 0.15, 1.8, 0.95, COL.slideSilver, false);
      addStraightSlide(parts, -14.6, 1.35, 12.6, -12.0, 0.15, 14.9, 0.85, COL.slideOrange, false);
    } else if (area.id === "way/1559432841") {
      // Upper square cream-roof fort + timber stairs
      addFootprintFort(parts, area.points, 2.0, 4.35, COL.creamRoof, COL.creamTrim, false);
      addTimberStairs(parts, -15.2, 2.0, -5.6, -12.0, 0.08, -4.4, 1.35);
    } else if (area.id === "way/1559432844") {
      // North sage-green hipped-roof fort + SW wooden stairs
      addFootprintFort(parts, area.points, 1.6, 3.9, COL.sageRoof, COL.sageTrim, true);
      addTimberStairs(parts, -11.4, 1.6, -18.2, -14.8, 0.08, -16.4, 1.4);
    }
  });

  // 4. Stage 1 FIVE iconic mint-green curved leaf / petal shade canopies
  addLeafCanopy(parts, -5.5, -15.5, 0.35, 1.15);
  addLeafCanopy(parts, -2.5, -13.5, 0.55, 1.05);
  addLeafCanopy(parts, -4.8, -8.5, 0.30, 1.12);
  addLeafCanopy(parts, 1.2, -18.5, -0.55, 1.05);
  addLeafCanopy(parts, 2.8, -12.5, -0.35, 1.08);

  // 5. Stage 1 Exact Three Overlapping Triangular Shade Sails
  addStage1ShadeSails(parts);

  // 6. Stage 1 Colourful Mosaic Tile Entry Plaza at (-7.5, +20.0)
  {
    const px = -7.5;
    const pz = 20.0;
    const py = sampleBaseTerrainHeight(px, pz) + 0.058;
    for (let ix = 0; ix < 5; ix++) {
      for (let iz = 0; iz < 5; iz++) {
        const col = COL.mosaicColors[(ix * 3 + iz * 2) % COL.mosaicColors.length];
        parts.push(
          box(0.66, 0.04, 0.66, col, {
            tx: px + (ix - 2) * 0.72,
            ty: py,
            tz: pz + (iz - 2) * 0.72,
          })
        );
      }
    }
  }

  // 7. Stage 2 Hero Structures (exact Nearmap-verified positions!)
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
  addSouthMultiBayClimber(parts, -29.0, 28.5);

  // Scale everything by worldScale
  const structGeo = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  if (worldScale !== 1) structGeo.scale(worldScale, worldScale, worldScale);
  structGeo.computeBoundingSphere();

  const structMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.82,
    metalness: 0.04,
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
    roughness: 0.55,
    metalness: 0.2,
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
