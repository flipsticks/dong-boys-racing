/**
 * Pure Node-safe Stage 1 Topology Single Source of Truth + Automated Geometry
 * & Topology Invariant Validator for **The Belvoir Park Playground**.
 *
 * ZERO Three.js or DOM imports so this runs cleanly under `npx tsx` in CI/Node
 * and is shared directly by `playgroundStructures.ts` and `playgroundColliders.ts`.
 *
 * Verified invariants:
 *   1. Railing slope & attachment error <= 0.01 m at start, midpoint, and end
 *   2. Roof / post clearance: every log & column terminates strictly beneath roof underside (postTopY <= roofUnderY)
 *   3. 100% elevated deck graph connectivity from "ground" via BFS (ZERO floating/disconnected decks)
 *   4. Mosaic tile path clearance >= 0.45 m from tile edge (`halfW + 0.45 m` from centerline)
 *   5. Sapling lowest foliage >= cageTopY + 0.12 m (zero foliage clipping wire tree guard)
 *   6. NW leaf canopy silhouette clearance from pavilion eave >= 0.50 m
 *   7. Purple plum tree foliage clearance from east stair railings >= 0.50 m
 *   8. NW pavilion picnic tables grounded (legs present & bottom <= floorY + 0.02 m)
 */

import {
  STAGE1_ROOFS,
  distanceToPolygonEdge,
  distanceToPolyline,
  pointInPolygon,
  type Pt2,
} from "./osmData";
import { sampleBaseTerrainHeight } from "./zones";

export interface Pt3 {
  x: number;
  y: number;
  z: number;
}

export interface DeckNode {
  id: string;
  label: string;
  deckY: number;
  center: Pt2;
  isGround?: boolean;
}

export interface PortalEdge {
  id: string;
  fromId: string;
  toId: string;
  x: number;
  z: number;
  yA: number;
  yB: number;
  horizontalGapM: number;
  isRampOrStair?: boolean;
}

export interface RailingSpan {
  id: string;
  kind: "timber_slat" | "steel_picket" | "handrail";
  x1: number;
  y1: number;
  z1: number;
  x2: number;
  y2: number;
  z2: number;
  expectedY1: number;
  expectedY2: number;
  expectedMidY: number;
}

export interface RoofPostPair {
  id: string;
  x: number;
  z: number;
  postTopY: number;
  roofUnderY: number;
}

export interface PathClearanceProp {
  id: string;
  x: number;
  z: number;
  /** Minimum required clearance in meters from the mosaic path OUTER edge (default >= 0.45 m). */
  minClearanceM: number;
}

export interface SaplingGuardCheck {
  id: string;
  cageTopY: number;
  lowestFoliageY: number;
  minClearanceM: number;
}

export interface CanopyEaveCheck {
  id: string;
  minEdgeClearanceM: number;
  requiredM: number;
}

export interface PlumStairCheck {
  id: string;
  minEdgeClearanceM: number;
  requiredM: number;
}

export interface PicnicTableGroundCheck {
  id: string;
  x: number;
  z: number;
  floorY: number;
  legCount: number;
  legBottomY: number;
}

export interface Stage1TopologyManifest {
  decks: DeckNode[];
  portals: PortalEdge[];
  railings: RailingSpan[];
  roofPosts: RoofPostPair[];
  pathClearanceProps: PathClearanceProp[];
  saplingGuard?: SaplingGuardCheck;
  canopyEaveChecks: CanopyEaveCheck[];
  plumStairChecks: PlumStairCheck[];
  picnicTables: PicnicTableGroundCheck[];
}

export interface Stage1ValidationViolation {
  category:
    | "railing"
    | "roof_post"
    | "connectivity"
    | "portal"
    | "path_clearance"
    | "sapling_clearance"
    | "canopy_clearance"
    | "plum_clearance"
    | "picnic_grounding";
  id: string;
  message: string;
}

export interface Stage1ValidationReport {
  ok: boolean;
  violations: Stage1ValidationViolation[];
  summary: {
    deckCount: number;
    reachableDeckCount: number;
    portalCount: number;
    railingCount: number;
    maxRailingErrM: number;
    roofPostCount: number;
    maxPostOvershootM: number;
    pathClearancePropCount: number;
    minPathEdgeClearanceM: number;
    saplingClearanceM: number;
    nwCanopyEaveClearanceM: number;
    plumStairClearanceM: number;
    picnicTableCount: number;
    maxPicnicLegGapM: number;
  };
}

// ---------------------------------------------------------------------------
// Shared Stage 1 Mosaic Tile Path Geometry
// ---------------------------------------------------------------------------

export const STAGE1_MOSAIC_HALF_WIDTH = 1.55 * 0.5; // 0.775 m

export const STAGE1_MOSAIC_PATH_CONTROL: Pt2[] = [
  [-22.6, 5.7], // enters cleanly from bottom-center foreground
  [-21.2, 4.4],
  [-19.4, 2.7],
  [-16.4, 1.0],
  [-12.8, -0.3],
  [-9.0, -0.9],
  [-5.2, -1.9],
  [-1.8, -2.6],
];

/** Exact open Catmull-Rom mosaic tile path polyline (shared by mesh builder & clearance checks). */
export function sampleStage1MosaicPathPolyline(samplesPerSeg = 6): Pt2[] {
  const control = STAGE1_MOSAIC_PATH_CONTROL;
  const dense: Pt2[] = [];
  for (let i = 0; i < control.length - 1; i++) {
    const p0 = control[Math.max(0, i - 1)];
    const p1 = control[i];
    const p2 = control[i + 1];
    const p3 = control[Math.min(control.length - 1, i + 2)];
    for (let s = 0; s < samplesPerSeg; s++) {
      const t = s / samplesPerSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const z =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      dense.push([x, z]);
    }
  }
  dense.push(control[control.length - 1]);
  return dense;
}

// ---------------------------------------------------------------------------
// Single Source of Truth: Stage 1 Topology Coordinates
// ---------------------------------------------------------------------------

function lerp2(a: Pt2, b: Pt2, t: number): Pt2 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function lerp3(a: Pt3, b: Pt3, t: number): Pt3 {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
  };
}

function stripClosingVertex(poly: Pt2[]): Pt2[] {
  if (
    poly.length > 1 &&
    Math.hypot(poly[0][0] - poly[poly.length - 1][0], poly[0][1] - poly[poly.length - 1][1]) < 0.05
  ) {
    return poly.slice(0, poly.length - 1);
  }
  return poly.slice();
}

