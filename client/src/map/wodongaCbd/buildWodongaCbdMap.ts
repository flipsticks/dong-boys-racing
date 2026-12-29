/**
 * Full 3D Low-Poly Sunlit Diorama Builder for the Wodonga CBD Street Circuit
 * (High St -> Elgin Blvd -> Hovell St -> Lawrence St Roundabout).
 *
 * Strictly follows STYLE_GUIDE.md:
 *   - flatShading: true, matte toy roughness (0.85–0.92), metalness 0.0–0.08
 *   - Batched vertex-colored static geometry + THREE.InstancedMesh props
 *   - Total draw calls ~28–45 (well under the <=150 MacBook Neo budget)
 */

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { DEFAULT_SCALE_OVERRIDES } from "@dbr/shared";
import type { BuiltMap, MapBuildOptions } from "../types";
import {
  CBD_BOUNDS,
  CBD_CROSSWALKS,
  CBD_ROADS,
  CBD_ROUNDABOUTS,
  buildCbdStreetProps,
  samplePolylineEvery,
  type PlacedStreetProp,
  type Pt2,
} from "./cbdData";
import { CBD_BUILDINGS, type CbdBuildingDef } from "./osmBuildings";
import { createWodongaCbdTrackAndQuery } from "./trackData";

// --- Geometry helper utilities ---

function colorizeGeo(geo: THREE.BufferGeometry, hex: string): THREE.BufferGeometry {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo.clone();
  const pos = nonIndexed.getAttribute("position");
  const c = new THREE.Color(hex);
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  nonIndexed.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  nonIndexed.deleteAttribute("uv");
  nonIndexed.computeVertexNormals();
  return nonIndexed;
}

function addBox(
  bucket: THREE.BufferGeometry[],
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  hex: string,
  rotY = 0,
  rotX = 0,
  rotZ = 0,
) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rotX) g.rotateX(rotX);
  if (rotZ) g.rotateZ(rotZ);
  if (rotY) g.rotateY(rotY);
  g.translate(x, y, z);
  bucket.push(colorizeGeo(g, hex));
  g.dispose();
}

function addCyl(
  bucket: THREE.BufferGeometry[],
  rt: number,
  rb: number,
  h: number,
  segs: number,
  x: number,
  y: number,
  z: number,
  hex: string,
) {
  const g = new THREE.CylinderGeometry(rt, rb, h, segs);
  g.translate(x, y, z);
  bucket.push(colorizeGeo(g, hex));
  g.dispose();
}

function addExtrudedPoly(
  bucket: THREE.BufferGeometry[],
  pts: Pt2[],
  height: number,
  yBase: number,
  hex: string,
) {
  if (pts.length < 3) return;
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], -pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], -pts[i][1]);
  }
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
  g.rotateX(-Math.PI * 0.5);
  g.translate(0, yBase, 0);
  bucket.push(colorizeGeo(g, hex));
  g.dispose();
}

function addFlatQuad(
  bucket: THREE.BufferGeometry[],
  w: number,
  d: number,
  x: number,
  y: number,
  z: number,
  hex: string,
  rotY = 0,
) {
  const g = new THREE.PlaneGeometry(w, d);
  g.rotateX(-Math.PI * 0.5);
  if (rotY) g.rotateY(rotY);
  g.translate(x, y, z);
  bucket.push(colorizeGeo(g, hex));
  g.dispose();
}

function addFlatRibbonSegment(
  bucket: THREE.BufferGeometry[],
  a: Pt2,
  b: Pt2,
  width: number,
  y: number,
  hex: string,
  latOffset = 0,
) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len = Math.hypot(dx, dz);
  if (len < 0.05) return;
  const nx = -dz / len;
  const nz = dx / len;
  const mx = (a[0] + b[0]) * 0.5 + nx * latOffset;
  const mz = (a[1] + b[1]) * 0.5 + nz * latOffset;
  const yaw = Math.atan2(dx, dz);
  addFlatQuad(bucket, width, len + 0.35, mx, y, mz, hex, yaw);
}

function addRibbonSegment(
  bucket: THREE.BufferGeometry[],
  a: Pt2,
  b: Pt2,
  width: number,
  height: number,
  yBottom: number,
  hex: string,
  latOffset = 0,
) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len = Math.hypot(dx, dz);
  if (len < 0.05) return;
  const nx = -dz / len;
  const nz = dx / len;
  const mx = (a[0] + b[0]) * 0.5 + nx * latOffset;
  const mz = (a[1] + b[1]) * 0.5 + nz * latOffset;
  const yaw = Math.atan2(dx, dz);
  addBox(bucket, width, height, len + 0.35, mx, yBottom + height * 0.5, mz, hex, yaw);
}

// --- Instanced Prop Geometry Builders (1 draw call per prop type) ---

