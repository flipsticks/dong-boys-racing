/**
 * Pure Node-safe playground zone definitions, elevation model, landmarks,
 * shade sails, fences, and tree canopy layout cross-referenced pixel-by-pixel
 * against the **9.5 cm/px Nearmap orthophoto** (`2026-08-15`, `mpp = 0.095 m/px`),
 * `belvoir-park-osm.json`, and Wodonga Council Stage 1 & 2 specs.
 *
 * Coordinate convention: +X East, -Z North, +Y Up (meters before WORLD_SCALE).
 */

import {
  BOARDWALK_PATHS,
  CAR_PARK_AREAS,
  CELEBRATION_GARDEN_PATHS,
  FOCUS_POIS,
  LAGOON_WATER,
  PLAY_BOUNDS,
  SHELTER_AREAS,
  STAGE1_FENCES,
  STAGE1_PLAYGROUND_POLY,
  STAGE1_ROOFS,
  TOILET_BLOCK_AREA,
  WALKWAY_PATHS,
  distanceToPolygonEdge,
  distanceToPolyline,
  pointInPolygon,
  polygonCentroid,
  type Pt2,
} from "./osmData";
import type { PropId } from "./types";

export interface PlacedProp {
  propId: PropId;
  x: number;
  y?: number;
  z: number;
  rotY: number;
  scaleX?: number;
  scaleY?: number;
  scaleZ?: number;
  tintHex?: number;
  colliderRadius?: number;
  colliderTag?: "tree" | "boulder" | "pole" | "playground" | "prop";
}

export interface SoftfallPad {
  id: string;
  kind: "bark" | "rubber_teal" | "rubber_sand" | "garden_bed";
  points: Pt2[];
  colorHex: number;
  lift: number;
}

export interface FenceSegment {
  id: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  style: "stage1_rail" | "safety_low" | "timber_rail";
  height: number;
}

export interface BoardwalkSpec {
  id: string;
  points: Pt2[];
  width: number;
  deckY: number;
  rampLength: number;
}

/** Celebration Garden exact center derived from OSM concentric rings. */
export const CELEBRATION_GARDEN_CENTER: Pt2 = [18.6, -71.0];

/** Circular green lawn mound inside Stage 2 (framed by OSM paths way/1237163745/47/48). */
export const STAGE2_LAWN_MOUND = { x: -75.0, z: -8.5, rx: 10.5, rz: 13.0, height: 0.55 };

/** Raised sensory/slide terraced mound in NE Stage 1 inside dark-green canopy. */
export const STAGE1_SENSORY_MOUND = { x: 4.5, z: -21.0, rx: 10.5, rz: 9.5, height: 1.05 };

/** Wooden plank footbridge crossing the dry rocky creek bed between Stage 2 and Stage 1. */
export const WOODEN_CREEK_BRIDGE: BoardwalkSpec = {
  id: "wooden_creek_bridge",
  points: [
    [-43.0, 11.8],
    [-35.5, 13.6],
  ],
  width: 2.6,
  deckY: 0.45,
  rampLength: 1.8,
};

/** Dry rocky creek bed winding between Stage 2 and Stage 1 (Nearmap zone2_stage2_mid.jpg). */
export const DRY_CREEK_PATH: Pt2[] = [
  [-45, -36],
  [-40, -28],
  [-36, -18],
  [-35, -8],
  [-38, 2],
  [-39, 12.5],
  [-41, 20],
];

/** SE drainage swale polyline running NE to SW past the Huon St car park. */
export const SE_CREEK_SWALE: Pt2[] = [
  [82, -18],
  [58, 8],
  [36, 34],
  [12, 62],
  [-8, 92],
  [-24, 118],
];

function makeEllipsePoly(cx: number, cz: number, rx: number, rz: number, segs = 20): Pt2[] {
  const pts: Pt2[] = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * rx, cz + Math.sin(a) * rz]);
  }
  return pts;
}

function makeRoundedRectPoly(
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  r: number,
  segsPerCorner = 4
): Pt2[] {
  const pts: Pt2[] = [];
  const corners: Array<[number, number, number]> = [
    [x1 - r, z0 + r, -Math.PI / 2],
    [x1 - r, z1 - r, 0],
    [x0 + r, z1 - r, Math.PI / 2],
    [x0 + r, z0 + r, Math.PI],
  ];
  for (const [cx, cz, startA] of corners) {
    for (let i = 0; i <= segsPerCorner; i++) {
      const a = startA + (i / segsPerCorner) * (Math.PI / 2);
      pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
    }
  }
  return pts;
}

/**
 * Pixel-aligned softfall, bark, rubber, pebble creek bed, and garden pads
 * matched directly to the 9.5 cm/px Nearmap orthophoto.
 */
