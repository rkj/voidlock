import type { CampaignState } from "@src/shared/campaign_types";
import { CampaignStateSchema } from "@src/shared/campaign_types";
import { PRNG } from "@src/shared/PRNG";
import { SectorMapGenerator } from "@src/engine/generators/SectorMapGenerator";
import { canStillFieldSoldier } from "./Bankruptcy";
import { rulesForDifficulty } from "./DifficultyPresets";
import { RosterManager } from "./RosterManager";
import { fullHealth } from "./SoldierHealth";

/**
 * Why a stored campaign was not loaded.
 * - `unreadable`: the stored text cannot be parsed.
 * - `not-a-campaign`: nothing to rebuild a campaign from.
 * - `unsupported-version`: written by a newer game, or the version is garbled.
 * - `invalid`: a field has the wrong shape.
 * - `no-route`: the sector map cannot be played to its end.
 * - `no-soldiers`: a played campaign has lost its roster.
 */
export type CampaignRefusalReason =
  | "unreadable"
  | "not-a-campaign"
  | "unsupported-version"
  | "invalid"
  | "no-route"
  | "no-soldiers";

export type CampaignLoadResult =
  | { status: "empty" }
  | { status: "loaded"; migrated: boolean }
  | { status: "refused"; reason: CampaignRefusalReason; detail: string };

type ReadResult =
  | { state: CampaignState; migrated: boolean }
  | { reason: CampaignRefusalReason; detail: string };

/** The newest save format this build understands. */
const SAVE_MAJOR = 1;
const SAVE_MINOR = 0;

/**
 * Turns stored data into a playable campaign, or says why it cannot.
 * Reads only: the stored data is never changed.
 */
export function readCampaign(data: unknown): ReadResult {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { reason: "not-a-campaign", detail: "The save is not an object." };
  }

  // Deep clone to avoid mutating the cached object in memory
  const raw = structuredClone(data);

  const nodes: unknown = Reflect.get(raw, "nodes");
  const hasNodes = Array.isArray(nodes) && nodes.length > 0;
  if (!hasNodes && typeof Reflect.get(raw, "seed") !== "number") {
    return {
      reason: "not-a-campaign",
      detail: "The save has neither a sector map nor a seed.",
    };
  }

  const version: unknown = Reflect.get(raw, "version");
  if (version && !isSupportedVersion(version)) {
    return {
      reason: "unsupported-version",
      detail: `Save version ${String(version)} is not supported.`,
    };
  }

  fillMissingFields(raw);

  const parsed = CampaignStateSchema.safeParse(raw);
  if (!parsed.success) {
    return { reason: "invalid", detail: parsed.error.message };
  }

  const state = parsed.data;
  if (state.saveVersion < 1) {
    state.saveVersion = 1;
  }

  if (state.status !== "Active") {
    return { state, migrated: repositionNodes(state) };
  }
  try {
    const topped = addGearHealth(state);
    const read = repairActiveCampaign(state);
    if (topped && "state" in read) read.migrated = true;
    return read;
  } catch (e) {
    // Rebuilding a roster throws on an archetype this game does not have.
    return { reason: "invalid", detail: String(e) };
  }
}

function isSupportedVersion(version: unknown): boolean {
  if (typeof version !== "string") return false;
  const match = /^(\d+)\.(\d+)(\.\d+)?/.exec(version);
  if (!match) return false;
  const major = Number(match[1]);
  return (
    major < SAVE_MAJOR ||
    (major === SAVE_MAJOR && Number(match[2]) <= SAVE_MINOR)
  );
}

/**
 * Older saves left gear out of a fit soldier's current health, so that an
 * armoured soldier looked hurt and started missions that way.
 */
function addGearHealth(state: CampaignState): boolean {
  let changed = false;
  for (const soldier of state.roster) {
    if (soldier.status !== "Healthy" || soldier.hp !== soldier.maxHp) continue;
    if (fullHealth(soldier) <= soldier.hp) continue;
    soldier.hp = fullHealth(soldier);
    changed = true;
  }
  return changed;
}

/** Fills what older saves did not store. */
function fillMissingFields(raw: object): void {
  if (!Reflect.get(raw, "version")) Reflect.set(raw, "version", "1.0.0");
  if (Reflect.get(raw, "seed") === undefined) Reflect.set(raw, "seed", 0);
  if (!Reflect.get(raw, "nodes")) Reflect.set(raw, "nodes", []);
  if (!Reflect.get(raw, "roster")) Reflect.set(raw, "roster", []);

  const stored: unknown = Reflect.get(raw, "rules");
  const defaults = {
    ...rulesForDifficulty("Clone"),
    mode: "Custom",
    startingScrap: 500,
    // A saved contract predating preset mission tuning uses legacy fallbacks.
    enemyGrowthPerMission: 1,
    turnDurationMs: undefined,
    bossRoomMaxSteps: undefined,
  };
  const rules =
    stored && typeof stored === "object" ? { ...defaults, ...stored } : defaults;
  Reflect.set(raw, "rules", rules);
}

