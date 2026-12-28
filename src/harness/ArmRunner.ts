/**
 * Several cumulative tuning arms on the same seeds, so that one queued batch
 * measures a whole order of experiments. See docs/spec/balance.md.
 *
 *   tsx ... src/harness/ArmRunner.ts --arms arms.json --shard 0/8 --out s0.json
 *   tsx ... src/harness/ArmRunner.ts --arms arms.json --merge s*.json --out all.json
 *   tsx ... src/harness/ArmRunner.ts --arms arms.json --report all.json --out arms.md
 */
import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { Logger, LogLevel } from "@src/shared/Logger";
import { deliveries } from "./BalanceReport";
import { commitHash, isMain, parseShard, readJson, writeJson } from "./cli";
import { beyondNoise } from "./CompareReport";
import { DEFAULT_MAX_SIM_MS } from "./MissionRun";
import {
  DEFAULT_SWEEP,
  MISSIONS,
  runSweep,
  STAGES,
  sweepCases,
  type SweepResult,
} from "./MissionSweep";
import { applyOverrides, resetOverrides } from "./overrides";
import { DIFFICULTIES, mergeShards, PLAYERS } from "./scenario";

/** Which missions a check looks at; every named field must match. */
export interface Where {
  difficulty?: string[];
  stage?: string[];
  mission?: string[];
  player?: string[];
}

export const METRICS = [
  "win",
  "winWithSurvivor",
  "securedAll",
  "winAfterRescue",
  "deadPerAttempt",
  "deadAfterSecured",
  "carrySeconds",
  "praetorians",
  "praetorianBefore50s",
  "aliveAt60",
  "activeAtEnd",
  "survivorsPerVipLoss",
  "vipDiedBeforeRescue",
  "winAfterSecured",
  "hiveKilled",
  "winHiveFirst",
  "deadHiveFirst",
] as const;
export type Metric = (typeof METRICS)[number];

export interface Check {
  metric: Metric;
  where?: Where;
  /** The change must be at least this: points for rates, else the unit. */
  atLeast?: number;
  atMost?: number;
  /** atLeast and atMost are a share of the earlier value (-0.3 is 30% less). */
  relative?: boolean;
  /** The later value itself must be at most this. */
  value?: number;
}

export interface Arm {
  name: string;
  /** Added to every earlier arm's. */
  overrides: string[];
  /** The arm must have been run from a bundle of this commit. */
  commit?: string;
  /** Every group must hold; a group holds when any of its checks does. */
  accept?: Check[][];
}

export interface ArmsFile {
  seed?: number;
  seeds?: number;
  bossSeeds?: number;
  difficulties?: string[];
  stages?: string[];
  missions?: string[];
  players?: string[];
  arms: Arm[];
}

export interface ArmResults {
  commit: string;
  overrides: string[];
  results: SweepResult[];
}

export type RunFile = { arms: Record<string, ArmResults> };

function chosen<T extends string>(
  given: string[] | undefined,
  known: readonly T[],
): T[] {
  if (!given) return [...known];
  return given.map((g) => {
    const found = known.find((k) => k === g);
    if (!found) throw new Error(`Unknown value in the arms file: ${g}`);
    return found;
  });
}

/** An arm's own overrides after those of the arms before it. */
export function cumulative(arms: Arm[], index: number): string[] {
  return arms.slice(0, index + 1).flatMap((a) => a.overrides);
}

/**
 * Runs one shard of every arm, or of those named. An arm pinned to another
 * commit is skipped: run it by name from that commit's bundle.
 */
export function runArms(
  file: ArmsFile,
  commit: string,
  shard = { index: 0, count: 1 },
  names?: string[],
): RunFile {
  const cases = sweepCases({
    seed: file.seed ?? DEFAULT_SWEEP.seed,
    seeds: file.seeds ?? DEFAULT_SWEEP.seeds,
    bossSeeds: file.bossSeeds ?? DEFAULT_SWEEP.bossSeeds,
    length: "short",
    difficulties: chosen(file.difficulties, DIFFICULTIES),
    stages: chosen(file.stages, STAGES),
    missions: chosen(file.missions, MISSIONS),
    players: chosen(file.players, PLAYERS),
  }).filter((_, i) => i % shard.count === shard.index);
  const out: RunFile = { arms: {} };
  file.arms.forEach((arm, index) => {
    if (names ? !names.includes(arm.name) : arm.commit) return;
    if (arm.commit && !commit.startsWith(arm.commit))
      throw new Error(`Arm ${arm.name} wants ${arm.commit}, not ${commit}`);
    resetOverrides();
    const overrides = applyOverrides(cumulative(file.arms, index));
    out.arms[arm.name] = {
      commit,
      overrides: overrides.list,
      results: runSweep(cases, DEFAULT_MAX_SIM_MS, overrides),
    };
  });
  resetOverrides();
  return out;
}

