import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type {
  BoostStripDef,
  DynamicTrackHazardDef,
  StaticTrackHazardDef,
  TrackDefinition,
  TrackRampDef,
} from "@dbr/shared";
import {
  evalDynamicHazard,
  type DynamicHazardPose,
} from "../gameplay/sim/trackMechanics";

export interface TrackFeatureVisuals {
  group: THREE.Group;
  update(elapsedSec: number, dt: number): void;
  dispose(): void;
}

// ============================================================================
// Geometry & Color Helpers (Non-indexed flat-shaded low-poly style)
// ============================================================================

const _tmpColor = new THREE.Color();

function toVertexColored(
  geo: THREE.BufferGeometry,
  colorHex: number,
  disposeSource = true
): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (disposeSource) geo.dispose();
  if (g.getAttribute("uv")) g.deleteAttribute("uv");

  const pos = g.getAttribute("position");
  const colors = new Float32Array(pos.count * 3);
  _tmpColor.setHex(colorHex);
  for (let i = 0; i < pos.count; i++) {
    colors[i * 3] = _tmpColor.r;
    colors[i * 3 + 1] = _tmpColor.g;
    colors[i * 3 + 2] = _tmpColor.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

function mergeAndDispose(parts: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (parts.length === 0) return null;
  if (parts.length === 1) return parts[0];
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

function boxPart(
  w: number,
  h: number,
  d: number,
  colorHex: number,
  tx = 0,
  ty = 0,
  tz = 0,
  rx = 0,
  ry = 0,
  rz = 0
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx !== 0) g.rotateX(rx);
  if (ry !== 0) g.rotateY(ry);
  if (rz !== 0) g.rotateZ(rz);
  if (tx !== 0 || ty !== 0 || tz !== 0) g.translate(tx, ty, tz);
  return toVertexColored(g, colorHex);
}

function cylPart(
  rTop: number,
  rBot: number,
  h: number,
  seg: number,
  colorHex: number,
  tx = 0,
  ty = 0,
  tz = 0,
  rx = 0,
  ry = 0,
  rz = 0
): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, seg);
  if (rx !== 0) g.rotateX(rx);
  if (ry !== 0) g.rotateY(ry);
  if (rz !== 0) g.rotateZ(rz);
  if (tx !== 0 || ty !== 0 || tz !== 0) g.translate(tx, ty, tz);
  return toVertexColored(g, colorHex);
}

function conePart(
  r: number,
  h: number,
  seg: number,
  colorHex: number,
  tx = 0,
  ty = 0,
  tz = 0,
  rx = 0,
  ry = 0,
  rz = 0
): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(r, h, seg);
  if (rx !== 0) g.rotateX(rx);
  if (ry !== 0) g.rotateY(ry);
  if (rz !== 0) g.rotateZ(rz);
  if (tx !== 0 || ty !== 0 || tz !== 0) g.translate(tx, ty, tz);
  return toVertexColored(g, colorHex);
}

/**
 * Builds an extruded 2D profile in the YZ side-plane (profile points are [z, y])
 * spanning X in [-width/2, +width/2].
 * Local convention: +Z = entry (rear), -Z = launch lip (forward), +Y = up.
 */
function extrudedProfilePart(
  profileZY: ReadonlyArray<readonly [number, number]>,
  width: number,
  colorHex: number,
  offsetX = 0
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  // Shape XY maps to (z, y); after rotateY(-PI/2): local x -> +z, local y -> +y, local z -> -x
  shape.moveTo(profileZY[0][0], profileZY[0][1]);
  for (let i = 1; i < profileZY.length; i++) {
    shape.lineTo(profileZY[i][0], profileZY[i][1]);
  }
  shape.closePath();

  const extrude = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: false,
    steps: 1,
  });
  // Center extrusion depth along Z before rotating so X ends up centered on offsetX
  extrude.translate(0, 0, -width * 0.5);
  extrude.rotateY(-Math.PI * 0.5);
  if (offsetX !== 0) extrude.translate(offsetX, 0, 0);
  return toVertexColored(extrude, colorHex);
}

/** Normalizes a 2D direction vector and returns canonical Three.js yaw (0 faces -Z). */
function dirToBasis(dirX: number, dirZ: number): {
  fx: number;
  fz: number;
  rx: number;
  rz: number;
  yaw: number;
} {
  const len = Math.hypot(dirX, dirZ);
  const fx = len > 1e-5 ? dirX / len : 0;
  const fz = len > 1e-5 ? dirZ / len : -1;
  return {
    fx,
    fz,
    rx: -fz,
    rz: fx,
    yaw: Math.atan2(-fx, -fz),
  };
}

/** Builds a miniature low-poly Aussie orange safety cone (witch's hat) grounded at y=0. */
function buildMiniConeParts(tx: number, ty: number, tz: number, scale = 1.0): THREE.BufferGeometry[] {
  const s = scale;
  return [
    boxPart(0.30 * s, 0.045 * s, 0.30 * s, 0xff5a26, tx, ty + 0.022 * s, tz),
    conePart(0.125 * s, 0.36 * s, 6, 0xff5a26, tx, ty + 0.21 * s, tz),
    cylPart(0.064 * s, 0.090 * s, 0.082 * s, 6, 0xf7f7f2, tx, ty + 0.22 * s, tz),
  ];
}

// ============================================================================
// Shared Procedural CanvasTextures (Scrolling Chevrons)
// ============================================================================

/**
 * Bold yellow/orange forward launch chevrons on dark charcoal.
 * Arrows point toward Canvas y=0 (UV v=1), so decrementing `offset.y` scrolls forward.
 */
function createRampChevronTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#1F2329";
  ctx.fillRect(0, 0, 128, 256);

  // Subtle metallic tread lines
  ctx.fillStyle = "#2A3038";
  for (let y = 0; y < 256; y += 16) {
    ctx.fillRect(10, y, 108, 4);
  }

  // Side yellow trim rails
  ctx.fillStyle = "#FACC15";
  ctx.fillRect(2, 0, 7, 256);
  ctx.fillRect(119, 0, 7, 256);

  // Draw two bold forward chevrons per tile so scrolling loops seamlessly
  for (const baseY of [56, 184]) {
    // Outer gold-yellow chevron
    ctx.beginPath();
    ctx.moveTo(64, baseY - 38);
    ctx.lineTo(112, baseY + 12);
    ctx.lineTo(112, baseY + 42);
    ctx.lineTo(64, baseY - 8);
    ctx.lineTo(16, baseY + 42);
    ctx.lineTo(16, baseY + 12);
    ctx.closePath();
    ctx.fillStyle = "#FACC15";
    ctx.fill();

    // Inner punchy orange chevron accent
    ctx.beginPath();
    ctx.moveTo(64, baseY - 22);
    ctx.lineTo(96, baseY + 12);
    ctx.lineTo(96, baseY + 26);
    ctx.lineTo(64, baseY - 6);
    ctx.lineTo(32, baseY + 26);
    ctx.lineTo(32, baseY + 12);
    ctx.closePath();
    ctx.fillStyle = "#F97316";
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Vibrant cyan -> lime -> gold forward boost pad chevrons.
 * Arrows point toward Canvas y=0 (UV v=1), so decrementing `offset.y` scrolls forward.
 */
function createBoostChevronTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;

  // Dark teal-slate base for maximum daylight pop
  ctx.fillStyle = "#0F2433";
  ctx.fillRect(0, 0, 128, 256);

  // Luminous cyan/lime side edge rails
  const railGrad = ctx.createLinearGradient(0, 256, 0, 0);
  railGrad.addColorStop(0, "#22D3EE");
  railGrad.addColorStop(0.5, "#4ADE80");
  railGrad.addColorStop(1, "#FACC15");
  ctx.fillStyle = railGrad;
  ctx.fillRect(0, 0, 9, 256);
  ctx.fillRect(119, 0, 9, 256);

  // Two large bright forward chevrons per tile
  for (const baseY of [62, 190]) {
    const grad = ctx.createLinearGradient(0, baseY + 46, 0, baseY - 44);
    grad.addColorStop(0, "#22D3EE");
    grad.addColorStop(0.62, "#4ADE80");
    grad.addColorStop(1, "#FACC15");

    ctx.beginPath();
    ctx.moveTo(64, baseY - 44);
    ctx.lineTo(114, baseY + 14);
    ctx.lineTo(114, baseY + 44);
    ctx.lineTo(64, baseY - 12);
    ctx.lineTo(14, baseY + 44);
    ctx.lineTo(14, baseY + 14);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Crisp bright highlight tip at the leading arrow apex
    ctx.beginPath();
    ctx.moveTo(64, baseY - 36);
    ctx.lineTo(88, baseY - 8);
    ctx.lineTo(80, baseY - 4);
    ctx.lineTo(64, baseY - 22);
    ctx.lineTo(48, baseY - 4);
    ctx.lineTo(40, baseY - 8);
    ctx.closePath();
    ctx.fillStyle = "#FEF9C3";
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

// ============================================================================
// 1. Batched Launch Ramps (Body + Scrolling Top Chevron Strip)
// ============================================================================

/** Builds a UV-mapped non-indexed sloped quad strip for ramp chevron overlays. */
function buildSlopedChevronStrip(
  width: number,
  zStart: number,
  yStart: number,
  zEnd: number,
  yEnd: number,
  liftNormal = 0.018
): THREE.BufferGeometry {
  const dz = zEnd - zStart; // negative (moving from +Z toward -Z)
  const dy = yEnd - yStart;
  const slopeLen = Math.hypot(dz, dy) || 1;
  // Outward upward normal in YZ plane: perpendicular to (0, dy, dz) pointing +Y
  const ny = -dz / slopeLen;
  const nz = dy / slopeLen;

  const y0 = yStart + ny * liftNormal;
  const z0 = zStart + nz * liftNormal;
  const y1 = yEnd + ny * liftNormal;
  const z1 = zEnd + nz * liftNormal;
  const hw = width * 0.5;
  const repeatV = Math.max(1.0, slopeLen / Math.max(0.65, width * 0.8));

  // Two counter-clockwise triangles viewed from +Y
  const positions = new Float32Array([
    -hw, y0, z0,
     hw, y0, z0,
     hw, y1, z1,

    -hw, y0, z0,
     hw, y1, z1,
    -hw, y1, z1,
  ]);

  const uvs = new Float32Array([
    0, 0,
    1, 0,
    1, repeatV,

    0, 0,
    1, repeatV,
    0, repeatV,
  ]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

function buildRampGeometries(
  ramps: readonly TrackRampDef[],
  getGroundHeightAt: (x: number, z: number) => number
): {
  bodyGeo: THREE.BufferGeometry | null;
  chevronGeo: THREE.BufferGeometry | null;
} {
  const bodyParts: THREE.BufferGeometry[] = [];
  const chevronParts: THREE.BufferGeometry[] = [];

  for (const ramp of ramps) {
    const { yaw } = dirToBasis(ramp.dirX, ramp.dirZ);
    const groundY = getGroundHeightAt(ramp.x, ramp.z);
    const w = Math.max(0.8, ramp.width);
    const l = Math.max(1.0, ramp.length);
    const h = Math.max(0.12, ramp.height);
    const hl = l * 0.5;
    const hw = w * 0.5;
    const sink = -0.08;

    const localBodies: THREE.BufferGeometry[] = [];
    const localChevrons: THREE.BufferGeometry[] = [];

    if (ramp.style === "tabletop") {
      // Exact physics match: 38% climb up-ramp, 62% flat bridge deck to launch lip
      const zUpEnd = hl - l * 0.38;
      const profile: Array<[number, number]> = [
        [hl, sink],
        [hl, 0.02],
        [zUpEnd, h],
        [-hl, h],
        [-hl, sink],
      ];
      localBodies.push(extrudedProfilePart(profile, w * 0.94, 0xb4c0cc));

      // Cedar timber trestle side panels & kerb rails
      const railW = Math.min(0.18, w * 0.10);
      for (const side of [-1, 1] as const) {
        const sx = side * (hw - railW * 0.5);
        localBodies.push(
          extrudedProfilePart(
            [
              [hl, sink],
              [hl, 0.06],
              [zUpEnd, h + 0.07],
              [-hl, h + 0.07],
              [-hl, sink],
            ],
            railW,
            0x6e533e,
            sx
          )
        );
        // Yellow tabletop launch-lip crest markers
        localBodies.push(
          boxPart(railW * 1.08, 0.05, Math.min(0.28, l * 0.14), 0xfacc15, sx, h + 0.085, -hl + Math.min(0.14, l * 0.07))
        );
      }

      // Scrolling chevron on up-ramp and flat launch deck
      localChevrons.push(buildSlopedChevronStrip(w * 0.68, hl * 0.94, 0.03, zUpEnd, h));
      localChevrons.push(buildSlopedChevronStrip(w * 0.68, zUpEnd, h, -hl * 0.96, h));
    } else if (ramp.style === "roadworks_plate") {
      // Heavy steel trench kicker plate with yellow/black hazard borders + flanking cones
      const wedgeProfile: Array<[number, number]> = [
        [hl, sink],
        [hl, 0.025],
        [-hl, h],
        [-hl, sink],
      ];
      localBodies.push(extrudedProfilePart(wedgeProfile, w, 0x3b424b));

      // Alternating yellow/black hazard side stripes along the ramp slope
      const stripeCount = Math.max(4, Math.round(l / 0.42));
      const borderW = Math.min(0.22, w * 0.13);
      const slopeAngle = Math.atan2(h - 0.025, l);
      const segLen = Math.hypot(l, h - 0.025) / stripeCount;

      for (let i = 0; i < stripeCount; i++) {
        const t = (i + 0.5) / stripeCount;
        const pz = hl - t * l;
        const py = 0.025 + t * (h - 0.025) + 0.015;
        const col = i % 2 === 0 ? 0xfacc15 : 0x1e2228;
        for (const side of [-1, 1] as const) {
          localBodies.push(
            boxPart(
              borderW,
              0.032,
              segLen * 0.98,
              col,
              side * (hw - borderW * 0.52),
              py,
              pz,
              slopeAngle
            )
          );
        }
      }

      // Flanking low-poly orange roadworks cones on left & right shoulders
      const coneOffsetX = hw + 0.32;
      for (const side of [-1, 1] as const) {
        localBodies.push(...buildMiniConeParts(side * coneOffsetX, 0, hl * 0.65, 1.0));
        localBodies.push(...buildMiniConeParts(side * coneOffsetX, 0, -hl * 0.72, 1.0));
      }

      localChevrons.push(buildSlopedChevronStrip(w * 0.64, hl * 0.94, 0.03, -hl * 0.96, h));
    } else if (ramp.style === "brick_wedge") {
      // Terracotta brick paver wedge + pale-slate flanking stone kerbs
      const wedgeProfile: Array<[number, number]> = [
        [hl, sink],
        [hl, 0.02],
        [-hl, h],
        [-hl, sink],
      ];
      localBodies.push(extrudedProfilePart(wedgeProfile, w * 0.90, 0xb85d3b));

      // Staggered terracotta paver ribs along the slope
      const rowCount = Math.max(4, Math.round(l / 0.38));
      const slopeAngle = Math.atan2(h - 0.02, l);
      const rowLen = Math.hypot(l, h - 0.02) / rowCount;
      for (let i = 0; i < rowCount; i++) {
        const t = (i + 0.5) / rowCount;
        const pz = hl - t * l;
        const py = 0.02 + t * (h - 0.02) + 0.008;
        const col = i % 2 === 0 ? 0xc76b47 : 0x9f4a2d;
        localBodies.push(boxPart(w * 0.86, 0.022, rowLen * 0.88, col, 0, py, pz, slopeAngle));
      }

      // Pale-slate border curbs
      const kerbW = Math.min(0.18, w * 0.10);
      for (const side of [-1, 1] as const) {
        localBodies.push(
          extrudedProfilePart(
            [
              [hl, sink],
              [hl, 0.05],
              [-hl, h + 0.05],
              [-hl, sink],
            ],
            kerbW,
            0xb4c0cc,
            side * (hw - kerbW * 0.5)
          )
        );
      }

      localChevrons.push(buildSlopedChevronStrip(w * 0.62, hl * 0.94, 0.03, -hl * 0.95, h));
    } else if (ramp.style === "curb_hop") {
      // Clean concrete wedge with chamfered lip and yellow safety nose
      const wedgeProfile: Array<[number, number]> = [
        [hl, sink],
        [hl, 0.02],
        [-hl * 0.85, h],
        [-hl, h],
        [-hl, sink],
      ];
      localBodies.push(extrudedProfilePart(wedgeProfile, w, 0xb4c0cc));
      // Subtle darker concrete side trim & bold yellow launch edge
      localBodies.push(boxPart(w * 1.01, 0.05, Math.min(0.22, l * 0.16), 0xfacc15, 0, h + 0.006, -hl * 0.92));

      localChevrons.push(buildSlopedChevronStrip(w * 0.68, hl * 0.92, 0.03, -hl * 0.84, h));
    } else {
      // Default: "timber_kicker" — cedar plank ramp + dark timber rails + yellow lip cap
      const wedgeProfile: Array<[number, number]> = [
        [hl, sink],
        [hl, 0.02],
        [-hl, h],
        [-hl, sink],
      ];
      localBodies.push(extrudedProfilePart(wedgeProfile, w * 0.92, 0x6e533e));

      // Transverse alternating cedar deck planks
      const plankCount = Math.max(4, Math.round(l / 0.34));
      const slopeAngle = Math.atan2(h - 0.02, l);
      const plankLen = Math.hypot(l, h - 0.02) / plankCount;
      for (let i = 0; i < plankCount; i++) {
        const t = (i + 0.5) / plankCount;
        const pz = hl - t * l;
        const py = 0.02 + t * (h - 0.02) + 0.012;
        const col = i % 2 === 0 ? 0x7e5f46 : 0x634835;
        localBodies.push(boxPart(w * 0.90, 0.028, plankLen * 0.86, col, 0, py, pz, slopeAngle));
      }

      // Dark bark structural side rails + bright yellow launch lip caps
      const railW = Math.min(0.16, w * 0.09);
      for (const side of [-1, 1] as const) {
        const sx = side * (hw - railW * 0.5);
        localBodies.push(
          extrudedProfilePart(
            [
              [hl, sink],
              [hl, 0.06],
              [-hl, h + 0.06],
              [-hl, sink],
            ],
            railW,
            0x5b4332,
            sx
          )
        );
        localBodies.push(boxPart(railW * 1.08, 0.055, 0.16, 0xfacc15, sx, h + 0.065, -hl + 0.08));
      }

      localChevrons.push(buildSlopedChevronStrip(w * 0.66, hl * 0.94, 0.032, -hl * 0.95, h + 0.012));
    }

    // Transform all local parts into world space
    for (const part of localBodies) {
      part.rotateY(yaw);
      part.translate(ramp.x, groundY, ramp.z);
      bodyParts.push(part);
    }
    for (const part of localChevrons) {
      part.rotateY(yaw);
      part.translate(ramp.x, groundY, ramp.z);
      chevronParts.push(part);
    }
  }

  return {
    bodyGeo: mergeAndDispose(bodyParts),
    chevronGeo: mergeAndDispose(chevronParts),
  };
}

// ============================================================================
// 2. Batched Boost Strips (+0.03m terrain-conforming, scrolling chevrons)
// ============================================================================

function boostTintForStyle(style: BoostStripDef["style"]): number {
  switch (style) {
    case "bus_lane":
      return 0xfff0c2;
    case "bike_lane":
      return 0xd8fce6;
    case "brick_apex":
      return 0xffe8cc;
    case "chevron_pad":
    default:
      return 0xffffff;
  }
}

function buildBoostStripsGeometry(
  strips: readonly BoostStripDef[],
  getGroundHeightAt: (x: number, z: number) => number
): THREE.BufferGeometry | null {
  const parts: THREE.BufferGeometry[] = [];
  const BOOST_LIFT = 0.03;

  for (const strip of strips) {
    const { fx, fz, rx, rz } = dirToBasis(strip.dirX, strip.dirZ);
    const w = Math.max(0.7, strip.width);
    const l = Math.max(1.2, strip.length);
    const hw = w * 0.5;
    const segs = Math.max(2, Math.ceil(l / 1.5));
    const repeatV = Math.max(1.5, l / Math.max(0.8, w * 0.85));

    const positions = new Float32Array(segs * 6 * 3);
    const uvs = new Float32Array(segs * 6 * 2);
    const colors = new Float32Array(segs * 6 * 3);
    _tmpColor.setHex(boostTintForStyle(strip.style));

    let pIdx = 0;
    let uIdx = 0;
    let cIdx = 0;

    const pushVert = (wx: number, wy: number, wz: number, u: number, v: number) => {
      positions[pIdx++] = wx;
      positions[pIdx++] = wy;
      positions[pIdx++] = wz;
      uvs[uIdx++] = u;
      uvs[uIdx++] = v;
      colors[cIdx++] = _tmpColor.r;
      colors[cIdx++] = _tmpColor.g;
      colors[cIdx++] = _tmpColor.b;
    };

    for (let s = 0; s < segs; s++) {
      const t0 = s / segs;
      const t1 = (s + 1) / segs;
      const along0 = (t0 - 0.5) * l;
      const along1 = (t1 - 0.5) * l;
      const v0 = t0 * repeatV;
      const v1 = t1 * repeatV;

      const l0x = strip.x + fx * along0 - rx * hw;
      const l0z = strip.z + fz * along0 - rz * hw;
      const r0x = strip.x + fx * along0 + rx * hw;
      const r0z = strip.z + fz * along0 + rz * hw;

      const l1x = strip.x + fx * along1 - rx * hw;
      const l1z = strip.z + fz * along1 - rz * hw;
      const r1x = strip.x + fx * along1 + rx * hw;
      const r1z = strip.z + fz * along1 + rz * hw;

      const l0y = getGroundHeightAt(l0x, l0z) + BOOST_LIFT;
      const r0y = getGroundHeightAt(r0x, r0z) + BOOST_LIFT;
      const l1y = getGroundHeightAt(l1x, l1z) + BOOST_LIFT;
      const r1y = getGroundHeightAt(r1x, r1z) + BOOST_LIFT;

      // Counter-clockwise when viewed from +Y (forward is along fx, fz)
      pushVert(l0x, l0y, l0z, 0, v0);
      pushVert(r0x, r0y, r0z, 1, v0);
      pushVert(r1x, r1y, r1z, 1, v1);

      pushVert(l0x, l0y, l0z, 0, v0);
      pushVert(r1x, r1y, r1z, 1, v1);
      pushVert(l1x, l1y, l1z, 0, v1);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    parts.push(geo);
  }

  return mergeAndDispose(parts);
}

// ============================================================================
// 3. Batched Static Hazards (Puddles, Drain Grates, Rumble Strips)
// ============================================================================

function buildPuddlePart(
  hazard: StaticTrackHazardDef,
  getGroundHeightAt: (x: number, z: number) => number
): THREE.BufferGeometry {
  const { fx, fz, rx, rz } = dirToBasis(hazard.dirX, hazard.dirZ);
  const hw = Math.max(0.45, hazard.width * 0.5);
  const hl = Math.max(0.45, hazard.length * 0.5);
  const segs = 12;
  const lift = 0.024;

  // Deterministic organic wobble from hazard id so puddles feel hand-placed
  let hash = 0;
  for (let i = 0; i < hazard.id.length; i++) {
    hash = (hash * 31 + hazard.id.charCodeAt(i)) | 0;
  }
  const phase = (Math.abs(hash) % 100) * 0.0628;

  const positions = new Float32Array(segs * 3 * 3);
  const colors = new Float32Array(segs * 3 * 3);
  const coreCol = new THREE.Color(0x58b8df);
  const rimCol = new THREE.Color(0x93d8f2);

  const cy = getGroundHeightAt(hazard.x, hazard.z) + lift;
  const ringPts: Array<[number, number, number]> = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const wobble = 0.86 + 0.14 * Math.sin(a * 3 + phase) + 0.08 * Math.cos(a * 2 - phase);
    const lx = Math.cos(a) * hw * wobble;
    const lz = Math.sin(a) * hl * wobble;
    const wx = hazard.x + rx * lx + fx * lz;
    const wz = hazard.z + rz * lx + fz * lz;
    const wy = getGroundHeightAt(wx, wz) + lift;
    ringPts.push([wx, wy, wz]);
  }

  let pi = 0;
  let ci = 0;
  const pushV = (x: number, y: number, z: number, c: THREE.Color) => {
    positions[pi++] = x;
    positions[pi++] = y;
    positions[pi++] = z;
    colors[ci++] = c.r;
    colors[ci++] = c.g;
    colors[ci++] = c.b;
  };

  for (let i = 0; i < segs; i++) {
    const curr = ringPts[i];
    const next = ringPts[(i + 1) % segs];
    // Counter-clockwise top-facing triangle (+Y normal)
    pushV(hazard.x, cy, hazard.z, coreCol);
    pushV(curr[0], curr[1], curr[2], rimCol);
    pushV(next[0], next[1], next[2], rimCol);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

function buildDrainGrateParts(
  hazard: StaticTrackHazardDef,
  getGroundHeightAt: (x: number, z: number) => number
): THREE.BufferGeometry[] {
  const { yaw } = dirToBasis(hazard.dirX, hazard.dirZ);
  const groundY = getGroundHeightAt(hazard.x, hazard.z);
  const w = Math.max(0.5, hazard.width);
  const l = Math.max(0.5, hazard.length);
  const frameT = Math.min(0.10, Math.min(w, l) * 0.14);

  const local: THREE.BufferGeometry[] = [];
  // Dark recessed stormwater sump background
  local.push(boxPart(w * 0.94, 0.018, l * 0.94, 0x1a1f25, 0, 0.012, 0));

  // Charcoal iron outer frame (4 sides)
  local.push(boxPart(w, 0.032, frameT, 0x4a535c, 0, 0.020, l * 0.5 - frameT * 0.5));
  local.push(boxPart(w, 0.032, frameT, 0x4a535c, 0, 0.020, -l * 0.5 + frameT * 0.5));
  local.push(boxPart(frameT, 0.032, l - frameT * 2, 0x4a535c, -w * 0.5 + frameT * 0.5, 0.020, 0));
  local.push(boxPart(frameT, 0.032, l - frameT * 2, 0x4a535c, w * 0.5 - frameT * 0.5, 0.020, 0));

  // Transverse metallic grate ribs with crisp dark slots between them
  const innerL = Math.max(0.2, l - frameT * 2);
  const innerW = Math.max(0.2, w - frameT * 2);
  const ribCount = Math.max(4, Math.min(14, Math.round(innerL / 0.14)));
  const pitch = innerL / ribCount;
  const ribDepth = pitch * 0.44;
  for (let i = 0; i < ribCount; i++) {
    const pz = -innerL * 0.5 + (i + 0.5) * pitch;
    local.push(boxPart(innerW, 0.028, ribDepth, 0x5c6773, 0, 0.022, pz));
  }
  // Center spine bar for authentic cast-iron stormwater grate look
  local.push(boxPart(Math.min(0.08, innerW * 0.12), 0.030, innerL, 0x4a535c, 0, 0.022, 0));

  for (const part of local) {
    part.rotateY(yaw);
    part.translate(hazard.x, groundY, hazard.z);
  }
  return local;
}

function buildRumbleStripParts(
  hazard: StaticTrackHazardDef,
  getGroundHeightAt: (x: number, z: number) => number
): THREE.BufferGeometry[] {
  const { fx, fz, yaw } = dirToBasis(hazard.dirX, hazard.dirZ);
  const w = Math.max(0.4, hazard.width);
  const l = Math.max(0.8, hazard.length);

  const useYellowBlack =
    hazard.id.includes("yellow") ||
    hazard.id.includes("warn") ||
    hazard.id.includes("cbd") ||
    hazard.id.includes("caution");
  const colA = useYellowBlack ? 0xfacc15 : 0xd6453a;
  const colB = useYellowBlack ? 0x252a30 : 0xf7f7f2;

  const barCount = Math.max(3, Math.min(20, Math.round(l / 0.36)));
  const pitch = l / barCount;
  const barLen = pitch * 0.64;
  const barH = 0.048;

  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < barCount; i++) {
    const along = -l * 0.5 + (i + 0.5) * pitch;
    const wx = hazard.x + fx * along;
    const wz = hazard.z + fz * along;
    const wy = getGroundHeightAt(wx, wz);
    const col = i % 2 === 0 ? colA : colB;

    // Chamfered raised rumble bar (trapezoidal cross-section)
    const profile: Array<[number, number]> = [
      [barLen * 0.5, -0.02],
      [barLen * 0.36, barH],
      [-barLen * 0.36, barH],
      [-barLen * 0.5, -0.02],
    ];
    const bar = extrudedProfilePart(profile, w, col);
    bar.rotateY(yaw);
    bar.translate(wx, wy, wz);
    parts.push(bar);
  }
  return parts;
}

// ============================================================================
// 4. Static Fixtures for Dynamic Hazards (Merged into Static Opaque Batch)
// ============================================================================

/** Cute Aussie yellow diamond "DUCKS" mini-signpost placed beside a duck crossing. */
function buildDuckSignpostParts(
  def: DynamicTrackHazardDef,
  getGroundHeightAt: (x: number, z: number) => number
): THREE.BufferGeometry[] {
  const dx = def.x2 - def.x1;
  const dz = def.z2 - def.z1;
  const len = Math.hypot(dx, dz) || 1;
  // Place signpost just outside crossing origin, slightly to the side so cars pass cleanly
  const nx = dx / len;
  const nz = dz / len;
  const sideX = -nz;
  const sideZ = nx;
  const sx = def.x1 - nx * 0.45 + sideX * 0.55;
  const sz = def.z1 - nz * 0.45 + sideZ * 0.55;
  const groundY = getGroundHeightAt(sx, sz);

  // Face signpost perpendicular to crossing direction (facing oncoming track traffic)
  const signYaw = Math.atan2(-sideX, -sideZ);
  const parts: THREE.BufferGeometry[] = [];

  // Timber/steel post + small foot collar
  parts.push(cylPart(0.032, 0.036, 0.92, 6, 0x6e7a86, 0, 0.44, 0));
  parts.push(cylPart(0.075, 0.09, 0.06, 6, 0x5b4332, 0, 0.02, 0));

  // Aussie road-warning yellow diamond plate + bold charcoal border
  const diamondY = 0.88;
  parts.push(boxPart(0.46, 0.46, 0.032, 0x1e2228, 0, diamondY, 0, 0, 0, Math.PI * 0.25));
  parts.push(boxPart(0.40, 0.40, 0.040, 0xfacc15, 0, diamondY, 0, 0, 0, Math.PI * 0.25));

  // Crisp embossed black duck silhouette on BOTH faces of the diamond
  for (const face of [-1, 1] as const) {
    const fz = face * 0.024;
    // Duck body
    parts.push(boxPart(0.16, 0.085, 0.012, 0x1e2228, -0.01, diamondY - 0.035, fz));
    // Duck neck + head
    parts.push(boxPart(0.075, 0.08, 0.012, 0x1e2228, 0.055 * face, diamondY + 0.045, fz));
    // Duck beak
    parts.push(boxPart(0.065, 0.032, 0.012, 0x1e2228, 0.105 * face, diamondY + 0.045, fz));
    // Tiny tail tick
    parts.push(boxPart(0.055, 0.045, 0.012, 0x1e2228, -0.095 * face, diamondY - 0.005, fz));
  }

  for (const p of parts) {
    p.rotateY(signYaw);
    p.translate(sx, groundY, sz);
  }
  return parts;
}

/** Low brass/dark-green pop-up sprinkler lawn housing anchored at (x1, z1). */
function buildSprinklerHousingParts(
  def: DynamicTrackHazardDef,
  getGroundHeightAt: (x: number, z: number) => number
): THREE.BufferGeometry[] {
  const gy = getGroundHeightAt(def.x1, def.z1);
  return [
    cylPart(0.24, 0.28, 0.06, 8, 0x3b5937, def.x1, gy + 0.02, def.z1),
    cylPart(0.15, 0.17, 0.08, 8, 0x2a332d, def.x1, gy + 0.045, def.z1),
    cylPart(0.10, 0.11, 0.05, 8, 0xc79936, def.x1, gy + 0.075, def.z1),
  ];
}

/** Timber park perch post for a swooping Australian Magpie at (x1, z1). */
function buildMagpiePostParts(
  def: DynamicTrackHazardDef,
  perchHeight: number,
  getGroundHeightAt: (x: number, z: number) => number
): THREE.BufferGeometry[] {
  const gy = getGroundHeightAt(def.x1, def.z1);
  const h = Math.max(0.85, Math.min(6.5, perchHeight));
  return [
    // Main cedar timber post sunk slightly into terrain up to perch height
    boxPart(0.22, h + 0.16, 0.22, 0x6e533e, def.x1, gy + h * 0.5 - 0.08, def.z1),
    // Dark bark beveled top cap
    boxPart(0.28, 0.08, 0.28, 0x5b4332, def.x1, gy + h - 0.02, def.z1),
    // Ground soil/bark base collar
    boxPart(0.32, 0.10, 0.32, 0x5b4332, def.x1, gy + 0.03, def.z1),
  ];
}

// ============================================================================
// 5. Low-Poly Prototype Geometries for Dynamic BatchedMesh Actors
// ============================================================================

/** Belvoir Lagoon Mother Duck — local forward = -Z, ground contact = y=0. */
function createMotherDuckPrototype(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    // Orange webbed feet
    boxPart(0.11, 0.04, 0.15, 0xff6b1a, -0.10, 0.02, 0.02),
    boxPart(0.11, 0.04, 0.15, 0xff6b1a, 0.10, 0.02, 0.02),
    cylPart(0.028, 0.028, 0.12, 5, 0xff6b1a, -0.10, 0.09, 0.02),
    cylPart(0.028, 0.028, 0.12, 5, 0xff6b1a, 0.10, 0.09, 0.02),

    // Plump lower cream belly + warm brown duck body
    boxPart(0.36, 0.20, 0.52, 0xf7f7f2, 0, 0.23, 0.02),
    boxPart(0.38, 0.22, 0.50, 0x855e3c, 0, 0.31, 0.04),
    // Folded side wings with buttercup-gold feather trim
    boxPart(0.07, 0.15, 0.34, 0x6a492e, -0.20, 0.32, 0.06, 0, 0, 0.12),
    boxPart(0.07, 0.15, 0.34, 0x6a492e, 0.20, 0.32, 0.06, 0, 0, -0.12),
    boxPart(0.03, 0.05, 0.24, 0xe2cc4b, -0.23, 0.30, 0.08),
    boxPart(0.03, 0.05, 0.24, 0xe2cc4b, 0.23, 0.30, 0.08),
    // Upturned white-tipped tail
    boxPart(0.20, 0.12, 0.18, 0x6a492e, 0, 0.38, 0.30, 0.42),
    boxPart(0.14, 0.08, 0.10, 0xf7f7f2, 0, 0.44, 0.37, 0.50),

    // Curved neck & head
    cylPart(0.10, 0.13, 0.22, 6, 0xf7f7f2, 0, 0.44, -0.18, 0.20),
    boxPart(0.22, 0.20, 0.23, 0x6b4a2f, 0, 0.57, -0.24),
    // Cream cheek patches & glossy eyes
    boxPart(0.235, 0.07, 0.13, 0xf7f7f2, 0, 0.55, -0.25),
    boxPart(0.245, 0.045, 0.045, 0x1b1e23, 0, 0.59, -0.28),
    // Bright orange duck bill
    boxPart(0.13, 0.065, 0.18, 0xff6b1a, 0, 0.54, -0.41, 0.08),
  ];
  return mergeAndDispose(parts)!;
}

/** Fluffy yellow Belvoir Duckling — local forward = -Z, ground contact = y=0. */
function createDucklingPrototype(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    // Tiny orange feet
    boxPart(0.07, 0.025, 0.09, 0xff6b1a, -0.06, 0.012, 0.01),
    boxPart(0.07, 0.025, 0.09, 0xff6b1a, 0.06, 0.012, 0.01),
    // Fluffy round buttercup-yellow body
    boxPart(0.24, 0.19, 0.29, 0xfacc15, 0, 0.15, 0.02),
    boxPart(0.27, 0.11, 0.21, 0xfef08a, 0, 0.17, 0.03),
    // Tiny cheeky yellow tail
    boxPart(0.11, 0.07, 0.09, 0xfacc15, 0, 0.22, 0.18, 0.45),
    // Big cute fluffy head
    boxPart(0.20, 0.19, 0.20, 0xfacc15, 0, 0.30, -0.11),
    // Tiny head fluff tuft
    boxPart(0.08, 0.06, 0.08, 0xfef08a, 0, 0.41, -0.11),
    // Bead eyes
    boxPart(0.215, 0.04, 0.04, 0x1b1e23, 0, 0.32, -0.14),
    // Tiny orange bill
    boxPart(0.09, 0.05, 0.11, 0xff6b1a, 0, 0.28, -0.24, 0.08),
  ];
  return mergeAndDispose(parts)!;
}

/** Rotating brass sprinkler turret head — local forward = -Z, base at y=0. */
function createSprinklerTurretPrototype(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    cylPart(0.075, 0.085, 0.16, 7, 0xd4a742, 0, 0.08, 0),
    cylPart(0.095, 0.095, 0.045, 7, 0x8e6b21, 0, 0.17, 0),
    // Forward nozzle spout aiming along -Z
    cylPart(0.035, 0.048, 0.14, 6, 0xd4a742, 0, 0.13, -0.09, Math.PI * 0.42),
    boxPart(0.04, 0.04, 0.04, 0x1e2228, 0, 0.14, -0.15),
  ];
  return mergeAndDispose(parts)!;
}

/**
 * Translucent sweeping cyan water-jet fan arc extending along -Z (length = 1.0 normalized,
 * scaled dynamically per sprinkler instance!).
 */
function createWaterJetFanPrototype(): THREE.BufferGeometry {
  const segsAlong = 6;
  const rays = 5;
  const parts: THREE.BufferGeometry[] = [];

  for (let r = 0; r < rays; r++) {
    const u = (r / (rays - 1)) - 0.5; // -0.5 .. +0.5 fan spread
    const spreadRad = u * 0.34;
    const sinS = Math.sin(spreadRad);
    const cosS = Math.cos(spreadRad);

    for (let s = 0; s < segsAlong; s++) {
      const t0 = s / segsAlong;
      const t1 = (s + 1) / segsAlong;
      const tm = (t0 + t1) * 0.5;
      // Parabolic spray arc rising from nozzle (0.14) to peak (~0.48) and falling to ground
      const y0 = 0.14 + Math.sin(t0 * Math.PI) * 0.36 - t0 * 0.08;
      const y1 = 0.14 + Math.sin(t1 * Math.PI) * 0.36 - t1 * 0.08;
      const z0 = -t0 * cosS;
      const z1 = -t1 * cosS;
      const x0 = t0 * sinS;
      const x1 = t1 * sinS;

      const segLen = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
      const pitch = Math.atan2(y1 - y0, Math.hypot(x1 - x0, z1 - z0));
      const yaw = Math.atan2(-(x1 - x0), -(z1 - z0));
      const thickness = 0.032 + tm * 0.048;
      const col = s < 3 ? 0x38bdf8 : 0xbae6fd;

      const ribbon = boxPart(
        thickness,
        thickness * 0.55,
        segLen * 1.08,
        col,
        (x0 + x1) * 0.5,
        (y0 + y1) * 0.5,
        (z0 + z1) * 0.5,
        pitch,
        yaw,
        0
      );
      parts.push(ribbon);
    }
  }
  return mergeAndDispose(parts)!;
}

/** Mist droplet cloud clustered around the sprinkler fan arc (normalized length 1 along -Z). */
function createWaterMistPrototype(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const droplets: Array<[number, number, number, number, number]> = [
    [-0.14, 0.38, -0.42, 0.055, 0xe0f7ff],
    [0.12, 0.44, -0.52, 0.062, 0x7dd3fc],
    [0.00, 0.50, -0.60, 0.070, 0xe0f7ff],
    [-0.22, 0.32, -0.72, 0.068, 0x7dd3fc],
    [0.20, 0.34, -0.76, 0.064, 0xe0f7ff],
    [-0.08, 0.24, -0.86, 0.075, 0x38bdf8],
    [0.10, 0.22, -0.92, 0.072, 0xe0f7ff],
    [-0.26, 0.16, -0.95, 0.066, 0xbae6fd],
    [0.26, 0.16, -0.96, 0.066, 0xbae6fd],
  ];
  for (const [x, y, z, r, col] of droplets) {
    const g = new THREE.OctahedronGeometry(r, 0);
    g.translate(x, y, z);
    parts.push(toVertexColored(g, col));
  }
  return mergeAndDispose(parts)!;
}

/** Iconic Australian Black-and-White Magpie Body — local forward = -Z, feet at y=0. */
function createMagpieBodyPrototype(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    // Slender dark legs/claws
    cylPart(0.016, 0.016, 0.14, 5, 0x262a30, -0.055, 0.07, 0.02),
    cylPart(0.016, 0.016, 0.14, 5, 0x262a30, 0.055, 0.07, 0.02),
    // Jet-black torso & chest
    boxPart(0.22, 0.20, 0.40, 0x1c2026, 0, 0.22, 0.00, -0.14),
    // Iconic crisp white nape/back saddle & rump!
    boxPart(0.20, 0.09, 0.28, 0xf7f7f2, 0, 0.31, 0.05, -0.14),
    // Long black magpie tail with white upper covert band
    boxPart(0.14, 0.05, 0.30, 0x1c2026, 0, 0.23, 0.31, -0.06),
    boxPart(0.13, 0.04, 0.09, 0xf7f7f2, 0, 0.26, 0.20),
    // Sleek black head + amber-gold fierce eyes
    boxPart(0.17, 0.16, 0.19, 0x1c2026, 0, 0.34, -0.22),
    boxPart(0.185, 0.036, 0.036, 0xeab308, 0, 0.36, -0.25),
    // Sharp pale-blue/silver wedge beak with dark tip
    conePart(0.046, 0.18, 5, 0xcbd5e1, 0, 0.33, -0.39, -Math.PI * 0.5),
    conePart(0.024, 0.06, 5, 0x1c2026, 0, 0.33, -0.46, -Math.PI * 0.5),
  ];
  return mergeAndDispose(parts)!;
}

/** Magpie wing pivoted at shoulder (0,0,0), extending along `side` (-1 = left, +1 = right). */
function createMagpieWingPrototype(side: -1 | 1): THREE.BufferGeometry {
  const s = side;
  const parts: THREE.BufferGeometry[] = [
    // Inner white shoulder bar
    boxPart(0.20, 0.042, 0.22, 0xf7f7f2, s * 0.11, 0, 0.02),
    // Outer black flight feathers swept slightly back
    boxPart(0.32, 0.034, 0.20, 0x1c2026, s * 0.34, -0.01, 0.06, 0, -s * 0.16, 0),
    // Crisp dark wingtip primary
    boxPart(0.16, 0.024, 0.12, 0x1c2026, s * 0.54, -0.02, 0.11, 0, -s * 0.25, 0),
  ];
  return mergeAndDispose(parts)!;
}

/** Pulsing crimson concentric target warning ring for swooping Magpie (unit radius = 1.0). */
function createMagpieWarningRingPrototype(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const segs = 20;

  // Outer bold crimson ring (r = 0.78..1.00)
  const outer = new THREE.RingGeometry(0.76, 1.0, segs);
  outer.rotateX(-Math.PI * 0.5);
  parts.push(toVertexColored(outer, 0xef4444));

  // Inner bright warning ring (r = 0.40..0.52)
  const inner = new THREE.RingGeometry(0.38, 0.52, segs);
  inner.rotateX(-Math.PI * 0.5);
  parts.push(toVertexColored(inner, 0xfca5a5));

  // 4 cardinal danger ticks pointing inward
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const tick = boxPart(0.11, 0.012, 0.28, 0xef4444, Math.sin(a) * 0.64, 0.004, Math.cos(a) * 0.64, 0, a, 0);
    parts.push(tick);
  }
  return mergeAndDispose(parts)!;
}

