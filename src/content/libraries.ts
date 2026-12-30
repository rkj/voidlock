import {
  ArchetypeSchema,
  EnemyArchetypeSchema,
  ItemSchema,
  WeaponSchema,
} from "@src/shared/schemas/libraries";
import type { Archetype } from "@src/shared/types/units";
import { AIProfile, EnemyType } from "@src/shared/types/units";
import type { Item, Weapon } from "@src/shared/types/items";

// --- Archetype Library ---
const rawArchetypeLibrary = {
  assault: {
    id: "assault",
    name: "Assault",
    baseHp: 100,
    damage: 20,
    fireRate: 600,
    accuracy: 95,
    soldierAim: 90,
    attackRange: 10,
    speed: 20,
    aiProfile: AIProfile.RUSH,
    leftHand: "combat_knife",
    rightHand: "pulse_rifle",
  },
  medic: {
    id: "medic",
    name: "Medic",
    baseHp: 80,
    damage: 15,
    fireRate: 500,
    accuracy: 85,
    soldierAim: 80,
    attackRange: 6,
    speed: 25,
    aiProfile: AIProfile.RETREAT,
    leftHand: "combat_knife",
    rightHand: "pistol",
  },
  scout: {
    id: "scout",
    name: "Scout",
    baseHp: 80,
    damage: 15,
    fireRate: 400,
    accuracy: 90,
    soldierAim: 85,
    attackRange: 8,
    speed: 30,
    aiProfile: AIProfile.RETREAT,
    leftHand: "combat_knife",
    rightHand: "pistol",
  },
  heavy: {
    id: "heavy",
    name: "Heavy",
    baseHp: 120,
    damage: 40,
    fireRate: 1000,
    accuracy: 75,
    soldierAim: 70,
    attackRange: 4,
    speed: 15,
    aiProfile: AIProfile.STAND_GROUND,
    leftHand: "thunder_hammer",
    rightHand: "shotgun",
  },
  sniper: {
    id: "sniper",
    name: "Sniper",
    baseHp: 80,
    damage: 60,
    fireRate: 2000,
    accuracy: 95,
    soldierAim: 90,
    attackRange: 15,
    speed: 20,
    aiProfile: AIProfile.STAND_GROUND,
    leftHand: "combat_knife",
    rightHand: "sniper_rifle",
  },
  demolitionist: {
    id: "demolitionist",
    name: "Demolitionist",
    baseHp: 110,
    damage: 25,
    fireRate: 100,
    accuracy: 75,
    soldierAim: 70,
    attackRange: 3,
    speed: 18,
    aiProfile: AIProfile.RUSH,
    leftHand: "combat_knife",
    rightHand: "flamer",
  },
  vip: {
    id: "vip",
    name: "VIP",
    baseHp: 100,
    damage: 0,
    fireRate: 0,
    accuracy: 50,
    soldierAim: 50,
    attackRange: 0,
    speed: 22,
    aiProfile: AIProfile.RETREAT,
  },
};