export const SOFTFALL_PADS: SoftfallPad[] = [
  // Stage 1 main playground softfall (real OSM footprint way/1046380124)
  {
    id: "stage1_main_sand",
    kind: "bark",
    points: STAGE1_PLAYGROUND_POLY.length >= 3 ? STAGE1_PLAYGROUND_POLY : makeEllipsePoly(-16, 15, 22, 34),
    colorHex: 0xd8c096,
    lift: 0.022,
  },
  // Note: stage1_sensory_base and dry_creek_pebble_bed are built as tessellated
  // terrain-conforming meshes inside buildMap.ts so they never float or slice!

  // Stage 2 NW Ninja Warrior rectangular bark pad (x: -100..-76, z: -44..-32)
  {
    id: "stage2_ninja_bark",
    kind: "bark",
    points: makeRoundedRectPoly(-100.0, -76.0, -44.0, -32.0, 3.0),
    colorHex: 0xd4b284,
    lift: 0.024,
  },
  // Ninja Warrior U-shaped dark charcoal wet-pour rubber track (Wodonga official photo!)
  {
    id: "stage2_ninja_u_north",
    kind: "rubber_sand",
    points: makeRoundedRectPoly(-98.2, -77.2, -42.4, -39.0, 0.9, 2),
    colorHex: 0x363b40,
    lift: 0.034,
  },
  {
    id: "stage2_ninja_u_south",
    kind: "rubber_sand",
    points: makeRoundedRectPoly(-94.2, -77.2, -37.6, -34.2, 0.9, 2),
    colorHex: 0x363b40,
    lift: 0.034,
  },
  {
    id: "stage2_ninja_u_turn",
    kind: "rubber_sand",
    points: makeRoundedRectPoly(-80.8, -76.6, -42.4, -34.2, 1.4, 3),
    colorHex: 0x363b40,
    lift: 0.034,
  },
  // Lime-green rubber ground accent pads at Quin steps exit, domes & lane 2
  {
    id: "stage2_ninja_lime_start",
    kind: "rubber_teal",
    points: makeRoundedRectPoly(-92.2, -89.2, -41.9, -39.5, 0.4, 2),
    colorHex: 0x7dc944,
    lift: 0.039,
  },
  {
    id: "stage2_ninja_lime_dome",
    kind: "rubber_teal",
    points: makeEllipsePoly(-79.2, -38.3, 1.9, 2.2, 12),
    colorHex: 0x7dc944,
    lift: 0.039,
  },
  {
    id: "stage2_ninja_lime_lane2",
    kind: "rubber_teal",
    points: makeEllipsePoly(-85.5, -35.9, 1.6, 1.2, 12),
    colorHex: 0x7dc944,
    lift: 0.039,
  },

  // Stage 2 West Teardrop Bark Pad (Monolith tower + tube slides + wheelchair carousel)
  {
    id: "stage2_west_teardrop_bark",
    kind: "bark",
    points: makeEllipsePoly(-92.0, -12.0, 10.8, 9.8, 20),
    colorHex: 0xd5b68b,
    lift: 0.065,
  },
  // Bright green & dark charcoal base rubber pad under Monolith tower (-91.5, -12.5)
  {
    id: "stage2_monolith_base_green",
    kind: "rubber_teal",
    points: makeEllipsePoly(-91.5, -12.5, 4.4, 3.8, 16),
    colorHex: 0x4ea356,
    lift: 0.085,
  },
  {
    id: "stage2_monolith_base_charcoal",
    kind: "rubber_sand",
    points: makeEllipsePoly(-90.4, -11.6, 2.8, 2.4, 14),
    colorHex: 0x363b40,
    lift: 0.092,
  },
  // Two-tone swirling bright green & dark forest-green rubber kidney pad for Wheelchair Carousel (-87.0, -15.0)
  {
    id: "stage2_carousel_rubber_outer",
    kind: "rubber_teal",
    points: makeEllipsePoly(-87.0, -15.0, 3.8, 4.2, 16),
    colorHex: 0x54a85a,
    lift: 0.086,
  },
  {
    id: "stage2_carousel_rubber_inner",
    kind: "rubber_teal",
    points: makeEllipsePoly(-86.5, -14.2, 2.5, 2.5, 14),
    colorHex: 0x2f6942,
    lift: 0.095,
  },
  // Dark charcoal rubber landing pads under NW & SE Monolith enclosed tube slides
  {
    id: "stage2_tube_landing_rubber",
    kind: "rubber_sand",
    points: makeEllipsePoly(-97.5, -16.0, 3.0, 2.5, 14),
    colorHex: 0x363b40,
    lift: 0.088,
  },
  {
    id: "stage2_twisted_landing_rubber",
    kind: "rubber_sand",
    points: makeEllipsePoly(-88.2, -9.8, 2.4, 2.2, 14),
    colorHex: 0x363b40,
    lift: 0.090,
  },

  // Stage 2 Spider-Web Dome bark pocket (-72.0, +6.0) east of accessible BBQ shelter
  {
    id: "stage2_spider_bark",
    kind: "bark",
    points: makeEllipsePoly(-72.0, 5.5, 6.2, 5.8, 16),
    colorHex: 0xd5b68b,
    lift: 0.024,
  },
  // Stage 2 Spinny Dish / Snake Swing pocket (-59.5, +1.5)
  {
    id: "stage2_spinny_bark",
    kind: "bark",
    points: makeEllipsePoly(-59.5, 1.5, 4.8, 4.8, 14),
    colorHex: 0xd4b284,
    lift: 0.024,
  },
  {
    id: "stage2_spinny_green_rubber",
    kind: "rubber_teal",
    points: makeEllipsePoly(-59.5, 1.5, 3.2, 3.2, 16),
    colorHex: 0x55a866,
    lift: 0.036,
  },

  // Stage 2 Twin Flying Fox corridor bark, launch hillock pads & green/charcoal landing pads
  {
    id: "stage2_ff_bark",
    kind: "bark",
    points: makeRoundedRectPoly(-67.0, -44.0, -39.5, -9.0, 6.0),
    colorHex: 0xd3b082,
    lift: 0.022,
  },
  {
    id: "stage2_ff_launch_a",
    kind: "rubber_sand",
    points: makeEllipsePoly(-63.5, -36.5, 2.5, 2.6, 12),
    colorHex: 0x363b40,
    lift: 0.034,
  },
  {
    id: "stage2_ff_launch_b",
    kind: "rubber_sand",
    points: makeEllipsePoly(-53.5, -36.5, 2.5, 2.6, 12),
    colorHex: 0x363b40,
    lift: 0.034,
  },
  {
    id: "stage2_ff_landing_a",
    kind: "rubber_teal",
    points: makeEllipsePoly(-56.5, -11.5, 2.8, 2.8, 12),
    colorHex: 0x54a85a,
    lift: 0.035,
  },
  {
    id: "stage2_ff_landing_b",
    kind: "rubber_teal",
    points: makeEllipsePoly(-47.5, -12.5, 2.8, 2.8, 12),
    colorHex: 0x54a85a,
    lift: 0.035,
  },

  // South Open Playground exact teardrop bark pad (lifted above stage1_main_sand to prevent Z-fighting!)
  {
    id: "south_open_bark",
    kind: "bark",
    points: makeRoundedRectPoly(-40.5, -16.5, 19.0, 62.5, 10.5),
    colorHex: 0xd6b88d,
    lift: 0.028,
  },
  // South blue square rubber frame pad (-29.5, +57.0)
  {
    id: "south_blue_square_pad",
    kind: "rubber_teal",
    points: makeRoundedRectPoly(-33.5, -25.5, 53.5, 60.5, 1.0, 2),
    colorHex: 0x458e9e,
    lift: 0.036,
  },

  // Celebration Garden central floral ring bed
  {
    id: "celebration_garden_bed",
    kind: "garden_bed",
    points: makeEllipsePoly(CELEBRATION_GARDEN_CENTER[0], CELEBRATION_GARDEN_CENTER[1], 5.6, 5.6, 20),
    colorHex: 0x9b8265,
    lift: 0.03,
  },
  {
    id: "celebration_garden_center_grass",
    kind: "garden_bed",
    points: makeEllipsePoly(CELEBRATION_GARDEN_CENTER[0], CELEBRATION_GARDEN_CENTER[1], 2.2, 2.2, 14),
    colorHex: 0xb3cb75,
    lift: 0.045,
  },
];