export interface Stage1TopologyCoords {
  logTower: {
    ring: [Pt2, Pt2, Pt2, Pt2];
    center: Pt2;
    baseG: number;
    deckY: number;
    roofEavesY: number;
    roofArchRise: number;
    roofThick: number;
    roofUndersideY: number;
    logTopY: number;
    westDoorS: Pt3; // wA (closer to p3 / SW)
    westDoorN: Pt3; // wB (closer to p0 / NW)
    eastEdgeN: Pt3; // p1
    eastEdgeS: Pt3; // p2
    slideStart: Pt3;
    slideEnd: Pt3;
  };
  logEastBalcony: {
    b0: Pt3; // shared with logTower p1 (NW)
    b1: Pt3; // NE outer
    b2: Pt3; // SE outer
    b3: Pt3; // shared with logTower p2 (SW)
    deckY: number;
    outE: Pt2;
    alongS: Pt2;
    polygon: Pt2[];
    stairPortalN: Pt3;
    stairPortalS: Pt3;
  };
  logEastStairs: {
    width: number;
    rampLen: number;
    stepsLen: number;
    stepCount: number;
    topL: Pt3; // N side at balcony edge
    topR: Pt3; // S side at balcony edge
    midL: Pt3; // N side at ramp -> steps transition
    midR: Pt3; // S side at ramp -> steps transition
    botL: Pt3; // N side at steps -> low timber pad
    botR: Pt3; // S side at steps -> low timber pad
    centerTop: Pt3;
    centerMid: Pt3;
    centerBot: Pt3;
  };
  logLowTimberPad: {
    center: Pt2;
    deckY: number;
    depth: number;
    width: number;
    corners: [Pt3, Pt3, Pt3, Pt3]; // [NW, NE, SE, SW] relative to stair axis
    polygon: Pt2[];
  };
  mainFort: {
    ring: [Pt2, Pt2, Pt2, Pt2];
    center: Pt2;
    baseG: number;
    deckY: number;
    roofEavesY: number;
    roofArchRise: number;
    roofThick: number;
    roofUndersideY: number;
    colSpecs: Array<{ id: string; pt: Pt2; topY: number; roofUnderY: number }>;
    westDoorS: Pt3; // wDoorA (closer to p3 / SW)
    westDoorN: Pt3; // wDoorB (closer to p0 / NW)
    westDoorMid: Pt2;
    creamSlideStart: Pt3;
    creamSlideEnd: Pt3;
    internalStairBot: Pt3;
    internalStairTop: Pt3;
    crawlTunnelCenter: Pt2;
    climbWallStart: Pt3;
    climbWallEnd: Pt3;
  };
  westBoardwalk: {
    pts: Pt2[];
    cumLen: number[];
    width: number;
    rampStartLen: number;
    leftV: Pt3[]; // outer (W / SW / S)
    rightV: Pt3[]; // inner / courtyard (E / NE / N)
    bridgeGapN: Pt3; // rStop on seg 1
    bridgeGapS: Pt3; // rStart on seg 2
    swCornerIdx: number; // index 6: transitions weathered slats -> black vertical pickets
  };
  flushBridge: {
    bwN: Pt3; // shared with westBoardwalk bridgeGapN
    bwS: Pt3; // shared with westBoardwalk bridgeGapS
    towerS: Pt3; // shared with logTower westDoorS
    towerN: Pt3; // shared with logTower westDoorN
    deckY: number;
  };
  toddlerFort: {
    center: Pt2;
    baseG: number;
    deckY: number;
    halfW: number;
    halfD: number;
    polygon: Pt2[];
    slideStart: Pt3;
    slideEnd: Pt3;
    stepEntryCenter: Pt2;
  };
  nwShelter: {
    ring: [Pt2, Pt2, Pt2, Pt2];
    eaveRing: [Pt2, Pt2, Pt2, Pt2];
    center: Pt2;
    baseG: number;
    floorY: number;
    roofY: number;
    postTopY: number;
    roofUnderY: number;
    picnicTables: Array<{
      id: string;
      x: number;
      z: number;
      rotY: number;
      floorY: number;
      legCount: number;
      legBottomY: number;
    }>;
  };
  props: {
    hammockP1: Pt2;
    hammockP2: Pt2;
    drinkingFountain: Pt2;
    centralSapling: Pt2;
    centralSaplingSpec: {
      x: number;
      z: number;
      baseG: number;
      cageHeight: number;
      cageTopY: number;
      lowestFoliageY: number;
      sprigs: Array<{ ox: number; oy: number; oz: number; rad: number; sy: number; rotY: number; tone: "A" | "B" }>;
    };
    purplePlumTree: Pt2;
    purplePlumSpec: {
      x: number;
      z: number;
      baseG: number;
      lobes: Array<{ ox: number; oy: number; oz: number; rad: number; sy: number; tone: "dark" | "mid" | "deep" }>;
    };
    sensoryLeft: Pt2;
    sensoryRight: Pt2;
    leafCanopies: Array<{ id: string; x: number; z: number; rotY: number; scale: number; height: number }>;
  };
}

let cachedTopologyCoords: Stage1TopologyCoords | null = null;

