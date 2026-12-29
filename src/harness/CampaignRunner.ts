/**
 * Plays whole campaigns through the real campaign manager with an automated
 * player and one simple spending policy. See docs/spec/balance.md.
 *
 *   tsx --tsconfig ./tsconfig.json src/harness/CampaignRunner.ts --out c.json
 */
import { missionTuning } from "@src/engine/campaign/DifficultyPresets";
import { parseArgs } from "node:util";
import { CampaignManager } from "@src/engine/campaign/CampaignManager";
import { EventManager } from "@src/engine/campaign/EventManager";
import { MetaManager } from "@src/engine/campaign/MetaManager";
import { MockStorageProvider } from "@src/engine/persistence/MockStorageProvider";
import {
  CAMPAIGN_DEFAULTS,
  DEFAULT_ARCHETYPES,
} from "@src/engine/config/CampaignDefaults";
import { calculateMapSize } from "@src/shared/campaign_types";
import type {
  CampaignNode,
  CampaignSoldier,
  CampaignState,
  MissionReport,
} from "@src/shared/campaign_types";
import { Logger, LogLevel } from "@src/shared/Logger";
import { ItemLibrary, MissionType, UnitState } from "@src/shared/types";
import type { GameState } from "@src/shared/types";
import {
  commitHash,
  isMain,
  listOf,
  parseShard,
  positiveInt,
  readJson,
  writeJson,
} from "./cli";
import { DEFAULT_MAX_SIM_MS, runMission, type MissionRun } from "./MissionRun";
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
import { applyOverrides, NO_OVERRIDES, ruleValues } from "./overrides";
import type { PlayerName } from "./TacticalPlayer";

const SQUAD_SIZE = 4;
/** A campaign is given up after this many losses of one mission. */
const MAX_NODE_LOSSES = 12;
/** What a new campaign's squad carries without paying (the client's default). */
const STARTING_SUPPLIES: Record<string, number> = {
  medkit: 1,
  frag_grenade: 2,
};

export interface Spending {
  heal: number;
  recruit: number;
  revive: number;
  supplies: number;
}

export interface MissionAttempt {
  result: string;
  simMs: number;
  deadMarines: number;
  spawned?: Record<string, number>;
}

export interface NodeRecord {
  nodeId: string;
  rank: number;
  type: string;
  mission?: string;
  eventAmbush?: boolean;
  creditsBefore: number;
  creditsAfter: number;
  /** Healthy soldiers when the squad was picked, after spending. */
  fit: number;
  spent: Spending;
  earned: number;
  attempts: number;
  missionAttempts?: MissionAttempt[];
  result?: string;
  deadMarines?: number;
}

export type DefeatCause =
  | "none"
  | "ironman loss"
  | "boss lost"
  | "bankrupt"
  | "12 losses on a node"
  | "exception"
  | "stuck";

export interface CampaignResult {
  difficulty: Difficulty;
  player: PlayerName;
  seed: number;
  result: "Victory" | "Defeat";
  cause: DefeatCause;
  /** Highest rank reached, of `ranks` - 1. */
  depth: number;
  ranks: number;
  nodes: NodeRecord[];
}

const fitSoldiers = (state: CampaignState) =>
  state.roster.filter((s) => s.status === "Healthy");

/** What the client's equipment screen offers without an unlock. */
const BASIC_GEAR = ["mine"];
/**
 * The gear the tactical player buys. No sentries: a mine and a sentry together
 * lose missions, so the reference player takes only the mine.
 */
function gearOnSale(state: CampaignState): string[] {
  const unlocked = [...BASIC_GEAR, ...(state.unlockedItems ?? [])];
  return ["mine", "stimpack"].filter((id) => unlocked.includes(id));
}

/**
 * Supplies at full price, which is what the game charges for them both in the
 * ready room and at a Supply Depot.
 */
export function buySupplies(
  manager: CampaignManager,
  supplies: Record<string, number>,
  spent: Spending,
): void {
  const state = manager.getState();
  if (!state) return;
  const wanted = [
    ...Object.entries(LOADOUT).map(([id, limit]) => ({ id, limit, keep: 0 })),
    ...gearOnSale(state).map((id) => ({
      id,
      limit: 2,
      keep: CAMPAIGN_DEFAULTS.RECRUIT_COST,
    })),
  ];
  for (const { id: itemId, limit, keep } of wanted) {
    const cost = ItemLibrary[itemId].cost;
    while (
      (supplies[itemId] ?? 0) < limit &&
      manager.canSpend(cost) &&
      state.scrap - cost >= keep
    ) {
      const before = state.scrap;
      manager.spendScrap(cost);
      spent.supplies += before - state.scrap;
      supplies[itemId] = (supplies[itemId] ?? 0) + 1;
    }
  }
}

