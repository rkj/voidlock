/**
 * Two tuning sets on the same seeds side by side, and how the second one's
 * Search & Recover missions are lost.
 *
 *   tsx ... src/harness/SetReport.ts --a tuned.json --b all.json \
 *     --campaigns-a a.json --campaigns-b b.json --names tuned,all-steps --out s.md
 */
import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { isCampaignFile, type CampaignResult } from "./CampaignRunner";
import { isMain, readJson } from "./cli";
import { beyondNoise } from "./CompareReport";
import {
  isSweepFile,
  MISSIONS,
  STAGES,
  type SweepResult,
} from "./MissionSweep";
import { DIFFICULTIES } from "./scenario";
import { TARGETS } from "./TargetReport";

const table = (head: string[], rows: string[][]) =>
  [head, head.map(() => "---"), ...rows]
    .map((row) => `| ${row.join(" | ")} |`)
    .join("\n");

const rate = (rs: SweepResult[]) =>
  rs.filter((r) => r.result === "Won").length / rs.length;

/** Difficulties replay the same seeds, so they are not extra samples. */
const samples = (rs: SweepResult[]) =>
  new Set(rs.map((r) => `${r.stage}|${r.mission}|${r.seed}`)).size;

/** "a → b", starred when the two differ by more than sampling noise. */
export function pair(a: SweepResult[], b: SweepResult[]): string {
  if (a.length === 0 || b.length === 0) return "-";
  const star = beyondNoise(rate(a), samples(a), rate(b), samples(b))
    ? " \\*"
    : "";
  return `${Math.round(100 * rate(a))} → ${Math.round(100 * rate(b))}${star}`;
}

/** How a lost mission with things to carry ended, from what a run records. */
export const LOSS_KINDS = [
  "Time limit",
  "Squad wiped before any pickup",
  "Left before any pickup",
  "Nothing delivered, a carrier killed, squad wiped",
  "Nothing delivered, a carrier killed, someone got out",
  "Some delivered, a carrier killed, squad wiped",
  "Some delivered, a carrier killed, someone got out",
  "Some delivered, no carrier killed, squad wiped",
  "Some delivered, no carrier killed, someone got out",
  "Other",
] as const;
export type LossKind = (typeof LOSS_KINDS)[number];

/**
 * A mission ends only when nobody is left on the map, so an item that was
 * picked up and never delivered in a lost one went down with its carrier.
 */
export function lossKind(r: SweepResult): LossKind {
  if (r.result === "Timeout") return "Time limit";
  const picked = Object.keys(r.pickupMs ?? {});
  const delivered = Object.keys(r.deliveryMs ?? {}).length;
  const wiped = r.extractedMarines === 0;
  if (r.result !== "Lost") return "Other";
  if (picked.length === 0) {
    return wiped ? "Squad wiped before any pickup" : "Left before any pickup";
  }
  const killed = picked.some((id) => r.deliveryMs?.[id] === undefined);
  const end = wiped ? "squad wiped" : "someone got out";
  if (delivered === 0) {
    return killed ? `Nothing delivered, a carrier killed, ${end}` : "Other";
  }
  return `Some delivered, ${killed ? "a" : "no"} carrier killed, ${end}`;
}

function lossSection(all: SweepResult[]): string[] {
  const lost = all.filter(
    (r) => r.mission === "ExtractArtifacts" && r.result !== "Won",
  );
  const stages = STAGES.filter((s) => s !== "boss");
  const of = (stage: string) => lost.filter((r) => r.stage === stage);
  const rows = LOSS_KINDS.map((kind) => [
    kind,
    ...stages.map((s) => {
      const n = of(s).filter((r) => lossKind(r) === kind).length;
      return `${n} (${Math.round((100 * n) / Math.max(1, of(s).length))}%)`;
    }),
    String(lost.filter((r) => lossKind(r) === kind).length),
  ]);
  const total = (stage: string) =>
    all.filter((r) => r.mission === "ExtractArtifacts" && r.stage === stage);
  rows.push([
    "**Lost / played**",
    ...stages.map((s) => `${of(s).length} / ${total(s).length}`),
    `${lost.length} / ${stages.flatMap(total).length}`,
  ]);
  const delivered = stages.map((s) => {
    const rs = of(s);
    const share = (count: (r: SweepResult) => number) =>
      rs.length === 0
        ? "-"
        : (rs.reduce((n, r) => n + count(r), 0) / rs.length).toFixed(2);
    return [
      s,
      share((r) => r.objectives),
      share((r) => Object.keys(r.pickupMs ?? {}).length),
      share((r) => Object.keys(r.deliveryMs ?? {}).length),
      share((r) => r.deadMarines),
    ];
  });
  return [
    "## How Search & Recover missions are lost",
    "Lost missions by how they ended, all difficulties together. A carrier counts as killed when an artifact was picked up and never delivered; one dropped and then brought out by another soldier does not show.",
    table(["How it ended", ...stages, "All"], rows),
    "Per lost mission:",
    table(
      ["Stage", "Artifacts", "Picked up", "Delivered", "Dead marines"],
      delivered,
    ),
  ];
}

