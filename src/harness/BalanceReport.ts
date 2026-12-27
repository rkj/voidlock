/**
 * Turns a mission sweep and a campaign run into the markdown tables of a
 * balance report.
 *
 *   tsx --tsconfig ./tsconfig.json src/harness/BalanceReport.ts \
 *     --missions missions.json --campaigns campaigns.json --out report.md
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import { CAMPAIGN_DEFAULTS } from "@src/engine/config/CampaignDefaults";
import { MissionType } from "@src/shared/types";
import {
  isCampaignFile,
  type CampaignFile,
  type CampaignResult,
  type NodeRecord,
} from "./CampaignRunner";
import { isMain, readJson } from "./cli";
import {
  isSweepFile,
  MISSIONS,
  STAGES,
  type SweepFile,
  type SweepResult,
} from "./MissionSweep";
import { DIFFICULTIES, PLAYERS } from "./scenario";

const pct = (n: number, d: number) =>
  d === 0 ? "-" : `${Math.round((100 * n) / d)}% (${n}/${d})`;

function median(values: number[]): number | string {
  if (values.length === 0) return "-";
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const mean = (values: number[]) =>
  values.length === 0
    ? "-"
    : (values.reduce((a, b) => a + b, 0) / values.length).toFixed(2);

function table(head: string[], rows: (string | number)[][]): string {
  const line = (cells: (string | number)[]) => `| ${cells.join(" | ")} |`;
  return [line(head), line(head.map(() => "---")), ...rows.map(line)].join(
    "\n",
  );
}

const wins = (rs: SweepResult[]) => rs.filter((r) => r.result === "Won");
const winRate = (rs: SweepResult[]) => pct(wins(rs).length, rs.length);
const withDead = (rs: SweepResult[]) =>
  pct(wins(rs).filter((r) => r.deadMarines > 0).length, wins(rs).length);
const seconds = (rs: SweepResult[]) => {
  const m = median(wins(rs).map((r) => r.simMs / 1000));
  return typeof m === "number" ? Math.round(m) : m;
};

function missionSection(file: SweepFile): string[] {
  const all = file.results;
  const out: string[] = [];
  const pick = (f: Partial<SweepResult>) =>
    all.filter(
      (r) =>
        (f.difficulty === undefined || r.difficulty === f.difficulty) &&
        (f.player === undefined || r.player === f.player) &&
        (f.stage === undefined || r.stage === f.stage) &&
        (f.mission === undefined || r.mission === f.mission),
    );
  const count = (result: string) =>
    all.filter((r) => r.result === result).length;
  out.push(
    "## Missions",
    `Commit \`${file.commit}\`, ${all.length} missions: ${count("Won")} won, ${count("Lost")} lost, ${count("Timeout")} timeouts (${file.maxSimMs / 60000} simulated minutes), ${count("Exception")} exceptions. A timeout or exception counts against the win rate.`,
  );
  for (const player of PLAYERS) {
    out.push(
      `### Win rate, ${player} player (all mission types)`,
      table(
        ["Difficulty", ...STAGES],
        DIFFICULTIES.map((d) => [
          d,
          ...STAGES.map((stage) =>
            winRate(pick({ difficulty: d, player, stage })),
          ),
        ]),
      ),
      `### Win rate without Default missions, ${player} player`,
      "Campaign Default missions have no objectives, so they are shown apart. The boss is unaffected.",
      table(
        ["Difficulty", ...STAGES],
        DIFFICULTIES.map((d) => [
          d,
          ...STAGES.map((stage) =>
            winRate(
              pick({ difficulty: d, player, stage }).filter(
                (r) => r.mission !== MissionType.Default,
              ),
            ),
          ),
        ]),
      ),
    );
  }
  out.push(
    "### Casualties and time, all stages",
    table(
      [
        "Difficulty",
        "Player",
        "Win rate",
        "Wins with a dead marine",
        "Dead marines per win",
        "Median seconds to win",
        "Timeouts",
        "Exceptions",
      ],
      DIFFICULTIES.flatMap((d) =>
        PLAYERS.map((player) => {
          const rs = pick({ difficulty: d, player });
          return [
            d,
            player,
            winRate(rs),
            withDead(rs),
            mean(wins(rs).map((r) => r.deadMarines)),
            seconds(rs),
            rs.filter((r) => r.result === "Timeout").length,
            rs.filter((r) => r.result === "Exception").length,
          ];
        }),
      ),
    ),
    "### By mission type, all difficulties",
    "Regular combat stages only; the boss is its own row.",
  );
  const rows: (string | number)[][] = [];
  for (const mission of MISSIONS) {
    for (const player of PLAYERS) {
      const rs = pick({ player, mission }).filter((r) => r.stage !== "boss");
      rows.push([
        mission,
        player,
        ...STAGES.filter((s) => s !== "boss").map((s) =>
          winRate(rs.filter((r) => r.stage === s)),
        ),
        winRate(rs),
        withDead(rs),
      ]);
    }
  }
  for (const player of PLAYERS) {
    const rs = pick({ player, stage: "boss" });
    rows.push(["Boss", player, "-", "-", "-", winRate(rs), withDead(rs)]);
  }
  out.push(
    table(
      [
        "Mission",
        "Player",
        "opening",
        "middle",
        "late",
        "all",
        "Wins with a dead marine",
      ],
      rows,
    ),
  );
  return out;
}

const spent = (n: NodeRecord) =>
  n.spent.heal + n.spent.recruit + n.spent.revive + n.spent.supplies;
const isFight = (n: NodeRecord) =>
  n.mission !== undefined && n.result !== undefined;

function campaignSection(file: CampaignFile): string[] {
  const of = (d: string, p: string) =>
    file.results.filter((r) => r.difficulty === d && r.player === p);
  const causes = (rs: CampaignResult[]) => {
    const tally = new Map<string, number>();
    for (const r of rs)
      if (r.result === "Defeat")
        tally.set(r.cause, (tally.get(r.cause) ?? 0) + 1);
    return (
      [...tally]
        .sort((a, b) => b[1] - a[1])
        .map(([cause, n]) => `${cause} ${n}`)
        .join(", ") || "-"
    );
  };
  const pairs = DIFFICULTIES.flatMap((d) =>
    PLAYERS.map((p) => [d, p] as const),
  );
  const out = [
    "## Campaigns",
    `Commit \`${file.commit}\`, short campaigns (map growth ${file.growth}), prologue skipped.`,
    table(
      [
        "Difficulty",
        "Player",
        "Completed",
        "Median depth (rank of 0-6)",
        "Causes of defeat",
      ],
      pairs.map(([d, p]) => {
        const rs = of(d, p);
        return [
          d,
          p,
          pct(rs.filter((r) => r.result === "Victory").length, rs.length),
          median(rs.map((r) => r.depth)),
          causes(rs),
        ];
      }),
    ),
    "### Credits per node (mean; the number of nodes is the sample)",
    table(
      [
        "Difficulty",
        "Player",
        "Nodes",
        "Before spending",
        "Heal",
        "Recruit",
        "Revive",
        "Supplies",
        "Earned",
        "After",
        "Fit at squad pick",
      ],
      pairs.map(([d, p]) => {
        const ns = of(d, p).flatMap((r) => r.nodes);
        return [
          d,
          p,
          ns.length,
          mean(ns.map((n) => n.creditsBefore)),
          mean(ns.map((n) => n.spent.heal)),
          mean(ns.map((n) => n.spent.recruit)),
          mean(ns.map((n) => n.spent.revive)),
          mean(ns.map((n) => n.spent.supplies)),
          mean(ns.map((n) => n.earned)),
          mean(ns.map((n) => n.creditsAfter)),
          mean(ns.map((n) => n.fit)),
        ];
      }),
    ),
    "### By rank, all difficulties",
    table(
      [
        "Rank",
        "Player",
        "Fights",
        "Won",
        "Median credits before spending",
        "Median spent",
        "Mean fit",
      ],
      [0, 1, 2, 3, 4, 5, 6].flatMap((rank) =>
        PLAYERS.map((p) => {
          const ns = file.results
            .filter((r) => r.player === p)
            .flatMap((r) => r.nodes)
            .filter((n) => n.rank === rank);
          const fights = ns.filter(isFight);
          return [
            rank,
            p,
            fights.length,
            pct(fights.filter((n) => n.result === "Won").length, fights.length),
            median(ns.map((n) => n.creditsBefore)),
            median(ns.map(spent)),
            mean(ns.map((n) => n.fit)),
          ];
        }),
      ),
    ),
  ];
  return out;
}

/** Can a win that cost soldiers pay for replacing one of them? */
function solvencySection(
  missions: SweepFile,
  campaigns: CampaignFile,
): string[] {
  const cost = CAMPAIGN_DEFAULTS.RECRUIT_COST;
  const rows = DIFFICULTIES.flatMap((d) =>
    PLAYERS.map((p) => {
      const sweep = wins(
        missions.results.filter((r) => r.difficulty === d && r.player === p),
      ).filter((r) => r.deadMarines > 0);
      const played = campaigns.results
        .filter((r) => r.difficulty === d && r.player === p)
        .flatMap((r) => r.nodes)
        .filter((n) => n.result === "Won" && (n.deadMarines ?? 0) > 0);
      return [
        d,
        p,
        sweep.length,
        median(sweep.map((r) => r.credits)),
        median(sweep.map((r) => r.deadMarines)),
        pct(sweep.filter((r) => r.credits >= cost).length, sweep.length),
        pct(
          sweep.filter((r) => r.credits >= cost * r.deadMarines).length,
          sweep.length,
        ),
        played.length,
        median(played.map((n) => n.earned)),
      ];
    }),
  );
  return [
    "## What a costly win pays for",
    `A costly win is a won mission with at least one dead marine. A recruit costs ${cost}, a revival (Clone only) ${CAMPAIGN_DEFAULTS.REVIVE_COST}, healing ${CAMPAIGN_DEFAULTS.HEAL_COST}.`,
    table(
      [
        "Difficulty",
        "Player",
        "Costly wins (sweep)",
        "Median reward",
        "Median dead",
        "Pays one recruit",
        "Pays all the dead",
        "Costly wins (campaigns)",
        "Median reward there",
      ],
      rows,
    ),
  ];
}

export function renderReport(
  missions: SweepFile,
  campaigns: CampaignFile,
  preamble = "",
): string {
  return [
    "# Voidlock balance baseline",
    preamble,
    ...missionSection(missions),
    ...campaignSection(campaigns),
    ...solvencySection(missions, campaigns),
  ]
    .filter(Boolean)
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
  if (!values.missions || !values.campaigns || !values.out) {
    throw new Error("Need --missions, --campaigns and --out");
  }
  const missions = readJson(values.missions);
  const campaigns = readJson(values.campaigns);
  if (!isSweepFile(missions))
    throw new Error(`Not a sweep file: ${values.missions}`);
  if (!isCampaignFile(campaigns))
    throw new Error(`Not a campaign file: ${values.campaigns}`);
  mkdirSync(dirname(values.out), { recursive: true });
  writeFileSync(values.out, renderReport(missions, campaigns));
}

if (isMain("BalanceReport")) main();