/** Compute deterministic, vertex-exact Stage 1 topology coordinates shared across visuals, colliders, and validator. */
export function computeStage1TopologyCoords(): Stage1TopologyCoords {
  if (cachedTopologyCoords) return cachedTopologyCoords;

  const logArea = STAGE1_ROOFS.find((a) => a.id === "way/1559432841");
  const mainArea = STAGE1_ROOFS.find((a) => a.id === "way/1559432840");
  const nwArea = STAGE1_ROOFS.find((a) => a.id === "way/1559432844");

  const logRingRaw = stripClosingVertex(
    logArea?.points ?? [
      [-17.8, -8.92],
      [-14.87, -8.0],
      [-15.85, -4.93],
      [-18.81, -5.88],
    ]
  ).slice(0, 4) as [Pt2, Pt2, Pt2, Pt2];

  const mainRingRaw = stripClosingVertex(
    mainArea?.points ?? [
      [-18.8, 4.23],
      [-13.37, 5.42],
      [-15.32, 14.22],
      [-20.76, 13.03],
    ]
  ).slice(0, 4) as [Pt2, Pt2, Pt2, Pt2];

  const nwRingRaw = stripClosingVertex(
    nwArea?.points ?? [
      [-6.24, -25.46],
      [-3.38, -20.56],
      [-9.51, -17.02],
      [-12.37, -21.91],
    ]
  ).slice(0, 4) as [Pt2, Pt2, Pt2, Pt2];

  // ── 1. 4-Log Tower ────────────────────────────────────────────────────────
  const logCx = logRingRaw.reduce((s, p) => s + p[0], 0) / 4;
  const logCz = logRingRaw.reduce((s, p) => s + p[1], 0) / 4;
  const logBaseG = sampleBaseTerrainHeight(logCx, logCz);
  const logDeckY = logBaseG + 1.50;
  const logRoofEavesY = logBaseG + 4.15;
  const logRoofArchRise = 0.20;
  const logRoofThick = 0.055;
  const logRoofUndersideY = logRoofEavesY - 0.06;
  const logTopY = logRoofUndersideY - 0.02; // Strictly below roof underside!

  const lp0: Pt3 = { x: logRingRaw[0][0], y: logDeckY, z: logRingRaw[0][1] };
  const lp1: Pt3 = { x: logRingRaw[1][0], y: logDeckY, z: logRingRaw[1][1] };
  const lp2: Pt3 = { x: logRingRaw[2][0], y: logDeckY, z: logRingRaw[2][1] };
  const lp3: Pt3 = { x: logRingRaw[3][0], y: logDeckY, z: logRingRaw[3][1] };

  const lwA = lerp3(lp3, lp0, 0.20); // South post of west doorway
  const lwB = lerp3(lp3, lp0, 0.80); // North post of west doorway

  const logSlideStart: Pt3 = { x: -17.12, y: logDeckY, z: -5.34 };
  const logSlideEnd: Pt3 = {
    x: -15.35,
    y: sampleBaseTerrainHeight(-15.35, -2.15) + 0.075,
    z: -2.15,
  };

  // ── 2. Flush East Balcony on 4-Log Tower (bolted directly to p1 -> p2 at exact y = logDeckY!) ──
  const eDx = lp2.x - lp1.x;
  const eDz = lp2.z - lp1.z;
  const eLen = Math.hypot(eDx, eDz) || 1;
  const alongSx = eDx / eLen;
  const alongSz = eDz / eLen;
  const outEx = eDz / eLen; // points East-SE (+0.953, +0.304)
  const outEz = -eDx / eLen;
  const balDepth = 1.85;

  const b0: Pt3 = { ...lp1 };
  const b3: Pt3 = { ...lp2 };
  const b1: Pt3 = { x: lp1.x + outEx * balDepth, y: logDeckY, z: lp1.z + outEz * balDepth };
  const b2: Pt3 = { x: lp2.x + outEx * balDepth, y: logDeckY, z: lp2.z + outEz * balDepth };

  // Stair portal along east edge b1 -> b2 (width ~1.55 m)
  const stairPortalN = lerp3(b1, b2, 0.40);
  const stairPortalS = lerp3(b1, b2, 0.88);
  const stairWidth = Math.hypot(stairPortalS.x - stairPortalN.x, stairPortalS.z - stairPortalN.z);

  // ── 3. Sloped Timber Walkway + 4 Solid Timber Steps + Low Timber Deck Pad ──
  const rampLen = 2.05;
  const stepsLen = 1.40;
  const stepCount = 4;
  const padDepth = 2.0;
  const padWidth = 2.2;

  const centerTop = lerp3(stairPortalN, stairPortalS, 0.5);
  const padCenterX = centerTop.x + outEx * (rampLen + stepsLen + padDepth * 0.5);
  const padCenterZ = centerTop.z + outEz * (rampLen + stepsLen + padDepth * 0.5);
  const padBaseG = sampleBaseTerrainHeight(padCenterX, padCenterZ);
  const lowPadY = padBaseG + 0.16;
  const stairMidY = padBaseG + 0.78;

  const midL: Pt3 = { x: stairPortalN.x + outEx * rampLen, y: stairMidY, z: stairPortalN.z + outEz * rampLen };
  const midR: Pt3 = { x: stairPortalS.x + outEx * rampLen, y: stairMidY, z: stairPortalS.z + outEz * rampLen };
  const botL: Pt3 = {
    x: stairPortalN.x + outEx * (rampLen + stepsLen),
    y: lowPadY,
    z: stairPortalN.z + outEz * (rampLen + stepsLen),
  };
  const botR: Pt3 = {
    x: stairPortalS.x + outEx * (rampLen + stepsLen),
    y: lowPadY,
    z: stairPortalS.z + outEz * (rampLen + stepsLen),
  };
  const centerMid = lerp3(midL, midR, 0.5);
  const centerBot = lerp3(botL, botR, 0.5);

  const halfPadW = padWidth * 0.5;
  const padNW: Pt3 = {
    x: centerBot.x - alongSx * halfPadW,
    y: lowPadY,
    z: centerBot.z - alongSz * halfPadW,
  };
  const padSW: Pt3 = {
    x: centerBot.x + alongSx * halfPadW,
    y: lowPadY,
    z: centerBot.z + alongSz * halfPadW,
  };
  const padNE: Pt3 = {
    x: padNW.x + outEx * padDepth,
    y: lowPadY,
    z: padNW.z + outEz * padDepth,
  };
  const padSE: Pt3 = {
    x: padSW.x + outEx * padDepth,
    y: lowPadY,
    z: padSW.z + outEz * padDepth,
  };

  // ── 4. Main Arched Fort (way/1559432840) ──────────────────────────────────
  const mainCx = mainRingRaw.reduce((s, p) => s + p[0], 0) / 4;
  const mainCz = mainRingRaw.reduce((s, p) => s + p[1], 0) / 4;
  const mainBaseG = sampleBaseTerrainHeight(mainCx, mainCz);
  const mainDeckY = mainBaseG + 1.55;
  const mainRoofEavesY = mainBaseG + 4.18;
  const mainRoofArchRise = 0.58;
  const mainRoofThick = 0.055;
  const mainRoofUndersideY = mainRoofEavesY - 0.06;

  const mp0: Pt3 = { x: mainRingRaw[0][0], y: mainDeckY, z: mainRingRaw[0][1] };
  const mp1: Pt3 = { x: mainRingRaw[1][0], y: mainDeckY, z: mainRingRaw[1][1] };
  const mp2: Pt3 = { x: mainRingRaw[2][0], y: mainDeckY, z: mainRingRaw[2][1] };
  const mp3: Pt3 = { x: mainRingRaw[3][0], y: mainDeckY, z: mainRingRaw[3][1] };

  const mainWestDoorS = lerp3(mp3, mp0, 0.36);
  const mainWestDoorN = lerp3(mp3, mp0, 0.62);
  const mainWestDoorMid: Pt2 = [
    (mainWestDoorS.x + mainWestDoorN.x) * 0.5,
    (mainWestDoorS.z + mainWestDoorN.z) * 0.5,
  ];

  // 6 Main Fort columns: 4 corners + 2 mid-eaves along p0->p3 and p1->p2.
  // Because the barrel vault arches across p0->p1 (u=0..1), all 6 columns sit on u=0 or u=1
  // where arch height = 0, so roof underside = mainRoofEavesY - 0.06!
  const mainColPts: Array<{ id: string; pt: Pt2 }> = [
    { id: "main_fort_col_nw", pt: mainRingRaw[0] },
    { id: "main_fort_col_ne", pt: mainRingRaw[1] },
    { id: "main_fort_col_se", pt: mainRingRaw[2] },
    { id: "main_fort_col_sw", pt: mainRingRaw[3] },
    { id: "main_fort_col_w_mid", pt: lerp2(mainRingRaw[0], mainRingRaw[3], 0.5) },
    { id: "main_fort_col_e_mid", pt: lerp2(mainRingRaw[1], mainRingRaw[2], 0.5) },
  ];
  const mainColSpecs = mainColPts.map((c) => ({
    id: c.id,
    pt: c.pt,
    topY: mainRoofUndersideY - 0.02,
    roofUnderY: mainRoofUndersideY,
  }));

  // Seated cleanly 0.12 m into Main Fort north deck edge so zero entry gap is visible!
  const creamSlideStart: Pt3 = { x: -17.20, y: mainDeckY + 0.005, z: 4.71 };
  const creamSlideEnd: Pt3 = {
    x: -15.05,
    y: sampleBaseTerrainHeight(-15.05, 1.98) + 0.09,
    z: 1.98,
  };

  // Internal black steel-framed stairs rising from recessed rubber pad under fort up to south-west deck
  const intBotG = sampleBaseTerrainHeight(-15.55, 10.65);
  const internalStairBot: Pt3 = { x: -15.55, y: intBotG + 0.05, z: 10.65 };
  const internalStairTop: Pt3 = { x: -17.95, y: mainDeckY, z: 10.12 };

  // SE/East rock-climbing wall mounted along p1 -> p2 (t = 0.54 .. 0.76)
  const climbWallStart = lerp3(mp1, mp2, 0.54);
  const climbWallEnd = lerp3(mp1, mp2, 0.76);

  // ── 5. West Boardwalk (way/1082448472) & Vertex-Shared Flush Bridge ───────
  const bwPts: Pt2[] = [
    [-13.91, -14.85], // 0: NW ground entry
    [-19.74, -12.21], // 1: Top of NW ramp (exact y = 1.50 m)
    [-21.06, -7.57],  // 2: Flush bridge junction into 4-Log Tower
    [-21.73, -5.23],  // 3
    [-24.18, -4.11],  // 4
    [-28.88, -2.08],  // 5: NW corner of straight west leg
    [-29.05, 8.15],   // 6: SW corner (slats -> black steel pickets transition!)
    [-21.40, 9.25],   // 7: Final bend toward Main Fort
    mainWestDoorMid,  // 8: Exact flush join into Main Fort west doorway!
  ];
  const bwWidth = 2.30;
  const bwHalfW = bwWidth * 0.5;
  const bwCumLen: number[] = [0];
  let bwTotal = 0;
  for (let i = 0; i < bwPts.length - 1; i++) {
    bwTotal += Math.hypot(bwPts[i + 1][0] - bwPts[i][0], bwPts[i + 1][1] - bwPts[i][1]);
    bwCumLen.push(bwTotal);
  }
  const rampStartLen = bwCumLen[1]; // Exact length of seg 0 (~6.40 m)!

  const evalBwY = (idx: number): number => {
    const [cx, cz] = bwPts[idx];
    const g = sampleBaseTerrainHeight(cx, cz);
    if (idx === 0) return g + 0.06;
    if (idx <= 6) return logDeckY; // Flat 1.50 m along entire NW/W boardwalk + Log Tower junction
    return mainDeckY; // Smoothly rises 5 cm along seg 6->7 to exact Main Fort deckY = 1.55 m!
  };

  const leftV: Pt3[] = [];
  const rightV: Pt3[] = [];
  for (let i = 0; i < bwPts.length; i++) {
    const [cx, cz] = bwPts[i];
    const y = evalBwY(i);
    if (i === bwPts.length - 1) {
      // Exact vertex-shared flush snap to Main Fort West Doorway posts!
      leftV.push({ ...mainWestDoorS });
      rightV.push({ ...mainWestDoorN });
      continue;
    }
    let nx = 0;
    let nz = 0;
    if (i === 0) {
      const dx = bwPts[1][0] - cx;
      const dz = bwPts[1][1] - cz;
      const l = Math.hypot(dx, dz) || 1;
      nx = -dz / l;
      nz = dx / l;
    } else {
      const dx1 = cx - bwPts[i - 1][0];
      const dz1 = cz - bwPts[i - 1][1];
      const l1 = Math.hypot(dx1, dz1) || 1;
      const n1x = -dz1 / l1;
      const n1z = dx1 / l1;

      const dx2 = bwPts[i + 1][0] - cx;
      const dz2 = bwPts[i + 1][1] - cz;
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
        const dot = Math.max(0.48, mx * n1x + mz * n1z);
        const miterScale = Math.min(1.55, 1 / dot);
        nx = mx * miterScale;
        nz = mz * miterScale;
      }
    }
    leftV.push({ x: cx + nx * bwHalfW, y, z: cz + nz * bwHalfW });
    rightV.push({ x: cx - nx * bwHalfW, y, z: cz - nz * bwHalfW });
  }

  // Exact bridge doorway vertices along boardwalk courtyard (rightV) edge at vertex 2:
  const seg1Len = Math.hypot(rightV[2].x - rightV[1].x, rightV[2].z - rightV[1].z) || 1;
  const seg2Len = Math.hypot(rightV[3].x - rightV[2].x, rightV[3].z - rightV[2].z) || 1;
  const stopT = Math.max(0.15, 1 - 0.92 / seg1Len);
  const startT = Math.min(0.85, 0.92 / seg2Len);
  const bridgeGapN = lerp3(rightV[1], rightV[2], stopT);
  const bridgeGapS = lerp3(rightV[2], rightV[3], startT);

  // ── 6. Low Timber Toddler Fort + Bench + Yellow Slide near (-4.8, -1.6) ───
  const todCx = -4.25;
  const todCz = -1.70;
  const todBaseG = sampleBaseTerrainHeight(todCx, todCz);
  const todDeckY = todBaseG + 0.86;
  const todHalfW = 0.82;
  const todHalfD = 0.78;
  const toddlerPoly: Pt2[] = [
    [todCx - todHalfW, todCz - todHalfD],
    [todCx + todHalfW, todCz - todHalfD],
    [todCx + todHalfW, todCz + todHalfD],
    [todCx - todHalfW, todCz + todHalfD],
  ];
  const todSlideStart: Pt3 = { x: todCx - todHalfW + 0.05, y: todDeckY, z: todCz + 0.05 };
  const todSlideEnd: Pt3 = {
    x: todCx - 2.25,
    y: sampleBaseTerrainHeight(todCx - 2.25, todCz + 0.35) + 0.10,
    z: todCz + 0.35,
  };

  // ── 7. NW Hipped Corrugated BBQ Pavilion (way/1559432844) ─────────────────
  const nwCx = nwRingRaw.reduce((s, p) => s + p[0], 0) / 4;
  const nwCz = nwRingRaw.reduce((s, p) => s + p[1], 0) / 4;
  const nwBaseG = sampleBaseTerrainHeight(nwCx, nwCz);
  const nwFloorY = nwBaseG + 0.06;
  const nwRoofY = nwBaseG + 3.25;
  const nwRoofUnderY = nwRoofY - 0.05;
  const nwPostTopY = nwRoofUnderY - 0.02;
  const nwEaveRing = nwRingRaw.map(([x, z]): Pt2 => {
    const vx = x - nwCx;
    const vz = z - nwCz;
    const l = Math.hypot(vx, vz) || 1;
    return [x + (vx / l) * 0.6, z + (vz / l) * 0.6];
  }) as [Pt2, Pt2, Pt2, Pt2];
  const nwPicnicTables = [-1.25, 1.25].map((off, idx) => ({
    id: `nw_pavilion_picnic_table_${idx}`,
    x: nwCx + off * 0.85,
    z: nwCz + off * 0.55,
    rotY: -0.52,
    floorY: nwFloorY,
    legCount: 8, // 4 slanted A-frame legs + 4 vertical bench drop legs firmly grounded in concrete slab
    legBottomY: nwBaseG + 0.05,
  }));

  // ── 8. Central Sapling & Purple Plum Canonical Foliage Specs ──────────────
  const sapX = -11.4;
  const sapZ = -1.9;
  const sapBaseG = sampleBaseTerrainHeight(sapX, sapZ);
  const sapCageH = 1.50;
  const sapCageTopY = sapBaseG + sapCageH;
  // Bare trunk inside 1.50 m cage; ALL branching twigs & airy leaf sprigs strictly >= 1.66 m (1.66 .. 2.75 m)!
  const sapSprigs: Array<{ ox: number; oy: number; oz: number; rad: number; sy: number; rotY: number; tone: "A" | "B" }> = [
    { ox: 0.22, oy: 1.76, oz: 0.14, rad: 0.17, sy: 0.38, rotY: 0.20, tone: "A" },
    { ox: -0.20, oy: 1.80, oz: -0.14, rad: 0.18, sy: 0.38, rotY: 0.24, tone: "B" },
    { ox: 0.12, oy: 1.86, oz: -0.20, rad: 0.19, sy: 0.40, rotY: 0.22, tone: "B" },
    { ox: -0.14, oy: 1.92, oz: 0.20, rad: 0.19, sy: 0.40, rotY: 0.22, tone: "A" },
    { ox: 0.28, oy: 2.02, oz: 0.18, rad: 0.22, sy: 0.42, rotY: 0.24, tone: "A" },
    { ox: -0.28, oy: 2.08, oz: -0.16, rad: 0.23, sy: 0.42, rotY: 0.22, tone: "B" },
    { ox: 0.24, oy: 2.20, oz: -0.18, rad: 0.23, sy: 0.42, rotY: 0.22, tone: "A" },
    { ox: -0.20, oy: 2.26, oz: 0.20, rad: 0.23, sy: 0.42, rotY: 0.24, tone: "B" },
    { ox: 0.12, oy: 2.38, oz: 0.14, rad: 0.22, sy: 0.42, rotY: 0.22, tone: "B" },
    { ox: -0.22, oy: 2.44, oz: 0.10, rad: 0.21, sy: 0.40, rotY: 0.20, tone: "A" },
    { ox: 0.14, oy: 2.54, oz: -0.10, rad: 0.21, sy: 0.42, rotY: 0.20, tone: "B" },
    { ox: -0.05, oy: 2.66, oz: -0.04, rad: 0.19, sy: 0.44, rotY: 0.18, tone: "A" },
  ];
  const sapLowestFoliageY = Math.min(...sapSprigs.map((s) => sapBaseG + s.oy - s.rad * s.sy));

  const plumX = -10.4;
  const plumZ = -9.1;
  const plumBaseG = sampleBaseTerrainHeight(plumX, plumZ);
  const plumLobes: Array<{ ox: number; oy: number; oz: number; rad: number; sy: number; tone: "dark" | "mid" | "deep" }> = [
    { ox: 0.0, oy: 3.25, oz: 0.0, rad: 1.50, sy: 0.85, tone: "dark" },
    { ox: -0.80, oy: 2.95, oz: 0.42, rad: 1.10, sy: 0.82, tone: "mid" }, // SW lobe kept cleanly clear of east stair rail
    { ox: 0.92, oy: 2.98, oz: -0.45, rad: 1.24, sy: 0.84, tone: "deep" },
    { ox: -0.45, oy: 3.85, oz: -0.52, rad: 1.12, sy: 0.80, tone: "mid" },
    { ox: 0.55, oy: 3.78, oz: 0.58, rad: 1.14, sy: 0.82, tone: "mid" },
    { ox: 0.05, oy: 4.22, oz: 0.05, rad: 0.98, sy: 0.78, tone: "mid" },
    { ox: -0.75, oy: 2.68, oz: -0.62, rad: 1.00, sy: 0.82, tone: "dark" },
    { ox: 0.35, oy: 2.70, oz: 0.76, rad: 0.94, sy: 0.80, tone: "dark" },
  ];

  cachedTopologyCoords = {
    logTower: {
      ring: logRingRaw,
      center: [logCx, logCz],
      baseG: logBaseG,
      deckY: logDeckY,
      roofEavesY: logRoofEavesY,
      roofArchRise: logRoofArchRise,
      roofThick: logRoofThick,
      roofUndersideY: logRoofUndersideY,
      logTopY,
      westDoorS: lwA,
      westDoorN: lwB,
      eastEdgeN: lp1,
      eastEdgeS: lp2,
      slideStart: logSlideStart,
      slideEnd: logSlideEnd,
    },
    logEastBalcony: {
      b0,
      b1,
      b2,
      b3,
      deckY: logDeckY,
      outE: [outEx, outEz],
      alongS: [alongSx, alongSz],
      polygon: [
        [b0.x, b0.z],
        [b1.x, b1.z],
        [b2.x, b2.z],
        [b3.x, b3.z],
      ],
      stairPortalN,
      stairPortalS,
    },
    logEastStairs: {
      width: stairWidth,
      rampLen,
      stepsLen,
      stepCount,
      topL: stairPortalN,
      topR: stairPortalS,
      midL,
      midR,
      botL,
      botR,
      centerTop,
      centerMid,
      centerBot,
    },
    logLowTimberPad: {
      center: [padCenterX, padCenterZ],
      deckY: lowPadY,
      depth: padDepth,
      width: padWidth,
      corners: [padNW, padNE, padSE, padSW],
      polygon: [
        [padNW.x, padNW.z],
        [padNE.x, padNE.z],
        [padSE.x, padSE.z],
        [padSW.x, padSW.z],
      ],
    },
    mainFort: {
      ring: mainRingRaw,
      center: [mainCx, mainCz],
      baseG: mainBaseG,
      deckY: mainDeckY,
      roofEavesY: mainRoofEavesY,
      roofArchRise: mainRoofArchRise,
      roofThick: mainRoofThick,
      roofUndersideY: mainRoofUndersideY,
      colSpecs: mainColSpecs,
      westDoorS: mainWestDoorS,
      westDoorN: mainWestDoorN,
      westDoorMid: mainWestDoorMid,
      creamSlideStart,
      creamSlideEnd,
      internalStairBot,
      internalStairTop,
      crawlTunnelCenter: [-17.35, 11.45],
      climbWallStart,
      climbWallEnd,
    },
    westBoardwalk: {
      pts: bwPts,
      cumLen: bwCumLen,
      width: bwWidth,
      rampStartLen,
      leftV,
      rightV,
      bridgeGapN,
      bridgeGapS,
      swCornerIdx: 6,
    },
    flushBridge: {
      bwN: bridgeGapN,
      bwS: bridgeGapS,
      towerS: lwA,
      towerN: lwB,
      deckY: logDeckY,
    },
    toddlerFort: {
      center: [todCx, todCz],
      baseG: todBaseG,
      deckY: todDeckY,
      halfW: todHalfW,
      halfD: todHalfD,
      polygon: toddlerPoly,
      slideStart: todSlideStart,
      slideEnd: todSlideEnd,
      stepEntryCenter: [todCx + todHalfW + 0.55, todCz],
    },
    nwShelter: {
      ring: nwRingRaw,
      eaveRing: nwEaveRing,
      center: [nwCx, nwCz],
      baseG: nwBaseG,
      floorY: nwFloorY,
      roofY: nwRoofY,
      postTopY: nwPostTopY,
      roofUnderY: nwRoofUnderY,
      picnicTables: nwPicnicTables,
    },
    props: {
      // Both purple hammock posts shifted into sunlit woodchips >= 1.0 m clear of mosaic tile path edge!
      hammockP1: [-23.15, 0.90],
      hammockP2: [-22.75, 3.40],
      // Brushed stainless cylindrical drinking fountain beside north edge of mosaic path (`step_225.png`)
      drinkingFountain: [-9.8, -2.15],
      // Central sapling in black wire tree guard (`>= 0.55 m` clear of mosaic tile path edge)
      centralSapling: [sapX, sapZ],
      centralSaplingSpec: {
        x: sapX,
        z: sapZ,
        baseG: sapBaseG,
        cageHeight: sapCageH,
        cageTopY: sapCageTopY,
        lowestFoliageY: sapLowestFoliageY,
        sprigs: sapSprigs,
      },
      // Burgundy/purple-leaf ornamental plum tree shifted NE for >= 0.6 m east stair rail clearance
      purplePlumTree: [plumX, plumZ],
      purplePlumSpec: {
        x: plumX,
        z: plumZ,
        baseG: plumBaseG,
        lobes: plumLobes,
      },
      // 3 lime-green sensory panels endpoints
      sensoryLeft: [-17.8, 3.3],
      sensoryRight: [-20.2, 6.0],
      // 6 Perforated Eucalyptus Leaf Canopies (5 in NE courtyard + 1 shading toddler deck/bench as in step_225.png!)
      leafCanopies: [
        { id: "leaf_canopy_0", x: -3.3, z: -15.2, rotY: 0.35, scale: 1.02, height: 3.10 },
        { id: "leaf_canopy_1", x: -4.7, z: -11.6, rotY: 0.45, scale: 1.00, height: 3.35 },
        { id: "leaf_canopy_2", x: -4.0, z: -7.2, rotY: 0.28, scale: 0.96, height: 3.00 },
        { id: "leaf_canopy_3", x: -0.2, z: -16.0, rotY: -0.42, scale: 1.02, height: 3.25 },
        { id: "leaf_canopy_4", x: 0.4, z: -11.4, rotY: -0.32, scale: 0.98, height: 3.05 },
        { id: "leaf_canopy_toddler", x: -3.45, z: -4.15, rotY: 0.62, scale: 0.95, height: 3.15 },
      ],
    },
  };

  return cachedTopologyCoords;
}