/**
 * The spending policy: keep four fit soldiers (heal the wounded first, then
 * recruit; on Clone revive a promoted soldier if that leaves the money to
 * fill the other empty places),
 * then top grenades and medkits up to two each while the manager allows it,
 * then mines and stimpacks while the price of a recruit is left.
 * `sells` is false where the ready room sells nothing (a Limited economy).
 */
export function spend(
  manager: CampaignManager,
  supplies: Record<string, number>,
  sells = true,
): Spending {
  const spent: Spending = { heal: 0, recruit: 0, revive: 0, supplies: 0 };
  const state = manager.getState();
  if (!state) return spent;
  const pay = (kind: keyof Spending, action: () => unknown): boolean => {
    const before = state.scrap;
    const done = action();
    spent[kind] += before - state.scrap;
    return !!done;
  };

  for (const soldier of state.roster.filter((s) => s.status === "Wounded")) {
    if (fitSoldiers(state).length >= SQUAD_SIZE) break;
    pay("heal", () => manager.healSoldier(soldier.id));
  }
  while (fitSoldiers(state).length < SQUAD_SIZE) {
    const veteran = state.roster
      .filter((s) => s.status === "Dead" && s.level > 1)
      .sort((a, b) => b.level - a.level)[0];
    // Reviving must not leave another place in the squad empty
    const others = SQUAD_SIZE - fitSoldiers(state).length - 1;
    const needed =
      CAMPAIGN_DEFAULTS.REVIVE_COST + others * CAMPAIGN_DEFAULTS.RECRUIT_COST;
    if (veteran && state.scrap >= needed) {
      if (pay("revive", () => manager.reviveSoldier(veteran.id))) continue;
    }
    if (!manager.hasRosterSpace() || !manager.canAffordRecruit()) break;
    const archetype =
      DEFAULT_ARCHETYPES[state.roster.length % DEFAULT_ARCHETYPES.length];
    if (!pay("recruit", () => manager.recruitSoldier(archetype))) break;
  }
  if (sells) buySupplies(manager, supplies, spent);
  return spent;
}

/** Fit soldiers, veterans first; the client deploys nobody else. */
export function pickSquad(state: CampaignState): CampaignSoldier[] {
  return [...fitSoldiers(state)]
    .sort((a, b) => b.xp - a.xp)
    .slice(0, SQUAD_SIZE);
}

/** Fight when four are fit; otherwise prefer a node without a fight. */
export function pickNode(
  manager: CampaignManager,
  fit: number,
): CampaignNode | undefined {
  const order =
    fit >= SQUAD_SIZE
      ? ["Boss", "Combat", "Elite", "Event", "Shop"]
      : ["Shop", "Event", "Combat", "Elite", "Boss"];
  return [...manager.getAvailableNodes()].sort(
    (a, b) =>
      order.indexOf(a.type) - order.indexOf(b.type) || a.id.localeCompare(b.id),
  )[0];
}

/**
 * Takes free rewards. A distress call can turn into a fight, so it is answered
 * only by a full squad; the broker's intel buys nothing and is declined.
 */
export function resolveEvent(
  manager: CampaignManager,
  node: CampaignNode,
): { ambush: boolean } {
  const { event, prng } = EventManager.drawEvent(node);
  const state = manager.getState();
  const fit = state ? fitSoldiers(state).length : 0;
  const wanted = event.choices.find(
    (c) => !c.cost && c.reward && (!c.risk?.ambush || fit >= SQUAD_SIZE),
  );
  const fallback = event.choices.find((c) => !c.cost && !c.reward && !c.risk);
  const choice = wanted ?? fallback ?? event.choices[0];
  return manager.applyEventChoice(node.id, choice, prng);
}

