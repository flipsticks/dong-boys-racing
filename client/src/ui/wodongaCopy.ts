/**
 * Authentic Wodonga VIC 3690 copy, car rego plates, Shed Dyno tuning labels,
 * map picker metadata (with normalized SVG minimaps), podium awards,
 * Border Mail headlines, and local Easter eggs.
 */

import type {
  CarColorId,
  CarId,
  PlayableTrackId,
  RaceResultEntry,
  TuningPresetId,
} from "@dbr/shared";
import { getCarById } from "@dbr/shared";

// ---------------------------------------------------------------------------
// 7-Car Wodonga VIC 3690 Metadata
// ---------------------------------------------------------------------------

export interface WodongaCarMeta {
  id: CarId;
  shortName: string;
  rego: string;
  chassisTag: string;
  blurb: string;
  hornLabel: string;
  paintLabels: Record<string, string>;
}

export const WODONGA_CAR_META: Record<string, WodongaCarMeta> = {
  mx5_nd: {
    id: "mx5_nd",
    shortName: "MX-5 (ND)",
    rego: "M1ATA",
    chassisTag: "ROADSTER",
    blurb: "Drop-top hair-dryer built for sunny laps past Sumsion Gardens and Lake Hume.",
    hornLabel: "Meep-Meep!",
    paintLabels: {
      red: "Hume Sunset Red",
      dark_green: "Sumsion Pine Green",
    },
  },
  subaru_xv: {
    id: "subaru_xv",
    shortName: "Subaru XV",
    rego: "XVSNO",
    chassisTag: "ALPS HATCH",
    blurb: "Falls Creek ski-rack energy — shrugs off Belvoir sandpits and gravel verges.",
    hornLabel: "Boxer Honk",
    paintLabels: {
      yellow: "Wattle Gold",
      orange: "Falls Creek Orange",
    },
  },
  commodore_2006: {
    id: "commodore_2006",
    shortName: "Commodore VE",
    rego: "VE369",
    chassisTag: "AUSSIE SEDAN",
    blurb: "Broad-shouldered High Street cruiser with a suspiciously loud exhaust note.",
    hornLabel: "Dual-Tone V6",
    paintLabels: {
      blue: "Murray River Blue",
      purple: "High St Plum",
    },
  },
  hilux_2020: {
    id: "hilux_2020",
    shortName: "HiLux 4×4",
    rego: "LUX20",
    chassisTag: "DUAL CAB",
    blurb: "Fresh from Bunnings Wodonga with a snag in the cupholder and mud on the flaps.",
    hornLabel: "Tradie Blast",
    paintLabels: {
      white: "Tradie Glacier White",
      red: "CFA Brigade Red",
    },
  },
  falcon_2012: {
    id: "falcon_2012",
    shortName: "Falcon XR6 Ute",
    rego: "XR6FG",
    chassisTag: "BARRA UTE",
    blurb: "Long open tray, tail-happy rear end, and 100% Hume Freeway passing-lane swagger.",
    hornLabel: "Barra Toot",
    paintLabels: {
      light_blue: "Border Sky Blue",
      red: "Bunnings Snag Red",
    },
  },
  festiva_1999: {
    id: "festiva_1999",
    shortName: "99 Festiva",
    rego: "99NUG",
    chassisTag: "99 NUGGET",
    blurb: "Tiny P-plater legend — weighs nothing, fits through gaps nobody else dares try.",
    hornLabel: "Squeaky Beep",
    paintLabels: {
      blue: "Kmart Carpark Blue",
      green: "Huon Reserve Green",
    },
  },
  i30_2015: {
    id: "i30_2015",
    shortName: "Hyundai i30",
    rego: "I30GD",
    chassisTag: "DAILY HATCH",
    blurb: "Sensible border commuter until somebody drops a Brushless LiPo under the bonnet.",
    hornLabel: "Commuter Toot",
    paintLabels: {
      white: "Elgin Pearl White",
      orange: "Roadworks Orange",
    },
  },
};