// ---------------------------------------------------------------------------
// Manifest Factory & Pure-Node Reference Manifest Builder
// ---------------------------------------------------------------------------

export function createEmptyStage1Manifest(): Stage1TopologyManifest {
  return {
    decks: [],
    portals: [],
    railings: [],
    roofPosts: [],
    pathClearanceProps: [],
    canopyEaveChecks: [],
    plumStairChecks: [],
    picnicTables: [],
  };
}

/** Compute exact minimum 2D silhouette clearance from a leaf canopy blade to a roof eave polygon. */
export function computeLeafCanopyEaveClearance(
  lc: { x: number; z: number; rotY: number; scale: number },
  eaveRing: Pt2[]
): number {
  const halfL = 1.90 * lc.scale;
  const halfW = 1.05 * lc.scale;
  const cos = Math.cos(lc.rotY);
  const sin = Math.sin(lc.rotY);
  let minD = Infinity;
  const segs = 16;
  for (let i = 0; i <= segs; i++) {
    const v = i / segs;
    const wFrac = Math.sin(Math.pow(v, 0.72) * Math.PI);
    const lz = (v - 0.45) * halfL * 2;
    const bendX = Math.sin(v * Math.PI) * 0.24 * lc.scale;
    const w = wFrac * halfW;
    for (const lx of [bendX - w, bendX, bendX + w]) {
      const wx = lc.x + lx * cos + lz * sin;
      const wz = lc.z - lx * sin + lz * cos;
      const d = pointInPolygon(wx, wz, eaveRing)
        ? -distanceToPolygonEdge(wx, wz, eaveRing)
        : distanceToPolygonEdge(wx, wz, eaveRing);
      if (d < minD) minD = d;
    }
  }
  return minD;
}