// --- Enemy Archetype Library ---
const rawEnemyArchetypeLibrary = {
  [EnemyType.Tutorial]: {
    type: EnemyType.Tutorial,
    // Ten rifle hits: the fight lasts long enough to be paused and watched
    hp: 200,
    damage: 5,
    fireRate: 1000,
    accuracy: 30,
    attackRange: 1,
    speed: 20,
    ai: "Melee" as const,
  },
  [EnemyType.XenoMite]: {
    type: EnemyType.XenoMite,
    hp: 50,
    damage: 15,
    fireRate: 400,
    accuracy: 50,
    attackRange: 1,
    speed: 30,
    ai: "Melee" as const,
  },
  [EnemyType.WarriorDrone]: {
    type: EnemyType.WarriorDrone,
    hp: 100,
    damage: 35,
    fireRate: 800,
    accuracy: 75,
    attackRange: 1,
    speed: 24,
    ai: "Melee" as const,
  },
  [EnemyType.PraetorianGuard]: {
    type: EnemyType.PraetorianGuard,
    hp: 600,
    damage: 80,
    fireRate: 1500,
    accuracy: 85,
    attackRange: 1,
    speed: 18,
    ai: "Melee" as const,
  },
  [EnemyType.SpitterAcid]: {
    type: EnemyType.SpitterAcid,
    hp: 120,
    damage: 30,
    fireRate: 1200,
    accuracy: 90,
    attackRange: 6,
    speed: 28,
    ai: "Ranged" as const,
  },
  [EnemyType.SwarmMelee]: {
    type: EnemyType.SwarmMelee,
    hp: 50,
    damage: 15,
    fireRate: 800,
    accuracy: 50,
    attackRange: 1,
    speed: 30,
    ai: "Melee" as const,
  },
  [EnemyType.Hive]: {
    type: EnemyType.Hive,
    hp: 1200,
    damage: 0,
    fireRate: 1000,
    accuracy: 100,
    attackRange: 0,
    speed: 0,
    ai: "Melee" as const,
  },
  [EnemyType.Lurker]: {
    type: EnemyType.Lurker,
    hp: 70,
    damage: 25,
    fireRate: 900,
    accuracy: 75,
    attackRange: 1,
    speed: 36,
    ai: "Ambush" as const,
  },
  [EnemyType.AcidMarksman]: {
    type: EnemyType.AcidMarksman,
    hp: 90,
    damage: 45,
    fireRate: 2200,
    accuracy: 85,
    attackRange: 8,
    speed: 20,
    ai: "Marksman" as const,
  },
  [EnemyType.BroodTender]: {
    type: EnemyType.BroodTender,
    hp: 80,
    damage: 10,
    fireRate: 1200,
    accuracy: 60,
    attackRange: 3,
    speed: 25,
    ai: "Tender" as const,
  },
  [EnemyType.Breacher]: {
    type: EnemyType.Breacher,
    hp: 220,
    damage: 40,
    fireRate: 1400,
    accuracy: 80,
    attackRange: 1,
    speed: 20,
    ai: "Breach" as const,
  },
  [EnemyType.SignalLeech]: {
    type: EnemyType.SignalLeech,
    hp: 65,
    damage: 12,
    fireRate: 700,
    accuracy: 70,
    attackRange: 2,
    speed: 34,
    ai: "Leech" as const,
  },
  // Added 4 missing entries
  [EnemyType.Boss]: {
    type: EnemyType.Boss,
    hp: 800,
    damage: 60,
    fireRate: 1000,
    accuracy: 80,
    attackRange: 1,
    speed: 20,
    ai: "Melee" as const,
  },
  [EnemyType.AlienScout]: {
    type: EnemyType.AlienScout,
    hp: 60,
    damage: 10,
    fireRate: 500,
    accuracy: 70,
    attackRange: 4,
    speed: 32,
    ai: "Ranged" as const,
  },
  [EnemyType.Grunt]: {
    type: EnemyType.Grunt,
    hp: 80,
    damage: 15,
    fireRate: 800,
    accuracy: 60,
    attackRange: 5,
    speed: 20,
    ai: "Ranged" as const,
  },
  [EnemyType.Melee]: {
    type: EnemyType.Melee,
    hp: 75,
    damage: 20,
    fireRate: 600,
    accuracy: 65,
    attackRange: 1,
    speed: 26,
    ai: "Melee" as const,
  },
};

