/**
 * Pure Node-safe extractor for the Belvoir Park Playground & immediate surrounds
 * from `docs/map-data/belvoir-park-osm.json`.
 *
 * Coordinate convention: +X East, -Z North, +Y Up (meters before WORLD_SCALE).
 * Zero Three.js or DOM imports so the Node.js LAN server can import this directly.
 */

import rawOsm from "../../../docs/map-data/belvoir-park-osm.json";

export type Pt2 = [number, number]; // [x, z]

export interface OsmArea {
  id: string;
  kind: string;
  name: string;
  tags: Record<string, string>;
  points: Pt2[];
}

export interface OsmPath {
  id: string;
  name: string;
  highway: string;
  surface: string;
  bridge: string;
  points: Pt2[];
}

export interface OsmPoi {
  id: string;
  kind: string;
  name: string;
  x: number;
  z: number;
}

export interface OsmWater {
  id: string;
  name: string;
  outer: Pt2[];
  inners: Pt2[][];
}

interface RawOsmJson {
  water: Array<{
    id: string;
    name?: string;
    outer?: Pt2[][];
    inner?: Pt2[][];
  }>;
  paths: Array<{
    id: string;
    name?: string;
    highway?: string;
    surface?: string;
    bridge?: string;
    points: Pt2[];
  }>;
  areas: Array<{
    id: string;
    kind: string;
    name?: string;
    tags?: Record<string, string>;
    points: Pt2[];
  }>;
  pois: Array<{
    id: string;
    kind: string;
    name?: string;
    x: number;
    z: number;
  }>;
}

const osm = rawOsm as unknown as RawOsmJson;

/** Detailed playable playground & immediate surrounds bounds (meters). */
export const PLAY_BOUNDS = {
  minX: -130,
  maxX: 115,
  minZ: -95,
  maxZ: 125,
} as const;

/** Scenic outer framing bounds including Belvoir Lagoon & opposite island backdrop. */
export const SCENE_BOUNDS = {
  minX: -200,
  maxX: 185,
  minZ: -175,
  maxZ: 190,
} as const;

function polylineIntersectsBounds(
  pts: Pt2[],
  b: { minX: number; maxX: number; minZ: number; maxZ: number }
): boolean {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const x = pts[i][0];
    const z = pts[i][1];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return maxX >= b.minX && minX <= b.maxX && maxZ >= b.minZ && minZ <= b.maxZ;
}

function clipPolylineToBounds(
  pts: Pt2[],
  b: { minX: number; maxX: number; minZ: number; maxZ: number },
  pad = 25
): Pt2[] {
  const minX = b.minX - pad;
  const maxX = b.maxX + pad;
  const minZ = b.minZ - pad;
  const maxZ = b.maxZ + pad;
  const out: Pt2[] = [];
  for (let i = 0; i < pts.length; i++) {
    const [x, z] = pts[i];
    if (x >= minX && x <= maxX && z >= minZ && z <= maxZ) {
      out.push([x, z]);
    } else if (out.length > 0) {
      // Keep one anchor outside the edge so ribbon exits cleanly off the border.
      out.push([x, z]);
      break;
    } else if (i + 1 < pts.length) {
      const [nx, nz] = pts[i + 1];
      if (nx >= minX && nx <= maxX && nz >= minZ && nz <= maxZ) {
        out.push([x, z]);
      }
    }
  }
  return out;
}

function getArea(id: string): OsmArea | undefined {
  const found = osm.areas.find((a) => a.id === id);
  if (!found) return undefined;
  return {
    id: found.id,
    kind: found.kind,
    name: found.name ?? "",
    tags: found.tags ?? {},
    points: found.points.map((p) => [p[0], p[1]]),
  };
}

function getPath(id: string): OsmPath | undefined {
  const found = osm.paths.find((p) => p.id === id);
  if (!found) return undefined;
  return {
    id: found.id,
    name: found.name ?? "",
    highway: found.highway ?? "",
    surface: found.surface ?? "",
    bridge: found.bridge ?? "",
    points: found.points.map((p) => [p[0], p[1]]),
  };
}

const rawLagoon = osm.water.find((w) => w.id === "rel/3901906");

/** Primary Belvoir Lagoon polygon + its 2 inner islands (east island sits right north of the playground). */
export const LAGOON_WATER: OsmWater = {
  id: "rel/3901906",
  name: "Belvoir Lagoon",
  outer: rawLagoon?.outer?.[0]?.map((p) => [p[0], p[1]] as Pt2) ?? [],
  inners: (rawLagoon?.inner ?? []).map((ring) => ring.map((p) => [p[0], p[1]] as Pt2)),
};

/** South island footbridge visible across the lagoon north of the playground. */
export const ISLAND_BRIDGE: OsmPath | undefined = getPath("way/293645791");

/** Main Stage 1 playground polygon (way/1046380124). */
export const STAGE1_PLAYGROUND_POLY: Pt2[] = getArea("way/1046380124")?.points ?? [];

/** Stage 1 elevated roofed fort decks from OSM. */
export const STAGE1_ROOFS: OsmArea[] = [
  "way/1559432840", // main elevated fort deck (layer 1)
  "way/1559432841", // smaller upper deck (layer 2)
  "way/1559432844", // north fort roof
]
  .map((id) => getArea(id))
  .filter((a): a is OsmArea => Boolean(a));