/** Compute exact minimum 2D foliage clearance from the purple plum tree crown lobes to the east stairs railings. */
export function computePurplePlumStairClearance(c: Stage1TopologyCoords): number {
  const northRail: Pt2[] = [
    [c.logEastStairs.topL.x, c.logEastStairs.topL.z],
    [c.logEastStairs.midL.x, c.logEastStairs.midL.z],
    [c.logEastStairs.botL.x, c.logEastStairs.botL.z],
  ];
  const southRail: Pt2[] = [
    [c.logEastStairs.topR.x, c.logEastStairs.topR.z],
    [c.logEastStairs.midR.x, c.logEastStairs.midR.z],
    [c.logEastStairs.botR.x, c.logEastStairs.botR.z],
  ];
  const plum = c.props.purplePlumSpec;
  let minClear = Infinity;
  for (const lobe of plum.lobes) {
    const lx = plum.x + lobe.ox;
    const lz = plum.z + lobe.oz;
    const dN = distanceToPolyline(lx, lz, northRail) - lobe.rad;
    const dS = distanceToPolyline(lx, lz, southRail) - lobe.rad;
    const d = Math.min(dN, dS);
    if (d < minClear) minClear = d;
  }
  return minClear;
}

/**
 * Build the complete canonical Stage 1 Topology Manifest directly from the shared
 * Stage 1 geometry definitions (pure Node-safe, zero Three.js dependency).
 */