export function setReport(
  a: SweepResult[],
  b: SweepResult[],
  campaignsA: CampaignResult[],
  campaignsB: CampaignResult[],
  names: [string, string],
): string {
  const tactical = (rs: SweepResult[]) =>
    rs.filter((r) => r.player === "tactical");
  const x = tactical(a);
  const y = tactical(b);
  const completed = (rs: CampaignResult[], d: string) => {
    const of = rs.filter((c) => c.difficulty === d);
    return `${of.filter((c) => c.result === "Victory").length}/${of.length}`;
  };
  const byDifficulty = DIFFICULTIES.map((d) => [
    d,
    ...STAGES.map((s) => {
      const cell = (rs: SweepResult[]) =>
        rs.filter((r) => r.difficulty === d && r.stage === s);
      const [low, high] = TARGETS[d].stages[s];
      return `${pair(cell(x), cell(y))} (${low}–${high})`;
    }),
    `${completed(campaignsA, d)} → ${completed(campaignsB, d)}`,
  ]);
  const regular = STAGES.filter((s) => s !== "boss");
  const byType = [...MISSIONS, "Boss" as const].map((m) => {
    const of = (rs: SweepResult[]) =>
      rs.filter((r) =>
        m === "Boss"
          ? r.stage === "boss"
          : r.stage !== "boss" && r.mission === m,
      );
    if (m === "Boss") return [m, "-", "-", "-", pair(of(x), of(y))];
    return [
      m,
      ...regular.map((s) =>
        pair(
          of(x).filter((r) => r.stage === s),
          of(y).filter((r) => r.stage === s),
        ),
      ),
      pair(of(x), of(y)),
    ];
  });
  return [
    `# ${names[0]} against ${names[1]}`,
    `Tactical player, same seeds. Win percent ${names[0]} → ${names[1]}; \\* is beyond sampling noise (about 95%).`,
    "## Difficulty and stage",
    "The target range is in brackets. The last column is campaigns completed.",
    table(["Difficulty", ...STAGES, "Campaigns"], byDifficulty),
    "## Mission type and stage, all difficulties",
    table(["Mission", ...regular, "All"], byType),
    ...lossSection(y),
  ]
    .join("\n\n")
    .concat("\n");
}

function main(): void {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
      a: { type: "string" },
      b: { type: "string" },
      "campaigns-a": { type: "string" },
      "campaigns-b": { type: "string" },
      names: { type: "string" },
      out: { type: "string" },
    },
  });
  const sweep = (file: string | undefined) => {
    const parsed = file ? readJson(file) : undefined;
    if (!isSweepFile(parsed)) throw new Error(`Not a sweep file: ${file}`);
    return parsed.results;
  };
  const campaigns = (file: string | undefined) => {
    const parsed = file ? readJson(file) : undefined;
    if (!isCampaignFile(parsed))
      throw new Error(`Not a campaign file: ${file}`);
    return parsed.results;
  };
  const [first, second] = (values.names ?? "A,B").split(",");
  if (!values.out) throw new Error("Need --out");
  writeFileSync(
    values.out,
    setReport(
      sweep(values.a),
      sweep(values.b),
      campaigns(values["campaigns-a"]),
      campaigns(values["campaigns-b"]),
      [first, second],
    ),
  );
}

if (isMain("SetReport")) main();