/** Stage 1 fence polylines from OSM. */
export const STAGE1_FENCES: OsmArea[] = [
  "way/1082448465",
  "way/1082448466",
  "way/1082448467",
  "way/1082448469",
  "way/1082448471",
  "way/1082448473",
]
  .map((id) => getArea(id))
  .filter((a): a is OsmArea => Boolean(a));

/** Park shelters & toilet block in the focus area. */
export const SHELTER_AREAS: OsmArea[] = [
  "way/1559432854", // south-central BBQ shelter
  "way/1559317538", // Huon St car park BBQ shelter
  "way/1094019822", // west green shade shelter
]
  .map((id) => getArea(id))
  .filter((a): a is OsmArea => Boolean(a));

export const TOILET_BLOCK_AREA: OsmArea | undefined = getArea("way/1082448464");

/** Car parks (Huon St main car park + diagonal bay strip + south car park). */
export const CAR_PARK_AREAS: OsmArea[] = [
  "way/1559317534", // main Huon St car park
  "way/1559317535", // diagonal street-side parking
  "way/293658178", // south car park
]
  .map((id) => getArea(id))
  .filter((a): a is OsmArea => Boolean(a));

/** Celebration Garden concentric ring paths & spokes. */
export const CELEBRATION_GARDEN_PATHS: OsmPath[] = [
  "way/1559432855",
  "way/1559432856",
  "way/1559432857",
  "way/1559432858",
  "way/1559432859",
]
  .map((id) => getPath(id))
  .filter((p): p is OsmPath => Boolean(p));

/** Elevated timber boardwalk paths inside Stage 1 playground. */
export const BOARDWALK_PATHS: OsmPath[] = [
  "way/1082448472",
  "way/1082448475",
  "way/1559432838",
  "way/1559432842",
  "way/1559432849",
  "way/1559432850",
]
  .map((id) => getPath(id))
  .filter((p): p is OsmPath => Boolean(p));

/** Paths to exclude from the flat concrete ground pass (handled separately or outside focus). */
const EXCLUDED_PATH_IDS = new Set<string>([
  ...BOARDWALK_PATHS.map((p) => p.id),
  ...CELEBRATION_GARDEN_PATHS.map((p) => p.id),
  "way/293645791", // island bridge (rendered over lagoon)
  "way/184724932", // path north on the island
  "way/293645789", // island north approach
  "way/1082448468", // tiny steps
  "way/1559432839", // tiny steps
  "way/1559432848", // tiny steps
  // Stage 1 interior paths (rendered via perforated mosaic tile path & woodchip courtyard)
  "way/1559432853",
  "way/1082448470",
  "way/1559432845",
  "way/1559432846",
  "way/1559432847",
  "way/1559432852",
]);

/** Ground-level concrete/asphalt/wood walkways in the playground focus zone. */
export const WALKWAY_PATHS: OsmPath[] = osm.paths
  .filter((p) => !EXCLUDED_PATH_IDS.has(p.id))
  .filter((p) => polylineIntersectsBounds(p.points, { minX: -140, maxX: 125, minZ: -100, maxZ: 135 }))
  .map((p) => ({
    id: p.id,
    name: p.name ?? "",
    highway: p.highway ?? "",
    surface: p.surface ?? "",
    bridge: p.bridge ?? "",
    points: clipPolylineToBounds(
      p.points.map((q) => [q[0], q[1]] as Pt2),
      PLAY_BOUNDS,
      30
    ),
  }))
  .filter((p) => p.points.length >= 2);

/** All OSM POIs inside the playable playground zone. */
export const FOCUS_POIS: OsmPoi[] = osm.pois
  .filter(
    (p) =>
      p.x >= PLAY_BOUNDS.minX - 10 &&
      p.x <= PLAY_BOUNDS.maxX + 10 &&
      p.z >= PLAY_BOUNDS.minZ - 15 &&
      p.z <= PLAY_BOUNDS.maxZ + 10
  )
  .map((p) => ({
    id: p.id,
    kind: p.kind,
    name: p.name ?? "",
    x: p.x,
    z: p.z,
  }));

export function pointInPolygon(x: number, z: number, poly: Pt2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const zi = poly[i][1];
    const xj = poly[j][0];
    const zj = poly[j][1];
    const intersects = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function distanceToSegmentSq(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-8) {
    return (px - ax) * (px - ax) + (pz - az) * (pz - az);
  }
  let t = ((px - ax) * dx + (pz - az) * dz) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const cx = ax + dx * t;
  const cz = az + dz * t;
  return (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
}

export function distanceToPolyline(px: number, pz: number, pts: Pt2[]): number {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const d2 = distanceToSegmentSq(px, pz, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
    if (d2 < best) best = d2;
  }
  return Math.sqrt(best);
}

export function distanceToPolygonEdge(px: number, pz: number, poly: Pt2[]): number {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const d2 = distanceToSegmentSq(px, pz, poly[j][0], poly[j][1], poly[i][0], poly[i][1]);
    if (d2 < best) best = d2;
  }
  return Math.sqrt(best);
}

export function polygonCentroid(poly: Pt2[]): Pt2 {
  if (poly.length === 0) return [0, 0];
  let cx = 0;
  let cz = 0;
  // Ignore closing duplicate point if present
  const n =
    poly.length > 1 &&
    Math.hypot(poly[0][0] - poly[poly.length - 1][0], poly[0][1] - poly[poly.length - 1][1]) < 0.01
      ? poly.length - 1
      : poly.length;
  for (let i = 0; i < n; i++) {
    cx += poly[i][0];
    cz += poly[i][1];
  }
  return [cx / n, cz / n];
}