/** Elevated timber boardwalks from exact OSM lines + wooden creek footbridge. */
export const BOARDWALKS: BoardwalkSpec[] = [
  ...BOARDWALK_PATHS.filter((p) => p.id !== "way/1082448475" && p.id !== "way/1559432850").map((p) => {
    if (p.id === "way/1082448472") {
      return { id: p.id, points: p.points, width: 2.6, deckY: 1.45, rampLength: 7.0 };
    }
    if (p.id === "way/1559432849") {
      return { id: p.id, points: p.points, width: 2.0, deckY: 1.48, rampLength: 0 };
    }
    if (p.id === "way/1559432842") {
      return { id: p.id, points: p.points, width: 2.5, deckY: 0.08, rampLength: 4.0 };
    }
    return { id: p.id, points: p.points, width: 2.1, deckY: 0.35, rampLength: 4.0 };
  }),
  WOODEN_CREEK_BRIDGE,
];

/** Compute walkway ribbon width (meters) by OSM highway type. */
export function getWalkwayBaseWidth(highway: string): number {
  if (highway === "cycleway") return 3.4;
  return 2.4;
}

/** Deterministic PRNG for repeatable canopy & dressing placement. */
function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Distance from point to Belvoir Lagoon outer polygon (negative inside water). */
export function signedDistanceToLagoon(x: number, z: number): number {
  const outer = LAGOON_WATER.outer;
  if (outer.length < 3) return 999;
  const inOuter = pointInPolygon(x, z, outer);
  let inIsland = false;
  if (inOuter) {
    for (const island of LAGOON_WATER.inners) {
      if (pointInPolygon(x, z, island)) {
        inIsland = true;
        break;
      }
    }
  }
  const edgeDist = distanceToPolygonEdge(x, z, outer);
  if (inOuter && !inIsland) return -edgeDist;
  if (inIsland) {
    let minIslandEdge = Infinity;
    for (const island of LAGOON_WATER.inners) {
      const d = distanceToPolygonEdge(x, z, island);
      if (d < minIslandEdge) minIslandEdge = d;
    }
    return minIslandEdge;
  }
  return edgeDist;
}

export function isInLagoonWater(x: number, z: number): boolean {
  if (!pointInPolygon(x, z, LAGOON_WATER.outer)) return false;
  for (const island of LAGOON_WATER.inners) {
    if (pointInPolygon(x, z, island)) return false;
  }
  return true;
}

/** Faithful terrain height function (in real meters before WORLD_SCALE). */
export function sampleBaseTerrainHeight(x: number, z: number): number {
  let h = 0;

  const waterDist = signedDistanceToLagoon(x, z);
  if (waterDist < 0) {
    const t = Math.min(1, -waterDist / 4.5);
    return -0.42 - 0.58 * t;
  }
  if (waterDist < 4.8) {
    if (pointInPolygon(x, z, LAGOON_WATER.outer)) {
      const t = Math.min(1, waterDist / 3.8);
      return -0.40 + 0.70 * (t * t * (3 - 2 * t));
    }
    const t = waterDist / 4.8;
    const smooth = t * t * (3 - 2 * t);
    return -0.40 * (1 - smooth);
  }
  if (pointInPolygon(x, z, LAGOON_WATER.outer)) {
    return 0.30;
  }

  // Stage 2 circular green lawn mound
  {
    const dx = (x - STAGE2_LAWN_MOUND.x) / STAGE2_LAWN_MOUND.rx;
    const dz = (z - STAGE2_LAWN_MOUND.z) / STAGE2_LAWN_MOUND.rz;
    const r2 = dx * dx + dz * dz;
    if (r2 < 1.0) {
      const t = 1 - r2;
      h += STAGE2_LAWN_MOUND.height * t * t;
    }
  }

  // Stage 1 NE curved terraced sensory/slide mound
  {
    const dx = (x - STAGE1_SENSORY_MOUND.x) / STAGE1_SENSORY_MOUND.rx;
    const dz = (z - STAGE1_SENSORY_MOUND.z) / STAGE1_SENSORY_MOUND.rz;
    const r2 = dx * dx + dz * dz;
    if (r2 < 1.0) {
      const t = 1 - r2;
      h += STAGE1_SENSORY_MOUND.height * Math.pow(t, 1.35);
    }
  }

  // Dry rocky creek depression between Stage 2 and Stage 1 (pronounced channel under wooden footbridge!)
  const creekDist = distanceToPolyline(x, z, DRY_CREEK_PATH);
  if (creekDist < 6.5) {
    const t = 1 - creekDist / 6.5;
    h -= 0.48 * t * t;
  }

  // Shallow SE drainage swale (keep pads level around Toilet Block & Huon BBQ shelter)
  const swaleDist = distanceToPolyline(x, z, SE_CREEK_SWALE);
  const nearToilet = Math.hypot(x - 59.86, z - 10.0) < 6.5;
  const nearHuonBbq = Math.hypot(x - 73.9, z - -11.5) < 6.5;
  if (swaleDist < 7.0 && !nearToilet && !nearHuonBbq) {
    const t = 1 - swaleDist / 7.0;
    h -= 0.42 * t * t;
  }

  // Very subtle outer park roll outside the core playground
  const distFromCenter = Math.hypot(x + 25, z - 5);
  if (distFromCenter > 115 && z > -40) {
    const edgeT = Math.min(1, (distFromCenter - 115) / 70);
    const wave =
      Math.sin(x * 0.032) * 0.6 + Math.cos(z * 0.028) * 0.6 + Math.sin((x + z) * 0.019) * 0.45;
    h += edgeT * edgeT * (1.2 + Math.max(0, wave));
  }

  // Gently flatten Stage 2 west teardrop (Monolith & Carousel around -92, -12) so zero green terrain triangles poke through
  const monolithDist = Math.hypot(x + 92, z + 12);
  if (monolithDist < 14.0) {
    if (monolithDist <= 11.2) {
      h = 0;
    } else {
      const t = (monolithDist - 11.2) / 2.8;
      h *= t * t * (3 - 2 * t);
    }
  }

  for (const cp of CAR_PARK_AREAS) {
    if (pointInPolygon(x, z, cp.points)) return 0;
  }

  return h;
}

