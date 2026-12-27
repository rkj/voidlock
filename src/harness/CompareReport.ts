/**
 * Compares two result files of the same runner case by case (paired seeds).
 *
 *   tsx --tsconfig ./tsconfig.json src/harness/CompareReport.ts --a old.json --b new.json
 */
import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { isCampaignFile, type CampaignResult } from "./CampaignRunner";
import { isMain, readJson } from "./cli";
import { isSweepFile, type SweepResult } from "./MissionSweep";

export interface Paired<T> {
  a: T;
  b: T;
}

/** Cases present in both files, and how many are in only one. */
export function pairUp<T>(
  a: T[],
  b: T[],
  key: (item: T) => string,
): { pairs: Paired<T>[]; unpaired: number } {
  const other = new Map(b.map((item) => [key(item), item]));
  const pairs: Paired<T>[] = [];
  for (const item of a) {
    const match = other.get(key(item));
    if (match) pairs.push({ a: item, b: match });
  }
  return { pairs, unpaired: a.length + b.length - 2 * pairs.length };
}

const sweepKey = (r: SweepResult) =>
  [r.difficulty, r.stage, r.mission, r.size, r.seed, r.player].join("|");
const campaignKey = (r: CampaignResult) =>
  [r.difficulty, r.player, r.seed].join("|");

const percent = (part: number, whole: number) =>
  whole === 0 ? 0 : Math.round((part / whole) * 100);
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const name = key(item);
    groups.set(name, [...(groups.get(name) ?? []), item]);
  }
  return groups;
}

function table(header: string[], rows: string[][]): string {
  return [header, header.map(() => "---"), ...rows]
    .map((row) => `| ${row.join(" | ")} |`)
    .join("\n");
}

function sweepTable(
  title: string,
  columns: string[],
  pairs: Paired<SweepResult>[],
  cell: (r: SweepResult) => string[],
): string {
  const rows = [...groupBy(pairs, (p) => cell(p.a).join("|"))].map(
    ([name, group]) => {
      const n = group.length;
      const before = group.filter((p) => p.a.result === "Won").length;
      const after = group.filter((p) => p.b.result === "Won").length;
      const gained = group.filter(
        (p) => p.a.result !== "Won" && p.b.result === "Won",
      ).length;
      const lost = group.filter(
        (p) => p.a.result === "Won" && p.b.result !== "Won",
      ).length;
      const dead = (side: "a" | "b") =>
        group.reduce((sum, p) => sum + p[side].deadMarines, 0) / n;
      return [
        ...name.split("|"),
        String(n),
        `${percent(before, n)}%`,
        `${percent(after, n)}%`,
        signed(percent(after, n) - percent(before, n)),
        `+${gained} / -${lost}`,
        `${dead("a").toFixed(2)} → ${dead("b").toFixed(2)}`,
      ];
    },
  );
  const header = [
    ...columns,
    "n",
    "Win A",
    "Win B",
    "Points",
    "Won only in B / only in A",
    "Dead per mission",
  ];
  return `### ${title}\n\n${table(header, rows)}\n`;
}

export function compareSweeps(a: SweepResult[], b: SweepResult[]): string {
  const { pairs, unpaired } = pairUp(a, b, sweepKey);
  return [
    `${pairs.length} paired missions, ${unpaired} without a partner.\n`,
    sweepTable(
      "By difficulty and stage",
      ["Difficulty", "Stage", "Player"],
      pairs,
      (r) => [r.difficulty, r.stage, r.player],
    ),
    sweepTable("By mission type", ["Mission", "Player"], pairs, (r) => [
      r.stage === "boss" ? "Boss" : r.mission,
      r.player,
    ]),
    sweepTable(
      "Every cell",
      ["Difficulty", "Stage", "Mission", "Player"],
      pairs,
      (r) => [r.difficulty, r.stage, r.mission, r.player],
    ),
  ].join("\n");
}