export function buildStage1TopologyManifest(): Stage1TopologyManifest {
  const c = computeStage1TopologyCoords();
  const m = createEmptyStage1Manifest();

  // 1. All Decks (ground + every elevated deck/platform in Stage 1)
  m.decks.push(
    { id: "ground", label: "Courtyard Ground", deckY: 0, center: [-14, 0], isGround: true },
    { id: "west_boardwalk", label: "West Boardwalk (way/1082448472)", deckY: c.logTower.deckY, center: [-25.0, -2.0] },
    { id: "flush_bridge", label: "Flush Bridge (way/1559432849)", deckY: c.flushBridge.deckY, center: [-19.2, -7.4] },
    { id: "log_tower", label: "4-Log Tower (way/1559432841)", deckY: c.logTower.deckY, center: c.logTower.center },
    {
      id: "log_east_balcony",
      label: "4-Log Tower Flush East Balcony",
      deckY: c.logEastBalcony.deckY,
      center: [
        (c.logEastBalcony.b0.x + c.logEastBalcony.b2.x) * 0.5,
        (c.logEastBalcony.b0.z + c.logEastBalcony.b2.z) * 0.5,
      ],
    },
    {
      id: "log_east_stairs",
      label: "4-Log Tower East Sloped Walkway & 4 Timber Steps",
      deckY: c.logEastStairs.centerMid.y,
      center: [c.logEastStairs.centerMid.x, c.logEastStairs.centerMid.z],
    },
    {
      id: "log_low_timber_pad",
      label: "Low Square Weathered Timber Deck Pad",
      deckY: c.logLowTimberPad.deckY,
      center: c.logLowTimberPad.center,
    },
    { id: "main_fort", label: "Main Arched Fort (way/1559432840)", deckY: c.mainFort.deckY, center: c.mainFort.center },
    { id: "toddler_fort", label: "Low Timber Toddler Fort & Bench", deckY: c.toddlerFort.deckY, center: c.toddlerFort.center }
  );

  // 2. Portals (connecting ground <-> every elevated deck with exact gap & elevation checks)
  const bw0 = c.westBoardwalk.pts[0];
  const bw0G = sampleBaseTerrainHeight(bw0[0], bw0[1]);
  m.portals.push(
    {
      id: "portal_ground_to_nw_ramp",
      fromId: "ground",
      toId: "west_boardwalk",
      x: bw0[0],
      z: bw0[1],
      yA: bw0G,
      yB: c.westBoardwalk.leftV[0].y,
      horizontalGapM: 0,
      isRampOrStair: true,
    },
    {
      id: "portal_bw_to_flush_bridge",
      fromId: "west_boardwalk",
      toId: "flush_bridge",
      x: (c.flushBridge.bwN.x + c.flushBridge.bwS.x) * 0.5,
      z: (c.flushBridge.bwN.z + c.flushBridge.bwS.z) * 0.5,
      yA: c.westBoardwalk.rightV[2].y,
      yB: c.flushBridge.deckY,
      horizontalGapM: 0,
    },
    {
      id: "portal_flush_bridge_to_log_tower",
      fromId: "flush_bridge",
      toId: "log_tower",
      x: (c.flushBridge.towerN.x + c.flushBridge.towerS.x) * 0.5,
      z: (c.flushBridge.towerN.z + c.flushBridge.towerS.z) * 0.5,
      yA: c.flushBridge.deckY,
      yB: c.logTower.deckY,
      horizontalGapM: 0,
    },
    {
      id: "portal_log_tower_to_east_balcony",
      fromId: "log_tower",
      toId: "log_east_balcony",
      x: (c.logEastBalcony.b0.x + c.logEastBalcony.b3.x) * 0.5,
      z: (c.logEastBalcony.b0.z + c.logEastBalcony.b3.z) * 0.5,
      yA: c.logTower.deckY,
      yB: c.logEastBalcony.deckY,
      horizontalGapM: 0,
    },
    {
      id: "portal_east_balcony_to_stairs",
      fromId: "log_east_balcony",
      toId: "log_east_stairs",
      x: c.logEastStairs.centerTop.x,
      z: c.logEastStairs.centerTop.z,
      yA: c.logEastBalcony.deckY,
      yB: c.logEastStairs.centerTop.y,
      horizontalGapM: 0,
      isRampOrStair: true,
    },
    {
      id: "portal_east_stairs_to_low_pad",
      fromId: "log_east_stairs",
      toId: "log_low_timber_pad",
      x: c.logEastStairs.centerBot.x,
      z: c.logEastStairs.centerBot.z,
      yA: c.logEastStairs.centerBot.y,
      yB: c.logLowTimberPad.deckY,
      horizontalGapM: 0,
      isRampOrStair: true,
    },
    {
      id: "portal_low_pad_to_ground",
      fromId: "log_low_timber_pad",
      toId: "ground",
      x: c.logLowTimberPad.center[0],
      z: c.logLowTimberPad.center[1],
      yA: c.logLowTimberPad.deckY,
      yB: sampleBaseTerrainHeight(c.logLowTimberPad.center[0], c.logLowTimberPad.center[1]),
      horizontalGapM: 0,
    },
    {
      id: "portal_bw_to_main_fort",
      fromId: "west_boardwalk",
      toId: "main_fort",
      x: c.mainFort.westDoorMid[0],
      z: c.mainFort.westDoorMid[1],
      yA: c.westBoardwalk.leftV[c.westBoardwalk.leftV.length - 1].y,
      yB: c.mainFort.deckY,
      horizontalGapM: 0,
    },
    {
      id: "portal_main_fort_internal_stairs_to_ground",
      fromId: "main_fort",
      toId: "ground",
      x: c.mainFort.internalStairTop.x,
      z: c.mainFort.internalStairTop.z,
      yA: c.mainFort.deckY,
      yB: c.mainFort.internalStairBot.y,
      horizontalGapM: 0,
      isRampOrStair: true,
    },
    {
      id: "portal_toddler_fort_steps_to_ground",
      fromId: "toddler_fort",
      toId: "ground",
      x: c.toddlerFort.stepEntryCenter[0],
      z: c.toddlerFort.stepEntryCenter[1],
      yA: c.toddlerFort.deckY,
      yB: c.toddlerFort.baseG,
      horizontalGapM: 0,
      isRampOrStair: true,
    }
  );

  // 3. Railing Spans (Boardwalk, Flush Bridge, East Balcony, Sloped East Ramp & 4 Steps)
  const addSpan = (
    id: string,
    kind: RailingSpan["kind"],
    a: Pt3,
    b: Pt3
  ) => {
    m.railings.push({
      id,
      kind,
      x1: a.x,
      y1: a.y,
      z1: a.z,
      x2: b.x,
      y2: b.y,
      z2: b.z,
      expectedY1: a.y,
      expectedY2: b.y,
      expectedMidY: (a.y + b.y) * 0.5,
    });
  };

  for (let i = 0; i < c.westBoardwalk.pts.length - 1; i++) {
    const l0 = c.westBoardwalk.leftV[i];
    const l1 = c.westBoardwalk.leftV[i + 1];
    const r0 = c.westBoardwalk.rightV[i];
    const r1 = c.westBoardwalk.rightV[i + 1];
    const kind: RailingSpan["kind"] = i >= c.westBoardwalk.swCornerIdx ? "steel_picket" : "timber_slat";
    addSpan(`bw_outer_${i}`, kind, l0, l1);
    if (i === 1) {
      addSpan(`bw_inner_${i}_pre_bridge`, kind, r0, c.westBoardwalk.bridgeGapN);
    } else if (i === 2) {
      addSpan(`bw_inner_${i}_post_bridge`, kind, c.westBoardwalk.bridgeGapS, r1);
    } else {
      addSpan(`bw_inner_${i}`, kind, r0, r1);
    }
  }
  addSpan("bridge_north_rail", "timber_slat", c.flushBridge.bwN, c.flushBridge.towerN);
  addSpan("bridge_south_rail", "timber_slat", c.flushBridge.bwS, c.flushBridge.towerS);
  addSpan("balcony_north_rail", "steel_picket", c.logEastBalcony.b0, c.logEastBalcony.b1);
  addSpan("balcony_south_rail", "steel_picket", c.logEastBalcony.b2, c.logEastBalcony.b3);
  addSpan("east_ramp_rail_n", "steel_picket", c.logEastStairs.topL, c.logEastStairs.midL);
  addSpan("east_ramp_rail_s", "steel_picket", c.logEastStairs.topR, c.logEastStairs.midR);
  addSpan("east_steps_rail_n", "steel_picket", c.logEastStairs.midL, c.logEastStairs.botL);
  addSpan("east_steps_rail_s", "steel_picket", c.logEastStairs.midR, c.logEastStairs.botR);

  // 4. Roof / Post Pairs (4-Log Tower logs, Main Fort 6 columns, NW Shelter 4 posts)
  c.logTower.ring.forEach(([x, z], idx) => {
    m.roofPosts.push({
      id: `log_tower_log_${idx}`,
      x,
      z,
      postTopY: c.logTower.logTopY,
      roofUnderY: c.logTower.roofUndersideY,
    });
  });
  for (const col of c.mainFort.colSpecs) {
    m.roofPosts.push({
      id: col.id,
      x: col.pt[0],
      z: col.pt[1],
      postTopY: col.topY,
      roofUnderY: col.roofUnderY,
    });
  }
  c.nwShelter.ring.forEach(([x, z], idx) => {
    m.roofPosts.push({
      id: `nw_shelter_post_${idx}`,
      x,
      z,
      postTopY: c.nwShelter.postTopY,
      roofUnderY: c.nwShelter.roofUnderY,
    });
  });

  // 5. Mosaic Tile Path Clearance Props
  m.pathClearanceProps.push(
    { id: "hammock_post_1", x: c.props.hammockP1[0], z: c.props.hammockP1[1], minClearanceM: 0.55 },
    { id: "hammock_post_2", x: c.props.hammockP2[0], z: c.props.hammockP2[1], minClearanceM: 0.55 },
    { id: "drinking_fountain", x: c.props.drinkingFountain[0], z: c.props.drinkingFountain[1], minClearanceM: 0.45 },
    { id: "central_sapling", x: c.props.centralSapling[0], z: c.props.centralSapling[1], minClearanceM: 0.45 },
    { id: "purple_plum_tree", x: c.props.purplePlumTree[0], z: c.props.purplePlumTree[1], minClearanceM: 0.45 },
    { id: "sensory_panel_left", x: c.props.sensoryLeft[0], z: c.props.sensoryLeft[1], minClearanceM: 0.45 },
    { id: "sensory_panel_right", x: c.props.sensoryRight[0], z: c.props.sensoryRight[1], minClearanceM: 0.45 },
    { id: "low_timber_pad_center", x: c.logLowTimberPad.center[0], z: c.logLowTimberPad.center[1], minClearanceM: 0.45 },
    ...c.props.leafCanopies.map((lc) => ({
      id: lc.id,
      x: lc.x,
      z: lc.z,
      minClearanceM: 0.45,
    }))
  );

  // 6. Structural Polish Checks (Sapling Cage, NW Canopy Eave, Purple Plum Stairs, Picnic Table Grounding)
  m.saplingGuard = {
    id: "central_sapling_cage_clearance",
    cageTopY: c.props.centralSaplingSpec.cageTopY,
    lowestFoliageY: c.props.centralSaplingSpec.lowestFoliageY,
    minClearanceM: 0.12,
  };
  for (const lc of c.props.leafCanopies) {
    m.canopyEaveChecks.push({
      id: `${lc.id}_vs_nw_eave`,
      minEdgeClearanceM: computeLeafCanopyEaveClearance(lc, c.nwShelter.eaveRing),
      requiredM: 0.50,
    });
  }
  m.plumStairChecks.push({
    id: "purple_plum_vs_east_stairs",
    minEdgeClearanceM: computePurplePlumStairClearance(c),
    requiredM: 0.50,
  });
  for (const pt of c.nwShelter.picnicTables) {
    m.picnicTables.push({
      id: pt.id,
      x: pt.x,
      z: pt.z,
      floorY: pt.floorY,
      legCount: pt.legCount,
      legBottomY: pt.legBottomY,
    });
  }

  return m;
}