function makeTreeGeo(canopyHex: string, darkHex: string, trunkH: number, crownR: number, style: "round" | "eucalypt" | "palm"): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  if (style === "palm") {
    addCyl(parts, 0.34, 0.55, 6.4, 7, 0, 3.2, 0, "#7C634E");
    addCyl(parts, 0.52, 0.36, 0.7, 7, 0, 6.4, 0, "#5C4735");
    // 10 radiating palm fronds
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2;
      const g = new THREE.ConeGeometry(0.48, 3.6, 4);
      g.rotateZ(-Math.PI * 0.38);
      g.translate(1.5, 6.85, 0);
      g.rotateY(ang);
      parts.push(colorizeGeo(g, i % 2 === 0 ? "#5F7A46" : "#4E6838"));
      g.dispose();
    }
    return mergeGeometries(parts, false)!;
  }

  addCyl(parts, 0.18, 0.28, trunkH, 6, 0, trunkH * 0.5, 0, style === "eucalypt" ? "#B8B0A0" : "#5B4332");
  if (style === "eucalypt") {
    const c1 = new THREE.DodecahedronGeometry(crownR, 0);
    c1.scale(1.1, 0.9, 1.0);
    c1.translate(0, trunkH + crownR * 0.8, 0);
    parts.push(colorizeGeo(c1, canopyHex));
    c1.dispose();

    const c2 = new THREE.DodecahedronGeometry(crownR * 0.75, 0);
    c2.translate(crownR * 0.55, trunkH + crownR * 1.35, -crownR * 0.3);
    parts.push(colorizeGeo(c2, darkHex));
    c2.dispose();

    const c3 = new THREE.DodecahedronGeometry(crownR * 0.7, 0);
    c3.translate(-crownR * 0.5, trunkH + crownR * 1.15, crownR * 0.35);
    parts.push(colorizeGeo(c3, canopyHex));
    c3.dispose();
  } else {
    const c1 = new THREE.IcosahedronGeometry(crownR, 0);
    c1.scale(1.05, 0.88, 1.05);
    c1.translate(0, trunkH + crownR * 0.72, 0);
    parts.push(colorizeGeo(c1, darkHex));
    c1.dispose();

    const c2 = new THREE.IcosahedronGeometry(crownR * 0.78, 0);
    c2.translate(crownR * 0.28, trunkH + crownR * 1.12, -crownR * 0.18);
    parts.push(colorizeGeo(c2, canopyHex));
    c2.dispose();
  }
  return mergeGeometries(parts, false)!;
}

function makeBenchGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Timber seat slats & backrest
  addBox(parts, 1.75, 0.08, 0.46, 0, 0.46, 0, "#8B6443");
  addBox(parts, 1.75, 0.32, 0.07, 0, 0.74, -0.22, "#7C583A", 0, -0.15);
  // Black steel legs & armrests
  addBox(parts, 0.08, 0.46, 0.48, -0.76, 0.23, 0, "#2E3238");
  addBox(parts, 0.08, 0.46, 0.48, 0.76, 0.23, 0, "#2E3238");
  addBox(parts, 0.08, 0.22, 0.46, -0.76, 0.56, 0, "#2E3238");
  addBox(parts, 0.08, 0.22, 0.46, 0.76, 0.56, 0, "#2E3238");
  return mergeGeometries(parts, false)!;
}

function makeBinGeo(wodongaStyle: boolean): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  if (wodongaStyle) {
    // Timber-slat & pale-grey steel hooded Wodonga bin
    addBox(parts, 0.62, 0.92, 0.52, 0, 0.46, 0, "#9A744E");
    addBox(parts, 0.68, 0.14, 0.58, 0, 0.96, 0, "#C4C9CE");
    addBox(parts, 0.64, 0.24, 0.54, 0, 1.12, 0, "#3A3F45");
  } else {
    addCyl(parts, 0.26, 0.24, 0.96, 7, 0, 0.48, 0, "#3A3F45");
    addCyl(parts, 0.28, 0.28, 0.12, 7, 0, 1.0, 0, "#D96B27"); // orange trim lid
  }
  return mergeGeometries(parts, false)!;
}

function makeHeritageDoubleLightGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Base plinth & tall tapered black pole
  addCyl(parts, 0.18, 0.24, 0.9, 6, 0, 0.45, 0, "#262A30");
  addCyl(parts, 0.08, 0.14, 6.4, 6, 0, 3.6, 0, "#2B3036");
  // Twin curved outreach arms & hanging bell luminaires
  addBox(parts, 2.3, 0.08, 0.08, 0, 6.65, 0, "#2B3036");
  addCyl(parts, 0.14, 0.26, 0.34, 6, -1.1, 6.42, 0, "#2B3036");
  addCyl(parts, 0.14, 0.26, 0.34, 6, 1.1, 6.42, 0, "#2B3036");
  addCyl(parts, 0.16, 0.12, 0.14, 6, -1.1, 6.22, 0, "#FFF3C4");
  addCyl(parts, 0.16, 0.12, 0.14, 6, 1.1, 6.22, 0, "#FFF3C4");
  return mergeGeometries(parts, false)!;
}

function makeVergeLightGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  addCyl(parts, 0.07, 0.12, 5.2, 6, 0, 2.6, 0, "#32373E");
  addBox(parts, 1.15, 0.07, 0.07, 0.52, 5.15, 0, "#32373E", 0, 0, 0.12);
  addBox(parts, 0.42, 0.10, 0.22, 1.08, 5.20, 0, "#E5E8EC");
  return mergeGeometries(parts, false)!;
}

function makeSilverDoubleLightGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  addCyl(parts, 0.10, 0.16, 8.2, 6, 0, 4.1, 0, "#B8C0C8");
  addBox(parts, 2.8, 0.08, 0.08, 0, 8.15, 0, "#B8C0C8");
  addBox(parts, 0.55, 0.12, 0.24, -1.35, 8.1, 0, "#EAECEF");
  addBox(parts, 0.55, 0.12, 0.24, 1.35, 8.1, 0, "#EAECEF");
  return mergeGeometries(parts, false)!;
}

function makeTrafficSignalGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  addCyl(parts, 0.12, 0.16, 6.0, 6, 0, 3.0, 0, "#282C32");
  addBox(parts, 4.4, 0.14, 0.14, 2.1, 5.6, 0, "#282C32");
  // Signal heads (overhead & post)
  addBox(parts, 0.36, 0.92, 0.28, 3.6, 5.15, 0, "#22252A");
  addBox(parts, 0.22, 0.22, 0.05, 3.6, 5.42, 0.15, "#E53E3E");
  addBox(parts, 0.22, 0.22, 0.05, 3.6, 5.15, 0.15, "#ECC94B");
  addBox(parts, 0.22, 0.22, 0.05, 3.6, 4.88, 0.15, "#48BB78");
  addBox(parts, 0.34, 0.85, 0.26, 0, 3.2, 0.22, "#22252A");
  return mergeGeometries(parts, false)!;
}

function makePlanterBrickGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  addBox(parts, 1.75, 0.42, 1.75, 0, 0.21, 0, "#9E4F3D");
  addBox(parts, 1.85, 0.08, 1.85, 0, 0.44, 0, "#B86752");
  addBox(parts, 1.48, 0.08, 1.48, 0, 0.41, 0, "#5A4636");
  return mergeGeometries(parts, false)!;
}

function makeBollardGeo(hex: string): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  addCyl(parts, 0.08, 0.09, 0.92, 6, 0, 0.46, 0, hex);
  addCyl(parts, 0.085, 0.085, 0.08, 6, 0, 0.78, 0, "#F7F7F2");
  return mergeGeometries(parts, false)!;
}

function makeFlagpoleGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  addCyl(parts, 0.06, 0.10, 8.2, 6, 0, 4.1, 0, "#D6DCE2");
  // Double-sided vertical Wodonga banner (white/blue)
  addBox(parts, 0.05, 2.3, 0.85, 0, 6.6, 0.48, "#F4F6F8");
  addBox(parts, 0.06, 2.3, 0.35, 0, 6.6, 0.72, "#2B6CB0");
  return mergeGeometries(parts, false)!;
}

function makeBusShelterGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Charcoal steel frame & flat roof
  addBox(parts, 3.8, 0.14, 1.75, 0, 2.48, 0, "#32373E");
  addBox(parts, 0.1, 2.45, 0.1, -1.75, 1.22, -0.72, "#32373E");
  addBox(parts, 0.1, 2.45, 0.1, 1.75, 1.22, -0.72, "#32373E");
  addBox(parts, 0.1, 2.45, 0.1, -1.75, 1.22, 0.72, "#32373E");
  addBox(parts, 0.1, 2.45, 0.1, 1.75, 1.22, 0.72, "#32373E");
  // Tinted glass back panel
  addBox(parts, 3.45, 2.0, 0.06, 0, 1.25, -0.72, "#7C93A6");
  // Internal timber bench
  addBox(parts, 2.4, 0.08, 0.45, 0, 0.48, -0.35, "#8B6443");
  return mergeGeometries(parts, false)!;
}

function makePicnicUmbrellaGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  addBox(parts, 1.7, 0.1, 0.85, 0, 0.76, 0, "#8E6846");
  addBox(parts, 1.7, 0.08, 0.34, 0, 0.44, 0.72, "#8E6846");
  addBox(parts, 1.7, 0.08, 0.34, 0, 0.44, -0.72, "#8E6846");
  addCyl(parts, 0.05, 0.05, 2.55, 6, 0, 1.28, 0, "#3A3F45");
  // White square umbrella canopy
  const canopy = new THREE.ConeGeometry(1.75, 0.55, 4);
  canopy.rotateY(Math.PI * 0.25);
  canopy.translate(0, 2.65, 0);
  parts.push(colorizeGeo(canopy, "#F2F1EB"));
  canopy.dispose();
  return mergeGeometries(parts, false)!;
}

function makeSilverArchGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Iconic Woodland Grove curved silver metal arch sculpture
  const segs = 9;
  const radius = 2.6;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI;
    const a1 = ((i + 1) / segs) * Math.PI;
    const am = (a0 + a1) * 0.5;
    const x = Math.cos(am) * radius;
    const y = Math.sin(am) * radius + 0.6;
    const len = radius * (a1 - a0) + 0.08;
    addBox(parts, len, 0.16, 0.16, x, y, 0, "#C2CBD4", 0, 0, am - Math.PI * 0.5);
  }
  addBox(parts, 0.22, 0.65, 0.22, -radius, 0.32, 0, "#9CA6B0");
  addBox(parts, 0.22, 0.65, 0.22, radius, 0.32, 0, "#9CA6B0");
  return mergeGeometries(parts, false)!;
}

function makePostBoxGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  addBox(parts, 0.58, 1.28, 0.54, 0, 0.64, 0, "#C92A2A");
  addBox(parts, 0.64, 0.12, 0.6, 0, 1.3, 0, "#A61E1E");
  addBox(parts, 0.36, 0.08, 0.06, 0, 1.02, 0.28, "#22252A");
  return mergeGeometries(parts, false)!;
}

// --- Hero Architectural Landmarks ---

