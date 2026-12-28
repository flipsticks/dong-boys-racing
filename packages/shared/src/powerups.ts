/**
 * Complete catalog of 24 default arcade power-ups for Dong Boys Racing.
 *
 * Categories:
 *  - speed   (5)
 *  - offense (6)
 *  - trap    (5)
 *  - defense (4)
 *  - chaos   (4)
 * Total: 24 power-ups.
 */

export type PowerUpCategory = "speed" | "offense" | "trap" | "defense" | "chaos";

export type PowerUpTargeting =
  | "self"
  | "forward"
  | "backward"
  | "homing_ahead"
  | "leader"
  | "global_others"
  | "global_all"
  | "drop";

export type PowerUpId =
  // Speed (5)
  | "lipo_turbo"
  | "triple_cell"
  | "nitro_canister"
  | "coil_spring"
  | "aero_wing"
  // Offense (6)
  | "pinecone_cannon"
  | "homing_duck"
  | "pinecone_trio"
  | "park_boomerang"
  | "bottle_rocket"
  | "swooping_magpie"
  // Trap (5)
  | "mud_puddle"
  | "safety_cone"
  | "popup_sprinkler"
  | "gumnut_scatter"
  | "duck_parade"
  // Defense (4)
  | "poly_shield"
  | "rc_magnet"
  | "ghost_frequency"
  | "pit_wrench"
  // Chaos (4)
  | "radio_jammer"
  | "monster_wheels"
  | "micro_shrink"
  | "tele_beacon";

export interface PowerUpDefinition {
  id: PowerUpId;
  name: string;
  category: PowerUpCategory;
  shortDescription: string;
  /** Active effect duration in seconds (0 = instant/projectile). */
  durationSec: number;
  /** Number of uses per pickup. */
  charges: number;
  targeting: PowerUpTargeting;
  /** Key used by `client/src/models` for the floating pickup / world mesh. */
  modelAssetKey: string;
  /** Accent colour hex matching STYLE_GUIDE.md. */
  accentHex: string;
  /**
   * Relative drop weight by race standing:
   *  - front: 1st–2nd place
   *  - mid:   middle of the pack
   *  - back:  trailing racers (comeback balancing)
   */
  placementWeight: {
    front: number;
    mid: number;
    back: number;
  };
}

