/**
 * A mission sweep and a campaign run held against the targets of
 * docs/spec/balance.md, cell by cell.
 *
 *   tsx ... src/harness/TargetReport.ts --missions m.json --campaigns c.json --out t.md
 */
import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { isCampaignFile, type CampaignResult } from "./CampaignRunner";
import { isMain, readJson } from "./cli";
import {
  isSweepFile,
  MISSIONS,
  STAGES,
  type Stage,
  type SweepResult,
} from "./MissionSweep";
import { DIFFICULTIES, type Difficulty } from "./scenario";

type Range = readonly [number, number];
interface Target {
  stages: Record<Stage, Range>;
  winsWithDeaths: Range;
  deadPerWin: Range;
  completion: Range;
}

/** As set on December 27, 2026; the table of docs/spec/balance.md. */
export const TARGETS: Record<Difficulty, Target> = {
  Simulation: {
    stages: {
      opening: [96, 100],
      middle: [92, 97],
      late: [87, 94],
      boss: [82, 92],
    },
    winsWithDeaths: [10, 20],
    deadPerWin: [0.12, 0.28],
    completion: [95, 100],
  },
  Clone: {
    stages: {
      opening: [93, 98],
      middle: [87, 93],
      late: [81, 89],
      boss: [75, 85],
    },
    winsWithDeaths: [20, 30],
    deadPerWin: [0.25, 0.45],
    completion: [70, 85],
  },
  Standard: {
    stages: {
      opening: [89, 95],
      middle: [81, 88],
      late: [74, 82],
      boss: [66, 76],
    },
    winsWithDeaths: [30, 42],
    deadPerWin: [0.4, 0.65],
    completion: [50, 65],
  },
  Ironman: {
    stages: {
      opening: [83, 91],
      middle: [74, 82],
      late: [66, 75],
      boss: [58, 68],
    },
    winsWithDeaths: [40, 52],
    deadPerWin: [0.6, 0.9],
    completion: [15, 30],
  },
};

/** The value, its target and how far outside the range it is. */
export function against(
  value: number | null,
  [low, high]: Range,
  digits = 0,
): string {
  if (value === null) return "-";
  const off =
    value < low ? value - low : value > high ? value - high : undefined;
  const sign = off !== undefined && off > 0 ? "+" : "";
  const verdict = off === undefined ? "ok" : `${sign}${off.toFixed(digits)}`;
  return `${value.toFixed(digits)} (${low}–${high}) ${verdict}`;
}

const percent = (part: number, whole: number) =>
  whole === 0 ? null : (100 * part) / whole;

const table = (head: string[], rows: string[][]) =>
  [head, head.map(() => "---"), ...rows]
    .map((row) => `| ${row.join(" | ")} |`)
    .join("\n");

export function targetReport(
  missions: SweepResult[],
  campaigns: CampaignResult[],
): string {
  const tactical = missions.filter((r) => r.player === "tactical");
  const of = (d: Difficulty, s?: Stage) =>
    tactical.filter(
      (r) => r.difficulty === d && (s === undefined || r.stage === s),
    );
  const won = (rs: SweepResult[]) => rs.filter((r) => r.result === "Won");
  const rate = (rs: SweepResult[]) => percent(won(rs).length, rs.length);

  const main = DIFFICULTIES.map((d) => {
    const wins = won(of(d));
    const runs = campaigns.filter(
      (c) => c.difficulty === d && c.player === "tactical",
    );
    return [
      d,
      ...STAGES.map((s) => `${against(rate(of(d, s)), TARGETS[d].stages[s])}`),
      against(
        percent(wins.filter((r) => r.deadMarines > 0).length, wins.length),
        TARGETS[d].winsWithDeaths,
      ),
      against(
        wins.length === 0
          ? null
          : wins.reduce((n, r) => n + r.deadMarines, 0) / wins.length,
        TARGETS[d].deadPerWin,
        2,
      ),
      against(
        percent(runs.filter((c) => c.result === "Victory").length, runs.length),
        TARGETS[d].completion,
      ),
    ];
  });

  const regular = STAGES.filter((s) => s !== "boss");
  const byType = DIFFICULTIES.flatMap((d) =>
    regular.map((s) => {
      const all = of(d, s);
      const mean = rate(all);
      return [
        d,
        s,
        mean === null ? "-" : mean.toFixed(0),
        ...MISSIONS.map((m) => {
          const rs = all.filter((r) => r.mission === m);
          const value = rate(rs);
          if (value === null || mean === null) return "-";
          const off = Math.abs(value - mean) > 10 ? " **out**" : "";
          return `${value.toFixed(0)} (${rs.length})${off}`;
        }),
      ];
    }),
  );
  const standard = won(of("Standard"));
  const wipes = standard.filter((r) => r.extractedMarines === 0).length;
  const share = percent(wipes, standard.length);
  return [
    "# Against the targets",
    "Tactical player. Each cell is the value, the target range and `ok` or the distance outside it (percent points; dead per win in marines).",
    table(
      [
        "Difficulty",
        ...STAGES,
        "Wins with deaths",
        "Dead per win",
        "Campaigns completed",
      ],
      main,
    ),
    "## Each mission type within 10 points of its stage mean",
    "Win percent (missions); **out** is more than 10 from the mean.",
    table(["Difficulty", "Stage", "Mean", ...MISSIONS], byType),
    "## Standard wins with no survivor",
    `${wipes} of ${standard.length} wins (${share === null ? "-" : share.toFixed(1)}%); the target is under 5%.`,
  ]
    .join("\n\n")
    .concat("\n");
}

function main(): void {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
      missions: { type: "string" },
      campaigns: { type: "string" },
      out: { type: "string" },
    },
  });
  if (!values.missions || !values.campaigns || !values.out)
    throw new Error("Need --missions, --campaigns and --out");
  const missions = readJson(values.missions);
  const campaigns = readJson(values.campaigns);
  if (!isSweepFile(missions)) throw new Error("Not a sweep file");
  if (!isCampaignFile(campaigns)) throw new Error("Not a campaign file");
  writeFileSync(values.out, targetReport(missions.results, campaigns.results));
}

if (isMain("TargetReport")) main();