// --- Item Library ---
const rawItemLibrary = {
  frag_grenade: {
    id: "frag_grenade",
    name: "Frag Grenade",
    type: "Active" as const,
    description: "Anti-personnel explosive with a moderate blast radius.",
    action: "Grenade" as const,
    cost: 15,
  },
  medkit: {
    id: "medkit",
    name: "Medkit",
    type: "Active" as const,
    description: "Portable medical supplies to treat injuries in the field.",
    action: "Heal" as const,
    healAmount: 50,
    cost: 10,
  },
  stimpack: {
    id: "stimpack",
    name: "Stimpack",
    type: "Active" as const,
    description:
      "A single-use chemical stimulant that provides instant minor healing.",
    action: "Heal" as const,
    healAmount: 25,
    cost: 5,
  },
  mine: {
    id: "mine",
    name: "Landmine",
    type: "Active" as const,
    description: "Proximity-detonated explosive. Good for covering retreats.",
    action: "Mine" as const,
    cost: 15,
  },
  scanner: {
    id: "scanner",
    name: "Scanner",
    type: "Active" as const,
    description: "Reveals enemies and objectives through fog of war.",
    action: "Scanner" as const,
    cost: 20,
  },
  autocannon: {
    id: "autocannon",
    name: "Auto Cannon",
    type: "Active" as const,
    description: "Basic deployable sentry turret. Reliable and cheap.",
    action: "Sentry" as const,
    damage: 10,
    fireRate: 500,
    accuracy: 60,
    range: 6,
    cost: 25,
  },
  sentry_mk1: {
    id: "sentry_mk1",
    name: "Auto Cannon Mk1",
    type: "Active" as const,
    description: "Basic deployable sentry turret. Reliable and cheap.",
    action: "Sentry" as const,
    damage: 10,
    fireRate: 500,
    accuracy: 60,
    range: 6,
    cost: 25,
  },
  sentry_mk2: {
    id: "sentry_mk2",
    name: "Auto Cannon Mk2",
    type: "Active" as const,
    description: "Upgraded turret with improved rate of fire and accuracy.",
    action: "Sentry" as const,
    damage: 12,
    fireRate: 350,
    accuracy: 75,
    range: 8,
    cost: 45,
  },
  sentry_heavy: {
    id: "sentry_heavy",
    name: "Heavy Auto Cannon",
    type: "Active" as const,
    description: "Massive deployable turret firing high-caliber shells.",
    action: "Sentry" as const,
    damage: 35,
    fireRate: 1000,
    accuracy: 85,
    range: 12,
    cost: 75,
  },
  combat_boots: {
    id: "combat_boots",
    name: "Combat Boots",
    type: "Passive" as const,
    description: "Standard issue tactical footwear.",
    speedBonus: 5,
    cost: 20,
  },
  mag_lev_boots: {
    id: "mag_lev_boots",
    name: "Mag-Lev Boots",
    type: "Passive" as const,
    description:
      "Advanced boots that reduce friction, significantly increasing movement speed.",
    speedBonus: 10,
    cost: 50,
  },
  light_recon: {
    id: "light_recon",
    name: "Light Recon Armor",
    type: "Passive" as const,
    description:
      "Lightweight plating that provides protection without sacrificing mobility.",
    hpBonus: 50,
    speedBonus: 2,
    cost: 20,
  },
  heavy_plate: {
    id: "heavy_plate",
    name: "Heavy Plate Armor",
    type: "Passive" as const,
    description:
      "Thick ceramic plating. Provides massive HP but slows the user and slightly impairs aim.",
    hpBonus: 100,
    speedBonus: -5,
    accuracyBonus: -10,
    cost: 50,
  },
  artifact_heavy: {
    id: "artifact_heavy",
    name: "Heavy Artifact",
    type: "Passive" as const,
    description:
      "A heavy alien artifact. Its weight and strange energy fields significantly slow the carrier and impair their aim.",
    speedBonus: -3,
    accuracyBonus: -15,
    cost: 0,
  },
  scrap_crate: {
    id: "scrap_crate",
    name: "Credit Crate",
    type: "Passive" as const,
    description: "A crate filled with valuable industrial credits and components.",
    cost: 0,
  },
};

// --- Weapon Library ---
const rawWeaponLibrary = {
  combat_knife: {
    id: "combat_knife",
    name: "Combat Knife",
    type: "Melee" as const,
    description: "A reliable blade for close-quarters combat.",
    damage: 15,
    fireRate: 400,
    accuracy: 10,
    range: 1,
    cost: 0,
  },
  power_sword: {
    id: "power_sword",
    name: "Power Sword",
    type: "Melee" as const,
    description: "Energized blade that shears through armor with ease.",
    damage: 35,
    fireRate: 800,
    accuracy: 15,
    range: 1,
    cost: 25,
  },
  thunder_hammer: {
    id: "thunder_hammer",
    name: "Thunder Hammer",
    type: "Melee" as const,
    description: "A massive hammer that releases a kinetic blast upon impact.",
    damage: 80,
    fireRate: 1500,
    accuracy: 5,
    range: 1,
    cost: 40,
  },
  pistol: {
    id: "pistol",
    name: "Pistol",
    type: "Ranged" as const,
    description: "Standard semi-automatic sidearm.",
    damage: 15,
    fireRate: 500,
    accuracy: 0,
    range: 6,
    cost: 10,
  },
  pulse_rifle: {
    id: "pulse_rifle",
    name: "Pulse Rifle",
    type: "Ranged" as const,
    description: "Versatile assault rifle with good range and rate of fire.",
    damage: 20,
    fireRate: 600,
    accuracy: 5,
    range: 10,
    cost: 20,
  },
  shotgun: {
    id: "shotgun",
    name: "Shotgun",
    type: "Ranged" as const,
    description: "Devastating at short range, but quickly loses effectiveness.",
    damage: 40,
    fireRate: 1000,
    accuracy: -10,
    range: 4,
    cost: 25,
  },
  sniper_rifle: {
    id: "sniper_rifle",
    name: "Sniper Rifle",
    type: "Ranged" as const,
    description: "High-precision long-range rifle. Slow but deadly.",
    damage: 60,
    fireRate: 2000,
    accuracy: 20,
    range: 15,
    cost: 40,
  },
  flamer: {
    id: "flamer",
    name: "Flamer",
    type: "Ranged" as const,
    description:
      "Projects a stream of liquid fire. Inaccurate but fast firing.",
    damage: 25,
    fireRate: 100,
    accuracy: -5,
    range: 3,
    cost: 35,
  },
};

