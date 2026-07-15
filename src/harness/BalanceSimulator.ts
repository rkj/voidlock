import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { CoreEngine } from "@src/engine/CoreEngine";
import { MapFactory } from "@src/engine/map/MapFactory";
import { Logger } from "@src/shared/Logger";
import type { SquadConfig, MapDefinition } from "@src/shared/types";
import {
  MissionType,
  UnitState,
  CommandType,
  MapGeneratorType,
} from "@src/shared/types";

const DT = 50; // ms per simulated tick

export type RunResult = "Won" | "Lost" | "Timeout";

export interface RunRecord {
  iteration: number;
  seed: number;
  result: RunResult;
  ticks: number;
  casualties: number;
}

export interface SimulationOptions {
  /** Base seed; iteration i runs with seed base + i (reproducible). */
  seed: number;
  iterations: number;
  size: number;
  mission: MissionType;
  timeoutMinutes: number;
  /** Emit machine-readable JSON to stdout instead of human-readable text. */
  json: boolean;
}

export interface SimulationSummary {
  options: SimulationOptions;
  runs: RunRecord[];
  wins: number;
  losses: number;
  timeouts: number;
  winRate: number;
  avgCasualtiesOnWin: number;
  winsWithCasualties: number;
}

export const DEFAULT_OPTIONS: SimulationOptions = {
  seed: 1,
  iterations: 100,
  size: 8,
  mission: MissionType.Default,
  timeoutMinutes: 5,
  json: false,
};

function runOne(seed: number, options: SimulationOptions): Omit<RunRecord, "iteration"> {
  const map: MapDefinition = MapFactory.generate({
    width: options.size,
    height: options.size,
    type: MapGeneratorType.DenseShip,
    seed,
  });

  const squad: SquadConfig = {
    soldiers: [
      { archetypeId: "assault" },
      { archetypeId: "assault" },
      { archetypeId: "medic" },
      { archetypeId: "heavy" },
    ],
    inventory: { medkit: 2, frag_grenade: 4 },
  };

  const engine = new CoreEngine({
    map,
    seed,
    squadConfig: squad,
    agentControlEnabled: true,
    debugOverlayEnabled: false,
    missionType: options.mission,
  });

  // Auto-start for simulator
  engine.applyCommand({ type: CommandType.START_MISSION });

  let ticks = 0;
  const maxTicks = (options.timeoutMinutes * 60 * 1000) / DT;

  while (engine.getState().status === "Playing" && ticks < maxTicks) {
    engine.update(DT);
    ticks++;
  }

  const state = engine.getState();
  const casualties = state.units.filter(
    (u) => u.state === UnitState.Dead,
  ).length;

  let result: RunResult;
  if (state.status === "Won") {
    result = "Won";
  } else if (state.status === "Playing") {
    result = "Timeout";
  } else {
    result = "Lost";
  }

  return { seed, result, ticks, casualties };
}

export function runSimulation(options: SimulationOptions): SimulationSummary {
  const runs: RunRecord[] = [];

  if (!options.json) {
    Logger.info(
      `Starting Balance Simulation (${options.iterations} iterations, base seed ${options.seed}, ${options.size}x${options.size}, ${options.mission})...`,
    );
  }

  for (let i = 0; i < options.iterations; i++) {
    const record: RunRecord = { iteration: i, ...runOne(options.seed + i, options) };
    runs.push(record);

    if (!options.json && record.result !== "Won") {
      // Anomalous runs are the ones you want to replay: print their seeds.
      Logger.info(
        `  [${record.result}] seed=${record.seed} ticks=${record.ticks} casualties=${record.casualties}`,
      );
    }
  }

  const wins = runs.filter((r) => r.result === "Won").length;
  const losses = runs.filter((r) => r.result === "Lost").length;
  const timeouts = runs.filter((r) => r.result === "Timeout").length;
  const winRuns = runs.filter((r) => r.result === "Won");
  const totalCasualtiesOnWin = winRuns.reduce((sum, r) => sum + r.casualties, 0);
  const winsWithCasualties = winRuns.filter((r) => r.casualties > 0).length;

  return {
    options,
    runs,
    wins,
    losses,
    timeouts,
    winRate: options.iterations > 0 ? wins / options.iterations : 0,
    avgCasualtiesOnWin: wins > 0 ? totalCasualtiesOnWin / wins : 0,
    winsWithCasualties,
  };
}

function printSummary(summary: SimulationSummary): void {
  Logger.info("--- Results ---");
  Logger.info(`Wins: ${summary.wins} (${(summary.winRate * 100).toFixed(1)}%)`);
  Logger.info(`Losses: ${summary.losses}`);
  Logger.info(`Timeouts: ${summary.timeouts}`);
  Logger.info(`Avg Casualties (Wins): ${summary.avgCasualtiesOnWin.toFixed(2)}`);
  Logger.info(
    `Wins with Casualties: ${summary.winsWithCasualties} (${(
      summary.wins > 0 ? (summary.winsWithCasualties / summary.wins) * 100 : 0
    ).toFixed(1)}%)`,
  );
  Logger.info(
    `Reproduce a run with: npm run balance-sim -- --seed <seed> --iterations 1` +
      ` --size ${summary.options.size} --mission ${summary.options.mission}`,
  );
}

export function parseOptions(argv: string[]): SimulationOptions {
  const { values } = parseArgs({
    args: argv,
    options: {
      seed: { type: "string" },
      iterations: { type: "string" },
      size: { type: "string" },
      mission: { type: "string" },
      "timeout-minutes": { type: "string" },
      json: { type: "boolean", default: false },
    },
  });

  const missionValues: string[] = Object.values(MissionType);
  const mission = values.mission ?? DEFAULT_OPTIONS.mission;
  if (!missionValues.includes(mission)) {
    throw new Error(
      `Unknown mission "${mission}". Valid: ${missionValues.join(", ")}`,
    );
  }

  const toInt = (raw: string | undefined, fallback: number, name: string) => {
    if (raw === undefined) return fallback;
    const n = parseInt(raw, 10);
    if (!Number.isFinite(n) || n <= 0) {
      throw new Error(`Invalid --${name}: ${raw}`);
    }
    return n;
  };

  return {
    seed: toInt(values.seed, DEFAULT_OPTIONS.seed, "seed"),
    iterations: toInt(values.iterations, DEFAULT_OPTIONS.iterations, "iterations"),
    size: toInt(values.size, DEFAULT_OPTIONS.size, "size"),
    // Narrowed by the includes() check above.
    mission: missionValues.includes(mission)
      ? (Object.values(MissionType).find((m) => m === mission) ?? DEFAULT_OPTIONS.mission)
      : DEFAULT_OPTIONS.mission,
    timeoutMinutes: toInt(
      values["timeout-minutes"],
      DEFAULT_OPTIONS.timeoutMinutes,
      "timeout-minutes",
    ),
    json: values.json ?? false,
  };
}

function main(): void {
  const options = parseOptions(process.argv.slice(2));
  const summary = runSimulation(options);

  if (options.json) {
    process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
  } else {
    printSummary(summary);
  }
}

// Only execute when run as a script (tsx src/harness/BalanceSimulator.ts),
// not when imported by tests.
if (
  typeof process !== "undefined" &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main();
}
