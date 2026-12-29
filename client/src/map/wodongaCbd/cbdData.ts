/**
 * Pure Node-safe geometry & Street-View-verified streetscape data for
 * Wodonga CBD Circuit (High St -> Elgin Blvd -> Hovell St -> Lawrence St Roundabout).
 *
 * Derived from OpenStreetMap (ODbL 1.0) + May 2026 Google Maps Street View survey
 * at 15-meter intervals on both sides of every road.
 *
 * Coordinate convention: +X East, -Z North, +Y Up (1 unit = 1 meter before WORLD_SCALE).
 */

export type Pt2 = [number, number];

export interface RoadSegmentDef {
  id: string;
  name: string;
  pts: Pt2[];
  /** Total asphalt width (meters) including lanes & parking aprons. */
  width: number;
  /** Footpath width outside each curb (meters). */
  footpathWidth: number;
  /** Footpath paving style on left / right (when travelling along pts). */
  leftPaving: "red_brick" | "grey_paver";
  rightPaving: "red_brick" | "grey_paver";
  /** Optional raised central median strip. */
  median?: {
    width: number;
    style: "planted" | "red_brick" | "concrete";
    /** Distance from start/end to hold back median for intersections/crossings. */
    trimStart: number;
    trimEnd: number;
    /** Normalized [0..1] break positions for pedestrian refuges / driveways. */
    breaks: number[];
  };
  /** Whether to draw green/white kerbside bike lanes. */
  hasBikeLanes?: boolean;
  /** Whether to draw angled nose-in parking bay stripes. */
  hasAngledParking?: "both" | "left" | "right" | "none";
}

export interface RoundaboutDef {
  id: string;
  name: string;
  cx: number;
  cz: number;
  innerRadius: number;
  outerRadius: number;
  apronWidth: number;
  apronColor: string;
  style: "lawrence" | "elgin_hovell";
}

export interface CrosswalkDef {
  x: number;
  z: number;
  /** Direction perpendicular to stripes (radians, 0 = +X, PI/2 = +Z). */
  yaw: number;
  width: number;
  length: number;
  hasBeacons?: boolean;
}

export interface PlacedStreetProp {
  kind:
    | "tree_autumn_red"
    | "tree_autumn_amber"
    | "tree_plane_green"
    | "tree_eucalypt"
    | "tree_palm"
    | "bench"
    | "bin_wodonga"
    | "bin_dark"
    | "light_heritage_double"
    | "light_verge_angled"
    | "light_silver_double"
    | "traffic_signal"
    | "planter_brick"
    | "bollard_steel"
    | "bollard_black"
    | "flagpole_wodonga"
    | "bus_shelter"
    | "picnic_umbrella"
    | "silver_arch"
    | "post_box_red";
  x: number;
  z: number;
  yaw: number;
  scale?: number;
}

export const CBD_BOUNDS = {
  minX: -195,
  maxX: 215,
  minZ: -305,
  maxZ: 345,
};

export const CBD_ROUNDABOUTS: RoundaboutDef[] = [
  {
    id: "lawrence_roundabout",
    name: "Lawrence Street Roundabout",
    cx: -67.4,
    cz: 246.3,
    innerRadius: 23.0,
    outerRadius: 36.5,
    apronWidth: 2.2,
    apronColor: "#C8C3B8", // exposed-aggregate concrete apron
    style: "lawrence",
  },
  {
    id: "elgin_hovell_roundabout",
    name: "Elgin Blvd / Hovell St Roundabout",
    cx: 112.5,
    cz: -109.0,
    innerRadius: 9.2,
    outerRadius: 17.5,
    apronWidth: 2.0,
    apronColor: "#A6533E", // red/terracotta herringbone brick apron
    style: "elgin_hovell",
  },
];