/** Check distance to elevated boardwalk or wooden creek bridge and return deck elevation. */
export function sampleBoardwalkElevation(x: number, z: number): { onBoardwalk: boolean; y: number } {
  let bestY = -Infinity;
  let on = false;

  for (const bw of BOARDWALKS) {
    const halfW = bw.width * 0.58;
    const pts = bw.points;
    let totalLen = 0;
    const segLens: number[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
      segLens.push(l);
      totalLen += l;
    }
    if (totalLen < 0.5) continue;

    let accum = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const lenSq = dx * dx + dz * dz;
      const t = lenSq < 1e-8 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lenSq));
      const cx = ax + dx * t;
      const cz = az + dz * t;
      const dist = Math.hypot(x - cx, z - cz);
      if (dist <= halfW) {
        const s = accum + segLens[i] * t;
        const ramp = Math.min(bw.rampLength, totalLen * 0.25);
        let factor = 1;
        if (ramp > 0 && totalLen > 6 && s < ramp) factor = s / ramp;
        else if (ramp > 0 && totalLen > 6 && totalLen - s < ramp) factor = (totalLen - s) / ramp;
        const baseG = sampleBaseTerrainHeight(cx, cz);
        const deckY = baseG + 0.045 + (bw.deckY - 0.045) * factor;
        if (deckY > bestY) {
          bestY = deckY;
          on = true;
        }
      }
      accum += segLens[i];
    }
  }

  return { onBoardwalk: on, y: bestY };
}

/** Generate faithful internal & perimeter fences with realistic open driving gates. */
export function buildFenceSegments(): FenceSegment[] {
  const segs: FenceSegment[] = [];
  let idx = 0;

  // 1. Clean Stage 1 outer perimeter fence ONLY (way/1082448471) — skip raw OSM interior fragments
  //    that cut through the blue splash pad, toddler fort, or NW shelter roof!
  for (const fence of STAGE1_FENCES) {
    if (fence.id !== "way/1082448471") continue;
    const pts = fence.points;
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, z1] = pts[i];
      const [x2, z2] = pts[i + 1];
      const mx = (x1 + x2) * 0.5;
      const mz = (z1 + z2) * 0.5;

      // Skip segments overlapping boardwalks, forts, blue splash pad, or open walkway gates
      let skip = false;
      for (const bw of BOARDWALKS) {
        if (distanceToPolyline(mx, mz, bw.points) < 2.2) {
          skip = true;
          break;
        }
      }
      for (const roof of STAGE1_ROOFS) {
        if (pointInPolygon(mx, mz, roof.points) || distanceToPolygonEdge(mx, mz, roof.points) < 1.2) {
          skip = true;
          break;
        }
      }
      // Skip Stage 1 inner curved chain-link fence (rendered with alpha-cutout black wire mesh in playgroundStructures.ts)
      if (mx >= -19.0 && mx <= 13.5 && mz >= -7.0 && mz <= 11.0) skip = true;
      if (Math.hypot(mx - -21.5, mz - 4.0) < 5.0) skip = true; // boardwalk elbow clearance
      if (Math.hypot(mx - -6.5, mz - 11.2) < 3.6) skip = true; // toddler fort
      if (Math.hypot(mx - -2.0, mz - 15.0) < 5.2) skip = true; // south gate
      if (Math.hypot(mx - -26.0, mz - 12.0) < 5.2) skip = true; // SW gate
      if (Math.hypot(mx - 10.0, mz - -4.0) < 4.8) skip = true; // east gate
      if (Math.hypot(mx - -16.0, mz - -22.5) < 4.8) skip = true; // NW gate
      if (skip) continue;

      segs.push({
        id: `fence_${fence.id}_${idx++}`,
        x1,
        z1,
        x2,
        z2,
        style: "stage1_rail",
        height: 1.05,
      });
    }
  }

  // 2. Stage 2 north lakeside low see-through safety fence — with 2 wide 4.5m open pedestrian entry gates
  //    so RC cars can veer right off the Start/Finish straight into Ninja Warrior / Monolith / Flying Fox!
  const safetySpans: Array<[Pt2, Pt2]> = [
    [[-99.0, -45.4], [-90.5, -44.9]], // West of Ninja Warrior gate
    [[-85.5, -44.6], [-78.0, -44.2]], // East of Ninja Warrior gate
    [[-78.0, -44.2], [-58.0, -42.4]], // Center lakeside rail
    [[-58.0, -42.4], [-54.5, -42.2]], // West of Flying Fox / Stage 2 gate
    [[-49.5, -42.0], [-38.0, -41.4]], // East of Flying Fox / Stage 2 gate
  ];
  for (const [a, b] of safetySpans) {
    segs.push({
      id: `fence_safety_${idx++}`,
      x1: a[0],
      z1: a[1],
      x2: b[0],
      z2: b[1],
      style: "safety_low",
      height: 0.9,
    });
  }

  return segs;
}

/** True if point sits on a walkway, car park, boardwalk, or hero equipment clearance. */
function isClearForTree(x: number, z: number, extraPad = 0): boolean {
  if (isInLagoonWater(x, z)) return false;
  if (signedDistanceToLagoon(x, z) < 2.2) return false;

  for (const cp of CAR_PARK_AREAS) {
    if (pointInPolygon(x, z, cp.points) || distanceToPolygonEdge(x, z, cp.points) < 2.2 + extraPad) {
      return false;
    }
  }
  for (const p of WALKWAY_PATHS) {
    if (distanceToPolyline(x, z, p.points) < getWalkwayBaseWidth(p.highway) * 0.65 + 2.0 + extraPad) {
      return false;
    }
  }
  for (const bw of BOARDWALKS) {
    if (distanceToPolyline(x, z, bw.points) < bw.width * 0.7 + 2.8 + extraPad) {
      return false;
    }
  }
  if (Math.hypot(x - CELEBRATION_GARDEN_CENTER[0], z - CELEBRATION_GARDEN_CENTER[1]) < 9.0 + extraPad) {
    return false;
  }
  for (const s of [...SHELTER_AREAS, ...STAGE1_ROOFS]) {
    if (pointInPolygon(x, z, s.points) || distanceToPolygonEdge(x, z, s.points) < 2.8) {
      return false;
    }
  }
  if (TOILET_BLOCK_AREA) {
    if (
      pointInPolygon(x, z, TOILET_BLOCK_AREA.points) ||
      distanceToPolygonEdge(x, z, TOILET_BLOCK_AREA.points) < 3.0
    ) {
      return false;
    }
  }

  // Keep every Nearmap-verified hero play zone & ALL of Stage 1 playground interior clear of trees!
  if (STAGE1_PLAYGROUND_POLY.length >= 3 && pointInPolygon(x, z, STAGE1_PLAYGROUND_POLY)) return false;
  if (x > -33.5 && x < 12 && z > -26 && z < 24) return false; // Stage 1 forts, boardwalks, sails, canopies & plaza
  if (Math.hypot(x - -6.8, z - 19.2) < 5.0) return false; // Mosaic plaza & south gate
  if (Math.hypot(x - -12.5, z - 31.0) < 5.2) return false; // SE white triangular shade sail
  if (Math.hypot((x - STAGE2_LAWN_MOUND.x) / 9.5, (z - STAGE2_LAWN_MOUND.z) / 11.5) < 1.0) return false;
  if (x > -104 && x < -75 && z > -46 && z < -31) return false; // Ninja course
  if (x > -115 && x < -98 && z > -46 && z < -31) return false; // Outdoor gym
  if (x > -104 && x < -80 && z > -22 && z < 0) return false; // Monolith tower + carousel + tube slide
  if (x > -92 && x < -78 && z > 1 && z < 14) return false; // Accessible BBQ shelter
  if (x > -78 && x < -66 && z > 0 && z < 12) return false; // Spider-web dome
  if (x > -69 && x < -44 && z > -41 && z < -4.5) return false; // Twin flying foxes
  if (x > -64 && x < -54 && z > -3 && z < 7) return false; // Spinny dish & snake swing
  if (x > -50 && x < -37 && z > 28 && z < 41) return false; // Liberty Swing compound
  if (x > -42 && x < -17 && z > 18 && z < 63) return false; // South Open Playground

  return true;
}

