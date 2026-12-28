/**
 * Car catalog & pre-race tuning presets.
 *
 * Design rule: car model & colour are 100% cosmetic and free to pick.
 * Performance is chosen independently via simple pre-race TuningPresetId.
 */

export type BuiltInCarId = "mx5_nd" | "subaru_xv" | "commodore_2006";
/** Open string union so additional user-requested cars can be registered cleanly. */
export type CarId = BuiltInCarId | (string & {});

export type CarColorId = "red" | "dark_green" | "blue" | "purple" | "orange" | "yellow" | (string & {});

export interface CarColorVariant {
  id: CarColorId;
  label: string;
  /** Primary body paint hex (matte flat-shaded). */
  bodyHex: string;
  /** Secondary trim / accent hex (antenna tip, brake calipers, stripe). */
  accentHex: string;
}

export interface CarDefinition {
  id: CarId;
  displayName: string;
  realWorldRef: string;
  /** Short flavor line for the lobby car selector. */
  tagline: string;
  /** Key used by `client/src/models` to build the mesh. */
  modelAssetKey: string;
  /** Canonical unscaled length in units (before CAR_VISUAL_SCALE). */
  canonicalLength: number;
  /** Canonical unscaled width in units (before CAR_VISUAL_SCALE). */
  canonicalWidth: number;
  /** Canonical unscaled height including roof, excluding whip antenna. */
  canonicalHeight: number;
  defaultColorId: CarColorId;
  colors: CarColorVariant[];
  /** Visual RC modification details expected on the model. */
  rcMods: string[];
}

export const CAR_CATALOG: readonly CarDefinition[] = [
  {
    id: "mx5_nd",
    displayName: "Mazda MX-5 (ND)",
    realWorldRef: "2016+ Mazda MX-5 Miata ND Roadster",
    tagline: "Low-slung open-top roadster with a springy RC whip antenna.",
    modelAssetKey: "car_mx5_nd",
    canonicalLength: 3.92,
    canonicalWidth: 1.74,
    canonicalHeight: 1.24,
    defaultColorId: "red",
    colors: [
      { id: "red", label: "Soul Red", bodyHex: "#C92A2A", accentHex: "#FF5A26" },
      { id: "dark_green", label: "Dark Green", bodyHex: "#174B3A", accentHex: "#D9B85F" },
    ],
    rcMods: ["Rear-mounted flexible RC whip antenna with bright tip"],
  },
  {
    id: "subaru_xv",
    displayName: "Subaru XV",
    realWorldRef: "Subaru XV / Crosstrek Compact Crossover",
    tagline: "Plucky lifted hatch with cladding, roof rails, and an RC whip antenna.",
    modelAssetKey: "car_subaru_xv",
    canonicalLength: 4.46,
    canonicalWidth: 1.80,
    canonicalHeight: 1.60,
    defaultColorId: "yellow",
    colors: [
      { id: "orange", label: "Sunshine Orange", bodyHex: "#EA580C", accentHex: "#FDBA74" },
      { id: "yellow", label: "Sunshine Yellow", bodyHex: "#EAB308", accentHex: "#FEF08A" },
    ],
    rcMods: ["Rear-mounted flexible RC whip antenna with bright tip"],
  },
  {
    id: "commodore_2006",
    displayName: "Holden Commodore (2006)",
    realWorldRef: "2006 Holden Commodore VE sedan",
    tagline: "Broad-shouldered Aussie sedan with a springy RC whip antenna.",
    modelAssetKey: "car_commodore_2006",
    canonicalLength: 4.90,
    canonicalWidth: 1.90,
    canonicalHeight: 1.47,
    defaultColorId: "blue",
    colors: [
      { id: "blue", label: "Blue", bodyHex: "#2859A6", accentHex: "#76B5EC" },
      { id: "purple", label: "Purple", bodyHex: "#673A8A", accentHex: "#C5A2E4" },
    ],
    rcMods: ["Rear-mounted flexible RC whip antenna with bright tip"],
  },
];

export function getCarById(id: CarId): CarDefinition {
  return CAR_CATALOG.find((c) => c.id === id) ?? CAR_CATALOG[0];
}

export function getCarColor(car: CarDefinition, colorId?: CarColorId): CarColorVariant {
  return car.colors.find((c) => c.id === colorId) ?? car.colors.find((c) => c.id === car.defaultColorId) ?? car.colors[0];
}

// ---------------------------------------------------------------------------
// Pre-race Tuning Presets (independent of car model choice)
// ---------------------------------------------------------------------------

export type TuningPresetId = "balanced" | "speed" | "acceleration" | "handling";

export interface TuningPreset {
  id: TuningPresetId;
  label: string;
  description: string;
  /** Visual 1..5 bar ratings for lobby UI. */
  bars: {
    speed: number;
    acceleration: number;
    handling: number;
  };
  /** Physics multipliers applied on top of baseline arcade vehicle stats. */
  multipliers: {
    topSpeed: number;
    acceleration: number;
    handling: number;
    driftGrip: number;
    boostPower: number;
  };
}

export const TUNING_PRESETS: readonly TuningPreset[] = [
  {
    id: "balanced",
    label: "Balanced",
    description: "Reliable all-rounder for learning Belvoir Park.",
    bars: { speed: 3, acceleration: 3, handling: 3 },
    multipliers: {
      topSpeed: 1.0,
      acceleration: 1.0,
      handling: 1.0,
      driftGrip: 1.0,
      boostPower: 1.0,
    },
  },
  {
    id: "speed",
    label: "Top Speed",
    description: "Higher vmax on lakeside straights; wider turns.",
    bars: { speed: 5, acceleration: 2, handling: 2 },
    multipliers: {
      topSpeed: 1.12,
      acceleration: 0.90,
      handling: 0.88,
      driftGrip: 0.92,
      boostPower: 1.10,
    },
  },
  {
    id: "acceleration",
    label: "Acceleration",
    description: "Snappy launches out of hairpins and power-up hits.",
    bars: { speed: 2, acceleration: 5, handling: 3 },
    multipliers: {
      topSpeed: 0.94,
      acceleration: 1.18,
      handling: 1.02,
      driftGrip: 1.0,
      boostPower: 1.06,
    },
  },
  {
    id: "handling",
    label: "Handling",
    description: "Razor turn-in and tight boardwalk drift control.",
    bars: { speed: 2, acceleration: 3, handling: 5 },
    multipliers: {
      topSpeed: 0.95,
      acceleration: 1.02,
      handling: 1.20,
      driftGrip: 1.16,
      boostPower: 1.0,
    },
  },
];

export function getTuningPreset(id: TuningPresetId): TuningPreset {
  return TUNING_PRESETS.find((p) => p.id === id) ?? TUNING_PRESETS[0];
}