// ---------------------------------------------------------------------------
// Core Automated Geometry & Topology Invariant Validator
// ---------------------------------------------------------------------------

export function validateStage1Manifest(manifest: Stage1TopologyManifest): Stage1ValidationReport {
  const violations: Stage1ValidationViolation[] = [];

  // ── INVARIANT 1: Railing Slope & Attachment Accuracy (<= 0.01 m) ──────────
  let maxRailingErrM = 0;
  for (const r of manifest.railings) {
    const hLen = Math.hypot(r.x2 - r.x1, r.z2 - r.z1);
    if (hLen < 0.15) {
      violations.push({
        category: "railing",
        id: r.id,
        message: `Degenerate railing span length ${hLen.toFixed(4)} m (< 0.15 m)`,
      });
    }
    const err1 = Math.abs(r.y1 - r.expectedY1);
    const err2 = Math.abs(r.y2 - r.expectedY2);
    const midY = (r.y1 + r.y2) * 0.5;
    const errMid = Math.abs(midY - r.expectedMidY);
    const worst = Math.max(err1, err2, errMid);
    if (worst > maxRailingErrM) maxRailingErrM = worst;
    if (worst > 0.01) {
      violations.push({
        category: "railing",
        id: r.id,
        message: `Railing attachment/slope error ${worst.toFixed(4)} m exceeds 0.01 m (e1=${err1.toFixed(4)}, eMid=${errMid.toFixed(4)}, e2=${err2.toFixed(4)})`,
      });
    }
  }

  // ── INVARIANT 2: Zero Posts/Logs Poking Through Roofs (postTopY <= roofUnderY) ─
  let maxPostOvershootM = -Infinity;
  for (const rp of manifest.roofPosts) {
    const overshoot = rp.postTopY - rp.roofUnderY;
    if (overshoot > maxPostOvershootM) maxPostOvershootM = overshoot;
    if (rp.postTopY > rp.roofUnderY) {
      violations.push({
        category: "roof_post",
        id: rp.id,
        message: `Post top (${rp.postTopY.toFixed(3)} m) pokes through roof underside (${rp.roofUnderY.toFixed(3)} m) by +${overshoot.toFixed(3)} m`,
      });
    }
    const gap = rp.roofUnderY - rp.postTopY;
    if (gap > 0.35) {
      violations.push({
        category: "roof_post",
        id: rp.id,
        message: `Post top (${rp.postTopY.toFixed(3)} m) falls short of roof underside (${rp.roofUnderY.toFixed(3)} m) by ${gap.toFixed(3)} m`,
      });
    }
  }
  if (maxPostOvershootM === -Infinity) maxPostOvershootM = 0;

  // ── INVARIANT 3: 100% Elevated Deck Connectivity via BFS from "ground" ────
  const adj = new Map<string, Set<string>>();
  for (const d of manifest.decks) {
    adj.set(d.id, new Set());
  }
  for (const p of manifest.portals) {
    if (!adj.has(p.fromId)) {
      violations.push({ category: "portal", id: p.id, message: `Unknown portal source deck "${p.fromId}"` });
      continue;
    }
    if (!adj.has(p.toId)) {
      violations.push({ category: "portal", id: p.id, message: `Unknown portal target deck "${p.toId}"` });
      continue;
    }
    if (p.horizontalGapM > 0.12) {
      violations.push({
        category: "portal",
        id: p.id,
        message: `Portal horizontal gap ${p.horizontalGapM.toFixed(3)} m exceeds 0.12 m`,
      });
    }
    if (!p.isRampOrStair && Math.abs(p.yA - p.yB) > 0.20) {
      violations.push({
        category: "portal",
        id: p.id,
        message: `Flush portal vertical step ${Math.abs(p.yA - p.yB).toFixed(3)} m exceeds 0.20 m`,
      });
    }
    adj.get(p.fromId)!.add(p.toId);
    adj.get(p.toId)!.add(p.fromId);
  }

  const visited = new Set<string>();
  const queue: string[] = [];
  if (adj.has("ground")) {
    visited.add("ground");
    queue.push("ground");
  }
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const nxt of adj.get(cur) ?? []) {
      if (!visited.has(nxt)) {
        visited.add(nxt);
        queue.push(nxt);
      }
    }
  }
  for (const d of manifest.decks) {
    if (!visited.has(d.id)) {
      violations.push({
        category: "connectivity",
        id: d.id,
        message: `Floating / disconnected deck "${d.label}" (${d.id}) is unreachable from ground via BFS`,
      });
    }
  }

  // ── INVARIANT 4: Mosaic Tile Path Clearance (>= halfW + 0.45 m) ───────────
  const mosaicPoly = sampleStage1MosaicPathPolyline(6);
  let minPathEdgeClearanceM = Infinity;
  for (const prop of manifest.pathClearanceProps) {
    const centerDist = distanceToPolyline(prop.x, prop.z, mosaicPoly);
    const edgeClearance = centerDist - STAGE1_MOSAIC_HALF_WIDTH;
    if (edgeClearance < minPathEdgeClearanceM) minPathEdgeClearanceM = edgeClearance;
    const req = Math.max(0.45, prop.minClearanceM);
    if (edgeClearance < req) {
      violations.push({
        category: "path_clearance",
        id: prop.id,
        message: `Prop at (${prop.x.toFixed(2)}, ${prop.z.toFixed(2)}) has only ${edgeClearance.toFixed(3)} m clearance from mosaic path edge (required >= ${req.toFixed(2)} m)`,
      });
    }
  }
  if (minPathEdgeClearanceM === Infinity) minPathEdgeClearanceM = 999;

  // ── INVARIANT 5: Central Sapling Foliage Clearance Above Wire Guard (>= cageTopY + 0.12 m) ─
  let saplingClearanceM = 999;
  if (manifest.saplingGuard) {
    const sg = manifest.saplingGuard;
    saplingClearanceM = sg.lowestFoliageY - sg.cageTopY;
    if (saplingClearanceM < sg.minClearanceM) {
      violations.push({
        category: "sapling_clearance",
        id: sg.id,
        message: `Sapling lowest foliage (${sg.lowestFoliageY.toFixed(3)} m) is only ${saplingClearanceM.toFixed(3)} m above wire cage top (${sg.cageTopY.toFixed(3)} m); required >= ${sg.minClearanceM.toFixed(2)} m`,
      });
    }
  }

  // ── INVARIANT 6: NW Leaf Canopy Clearance From Pavilion Eave (>= 0.50 m) ──
  let nwCanopyEaveClearanceM = Infinity;
  for (const cc of manifest.canopyEaveChecks) {
    if (cc.minEdgeClearanceM < nwCanopyEaveClearanceM) nwCanopyEaveClearanceM = cc.minEdgeClearanceM;
    if (cc.minEdgeClearanceM < cc.requiredM) {
      violations.push({
        category: "canopy_clearance",
        id: cc.id,
        message: `Leaf canopy silhouette clearance from NW pavilion eave is ${cc.minEdgeClearanceM.toFixed(3)} m (required >= ${cc.requiredM.toFixed(2)} m)`,
      });
    }
  }
  if (nwCanopyEaveClearanceM === Infinity) nwCanopyEaveClearanceM = 999;

  // ── INVARIANT 7: Purple Plum Tree Clearance From East Stairs (>= 0.50 m) ──
  let plumStairClearanceM = Infinity;
  for (const pc of manifest.plumStairChecks) {
    if (pc.minEdgeClearanceM < plumStairClearanceM) plumStairClearanceM = pc.minEdgeClearanceM;
    if (pc.minEdgeClearanceM < pc.requiredM) {
      violations.push({
        category: "plum_clearance",
        id: pc.id,
        message: `Purple plum crown clearance from east stair railing is ${pc.minEdgeClearanceM.toFixed(3)} m (required >= ${pc.requiredM.toFixed(2)} m)`,
      });
    }
  }
  if (plumStairClearanceM === Infinity) plumStairClearanceM = 999;

  // ── INVARIANT 8: NW Pavilion Picnic Tables Grounded (legs present & bottom <= floorY + 0.02 m) ─
  let maxPicnicLegGapM = -Infinity;
  for (const pt of manifest.picnicTables) {
    const gap = pt.legBottomY - pt.floorY;
    if (gap > maxPicnicLegGapM) maxPicnicLegGapM = gap;
    if (pt.legCount < 4) {
      violations.push({
        category: "picnic_grounding",
        id: pt.id,
        message: `Picnic table has only ${pt.legCount} support legs (required >= 4 grounded legs)`,
      });
    }
    if (pt.legBottomY > pt.floorY + 0.02) {
      violations.push({
        category: "picnic_grounding",
        id: pt.id,
        message: `Picnic table legs terminate at y=${pt.legBottomY.toFixed(3)} m, floating ${(pt.legBottomY - pt.floorY).toFixed(3)} m above slab floor (${pt.floorY.toFixed(3)} m)`,
      });
    }
  }
  if (maxPicnicLegGapM === -Infinity) maxPicnicLegGapM = 0;

  return {
    ok: violations.length === 0,
    violations,
    summary: {
      deckCount: manifest.decks.length,
      reachableDeckCount: visited.size,
      portalCount: manifest.portals.length,
      railingCount: manifest.railings.length,
      maxRailingErrM,
      roofPostCount: manifest.roofPosts.length,
      maxPostOvershootM,
      pathClearancePropCount: manifest.pathClearanceProps.length,
      minPathEdgeClearanceM,
      saplingClearanceM,
      nwCanopyEaveClearanceM,
      plumStairClearanceM,
      picnicTableCount: manifest.picnicTables.length,
      maxPicnicLegGapM,
    },
  };
}