/**
 * Makes sure an active campaign has a route and a roster to play it with.
 * A campaign nobody has played yet can be rebuilt from its seed; one with
 * history cannot lose its map or roster without losing progress.
 */
function repairActiveCampaign(state: CampaignState): ReadResult {
  const unplayed = state.history.length === 0;
  let migrated = false;

  if (state.nodes.length === 0) {
    if (!unplayed) {
      return { reason: "no-route", detail: "The sector map is missing." };
    }
    buildSectorMap(state);
    migrated = true;
  }

  if (state.roster.length === 0) {
    if (!unplayed) {
      return { reason: "no-soldiers", detail: "The roster is missing." };
    }
    state.roster = RosterManager.generateInitialRoster(
      new PRNG(state.seed),
      state.unlockedArchetypes,
    );
    migrated = true;
  }

  if (reopenRoute(state)) migrated = true;
  if (!hasPlayableRoute(state)) {
    return {
      reason: "no-route",
      detail: "No accessible node leads to the end of the sector.",
    };
  }

  if (repositionNodes(state)) migrated = true;

  if (!canStillFieldSoldier(state)) {
    state.status = "Defeat";
    state.defeatReason = "Bankruptcy";
    migrated = true;
  }

  return { state, migrated };
}

function buildSectorMap(state: CampaignState): void {
  const growthRate =
    state.rules.mapGrowthRate > 0 ? state.rules.mapGrowthRate : 0.5;
  state.nodes = SectorMapGenerator.generate({
    seed: state.rules.customSeed ?? state.seed,
    rankCount: Math.ceil(6 / growthRate) + 1,
    rules: state.rules,
  });
}

/**
 * Opens the next step of a route that has no accessible node: the first rank
 * if nothing was played, otherwise the successors of the last cleared node.
 */
function reopenRoute(state: CampaignState): boolean {
  if (state.nodes.some((n) => n.status === "Accessible")) return false;

  const cleared = state.nodes
    .filter((n) => n.status === "Cleared")
    .sort((a, b) => b.rank - a.rank);
  let next: string[] = [];
  if (cleared.length > 0) {
    next = cleared[0].connections;
  } else if (state.history.length === 0) {
    const first = Math.min(...state.nodes.map((n) => n.rank));
    next = state.nodes.filter((n) => n.rank === first).map((n) => n.id);
  }

  let opened = false;
  state.nodes.forEach((n) => {
    if (
      next.includes(n.id) &&
      (n.status === "Hidden" || n.status === "Revealed")
    ) {
      n.status = "Accessible";
      opened = true;
    }
  });
  return opened;
}

/** Every path from an accessible node must reach the end of the sector. */
function hasPlayableRoute(state: CampaignState): boolean {
  const byId = new Map(state.nodes.map((n) => [n.id, n]));
  const maxRank = Math.max(...state.nodes.map((n) => n.rank));
  const queue = state.nodes.filter((n) => n.status === "Accessible");
  if (queue.length === 0) return false;

  const seen = new Set(queue.map((n) => n.id));
  for (const node of queue) {
    if (node.type === "Boss" || node.rank === maxRank) continue;

    const successors = node.connections.flatMap((id) => {
      const next = byId.get(id);
      return next && next.status !== "Cleared" && next.status !== "Skipped"
        ? [next]
        : [];
    });
    if (successors.length === 0) return false;

    for (const next of successors) {
      if (!seen.has(next.id)) {
        seen.add(next.id);
        queue.push(next);
      }
    }
  }
  return true;
}

/**
 * Recompute node positions to ensure left-to-right layout (rank→x, lane→y).
 * Fixes saves created before the position swap fix.
 * Returns true if positions were changed.
 */
function repositionNodes(state: CampaignState): boolean {
  const nodes = state.nodes;
  if (nodes.length === 0) return false;

  const maxRank = Math.max(...nodes.map((n) => n.rank));
  const width = 800;
  const height = 600;
  const layers = maxRank + 1;

  // Check if migration is needed: rank 0 node should have smallest x
  const rank0 = nodes.find((n) => n.rank === 0);
  const expectedX = width / (layers + 1);
  if (rank0 && Math.abs(rank0.position.x - expectedX) < 1) return false;

  for (const node of nodes) {
    const nodesAtRank = nodes.filter((n) => n.rank === node.rank);
    const laneIndex = nodesAtRank.indexOf(node);
    const laneCount = nodesAtRank.length;
    node.position = {
      x: (width / (layers + 1)) * (node.rank + 1),
      y: (height / (laneCount + 1)) * (laneIndex + 1),
    };
  }
  return true;
}