// --- Module-Load Validation ---
for (const [id, value] of Object.entries(rawArchetypeLibrary)) {
  const result = ArchetypeSchema.safeParse(value);
  if (!result.success) {
    throw new Error(`Validation failed for ArchetypeLibrary [${id}]: ${result.error.message}`);
  }
}

for (const [id, value] of Object.entries(rawEnemyArchetypeLibrary)) {
  const result = EnemyArchetypeSchema.safeParse(value);
  if (!result.success) {
    throw new Error(`Validation failed for EnemyArchetypeLibrary [${id}]: ${result.error.message}`);
  }
}

for (const [id, value] of Object.entries(rawItemLibrary)) {
  const result = ItemSchema.safeParse(value);
  if (!result.success) {
    throw new Error(`Validation failed for ItemLibrary [${id}]: ${result.error.message}`);
  }
}

for (const [id, value] of Object.entries(rawWeaponLibrary)) {
  const result = WeaponSchema.safeParse(value);
  if (!result.success) {
    throw new Error(`Validation failed for WeaponLibrary [${id}]: ${result.error.message}`);
  }
}

export const ArchetypeLibrary = rawArchetypeLibrary as { [id: string]: Archetype };
export const EnemyArchetypeLibrary = rawEnemyArchetypeLibrary as {
  [id: string]: {
    type: EnemyType;
    hp: number;
    damage: number;
    fireRate: number;
    accuracy: number;
    attackRange: number;
    speed: number;
    ai: "Melee" | "Ranged" | "Ambush" | "Marksman" | "Tender" | "Breach" | "Leech";
  };
};
/**
 * When the Director may bring in one of the newer enemies: its wave cost (also
 * its difficulty), the first campaign rank (zero-based) and threat level it
 * appears at, and how many may be alive at once.
 */
export type EnemyIntroductionRule = {
  cost: number;
  minRank: number;
  minThreat: number;
  maxAlive: number;
  /** Also appears at Elite nodes, whatever the rank. */
  elite?: boolean;
  /** Only comes when the squad carries a sentry. */
  needsSentry?: boolean;
};

export const EnemyIntroductionRules: {
  [type: string]: EnemyIntroductionRule | undefined;
} = {
  [EnemyType.Lurker]: { cost: 3, minRank: 2, minThreat: 30, maxAlive: 1 },
  [EnemyType.AcidMarksman]: { cost: 3, minRank: 3, minThreat: 40, maxAlive: 1 },
  [EnemyType.BroodTender]: { cost: 3, minRank: 4, minThreat: 50, maxAlive: 1 },
  [EnemyType.Breacher]: {
    cost: 4,
    minRank: 5,
    minThreat: 60,
    maxAlive: 1,
    elite: false,
  },
  [EnemyType.SignalLeech]: {
    cost: 2,
    minRank: 5,
    minThreat: 60,
    maxAlive: 1,
    needsSentry: true,
  },
};

/** Standard Director types in threat order, with the broadest tier last. */
export const DIRECTOR_STANDARD_ROSTER = [
  EnemyType.XenoMite,
  EnemyType.WarriorDrone,
  EnemyType.SpitterAcid,
  EnemyType.PraetorianGuard,
  EnemyType.SwarmMelee,
] as const;

/**
 * The newer enemies enabled in the Director’s default roster.
 */
export const DIRECTOR_EXPANSION_ROSTER: readonly EnemyType[] = [
  EnemyType.Lurker,
  EnemyType.AcidMarksman,
  EnemyType.Breacher,
  EnemyType.SignalLeech,
];

export const ItemLibrary = rawItemLibrary as { [id: string]: Item };
export const WeaponLibrary = rawWeaponLibrary as { [id: string]: Weapon };