/** Joins shards; arms found in different files are kept side by side. */
export function mergeRuns(files: RunFile[]): RunFile {
  const out: RunFile = { arms: {} };
  for (const name of new Set(files.flatMap((f) => Object.keys(f.arms)))) {
    const parts = files.flatMap((f) => (f.arms[name] ? [f.arms[name]] : []));
    const settings = parts.map((p) => JSON.stringify([p.commit, p.overrides]));
    if (new Set(settings).size !== 1)
      throw new Error(`Shards of ${name} differ in commit or overrides`);
    out.arms[name] = {
      ...parts[0],
      results: mergeShards(parts.map((p) => p.results)),
    };
  }
  return out;
}

const caseKey = (r: SweepResult) =>
  [r.difficulty, r.stage, r.mission, r.seed, r.player].join("|");

function matches(r: SweepResult, where: Where = {}): boolean {
  const mission = r.stage === "boss" ? "Boss" : r.mission;
  return (
    (where.difficulty?.includes(r.difficulty) ?? true) &&
    (where.stage?.includes(r.stage) ?? true) &&
    (where.mission?.includes(mission) ?? true) &&
    (where.player ?? ["tactical"]).includes(r.player)
  );
}

const avg = (values: number[]) =>
  values.length === 0
    ? null
    : values.reduce((a, b) => a + b, 0) / values.length;

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Whether a metric is a share of missions, shown and compared as percent. */
const isRate = (m: Metric) =>
  [
    "win",
    "winWithSurvivor",
    "securedAll",
    "winAfterRescue",
    "praetorianBefore50s",
    "vipDiedBeforeRescue",
    "winAfterSecured",
    "hiveKilled",
    "winHiveFirst",
  ].includes(m);

export interface Measured {
  value: number | null;
  n: number;
}

export function measure(metric: Metric, rs: SweepResult[]): Measured {
  const share = (of: SweepResult[], test: (r: SweepResult) => boolean) => ({
    value: of.length === 0 ? null : (100 * of.filter(test).length) / of.length,
    n: of.length,
  });
  const each = (of: SweepResult[], value: (r: SweepResult) => number) => ({
    value: avg(of.map(value)),
    n: of.length,
  });
  const won = (r: SweepResult) => r.result === "Won";
  /** The hive died before anyone picked up anything. */
  const hiveFirst = () =>
    rs.filter(
      (r) =>
        typeof r.hiveKilledMs === "number" &&
        r.hiveKilledMs < Math.min(...Object.values(r.pickupMs ?? {}), Infinity),
    );
  switch (metric) {
    case "activeAtEnd":
      return each(rs, (r) => r.marines - r.deadMarines - r.extractedMarines);
    case "survivorsPerVipLoss":
      return each(
        rs.filter((r) => !won(r) && r.vipDied),
        (r) => r.extractedMarines,
      );
    case "vipDiedBeforeRescue":
      return share(rs, (r) => !!r.vipDiedBeforeRescue);
    case "winAfterSecured":
      return share(
        rs.filter((r) => r.progress === "all"),
        won,
      );
    case "hiveKilled":
      return share(rs, (r) => typeof r.hiveKilledMs === "number");
    case "winHiveFirst":
      return share(hiveFirst(), won);
    case "deadHiveFirst":
      return each(hiveFirst(), (r) => r.deadMarines);
    case "win":
      return share(rs, won);
    case "winWithSurvivor":
      return share(rs, (r) => won(r) && r.extractedMarines > 0);
    case "securedAll":
      return share(rs, (r) => r.progress === "all");
    case "winAfterRescue":
      return share(
        rs.filter((r) => typeof r.vipRescuedMs === "number"),
        won,
      );
    case "deadPerAttempt":
      return each(rs, (r) => r.deadMarines);
    case "deadAfterSecured":
      return each(
        rs.filter((r) => r.progress === "all"),
        (r) => r.deadOnWalk ?? 0,
      );
    case "carrySeconds": {
      const times = rs.flatMap(deliveries);
      const value = median(times);
      return {
        value: value === null ? null : value / 1000,
        n: times.length,
      };
    }
    case "praetorians":
      return each(rs, (r) => r.spawned?.["praetorian-guard"] ?? 0);
    case "praetorianBefore50s":
      return share(
        rs,
        (r) => (r.firstSpawnMs?.["praetorian-guard"] ?? Infinity) < 50000,
      );
    case "aliveAt60":
      return each(
        rs.filter((r) => typeof r.aliveAt?.[1] === "number"),
        (r) => r.aliveAt?.[1] ?? 0,
      );
  }
}