export function getWodongaCarMeta(carId: CarId): WodongaCarMeta {
  const found = WODONGA_CAR_META[carId];
  if (found) return found;
  const def = getCarById(carId);
  return {
    id: carId,
    shortName: def.displayName,
    rego: "3690X",
    chassisTag: "CUSTOM RC",
    blurb: def.tagline,
    hornLabel: "Honk!",
    paintLabels: {},
  };
}

export function getWodongaPaintLabel(
  carId: CarId,
  colorId: CarColorId,
  fallbackLabel: string
): string {
  return WODONGA_CAR_META[carId]?.paintLabels[colorId] ?? fallbackLabel;
}

// ---------------------------------------------------------------------------
// Shed Dyno Tuning Presets Metadata
// ---------------------------------------------------------------------------

export interface WodongaTuningMeta {
  id: TuningPresetId;
  nickname: string;
  badge: string;
  surfaceChips: readonly string[];
  dynoNote: string;
  /** Visual 1..5 extra bar ratings complementing shared speed/accel/handling. */
  extraBars: {
    driftGrip: number;
    boostPower: number;
  };
}

export const WODONGA_TUNING_META: Record<TuningPresetId, WodongaTuningMeta> = {
  balanced: {
    id: "balanced",
    nickname: "Stock VicRoads RWC",
    badge: "ALL-ROUNDER",
    surfaceChips: ["Bitumen", "Boardwalk", "Dirt"],
    dynoNote: "Roadworthy all-rounder — predictable grip from Sumsion Park to High St.",
    extraBars: { driftGrip: 3, boostPower: 3 },
  },
  speed: {
    id: "speed",
    nickname: "Hume Freeway M31 Spec",
    badge: "TOP VMAX",
    surfaceChips: ["Bitumen ★★★", "Long Straights"],
    dynoNote: "Tall freeway gearing built to blitz High St & lakeside straights.",
    extraBars: { driftGrip: 2, boostPower: 3 },
  },
  acceleration: {
    id: "acceleration",
    nickname: "Traffic Light Bandit",
    badge: "SNAPPY LAUNCH",
    surfaceChips: ["Roundabouts", "Stop-Start"],
    dynoNote: "Short ratio punch — rockets out of roundabouts & shakes off snag hits fast.",
    extraBars: { driftGrip: 3, boostPower: 5 },
  },
  handling: {
    id: "handling",
    nickname: "Belvoir Park Drift Spec",
    badge: "CORNER CARVER",
    surfaceChips: ["Dirt & Sand ★★★", "Tight Apexes"],
    dynoNote: "Sticky tyres & sharp rack — glides across sandpits and shade-sail cuts.",
    extraBars: { driftGrip: 5, boostPower: 4 },
  },
};

export function getWodongaTuningMeta(id: TuningPresetId): WodongaTuningMeta {
  return WODONGA_TUNING_META[id] ?? WODONGA_TUNING_META.balanced;
}

// ---------------------------------------------------------------------------
// Map Picker Cards & Normalized SVG Minimaps
// ---------------------------------------------------------------------------

export interface MapSurfaceSlice {
  label: string;
  pct: number;
  color: string;
}

export interface MapCalloutDiamond {
  icon: string;
  label: string;
  kind: "warning" | "shortcut" | "feature";
}

export interface WodongaMapCardData {
  id: PlayableTrackId;
  title: string;
  subtitle: string;
  routeCode: string;
  lengthLabel: string;
  difficultyLabel: string;
  flavourNote: string;
  surfaceMix: readonly MapSurfaceSlice[];
  callouts: readonly MapCalloutDiamond[];
  minimapSvg: string;
}

/**
 * Normalized SVG minimap for Belvoir Park Playground (Sumsion Gardens loop).
 * Derived directly from DEFAULT_LOOP_CONTROL in client/src/map/trackData.ts.
 */
