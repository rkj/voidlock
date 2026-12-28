import type { GameRules, MissionTuning } from "@src/shared/campaign_types";
import { MapGeneratorType } from "@src/shared/types";

type PresetDifficulty = GameRules["difficulty"];

const COMMON = {
  mode: "Preset",
  allowTacticalPause: true,
  mapGeneratorType: MapGeneratorType.DenseShip,
  mapGrowthRate: 0.5,
  economyMode: "Open",
  skipPrologue: false,
} as const;

/**
 * The four difficulties of the new-campaign wizard. A preset may also set
 * turnDurationMs, bossHiveHp and bossRoomMaxSteps; none does, so each mission
 * takes the game's constants and has no boss room limit.
 */
const PRESETS: Record<PresetDifficulty, () => GameRules> = {
  // A lost mission can be retried.
  Simulation: () => ({
    ...COMMON,
    difficulty: "Simulation",
    deathRule: "Simulation",
    startingScrap: 1000,
    baseEnemyCount: 2,
    enemyGrowthPerMission: 0.5,
  }),
  // A lost mission wipes the squad; the dead can be revived for credits.
  Clone: () => ({
    ...COMMON,
    difficulty: "Clone",
    deathRule: "Clone",
    startingScrap: 600,
    baseEnemyCount: 3,
    enemyGrowthPerMission: 1.0,
  }),
  // A lost mission wipes the squad; death is permanent.
  Standard: () => ({
    ...COMMON,
    difficulty: "Standard",
    deathRule: "Iron",
    startingScrap: 400,
    baseEnemyCount: 4,
    enemyGrowthPerMission: 1.5,
  }),
  // Any lost mission ends the campaign.
  Ironman: () => ({
    ...COMMON,
    difficulty: "Ironman",
    deathRule: "Iron",
    allowTacticalPause: false,
    startingScrap: 200,
    baseEnemyCount: 5,
    enemyGrowthPerMission: 2.0,
    economyMode: "Limited",
  }),
};

/**
 * Returns a fresh copy of the rules for a difficulty name. Unknown names
 * (including "Normal") get Clone, the normal difficulty.
 */
export function rulesForDifficulty(difficulty: string): GameRules {
  switch (difficulty.toLowerCase()) {
    case "simulation":
      return PRESETS.Simulation();
    case "standard":
    case "iron":
      return PRESETS.Standard();
    case "ironman":
    case "hard":
      return PRESETS.Ironman();
    default:
      return PRESETS.Clone();
  }
}

/**
 * The part of a campaign's rules that its missions are built with, or
 * undefined when they set none.
 */
export function missionTuning(
  rules: MissionTuning | undefined,
): MissionTuning | undefined {
  const { turnDurationMs, bossHiveHp, bossRoomMaxSteps } = rules ?? {};
  const set = Object.entries({
    turnDurationMs,
    bossHiveHp,
    bossRoomMaxSteps,
  }).filter(([, value]) => value !== undefined);
  return set.length > 0 ? Object.fromEntries(set) : undefined;
}