/** Build the complete deterministic prop placement list matching the Nearmap orthophoto + OSM POIs. */
export function buildPlacedProps(): PlacedProp[] {
  const rng = mulberry32(20261228);
  const props: PlacedProp[] = [];

  // ── 1. Stage 2 Hero Colliders (meshes built in playgroundStructures.ts!) ──
  // Invisible/lightweight logical colliders via tiny marker? Better: build colliders
  // in trackData.ts from HERO_COLLIDERS so there are zero duplicate meshes!

  // Reusable Stage 2 props at exact Nearmap positions
  props.push(
    // Wheelchair Carousel on two-tone green/mint kidney rubber pad (-87.0, -15.0)
    { propId: "carousel_wheelchair", x: -87.0, z: -15.0, rotY: 0.25, colliderRadius: 1.9, colliderTag: "playground" },
    // Stage 2 Outdoor Gym (NW under bright lime/green quad shade sail!)
    { propId: "outdoor_gym_station", x: -110.5, z: -40.5, rotY: 0.15, colliderRadius: 0.85, colliderTag: "playground" },
    { propId: "outdoor_gym_station", x: -106.5, z: -41.0, rotY: -0.2, colliderRadius: 0.85, colliderTag: "playground" },
    { propId: "outdoor_gym_station", x: -102.5, z: -38.5, rotY: 0.4, colliderRadius: 0.85, colliderTag: "playground" },
    {
      propId: "shade_sail_quad",
      x: -106.5,
      z: -39.5,
      rotY: 0.22,
      scaleX: 1.45,
      scaleY: 1.0,
      scaleZ: 1.25,
      tintHex: 0x76c456,
    },
    // Stage 2 Slate-Grey Wheelchair-Accessible BBQ Shelter (-85.0, +7.0)
    {
      propId: "bbq_shelter",
      x: -85.0,
      z: 7.0,
      rotY: -0.28,
      scaleX: 1.5,
      scaleY: 1.08,
      scaleZ: 1.2,
      colliderRadius: 2.3,
      colliderTag: "prop",
    },
    { propId: "picnic_table", x: -83.5, z: 6.8, rotY: -0.28 },
    { propId: "picnic_table", x: -86.8, z: 7.6, rotY: -0.28 },
    { propId: "drinking_fountain", x: -80.2, z: 4.5, rotY: 0, colliderRadius: 0.35, colliderTag: "pole" },
    // 3m Climbing Boulder beside dry rocky creek (-38.5, -26.5)
    {
      propId: "climbing_boulder",
      x: -38.5,
      z: -26.5,
      rotY: 0.9,
      scaleX: 0.95,
      scaleY: 0.95,
      scaleZ: 0.9,
      colliderRadius: 2.0,
      colliderTag: "boulder",
    }
  );

  // ── 2. Stage 1 Reusable Equipment (hero forts/boardwalks/sails/leaves in playgroundStructures.ts) ──
  props.push(
    { propId: "boat_play_structure", x: -1.2, z: -10.8, rotY: 0.45, colliderRadius: 1.6, colliderTag: "playground" },
    { propId: "swing_set", x: -24.5, z: 14.5, rotY: 0.15, colliderRadius: 1.1, colliderTag: "playground" },
    // South-central picnic shelter (OSM way/1559432854)
    { propId: "small_gazebo", x: -9.8, z: 23.5, rotY: -0.32, scaleX: 1.1, scaleZ: 1.1, colliderRadius: 1.3, colliderTag: "prop" }
  );

  // ── 3. South Open Playground Exact Equipment (zone4_south_play.jpg) ──────
  props.push(
    // Tilted spinning donut / ring spinner (-32.5, +38.5)
    { propId: "spinner_donut", x: -32.5, z: 38.5, rotY: 0.4, colliderRadius: 1.1, colliderTag: "playground" },
    // Multi-rider seesaw spinner (-30.0, +48.5)
    { propId: "seesaw_spinner", x: -30.0, z: 48.5, rotY: 0.85, colliderRadius: 1.2, colliderTag: "playground" },
    // Basket swing centered on blue square rubber pad (-29.5, +57.0); swing bay on west bark
    { propId: "swing_set", x: -35.2, z: 48.5, rotY: 0.42, colliderRadius: 1.1, colliderTag: "playground" },
    { propId: "basket_swing", x: -29.5, z: 57.0, rotY: 0.0, colliderRadius: 1.2, colliderTag: "playground" },
    // White triangular shade sail near south-east walkway (-12.5, +31.0) with centered picnic table underneath!
    { propId: "shade_sail_tri", x: -12.5, z: 31.0, rotY: 1.2, scaleX: 1.15, scaleZ: 1.15, tintHex: 0xf2f0e8 },
    { propId: "picnic_table", x: -12.5, z: 31.0, rotY: 1.2, colliderRadius: 0.8, colliderTag: "prop" },
    // 4 small sage-green square picnic gazebos scattered in SE lawn (moderate outer detail)
    { propId: "small_gazebo", x: -19.5, z: 59.5, rotY: 0.25, colliderRadius: 1.1, colliderTag: "prop" },
    { propId: "small_gazebo", x: -6.5, z: 57.5, rotY: -0.2, colliderRadius: 1.1, colliderTag: "prop" },
    { propId: "small_gazebo", x: 1.5, z: 45.5, rotY: 0.45, colliderRadius: 1.1, colliderTag: "prop" },
    { propId: "small_gazebo", x: 11.0, z: 36.5, rotY: -0.35, colliderRadius: 1.1, colliderTag: "prop" }
  );

  // ── 4. Moderate Outer Park Framing (shelters, oven, toilets, bike racks, sails) ──
  props.push(
    // White square shade umbrella NW of Huon St car park (May 2026 Street View & Nearmap!)
    { propId: "shade_sail_quad", x: 28.5, z: -48.5, rotY: 0.4, scaleX: 0.95, scaleZ: 0.95, tintHex: 0xf4f2ea },
    { propId: "shade_sail_quad", x: -95.3, z: 36.6, rotY: -0.18, scaleX: 1.15, scaleZ: 1.15, tintHex: 0x4ea858 },
    { propId: "shade_sail_quad", x: -108.5, z: 86.5, rotY: 0.12, scaleX: 1.15, scaleZ: 1.15, tintHex: 0x4ea858 },
    { propId: "shade_sail_quad", x: 30.0, z: 16.5, rotY: 0.35, scaleX: 1.15, scaleZ: 0.95, tintHex: 0xeeeae0 },
    { propId: "shade_sail_quad", x: 47.0, z: 22.0, rotY: -0.2, scaleX: 1.0, scaleZ: 0.9, tintHex: 0xeeeae0 },
    { propId: "bbq_shelter", x: 73.9, z: -11.5, rotY: 0.9, scaleX: 1.35, scaleY: 1.05, scaleZ: 1.15, colliderRadius: 2.2, colliderTag: "prop" },
    { propId: "woodfired_oven", x: 64.5, z: -14.2, rotY: -0.8, colliderRadius: 1.6, colliderTag: "prop" }
  );
  // 6 stainless inverted-U bike racks along Huon St car park western apex (May 2026 Street View!)
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    props.push({
      propId: "bike_rack",
      x: 42.5 + t * 3.5,
      z: -33.0 - t * 2.0,
      rotY: 0.72,
      colliderRadius: 0.35,
      colliderTag: "pole",
    });
  }
  if (TOILET_BLOCK_AREA) {
    const [tx, tz] = polygonCentroid(TOILET_BLOCK_AREA.points);
    props.push({ propId: "toilet_block", x: tx, z: tz, rotY: 0.68, colliderRadius: 0 });
  }

  // ── 5. Dry Rocky Creek Boulders & Planted Bank Shrubs ──
  for (let i = 0; i < 38; i++) {
    const t = i / 37;
    const segIdx = Math.min(DRY_CREEK_PATH.length - 2, Math.floor(t * (DRY_CREEK_PATH.length - 1)));
    const u = t * (DRY_CREEK_PATH.length - 1) - segIdx;
    const bx = DRY_CREEK_PATH[segIdx][0] + (DRY_CREEK_PATH[segIdx + 1][0] - DRY_CREEK_PATH[segIdx][0]) * u;
    const bz = DRY_CREEK_PATH[segIdx][1] + (DRY_CREEK_PATH[segIdx + 1][1] - DRY_CREEK_PATH[segIdx][1]) * u;
    const offX = (rng() - 0.5) * 9.5;
    const offZ = (rng() - 0.5) * 4.5;
    const rx = bx + offX;
    const rz = bz + offZ;
    // Keep wooden creek bridge deck completely clear!
    if (Math.hypot(rx - -39.2, rz - 12.7) < 4.5) continue;
    const s = 0.65 + rng() * 0.95;
    props.push({
      propId: "creek_boulder",
      x: rx,
      z: rz,
      rotY: rng() * Math.PI * 2,
      scaleX: s,
      scaleY: 0.75 + rng() * 0.55,
      scaleZ: s * (0.85 + rng() * 0.35),
      colliderRadius: s > 1.25 ? 0.65 * s : 0,
      colliderTag: "boulder",
    });
  }
  // 12 low dark-green shrubs dotted along dry creek banks (matching Nearmap!)
  for (let i = 0; i < 12; i++) {
    const t = (i + 0.35) / 12;
    const segIdx = Math.min(DRY_CREEK_PATH.length - 2, Math.floor(t * (DRY_CREEK_PATH.length - 1)));
    const u = t * (DRY_CREEK_PATH.length - 1) - segIdx;
    const bx = DRY_CREEK_PATH[segIdx][0] + (DRY_CREEK_PATH[segIdx + 1][0] - DRY_CREEK_PATH[segIdx][0]) * u;
    const bz = DRY_CREEK_PATH[segIdx][1] + (DRY_CREEK_PATH[segIdx + 1][1] - DRY_CREEK_PATH[segIdx][1]) * u;
    const side = i % 2 === 0 ? -1 : 1;
    const sx = bx + side * (2.6 + rng() * 2.2);
    const sz = bz + (rng() - 0.5) * 2.0;
    if (Math.hypot(sx - -39.2, sz - 12.7) < 4.6) continue;
    const s = 0.68 + rng() * 0.42;
    props.push({ propId: "bush_cluster", x: sx, z: sz, rotY: rng() * Math.PI * 2, scaleX: s, scaleY: s * 0.85, scaleZ: s });
  }

  // ── 6. Real OSM POIs (benches, picnic tables, fountains, bins, bike racks, trees) ──
  const occupiedTrees: Array<[number, number, number]> = [];
  for (const poi of FOCUS_POIS) {
    if (poi.kind === "tree") {
      if (!isClearForTree(poi.x, poi.z, 0.5)) continue;
      const roll = rng();
      const propId: PropId = roll < 0.45 ? "gum_tree" : roll < 0.85 ? "deciduous_tree" : "pine_tree";
      const s = 0.88 + rng() * 0.48;
      props.push({
        propId,
        x: poi.x,
        z: poi.z,
        rotY: rng() * Math.PI * 2,
        scaleX: s,
        scaleY: s * (0.9 + rng() * 0.25),
        scaleZ: s,
        colliderRadius: 0.55 * s,
        colliderTag: "tree",
      });
      occupiedTrees.push([poi.x, poi.z, 4.5]);
    } else if (poi.kind === "bench") {
      // Keep the north lakeside racing straight wide & clear by tucking this bench closer to the lagoon bank
      const bz = Math.hypot(poi.x - -73.23, poi.z - -49.26) < 2.5 ? -53.2 : poi.z;
      props.push({ propId: "park_bench", x: poi.x, z: bz, rotY: rng() * Math.PI, colliderRadius: 0.45, colliderTag: "prop" });
    } else if (poi.kind === "picnic_table") {
      // Skip any OSM picnic table colliding with the SE white shade sail posts!
      if (Math.hypot(poi.x - -12.5, poi.z - 31.0) < 4.5) continue;
      props.push({ propId: "picnic_table", x: poi.x, z: poi.z, rotY: rng() * Math.PI, colliderRadius: 0.8, colliderTag: "prop" });
    } else if (poi.kind === "drinking_water") {
      props.push({ propId: "drinking_fountain", x: poi.x, z: poi.z, rotY: 0, colliderRadius: 0.35, colliderTag: "pole" });
    } else if (poi.kind === "waste_basket") {
      props.push({ propId: "waste_basket", x: poi.x, z: poi.z, rotY: 0, colliderRadius: 0.32, colliderTag: "pole" });
    } else if (poi.kind === "bicycle_parking") {
      props.push({ propId: "bike_rack", x: poi.x, z: poi.z, rotY: 0.4, colliderRadius: 0.65, colliderTag: "prop" });
    }
  }

  // ── 7. Tree Groves (rich around playground, intentionally lighter in outer ring) ──
  const tryAddTree = (x: number, z: number, minSpacing: number, prefer: PropId | "mix", scaleMul = 1.0) => {
    if (!isClearForTree(x, z)) return;
    for (const [tx, tz, minD] of occupiedTrees) {
      if (Math.hypot(x - tx, z - tz) < Math.max(minSpacing, minD * 0.72)) return;
    }
    const r = rng();
    const propId: PropId =
      prefer === "mix"
        ? r < 0.48
          ? "gum_tree"
          : r < 0.86
            ? "deciduous_tree"
            : "pine_tree"
        : prefer;
    const s = (0.85 + rng() * 0.55) * scaleMul;
    props.push({
      propId,
      x,
      z,
      rotY: rng() * Math.PI * 2,
      scaleX: s,
      scaleY: s * (0.88 + rng() * 0.26),
      scaleZ: s,
      colliderRadius: 0.55 * s,
      colliderTag: "tree",
    });
    occupiedTrees.push([x, z, minSpacing]);
  };

  // NE sensory mound grove
  for (let i = 0; i < 30; i++) {
    const a = rng() * Math.PI * 2;
    const rad = 6.5 + rng() * 14.0;
    tryAddTree(
      STAGE1_SENSORY_MOUND.x + Math.cos(a) * rad * 1.15,
      STAGE1_SENSORY_MOUND.z + Math.sin(a) * rad * 0.9,
      4.5,
      rng() < 0.7 ? "deciduous_tree" : "gum_tree",
      1.1
    );
  }
  // West path shade avenue
  const westRowPoints: Pt2[] = [
    [-112, -2], [-108, 12], [-105, 25], [-104, 42], [-109, 55], [-112, 68], [-113, 82],
    [-97, 16], [-94, 48], [-97, 68], [-100, 88],
  ];
  for (const [wx, wz] of westRowPoints) {
    tryAddTree(wx + (rng() - 0.5) * 2.0, wz + (rng() - 0.5) * 2.0, 5.5, "deciduous_tree", 1.0);
  }
  // Lagoon bank gums (lighter moderate framing)
  for (let x = -140; x <= 90; x += 12.0) {
    for (let z = -100; z <= -45; z += 5.5) {
      const wd = signedDistanceToLagoon(x, z);
      if (wd >= 2.8 && wd <= 11.0 && rng() < 0.5) {
        tryAddTree(x + (rng() - 0.5) * 4.5, z + (rng() - 0.5) * 3.0, 6.8, "gum_tree", 1.15);
      }
    }
  }
  // SE creek corridor (moderate framing)
  for (let i = 0; i < 42; i++) {
    const t = rng();
    const segIdx = Math.min(SE_CREEK_SWALE.length - 2, Math.floor(t * (SE_CREEK_SWALE.length - 1)));
    const localT = t * (SE_CREEK_SWALE.length - 1) - segIdx;
    const bx = SE_CREEK_SWALE[segIdx][0] + (SE_CREEK_SWALE[segIdx + 1][0] - SE_CREEK_SWALE[segIdx][0]) * localT;
    const bz = SE_CREEK_SWALE[segIdx][1] + (SE_CREEK_SWALE[segIdx + 1][1] - SE_CREEK_SWALE[segIdx][1]) * localT;
    tryAddTree(bx + (rng() - 0.5) * 16.0, bz + (rng() - 0.5) * 16.0, 6.0, "mix", 1.1);
  }
  // Light outer horizon framing trees
  for (let i = 0; i < 55; i++) {
    const x = -170 + rng() * 320;
    const z = -135 + rng() * 290;
    const insidePlay =
      x > PLAY_BOUNDS.minX + 18 &&
      x < PLAY_BOUNDS.maxX - 18 &&
      z > PLAY_BOUNDS.minZ + 18 &&
      z < PLAY_BOUNDS.maxZ - 20;
    if (insidePlay) continue;
    tryAddTree(x, z, 11.0, "mix", 1.2);
  }
  // 5 scenic trees on the eastern lagoon island
  if (LAGOON_WATER.inners[0]) {
    for (const [ix, iz] of [[-14, -118], [-8, -126], [-2, -116], [-18, -124], [3, -122]] as Pt2[]) {
      props.push({
        propId: rng() < 0.6 ? "gum_tree" : "pine_tree",
        x: ix,
        z: iz,
        rotY: rng() * Math.PI * 2,
        scaleX: 1.2,
        scaleY: 1.25,
        scaleZ: 1.2,
      });
    }
  }

  // ── 8. Playground Craft Details (logs, stumps, bushes, flowers, tufts) ────
  for (const [lx, lz, rot] of [
    [-73, -17, 0.5],
    [-46, 22, -0.4],
    [-25, 22, 0.9],
    [-55, 16, 1.3],
    [12, 20, 0.2],
  ] as Array<[number, number, number]>) {
    props.push({ propId: "hollow_log", x: lx, z: lz, rotY: rot, colliderRadius: 0.65, colliderTag: "prop" });
  }
  for (const [sx, sz] of [[-70, -4], [-42, -3], [16, -24], [-18, 60]] as Pt2[]) {
    props.push({ propId: "tree_stump", x: sx, z: sz, rotY: rng() * Math.PI * 2, colliderRadius: 0.45, colliderTag: "prop" });
  }
  for (let i = 0; i < 48; i++) {
    const x = -110 + rng() * 145;
    const z = -45 + rng() * 115;
    if (!isClearForTree(x, z, -0.8)) continue;
    const s = 0.72 + rng() * 0.55;
    props.push({ propId: "bush_cluster", x, z, rotY: rng() * Math.PI * 2, scaleX: s, scaleY: s, scaleZ: s });
  }
  for (let i = 0; i < 95; i++) {
    const x = -108 + rng() * 155;
    const z = -65 + rng() * 140;
    if (isInLagoonWater(x, z) || signedDistanceToLagoon(x, z) < 2.0) continue;
    const propId: PropId = i < 18 || rng() < 0.5 ? "flower_daisy" : "flower_marigold";
    const fx = i < 18 ? CELEBRATION_GARDEN_CENTER[0] + Math.cos(i * 0.68) * (2.6 + rng() * 2.5) : x;
    const fz = i < 18 ? CELEBRATION_GARDEN_CENTER[1] + Math.sin(i * 0.68) * (2.6 + rng() * 2.5) : z;
    props.push({ propId, x: fx, z: fz, rotY: rng() * Math.PI * 2, scaleX: 0.9 + rng() * 0.4, scaleY: 0.9 + rng() * 0.4, scaleZ: 0.9 + rng() * 0.4 });
  }
  for (let i = 0; i < 100; i++) {
    const x = -110 + rng() * 155;
    const z = -60 + rng() * 140;
    if (isInLagoonWater(x, z) || signedDistanceToLagoon(x, z) < 1.8) continue;
    props.push({ propId: "grass_tuft", x, z, rotY: rng() * Math.PI * 2, scaleX: 0.8 + rng() * 0.6, scaleY: 0.8 + rng() * 0.6, scaleZ: 0.8 + rng() * 0.6 });
  }

  return props;
}