export const POWERUP_CATALOG: readonly PowerUpDefinition[] = [
  // ---- SPEED (5) ----
  {
    id: "lipo_turbo",
    name: "LiPo Turbo",
    category: "speed",
    shortDescription: "Punchy single burst of RC battery boost.",
    durationSec: 1.6,
    charges: 1,
    targeting: "self",
    modelAssetKey: "pu_lipo_turbo",
    accentHex: "#F59E0B",
    placementWeight: { front: 2, mid: 4, back: 3 },
  },
  {
    id: "triple_cell",
    name: "3S Boost Pack",
    category: "speed",
    shortDescription: "Three mini battery boosts to chain through corners.",
    durationSec: 1.1,
    charges: 3,
    targeting: "self",
    modelAssetKey: "pu_triple_cell",
    accentHex: "#F97316",
    placementWeight: { front: 0, mid: 2, back: 4 },
  },
  {
    id: "nitro_canister",
    name: "Nitrous Can",
    category: "speed",
    shortDescription: "Long sustained top-speed overdrive on the straight.",
    durationSec: 3.8,
    charges: 1,
    targeting: "self",
    modelAssetKey: "pu_nitro_canister",
    accentHex: "#06B6D4",
    placementWeight: { front: 0, mid: 2, back: 5 },
  },
  {
    id: "coil_spring",
    name: "Coil Spring",
    category: "speed",
    shortDescription: "Vault cleanly over traps, logs, or short lake corners.",
    durationSec: 0.7,
    charges: 1,
    targeting: "self",
    modelAssetKey: "pu_coil_spring",
    accentHex: "#84CC16",
    placementWeight: { front: 2, mid: 3, back: 2 },
  },
  {
    id: "aero_wing",
    name: "Aero Wing",
    category: "speed",
    shortDescription: "Temporary giant wing for max grip and off-road speed.",
    durationSec: 5.5,
    charges: 1,
    targeting: "self",
    modelAssetKey: "pu_aero_wing",
    accentHex: "#3B82F6",
    placementWeight: { front: 1, mid: 3, back: 4 },
  },

  // ---- OFFENSE (6) ----
  {
    id: "pinecone_cannon",
    name: "Pinecone Cannon",
    category: "offense",
    shortDescription: "Fires a bouncy park pinecone straight ahead (ricochets off fences).",
    durationSec: 0,
    charges: 1,
    targeting: "forward",
    modelAssetKey: "pu_pinecone_cannon",
    accentHex: "#8D5A36",
    placementWeight: { front: 3, mid: 4, back: 2 },
  },
  {
    id: "homing_duck",
    name: "Homing Duck",
    category: "offense",
    shortDescription: "Rubber duck missile that locks onto the car ahead.",
    durationSec: 0,
    charges: 1,
    targeting: "homing_ahead",
    modelAssetKey: "pu_homing_duck",
    accentHex: "#FACC15",
    placementWeight: { front: 1, mid: 4, back: 4 },
  },
  {
    id: "pinecone_trio",
    name: "Pinecone Trio",
    category: "offense",
    shortDescription: "Three pinecones orbit your car and fire one at a time.",
    durationSec: 0,
    charges: 3,
    targeting: "forward",
    modelAssetKey: "pu_pinecone_trio",
    accentHex: "#A16207",
    placementWeight: { front: 1, mid: 3, back: 3 },
  },
  {
    id: "park_boomerang",
    name: "Park Boomerang",
    category: "offense",
    shortDescription: "Throws a wooden boomerang that sweeps out and returns.",
    durationSec: 0,
    charges: 2,
    targeting: "forward",
    modelAssetKey: "pu_park_boomerang",
    accentHex: "#D97706",
    placementWeight: { front: 2, mid: 3, back: 2 },
  },
  {
    id: "bottle_rocket",
    name: "Bottle Rocket",
    category: "offense",
    shortDescription: "High-speed fizzing rocket with a splashy knockback blast.",
    durationSec: 0,
    charges: 1,
    targeting: "forward",
    modelAssetKey: "pu_bottle_rocket",
    accentHex: "#EF4444",
    placementWeight: { front: 0, mid: 3, back: 4 },
  },
  {
    id: "swooping_magpie",
    name: "Swooping Magpie",
    category: "offense",
    shortDescription: "Iconic Aussie magpie that hunts down 1st place and spins them out.",
    durationSec: 0,
    charges: 1,
    targeting: "leader",
    modelAssetKey: "pu_swooping_magpie",
    accentHex: "#1E293B",
    placementWeight: { front: 0, mid: 1, back: 5 },
  },

  // ---- TRAP (5) ----
  {
    id: "mud_puddle",
    name: "Mud Puddle",
    category: "trap",
    shortDescription: "Drops a slick mud patch that makes trailing cars fishtail.",
    durationSec: 16,
    charges: 1,
    targeting: "drop",
    modelAssetKey: "pu_mud_puddle",
    accentHex: "#6E533E",
    placementWeight: { front: 4, mid: 3, back: 1 },
  },
  {
    id: "safety_cone",
    name: "Safety Cone",
    category: "trap",
    shortDescription: "Plants a chunky park traffic cone that flips careless drivers.",
    durationSec: 20,
    charges: 1,
    targeting: "drop",
    modelAssetKey: "pu_safety_cone",
    accentHex: "#FF5A26",
    placementWeight: { front: 4, mid: 3, back: 1 },
  },
  {
    id: "popup_sprinkler",
    name: "Pop-Up Sprinkler",
    category: "trap",
    shortDescription: "Lawn sprinkler jets water sideways to push rivals off-line.",
    durationSec: 14,
    charges: 1,
    targeting: "drop",
    modelAssetKey: "pu_popup_sprinkler",
    accentHex: "#38BDF8",
    placementWeight: { front: 3, mid: 3, back: 1 },
  },
  {
    id: "gumnut_scatter",
    name: "Gumnut Scatter",
    category: "trap",
    shortDescription: "Drops a fan of three spiky gumnuts behind your bumper.",
    durationSec: 16,
    charges: 1,
    targeting: "drop",
    modelAssetKey: "pu_gumnut_scatter",
    accentHex: "#78716C",
    placementWeight: { front: 3, mid: 3, back: 1 },
  },
  {
    id: "duck_parade",
    name: "Duck Crossing",
    category: "trap",
    shortDescription: "A line of three waddling lake ducks crosses behind you.",
    durationSec: 12,
    charges: 1,
    targeting: "drop",
    modelAssetKey: "pu_duck_parade",
    accentHex: "#FDE047",
    placementWeight: { front: 3, mid: 2, back: 1 },
  },

  // ---- DEFENSE (4) ----
  {
    id: "poly_shield",
    name: "Poly Shield",
    category: "defense",
    shortDescription: "Low-poly icosphere bubble that blocks the next incoming hit.",
    durationSec: 8,
    charges: 1,
    targeting: "self",
    modelAssetKey: "pu_poly_shield",
    accentHex: "#22D3EE",
    placementWeight: { front: 4, mid: 3, back: 2 },
  },
  {
    id: "rc_magnet",
    name: "RC Magnet",
    category: "defense",
    shortDescription: "Pulls nearby dropped pickups and deflects small traps briefly.",
    durationSec: 6,
    charges: 1,
    targeting: "self",
    modelAssetKey: "pu_rc_magnet",
    accentHex: "#DC2626",
    placementWeight: { front: 2, mid: 3, back: 3 },
  },
  {
    id: "ghost_frequency",
    name: "Ghost Frequency",
    category: "defense",
    shortDescription: "Phase out of collisions and ignore mud/cones briefly.",
    durationSec: 4.2,
    charges: 1,
    targeting: "self",
    modelAssetKey: "pu_ghost_frequency",
    accentHex: "#A855F7",
    placementWeight: { front: 1, mid: 3, back: 4 },
  },
  {
    id: "pit_wrench",
    name: "Pit Wrench",
    category: "defense",
    shortDescription: "Instantly clears spin-out, jammer, or shrink debuffs + tiny boost.",
    durationSec: 1.0,
    charges: 1,
    targeting: "self",
    modelAssetKey: "pu_pit_wrench",
    accentHex: "#94A3B8",
    placementWeight: { front: 3, mid: 2, back: 2 },
  },

  // ---- CHAOS (4) ----
  {
    id: "radio_jammer",
    name: "Radio Jammer",
    category: "chaos",
    shortDescription: "Static burst that briefly scrambles rival RC steering (left↔right).",
    durationSec: 3.0,
    charges: 1,
    targeting: "global_others",
    modelAssetKey: "pu_radio_jammer",
    accentHex: "#EC4899",
    placementWeight: { front: 0, mid: 2, back: 4 },
  },
  {
    id: "monster_wheels",
    name: "Monster Wheels",
    category: "chaos",
    shortDescription: "Inflates tires huge — smash rivals aside and ignore off-road drag.",
    durationSec: 6.0,
    charges: 1,
    targeting: "self",
    modelAssetKey: "pu_monster_wheels",
    accentHex: "#10B981",
    placementWeight: { front: 0, mid: 2, back: 4 },
  },
  {
    id: "micro_shrink",
    name: "Micro Shrink",
    category: "chaos",
    shortDescription: "Zaps all other cars down to pocket size with slower top speed.",
    durationSec: 5.0,
    charges: 1,
    targeting: "global_others",
    modelAssetKey: "pu_micro_shrink",
    accentHex: "#8B5CF6",
    placementWeight: { front: 0, mid: 1, back: 5 },
  },
  {
    id: "tele_beacon",
    name: "Tele-Beacon",
    category: "chaos",
    shortDescription: "Swaps track position with the nearest racer ahead of you.",
    durationSec: 0,
    charges: 1,
    targeting: "homing_ahead",
    modelAssetKey: "pu_tele_beacon",
    accentHex: "#14B8A6",
    placementWeight: { front: 0, mid: 1, back: 4 },
  },
];

export const POWERUP_MAP: ReadonlyMap<PowerUpId, PowerUpDefinition> = new Map(
  POWERUP_CATALOG.map((p) => [p.id, p])
);

export function getPowerUpById(id: PowerUpId): PowerUpDefinition {
  const found = POWERUP_MAP.get(id);
  if (!found) {
    throw new Error(`Unknown power-up id: ${id}`);
  }
  return found;
}