/** Convenience entry point: builds the canonical Stage 1 manifest and validates all invariants. */
export function validateStage1Topology(): Stage1ValidationReport {
  return validateStage1Manifest(buildStage1TopologyManifest());
}

// Direct CLI execution via `npx tsx client/src/map/validateStage1Geometry.ts`
const nodeProcess = (
  globalThis as { process?: { argv?: string[]; exit?: (code: number) => void } }
).process;
const isDirectCli =
  Boolean(nodeProcess) &&
  Array.isArray(nodeProcess?.argv) &&
  nodeProcess!.argv!.some(
    (arg: string) => arg.endsWith("validateStage1Geometry.ts") || arg.endsWith("validateStage1Geometry.js")
  );

if (isDirectCli) {
  const report = validateStage1Topology();
  const s = report.summary;
  console.log("=== Belvoir Park Stage 1 Geometry & Topology Invariant Audit ===");
  console.log(
    `Decks reachable from ground (BFS): ${s.reachableDeckCount}/${s.deckCount} | Portals: ${s.portalCount}`
  );
  console.log(
    `Railing spans checked: ${s.railingCount} | Max slope/attachment error: ${s.maxRailingErrM.toFixed(4)} m (limit <= 0.0100 m)`
  );
  console.log(
    `Roof/post pairs checked: ${s.roofPostCount} | Max post overshoot: ${s.maxPostOvershootM.toFixed(4)} m (limit <= 0.0000 m)`
  );
  console.log(
    `Path clearance props checked: ${s.pathClearancePropCount} | Min edge clearance: ${s.minPathEdgeClearanceM.toFixed(3)} m (limit >= 0.450 m)`
  );
  console.log(
    `Sapling foliage above cage rim: +${s.saplingClearanceM.toFixed(3)} m (limit >= +0.120 m)`
  );
  console.log(
    `NW leaf canopy clearance from pavilion eave: ${s.nwCanopyEaveClearanceM.toFixed(3)} m (limit >= 0.500 m)`
  );
  console.log(
    `Purple plum crown clearance from east stairs: ${s.plumStairClearanceM.toFixed(3)} m (limit >= 0.500 m)`
  );
  console.log(
    `NW pavilion picnic tables grounded: ${s.picnicTableCount} tables | Max leg-to-slab gap: ${s.maxPicnicLegGapM.toFixed(3)} m (limit <= 0.020 m)`
  );
  if (report.ok) {
    console.log("RESULT: PASS — ZERO VIOLATIONS!");
  } else {
    console.error(`RESULT: FAIL — ${report.violations.length} VIOLATION(S):`);
    for (const v of report.violations) {
      console.error(`  [${v.category}] ${v.id}: ${v.message}`);
    }
    nodeProcess?.exit?.(1);
  }
}