const BELVOIR_MINIMAP_SVG = `<svg viewBox="0 0 200 132" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <rect x="2" y="2" width="196" height="128" rx="10" fill="#DDEAC2" stroke="#1E242B" stroke-width="2"/>
  <!-- Belvoir Lagoon water hint along north shore -->
  <path d="M 10 8 C 46 4, 118 4, 186 12 L 190 22 C 142 18, 60 18, 12 22 Z" fill="#6EA8C4" stroke="#1E242B" stroke-width="1.2" opacity="0.88"/>
  <!-- Sandpit / playground core tint -->
  <ellipse cx="102" cy="70" rx="44" ry="26" fill="#E6D2A7" stroke="#B89B66" stroke-width="1.2" stroke-dasharray="4 3"/>
  <!-- Circuit outer border -->
  <path d="M 52 24 L 128 26 C 166 28, 174 44, 165 62 C 156 76, 136 82, 132 94 C 128 112, 114 118, 96 116 C 78 114, 70 96, 56 86 C 36 74, 24 68, 22 50 C 20 34, 30 24, 52 24 Z"
        stroke="#1E242B" stroke-width="11" stroke-linejoin="round" stroke-linecap="round"/>
  <!-- Circuit track fill -->
  <path d="M 52 24 L 128 26 C 166 28, 174 44, 165 62 C 156 76, 136 82, 132 94 C 128 112, 114 118, 96 116 C 78 114, 70 96, 56 86 C 36 74, 24 68, 22 50 C 20 34, 30 24, 52 24 Z"
        stroke="#FAF7EE" stroke-width="6.5" stroke-linejoin="round" stroke-linecap="round"/>
  <!-- Shade-sail / blue-pad shortcut dashed line -->
  <path d="M 148 34 C 132 54, 118 68, 98 78" stroke="#006B4F" stroke-width="2.4" stroke-dasharray="4 3" stroke-linecap="round"/>
  <!-- Start / Finish checkered gate on north lakeside straight -->
  <rect x="83" y="16" width="8" height="17" rx="1.5" fill="#F4C430" stroke="#1E242B" stroke-width="1.6"/>
  <path d="M 97 25 L 108 25" stroke="#D6382E" stroke-width="2.4" stroke-linecap="round"/>
  <path d="M 105 22 L 109 25 L 105 28" stroke="#D6382E" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  <!-- Landmark pins -->
  <circle cx="152" cy="54" r="4" fill="#6EA8C4" stroke="#1E242B" stroke-width="1.5"/>
  <circle cx="98" cy="78" r="4" fill="#FF5A26" stroke="#1E242B" stroke-width="1.5"/>
</svg>`;

/**
 * Normalized SVG minimap for Wodonga CBD Street Circuit.
 * Derived directly from CBD_SPLINE_CONTROL & CBD_ROUNDABOUTS in client/src/map/wodongaCbd/.
 */