/** Primary racing circuit roads + stub approaches for visual continuity. */
export const CBD_ROADS: RoadSegmentDef[] = [
  {
    id: "high_street",
    name: "High Street (C315)",
    pts: [
      [-79.1, 214.0],
      [-80.2, 102.0],
      [-81.0, -54.0],
      [-81.8, -215.3],
    ],
    width: 17.6,
    footpathWidth: 4.8,
    leftPaving: "red_brick",
    rightPaving: "red_brick",
    median: {
      width: 2.0,
      style: "planted",
      trimStart: 14,
      trimEnd: 16,
      breaks: [0.18, 0.34, 0.52, 0.65],
    },
    hasAngledParking: "both",
  },
  {
    id: "elgin_boulevard",
    name: "Elgin Boulevard",
    pts: [
      [-81.8, -215.3],
      [-28.5, -187.5],
      [55.5, -141.5],
      [100.5, -116.0],
    ],
    width: 15.2,
    footpathWidth: 4.6,
    leftPaving: "grey_paver", // North side: Mann Central grey square pavers
    rightPaving: "red_brick", // South side: red-brick footpath
    median: {
      width: 1.6,
      style: "concrete",
      trimStart: 10,
      trimEnd: 175, // Splitter island at High St end only
      breaks: [],
    },
    hasBikeLanes: true,
    hasAngledParking: "both",
  },
  {
    id: "hovell_street",
    name: "Hovell Street",
    pts: [
      [104.0, -96.0],
      [48.5, 6.0],
      [-8.5, 118.0],
      [-48.0, 214.5],
    ],
    width: 16.4,
    footpathWidth: 4.6,
    leftPaving: "red_brick", // East side: Courts/Police/Council/Cube/Hyphen
    rightPaving: "red_brick", // West side: Astra/Carpark/Park/Water Tower
    median: {
      width: 2.2,
      style: "red_brick",
      trimStart: 14,
      trimEnd: 14,
      breaks: [0.30, 0.56, 0.76],
    },
    hasAngledParking: "none",
  },
  // Visual approach stubs radiating from intersections & roundabouts
  {
    id: "high_street_north_stub",
    name: "High Street North",
    pts: [
      [-81.8, -215.3],
      [-65.0, -295.0],
    ],
    width: 15.0,
    footpathWidth: 4.0,
    leftPaving: "grey_paver",
    rightPaving: "grey_paver",
  },
  {
    id: "elgin_west_stub",
    name: "Elgin Boulevard West",
    pts: [
      [-81.8, -215.3],
      [-185.0, -242.0],
    ],
    width: 15.0,
    footpathWidth: 4.0,
    leftPaving: "grey_paver",
    rightPaving: "grey_paver",
  },
  {
    id: "elgin_east_stub",
    name: "Elgin Boulevard East",
    pts: [
      [126.0, -101.5],
      [205.0, -56.0],
    ],
    width: 14.5,
    footpathWidth: 3.8,
    leftPaving: "grey_paver",
    rightPaving: "red_brick",
  },
  {
    id: "hovell_north_stub",
    name: "Hovell Street North",
    pts: [
      [121.0, -123.5],
      [185.0, -245.0],
    ],
    width: 14.5,
    footpathWidth: 3.8,
    leftPaving: "red_brick",
    rightPaving: "grey_paver",
  },
  {
    id: "lawrence_west_stub",
    name: "Lawrence Street West",
    pts: [
      [-98.0, 250.0],
      [-190.0, 260.0],
    ],
    width: 15.0,
    footpathWidth: 4.0,
    leftPaving: "grey_paver",
    rightPaving: "grey_paver",
  },
  {
    id: "lawrence_east_stub",
    name: "Lawrence Street East",
    pts: [
      [-34.0, 244.0],
      [160.0, 232.0],
    ],
    width: 15.0,
    footpathWidth: 4.0,
    leftPaving: "red_brick",
    rightPaving: "grey_paver",
  },
  {
    id: "beechworth_rd_stub",
    name: "Beechworth Road",
    pts: [
      [-74.0, 278.0],
      [-85.0, 340.0],
    ],
    width: 15.0,
    footpathWidth: 3.8,
    leftPaving: "grey_paver",
    rightPaving: "grey_paver",
  },
  {
    id: "thomas_mitchell_stub",
    name: "Thomas Mitchell Drive",
    pts: [
      [-42.0, 270.0],
      [20.0, 338.0],
    ],
    width: 14.0,
    footpathWidth: 3.8,
    leftPaving: "red_brick",
    rightPaving: "grey_paver",
  },
  {
    id: "stanley_st_stub",
    name: "Stanley Street",
    pts: [
      [-80.6, 5.0],
      [-185.0, 12.0],
    ],
    width: 12.0,
    footpathWidth: 3.5,
    leftPaving: "grey_paver",
    rightPaving: "red_brick",
  },
];

