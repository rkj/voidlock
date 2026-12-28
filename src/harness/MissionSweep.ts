/**
 * Mission sweep: difficulty x campaign stage x mission type x map size x
 * player, on paired seeds. See docs/spec/balance.md.
 *
 *   tsx --tsconfig ./tsconfig.json src/harness/MissionSweep.ts --out m.json
 *   ... --shard 0/4 --out s0.json   and   ... --merge s0.json s1.json --out m.json
 */
import { missionTuning } from "@src/engine/campaign/DifficultyPresets";
import { parseArgs } from "node:util";
import { RosterManager } from "@src/engine/campaign/RosterManager";
import { calculateMapSize } from "@src/shared/campaign_types";
import { Logger, LogLevel } from "@src/shared/Logger";
import { PRNG } from "@src/shared/PRNG";
import { MissionType } from "@src/shared/types";
import {
  commitHash,
  isMain,
  listOf,
  parseShard,
  positiveInt,
  readJson,
  writeJson,
} from "./cli";
import {
  DEFAULT_MAX_SIM_MS,
  runMission,
  type MissionOutcomeData,
  type MissionSpec,
} from "./MissionRun";
import {
  DIFFICULTIES,
  LOADOUT,
  PLAYERS,
  mergeShards,
  parseLoadout,
  spreadSeed,
  squadFrom,
  type Difficulty,
} from "./scenario";
import { applyOverrides, NO_OVERRIDES, rulesWith } from "./overrides";
import type { PlayerName } from "./TacticalPlayer";

export const STAGES = ["opening", "middle", "late", "boss"] as const;
export type Stage = (typeof STAGES)[number];
export const MISSIONS = [
  MissionType.Default,
  MissionType.RecoverIntel,
  MissionType.DestroyHive,
  MissionType.ExtractArtifacts,
  MissionType.EscortVIP,
] as const;

/** A short campaign (growth 1.0) has ranks 0..6; the boss holds the last. */
export const STAGE_RANKS: Record<"short" | "long", Record<Stage, number>> = {
  short: { opening: 0, middle: 2, late: 4, boss: 6 },
  long: { opening: 0, middle: 4, late: 8, boss: 12 },
};
export const GROWTH_RATE = { short: 1.0, long: 0.5 } as const;

export interface SweepCase {
  difficulty: Difficulty;
  stage: Stage;
  mission: MissionType;
  size: number;
  depth: number;
  seed: number;
  player: PlayerName;
}

export type SweepResult = SweepCase & MissionOutcomeData;

export interface SweepOptions {
  seed: number;
  /** Seeds per difficulty, stage and mission type. */
  seeds: number;
  bossSeeds: number;
  length: "short" | "long";
  difficulties: readonly Difficulty[];
  stages: readonly Stage[];
  missions: readonly MissionType[];
  players: readonly PlayerName[];
  sizes?: number[];
}

export const DEFAULT_SWEEP: SweepOptions = {
  seed: 1000,
  seeds: 32,
  bossSeeds: 16,
  length: "short",
  difficulties: DIFFICULTIES,
  stages: STAGES,
  missions: MISSIONS,
  players: PLAYERS,
};

/** The seed of a case depends on neither difficulty nor player: they pair. */
export function sweepCases(options: SweepOptions): SweepCase[] {
  const cases: SweepCase[] = [];
  for (const stage of options.stages) {
    const boss = stage === "boss";
    // The boss node has no mission type of its own; the game launches it as this
    const missions: readonly MissionType[] = boss
      ? [MissionType.RecoverIntel]
      : options.missions;
    const depth = STAGE_RANKS[options.length][stage];
    const sizes = options.sizes ?? [
      calculateMapSize(depth, GROWTH_RATE[options.length]),
    ];
    for (const mission of missions) {
      for (const size of sizes) {
        for (let i = 0; i < (boss ? options.bossSeeds : options.seeds); i++) {
          const seed = spreadSeed(
            options.seed,
            STAGES.indexOf(stage),
            MISSIONS.findIndex((m) => m === mission),
            i,
          );
          for (const difficulty of options.difficulties) {
            for (const player of options.players) {
              cases.push({
                difficulty,
                stage,
                mission,
                size,
                depth,
                seed,
                player,
              });
            }
          }
        }
      }
    }
  }
  return cases;
}

