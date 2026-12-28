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
import { ALIVE_AT_SECONDS } from "./MissionTrace";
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
/** Every win rate, with how many wins brought a soldier out and how many none. */
const winRate = (rs: SweepResult[]) => {
  const won = wins(rs);
  if (won.length === 0) return pct(0, rs.length);
  const out = won.filter((r) => r.extractedMarines > 0).length;
  return `${pct(won.length, rs.length)}; out ${out}, wipe ${won.length - out}`;
};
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

const share = (n: number, d: number) =>
  d === 0 ? 0 : Math.round((100 * n) / d);

const BOSS_ROW = "Boss";
const inRow = (row: string) => (r: SweepResult) =>
  row === BOSS_ROW
    ? r.stage === "boss"
    : r.stage !== "boss" && r.mission === row;

/** One table per player: mission types down, stages across. */
function byMissionAndStage(
  all: SweepResult[],
  cell: (rs: SweepResult[], boss: boolean) => string,
): string[] {
  const stages = STAGES.filter((s) => s !== "boss");
  return PLAYERS.flatMap((player) => [
    `**${player}**`,
    table(
      ["Mission", ...stages],
      [...MISSIONS, BOSS_ROW].map((row) => {
        const rs = all.filter((r) => r.player === player).filter(inRow(row));
        const boss = row === BOSS_ROW;
        return [
          row,
          ...stages.map((stage, i) => {
            if (boss) return i === 0 ? cell(rs, true) : "";
            return cell(
              rs.filter((r) => r.stage === stage),
              false,
            );
          }),
        ];
      }),
    ),
  ]);
}

/** When a mission is lost, and how deadly the walk back to extraction is. */
function lethalitySection(missions: SweepFile): string[] {
  const all = missions.results;
  if (all.every((r) => r.progress === undefined)) return [];
  const lost = (rs: SweepResult[]) => {
    const l = rs.filter((r) => r.result !== "Won");
    const at = (p: string) =>
      share(l.filter((r) => r.progress === p).length, l.length);
    return l.length === 0
      ? "-"
      : `${at("none")} / ${at("some")} / ${at("all")} (${l.length})`;
  };
  const walk = (rs: SweepResult[]) => {
    const dead = rs.reduce((n, r) => n + r.deadMarines, 0);
    const after = rs.reduce((n, r) => n + (r.deadOnWalk ?? 0), 0);
    return dead === 0 ? "-" : `${share(after, dead)}% (${after}/${dead})`;
  };
  return [
    "## When missions are lost",
    "Lost missions by the furthest they got, as % before any objective / after some / after all of them, with the number of losses. An objective counts once it is done or in a soldier's hands (the VIP: once freed). The boss row is under the first column. All difficulties together.",
    ...byMissionAndStage(all, lost),
    "## The walk back",
    "Share of dead marines who died after every objective was first secured, with the counts. All difficulties together.",
    "### Won missions",
    ...byMissionAndStage(all, (rs) => walk(wins(rs))),
    "### All missions, won and lost",
    ...byMissionAndStage(all, walk),
  ];
}

/** The VIP and the carried items: the timings the tuning plan measures. */
function objectiveSection(missions: SweepFile): string[] {
  const all = missions.results;
  if (all.every((r) => r.pickupMs === undefined)) return [];
  const rows = DIFFICULTIES.flatMap((d) =>
    PLAYERS.map((p) => {
      const rs = all.filter((r) => r.difficulty === d && r.player === p);
      const escorts = rs.filter((r) => r.mission === "EscortVIP");
      const rescued = escorts.filter((r) => typeof r.vipRescuedMs === "number");
      const carried = rs.flatMap(deliveries);
      const secured = rs.filter((r) => r.progress === "all");
      return [
        d,
        p,
        pct(
          escorts.filter((r) => r.vipDiedBeforeRescue).length,
          escorts.length,
        ),
        pct(rescued.length, escorts.length),
        pct(wins(rescued).length, rescued.length),
        `${median(carried.map((x) => Math.round(x / 1000)))} (${carried.length})`,
        `${mean(secured.map((r) => r.deadOnWalk ?? 0))} (${secured.length})`,
      ];
    }),
  );
  return [
    "## VIP and carried items",
    "Escort missions: the VIP dying unfreed, the VIP freed, and wins among those. Carried items: median seconds from first pickup to delivery, with the number delivered. Last column: marines dead after every objective was secured, per mission that got that far.",
    table(
      [
        "Difficulty",
        "Player",
        "VIP died before rescue",
        "VIP rescued",
        "Won after rescue",
        "Seconds pickup to delivery",
        "Dead after all secured",
      ],
      rows,
    ),
  ];
}

/** Milliseconds from first pickup to delivery, one per delivered item. */
export function deliveries(r: SweepResult): number[] {
  return Object.entries(r.deliveryMs ?? {}).map(
    ([id, ms]) => ms - (r.pickupMs?.[id] ?? ms),
  );
}

/** What the Director put on the map, from both players' missions. */
function spawnSection(missions: SweepFile): string[] {
  const all = missions.results;
  if (all.every((r) => r.spawned === undefined)) return [];
  const types = [
    ...new Set(all.flatMap((r) => Object.keys(r.spawned ?? {}))),
  ].sort();
  const cells = STAGES.flatMap((stage) =>
    DIFFICULTIES.map((difficulty) => ({
      stage,
      difficulty,
      rs: all.filter((r) => r.stage === stage && r.difficulty === difficulty),
    })),
  );
  const rows = cells
    .filter(({ rs }) => rs.length > 0)
    .map(({ stage, difficulty, rs }) => {
      const spawned = (type: string) =>
        rs.reduce((n, r) => n + (r.spawned?.[type] ?? 0), 0) / rs.length;
      return [
        stage,
        difficulty,
        rs.length,
        ...ALIVE_AT_SECONDS.map((_, i) => {
          const running = rs.flatMap((r) => r.aliveAt?.[i] ?? []);
          return `${mean(running)} (${running.length})`;
        }),
        ...types.map((type) => spawned(type).toFixed(1)),
      ];
    });
  return [
    "## Enemies",
    "Mean living enemies at each time, over the missions still running then (their number in brackets; short missions drop out), and mean enemies that appeared per mission by type. Both players together. Hives are placed by the mission, not the Director.",
    table(
      [
        "Stage",
        "Difficulty",
        "Missions",
        ...ALIVE_AT_SECONDS.map((s) => `Alive at ${s} s`),
        ...types,
      ],
      rows,
    ),
  ];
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
    ...lethalitySection(missions),
    ...objectiveSection(missions),
    ...spawnSection(missions),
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