function appendHeroLandmarks(bucket: THREE.BufferGeometry[]) {
  // 1. WODONGA WATER TOWER (-58.4, +184.2)
  // Tall cylindrical weathered-concrete shaft (~26m) + wider cylindrical upper drum tank +
  // steel perimeter catwalk & railing + lattice communications mast + red-brick planter & curved plinth
  const wx = -58.4;
  const wz = 184.2;
  addCyl(bucket, 6.2, 6.4, 0.55, 14, wx, 0.28, wz, "#9E4F3D"); // circular red-brick planter kerb
  addCyl(bucket, 5.5, 5.5, 0.45, 14, wx, 0.38, wz, "#6B7C4B"); // planter greenery
  addCyl(bucket, 3.6, 3.9, 17.5, 14, wx, 9.0, wz, "#D4CFC4"); // main concrete shaft
  addCyl(bucket, 5.3, 5.3, 0.45, 14, wx, 17.5, wz, "#464C54"); // steel perimeter catwalk deck
  addCyl(bucket, 5.35, 5.35, 0.95, 14, wx, 18.2, wz, "#5B626B"); // catwalk railing band
  addCyl(bucket, 4.95, 4.95, 6.8, 14, wx, 21.4, wz, "#DCD7CC"); // wider cylindrical upper drum tank
  addCyl(bucket, 5.1, 5.1, 0.4, 14, wx, 24.9, wz, "#9B9E9F"); // flat roof lip
  addCyl(bucket, 0.16, 0.42, 6.5, 6, wx, 28.2, wz, "#8A929A"); // lattice communications mast
  // Curved red-brick "WOODLAND GROVE" signage plinth facing the roundabout
  addBox(bucket, 9.5, 1.15, 0.65, wx - 4.5, 0.58, wz + 9.2, "#9E4F3D", 0.35);
  addBox(bucket, 5.2, 0.45, 0.72, wx - 4.5, 0.78, wz + 9.2, "#EAE6DC", 0.35);

  // 2. THE CUBE WODONGA (+32.5, +138.8) — civic cultural plaza (placed in staticRoads to avoid shadow acne),
  // white square-grid facade, pink/magenta pixel mosaic, dark charcoal horizontal louvres, angled dark steel struts, rear flytower
  addBox(bucket, 26.0, 9.2, 22.0, 28.0, 4.6, 138.0, "#ECEEEB", -0.45); // main white volume
  addBox(bucket, 16.0, 14.5, 16.0, 38.0, 7.25, 143.0, "#DCE0DC", -0.45); // taller rear flytower
  addBox(bucket, 0.45, 3.2, 10.5, 14.64, 6.8, 135.43, "#C84B9B", -0.45); // magenta pixel mosaic panel (flush west facade)
  addBox(bucket, 0.55, 5.8, 8.5, 18.55, 6.0, 127.33, "#33373D", -0.45); // dark charcoal louvre screen (flush west facade)
  addBox(bucket, 0.45, 3.6, 20.5, 16.20, 1.8, 132.30, "#4B5D6E", -0.45); // ground-floor recessed glazing (flush west facade)
  // Angled dark steel structural struts along the west awning edge
  for (let i = -2; i <= 2; i++) {
    const lz = i * 4.0;
    addBox(bucket, 0.32, 4.6, 0.32, 15.21 - 0.435 * lz, 2.2, 131.82 + 0.900 * lz, "#2E3238", -0.45, 0, 0.22);
  }

  // 3. HYPHEN — WODONGA LIBRARY GALLERY (-4.2, +196.9)
  // Cantilevered rust-orange/Corten steel upper box over open undercroft breezeway + white precast concrete fins
  addBox(bucket, 32.0, 4.4, 24.0, -2.0, 6.8, 196.0, "#AE5332", -0.45); // cantilevered Corten steel upper box
  addBox(bucket, 24.0, 4.6, 18.0, 2.0, 2.3, 198.0, "#3A444F", -0.45); // recessed ground glass & dark concrete
  // Angled white precast vertical concrete fins along the Hovell St frontage
  for (let i = 0; i < 8; i++) {
    addBox(bucket, 0.38, 4.6, 1.4, -14.5 + i * 2.2, 2.3, 186.0 + i * 2.8, "#EAE8E2", -0.2);
  }
  // Colourful vertical feather flags in the undercroft
  addBox(bucket, 0.12, 3.2, 0.65, -10.0, 1.6, 178.0, "#ECC94B", -0.45);
  addBox(bucket, 0.12, 3.2, 0.65, -8.5, 1.6, 181.0, "#D53F8C", -0.45);

  // 4. WODONGA POST OFFICE (-43.4, +49.9) — 4 distinctive white sawtooth roof monitors
  for (let i = 0; i < 4; i++) {
    addBox(bucket, 18.0, 1.65, 3.2, -43.5, 6.2, 38.0 + i * 7.8, "#F2F0EA", 0, 0.25);
  }

  // 5. WODONGA PLACE LIME-GREEN PORTAL FRAMES (High St West, z = -140 & z = -170)
  for (const pz of [-138, -168]) {
    addBox(bucket, 2.2, 8.8, 0.65, -93.0, 4.4, pz - 3.2, "#7AC143");
    addBox(bucket, 2.2, 8.8, 0.65, -93.0, 4.4, pz + 3.2, "#7AC143");
    addBox(bucket, 2.4, 1.1, 7.2, -93.0, 8.6, pz, "#7AC143");
  }

  // 6. MANN CENTRAL SHOPPING CENTRE PORTAL & COLES/KMART CORTEN ANCHOR TOWERS (Elgin Blvd North)
  // West corner tower at High St & Elgin Blvd (Burger Urge / Bowl & Roll / Kmart)
  addBox(bucket, 16.0, 9.2, 12.0, -64.0, 4.6, -224.0, "#9E4D32", 0.45);
  addBox(bucket, 8.0, 1.4, 0.35, -60.0, 7.6, -217.5, "#C92A2A", 0.45); // red Coles/Kmart sign band
  // Central Mann Central black-steel & timber plaza portal (~100m along Elgin Blvd)
  addBox(bucket, 16.0, 0.85, 5.5, 14.0, 6.8, -182.0, "#2E3238", 0.49);
  addBox(bucket, 0.55, 6.8, 0.55, 8.0, 3.4, -185.0, "#2E3238", 0.49);
  addBox(bucket, 0.55, 6.8, 0.55, 20.0, 3.4, -178.5, "#2E3238", 0.49);
  // East corner tower at Elgin Blvd & Hovell St (Coles / Kmart)
  addBox(bucket, 15.0, 9.5, 13.0, 95.0, 4.75, -138.0, "#9B4B30", 0.49);
  addBox(bucket, 6.5, 1.3, 0.35, 92.0, 7.8, -131.5, "#C92A2A", 0.49); // red Coles sign
  addBox(bucket, 6.5, 1.3, 0.35, 102.0, 7.8, -138.0, "#2563EB", -1.08); // blue Kmart sign

  // 7. PEARL ENERGY SERVICE STATION (-16.8, +255.2) — white-and-blue fuel canopy + bowsers + blue pylon
  addBox(bucket, 16.0, 0.9, 10.0, -17.0, 4.8, 255.0, "#F2F4F7", 0.15);
  addBox(bucket, 16.2, 0.45, 10.2, -17.0, 5.35, 255.0, "#2563EB", 0.15);
  for (const [bx, bz] of [[-21, 252], [-13, 252], [-21, 258], [-13, 258]]) {
    addBox(bucket, 0.5, 4.8, 0.5, bx, 2.4, bz, "#D6DCE2");
    addBox(bucket, 1.1, 1.6, 0.7, bx, 0.8, bz + 1.1, "#EAECEF");
  }
  addBox(bucket, 1.4, 6.8, 0.5, -28.0, 3.4, 249.0, "#2563EB", 0.4); // blue price pylon

  // 8. WODONGA CITY COUNCIL 4-STOREY WHITE TOWER & LOW WHITE RETAINING WALL (+70.9, +61.9)
  addBox(bucket, 24.0, 14.5, 18.0, 74.0, 7.25, 62.0, "#EBE7DF", -0.49);
  for (let fl = 0; fl < 3; fl++) {
    addBox(bucket, 24.3, 1.6, 18.3, 74.0, 3.4 + fl * 3.6, 62.0, "#4B5D6E", -0.49); // horizontal window bands
  }
  addBox(bucket, 18.0, 2.2, 13.0, 74.0, 15.5, 62.0, "#43474D", -0.49); // dark penthouse parapet
  addBox(bucket, 0.55, 0.95, 58.0, 44.0, 0.48, 52.0, "#EAE6DC", -0.49); // low white brick retaining wall
}