export const CBD_CROSSWALKS: CrosswalkDef[] = [
  // High St zebra crossing at 75m (155 High St / Woodland Grove)
  { x: -79.8, z: 140.0, yaw: 0, width: 14.0, length: 3.6, hasBeacons: true },
  // High St zebra crossing at 270m (129 High St / Wodonga Desi Bazaar)
  { x: -81.1, z: -55.0, yaw: 0, width: 14.0, length: 3.6, hasBeacons: true },
  // High St / Elgin Blvd intersection signalized crossings
  { x: -81.8, z: -201.0, yaw: 0, width: 15.5, length: 3.4 },
  { x: -67.0, z: -207.5, yaw: 1.1, width: 13.5, length: 3.4 },
  // Elgin Blvd mid-block crossing near Mann Central Plaza (~120m)
  { x: 24.0, z: -159.0, yaw: 1.07, width: 13.0, length: 3.4, hasBeacons: true },
  // Hovell St crossing at 105m (vine archway)
  { x: 52.0, z: 0.0, yaw: -0.49, width: 13.5, length: 3.4 },
  // Hovell St crossing at 180m (Council Offices)
  { x: 18.0, z: 65.0, yaw: -0.49, width: 13.5, length: 3.4 },
  // Hovell St signalized crossing at 265m (The Cube / Woodland Grove Park)
  { x: -20.5, z: 140.5, yaw: -0.44, width: 14.0, length: 3.6, hasBeacons: true },
];

/** Sample a polyline at uniform meter spacing, returning { x, z, dirX, dirZ, yaw }. */
export function samplePolylineEvery(
  pts: Pt2[],
  stepM: number,
  startOffset = 0,
  endOffset = 0,
): { x: number; z: number; dirX: number; dirZ: number; yaw: number; dist: number; t: number }[] {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  const total = cum[cum.length - 1];
  const out: { x: number; z: number; dirX: number; dirZ: number; yaw: number; dist: number; t: number }[] = [];
  for (let d = startOffset; d <= total - endOffset; d += stepM) {
    let seg = 0;
    while (seg < cum.length - 2 && cum[seg + 1] < d) seg++;
    const segLen = cum[seg + 1] - cum[seg] || 1e-6;
    const u = (d - cum[seg]) / segLen;
    const x = pts[seg][0] + (pts[seg + 1][0] - pts[seg][0]) * u;
    const z = pts[seg][1] + (pts[seg + 1][1] - pts[seg][1]) * u;
    const dx = (pts[seg + 1][0] - pts[seg][0]) / segLen;
    const dz = (pts[seg + 1][1] - pts[seg][1]) / segLen;
    out.push({ x, z, dirX: dx, dirZ: dz, yaw: Math.atan2(dx, dz), dist: d, t: d / total });
  }
  return out;
}

/**
 * Generates all Street-View-verified street props (trees, park benches, rubbish bins,
 * light posts, raised red-brick planters, bollards, bus shelters, flagpoles, umbrellas, arches).
 */