/** Static circle colliders for hero structures rendered in `playgroundStructures.ts`. */
export const HERO_COLLIDERS: Array<{ id: string; x: number; z: number; radius: number; height: number; tag: "playground" | "prop" | "pole" }> = [
  // Stage 2 Hero Structures
  { id: "hero_monolith_tower", x: -91.5, z: -12.5, radius: 2.3, height: 7.3, tag: "playground" },
  { id: "hero_spider_dome", x: -72.0, z: 6.0, radius: 3.1, height: 3.6, tag: "playground" },
  { id: "hero_spinny_dish", x: -59.5, z: 1.5, radius: 1.5, height: 1.2, tag: "playground" },
  { id: "hero_ff_launch_a", x: -63.5, z: -36.5, radius: 1.1, height: 3.5, tag: "playground" },
  { id: "hero_ff_land_a", x: -56.5, z: -11.5, radius: 0.9, height: 2.4, tag: "playground" },
  { id: "hero_ff_launch_b", x: -53.5, z: -36.5, radius: 1.1, height: 3.5, tag: "playground" },
  { id: "hero_ff_land_b", x: -47.5, z: -12.5, radius: 0.9, height: 2.4, tag: "playground" },
  { id: "hero_ninja_west", x: -95.0, z: -38.5, radius: 1.8, height: 3.0, tag: "playground" },
  { id: "hero_ninja_mid", x: -86.5, z: -38.5, radius: 2.0, height: 3.0, tag: "playground" },
  { id: "hero_ninja_east", x: -78.8, z: -38.3, radius: 2.0, height: 3.0, tag: "playground" },
  // Stage 1 4-Sail Pinwheel Masts (forts use elevation-aware deck/post colliders in playgroundColliders.ts!)
  { id: "hero_stage1_sail_c", x: -1.6, z: 1.4, radius: 0.35, height: 4.9, tag: "pole" },
  { id: "hero_stage1_sail_w", x: -8.0, z: -2.0, radius: 0.3, height: 3.7, tag: "pole" },
  { id: "hero_stage1_sail_n", x: -0.3, z: -6.0, radius: 0.3, height: 4.5, tag: "pole" },
  { id: "hero_stage1_sail_ne", x: 8.2, z: -1.8, radius: 0.3, height: 3.8, tag: "pole" },
  { id: "hero_stage1_sail_e", x: 9.2, z: 1.4, radius: 0.3, height: 3.9, tag: "pole" },
  { id: "hero_stage1_sail_se", x: 8.6, z: 4.3, radius: 0.3, height: 4.1, tag: "pole" },
  { id: "hero_stage1_sail_s", x: 0.2, z: 10.2, radius: 0.3, height: 3.6, tag: "pole" },
  // Creek Bridge Rail Posts
  { id: "hero_bridge_nw", x: -42.5, z: 10.5, radius: 0.45, height: 1.4, tag: "pole" },
  { id: "hero_bridge_sw", x: -42.5, z: 13.1, radius: 0.45, height: 1.4, tag: "pole" },
  { id: "hero_bridge_ne", x: -36.0, z: 12.3, radius: 0.45, height: 1.4, tag: "pole" },
  { id: "hero_bridge_se", x: -36.0, z: 14.9, radius: 0.45, height: 1.4, tag: "pole" },
  // Liberty Swing Compound (South Multi-Bay Climber posts & Liberty fences live in playgroundColliders.ts!)
  { id: "hero_liberty_swing", x: -43.5, z: 34.5, radius: 1.75, height: 3.5, tag: "playground" },
  { id: "hero_liberty_c0", x: -49.8, z: 33.8, radius: 0.45, height: 3.7, tag: "pole" },
  { id: "hero_liberty_c1", x: -41.4, z: 28.4, radius: 0.45, height: 3.9, tag: "pole" },
  { id: "hero_liberty_c2", x: -37.1, z: 35.1, radius: 0.45, height: 3.5, tag: "pole" },
  { id: "hero_liberty_c3", x: -45.6, z: 40.5, radius: 0.45, height: 3.7, tag: "pole" },
];

export {
  BOARDWALK_PATHS,
  CAR_PARK_AREAS,
  CELEBRATION_GARDEN_PATHS,
  FOCUS_POIS,
  LAGOON_WATER,
  PLAY_BOUNDS,
  SHELTER_AREAS,
  STAGE1_FENCES,
  STAGE1_PLAYGROUND_POLY,
  STAGE1_ROOFS,
  TOILET_BLOCK_AREA,
  WALKWAY_PATHS,
};
