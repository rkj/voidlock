/**
 * `--override key=value` for the balance runners: tries a tuning value without
 * editing the game. docs/spec/balance.md lists the keys and what they cannot
 * reach.
 */
import {
  ArchetypeLibrary,
  DIRECTOR_EXPANSION_ROSTER,
  EnemyArchetypeLibrary,
  EnemyIntroductionRules,
  ItemLibrary,
  WeaponLibrary,
} from "@src/content/libraries";
import { rulesForDifficulty } from "@src/engine/campaign/DifficultyPresets";
import { CAMPAIGN_DEFAULTS } from "@src/engine/config/CampaignDefaults";
import { GAMEPLAY_CONSTANTS } from "@src/engine/config/GameConstants";
import type { GameRules } from "@src/shared/campaign_types";
import { EnemyType } from "@src/shared/types";
import { DIFFICULTIES, type Difficulty } from "./scenario";

/** The preset values that change how a mission or campaign plays. */
const RULE_KEYS = [
  "baseEnemyCount",
  "enemyGrowthPerMission",
  "startingScrap",
  "turnDurationMs",
  "bossHiveHp",
  "bossRoomMaxSteps",
] as const;
type RuleKey = (typeof RULE_KEYS)[number];
const MISSION_KEYS = ["startingPoints", "startingThreatLevel"] as const;

export interface RuleOverride {
  /** Every difficulty when absent. */
  difficulty?: Difficulty;
  key: RuleKey;
  value: number;
}

export interface Overrides {
  /** As given, for the result file. */
  list: string[];
  rules: RuleOverride[];
  mission: { startingPoints?: number; startingThreatLevel?: number };
  playerRules?: number;
  tactics?: Tactics;
}

/** Newer tactics of the reference player, each off unless asked for. */
export interface Tactics {
  /** Carriers stay with the search until every artifact is in hand. */
  holdCarriers?: boolean;
  /** Two shooters are sent to a firing position on a hive once it is seen. */
  rushHive?: boolean;
}

const TACTICS = ["holdCarriers", "rushHive"] as const;

export const NO_OVERRIDES: Overrides = { list: [], rules: [], mission: {} };

/**
 * Libraries and constant groups the game reads each time, so that changing the
 * object changes the game. Undo entries are kept for the tests.
 */
const TABLES: Record<string, object> = {
  constants: GAMEPLAY_CONSTANTS,
  item: ItemLibrary,
  weapon: WeaponLibrary,
  enemy: EnemyArchetypeLibrary,
  archetype: ArchetypeLibrary,
  introduction: EnemyIntroductionRules,
};

/** Copied into plain values when the game loads, or not a balance value. */
const FIXED = [
  "constants.ENGINE.",
  "constants.RECRUITMENT_COST",
  "campaign.VERSION",
  "campaign.STORAGE_KEY",
  "campaign.META_STORAGE_KEY",
];

let undo: (() => void)[] = [];

function setNumber(target: object, path: string[], value: number, key: string) {
  let owner: unknown = target;
  for (const part of path.slice(0, -1)) {
    owner = (owner as Record<string, unknown> | undefined)?.[part];
  }
  const last = path[path.length - 1];
  const record = owner as Record<string, unknown> | undefined;
  if (typeof record?.[last] !== "number") {
    throw new Error(`Unknown override (no such number): ${key}`);
  }
  const old = record[last];
  record[last] = value;
  undo.push(() => (record[last] = old));
}

function parseRule(path: string[], value: number, key: string): RuleOverride {
  const difficulty = DIFFICULTIES.find((d) => d === path[0]);
  const name = RULE_KEYS.find((k) => k === path[difficulty ? 1 : 0]);
  if (!name || path.length !== (difficulty ? 2 : 1)) {
    throw new Error(`Unknown override: ${key}`);
  }
  return { difficulty, key: name, value };
}

function applyOne(pair: string, into: Overrides): void {
  const [key, raw, ...rest] = pair.split("=");
  const value = Number(raw);
  if (!raw || rest.length > 0 || !Number.isFinite(value)) {
    throw new Error(`Invalid --override (want key=number): ${pair}`);
  }
  if (FIXED.some((f) => key.startsWith(f))) {
    throw new Error(`Cannot be overridden without editing the game: ${key}`);
  }
  const [root, ...path] = key.split(".");
  if (root === "rules") {
    into.rules.push(parseRule(path, value, key));
  } else if (root === "mission") {
    const name = MISSION_KEYS.find((k) => k === path.join("."));
    if (!name) throw new Error(`Unknown override: ${key}`);
    into.mission[name] = value;
  } else if (root === "player") {
    const name = path.join(".");
    const tactic = TACTICS.find((t) => t === name);
    if ((value !== 0 && value !== 1) || (name !== "rules" && !tactic)) {
      throw new Error(
        `Unknown override: ${key} (player.rules|${TACTICS.join("|")}=0|1)`,
      );
    }
    if (tactic) into.tactics = { ...into.tactics, [tactic]: value === 1 };
    else into.playerRules = value;
  } else if (root === "roster") {
    const type = Object.values(EnemyType).find((t) => t === path.join("."));
    if (!type || !EnemyIntroductionRules[type] || value !== 1) {
      throw new Error(`Unknown override: ${key} (roster.<new enemy>=1)`);
    }
    const roster = DIRECTOR_EXPANSION_ROSTER as EnemyType[];
    if (!roster.includes(type)) {
      roster.push(type);
      undo.push(() => roster.splice(roster.indexOf(type), 1));
    }
  } else if (
    key === "introduction.breacher.elite" &&
    (value === 0 || value === 1)
  ) {
    const rule = EnemyIntroductionRules[EnemyType.Breacher];
    if (!rule) throw new Error(`Unknown override: ${key}`);
    const old = rule.elite;
    rule.elite = value === 1;
    undo.push(() => (rule.elite = old));
  } else if (root === "campaign" && path.length === 1) {
    setNumber(CAMPAIGN_DEFAULTS, path, value, key);
  } else if (TABLES[root] && path.length === 2) {
    setNumber(TABLES[root], path, value, key);
  } else {
    throw new Error(`Unknown override: ${key}`);
  }
}

/** Changes the game's tables in this process and returns the rest. */
export function applyOverrides(pairs: readonly string[] = []): Overrides {
  const into: Overrides = { list: [...pairs], rules: [], mission: {} };
  for (const pair of pairs) applyOne(pair, into);
  return into;
}

/** Puts the tables back. */
export function resetOverrides(): void {
  for (const step of undo.reverse()) step();
  undo = [];
}

export function ruleValues(
  difficulty: Difficulty,
  overrides: Overrides,
): Partial<Pick<GameRules, RuleKey>> {
  const values: Partial<Pick<GameRules, RuleKey>> = {};
  // A value for one difficulty beats one for all of them
  const ordered = [...overrides.rules].sort(
    (a, b) => Number(!!a.difficulty) - Number(!!b.difficulty),
  );
  for (const rule of ordered) {
    if (rule.difficulty && rule.difficulty !== difficulty) continue;
    values[rule.key] = rule.value;
  }
  return values;
}

export function rulesWith(
  difficulty: Difficulty,
  overrides: Overrides,
): GameRules {
  return {
    ...rulesForDifficulty(difficulty),
    ...ruleValues(difficulty, overrides),
  };
}