/** The report the client makes of a finished mission, with who got out. */
export function reportFor(
  node: CampaignNode,
  seed: number,
  run: MissionRun,
  squad: CampaignSoldier[],
): MissionReport {
  const state: GameState | null = run.state;
  const won = run.data.result === "Won";
  const units = state?.units.filter((u) => u.archetypeId !== "vip") ?? [];
  return {
    nodeId: node.id,
    seed,
    result: won ? "Won" : "Lost",
    aliensKilled: run.data.kills,
    scrapGained: run.data.credits,
    intelGained: won ? 5 : 0,
    timeSpent: run.data.simMs,
    soldierResults: squad.map((s) => {
      const u = units.find((unit) => unit.id === s.id);
      const extracted = u?.state === UnitState.Extracted;
      // A mission that never ends is aborted: whoever is still inside is lost
      const dead =
        !u ||
        u.state === UnitState.Dead ||
        (run.data.result === "Timeout" && !extracted);
      return {
        soldierId: s.id,
        name: s.name,
        xpBefore: 0,
        xpGained: 0,
        kills: u?.kills ?? 0,
        promoted: false,
        status: dead ? "Dead" : u.hp < u.maxHp ? "Wounded" : "Healthy",
        recoveryTime: 0,
        extracted: !!extracted,
      };
    }),
  };
}

export interface CampaignCase {
  difficulty: Difficulty;
  player: PlayerName;
  seed: number;
}

export function playCampaign(
  c: CampaignCase,
  growth = 1.0,
  maxSimMs = DEFAULT_MAX_SIM_MS,
  overrides = NO_OVERRIDES,
  economy: "preset" | "open" = "preset",
  startingSupplies: Record<string, number> = STARTING_SUPPLIES,
): CampaignResult {
  const storage = new MockStorageProvider();
  const manager = new CampaignManager(storage, new MetaManager(storage));
  manager.startNewCampaign({
    seed: c.seed,
    difficulty: c.difficulty,
    overrides: {
      skipPrologue: true,
      ...ruleValues(c.difficulty, overrides),
      ...(economy === "open" ? { economyMode: "Open" as const } : {}),
    },
    mapGrowthRate: growth,
  });
  const supplies = { ...startingSupplies };
  const nodes: NodeRecord[] = [];
  let cause: DefeatCause = "none";
  let depth = 0;

  const state = manager.getState();
  if (!state) throw new Error("No campaign");
  // startNewCampaign drops the fields it does not name
  Object.assign(
    state.rules,
    missionTuning(ruleValues(c.difficulty, overrides)),
  );
  const ranks = Math.max(...state.nodes.map((n) => n.rank)) + 1;

  while (state.status === "Active" && cause === "none") {
    const creditsBefore = state.scrap;
    const spent = spend(
      manager,
      supplies,
      state.rules.economyMode !== "Limited",
    );
    const node = pickNode(manager, fitSoldiers(state).length);
    if (!node || !manager.selectNode(node.id)) {
      cause = "stuck";
      break;
    }
    depth = Math.max(depth, node.rank);
    const record: NodeRecord = {
      nodeId: node.id,
      rank: node.rank,
      type: node.type,
      creditsBefore,
      creditsAfter: state.scrap,
      fit: fitSoldiers(state).length,
      spent,
      earned: 0,
      attempts: 0,
    };
    nodes.push(record);

    if (node.type === "Shop" || node.type === "Event") {
      const paid = state.scrap;
      if (node.type === "Shop") {
        buySupplies(manager, supplies, record.spent);
        manager.advanceCampaignWithoutMission(node.id, 0, 0);
      } else if (resolveEvent(manager, node).ambush) {
        // The node is now a fight and is picked again on the next turn
        record.result = "Ambush";
      }
      record.earned = state.scrap - paid;
      record.creditsAfter = state.scrap;
      continue;
    }

    const squad = pickSquad(state);
    if (squad.length === 0) break;
    const mission = node.missionType ?? MissionType.RecoverIntel;
    record.mission = mission;
    record.eventAmbush = node.eventAmbush;
    record.missionAttempts = [];
    let outcome = "Retry";
    let run: MissionRun | null = null;
    while (outcome === "Retry" && record.attempts < MAX_NODE_LOSSES) {
      run = runMission(
        {
          seed: node.mapSeed,
          // A retry is played differently by a person: roll the dice again
          engineSeed: node.mapSeed + record.attempts * 1000003,
          mission,
          node: node.type,
          size: calculateMapSize(node.rank, state.rules.mapGrowthRate),
          depth: node.rank,
          generator: state.rules.mapGeneratorType,
          baseEnemyCount: state.rules.baseEnemyCount,
          enemyGrowthPerMission: state.rules.enemyGrowthPerMission,
          tuning: missionTuning(state.rules, node),
          bonusLootCount: node.bonusLootCount,
          ...overrides.mission,
          squad: squadFrom(squad, supplies),
          player: c.player,
          playerRules: overrides.playerRules,
          tactics: overrides.tactics,
        },
        maxSimMs,
      );
      record.attempts++;
      record.missionAttempts.push({
        result: run.data.result,
        simMs: run.data.simMs,
        deadMarines: run.data.deadMarines,
        spawned: run.data.spawned,
      });
      if (run.data.result === "Exception") break;
      outcome = manager.reconcileMission(
        reportFor(node, node.mapSeed, run, squad),
      );
    }
    if (!run) break;
    record.result = run.data.result;
    record.deadMarines = run.data.deadMarines;
    record.earned = outcome === "Retry" ? 0 : run.data.credits;
    record.creditsAfter = state.scrap;
    // Used supplies are gone; a retried mission starts with the same ones
    if (outcome !== "Retry" && run.state) {
      for (const itemId of Object.keys(supplies)) {
        supplies[itemId] = run.state.squadInventory[itemId] ?? 0;
      }
    }
    if (run.data.result === "Exception") cause = "exception";
    else if (outcome === "Retry") cause = "12 losses on a node";
    else if (outcome === "Defeat") {
      if (run.data.result === "Won") cause = "bankrupt";
      else if (state.rules.difficulty === "Ironman") cause = "ironman loss";
      else cause = node.type === "Boss" ? "boss lost" : "bankrupt";
    }
  }

  const victory = state.status === "Victory";
  if (!victory && cause === "none") cause = "bankrupt";
  return {
    difficulty: c.difficulty,
    player: c.player,
    seed: c.seed,
    result: victory ? "Victory" : "Defeat",
    cause: victory ? "none" : cause,
    depth,
    ranks,
    nodes,
  };
}

