/**
 * The custom mission the setup screen starts with, and that mission with one
 * default changed at a time, to find which one makes it hard. See
 * docs/spec/balance.md.
 *
 *   tsx --tsconfig ./tsconfig.json src/harness/CustomMissions.ts --out c.json
 */
import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { ConfigManager } from "@src/renderer/ConfigManager";
import { Logger, LogLevel } from "@src/shared/Logger";
import { isMain } from "./cli";
import { runMission, type MissionSpec } from "./MissionRun";
import { applyOverrides, resetOverrides } from "./overrides";
import { PLAYERS, spreadSeed } from "./scenario";

interface Variant {
  name: string;
  spec?: Partial<MissionSpec>;
  overrides?: string[];
}

const VARIANTS: Variant[] = [
  { name: "defaults" },
  { name: "base wave size 2", spec: { baseEnemyCount: 2 } },
  { name: "base wave size 1", spec: { baseEnemyCount: 1 } },
  { name: "wave growth 0.5", spec: { enemyGrowthPerMission: 0.5 } },
  { name: "wave growth 0", spec: { enemyGrowthPerMission: 0 } },
  { name: "map 8", spec: { size: 8 } },
  { name: "map 12", spec: { size: 12 } },
  {
    name: "waves halved, at most 5 points",
    overrides: [
      "constants.DIRECTOR.WAVE_BUDGET_DIVISOR=2",
      "constants.DIRECTOR.WAVE_POINT_CAP=5",
    ],
  },
  {
    name: "turn 13 s",
    overrides: ["constants.DIRECTOR.TURN_DURATION_MS=13000"],
  },
  {
    name: "one objective fewer",
    overrides: ["constants.MISSION_SCALING.OBJECTIVE_COUNT_DEFAULT=2"],
  },
];

export function customSpec(seed: number): MissionSpec {
  const config = ConfigManager.getDefault();
  return {
    seed,
    custom: true,
    mission: config.missionType,
    node: "Combat",
    size: config.mapWidth,
    depth: 0,
    generator: config.mapGeneratorType,
    baseEnemyCount: config.baseEnemyCount,
    enemyGrowthPerMission: config.enemyGrowthPerMission,
    startingThreatLevel: config.startingThreatLevel,
    bonusLootCount: config.bonusLootCount,
    squad: config.squadConfig,
    player: "tactical",
  };
}

function runVariant(variant: Variant, seeds: number) {
  const { overrides = [] } = variant;
  applyOverrides(overrides);
  const results = PLAYERS.flatMap((player) =>
    Array.from({ length: seeds }, (_, i) => ({
      player,
      ...runMission({
        ...customSpec(spreadSeed(424242, i)),
        ...variant.spec,
        player,
      }).data,
    })),
  );
  resetOverrides();
  return { name: variant.name, results };
}

function main(): void {
  Logger.setLevel(LogLevel.NONE);
  const { values } = parseArgs({
    options: {
      seeds: { type: "string" },
      shard: { type: "string" },
      out: { type: "string" },
    },
  });
  if (!values.out) throw new Error("Need --out");
  const [index, count] = (values.shard ?? "0/1").split("/").map(Number);
  const out = VARIANTS.filter((_, i) => i % count === index).map((v) =>
    runVariant(v, Number(values.seeds ?? 64)),
  );
  writeFileSync(values.out, JSON.stringify(out));
}

if (isMain("CustomMissions")) main();