// --- Generic OSM Building Extruder with Street-View Facades, Windows & Awnings ---

function appendStyledBuilding(bucket: THREE.BufferGeometry[], b: CbdBuildingDef) {
  // Skip buildings replaced completely by custom hero geometry
  if (b.hero === "water_tower" || b.hero === "the_cube" || b.hero === "hyphen" || b.hero === "pearl_energy") {
    return;
  }

  // Main building volume
  addExtrudedPoly(bucket, b.pts, b.height, 0.02, b.wall);

  // Parapet / roof trim cap
  addExtrudedPoly(bucket, b.pts, 0.45, b.height + 0.02, b.trim);

  // Compute signed area to orient outward edge normals reliably (in XZ space)
  let signedArea = 0;
  for (let i = 0; i < b.pts.length; i++) {
    const a = b.pts[i];
    const c = b.pts[(i + 1) % b.pts.length];
    signedArea += a[0] * c[1] - c[0] * a[1];
  }
  const windingSign = signedArea >= 0 ? 1 : -1;

  // Target outward normal direction for street-facing awnings & glazing
  const targetDir: Record<CbdBuildingDef["awningSide"], [number, number] | null> = {
    E: [1, 0],
    W: [-1, 0],
    N: [0, -1],
    S: [0, 1],
    ALL: null,
    none: null,
  };

  if (b.awningSide !== "none") {
    const awningH = 3.25;
    const awningDepth = 2.2;
    const td = targetDir[b.awningSide];

    for (let i = 0; i < b.pts.length; i++) {
      const a = b.pts[i];
      const c = b.pts[(i + 1) % b.pts.length];
      const dx = c[0] - a[0];
      const dz = c[1] - a[1];
      const len = Math.hypot(dx, dz);
      if (len < 3.0 || len > 55.0) continue;

      // Outward unit normal in XZ
      const nx = (dz / len) * windingSign;
      const nz = (-dx / len) * windingSign;

      // Verify outward normal points away from centroid
      const mx = (a[0] + c[0]) * 0.5;
      const mz = (a[1] + c[1]) * 0.5;
      const dotCenter = (mx - b.cx) * nx + (mz - b.cz) * nz;
      const onx = dotCenter >= 0 ? nx : -nx;
      const onz = dotCenter >= 0 ? nz : -nz;

      const matches = b.awningSide === "ALL" || (td !== null && onx * td[0] + onz * td[1] > 0.62);
      if (!matches) continue;

      const yaw = Math.atan2(dx, dz);
      const stripLen = Math.max(1.5, len - 0.6);

      // Edge-aligned shopfront glazing
      addBox(bucket, 0.16, 2.45, stripLen, mx + onx * 0.08, 1.35, mz + onz * 0.08, "#3E5060", yaw);

      // Edge-aligned cantilevered street awning
      if (b.awning) {
        addBox(
          bucket,
          awningDepth,
          0.34,
          stripLen,
          mx + onx * (awningDepth * 0.5),
          awningH,
          mz + onz * (awningDepth * 0.5),
          b.awning,
          yaw,
        );
      }

      // Edge-aligned upper-storey ribbon window band on 2+ storey buildings
      if (b.height >= 7.2) {
        addBox(bucket, 0.16, 1.6, Math.max(1.5, len - 1.2), mx + onx * 0.08, 5.4, mz + onz * 0.08, "#4A5D70", yaw);
      }
    }
  }
}

// --- Main Map Builder ---