/**
 * Times are only compared on items both arms delivered, and living enemies on
 * missions both arms still had running.
 */
function paired(
  metric: Metric,
  before: SweepResult[],
  after: SweepResult[],
): [SweepResult[], SweepResult[]] {
  if (metric !== "carrySeconds" && metric !== "aliveAt60")
    return [before, after];
  const earlier = new Map(before.map((r) => [caseKey(r), r]));
  const pairs = after.flatMap((b) => {
    const a = earlier.get(caseKey(b));
    if (!a) return [];
    if (metric === "aliveAt60") {
      return typeof a.aliveAt?.[1] === "number" &&
        typeof b.aliveAt?.[1] === "number"
        ? [[a, b]]
        : [];
    }
    const only = (from: SweepResult, other: SweepResult) => ({
      ...from,
      deliveryMs: Object.fromEntries(
        Object.entries(from.deliveryMs ?? {}).filter(
          ([id]) => other.deliveryMs?.[id] !== undefined,
        ),
      ),
    });
    return [[only(a, b), only(b, a)]];
  });
  return [pairs.map((p) => p[0]), pairs.map((p) => p[1])];
}

export function judge(
  check: Check,
  before: SweepResult[],
  after: SweepResult[],
): { met: boolean | null; before: Measured; after: Measured; change: string } {
  const [a, b] = paired(
    check.metric,
    before.filter((r) => matches(r, check.where)),
    after.filter((r) => matches(r, check.where)),
  );
  const x = measure(check.metric, a);
  const y = measure(check.metric, b);
  if (x.value === null || y.value === null) {
    return { met: null, before: x, after: y, change: "-" };
  }
  const delta = y.value - x.value;
  const change = check.relative ? delta / Math.abs(x.value) : delta;
  if (!Number.isFinite(change)) {
    return { met: null, before: x, after: y, change: "-" };
  }
  const met =
    (check.atLeast === undefined || change >= check.atLeast) &&
    (check.atMost === undefined || change <= check.atMost) &&
    (check.value === undefined || y.value <= check.value);
  const signed = (n: number, digits: number) =>
    `${n > 0 ? "+" : ""}${n.toFixed(digits)}`;
  return {
    met,
    before: x,
    after: y,
    change: check.relative
      ? `${signed(change * 100, 0)}%`
      : signed(delta, isRate(check.metric) ? 1 : 2),
  };
}

const show = (metric: Metric, m: Measured) =>
  m.value === null
    ? `- (${m.n})`
    : `${isRate(metric) ? `${m.value.toFixed(1)}%` : m.value.toFixed(2)} (${m.n})`;

function describeCheck(c: Check): string {
  const where = Object.entries(c.where ?? {})
    .map(([k, v]) => `${k} ${(v as string[]).join("+")}`)
    .join(", ");
  const amount = (n: number) =>
    c.relative ? `${Math.round(n * 100)}%` : String(n);
  const want = [
    c.atLeast === undefined ? "" : `change >= ${amount(c.atLeast)}`,
    c.atMost === undefined ? "" : `change <= ${amount(c.atMost)}`,
    c.value === undefined ? "" : `value <= ${c.value}`,
  ]
    .filter(Boolean)
    .join(", ");
  return `${c.metric}${where ? ` (${where})` : ""}: ${want}`;
}

const table = (head: string[], rows: string[][]) =>
  [head, head.map(() => "---"), ...rows]
    .map((row) => `| ${row.join(" | ")} |`)
    .join("\n");