const WODONGA_CBD_MINIMAP_SVG = `<svg viewBox="0 0 200 132" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <rect x="2" y="2" width="196" height="128" rx="10" fill="#ECE6D6" stroke="#1E242B" stroke-width="2"/>
  <!-- Subtle CBD street blocks -->
  <rect x="20" y="22" width="22" height="72" rx="3" fill="#DDD5C2"/>
  <rect x="78" y="34" width="38" height="44" rx="3" fill="#DDD5C2"/>
  <!-- The Cube civic plaza highlight -->
  <polygon points="104,76 124,84 118,98 98,90" fill="#6EA8C4" stroke="#1E242B" stroke-width="1.2" opacity="0.75"/>
  <!-- Circuit outer border (High St -> Elgin Blvd -> Palm Roundabout -> Hovell St -> Lawrence Roundabout) -->
  <path d="M 52 98 L 52 24 C 52 17, 60 16, 70 20 L 146 42 C 160 46, 162 58, 150 64 L 116 92 C 102 104, 88 114, 72 115 C 58 116, 48 110, 52 98 Z"
        stroke="#1E242B" stroke-width="11" stroke-linejoin="round" stroke-linecap="round"/>
  <!-- Circuit asphalt ribbon -->
  <path d="M 52 98 L 52 24 C 52 17, 60 16, 70 20 L 146 42 C 160 46, 162 58, 150 64 L 116 92 C 102 104, 88 114, 72 115 C 58 116, 48 110, 52 98 Z"
        stroke="#FAF7EE" stroke-width="6.5" stroke-linejoin="round" stroke-linecap="round"/>
  <!-- Palm Roundabout (Elgin / Hovell) -->
  <circle cx="152" cy="52" r="9.5" fill="#ECE6D6" stroke="#1E242B" stroke-width="2.2"/>
  <circle cx="152" cy="52" r="4.5" fill="#006B4F"/>
  <!-- Lawrence St Roundabout (South) -->
  <circle cx="66" cy="108" r="12" fill="#ECE6D6" stroke="#1E242B" stroke-width="2.2"/>
  <circle cx="66" cy="108" r="6" fill="#006B4F"/>
  <!-- Cube Triple Split dashed line -->
  <path d="M 122 80 L 106 88" stroke="#FF5A26" stroke-width="2.4" stroke-dasharray="3 2.5" stroke-linecap="round"/>
  <!-- Start / Finish on High St northbound -->
  <rect x="44" y="62" width="16" height="7" rx="1.5" fill="#F4C430" stroke="#1E242B" stroke-width="1.6"/>
  <path d="M 52 55 L 52 44" stroke="#D6382E" stroke-width="2.4" stroke-linecap="round"/>
  <path d="M 49 47 L 52 43 L 55 47" stroke="#D6382E" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

/**
 * Normalized SVG minimap for Wodonga CBD — Full 3D Grand Tour (3.47 km 8-street loop).
 * Derived directly from client/src/map/wodongaCbdHd/extractedData.json.
 */
const WODONGA_CBD_HD_MINIMAP_SVG = `<svg viewBox="0 0 200 132" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <rect x="2" y="2" width="196" height="128" rx="10" fill="#E3EBF0" stroke="#1E242B" stroke-width="2"/>
  <!-- Subtle full-CBD city block silhouettes -->
  <rect x="52" y="18" width="84" height="36" rx="4" fill="#CFD9E1"/>
  <rect x="66" y="64" width="66" height="38" rx="4" fill="#CFD9E1"/>
  <!-- 3.47 km Grand Tour outer ink border -->
  <path d="M 139.7 72.8 L 135.5 67.4 L 131.8 61.6 L 127.8 56.0 L 124.4 50.0 L 120.8 44.3 L 120.2 41.5 L 127.0 41.0 L 133.9 40.8 L 140.8 40.8 L 146.4 39.8 L 144.4 33.4 L 143.8 26.5 L 143.6 19.6 L 142.3 12.9 L 135.6 12.3 L 128.8 12.8 L 122.0 14.1 L 115.1 14.1 L 108.2 14.5 L 101.3 15.0 L 95.0 17.5 L 88.7 20.5 L 82.4 23.3 L 76.1 26.1 L 69.8 28.9 L 63.5 31.8 L 65.0 36.8 L 67.8 43.1 L 70.7 49.3 L 73.7 55.6 L 72.5 61.7 L 66.1 64.3 L 59.9 67.1 L 53.6 69.9 L 47.0 71.3 L 50.7 76.7 L 53.3 83.0 L 56.1 89.4 L 58.8 95.7 L 61.7 102.0 L 64.6 108.3 L 67.4 114.6 L 71.2 120.0 L 77.7 117.6 L 83.4 114.1 L 89.1 112.6 L 95.2 109.4 L 101.1 107.2 L 107.5 104.5 L 113.7 101.6 L 120.2 99.1 L 125.4 96.8 L 131.7 94.0 L 138.0 91.3 L 144.3 88.4 L 149.6 89.8 L 152.5 87.6 L 147.6 84.1 L 143.4 78.7 Z"
        stroke="#1E242B" stroke-width="9" stroke-linejoin="round" stroke-linecap="round"/>
  <!-- Grand Tour asphalt ribbon -->
  <path d="M 139.7 72.8 L 135.5 67.4 L 131.8 61.6 L 127.8 56.0 L 124.4 50.0 L 120.8 44.3 L 120.2 41.5 L 127.0 41.0 L 133.9 40.8 L 140.8 40.8 L 146.4 39.8 L 144.4 33.4 L 143.8 26.5 L 143.6 19.6 L 142.3 12.9 L 135.6 12.3 L 128.8 12.8 L 122.0 14.1 L 115.1 14.1 L 108.2 14.5 L 101.3 15.0 L 95.0 17.5 L 88.7 20.5 L 82.4 23.3 L 76.1 26.1 L 69.8 28.9 L 63.5 31.8 L 65.0 36.8 L 67.8 43.1 L 70.7 49.3 L 73.7 55.6 L 72.5 61.7 L 66.1 64.3 L 59.9 67.1 L 53.6 69.9 L 47.0 71.3 L 50.7 76.7 L 53.3 83.0 L 56.1 89.4 L 58.8 95.7 L 61.7 102.0 L 64.6 108.3 L 67.4 114.6 L 71.2 120.0 L 77.7 117.6 L 83.4 114.1 L 89.1 112.6 L 95.2 109.4 L 101.1 107.2 L 107.5 104.5 L 113.7 101.6 L 120.2 99.1 L 125.4 96.8 L 131.7 94.0 L 138.0 91.3 L 144.3 88.4 L 149.6 89.8 L 152.5 87.6 L 147.6 84.1 L 143.4 78.7 Z"
        stroke="#FAF7EE" stroke-width="5.2" stroke-linejoin="round" stroke-linecap="round"/>
  <!-- 5 Iconic Roundabouts -->
  <circle cx="144.9" cy="39.9" r="5" fill="#E3EBF0" stroke="#1E242B" stroke-width="1.6"/>
  <circle cx="100.3" cy="15.4" r="4.5" fill="#E3EBF0" stroke="#1E242B" stroke-width="1.6"/>
  <circle cx="74.1" cy="58.5" r="4.8" fill="#E3EBF0" stroke="#1E242B" stroke-width="1.6"/>
  <circle cx="47.4" cy="70.9" r="5" fill="#E3EBF0" stroke="#1E242B" stroke-width="1.6"/>
  <circle cx="150.5" cy="88.4" r="5.5" fill="#E3EBF0" stroke="#1E242B" stroke-width="1.6"/>
  <!-- Start / Finish on High St South heading NW -->
  <rect x="134" y="69" width="12" height="7" rx="1.5" transform="rotate(-36 140 72.5)" fill="#F4C430" stroke="#1E242B" stroke-width="1.6"/>
  <path d="M 134 65 L 127 56" stroke="#D6382E" stroke-width="2.4" stroke-linecap="round"/>