/** Classic black-and-white faceted low-poly soccer ball (unit radius = 1.0, centered at origin). */
function createSoccerBallPrototype(): THREE.BufferGeometry {
  const raw = new THREE.IcosahedronGeometry(1.0, 1);
  const g = raw.index ? raw.toNonIndexed() : raw;
  if (g !== raw) raw.dispose();
  if (g.getAttribute("uv")) g.deleteAttribute("uv");

  // 12 icosahedron vertices serve as the classic 12 black pentagon hubs!
  const phi = (1 + Math.sqrt(5)) * 0.5;
  const hubs: THREE.Vector3[] = [
    new THREE.Vector3(-1, phi, 0),
    new THREE.Vector3(1, phi, 0),
    new THREE.Vector3(-1, -phi, 0),
    new THREE.Vector3(1, -phi, 0),
    new THREE.Vector3(0, -1, phi),
    new THREE.Vector3(0, 1, phi),
    new THREE.Vector3(0, -1, -phi),
    new THREE.Vector3(0, 1, -phi),
    new THREE.Vector3(phi, 0, -1),
    new THREE.Vector3(phi, 0, 1),
    new THREE.Vector3(-phi, 0, -1),
    new THREE.Vector3(-phi, 0, 1),
  ].map((v) => v.normalize());

  const pos = g.getAttribute("position");
  const colors = new Float32Array(pos.count * 3);
  const black = new THREE.Color(0x1f2329);
  const white = new THREE.Color(0xf7f7f2);
  const centroid = new THREE.Vector3();

  for (let i = 0; i < pos.count; i += 3) {
    centroid.set(
      (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3,
      (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3,
      (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3
    ).normalize();

    let maxDot = -1;
    for (let h = 0; h < hubs.length; h++) {
      const d = centroid.dot(hubs[h]);
      if (d > maxDot) maxDot = d;
    }
    const c = maxDot > 0.87 ? black : white;
    for (let k = 0; k < 3; k++) {
      colors[(i + k) * 3] = c.r;
      colors[(i + k) * 3 + 1] = c.g;
      colors[(i + k) * 3 + 2] = c.b;
    }
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

/** Ground dark blob shadow disc (unit radius = 1.0, flat in XZ). */
function createBlobShadowPrototype(): THREE.BufferGeometry {
  const disc = new THREE.CircleGeometry(1.0, 12);
  disc.rotateX(-Math.PI * 0.5);
  return toVertexColored(disc, 0x12161c);
}

/** Wodonga street-side Mobile Espresso Cart — local forward = -Z, ground contact = y=0. */
function createEspressoCartPrototype(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // 4 chunky cart wheels + pale alloy hubs
  for (const sx of [-0.36, 0.36]) {
    for (const sz of [-0.40, 0.40]) {
      parts.push(cylPart(0.11, 0.11, 0.08, 8, 0x2e3238, sx, 0.11, sz, 0, 0, Math.PI * 0.5));
      parts.push(cylPart(0.055, 0.055, 0.09, 6, 0xc8d0d8, sx, 0.11, sz, 0, 0, Math.PI * 0.5));
    }
  }

  // Cream timber cart cabinet + dark cedar countertop + charcoal chalkboard menu front
  parts.push(boxPart(0.76, 0.62, 1.08, 0xf5efe0, 0, 0.46, 0));
  parts.push(boxPart(0.84, 0.06, 1.16, 0x6e533e, 0, 0.79, 0));
  parts.push(boxPart(0.80, 0.05, 1.12, 0x5b4332, 0, 0.17, 0));
  // Side chalkboard menu boards
  parts.push(boxPart(0.03, 0.32, 0.56, 0x262b31, -0.38, 0.48, 0));
  parts.push(boxPart(0.03, 0.32, 0.56, 0x262b31, 0.38, 0.48, 0));
  // Rear push-handle bar
  parts.push(cylPart(0.022, 0.022, 0.68, 6, 0x4a535c, 0, 0.84, 0.64, 0, 0, Math.PI * 0.5));
  parts.push(boxPart(0.035, 0.035, 0.16, 0x4a535c, -0.32, 0.82, 0.57));
  parts.push(boxPart(0.035, 0.035, 0.16, 0x4a535c, 0.32, 0.82, 0.57));

  // Tiny gleaming chrome espresso machine + copper steam dome + cups on counter
  parts.push(boxPart(0.38, 0.24, 0.34, 0xd0d8e0, 0, 0.94, -0.14));
  parts.push(boxPart(0.40, 0.04, 0.38, 0x4a5d70, 0, 0.84, -0.14));
  parts.push(cylPart(0.075, 0.085, 0.09, 7, 0xd97736, 0, 1.09, -0.14));
  // Twin portafilters
  parts.push(boxPart(0.06, 0.05, 0.11, 0x2e3238, -0.09, 0.92, -0.33));
  parts.push(boxPart(0.06, 0.05, 0.11, 0x2e3238, 0.09, 0.92, -0.33));
  // Stacked white takeaway coffee cups
  parts.push(cylPart(0.042, 0.032, 0.11, 6, 0xf7f7f2, 0.25, 0.88, 0.22));
  parts.push(cylPart(0.042, 0.032, 0.11, 6, 0xf7f7f2, 0.25, 0.99, 0.22));
  parts.push(cylPart(0.042, 0.032, 0.10, 6, 0xd6453a, -0.24, 0.87, 0.24));

  // 4 slender white awning corner posts
  for (const sx of [-0.36, 0.36]) {
    for (const sz of [-0.50, 0.50]) {
      parts.push(cylPart(0.022, 0.022, 0.62, 5, 0xf7f7f2, sx, 1.11, sz));
    }
  }

  // Red-and-white striped pitched awning canopy
  const stripeCount = 6;
  const canopyLen = 1.24;
  const stripeLen = canopyLen / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    const sz = -canopyLen * 0.5 + (i + 0.5) * stripeLen;
    const col = i % 2 === 0 ? 0xd6453a : 0xf7f7f2;
    // Left & right pitched awning slopes
    parts.push(boxPart(0.56, 0.045, stripeLen * 0.98, col, -0.24, 1.48, sz, 0, 0, 0.34));
    parts.push(boxPart(0.56, 0.045, stripeLen * 0.98, col, 0.24, 1.48, sz, 0, 0, -0.34));
    // Hanging valance flaps
    parts.push(boxPart(0.04, 0.11, stripeLen * 0.98, col, -0.49, 1.35, sz));
    parts.push(boxPart(0.04, 0.11, stripeLen * 0.98, col, 0.49, 1.35, sz));
  }

  return mergeAndDispose(parts)!;
}

/** Wodonga Council Mini Street-Sweeper Cab & Hopper — local forward = -Z, ground = y=0. */
function createStreetSweeperBodyPrototype(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // 4 chunky municipal wheels
  for (const sx of [-0.46, 0.46]) {
    for (const sz of [-0.48, 0.48]) {
      parts.push(cylPart(0.17, 0.17, 0.14, 8, 0x2e3238, sx, 0.17, sz, 0, 0, Math.PI * 0.5));
      parts.push(cylPart(0.08, 0.08, 0.15, 6, 0xc8d0d8, sx, 0.17, sz, 0, 0, Math.PI * 0.5));
    }
  }

  // Dark charcoal lower utility chassis & front bumper
  parts.push(boxPart(0.92, 0.16, 1.56, 0x2e3238, 0, 0.24, 0.04));
  // Front cab (crisp council white)
  parts.push(boxPart(0.88, 0.66, 0.72, 0xf7f7f2, 0, 0.65, -0.34));
  // Panoramic tinted-slate cab glass (front + sides)
  parts.push(boxPart(0.82, 0.34, 0.08, 0x4a5d70, 0, 0.74, -0.69, -0.14));
  parts.push(boxPart(0.90, 0.30, 0.46, 0x4a5d70, 0, 0.74, -0.36));
  // Orange council utility stripes wrapping front nose & doors
  parts.push(boxPart(0.91, 0.11, 0.76, 0xff5a26, 0, 0.44, -0.34));
  // Warm headlights
  parts.push(boxPart(0.14, 0.09, 0.05, 0xfef08a, -0.30, 0.38, -0.71));
  parts.push(boxPart(0.14, 0.09, 0.05, 0xfef08a, 0.30, 0.38, -0.71));

  // Rear boxy debris hopper (off-white + orange council stripe + dark intake chute)
  parts.push(boxPart(0.94, 0.68, 0.86, 0xe8edf2, 0, 0.66, 0.42));
  parts.push(boxPart(0.96, 0.13, 0.88, 0xff5a26, 0, 0.46, 0.42));
  parts.push(boxPart(0.76, 0.12, 0.06, 0xfacc15, 0, 0.32, 0.85));

  // Forward brush mounting arms reaching out to twin rotary brooms
  parts.push(boxPart(0.10, 0.07, 0.36, 0x4a535c, -0.30, 0.18, -0.82));
  parts.push(boxPart(0.10, 0.07, 0.36, 0x4a535c, 0.30, 0.18, -0.82));

  // Roof amber warning beacon housing
  parts.push(cylPart(0.08, 0.095, 0.05, 7, 0x2e3238, 0, 1.00, -0.30));
  parts.push(cylPart(0.065, 0.075, 0.11, 7, 0xf59e0b, 0, 1.07, -0.30));

  return mergeAndDispose(parts)!;
}

/** Circular spinning rotary front brush broom for the Wodonga Street-Sweeper. */
function createRotaryBroomPrototype(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Central orange drive hub
  parts.push(cylPart(0.08, 0.08, 0.11, 6, 0xff5a26, 0, 0.07, 0));
  // 8 alternating yellow & charcoal radial bristle wedges so spinning reads clearly!
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const col = i % 2 === 0 ? 0xeab308 : 0x2e3238;
    parts.push(
      boxPart(0.095, 0.08, 0.18, col, Math.sin(a) * 0.16, 0.045, Math.cos(a) * 0.16, 0, a, 0)
    );
  }
  return mergeAndDispose(parts)!;
}

/** Translucent flashing amber roof beacon halo (unit octahedron glow). */
function createBeaconHaloPrototype(): THREE.BufferGeometry {
  const oct = new THREE.OctahedronGeometry(0.19, 0);
  return toVertexColored(oct, 0xfbbf24);
}

// ============================================================================
// Dynamic Hazard Sprinkler Sweep Angle Resolver
// ============================================================================

function resolveSprinklerYaw(def: DynamicTrackHazardDef, pose: DynamicHazardPose): number {
  const dx = def.x2 - def.x1;
  const dz = def.z2 - def.z1;
  if (pose.activeArcAngle !== undefined && dx * dx + dz * dz > 1e-4) {
    // Matches trackMechanics.ts: jetAngle = atan2(dz, dx) + activeArcAngle
    const jetAngle = Math.atan2(dz, dx) + pose.activeArcAngle;
    return Math.atan2(-Math.cos(jetAngle), -Math.sin(jetAngle));
  }
  return pose.yaw;
}

// ============================================================================
// Dynamic Hazard Instance Bookkeeping
// ============================================================================

type DynamicActorBinding =
  | {
      kind: "duck_crossing";
      def: DynamicTrackHazardDef;
      motherId: number;
      motherScale: number;
      ducklingIds: number[];
      ducklingScale: number;
    }
  | {
      kind: "sprinkler_sweep";
      def: DynamicTrackHazardDef;
      turretId: number;
      jetId: number;
      mistId: number;
      jetLength: number;
      groundY: number;
    }
  | {
      kind: "park_magpie";
      def: DynamicTrackHazardDef;
      bodyId: number;
      leftWingId: number;
      rightWingId: number;
      ringId: number;
      birdScale: number;
      ringRadius: number;
      targetGroundY: number;
    }
  | {
      kind: "bouncing_ball";
      def: DynamicTrackHazardDef;
      ballId: number;
      shadowId: number;
      ballRadius: number;
    }
  | {
      kind: "espresso_cart";
      def: DynamicTrackHazardDef;
      cartId: number;
      cartScale: number;
    }
  | {
      kind: "street_sweeper";
      def: DynamicTrackHazardDef;
      bodyId: number;
      leftBroomId: number;
      rightBroomId: number;
      haloId: number;
      sweeperScale: number;
    };

// ============================================================================
// Main Factory: createTrackFeatureVisuals
// ============================================================================

export function createTrackFeatureVisuals(
  track: TrackDefinition,
  getGroundHeightAt: (x: number, z: number) => number
): TrackFeatureVisuals {
  const group = new THREE.Group();
  group.name = `TrackFeatures_${track.id}`;

  const disposables: Array<{ dispose(): void }> = [];
  const ramps = track.ramps ?? [];
  const boostStrips = track.boostStrips ?? [];
  const staticHazards = track.staticHazards ?? [];
  const dynamicHazards = track.dynamicHazards ?? [];

  // --------------------------------------------------------------------------
  // 1. Batched Launch Ramps (2 draw calls: bodies + scrolling chevron strips)
  // --------------------------------------------------------------------------
  let rampChevronTex: THREE.CanvasTexture | null = null;
  if (ramps.length > 0) {
    const { bodyGeo, chevronGeo } = buildRampGeometries(ramps, getGroundHeightAt);

    if (bodyGeo) {
      const rampBodyMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        flatShading: true,
        roughness: 0.84,
        metalness: 0.04,
      });
      const rampBodyMesh = new THREE.Mesh(bodyGeo, rampBodyMat);
      rampBodyMesh.name = "TrackRampsBody";
      rampBodyMesh.castShadow = true;
      rampBodyMesh.receiveShadow = true;
      group.add(rampBodyMesh);
      disposables.push(bodyGeo, rampBodyMat);
    }

    if (chevronGeo) {
      rampChevronTex = createRampChevronTexture();
      const rampChevronMat = new THREE.MeshStandardMaterial({
        map: rampChevronTex,
        flatShading: true,
        roughness: 0.62,
        metalness: 0.04,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
      const rampChevronMesh = new THREE.Mesh(chevronGeo, rampChevronMat);
      rampChevronMesh.name = "TrackRampsChevrons";
      rampChevronMesh.receiveShadow = true;
      group.add(rampChevronMesh);
      disposables.push(chevronGeo, rampChevronTex, rampChevronMat);
    }
  }

  // --------------------------------------------------------------------------
  // 2. Batched Boost Strips (1 draw call: scrolling cyan/lime/gold chevrons)
  // --------------------------------------------------------------------------
  let boostTex: THREE.CanvasTexture | null = null;
  let boostMat: THREE.MeshStandardMaterial | null = null;
  if (boostStrips.length > 0) {
    const boostGeo = buildBoostStripsGeometry(boostStrips, getGroundHeightAt);
    if (boostGeo) {
      boostTex = createBoostChevronTexture();
      boostMat = new THREE.MeshStandardMaterial({
        map: boostTex,
        emissiveMap: boostTex,
        emissive: new THREE.Color("#7BF4FF"),
        emissiveIntensity: 0.42,
        vertexColors: true,
        flatShading: true,
        roughness: 0.38,
        metalness: 0.06,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      });
      const boostMesh = new THREE.Mesh(boostGeo, boostMat);
      boostMesh.name = "TrackBoostStrips";
      boostMesh.receiveShadow = true;
      group.add(boostMesh);
      disposables.push(boostGeo, boostTex, boostMat);
    }
  }

  // --------------------------------------------------------------------------
  // 3. Batched Static Hazards + Static Dynamic-Hazard Fixtures (1–2 draw calls)
  // --------------------------------------------------------------------------
  const staticOpaqueParts: THREE.BufferGeometry[] = [];
  const puddleParts: THREE.BufferGeometry[] = [];

  for (const h of staticHazards) {
    if (h.kind === "puddle") {
      puddleParts.push(buildPuddlePart(h, getGroundHeightAt));
    } else if (h.kind === "drain_grate") {
      staticOpaqueParts.push(...buildDrainGrateParts(h, getGroundHeightAt));
    } else if (h.kind === "rumble_strip") {
      staticOpaqueParts.push(...buildRumbleStripParts(h, getGroundHeightAt));
    }
  }

  // Fold static fixtures for dynamic hazards (DUCKS signposts, sprinkler housings,
  // magpie timber posts) into the same opaque static mesh for 0 extra draw calls!
  for (const dh of dynamicHazards) {
    if (dh.kind === "duck_crossing") {
      staticOpaqueParts.push(...buildDuckSignpostParts(dh, getGroundHeightAt));
    } else if (dh.kind === "sprinkler_sweep") {
      staticOpaqueParts.push(...buildSprinklerHousingParts(dh, getGroundHeightAt));
    } else if (dh.kind === "park_magpie") {
      const perchedPose = evalDynamicHazard(dh, -dh.phaseOffsetSec);
      const perchH = perchedPose.y > 0.25 ? perchedPose.y : Math.max(1.4, dh.height);
      staticOpaqueParts.push(...buildMagpiePostParts(dh, perchH, getGroundHeightAt));
    }
  }

  if (staticOpaqueParts.length > 0) {
    const mergedOpaque = mergeAndDispose(staticOpaqueParts);
    if (mergedOpaque) {
      const staticOpaqueMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        flatShading: true,
        roughness: 0.74,
        metalness: 0.12,
      });
      const staticOpaqueMesh = new THREE.Mesh(mergedOpaque, staticOpaqueMat);
      staticOpaqueMesh.name = "TrackStaticOpaqueHazards";
      staticOpaqueMesh.castShadow = true;
      staticOpaqueMesh.receiveShadow = true;
      group.add(staticOpaqueMesh);
      disposables.push(mergedOpaque, staticOpaqueMat);
    }
  }

  if (puddleParts.length > 0) {
    const mergedPuddles = mergeAndDispose(puddleParts);
    if (mergedPuddles) {
      const puddleMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        flatShading: true,
        roughness: 0.18,
        metalness: 0.08,
        transparent: true,
        opacity: 0.86,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const puddleMesh = new THREE.Mesh(mergedPuddles, puddleMat);
      puddleMesh.name = "TrackStaticPuddles";
      puddleMesh.receiveShadow = true;
      group.add(puddleMesh);
      disposables.push(mergedPuddles, puddleMat);
    }
  }

  // --------------------------------------------------------------------------
  // 4. Deterministic Dynamic Environmental Hazards (up to 2 BatchedMesh calls)
  // --------------------------------------------------------------------------
  let opaqueBatch: THREE.BatchedMesh | null = null;
  let translucentBatch: THREE.BatchedMesh | null = null;
  const bindings: DynamicActorBinding[] = [];

  if (dynamicHazards.length > 0) {
    // Only build prototype geometries for kinds actually used on this track
    const kindsPresent = new Set(dynamicHazards.map((d) => d.kind));
    const opaqueProtos = new Map<string, THREE.BufferGeometry>();
    const transProtos = new Map<string, THREE.BufferGeometry>();

    if (kindsPresent.has("duck_crossing")) {
      opaqueProtos.set("mother_duck", createMotherDuckPrototype());
      opaqueProtos.set("duckling", createDucklingPrototype());
    }
    if (kindsPresent.has("sprinkler_sweep")) {
      opaqueProtos.set("sprinkler_turret", createSprinklerTurretPrototype());
      transProtos.set("water_jet", createWaterJetFanPrototype());
      transProtos.set("water_mist", createWaterMistPrototype());
    }
    if (kindsPresent.has("park_magpie")) {
      opaqueProtos.set("magpie_body", createMagpieBodyPrototype());
      opaqueProtos.set("magpie_wing_l", createMagpieWingPrototype(-1));
      opaqueProtos.set("magpie_wing_r", createMagpieWingPrototype(1));
      transProtos.set("magpie_ring", createMagpieWarningRingPrototype());
    }
    if (kindsPresent.has("bouncing_ball")) {
      opaqueProtos.set("soccer_ball", createSoccerBallPrototype());
      transProtos.set("blob_shadow", createBlobShadowPrototype());
    }
    if (kindsPresent.has("espresso_cart")) {
      opaqueProtos.set("espresso_cart", createEspressoCartPrototype());
    }
    if (kindsPresent.has("street_sweeper")) {
      opaqueProtos.set("sweeper_body", createStreetSweeperBodyPrototype());
      opaqueProtos.set("sweeper_broom", createRotaryBroomPrototype());
      transProtos.set("beacon_halo", createBeaconHaloPrototype());
    }

    // Count required instances across both batches
    let opaqueInstances = 0;
    let transInstances = 0;
    for (const d of dynamicHazards) {
      switch (d.kind) {
        case "duck_crossing":
          opaqueInstances += 1 + Math.max(0, d.followerCount ?? 3);
          break;
        case "sprinkler_sweep":
          opaqueInstances += 1;
          transInstances += 2; // jet fan + mist cloud
          break;
        case "park_magpie":
          opaqueInstances += 3; // body + left wing + right wing
          transInstances += 1; // crimson ground warning ring
          break;
        case "bouncing_ball":
          opaqueInstances += 1;
          transInstances += 1; // ground blob shadow
          break;
        case "espresso_cart":
          opaqueInstances += 1;
          break;
        case "street_sweeper":
          opaqueInstances += 3; // body + left broom + right broom
          transInstances += 1; // flashing amber beacon halo
          break;
      }
    }

    const opaqueGeoIds = new Map<string, number>();
    if (opaqueInstances > 0 && opaqueProtos.size > 0) {
      let totalVerts = 0;
      for (const g of opaqueProtos.values()) {
        totalVerts += g.getAttribute("position").count;
      }
      const opaqueMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        flatShading: true,
        roughness: 0.78,
        metalness: 0.06,
      });
      opaqueBatch = new THREE.BatchedMesh(opaqueInstances, totalVerts + 16, 0, opaqueMat);
      opaqueBatch.name = "TrackDynamicActorsOpaque";
      opaqueBatch.castShadow = true;
      opaqueBatch.receiveShadow = true;
      opaqueBatch.perObjectFrustumCulled = false;
      opaqueBatch.frustumCulled = false;

      for (const [key, g] of opaqueProtos.entries()) {
        opaqueGeoIds.set(key, opaqueBatch.addGeometry(g));
        g.dispose();
      }
      group.add(opaqueBatch);
      disposables.push(opaqueBatch, opaqueMat);
    }

    const transGeoIds = new Map<string, number>();
    if (transInstances > 0 && transProtos.size > 0) {
      let totalVerts = 0;
      for (const g of transProtos.values()) {
        totalVerts += g.getAttribute("position").count;
      }
      const transMat = new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      translucentBatch = new THREE.BatchedMesh(transInstances, totalVerts + 16, 0, transMat);
      translucentBatch.name = "TrackDynamicActorsTranslucent";
      translucentBatch.perObjectFrustumCulled = false;
      translucentBatch.frustumCulled = false;

      for (const [key, g] of transProtos.entries()) {
        transGeoIds.set(key, translucentBatch.addGeometry(g));
        g.dispose();
      }
      group.add(translucentBatch);
      disposables.push(translucentBatch, transMat);
    }

    // Allocate instances & bind each dynamic hazard definition
    for (const def of dynamicHazards) {
      if (def.kind === "duck_crossing" && opaqueBatch) {
        const motherId = opaqueBatch.addInstance(opaqueGeoIds.get("mother_duck")!);
        const count = Math.max(0, def.followerCount ?? 3);
        const ducklingIds: number[] = [];
        const ducklingGeoId = opaqueGeoIds.get("duckling")!;
        for (let i = 0; i < count; i++) {
          ducklingIds.push(opaqueBatch.addInstance(ducklingGeoId));
        }
        const motherScale = Math.max(0.78, Math.min(1.85, (def.radius * 2.2) / 0.52));
        bindings.push({
          kind: "duck_crossing",
          def,
          motherId,
          motherScale,
          ducklingIds,
          ducklingScale: motherScale * 0.68,
        });
      } else if (def.kind === "sprinkler_sweep" && opaqueBatch && translucentBatch) {
        const turretId = opaqueBatch.addInstance(opaqueGeoIds.get("sprinkler_turret")!);
        const jetId = translucentBatch.addInstance(transGeoIds.get("water_jet")!);
        const mistId = translucentBatch.addInstance(transGeoIds.get("water_mist")!);
        const dist = Math.hypot(def.x2 - def.x1, def.z2 - def.z1);
        const jetLength = dist > 0.25 ? Math.min(10.0, dist) : Math.max(1.5, def.radius * 2.5);
        bindings.push({
          kind: "sprinkler_sweep",
          def,
          turretId,
          jetId,
          mistId,
          jetLength,
          groundY: getGroundHeightAt(def.x1, def.z1),
        });
      } else if (def.kind === "park_magpie" && opaqueBatch && translucentBatch) {
        const bodyId = opaqueBatch.addInstance(opaqueGeoIds.get("magpie_body")!);
        const leftWingId = opaqueBatch.addInstance(opaqueGeoIds.get("magpie_wing_l")!);
        const rightWingId = opaqueBatch.addInstance(opaqueGeoIds.get("magpie_wing_r")!);
        const ringId = translucentBatch.addInstance(transGeoIds.get("magpie_ring")!);
        const birdScale = Math.max(0.95, Math.min(2.0, (def.radius * 1.9) / 0.55));
        const strikeX = def.x1 + (def.x2 - def.x1) * 0.58;
        const strikeZ = def.z1 + (def.z2 - def.z1) * 0.58;
        bindings.push({
          kind: "park_magpie",
          def,
          bodyId,
          leftWingId,
          rightWingId,
          ringId,
          birdScale,
          ringRadius: Math.max(0.85, def.radius * 1.25),
          targetGroundY: getGroundHeightAt(strikeX, strikeZ),
        });
      } else if (def.kind === "bouncing_ball" && opaqueBatch && translucentBatch) {
        const ballId = opaqueBatch.addInstance(opaqueGeoIds.get("soccer_ball")!);
        const shadowId = translucentBatch.addInstance(transGeoIds.get("blob_shadow")!);
        const ballRadius = Math.max(0.24, Math.min(0.85, def.radius * 0.9));
        bindings.push({
          kind: "bouncing_ball",
          def,
          ballId,
          shadowId,
          ballRadius,
        });
      } else if (def.kind === "espresso_cart" && opaqueBatch) {
        const cartId = opaqueBatch.addInstance(opaqueGeoIds.get("espresso_cart")!);
        const cartScale = Math.max(0.75, Math.min(1.65, (def.radius * 2.0) / 1.05));
        bindings.push({
          kind: "espresso_cart",
          def,
          cartId,
          cartScale,
        });
      } else if (def.kind === "street_sweeper" && opaqueBatch && translucentBatch) {
        const bodyId = opaqueBatch.addInstance(opaqueGeoIds.get("sweeper_body")!);
        const leftBroomId = opaqueBatch.addInstance(opaqueGeoIds.get("sweeper_broom")!);
        const rightBroomId = opaqueBatch.addInstance(opaqueGeoIds.get("sweeper_broom")!);
        const haloId = translucentBatch.addInstance(transGeoIds.get("beacon_halo")!);
        const sweeperScale = Math.max(0.80, Math.min(1.85, (def.radius * 2.0) / 1.15));
        bindings.push({
          kind: "street_sweeper",
          def,
          bodyId,
          leftBroomId,
          rightBroomId,
          haloId,
          sweeperScale,
        });
      }
    }
  }

  // Pre-allocated zero-GC scratch math objects for 60 FPS update()
  const _pos = new THREE.Vector3();
  const _scale = new THREE.Vector3();
  const _euler = new THREE.Euler(0, 0, 0, "YXZ");
  const _quat = new THREE.Quaternion();
  const _mat = new THREE.Matrix4();
  const _childMat = new THREE.Matrix4();
  const _parentMat = new THREE.Matrix4();

  function composeToBatch(
    batch: THREE.BatchedMesh,
    id: number,
    px: number,
    py: number,
    pz: number,
    rx: number,
    ry: number,
    rz: number,
    sx: number,
    sy: number,
    sz: number
  ): void {
    _pos.set(px, py, pz);
    _euler.set(rx, ry, rz, "YXZ");
    _quat.setFromEuler(_euler);
    _scale.set(sx, sy, sz);
    _mat.compose(_pos, _quat, _scale);
    batch.setMatrixAt(id, _mat);
  }

  function update(elapsedSec: number, dt: number): void {
    const safeDt = Math.max(0, Math.min(0.1, dt));

    // Scroll ramp launch chevrons forward
    if (rampChevronTex) {
      rampChevronTex.offset.y = (rampChevronTex.offset.y - safeDt * 1.45) % 1;
    }

    // Scroll & pulse boost strip chevrons forward
    if (boostTex && boostMat) {
      boostTex.offset.y = (boostTex.offset.y - safeDt * 2.35) % 1;
      boostMat.emissiveIntensity = 0.36 + 0.24 * (0.5 + 0.5 * Math.sin(elapsedSec * 7.5));
    }

    // Update all deterministic dynamic hazards
    for (let i = 0; i < bindings.length; i++) {
      const b = bindings[i];

      if (b.kind === "duck_crossing" && opaqueBatch) {
        // Mother Duck (leader: followerIdx omitted)
        const mPose = evalDynamicHazard(b.def, elapsedSec);
        opaqueBatch.setVisibleAt(b.motherId, mPose.active);
        if (mPose.active) {
          const gy = getGroundHeightAt(mPose.x, mPose.z);
          const isMoving = mPose.y > 0.001;
          const waddle = isMoving ? Math.sin(elapsedSec * 9.5) * 0.14 : 0;
          composeToBatch(
            opaqueBatch,
            b.motherId,
            mPose.x,
            gy + mPose.y,
            mPose.z,
            0,
            mPose.yaw,
            waddle,
            b.motherScale,
            b.motherScale,
            b.motherScale
          );
        }

        // Trailing fluffy yellow ducklings (followerIdx = 1 .. followerCount)
        for (let f = 0; f < b.ducklingIds.length; f++) {
          const fPose = evalDynamicHazard(b.def, elapsedSec, f + 1);
          const instId = b.ducklingIds[f];
          opaqueBatch.setVisibleAt(instId, fPose.active);
          if (fPose.active) {
            const gy = getGroundHeightAt(fPose.x, fPose.z);
            const isMoving = fPose.y > 0.001;
            const phase = elapsedSec * 12.5 + (f + 1) * 1.35;
            const waddle = isMoving ? Math.sin(phase) * 0.18 : 0;
            composeToBatch(
              opaqueBatch,
              instId,
              fPose.x,
              gy + fPose.y,
              fPose.z,
              0,
              fPose.yaw,
              waddle,
              b.ducklingScale,
              b.ducklingScale,
              b.ducklingScale
            );
          }
        }
      } else if (b.kind === "sprinkler_sweep" && opaqueBatch && translucentBatch) {
        const pose = evalDynamicHazard(b.def, elapsedSec);
        const sweepYaw = resolveSprinklerYaw(b.def, pose);
        const popY = pose.active ? 0.06 : -0.04;

        opaqueBatch.setVisibleAt(b.turretId, true);
        composeToBatch(
          opaqueBatch,
          b.turretId,
          b.def.x1,
          b.groundY + popY,
          b.def.z1,
          0,
          sweepYaw,
          0,
          1,
          1,
          1
        );

        translucentBatch.setVisibleAt(b.jetId, pose.active);
        translucentBatch.setVisibleAt(b.mistId, pose.active);
        if (pose.active) {
          const jetPulse = 0.94 + 0.08 * Math.sin(elapsedSec * 16.0);
          composeToBatch(
            translucentBatch,
            b.jetId,
            b.def.x1,
            b.groundY + popY,
            b.def.z1,
            0,
            sweepYaw,
            0,
            b.jetLength * 0.65,
            1.15 * jetPulse,
            b.jetLength * jetPulse
          );

          // Animated mist droplets breathing outward along the water arc
          const mistCycle = 0.85 + 0.22 * ((elapsedSec * 2.4) % 1);
          composeToBatch(
            translucentBatch,
            b.mistId,
            b.def.x1,
            b.groundY + popY,
            b.def.z1,
            0,
            sweepYaw + Math.sin(elapsedSec * 9.0) * 0.03,
            0,
            b.jetLength * 0.65 * mistCycle,
            1.2 * mistCycle,
            b.jetLength * mistCycle
          );
        }
      } else if (b.kind === "park_magpie" && opaqueBatch && translucentBatch) {
        const pose = evalDynamicHazard(b.def, elapsedSec);
        const gy = getGroundHeightAt(pose.x, pose.z);
        const distFromPerch = Math.hypot(pose.x - b.def.x1, pose.z - b.def.z1);
        const inTelegraphOrDive = pose.phase01 >= 0.55 && pose.phase01 <= 0.92;
        const isFlying = distFromPerch > 0.22 || (pose.phase01 >= 0.58 && pose.phase01 <= 0.97);

        // Dive pitch tilts nose down while swooping in, level while perched
        const divePitch =
          pose.phase01 >= 0.66 && pose.phase01 <= 0.84
            ? -0.34 * Math.sin(((pose.phase01 - 0.66) / 0.18) * Math.PI)
            : 0;
        const idleBob = isFlying ? 0 : Math.sin(elapsedSec * 3.8) * 0.015;

        // Parent transform for body + articulated flapping wings
        _pos.set(pose.x, gy + pose.y + idleBob, pose.z);
        _euler.set(divePitch, pose.yaw, 0, "YXZ");
        _quat.setFromEuler(_euler);
        _scale.set(b.birdScale, b.birdScale, b.birdScale);
        _parentMat.compose(_pos, _quat, _scale);

        opaqueBatch.setVisibleAt(b.bodyId, true);
        opaqueBatch.setVisibleAt(b.leftWingId, true);
        opaqueBatch.setVisibleAt(b.rightWingId, true);
        opaqueBatch.setMatrixAt(b.bodyId, _parentMat);

        const flapAngle = isFlying ? Math.sin(elapsedSec * 24.0) * 0.78 : -0.58;

        // Left wing pivoted at left shoulder
        _pos.set(-0.10, 0.27, -0.02);
        _euler.set(0, 0, -flapAngle, "YXZ");
        _quat.setFromEuler(_euler);
        _scale.set(1, 1, 1);
        _childMat.compose(_pos, _quat, _scale);
        _mat.multiplyMatrices(_parentMat, _childMat);
        opaqueBatch.setMatrixAt(b.leftWingId, _mat);

        // Right wing pivoted at right shoulder
        _pos.set(0.10, 0.27, -0.02);
        _euler.set(0, 0, flapAngle, "YXZ");
        _quat.setFromEuler(_euler);
        _childMat.compose(_pos, _quat, _scale);
        _mat.multiplyMatrices(_parentMat, _childMat);
        opaqueBatch.setMatrixAt(b.rightWingId, _mat);

        // Pulsing crimson ground warning ring on track during telegraph/dive window [0.55..0.92]
        translucentBatch.setVisibleAt(b.ringId, inTelegraphOrDive);
        if (inTelegraphOrDive) {
          const pulse = 0.90 + 0.16 * (0.5 + 0.5 * Math.sin(elapsedSec * 18.0));
          const r = b.ringRadius * pulse;
          // Anchor on strike midpoint during telegraph (0.55..0.72), then track beneath diving bird (0.72..0.92)
          const rx = pose.phase01 < 0.72 ? b.def.x1 + (b.def.x2 - b.def.x1) * 0.58 : pose.x;
          const rz = pose.phase01 < 0.72 ? b.def.z1 + (b.def.z2 - b.def.z1) * 0.58 : pose.z;
          const ringY = pose.phase01 < 0.72 ? b.targetGroundY : gy;
          composeToBatch(
            translucentBatch,
            b.ringId,
            rx,
            ringY + 0.032,
            rz,
            0,
            elapsedSec * 1.6,
            0,
            r,
            1,
            r
          );
        }
      } else if (b.kind === "bouncing_ball" && opaqueBatch && translucentBatch) {
        const pose = evalDynamicHazard(b.def, elapsedSec);
        opaqueBatch.setVisibleAt(b.ballId, pose.active);
        translucentBatch.setVisibleAt(b.shadowId, pose.active);
        if (pose.active) {
          const gy = getGroundHeightAt(pose.x, pose.z);
          const hAboveGround = Math.max(0, pose.y);
          // Subtle playful squash right at pavement bounce contact
          const squash = hAboveGround < 0.09 ? 1 - (0.09 - hAboveGround) * 1.4 : 1.0;
          const stretchXZ = 1 / Math.sqrt(Math.max(0.75, squash));

          composeToBatch(
            opaqueBatch,
            b.ballId,
            pose.x,
            gy + hAboveGround + b.ballRadius * squash,
            pose.z,
            -elapsedSec * 6.5,
            pose.yaw,
            elapsedSec * 2.2,
            b.ballRadius * stretchXZ,
            b.ballRadius * squash,
            b.ballRadius * stretchXZ
          );

          // Ground dark blob shadow directly beneath ball (shrinks cleanly with bounce height)
          const shadowScale = b.ballRadius * Math.max(0.38, 1.08 - hAboveGround * 0.24);
          composeToBatch(
            translucentBatch,
            b.shadowId,
            pose.x,
            gy + 0.025,
            pose.z,
            0,
            0,
            0,
            shadowScale,
            1,
            shadowScale
          );
        }
      } else if (b.kind === "espresso_cart" && opaqueBatch) {
        const pose = evalDynamicHazard(b.def, elapsedSec);
        opaqueBatch.setVisibleAt(b.cartId, pose.active);
        if (pose.active) {
          const gy = getGroundHeightAt(pose.x, pose.z);
          const wheelRumble = Math.sin(elapsedSec * 14.0) * 0.012;
          composeToBatch(
            opaqueBatch,
            b.cartId,
            pose.x,
            gy + pose.y,
            pose.z,
            0,
            pose.yaw,
            wheelRumble,
            b.cartScale,
            b.cartScale,
            b.cartScale
          );
        }
      } else if (b.kind === "street_sweeper" && opaqueBatch && translucentBatch) {
        const pose = evalDynamicHazard(b.def, elapsedSec);
        opaqueBatch.setVisibleAt(b.bodyId, pose.active);
        opaqueBatch.setVisibleAt(b.leftBroomId, pose.active);
        opaqueBatch.setVisibleAt(b.rightBroomId, pose.active);

        const beaconFlashOn = pose.active && Math.sin(elapsedSec * 15.0) > -0.15;
        translucentBatch.setVisibleAt(b.haloId, beaconFlashOn);

        if (pose.active) {
          const gy = getGroundHeightAt(pose.x, pose.z);
          _pos.set(pose.x, gy + pose.y, pose.z);
          _euler.set(0, pose.yaw, Math.sin(elapsedSec * 18.0) * 0.008, "YXZ");
          _quat.setFromEuler(_euler);
          _scale.set(b.sweeperScale, b.sweeperScale, b.sweeperScale);
          _parentMat.compose(_pos, _quat, _scale);
          opaqueBatch.setMatrixAt(b.bodyId, _parentMat);

          // Twin counter-rotating circular front rotary brooms
          const broomSpin = elapsedSec * 9.5;
          _scale.set(1, 1, 1);

          _pos.set(-0.34, 0.02, -0.96);
          _euler.set(0, broomSpin, 0, "YXZ");
          _quat.setFromEuler(_euler);
          _childMat.compose(_pos, _quat, _scale);
          _mat.multiplyMatrices(_parentMat, _childMat);
          opaqueBatch.setMatrixAt(b.leftBroomId, _mat);

          _pos.set(0.34, 0.02, -0.96);
          _euler.set(0, -broomSpin, 0, "YXZ");
          _quat.setFromEuler(_euler);
          _childMat.compose(_pos, _quat, _scale);
          _mat.multiplyMatrices(_parentMat, _childMat);
          opaqueBatch.setMatrixAt(b.rightBroomId, _mat);

          if (beaconFlashOn) {
            const haloScale = 0.92 + 0.28 * (0.5 + 0.5 * Math.sin(elapsedSec * 15.0));
            _pos.set(0, 1.09, -0.30);
            _euler.set(0, elapsedSec * 6.0, 0, "YXZ");
            _quat.setFromEuler(_euler);
            _scale.set(haloScale, haloScale, haloScale);
            _childMat.compose(_pos, _quat, _scale);
            _mat.multiplyMatrices(_parentMat, _childMat);
            translucentBatch.setMatrixAt(b.haloId, _mat);
          }
        }
      }
    }
  }

  // Run an initial update at t=0 so every dynamic hazard starts in its exact deterministic pose
  if (bindings.length > 0) {
    update(0, 0);
  }

  let disposed = false;
  function dispose(): void {
    if (disposed) return;
    disposed = true;
    for (const d of disposables) {
      d.dispose();
    }
    disposables.length = 0;
    group.clear();
  }

  return {
    group,
    update,
    dispose,
  };
}