function median(values: number[]): number {
  const sorted = [...values].sort((x, y) => x - y);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function causes(results: CampaignResult[]): string {
  const lost = results.filter((r) => r.result === "Defeat");
  return (
    [...groupBy(lost, (r) => r.cause)]
      .map(([cause, list]) => `${cause} ${list.length}`)
      .join(", ") || "none"
  );
}

export function compareCampaigns(
  a: CampaignResult[],
  b: CampaignResult[],
): string {
  const { pairs, unpaired } = pairUp(a, b, campaignKey);
  const rows = [
    ...groupBy(pairs, (p) => `${p.a.difficulty}|${p.a.player}`),
  ].map(([name, group]) => {
    const before = group.map((p) => p.a);
    const after = group.map((p) => p.b);
    const won = (list: CampaignResult[]) =>
      list.filter((r) => r.result === "Victory").length;
    return [
      ...name.split("|"),
      String(group.length),
      `${won(before)} → ${won(after)}`,
      `${median(before.map((r) => r.depth))} → ${median(after.map((r) => r.depth))}`,
      causes(before),
      causes(after),
    ];
  });
  const header = [
    "Difficulty",
    "Player",
    "n",
    "Completed",
    "Median depth",
    "Defeats in A",
    "Defeats in B",
  ];
  return `${pairs.length} paired campaigns, ${unpaired} without a partner.\n\n${table(header, rows)}\n`;
}

/**
 * True when two rates differ by more than sampling noise (two proportions,
 * pooled, about 95%). `na` and `nb` are the independent samples behind them.
 */
export function beyondNoise(
  a: number,
  na: number,
  b: number,
  nb: number,
): boolean {
  const pooled = (a * na + b * nb) / (na + nb);
  const error = Math.sqrt(pooled * (1 - pooled) * (1 / na + 1 / nb));
  return error > 0 && Math.abs(a - b) > 1.96 * error;
}

/**
 * Difficulties and players replay the same seeds, so a cell that pools them
 * holds fewer independent samples than missions.
 */
const samples = (rs: SweepResult[]) =>
  new Set(rs.map((r) => `${r.stage}|${r.mission}|${r.seed}`)).size;

function cellTable(
  title: string,
  columns: string[],
  a: SweepResult[],
  b: SweepResult[],
  cell: (r: SweepResult) => string[],
): string {
  const key = (r: SweepResult) => cell(r).join("|");
  const after = groupBy(b, key);
  const rate = (rs: SweepResult[]) =>
    rs.filter((r) => r.result === "Won").length / rs.length;
  const rows = [...groupBy(a, key)].flatMap(([name, before]) => {
    const now = after.get(name);
    if (!now) return [];
    const points = Math.round((rate(now) - rate(before)) * 100);
    return [
      [
        ...name.split("|"),
        `${percent(rate(before), 1)}% (${before.length})`,
        `${percent(rate(now), 1)}% (${now.length})`,
        signed(points),
        beyondNoise(rate(before), samples(before), rate(now), samples(now))
          ? "**yes**"
          : "no",
      ],
    ];
  });
  const header = [...columns, "A (n)", "B (n)", "Points", "Beyond noise"];
  return `### ${title}\n\n${table(header, rows)}\n`;
}

/** Rates per cell, for files whose seeds no longer give the same maps. */
export function compareCells(a: SweepResult[], b: SweepResult[]): string {
  const mission = (r: SweepResult) => (r.stage === "boss" ? "Boss" : r.mission);
  return [
    cellTable(
      "By difficulty and stage",
      ["Difficulty", "Stage", "Player"],
      a,
      b,
      (r) => [r.difficulty, r.stage, r.player],
    ),
    cellTable("By mission type", ["Mission", "Player"], a, b, (r) => [
      mission(r),
      r.player,
    ]),
    cellTable(
      "Every cell",
      ["Difficulty", "Stage", "Mission", "Player"],
      a,
      b,
      (r) => [r.difficulty, r.stage, r.mission, r.player],
    ),
  ].join("\n");
}

export function compareCampaignCells(
  a: CampaignResult[],
  b: CampaignResult[],
): string {
  const key = (r: CampaignResult) => `${r.difficulty}|${r.player}`;
  const after = groupBy(b, key);
  const won = (rs: CampaignResult[]) =>
    rs.filter((r) => r.result === "Victory").length / rs.length;
  const rows = [...groupBy(a, key)].flatMap(([name, before]) => {
    const now = after.get(name);
    if (!now) return [];
    return [
      [
        ...name.split("|"),
        `${percent(won(before), 1)}% (${before.length})`,
        `${percent(won(now), 1)}% (${now.length})`,
        beyondNoise(won(before), before.length, won(now), now.length)
          ? "**yes**"
          : "no",
        `${median(before.map((r) => r.depth))} → ${median(now.map((r) => r.depth))}`,
        causes(before),
        causes(now),
      ],
    ];
  });
  const header = [
    "Difficulty",
    "Player",
    "Completed in A (n)",
    "Completed in B (n)",
    "Beyond noise",
    "Median depth",
    "Defeats in A",
    "Defeats in B",
  ];
  return `${table(header, rows)}\n`;
}

export function compareFiles(a: unknown, b: unknown, unpaired = false): string {
  if (isCampaignFile(a) && isCampaignFile(b)) {
    const compare = unpaired ? compareCampaignCells : compareCampaigns;
    return `A: commit ${a.commit}. B: commit ${b.commit}.\n\n${compare(a.results, b.results)}`;
  }
  if (
    isSweepFile(a) &&
    isSweepFile(b) &&
    !isCampaignFile(a) &&
    !isCampaignFile(b)
  ) {
    const compare = unpaired ? compareCells : compareSweeps;
    return `A: commit ${a.commit}. B: commit ${b.commit}.\n\n${compare(a.results, b.results)}`;
  }
  throw new Error("Give two mission files or two campaign files");
}

function main(): void {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
      a: { type: "string" },
      b: { type: "string" },
      out: { type: "string" },
      unpaired: { type: "boolean" },
    },
  });
  if (!values.a || !values.b) throw new Error("--a and --b are required");
  const report = compareFiles(
    readJson(values.a),
    readJson(values.b),
    values.unpaired,
  );
  if (values.out) writeFileSync(values.out, report);
  else process.stdout.write(report);
}

if (isMain("CompareReport")) main();