/** Win rate per cell, with n and how many wins had a survivor. */
function cells(
  before: SweepResult[],
  after: SweepResult[],
  columns: (r: SweepResult) => string[],
  head: string[],
): string {
  const group = (rs: SweepResult[]) => {
    const out = new Map<string, SweepResult[]>();
    for (const r of rs) {
      const k = columns(r).join("|");
      out.set(k, [...(out.get(k) ?? []), r]);
    }
    return out;
  };
  const later = group(after);
  const rows = [...group(before)].flatMap(([k, a]) => {
    const b = later.get(k);
    if (!b) return [];
    const rate = (rs: SweepResult[]) =>
      rs.filter((r) => r.result === "Won").length / rs.length;
    const cell = (rs: SweepResult[]) => {
      const won = rs.filter((r) => r.result === "Won");
      const wipe = won.filter((r) => r.extractedMarines === 0).length;
      const dead = avg(rs.map((r) => r.deadMarines)) ?? 0;
      return `${Math.round(100 * rate(rs))}% (${rs.length}), ${wipe} wipe, ${dead.toFixed(2)} dead`;
    };
    const seeds = (rs: SweepResult[]) =>
      new Set(rs.map((r) => `${r.stage}|${r.mission}|${r.seed}`)).size;
    const points = Math.round(100 * (rate(b) - rate(a)));
    return [
      [
        ...k.split("|"),
        cell(a),
        cell(b),
        `${points > 0 ? "+" : ""}${points}`,
        beyondNoise(rate(a), seeds(a), rate(b), seeds(b)) ? "**yes**" : "no",
      ],
    ];
  });
  return table([...head, "Before", "After", "Points", "Beyond noise"], rows);
}

/** Each arm against the one before it. */
export function armReport(file: ArmsFile, run: RunFile): string {
  const out: string[] = ["# Arms"];
  const present = file.arms.filter((a) => run.arms[a.name]);
  out.push(
    table(
      ["Arm", "Commit", "Overrides", "Missions"],
      present.map((a) => [
        a.name,
        run.arms[a.name].commit.slice(0, 8),
        run.arms[a.name].overrides.join(" ") || "-",
        String(run.arms[a.name].results.length),
      ]),
    ),
  );
  present.slice(1).forEach((arm, i) => {
    const prior = present[i];
    const before = run.arms[prior.name].results;
    const after = run.arms[arm.name].results;
    out.push(`## ${arm.name} against ${prior.name}`);
    if (arm.accept) {
      let all = true;
      let unknown = false;
      const rows = arm.accept.flatMap((group, g) => {
        const judged = group.map((c) => ({ c, j: judge(c, before, after) }));
        const held = judged.some(({ j }) => j.met);
        if (!held) {
          if (judged.some(({ j }) => j.met === null)) unknown = true;
          else all = false;
        }
        return judged.map(({ c, j }) => [
          String(g + 1),
          describeCheck(c),
          show(c.metric, j.before),
          show(c.metric, j.after),
          j.change,
          j.met === null ? "no data" : j.met ? "met" : "not met",
        ]);
      });
      out.push(
        `**Acceptance: ${!all ? "NOT MET" : unknown ? "not measurable" : "MET"}.** Every numbered group must hold; one check in a group is enough.`,
        table(
          ["Group", "Check", "Before (n)", "After (n)", "Change", "Result"],
          rows,
        ),
      );
    }
    for (const player of PLAYERS) {
      const a = before.filter((r) => r.player === player);
      const b = after.filter((r) => r.player === player);
      if (a.length === 0 || b.length === 0) continue;
      const mission = (r: SweepResult) =>
        r.stage === "boss" ? "Boss" : r.mission;
      out.push(
        `### ${player}: difficulty and stage`,
        cells(a, b, (r) => [r.difficulty, r.stage], ["Difficulty", "Stage"]),
        `### ${player}: mission type`,
        cells(a, b, (r) => [mission(r)], ["Mission"]),
      );
    }
  });
  return `${out.join("\n\n")}\n`;
}

function isArmsFile(value: unknown): value is ArmsFile {
  return typeof value === "object" && value !== null && "arms" in value;
}

function main(): void {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    options: {
      arms: { type: "string" },
      arm: { type: "string", multiple: true },
      shard: { type: "string" },
      merge: { type: "boolean" },
      report: { type: "boolean" },
      commit: { type: "string" },
      out: { type: "string" },
    },
  });
  Logger.setLevel(LogLevel.ERROR);
  if (!values.arms) throw new Error("--arms is required");
  const file = readJson(values.arms);
  if (!isArmsFile(file)) throw new Error(`Not an arms file: ${values.arms}`);
  const read = () => mergeRuns(positionals.map((p) => readJson(p) as RunFile));
  if (values.merge) {
    writeJson(read(), values.out);
  } else if (values.report) {
    const text = armReport(file, read());
    if (values.out) writeFileSync(values.out, text);
    else process.stdout.write(text);
  } else {
    writeJson(
      runArms(
        file,
        commitHash(values.commit),
        values.shard ? parseShard(values.shard) : undefined,
        values.arm,
      ),
      values.out,
    );
  }
}

if (isMain("ArmRunner")) main();