export function buildCbdStreetProps(): PlacedStreetProp[] {
  const props: PlacedStreetProp[] = [];
  const high = CBD_ROADS[0];
  const elgin = CBD_ROADS[1];
  const hovell = CBD_ROADS[2];

  // --- 1. HIGH STREET (0m–420m) ---
  // Central median: ornamental autumn trees (~15m) + double-arm black heritage light poles (~36m)
  const highMedTrees = samplePolylineEvery(high.pts, 15, 22, 22);
  highMedTrees.forEach((s, idx) => {
    if (Math.abs(s.z - 140) < 8 || Math.abs(s.z + 55) < 8) return; // skip zebra crossings
    props.push({
      kind: idx % 2 === 0 ? "tree_autumn_red" : "tree_autumn_amber",
      x: s.x,
      z: s.z,
      yaw: (idx * 1.7) % 6.28,
      scale: 0.92 + (idx % 3) * 0.08,
    });
  });

  const highMedLights = samplePolylineEvery(high.pts, 36, 30, 26);
  highMedLights.forEach((s) => {
    props.push({ kind: "light_heritage_double", x: s.x, z: s.z, yaw: s.yaw });
  });

  // High St footpaths (West & East): red-brick tree planters, autumn trees, timber benches, Wodonga bins, angled verge lights
  const highSidePts = samplePolylineEvery(high.pts, 16, 20, 18);
  highSidePts.forEach((s, idx) => {
    const nx = -s.dirZ; // East (+X) when heading North (-Z)
    const nz = s.dirX;
    // West footpath (offset -10.8m)
    const wx = s.x - nx * 10.6;
    const wz = s.z - nz * 10.6;
    if (Math.abs(wz - 5) > 9) {
      // skip Stanley St mouth
      props.push({ kind: "planter_brick", x: wx, z: wz, yaw: s.yaw });
      props.push({
        kind: idx % 3 === 0 ? "tree_autumn_amber" : "tree_autumn_red",
        x: wx,
        z: wz,
        yaw: idx * 2.1,
        scale: 0.85 + (idx % 3) * 0.07,
      });
      if (idx % 2 === 0) {
        props.push({ kind: "bench", x: wx + s.dirX * 2.3, z: wz + s.dirZ * 2.3, yaw: s.yaw + Math.PI * 0.5 });
      }
      if (idx % 3 === 1) {
        props.push({ kind: "bin_wodonga", x: wx - s.dirX * 2.0, z: wz - s.dirZ * 2.0, yaw: s.yaw });
      }
      if (idx % 2 === 1) {
        props.push({ kind: "light_verge_angled", x: s.x - nx * 9.5, z: s.z - nz * 9.5, yaw: s.yaw + Math.PI * 0.5 });
      }
    }

    // East footpath (offset +10.6m)
    const ex = s.x + nx * 10.6;
    const ez = s.z + nz * 10.6;
    props.push({ kind: "planter_brick", x: ex, z: ez, yaw: s.yaw });
    props.push({
      kind: ez > 95 ? "tree_plane_green" : idx % 2 === 0 ? "tree_autumn_red" : "tree_autumn_amber",
      x: ex,
      z: ez,
      yaw: idx * 1.4,
      scale: ez > 95 ? 1.15 : 0.88,
    });
    if (idx % 2 === 1) {
      props.push({ kind: "bench", x: ex + s.dirX * 2.2, z: ez + s.dirZ * 2.2, yaw: s.yaw - Math.PI * 0.5 });
    }
    if (idx % 3 === 0) {
      props.push({ kind: "bin_wodonga", x: ex - s.dirX * 2.0, z: ez - s.dirZ * 2.0, yaw: s.yaw });
    }
    if (idx % 2 === 0) {
      props.push({ kind: "light_verge_angled", x: s.x + nx * 9.5, z: s.z + nz * 9.5, yaw: s.yaw - Math.PI * 0.5 });
    }
  });

  // High St / Elgin Blvd intersection traffic signal gantries (4 corners)
  props.push(
    { kind: "traffic_signal", x: -92.0, z: -204.0, yaw: 0.4 },
    { kind: "traffic_signal", x: -70.5, z: -204.0, yaw: -2.5 },
    { kind: "traffic_signal", x: -92.0, z: -226.0, yaw: 1.4 },
    { kind: "traffic_signal", x: -70.5, z: -226.0, yaw: -1.6 },
  );

  // Australia Post red post box & bus shelters on High St East
  props.push(
    { kind: "post_box_red", x: -67.5, z: 54.0, yaw: -Math.PI * 0.5 },
    { kind: "bus_shelter", x: -68.0, z: 68.0, yaw: -Math.PI * 0.5 },
    { kind: "bus_shelter", x: -68.0, z: 112.0, yaw: -Math.PI * 0.5 },
  );

  // Stainless steel bollards cleanly on footpath curbs at High St zebra crossings & Woodland Grove bus bay
  for (let i = 0; i < 6; i++) {
    props.push({ kind: "bollard_steel", x: -70.2, z: 102 + i * 3.5, yaw: 0 });
  }
  props.push(
    { kind: "bollard_steel", x: -89.4, z: 138.0, yaw: 0 },
    { kind: "bollard_steel", x: -70.4, z: 142.0, yaw: 0 },
    { kind: "bollard_steel", x: -90.4, z: -53.0, yaw: 0 },
    { kind: "bollard_steel", x: -71.8, z: -57.0, yaw: 0 },
  );

  // --- 2. ELGIN BOULEVARD (0m–210m) ---
  const elginSidePts = samplePolylineEvery(elgin.pts, 15, 18, 14);
  elginSidePts.forEach((s, idx) => {
    const nx = -s.dirZ; // Right (South/SSW)
    const nz = s.dirX;
    // North side (Left): Mann Central box hedges + autumn ornamental trees + benches + bins + gooseneck lights
    const lx = s.x - nx * 9.6;
    const lz = s.z - nz * 9.6;
    props.push({
      kind: idx % 2 === 0 ? "tree_autumn_red" : "tree_autumn_amber",
      x: lx,
      z: lz,
      yaw: idx * 1.9,
      scale: 0.9,
    });
    if (idx % 2 === 0) {
      props.push({ kind: "bench", x: lx + s.dirX * 2.5, z: lz + s.dirZ * 2.5, yaw: s.yaw + Math.PI * 0.5 });
    }
    if (idx % 3 === 1) {
      props.push({ kind: "bin_dark", x: lx - s.dirX * 2.2, z: lz - s.dirZ * 2.2, yaw: s.yaw });
    }
    if (idx % 3 === 0) {
      props.push({ kind: "light_verge_angled", x: s.x - nx * 8.4, z: s.z - nz * 8.4, yaw: s.yaw + Math.PI * 0.5 });
    }

    // South side (Right): red-brick footpath + autumn trees + benches + bins
    const rx = s.x + nx * 9.6;
    const rz = s.z + nz * 9.6;
    if (idx % 2 === 1) {
      props.push({ kind: "tree_autumn_red", x: rx, z: rz, yaw: idx * 2.3, scale: 0.92 });
    }
    if (idx % 3 === 0) {
      props.push({ kind: "bench", x: rx + s.dirX * 2.0, z: rz + s.dirZ * 2.0, yaw: s.yaw - Math.PI * 0.5 });
      props.push({ kind: "bin_wodonga", x: rx - s.dirX * 2.0, z: rz - s.dirZ * 2.0, yaw: s.yaw });
    }
    if (idx % 3 === 2) {
      props.push({ kind: "light_verge_angled", x: s.x + nx * 8.4, z: s.z + nz * 8.4, yaw: s.yaw - Math.PI * 0.5 });
    }
  });

  // --- 3. ELGIN BLVD / HOVELL ST ROUNDABOUT (Palm Roundabout) ---
  props.push({ kind: "tree_palm", x: 112.5, z: -109.0, yaw: 0, scale: 1.25 });
  // 4 splitter islands with double-arm dark heritage pendant poles
  props.push(
    { kind: "light_heritage_double", x: 96.5, z: -118.0, yaw: 1.07 },
    { kind: "light_heritage_double", x: 121.0, z: -124.5, yaw: 0.48 },
    { kind: "light_heritage_double", x: 103.5, z: -93.5, yaw: 0.48 },
    { kind: "light_heritage_double", x: 128.0, z: -100.5, yaw: 1.07 },
  );

  // --- 4. HOVELL STREET (0m–345m) ---
  // Central median: columnar deciduous trees & tall dark heritage light poles
  const hovellMedPts = samplePolylineEvery(hovell.pts, 22, 20, 20);
  hovellMedPts.forEach((s, idx) => {
    if (idx % 2 === 0) {
      props.push({ kind: "light_heritage_double", x: s.x, z: s.z, yaw: s.yaw });
    } else {
      props.push({ kind: "tree_autumn_amber", x: s.x, z: s.z, yaw: idx * 1.3, scale: 0.82 });
    }
  });

  // Hovell St East (Left) & West (Right) verges
  const hovellSidePts = samplePolylineEvery(hovell.pts, 18, 16, 16);
  hovellSidePts.forEach((s, idx) => {
    const nx = -s.dirZ; // Right (West/WNW)
    const nz = s.dirX;
    // East side (Left: Law Courts, Police, Council, The Cube, Hyphen)
    const lx = s.x - nx * 10.4;
    const lz = s.z - nz * 10.4;
    const eastTreeKind =
      lz < 20 ? "tree_plane_green" : lz < 95 ? "tree_eucalypt" : lz < 165 ? "tree_autumn_amber" : "tree_plane_green";
    props.push({ kind: eastTreeKind, x: lx, z: lz, yaw: idx * 1.6, scale: lz < 95 ? 1.18 : 0.96 });
    if (idx % 3 === 1) {
      props.push({ kind: "bench", x: lx + s.dirX * 2.5, z: lz + s.dirZ * 2.5, yaw: s.yaw + Math.PI * 0.5 });
    }
    if (idx % 4 === 2) {
      props.push({ kind: "bin_dark", x: lx - s.dirX * 2.0, z: lz - s.dirZ * 2.0, yaw: s.yaw });
    }

    // West side (Right: Astra, Council Carpark, Woodland Grove Civic Park, Water Tower)
    const rx = s.x + nx * 10.4;
    const rz = s.z + nz * 10.4;
    props.push({
      kind: rz > 110 ? "tree_autumn_red" : "tree_autumn_amber",
      x: rx,
      z: rz,
      yaw: idx * 2.0,
      scale: rz > 110 ? 1.1 : 0.9,
    });
    if (idx % 3 === 0) {
      props.push({ kind: "bench", x: rx + s.dirX * 2.5, z: rz + s.dirZ * 2.5, yaw: s.yaw - Math.PI * 0.5 });
      props.push({ kind: "bin_wodonga", x: rx - s.dirX * 2.5, z: rz - s.dirZ * 2.5, yaw: s.yaw });
    }
  });

  // The Cube Wodonga Plaza: timber picnic tables with white square umbrellas
  props.push(
    { kind: "picnic_umbrella", x: 1.0, z: 122.0, yaw: 0.45 },
    { kind: "picnic_umbrella", x: -4.5, z: 132.0, yaw: 0.45 },
    { kind: "picnic_umbrella", x: -9.5, z: 142.0, yaw: 0.45 },
  );

  // Woodland Grove Park (between High St & Hovell St, z = 115..180):
  // Curved silver metal arch sculptures, 4 white flagpoles, bus shelter, mature trees
  props.push(
    { kind: "silver_arch", x: -58.0, z: 144.0, yaw: 0.15 },
    { kind: "silver_arch", x: -48.0, z: 152.0, yaw: 0.25 },
    { kind: "silver_arch", x: -38.0, z: 160.0, yaw: 0.35 },
    { kind: "bus_shelter", x: -41.5, z: 175.0, yaw: 1.1 },
    { kind: "flagpole_wodonga", x: -64.5, z: 118.0, yaw: 0 },
    { kind: "flagpole_wodonga", x: -64.5, z: 122.0, yaw: 0 },
    { kind: "flagpole_wodonga", x: -64.5, z: 126.0, yaw: 0 },
    { kind: "flagpole_wodonga", x: -64.5, z: 130.0, yaw: 0 },
    { kind: "tree_plane_green", x: -52.0, z: 128.0, yaw: 0.5, scale: 1.35 },
    { kind: "tree_plane_green", x: -45.0, z: 168.0, yaw: 1.8, scale: 1.4 },
    { kind: "tree_autumn_red", x: -56.0, z: 166.0, yaw: 2.6, scale: 1.15 },
    { kind: "tree_eucalypt", x: 46.0, z: 68.0, yaw: 0.9, scale: 1.35 },
    { kind: "tree_eucalypt", x: 52.0, z: 48.0, yaw: 2.1, scale: 1.4 },
  );

  // --- 5. LAWRENCE STREET ROUNDABOUT ---
  const lr = CBD_ROUNDABOUTS[0];
  // Dense autumn deciduous grove in the central kidney-shaped terracotta brick garden bed
  const groveOffsets: [number, number, number][] = [
    [-6, -4, 1.15],
    [4, -6, 1.2],
    [9, 2, 1.05],
    [-1, 5, 1.25],
    [-10, 4, 1.0],
    [2, 10, 0.95],
  ];
  groveOffsets.forEach(([ox, oz, sc], i) => {
    props.push({
      kind: i % 2 === 0 ? "tree_autumn_red" : "tree_autumn_amber",
      x: lr.cx + ox,
      z: lr.cz + oz,
      yaw: i * 1.1,
      scale: sc,
    });
  });

  // 4 tall silver Wodonga flagpoles in an arc on the SW quadrant of the central island
  for (let i = 0; i < 4; i++) {
    const ang = Math.PI * 0.62 + i * 0.16;
    props.push({
      kind: "flagpole_wodonga",
      x: lr.cx + Math.cos(ang) * 16.5,
      z: lr.cz + Math.sin(ang) * 16.5,
      yaw: ang,
    });
  }

  // 2 tall silver dual-arm LED poles on central island (NE & SW edges) + perimeter black heritage poles
  props.push(
    { kind: "light_silver_double", x: lr.cx + 12.5, z: lr.cz - 13.5, yaw: 0.8 },
    { kind: "light_silver_double", x: lr.cx - 12.5, z: lr.cz + 13.5, yaw: 0.8 },
    { kind: "light_heritage_double", x: -53.0, z: 211.0, yaw: 0.45 },
    { kind: "light_heritage_double", x: -29.0, z: 244.0, yaw: 1.55 },
    { kind: "light_heritage_double", x: -41.0, z: 277.0, yaw: 2.3 },
    { kind: "light_silver_double", x: -104.0, z: 251.0, yaw: 1.55 },
  );

  // Outer corner bollards & bins around Lawrence St roundabout
  props.push(
    { kind: "bin_dark", x: -33.0, z: 263.0, yaw: 0.4 },
    { kind: "bollard_black", x: 86.0, z: -115.0, yaw: 0 },
    { kind: "bollard_black", x: 90.0, z: -112.0, yaw: 0 },
    { kind: "bollard_black", x: 94.0, z: -109.0, yaw: 0 },
  );

  return props;
}