export function buildWodongaCbdMap(options?: MapBuildOptions): BuiltMap {
  const ws = options?.scale?.worldScale ?? DEFAULT_SCALE_OVERRIDES.worldScale;
  const tw = options?.scale?.trackWidthScale ?? DEFAULT_SCALE_OVERRIDES.trackWidthScale;
  const showRaceLine = options?.showRaceLine ?? true;

  const { track, spatialQuery: spatial } = createWodongaCbdTrackAndQuery(options?.scale);

  const root = new THREE.Group();
  root.name = "WodongaCbdMap";
  const worldGroup = new THREE.Group();
  worldGroup.scale.setScalar(ws);
  root.add(worldGroup);

  const disposables: (THREE.BufferGeometry | THREE.Material)[] = [];
  const matteMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.04,
    flatShading: true,
  });
  // Dedicated polygonOffset material for flat road markings: eliminates z-fighting & shadow-acne at all distances
  const markingsMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.90,
    metalness: 0.02,
    flatShading: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  disposables.push(matteMat, markingsMat);

  const staticGround: THREE.BufferGeometry[] = [];
  const staticRoads: THREE.BufferGeometry[] = [];
  const staticMarkings: THREE.BufferGeometry[] = [];
  const staticBuildings: THREE.BufferGeometry[] = [];

  // 1. Base terrain & urban lawns (Meadow Green + Civic/Park lawns + Carparks)
  const bw = CBD_BOUNDS.maxX - CBD_BOUNDS.minX + 180;
  const bd = CBD_BOUNDS.maxZ - CBD_BOUNDS.minZ + 180;
  addBox(
    staticGround,
    bw,
    0.4,
    bd,
    (CBD_BOUNDS.minX + CBD_BOUNDS.maxX) * 0.5,
    -0.2,
    (CBD_BOUNDS.minZ + CBD_BOUNDS.maxZ) * 0.5,
    "#A4C36A", // STYLE_GUIDE Meadow Green
  );

  // Urban concrete/asphalt block pads (Council Car Park, Mann Central Car Park, Civic Car Park)
  addBox(staticGround, 52, 0.05, 88, 12, 0.01, -40, "#8B9096"); // Council Car Park (west of Hovell St)
  addBox(staticGround, 78, 0.05, 48, 22, 0.01, -210, "#9EA3A8"); // Mann Central Plaza apron
  addBox(staticGround, 48, 0.05, 40, 48, 0.01, 95, "#8E9298", -0.49); // Civic Car Park (between Council & The Cube)

  // Woodland Grove Civic Park lawn (between High St & Hovell St, z = 110..195) — top 0.045m cleanly below 0.06m asphalt
  addExtrudedPoly(
    staticGround,
    [
      [-70, 108],
      [-26, 118],
      [-52, 198],
      [-70, 198],
    ],
    0.045,
    0.0,
    "#92B85B",
  );

  // The Cube civic plaza pad (castShadow=false in staticRoads so flat slab has zero self-shadowing acne)
  addBox(staticRoads, 28.0, 0.14, 48.0, 4.0, 0.07, 134.0, "#D4D6D2", -0.45);

  // 2. Road Carriageways, Concrete Curbs, Footpaths (Red Brick vs Grey Paver), Medians & Bike Lanes
  for (const road of CBD_ROADS) {
    const roadW = road.width * tw;
    const fpW = road.footpathWidth;
    const leftColor = road.leftPaving === "red_brick" ? "#B0624C" : "#C5C8CC";
    const rightColor = road.rightPaving === "red_brick" ? "#B0624C" : "#C5C8CC";

    for (let i = 0; i < road.pts.length - 1; i++) {
      const a = road.pts[i];
      const b = road.pts[i + 1];

      // Asphalt carriageway
      addRibbonSegment(staticRoads, a, b, roadW, 0.06, 0.0, "#4B5058");

      // Concrete barrier curbs (0.28m wide, 0.18m high) on both sides
      addRibbonSegment(staticRoads, a, b, 0.32, 0.18, 0.02, "#D2D5D9", -(roadW * 0.5 + 0.16));
      addRibbonSegment(staticRoads, a, b, 0.32, 0.18, 0.02, "#D2D5D9", roadW * 0.5 + 0.16);

      // Raised footpaths outside curbs (y = 0.16m)
      addRibbonSegment(staticRoads, a, b, fpW, 0.16, 0.0, leftColor, -(roadW * 0.5 + 0.32 + fpW * 0.5));
      addRibbonSegment(staticRoads, a, b, fpW, 0.16, 0.0, rightColor, roadW * 0.5 + 0.32 + fpW * 0.5);

      // Elgin Blvd green-painted kerbside bike lanes (flat upward quad in RoadMarkings)
      if (road.hasBikeLanes) {
        addFlatRibbonSegment(staticMarkings, a, b, 1.15, 0.068, "#3E8E5A", -(roadW * 0.5 - 0.9));
        addFlatRibbonSegment(staticMarkings, a, b, 1.15, 0.068, "#3E8E5A", roadW * 0.5 - 0.9);
      }
    }

    // Dashed white lane lines & angled parking stripes (skip over crosswalks)
    const dashes = samplePolylineEvery(road.pts, 6.5, 8, 8);
    dashes.forEach((s) => {
      if (CBD_CROSSWALKS.some((cw) => Math.hypot(s.x - cw.x, s.z - cw.z) < 5.5)) return;
      if (!road.median) {
        addFlatQuad(staticMarkings, 0.16, 2.8, s.x, 0.072, s.z, "#EEF0F2", s.yaw);
      } else {
        const nx = -s.dirZ;
        const nz = s.dirX;
        const laneOff = roadW * 0.25;
        addFlatQuad(staticMarkings, 0.14, 2.4, s.x - nx * laneOff, 0.072, s.z - nz * laneOff, "#E8EBEE", s.yaw);
        addFlatQuad(staticMarkings, 0.14, 2.4, s.x + nx * laneOff, 0.072, s.z + nz * laneOff, "#E8EBEE", s.yaw);
      }
      // Nose-in angled parking bay lines
      if (road.hasAngledParking === "both") {
        const nx = -s.dirZ;
        const nz = s.dirX;
        const pOff = roadW * 0.5 - 1.4;
        addFlatQuad(staticMarkings, 2.4, 0.12, s.x - nx * pOff, 0.072, s.z - nz * pOff, "#DDE0E4", s.yaw + 0.35);
        addFlatQuad(staticMarkings, 2.4, 0.12, s.x + nx * pOff, 0.072, s.z + nz * pOff, "#DDE0E4", s.yaw - 0.35);
      }
    });

    // Raised concrete-curbed central median strip (inset infill slightly to prevent end-cap z-fighting)
    if (road.median) {
      const m = road.median;
      const medSamples = samplePolylineEvery(road.pts, 8.0, m.trimStart, m.trimEnd);
      const infillHex = m.style === "planted" ? "#6F8A48" : m.style === "red_brick" ? "#A85640" : "#C8CCD0";
      for (let i = 0; i < medSamples.length - 1; i++) {
        const s0 = medSamples[i];
        const s1 = medSamples[i + 1];
        const midT = (s0.t + s1.t) * 0.5;
        if (m.breaks.some((bt) => Math.abs(midT - bt) < 0.025)) continue;
        addRibbonSegment(staticRoads, [s0.x, s0.z], [s1.x, s1.z], m.width, 0.18, 0.04, "#D2D5D9");
        // Inset infill horizontally by 0.25m on each end so vertical faces never overlap curb caps
        const dx = s1.x - s0.x;
        const dz = s1.z - s0.z;
        const segL = Math.hypot(dx, dz) || 1;
        const ix0 = s0.x + (dx / segL) * 0.18;
        const iz0 = s0.z + (dz / segL) * 0.18;
        const ix1 = s1.x - (dx / segL) * 0.18;
        const iz1 = s1.z - (dz / segL) * 0.18;
        addRibbonSegment(staticRoads, [ix0, iz0], [ix1, iz1], m.width - 0.36, 0.06, 0.22, infillHex);
      }
    }
  }

  // 3. Roundabouts (Lawrence St Roundabout & Elgin/Hovell Palm Roundabout)
  for (const rab of CBD_ROUNDABOUTS) {
    // Circulating asphalt ring
    addCyl(staticRoads, rab.outerRadius, rab.outerRadius, 0.06, 32, rab.cx, 0.03, rab.cz, "#4B5058");
    // Outer concrete curb lip ring (approximate via 24 segments? No, simple raised apron + inner island!)
    // Inner mountable apron (exposed-aggregate concrete on Lawrence, red brick on Elgin/Hovell)
    addCyl(staticRoads, rab.innerRadius + rab.apronWidth, rab.innerRadius + rab.apronWidth, 0.14, 28, rab.cx, 0.07, rab.cz, rab.apronColor);
    // Concrete rollover curb edge
    addCyl(staticRoads, rab.innerRadius + 0.35, rab.innerRadius + 0.35, 0.20, 28, rab.cx, 0.10, rab.cz, "#D2D5D9");
    // Central grass island
    addCyl(staticRoads, rab.innerRadius, rab.innerRadius, 0.22, 28, rab.cx, 0.11, rab.cz, "#8FB458");

    if (rab.style === "lawrence") {
      // Kidney-shaped terracotta-brick raised garden bed in center of Lawrence St Roundabout
      addCyl(staticRoads, 11.5, 11.8, 0.42, 16, rab.cx + 1.0, 0.21, rab.cz + 1.5, "#A85640");
      addCyl(staticRoads, 10.6, 10.6, 0.46, 16, rab.cx + 1.0, 0.23, rab.cz + 1.5, "#5E7642");
      // Dashed circulating lane ring (2 lanes, flat upward quads in RoadMarkings)
      const midR = (rab.innerRadius + rab.apronWidth + rab.outerRadius) * 0.5;
      for (let k = 0; k < 28; k++) {
        const a = (k / 28) * Math.PI * 2;
        addFlatQuad(staticMarkings, 0.18, 2.4, rab.cx + Math.cos(a) * midR, 0.072, rab.cz + Math.sin(a) * midR, "#EEF0F2", -a);
      }
    } else {
      // Clipped circular green box hedge around the Canary Island date palm
      addCyl(staticRoads, 4.2, 4.3, 0.55, 16, rab.cx, 0.38, rab.cz, "#A85640");
      addCyl(staticRoads, 3.8, 3.8, 0.85, 16, rab.cx, 0.58, rab.cz, "#4B6B3B");
    }
  }

  // 4. Pedestrian Zebra Crossings & Start/Finish Checkered Strip
  for (const cw of CBD_CROSSWALKS) {
    const stripes = Math.floor(cw.width / 1.15);
    for (let i = 0; i < stripes; i++) {
      const off = (i - (stripes - 1) * 0.5) * 1.15;
      const sx = cw.x + Math.cos(cw.yaw) * off;
      const sz = cw.z - Math.sin(cw.yaw) * off;
      addFlatQuad(staticMarkings, 0.58, cw.length, sx, 0.076, sz, "#F4F5F6", cw.yaw);
    }
    if (cw.hasBeacons) {
      const bx = cw.x - Math.cos(cw.yaw) * (cw.width * 0.55);
      const bz = cw.z + Math.sin(cw.yaw) * (cw.width * 0.55);
      addCyl(staticRoads, 0.06, 0.06, 3.2, 6, bx, 1.6, bz, "#32373E");
      addBox(staticRoads, 0.45, 0.45, 0.18, bx, 3.3, bz, "#ECC94B", cw.yaw);
    }
  }

  if (showRaceLine) {
    // Checkered start/finish line on High Street northbound (flat upward quads at y = 0.080)
    const fin = track.checkpoints[0];
    const fx = fin.center.x / ws;
    const fz = fin.center.z / ws;
    const cols = 10;
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < cols; c++) {
        const isWhite = (r + c) % 2 === 0;
        addFlatQuad(
          staticMarkings,
          0.8,
          0.8,
          fx + (c - (cols - 1) * 0.5) * 0.8,
          0.080,
          fz + (r - 0.5) * 0.8,
          isWhite ? "#F7F7F2" : "#2E3238",
        );
      }
    }
  }

  // 5. All 112 Real OSM Buildings + Custom Hero Landmarks
  for (const b of CBD_BUILDINGS) {
    appendStyledBuilding(staticBuildings, b);
  }
  appendHeroLandmarks(staticBuildings);

  // Merge each static bucket into a single draw call!
  let totalTris = 0;
  let drawCalls = 0;
  for (const [name, bucket, mat, castShadow] of [
    ["Ground", staticGround, matteMat, false],
    ["RoadsAndCurbs", staticRoads, matteMat, false],
    ["RoadMarkings", staticMarkings, markingsMat, false],
    ["BuildingsAndLandmarks", staticBuildings, matteMat, true],
  ] as const) {
    if (bucket.length === 0) continue;
    const merged = mergeGeometries(bucket, false);
    bucket.forEach((g) => g.dispose());
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.name = name;
    mesh.receiveShadow = true;
    mesh.castShadow = castShadow;
    worldGroup.add(mesh);
    disposables.push(merged);
    totalTris += merged.getAttribute("position").count / 3;
    drawCalls += 1;
  }

  // 6. Instanced Street Furniture (Trees, Benches, Bins, Light Posts, Planters, Bollards, Flags, Shelters)
  const placedProps = buildCbdStreetProps();
  const propGeos: Record<PlacedStreetProp["kind"], THREE.BufferGeometry> = {
    tree_autumn_red: makeTreeGeo("#C84B31", "#9C3422", 2.4, 2.5, "round"),
    tree_autumn_amber: makeTreeGeo("#D9822B", "#B5621E", 2.4, 2.4, "round"),
    tree_plane_green: makeTreeGeo("#6E8B4A", "#536E38", 2.9, 3.2, "round"),
    tree_eucalypt: makeTreeGeo("#748B62", "#586E4A", 4.2, 2.8, "eucalypt"),
    tree_palm: makeTreeGeo("#5F7A46", "#4E6838", 6.4, 2.2, "palm"),
    bench: makeBenchGeo(),
    bin_wodonga: makeBinGeo(true),
    bin_dark: makeBinGeo(false),
    light_heritage_double: makeHeritageDoubleLightGeo(),
    light_verge_angled: makeVergeLightGeo(),
    light_silver_double: makeSilverDoubleLightGeo(),
    traffic_signal: makeTrafficSignalGeo(),
    planter_brick: makePlanterBrickGeo(),
    bollard_steel: makeBollardGeo("#C8D0D8"),
    bollard_black: makeBollardGeo("#2E3238"),
    flagpole_wodonga: makeFlagpoleGeo(),
    bus_shelter: makeBusShelterGeo(),
    picnic_umbrella: makePicnicUmbrellaGeo(),
    silver_arch: makeSilverArchGeo(),
    post_box_red: makePostBoxGeo(),
  };

  const grouped = new Map<PlacedStreetProp["kind"], PlacedStreetProp[]>();
  for (const p of placedProps) {
    const arr = grouped.get(p.kind) ?? [];
    arr.push(p);
    grouped.set(p.kind, arr);
  }

  const dummy = new THREE.Object3D();
  let instanceCount = 0;
  let flagpoleMesh: THREE.InstancedMesh | null = null;
  let flagpoleProps: PlacedStreetProp[] = [];

  for (const [kind, list] of grouped.entries()) {
    const geo = propGeos[kind];
    disposables.push(geo);
    const inst = new THREE.InstancedMesh(geo, matteMat, list.length);
    inst.name = `Inst_${kind}`;
    inst.castShadow = kind.startsWith("tree_") || kind.startsWith("light_") || kind === "bus_shelter";
    inst.receiveShadow = true;

    list.forEach((p, idx) => {
      const yOff = kind.startsWith("tree_") || kind === "bench" || kind.startsWith("bin_") || kind === "planter_brick" ? 0.14 : 0.04;
      dummy.position.set(p.x, yOff, p.z);
      dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.setScalar(p.scale ?? 1.0);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    worldGroup.add(inst);

    if (kind === "flagpole_wodonga") {
      flagpoleMesh = inst;
      flagpoleProps = list;
    }

    drawCalls += 1;
    instanceCount += list.length;
    totalTris += (geo.getAttribute("position").count / 3) * list.length;
  }

  // Dispose unused prop geos
  for (const [kind, geo] of Object.entries(propGeos)) {
    if (!grouped.has(kind as PlacedStreetProp["kind"])) {
      geo.dispose();
    }
  }

  function update(timeSec: number) {
    // Gentle breeze sway on the Wodonga flagpoles
    if (flagpoleMesh) {
      flagpoleProps.forEach((p, idx) => {
        dummy.position.set(p.x, 0.04, p.z);
        dummy.rotation.set(0, p.yaw + Math.sin(timeSec * 1.8 + idx * 0.9) * 0.14, 0);
        dummy.scale.setScalar(p.scale ?? 1.0);
        dummy.updateMatrix();
        flagpoleMesh!.setMatrixAt(idx, dummy.matrix);
      });
      flagpoleMesh.instanceMatrix.needsUpdate = true;
    }
  }

  function dispose() {
    for (const d of disposables) d.dispose();
  }

  return {
    root,
    track,
    ...spatial,
    update,
    stats: {
      drawCalls,
      triangles: Math.round(totalTris),
      instanceCount,
    },
    dispose,
  };
}