export function campaignCases(o: {
  seed: number;
  campaigns: number;
  difficulties: readonly Difficulty[];
  players: readonly PlayerName[];
}): CampaignCase[] {
  const cases: CampaignCase[] = [];
  for (let i = 0; i < o.campaigns; i++) {
    for (const difficulty of o.difficulties) {
      for (const player of o.players)
        cases.push({ difficulty, player, seed: spreadSeed(o.seed, i) });
    }
  }
  return cases;
}

export interface CampaignFile {
  commit: string;
  growth: number;
  overrides?: string[];
  loadout?: Record<string, number>;
  /** "open" where --economy open replaced every preset's own economy. */
  economy?: "preset" | "open";
  results: CampaignResult[];
}

export function isCampaignFile(value: unknown): value is CampaignFile {
  return (
    typeof value === "object" &&
    value !== null &&
    "growth" in value &&
    "results" in value
  );
}

function main(): void {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    options: {
      seed: { type: "string" },
      campaigns: { type: "string" },
      length: { type: "string" },
      difficulties: { type: "string" },
      players: { type: "string" },
      shard: { type: "string" },
      override: { type: "string", multiple: true },
      economy: { type: "string" },
      loadout: { type: "string" },
      merge: { type: "boolean" },
      commit: { type: "string" },
      out: { type: "string" },
    },
  });
  Logger.setLevel(LogLevel.ERROR);

  if (values.merge) {
    const files = positionals.map((file) => {
      const parsed = readJson(file);
      if (!isCampaignFile(parsed))
        throw new Error(`Not a campaign file: ${file}`);
      return parsed;
    });
    if (
      new Set(
        files.map((f) =>
          JSON.stringify([f.commit, f.overrides, f.economy, f.loadout]),
        ),
      ).size !== 1
    )
      throw new Error("Shards of different commits");
    writeJson(
      { ...files[0], results: mergeShards(files.map((f) => f.results)) },
      values.out,
    );
    return;
  }

  const growth = values.length === "long" ? 0.5 : 1.0;
  let cases = campaignCases({
    seed: positiveInt(values.seed, 500, "seed"),
    campaigns: positiveInt(values.campaigns, 16, "campaigns"),
    difficulties: listOf(values.difficulties, DIFFICULTIES, "difficulties"),
    players: listOf(values.players, PLAYERS, "players"),
  });
  if (values.shard) {
    const { index, count } = parseShard(values.shard);
    cases = cases.filter((_, i) => i % count === index);
  }
  const economy = values.economy ?? "preset";
  if (economy !== "preset" && economy !== "open")
    throw new Error(`Invalid --economy: ${economy}`);
  const overrides = applyOverrides(values.override);
  const loadout = values.loadout ? parseLoadout(values.loadout) : undefined;
  writeJson(
    {
      commit: commitHash(values.commit),
      growth,
      overrides: overrides.list,
      economy,
      loadout,
      results: cases.map((c) =>
        playCampaign(c, growth, DEFAULT_MAX_SIM_MS, overrides, economy, loadout),
      ),
    },
    values.out,
  );
}

if (isMain("CampaignRunner")) main();