export function missionSpec(
  c: SweepCase,
  overrides = NO_OVERRIDES,
  loadout: Record<string, number> = LOADOUT,
): MissionSpec {
  const rules = rulesWith(c.difficulty, overrides);
  return {
    ...overrides.mission,
    seed: c.seed,
    mission: c.mission,
    node: c.stage === "boss" ? "Boss" : "Combat",
    size: c.size,
    depth: c.depth,
    generator: rules.mapGeneratorType,
    baseEnemyCount: rules.baseEnemyCount,
    enemyGrowthPerMission: rules.enemyGrowthPerMission,
    tuning: missionTuning(rules),
    bonusLootCount: 0,
    squad: squadFrom(
      RosterManager.generateInitialRoster(new PRNG(c.seed)),
      loadout,
    ),
    player: c.player,
    playerRules: overrides.playerRules,
    tactics: overrides.tactics,
  };
}

export function runSweep(
  cases: SweepCase[],
  maxSimMs = DEFAULT_MAX_SIM_MS,
  overrides = NO_OVERRIDES,
  loadout: Record<string, number> = LOADOUT,
): SweepResult[] {
  return cases.map((c) => ({
    ...c,
    ...runMission(missionSpec(c, overrides, loadout), maxSimMs).data,
  }));
}

export interface SweepFile {
  commit: string;
  maxSimMs: number;
  overrides?: string[];
  loadout?: Record<string, number>;
  results: SweepResult[];
}

export function isSweepFile(value: unknown): value is SweepFile {
  return (
    typeof value === "object" &&
    value !== null &&
    "commit" in value &&
    "results" in value
  );
}

function main(): void {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    options: {
      seed: { type: "string" },
      seeds: { type: "string" },
      "boss-seeds": { type: "string" },
      length: { type: "string" },
      difficulties: { type: "string" },
      stages: { type: "string" },
      missions: { type: "string" },
      players: { type: "string" },
      sizes: { type: "string" },
      override: { type: "string", multiple: true },
      loadout: { type: "string" },
      "max-minutes": { type: "string" },
      shard: { type: "string" },
      merge: { type: "boolean" },
      commit: { type: "string" },
      out: { type: "string" },
    },
  });
  Logger.setLevel(LogLevel.ERROR);

  if (values.merge) {
    const files = positionals.map((file) => {
      const parsed = readJson(file);
      if (!isSweepFile(parsed)) throw new Error(`Not a sweep file: ${file}`);
      return parsed;
    });
    const settings = files.map((f) =>
      JSON.stringify([f.commit, f.overrides, f.loadout]),
    );
    if (new Set(settings).size !== 1)
      throw new Error("Shards of different commits or settings");
    writeJson(
      { ...files[0], results: mergeShards(files.map((f) => f.results)) },
      values.out,
    );
    return;
  }

  const length = values.length ?? "short";
  if (length !== "short" && length !== "long")
    throw new Error(`Invalid --length: ${length}`);
  let cases = sweepCases({
    seed: positiveInt(values.seed, DEFAULT_SWEEP.seed, "seed"),
    seeds: positiveInt(values.seeds, DEFAULT_SWEEP.seeds, "seeds"),
    bossSeeds: positiveInt(
      values["boss-seeds"],
      DEFAULT_SWEEP.bossSeeds,
      "boss-seeds",
    ),
    length,
    difficulties: listOf(values.difficulties, DIFFICULTIES, "difficulties"),
    stages: listOf(values.stages, STAGES, "stages"),
    missions: listOf(values.missions, MISSIONS, "missions"),
    players: listOf(values.players, PLAYERS, "players"),
    sizes: values.sizes?.split(",").map((s) => positiveInt(s, 0, "sizes")),
  });
  if (values.shard) {
    const { index, count } = parseShard(values.shard);
    cases = cases.filter((_, i) => i % count === index);
  }
  const maxSimMs =
    positiveInt(
      values["max-minutes"],
      DEFAULT_MAX_SIM_MS / 60000,
      "max-minutes",
    ) * 60000;
  const overrides = applyOverrides(values.override);
  const loadout = values.loadout ? parseLoadout(values.loadout) : LOADOUT;
  writeJson(
    {
      commit: commitHash(values.commit),
      maxSimMs,
      overrides: overrides.list,
      loadout,
      results: runSweep(cases, maxSimMs, overrides, loadout),
    },
    values.out,
  );
}

if (isMain("MissionSweep")) main();