</svg>`;

export const WODONGA_MAP_CARDS: readonly WodongaMapCardData[] = [
  {
    id: "belvoir",
    title: "Belvoir Park Playground",
    subtitle: "Sumsion Gardens, Huon St · 3690",
    routeCode: "PARK LOOP",
    lengthLabel: "430m",
    difficultyLabel: "★★☆ PARK CLASSIC",
    flavourNote: "Fast lakeside straights, playground sandpits, timber boardwalks & cheeky shade-sail cuts.",
    surfaceMix: [
      { label: "Bitumen & Concrete", pct: 48, color: "#4A5564" },
      { label: "Dirt & Sandpit", pct: 34, color: "#D4A76A" },
      { label: "Timber & Lawn", pct: 18, color: "#689F48" },
    ],
    callouts: [
      { icon: "🦆", label: "Ducks & Sandpits", kind: "warning" },
      { icon: "⛵", label: "Shade-Sail Cut", kind: "shortcut" },
      { icon: "⚡", label: "Blue-Pad Shortcut", kind: "shortcut" },
    ],
    minimapSvg: BELVOIR_MINIMAP_SVG,
  },
  {
    id: "wodonga-cbd",
    title: "Wodonga CBD Street Circuit",
    subtitle: "High St → Elgin Blvd → The Cube · 3690",
    routeCode: "CBD GP",
    lengthLabel: "1.12km",
    difficultyLabel: "★★★ STREET SPEC",
    flavourNote: "Full-noise avenues past Mann Central & the Water Tower with two flat-out roundabouts.",
    surfaceMix: [
      { label: "CBD Bitumen", pct: 76, color: "#363E49" },
      { label: "Brick Apexes", pct: 15, color: "#B8553D" },
      { label: "Civic Plaza", pct: 9, color: "#9AA5B1" },
    ],
    callouts: [
      { icon: "🔄", label: "2 Roundabouts", kind: "warning" },
      { icon: "🚧", label: "Roadworks Jump", kind: "feature" },
      { icon: "🏛️", label: "Cube Triple Split", kind: "shortcut" },
    ],
    minimapSvg: WODONGA_CBD_MINIMAP_SVG,
  },
  {
    id: "wodonga-cbd-hd",
    title: "Wodonga CBD — Full 3D Tour",
    subtitle: "8 Streets · High St → South → ALDI → Lawrence",
    routeCode: "3D GRAND TOUR",
    lengthLabel: "3.47km",
    difficultyLabel: "★★★ ENDURANCE",
    flavourNote: "Full-fidelity 3D Wodonga CBD with real shopfronts, 5 roundabouts, 7 jumps & 13 turbo strips.",
    surfaceMix: [
      { label: "CBD Carriageways", pct: 84, color: "#303D4E" },
      { label: "Car-Park Cuts", pct: 11, color: "#8B74B8" },
      { label: "Brick & Kerbs", pct: 5, color: "#C26D47" },
    ],
    callouts: [
      { icon: "🏙️", label: "Full 3D CBD", kind: "feature" },
      { icon: "🔄", label: "5 Roundabouts", kind: "warning" },
      { icon: "🚀", label: "7 Jumps & 13 Boosts", kind: "shortcut" },
    ],
    minimapSvg: WODONGA_CBD_HD_MINIMAP_SVG,
  },
] as const;

export function getWodongaMapCard(trackId: string): WodongaMapCardData {
  return WODONGA_MAP_CARDS.find((m) => m.id === trackId) ?? WODONGA_MAP_CARDS[0];
}

// ---------------------------------------------------------------------------
// Rotating Paddock Ticker Tips (10 Authentic Wodonga / 3690 Tips)
// ---------------------------------------------------------------------------

export const PADDOCK_TICKER_TIPS: readonly string[] = [
  "TIP: Hold W on '2' during the countdown for a full Rocket Start off the line.",
  "LOCAL RULE: Give way to ducks crossing Sumsion Gardens — or jump right over 'em.",
  "SHED WISDOM: Car model & paint are 100% cosmetic — pick your pace on the Shed Dyno.",
  "CBD INTEL: Cut left across The Cube civic plaza to dodge traffic on Hovell St.",
  "DRIFT SCHOOL: Hold SPACE into the Palm Roundabout until sparks glow orange for a Mega Mini-Turbo.",
  "BUNNINGS ALERT: Drop a Snag in Bread right on a blind roundabout exit for maximum chaos.",
  "M31 SPEC: Top Speed tune dominates High St straights — Handling tune owns Belvoir sandpits.",
  "MAGPIE WATCH: Hear the squawk? Save your SPF 50+ Sunblock Shield before it swoops!",
  "LAN NIGHT: Up to 8 mates on the same Wi-Fi — scan the Paddock QR or paste the LAN URL.",
  "BORDER ADVISORY: Drivers arriving from 2640 must indicate when exiting Lawrence St Roundabout.",
];

// ---------------------------------------------------------------------------
// Easter Eggs (M31 Heatwave + Albury/2640 Visitor Tag)
// ---------------------------------------------------------------------------

export const M31_NORMAL_WEATHER = "☀ 24°C · WODONGA 3690 · MAGPIE RISK: LOW";
export const M31_HEATWAVE_WEATHER = "☀ 41°C · MELTING BITUMEN · MAGPIE RISK: EXTREME";
export const ALBURY_VISITOR_TAG = "NSW VISITOR · CHECK YOUR BLINKERS";

export function isAlburyVisitorName(name: string): boolean {
  const cleaned = name.trim().toLowerCase();
  if (!cleaned) return false;
  return /\b(albury|2640|nsw|lavington|thurgoona)\b/i.test(cleaned) || cleaned.includes("albury") || cleaned.includes("2640");
}

// ---------------------------------------------------------------------------
// Post-Race Podium Headlines, Superlatives & The Border Mail Generator
// ---------------------------------------------------------------------------

export interface PodiumHeadline {
  title: string;
  subtitle: string;
  ribbon: string;
}

export function getPodiumHeadline(place: number, _totalRacers: number): PodiumHeadline {
  if (place === 1) {
    return {
      title: "KING OF 3690",
      subtitle: "Free Bunnings snag & bragging rights all the way to the Causeway!",
      ribbon: "1ST PLACE · BORDER CHAMPION",
    };
  }
  if (place === 2) {
    return {
      title: "SILVER ON THE BORDER",
      subtitle: "One more mini-turbo through the roundabout and that trophy was yours.",
      ribbon: "2ND PLACE · PODIUM FINISH",
    };
  }
  if (place === 3) {
    return {
      title: "PODIUM AT SUMSION",
      subtitle: "Champagne (okay, lukewarm Solo) sprayed over the playground fence!",
      ribbon: "3RD PLACE · BRONZE MEDAL",
    };
  }
  return {
    title: "STUCK ON THE CAUSEWAY",
    subtitle: "Peak-hour traffic between Albury & Wodonga — tweak the Shed Dyno and run it back!",
    ribbon: `${ordinal(place).toUpperCase()} PLACE · REMATCH TIME`,
  };
}

export interface PodiumAward {
  label: string;
  icon: string;
}

const SUPERLATIVE_POOL: readonly PodiumAward[] = [
  { icon: "🌴", label: "Palm Roundabout Legend" },
  { icon: "🛣️", label: "Hume Freeway Flyer" },
  { icon: "🌭", label: "Bunnings Snag Menace" },
  { icon: "🪪", label: "Clean VicRoads Record" },
  { icon: "🦆", label: "Sumsion Duck Dodger" },
  { icon: "🏖️", label: "Belvoir Sandpit Surfer" },
  { icon: "🏛️", label: "Cube Plaza Shortcut King" },
  { icon: "🚦", label: "High St Launch Bandit" },
];

export function assignPostRaceSuperlatives(
  results: readonly RaceResultEntry[],
  trackId: PlayableTrackId
): Map<string, PodiumAward> {
  const awards = new Map<string, PodiumAward>();
  const used = new Set<string>();

  const pick = (preferred: readonly string[]): PodiumAward => {
    for (const label of preferred) {
      if (!used.has(label)) {
        const match = SUPERLATIVE_POOL.find((a) => a.label === label);
        if (match) {
          used.add(match.label);
          return match;
        }
      }
    }
    for (const a of SUPERLATIVE_POOL) {
      if (!used.has(a.label)) {
        used.add(a.label);
        return a;
      }
    }
    return SUPERLATIVE_POOL[0];
  };

  for (const r of results) {
    let preferred: string[];
    if (r.place === 1) {
      preferred =
        trackId === "wodonga-cbd" || trackId === "wodonga-cbd-hd"
          ? ["Palm Roundabout Legend", "Hume Freeway Flyer", "Cube Plaza Shortcut King"]
          : ["Hume Freeway Flyer", "Sumsion Duck Dodger", "Belvoir Sandpit Surfer"];
    } else if (r.tuningId === "speed") {
      preferred = ["Hume Freeway Flyer", "High St Launch Bandit", "Palm Roundabout Legend"];
    } else if (r.tuningId === "handling") {
      preferred =
        trackId === "belvoir"
          ? ["Belvoir Sandpit Surfer", "Sumsion Duck Dodger", "Clean VicRoads Record"]
          : ["Palm Roundabout Legend", "Cube Plaza Shortcut King", "Clean VicRoads Record"];
    } else if (r.tuningId === "acceleration") {
      preferred = ["High St Launch Bandit", "Bunnings Snag Menace", "Cube Plaza Shortcut King"];
    } else {
      preferred = ["Clean VicRoads Record", "Bunnings Snag Menace", "Sumsion Duck Dodger"];
    }
    awards.set(r.playerId, pick(preferred));
  }

  return awards;
}

export interface BorderMailStory {
  edition: string;
  headline: string;
  subhead: string;
}

export function buildBorderMailHeadline(
  results: readonly RaceResultEntry[],
  trackId: PlayableTrackId
): BorderMailStory {
  const winner = results[0];
  const runnerUp = results[1];
  const edition = "WODONGA · VIC 3690 · SPECIAL RACING EDITION";

  if (!winner) {
    return {
      edition,
      headline: "CHAOS AT SUMSION AS RC FLEET RETURNS TO PADDOCK",
      subhead: "Local ducks relieved as brushless engines cool down beside Belvoir Lagoon.",
    };
  }

  const carMeta = getWodongaCarMeta(winner.carId);
  const tuneMeta = getWodongaTuningMeta(winner.tuningId);
  const winnerName = winner.name.toUpperCase();
  const venue =
    trackId === "wodonga-cbd-hd"
      ? "WODONGA CBD FULL 3D GRAND TOUR"
      : trackId === "wodonga-cbd"
      ? "HIGH ST & PALM ROUNDABOUT"
      : "BELVOIR PARK";

  let gapClause = "in a dominant flag-to-flag clinic";
  if (runnerUp && winner.finishTimeMs !== null && runnerUp.finishTimeMs !== null) {
    const gapSec = Math.max(0.01, (runnerUp.finishTimeMs - winner.finishTimeMs) / 1000);
    if (gapSec < 1.2) {
      gapClause = `edging out ${runnerUp.name} by a whisker (${gapSec.toFixed(2)}s)`;
    } else {
      gapClause = `putting ${gapSec.toFixed(2)}s on ${runnerUp.name}`;
    }
  }

  const headline = isAlburyVisitorName(winner.name)
    ? `BORDER UPSET: ${winnerName} STEALS ${venue} CROWN FOR NSW!`
    : `${winnerName} SMASHES ${venue} IN ${carMeta.rego} ${carMeta.shortName.toUpperCase()}!`;

  const subhead = `Running ${tuneMeta.nickname}, ${winner.name} blitzed the 3690 grid ${gapClause}.`;

  return { edition, headline, subhead };
}

export function ordinal(n: number): string {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

export function formatRaceTime(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return "DNF";
  const clamped = Math.max(0, Math.round(ms));
  const totalSec = clamped / 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const hundredths = Math.floor((clamped % 1000) / 10);
  return `${mins}:${String(secs).padStart(2, "0")}.${String(hundredths).padStart(2, "0")}`;
}
