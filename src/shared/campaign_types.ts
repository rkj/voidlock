import type { MapGeneratorType } from "./types";

import { z } from "zod";
import {
  CampaignDifficultySchema,
  GameRulesSchema,
  CampaignSoldierSchema,
  CampaignNodeTypeSchema,
  CampaignNodeStatusSchema,
  CampaignNodeSchema,
  SoldierMissionResultSchema,
  MissionReportSchema,
  CampaignSummarySchema,
  MetaStatsSchema,
  CampaignStateSchema,
} from "./schemas/campaign";
export { CampaignStateSchema };

/**
 * Difficulty presets for the campaign.
 */
export type CampaignDifficulty = z.infer<typeof CampaignDifficultySchema>;

/**
 * Difficulty and gameplay settings for the campaign.
 */
export type GameRules = z.infer<typeof GameRulesSchema>;

/**
 * The rules a single mission is built and run with. They go with the mission
 * into its saved config and replay.
 */
export type MissionTuning = Pick<
  GameRules,
  "turnDurationMs" | "bossHiveHp" | "bossRoomMaxSteps"
> & { eventAmbush?: boolean };

/**
 * Advanced rule overrides for starting a new campaign.
 */
export interface CampaignOverrides {
  deathRule?: "Iron" | "Clone" | "Simulation";
  allowTacticalPause?: boolean;
  mapGeneratorType?: MapGeneratorType;
  startingScrap?: number;
  mapGrowthRate?: number;
  baseEnemyCount?: number;
  enemyGrowthPerMission?: number;
  economyMode?: "Open" | "Limited";
  skipPrologue?: boolean;
  customSeed?: number;
}

/**
 * Persistent data for a soldier in the campaign roster.
 */
export type CampaignSoldier = z.infer<typeof CampaignSoldierSchema>;

/**
 * Represents a node on the campaign sector map.
 */
export type CampaignNodeType = z.infer<typeof CampaignNodeTypeSchema>;

/**
 * Represents a node on the campaign sector map.
 */
export type CampaignNodeStatus = z.infer<typeof CampaignNodeStatusSchema>;

/**
 * A node in the Sector Map DAG.
 */
export type CampaignNode = z.infer<typeof CampaignNodeSchema>;

/**
 * Result of a single soldier's performance in a mission.
 */
export type SoldierMissionResult = z.infer<typeof SoldierMissionResultSchema>;

/**
 * A detailed report of a completed mission.
 */
export type MissionReport = z.infer<typeof MissionReportSchema>;

/**
 * The root object for a campaign run's state.
 */
export type CampaignState = z.infer<typeof CampaignStateSchema>;

/**
 * A brief summary of a campaign for listing purposes.
 */
export type CampaignSummary = z.infer<typeof CampaignSummarySchema>;

/**
 * Global statistics tracked across all campaigns.
 */
export type MetaStats = z.infer<typeof MetaStatsSchema>;

/**
 * A choice within a narrative event.
 */
export interface EventChoice {
  label: string;
  description?: string;
  cost?: {
    scrap?: number;
    intel?: number;
  };
  reward?: {
    scrap?: number;
    intel?: number;
    recruit?: boolean;
  };
  risk?: {
    chance: number; // 0.0 to 1.0
    damage?: number; // Damage to a random soldier (0.0 to 1.0 of max HP)
    ambush?: boolean; // Triggers a combat mission
  };
}

/**
 * Definition of a narrative event.
 */
export interface CampaignEventDefinition {
  id: string;
  title: string;
  text: string;
  choices: EventChoice[];
}

/**
 * XP required to reach each level.
 * Level 1: 0-99
 * Level 2: 100-249
 * Level 3: 250-499
 * Level 4: 500-999
 * Level 5: 1000+
 */
export const XP_THRESHOLDS = [0, 100, 250, 500, 1000];

export const STAT_BOOSTS = {
  hpPerLevel: 20,
  aimPerLevel: 5,
};

/**
 * Calculates the level for a given amount of XP.
 */
export function calculateLevel(xp: number): number {
  for (let i = XP_THRESHOLDS.length - 1; i >= 0; i--) {
    if (xp >= XP_THRESHOLDS[i]) {
      return i + 1;
    }
  }
  return 1;
}

/**
 * Calculates the map dimensions based on rank and growth rate.
 */
export function calculateMapSize(rank: number, growthRate: number): number {
  const BASE_SIZE = 6;
  const CAP = 12;
  return Math.min(CAP, BASE_SIZE + Math.floor(rank * growthRate));
}

/**
 * Calculates the number of spawn points based on map size.
 */
export function calculateSpawnPoints(mapSize: number): number {
  return 1 + Math.floor((mapSize - 6) / 2);
}

/**
 * Ends the id of the first mission after the tutorial. The id is how the engine,
 * a resumed mission and a replay know the mission is that one (voidlock-tps6g).
 */
export const INTRO_NODE_SUFFIX = "-intro";

export function isIntroNodeId(nodeId: string | undefined): boolean {
  return nodeId?.endsWith(INTRO_NODE_SUFFIX) ?? false;
}
