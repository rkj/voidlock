/**
 * Headless simulation audit (voidlock stuck-unit / crash detector).
 *
 * Runs seeded missions across mission types, generators, map sizes and squad
 * sizes and checks invariants every few ticks. Output is deterministic: the
 * same flags give byte-identical JSON. See src/harness/GEMINI.md.
 *
 * The "ai" player is the automated player of BalanceSimulator: start the
 * mission and let agent control run the squad.
 */
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { writeFileSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { CoreEngine } from "@src/engine/CoreEngine";
import { MapFactory } from "@src/engine/map/MapFactory";
import { GameGrid } from "@src/engine/GameGrid";
import { Pathfinder } from "@src/engine/Pathfinder";
import { LineOfSight } from "@src/engine/LineOfSight";
import { Logger, LogLevel } from "@src/shared/Logger";
import { PRNG, PRNG_VERSION } from "@src/shared/PRNG";
import { AI, ITEMS, DIRECTOR } from "@src/engine/config/GameConstants";
import { isVipExtracting, isVipLost } from "@src/engine/ai/behaviors/BehaviorUtils";
import { findAnchor } from "@src/engine/ai/carryDuty";
import { fallBackTo } from "@src/engine/ai/woundedDuty";
import {
  isCellDiscovered,
  isCellVisible,
} from "@src/shared/VisibilityUtils";
import { MathUtils } from "@src/shared/utils/MathUtils";
import type {
  CampaignNodeType,
  Command,
  CoreEngineConfig,
  Door,
  Enemy,
  GameState,
  MapDefinition,
  Objective,
  SquadConfig,
  Unit,
  Vector2,
} from "@src/shared/types";
import {
  CommandType,
  EnemyType,
  ItemLibrary,
  MapGeneratorType,
  MissionType,
  UnitState,
} from "@src/shared/types";
import { createEnemy } from "@src/engine/createEnemy";
import { EnemyIntroductionRules } from "@src/content/libraries";
import { asEnemyId, asItemId, asLootId } from "@src/shared/types/ids";
import { cellCenter } from "@src/shared/types/geometry";
import prologueMap from "@src/content/maps/prologue.json";
import { MapDefinitionSchema } from "@src/shared/schemas/map";
import type { RunResult } from "./BalanceSimulator";

/** One engine step (CoreEngine.SIM_TICK_MS). */
const TICK_MS = 16;
/** Positions, paths and states are sampled every this many ticks. */
const SAMPLE_TICKS = 8;

// Thresholds, derived from the game's own constants.
const DOOR_OPEN_MS = 1000; // Door.openDuration of every generator (1 s)
/** A door may be closing (1 s) and must then reopen (1 s); 3 s is a stuck wait. */
const DOOR_WAIT_LIMIT_MS = 3 * DOOR_OPEN_MS;
/** Movement goal but no displacement for this long (5 door cycles). */
const NO_PROGRESS_LIMIT_MS = 5 * DOOR_OPEN_MS;
/** Idle AI unit with nothing that explains it (one full channel + margin). */
const IDLE_LIMIT_MS = ITEMS.BASE_EXTRACT_TIME;
/**
 * Window for "moving but getting nowhere": two director turns. A unit that
 * visits at most this many cells in the window, without fighting, is looping.
 */
const LOOP_WINDOW_MS = 2 * DIRECTOR.TURN_DURATION_MS;
const LOOP_MAX_CELLS = 3;
/**
 * Backing off this often from about the same spot, with nothing new seen in
 * between, is a soldier walking to and fro (voidlock-r5vq0). Kills do not
 * count as progress: fresh aliens keep such a loop fed.
 */
const BACK_OFF_LOOP_COUNT = 10;
const BACK_OFF_LOOP_WINDOW_MS = 3 * DIRECTOR.TURN_DURATION_MS;
/**
 * No new cell discovered, no objective change, no extraction, no kill and no
 * damage for this long means the mission is stalled.
 */
const STALL_LIMIT_MS = 6 * DIRECTOR.TURN_DURATION_MS;
/** A soldier and an enemy in sight of each other with neither acting. */
const STANDOFF_LIMIT_MS = 10_000;
/** Missions still running after this much simulated time are timeouts. */
export const DEFAULT_MAX_SIM_MS = 8 * 60 * 1000;

export type ViolationKind =
  | "exception"
  | "map_generation_failure"
  | "timeout"
  | "no_progress"
  | "door_wait_too_long"
  | "idle_unexplained"
  | "movement_loop"
  | "standoff"
  | "mission_stalled"
  | "invalid_position"
  | "inside_wall"
  | "illegal_path"
  | "unreachable_target"
  | "unwinnable"
  | "invalid_stats"
  | "objective_abandoned";

export type PlayerKind = "ai" | "orders";

export interface AuditCase {
  mission: MissionType;
  node: CampaignNodeType | "none";
  generator: MapGeneratorType;
  size: number;
  squad: number;
  seed: number;
  /** "ai": only START_MISSION. "orders": also seeded random player orders. */
  player: PlayerKind;
  /** An enemy type the audit adds by hand, whether or not the Director would. */
  force?: EnemyType;
  /** PRNG stream the case runs on; see PRNG_VERSION. */
  prng?: number;
}

export interface Violation {
  kind: ViolationKind;
  replay: string;
  tick: number;
  t: number;
  entity?: string;
  detail: string;
  state?: unknown;
  stack?: string;
}

export interface CaseResult {
  case: string;
  result: RunResult | "Error" | "NotStarted";
  ticks: number;
  casualties: number;
  violations: Violation[];
  forced?: ForcedTally;
}

/** What the force-spawned type got up to, so a quiet run is not mistaken. */
/** How the windups of forced Breachers ended; the rest were still running. */
export interface BreachTally {
  started: number;
  destroyed: number;
  /** The door was opened first, with a soldier beside it or without. */
  openedBySoldier: number;
  openedByAlien: number;
  breacherDied: number;
}

export interface ForcedTally {
  breaches?: BreachTally;
  spawned: number;
  /** Ambushes, aims, heals, door breaches or sentries gone after. */
  actions: number;
}

export interface AuditSummary {
  cases: number;
  results: Record<string, number>;
  /** Number of (case, entity) pairs that hit each violation kind. */
  violationCounts: Record<string, number>;
  /** Number of cases with at least one violation of each kind. */
  casesAffected: Record<string, number>;
  winRate: Record<string, { cases: number; wins: number }>;
  violations: Violation[];
  forced?: ForcedTally;
}

export function formatCase(c: AuditCase): string {
  const force = c.force ? `,force=${c.force}` : "";
  const prng = (c.prng ?? 1) > 1 ? `,prng=${c.prng}` : "";
  return `mission=${c.mission},node=${c.node},gen=${c.generator},size=${c.size},squad=${c.squad},seed=${c.seed},player=${c.player}${force}${prng}`;
}

export function parseCase(text: string): AuditCase {
  const fields = new Map(
    text.split(",").map((part) => {
      const [k, v] = part.split("=");
      return [k.trim(), (v ?? "").trim()] as const;
    }),
  );
  const pick = <T extends string>(name: string, values: readonly T[]): T => {
    const raw = fields.get(name);
    const found = values.find((v) => v === raw);
    if (found === undefined) {
      throw new Error(`Invalid ${name} in case "${text}": ${raw}`);
    }
    return found;
  };
  const int = (name: string): number => {
    const n = Number(fields.get(name));
    if (!Number.isInteger(n)) {
      throw new Error(`Invalid ${name} in case "${text}"`);
    }
    return n;
  };
  return {
    mission: pick("mission", Object.values(MissionType)),
    node: pick("node", ["none", "Combat", "Elite", "Boss"] as const),
    generator: pick("gen", Object.values(MapGeneratorType)),
    size: int("size"),
    squad: int("squad"),
    seed: int("seed"),
    player: pick("player", ["ai", "orders"] as const),
    // Like a save, a case recorded without a version ran on the first stream
    prng: fields.has("prng") ? int("prng") : 1,
    ...(fields.has("force")
      ? { force: pick("force", Object.values(EnemyType)) }
      : {}),
  };
}

const SQUAD_ARCHETYPES = ["assault", "medic", "heavy", "scout"];

/** What every audit squad carries; the random player uses any of it. */
const SQUAD_INVENTORY = {
  medkit: 2,
  frag_grenade: 2,
  scanner: 1,
  mine: 1,
  autocannon: 1,
};

export function buildSquad(size: number): SquadConfig {
  return {
    soldiers: SQUAD_ARCHETYPES.slice(0, size).map((archetypeId) => ({
      archetypeId,
    })),
    inventory: { ...SQUAD_INVENTORY },
  };
}

export function buildMap(c: AuditCase): MapDefinition {
  if (c.mission === MissionType.Prologue) {
    return MapDefinitionSchema.parse(structuredClone(prologueMap));
  }
  return MapFactory.generate({
    width: c.size,
    height: c.size,
    type: c.generator,
    seed: c.seed,
    spawnPointCount: 1 + Math.max(0, Math.floor((c.size - 6) / 2)),
    bonusLootCount: c.seed % 3,
    prngVersion: c.prng,
  });
}

export function buildEngineConfig(
  c: AuditCase,
  map: MapDefinition,
): CoreEngineConfig {
  return {
    map,
    seed: c.seed,
    prngVersion: c.prng,
    squadConfig: buildSquad(c.squad),
    agentControlEnabled: true,
    debugOverlayEnabled: false,
    missionType: c.mission,
    nodeType: c.node === "none" ? undefined : c.node,
    campaignNodeId: c.node === "none" ? undefined : "audit-node",
    missionDepth: c.seed % 4,
  };
}

/**
 * Seeded stand-in for a player who interrupts the squad: move orders, stops,
 * holds, escorts, pickups and item use, including stale and dead targets.
 */
export class OrderPlayer {
  private prng: PRNG;
  private nextAt: number;
  private sentryOrdered = false;

  constructor(seed: number, prngVersion?: number) {
    this.prng = new PRNG(seed * 7919 + 17, prngVersion);
    this.nextAt = 3000;
  }

  private pick<T>(items: T[]): T | undefined {
    if (items.length === 0) return undefined;
    return items[this.prng.nextInt(0, items.length - 1)];
  }

  public orders(state: GameState): Command[] {
    if (state.t < this.nextAt) return [];
    this.nextAt = state.t + this.prng.nextInt(2000, 9000);

    const unit = this.pick(
      state.units.filter((u) => u.archetypeId !== "vip"),
    );
    if (!unit) return [];
    const unitIds = [unit.id];
    const cell = this.pick(state.map.cells);
    const target = cellCenter(cell ?? { x: 0, y: 0 });
    const resume: Command = { type: CommandType.EXPLORE, unitIds };
    const queue = this.prng.next() < 0.25;

    const verb = this.prng.nextInt(0, 9);
    // A random far cell almost never gets a sentry built, so the first order
    // puts one down where a soldier stands
    if (!this.sentryOrdered) {
      this.sentryOrdered = true;
      return [
        {
          type: CommandType.USE_ITEM,
          unitIds,
          itemId: asItemId("autocannon"),
          target: cellCenter(MathUtils.toCellCoord(unit.pos)),
        },
        { ...resume, queue: true },
      ];
    }

    switch (verb) {
      case 0:
        return [{ type: CommandType.MOVE_TO, unitIds, target, queue }];
      case 1:
        return [{ type: CommandType.STOP, unitIds }, resume];
      case 2:
        return [
          { type: CommandType.OVERWATCH_POINT, unitIds, target, queue },
          { ...resume, queue: true },
        ];
      case 3: {
        const other = this.pick(state.units.filter((u) => u.id !== unit.id));
        if (!other) return [];
        return [
          { type: CommandType.ESCORT_UNIT, unitIds, targetId: other.id },
        ];
      }
      case 4: {
        const item = this.pick([
          ...(state.loot ?? []).map((l) => l.id),
          ...state.objectives.map((o) => o.id),
          "loot-gone",
        ]);
        return [
          {
            type: CommandType.PICKUP,
            unitIds,
            lootId: asLootId(item ?? "loot-gone"),
            queue,
          },
        ];
      }
      case 5: {
        const enemy = this.pick(state.enemies);
        const itemId = this.pick(Object.keys(SQUAD_INVENTORY));
        if (!itemId) return [];
        return [
          {
            type: CommandType.USE_ITEM,
            unitIds: itemId === "scanner" ? [] : unitIds,
            itemId: asItemId(itemId),
            target: cell ? cellCenter(cell) : undefined,
            targetUnitId: enemy && itemId === "scanner" ? enemy.id : undefined,
            queue,
          },
        ];
      }
      case 6:
        return [
          {
            type: CommandType.SET_ENGAGEMENT,
            unitIds,
            mode: this.pick(["ENGAGE", "IGNORE", "AVOID"] as const) ?? "ENGAGE",
          },
        ];
      case 7:
        return [{ type: CommandType.EXTRACT, unitIds }, resume];
      case 8:
        return [{ type: CommandType.MOVE_TO, unitIds, target }, resume];
      default:
        return [resume];
    }
  }
}

/**
 * The prologue soldier stops exploring once it has seen the alien, and does not
 * pick up or extract on its own; the tutorial has the player order all three.
 * Before those it has the player order Ignore and then Engage, without which
 * the alien cannot die (voidlock-rfg9e).
 */
function prologueOrders(state: GameState): Command[] {
  const orders: Command[] = [];
  const lesson = state.enemies.find((e) => e.awaitsOrder)?.awaitsOrder;
  for (const unit of state.units) {
    if (lesson && unit.waitsForOrders) {
      orders.push({
        type: CommandType.SET_ENGAGEMENT,
        unitIds: [unit.id],
        mode: lesson,
      });
    }
    if (unit.state !== UnitState.Idle || unit.activeCommand) continue;
    const open = state.objectives.find((o) => o.state === "Pending");
    if (!open) continue;
    if (unit.carriedObjectiveId) {
      orders.push({ type: CommandType.EXTRACT, unitIds: [unit.id] });
    } else if (open.visible) {
      orders.push({
        type: CommandType.PICKUP,
        unitIds: [unit.id],
        lootId: asLootId(open.id),
      });
    } else if (unit.waitsForOrders && state.stats.aliensKilled > 0) {
      // The tutorial's Move lesson: the soldier no longer finds it by itself
      const cell = open.targetCell;
      if (cell) {
        orders.push({
          type: CommandType.MOVE_TO,
          unitIds: [unit.id],
          target: cellCenter(cell),
        });
      }
    }
  }
  return orders;
}

interface EntityTrack {
  x: number;
  y: number;
  movedAt: number;
  /** Last real change of position (movedAt is also reset while holding). */
  displacedAt: number;
  doorSince?: number;
  idleSince?: number;
  windowStart: number;
  windowCells: Set<string>;
  windowBusy: boolean;
  backingOff: boolean;
  backOffs: { t: number; cell: Vector2; seen: number }[];
}

function discoveredCount(state: GameState): number {
  let count = 0;
  for (const bits of state.gridState) if (bits & 2) count++;
  return count;
}

function unitSummary(u: Unit) {
  return {
    state: u.state,
    hp: u.hp,
    pos: u.pos,
    targetPos: u.targetPos,
    path: u.path?.slice(0, 4),
    command: u.activeCommand?.type,
    label: u.activeCommand && "label" in u.activeCommand
      ? u.activeCommand.label
      : undefined,
    plan: u.activePlan?.behavior,
    aiEnabled: u.aiEnabled,
    policy: u.engagementPolicy,
    queue: u.commandQueue.map((q) => q.type),
    explorationTarget: u.explorationTarget,
    carrying: u.carriedObjectiveId,
  };
}

function enemySummary(e: Enemy) {
  return {
    type: e.type,
    state: e.state,
    pos: e.pos,
    targetPos: e.targetPos,
    path: e.path?.slice(0, 4),
    target: e.forcedTargetId,
  };
}

function isAlive(u: Unit): boolean {
  return (
    u.hp > 0 && u.state !== UnitState.Dead && u.state !== UnitState.Extracted
  );
}

class Monitor {
  private grid: GameGrid;
  private doors: Map<string, Door>;
  private tracks = new Map<string, EntityTrack>();
  private seen = new Set<string>();
  private orphanedKills = new Set<string>();
  private abandonedSince = new Map<string, number>();
  private standoffSince = new Map<string, number>();
  private progressKey = "";
  private progressAt = 0;
  public readonly violations: Violation[] = [];

  constructor(
    private replay: string,
    private map: MapDefinition,
  ) {
    this.grid = new GameGrid(map);
    // Closed doors open on approach, so path legality only needs the layout.
    this.doors = new Map((map.doors ?? []).map((d) => [d.id, d]));
  }

  public report(
    violation: Omit<Violation, "replay" | "tick" | "t"> & { t: number },
  ): void {
    const key = `${violation.kind}:${violation.entity ?? ""}`;
    if (this.seen.has(key)) return;
    this.seen.add(key);
    this.violations.push({
      kind: violation.kind,
      replay: this.replay,
      tick: Math.round(violation.t / TICK_MS),
      t: violation.t,
      entity: violation.entity,
      detail: violation.detail,
      state: violation.state,
      stack: violation.stack,
    });
  }

  /** One-time reachability check of everything the squad has to get to. */
  public checkReachability(state: GameState): void {
    // Each soldier carries one objective out and cannot come back for another
    const toCarry = state.objectives.filter((o) => o.carryRequired).length;
    const soldiers = state.units.filter((u) => u.archetypeId !== "vip").length;
    if (toCarry > soldiers) {
      this.report({
        kind: "unwinnable",
        t: state.t,
        entity: "squad",
        detail: `${toCarry} objectives must be carried out and the squad has ${soldiers}`,
      });
    }
    const pathfinder = new Pathfinder(this.grid.getGraph(), this.doors);
    const starts = state.units.map((u) => MathUtils.toCellCoord(u.pos));
    const targets: { name: string; cell: Vector2 }[] = [];
    if (state.map.extraction) {
      targets.push({ name: "extraction", cell: state.map.extraction });
    }
    for (const o of state.objectives) {
      const enemy = state.enemies.find((e) => e.id === o.targetEnemyId);
      const cell = o.targetCell ?? (enemy && MathUtils.toCellCoord(enemy.pos));
      if (cell) targets.push({ name: o.id, cell });
    }
    for (const sp of this.map.spawnPoints ?? []) {
      targets.push({ name: sp.id, cell: sp.pos });
    }
    for (const start of starts) {
      for (const target of targets) {
        if (MathUtils.sameCellPosition(start, target.cell)) continue;
        if (!pathfinder.findPath(start, target.cell, true)) {
          this.report({
            kind: "unreachable_target",
            t: state.t,
            entity: target.name,
            detail: `${target.name} at ${target.cell.x},${target.cell.y} unreachable from ${start.x},${start.y}`,
          });
        }
      }
    }
  }

  private legalStep(from: Vector2, to: Vector2): boolean {
    if (from.x === to.x && from.y === to.y) return true;
    return this.grid.canMove({
      fromX: from.x,
      fromY: from.y,
      toX: to.x,
      toY: to.y,
      doors: this.doors,
      allowClosedDoors: true,
    });
  }

  private checkGeometry(
    entity: Unit | Enemy,
    state: GameState,
    summary: unknown,
  ): void {
    const { x, y } = entity.pos;
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      x < 0 ||
      y < 0 ||
      x >= state.map.width ||
      y >= state.map.height
    ) {
      this.report({
        kind: "invalid_position",
        t: state.t,
        entity: entity.id,
        detail: `position ${x},${y}`,
        state: summary,
      });
      return;
    }
    const cell = MathUtils.toCellCoord(entity.pos);
    if (!this.grid.isWalkable(cell.x, cell.y)) {
      this.report({
        kind: "inside_wall",
        t: state.t,
        entity: entity.id,
        detail: `in non-floor cell ${cell.x},${cell.y}`,
        state: summary,
      });
    }

    const steps: Vector2[] = entity.path?.length
      ? entity.path
      : entity.targetPos
        ? [MathUtils.toCellCoord(entity.targetPos)]
        : [];
    let from = cell;
    for (const step of steps) {
      if (!this.legalStep(from, step)) {
        this.report({
          kind: "illegal_path",
          t: state.t,
          entity: entity.id,
          detail: `path step ${from.x},${from.y} -> ${step.x},${step.y} is not a legal move`,
          state: summary,
        });
        break;
      }
      from = step;
    }
  }

  private track(id: string, pos: Vector2, t: number): EntityTrack {
    let track = this.tracks.get(id);
    if (!track) {
      track = {
        x: pos.x,
        y: pos.y,
        movedAt: t,
        displacedAt: t,
        windowStart: t,
        windowCells: new Set(),
        windowBusy: false,
        backingOff: false,
        backOffs: [],
      };
      this.tracks.set(id, track);
    }
    if (track.x !== pos.x || track.y !== pos.y) {
      track.x = pos.x;
      track.y = pos.y;
      track.movedAt = t;
      track.displacedAt = t;
    }
    return track;
  }

  private attackedRecently(entity: Unit | Enemy, fireRate: number, t: number) {
    return (
      entity.lastAttackTime !== undefined &&
      t - entity.lastAttackTime <= fireRate + SAMPLE_TICKS * TICK_MS
    );
  }

  private checkProgress(
    entity: Unit | Enemy,
    p: {
      t: number;
      track: EntityTrack;
      holding: boolean;
      summary: unknown;
    },
  ): void {
    const { t, track, holding, summary } = p;
    const hasGoal = !!entity.targetPos || !!entity.path?.length;
    if (!hasGoal || holding) {
      track.movedAt = t;
    } else if (t - track.movedAt > NO_PROGRESS_LIMIT_MS) {
      this.report({
        kind: "no_progress",
        t,
        entity: entity.id,
        detail: `movement goal but no displacement for ${t - track.movedAt} ms`,
        state: summary,
      });
    }

    if (entity.state === UnitState.WaitingForDoor) {
      track.doorSince ??= t;
      if (t - track.doorSince > DOOR_WAIT_LIMIT_MS) {
        this.report({
          kind: "door_wait_too_long",
          t,
          entity: entity.id,
          detail: `waiting for a door for ${t - track.doorSince} ms`,
          state: summary,
        });
      }
    } else {
      track.doorSince = undefined;
    }
  }

  /** Is another living unit on its way to (or working on) this objective? */
  private isPursued(state: GameState, o: Objective, except: string): boolean {
    return state.units.some((u) => {
      if (u.id === except || !isAlive(u)) return false;
      if (u.carriedObjectiveId === o.id || u.channeling?.targetId === o.id) {
        return true;
      }
      const cmd = u.activeCommand;
      if (cmd?.type === CommandType.PICKUP) return cmd.lootId === o.id;
      if (cmd?.type === CommandType.MOVE_TO && cmd.label !== "Exploring") {
        const enemy = state.enemies.find((e) => e.id === o.targetEnemyId);
        const cell = o.targetCell ?? enemy?.pos;
        return !!cell && MathUtils.sameCellPosition(cmd.target, cell);
      }
      return false;
    });
  }

  /** Whether a soldier is walking to take the artifact at another's feet. */
  private fetchesFrom(state: GameState, fetcher: Unit, at: Unit): boolean {
    const cmd = fetcher.activeCommand;
    if (fetcher.state === UnitState.Idle || cmd?.type !== CommandType.PICKUP) {
      return false;
    }
    const cell = state.objectives.find((o) => o.id === cmd.lootId)?.targetCell;
    return !!cell && MathUtils.sameCellPosition(at.pos, cell);
  }

  /** Idle because keeping to a squadmate is the job in hand. */
  private standsWithSquad(unit: Unit, state: GameState): boolean {
    // An escort standing with the carrier it covers is doing its job; the
    // carrier's own idling is still reported.
    const anchor = findAnchor(state);
    // So is a lead carrier standing by while a squadmate takes the next one.
    const beside = (other: Unit) =>
      MathUtils.getDistance(unit.pos, other.pos) <= AI.ESCORT_RADIUS;
    return (
      // A badly wounded soldier waits beside the squadmate they fell back to
      !!fallBackTo(unit, state)?.some(beside) ||
      (!!anchor &&
      (anchor.id !== unit.id
        ? beside(anchor)
        : state.units.some(
            (u) =>
              u.id !== unit.id &&
              // Taking the next one, or still on the way to join
              ((beside(u) &&
                (u.state === UnitState.Channeling ||
                  u.activeCommand?.type === CommandType.PICKUP)) ||
                (u.state !== UnitState.Idle &&
                  u.activeCommand?.label === "Covering") ||
                // On the way to the artifact the carrier stands on
                this.fetchesFrom(state, u, unit)),
          )))
    );
  }

  private checkIdle(
    unit: Unit,
    p: { state: GameState; track: EntityTrack; enemyVisible: boolean },
  ): void {
    const { state, track, enemyVisible } = p;
    const ext = state.map.extraction;
    const extractionKnown = !!ext && isCellDiscovered(state, ext.x, ext.y);
    const waitingOrdered =
      unit.aiEnabled === false ||
      unit.commandQueue.length > 0 ||
      (unit.archetypeId === "vip" && !extractionKnown);
    // The prologue has scripted objectives; its squad waits for orders.
    const scripted = state.missionType === MissionType.Prologue;
    // Nothing left for this unit: the map is explored and every open
    // objective has somebody on it, or needs free hands this unit lacks and
    // another soldier has.
    const open = state.objectives.filter(
      (o) =>
        o.kind !== "Escort" &&
        o.state === "Pending" &&
        o.id !== unit.carriedObjectiveId,
    );
    const freeHands = state.units.some(
      (u) => isAlive(u) && u.archetypeId !== "vip" && !u.carriedObjectiveId,
    );
    const othersHaveIt =
      open.length > 0 &&
      this.mapExplored(state) &&
      open.every(
        (o) =>
          this.isPursued(state, o, unit.id) ||
          (!!unit.carriedObjectiveId && !!o.carryRequired && freeHands),
      );
    const explained =
      unit.state !== UnitState.Idle ||
      this.standsWithSquad(unit, state) ||
      waitingOrdered ||
      enemyVisible ||
      scripted ||
      othersHaveIt;
    if (explained) {
      track.idleSince = undefined;
      return;
    }
    track.idleSince ??= state.t;
    if (state.t - track.idleSince > IDLE_LIMIT_MS) {
      const atExtraction = !!ext && MathUtils.sameCellPosition(unit.pos, ext);
      this.report({
        kind: "idle_unexplained",
        t: state.t,
        entity: unit.id,
        detail: `idle with AI on for ${state.t - track.idleSince} ms${atExtraction ? " at extraction" : ""}`,
        state: {
          unit: unitSummary(unit),
          explored: this.mapExplored(state),
          objectives: state.objectives.map((o) => ({
            id: o.id,
            state: o.state,
            visible: o.visible,
            cell: o.targetCell,
          })),
        },
      });
    }
  }

  private mapExplored(state: GameState): boolean {
    return this.map.cells.every((c) => isCellDiscovered(state, c.x, c.y));
  }

  private checkLoop(
    unit: Unit,
    p: { t: number; track: EntityTrack; busy: boolean },
  ): void {
    const { t, track, busy } = p;
    if (unit.aiEnabled === false || busy || unit.state === UnitState.Idle) {
      track.windowBusy = true;
    }
    const cell = MathUtils.toCellCoord(unit.pos);
    track.windowCells.add(`${cell.x},${cell.y}`);
    if (t - track.windowStart < LOOP_WINDOW_MS) return;
    if (!track.windowBusy && track.windowCells.size <= LOOP_MAX_CELLS) {
      this.report({
        kind: "movement_loop",
        t,
        entity: unit.id,
        detail: `moved for ${LOOP_WINDOW_MS} ms within cells ${[...track.windowCells].join(" ")}`,
        state: unitSummary(unit),
      });
    }
    track.windowStart = t;
    track.windowCells = new Set();
    track.windowBusy = false;
  }

  /**
   * The loop of voidlock-r5vq0: back away, walk back, back away again, many
   * times over. A soldier backs off from an alien at a distance only once, so a
   * long run of such back-offs in one spot cannot come from fighting. Steps away
   * from an alien in contact are not counted: it is chasing.
   */
  private checkBackAndForth(
    unit: Unit,
    p: { state: GameState; track: EntityTrack },
  ): void {
    const { state, track } = p;
    const cmd = unit.activeCommand;
    const backingOff =
      cmd?.type === CommandType.MOVE_TO && cmd.label === "Retreating";
    const started = backingOff && !track.backingOff;
    track.backingOff = backingOff;
    if (!started) return;
    const inContact = state.enemies.some(
      (e) =>
        e.hp > 0 &&
        MathUtils.getDistance(unit.pos, e.pos) <= AI.BACK_OFF_AGAIN_RADIUS,
    );
    if (inContact) return;

    const seen = discoveredCount(state);
    const cell = MathUtils.toCellCoord(unit.pos);
    track.backOffs = track.backOffs.filter(
      (b) =>
        state.t - b.t <= BACK_OFF_LOOP_WINDOW_MS &&
        b.seen === seen &&
        Math.abs(b.cell.x - cell.x) <= LOOP_MAX_CELLS &&
        Math.abs(b.cell.y - cell.y) <= LOOP_MAX_CELLS,
    );
    track.backOffs.push({ t: state.t, cell, seen });
    if (track.backOffs.length < BACK_OFF_LOOP_COUNT) return;

    this.report({
      kind: "movement_loop",
      t: state.t,
      entity: unit.id,
      detail: `backed off ${track.backOffs.length} times in ${state.t - track.backOffs[0].t} ms around cell ${cell.x},${cell.y} with nothing new seen`,
      state: unitSummary(unit),
    });
    track.backOffs = [];
  }

  private checkStall(state: GameState): void {
    const discovered = discoveredCount(state);
    const hp = state.enemies.reduce((sum, e) => sum + e.hp, 0);
    const key = [
      discovered,
      state.stats.aliensKilled,
      hp,
      state.objectives.map((o) => `${o.state}${o.visible ? "v" : ""}`).join(),
      state.units
        .map((u) => `${u.state === UnitState.Extracted}${u.hp}${u.carriedObjectiveId ?? ""}`)
        .join(),
    ].join("|");
    if (key !== this.progressKey) {
      this.progressKey = key;
      this.progressAt = state.t;
      return;
    }
    if (state.t - this.progressAt > STALL_LIMIT_MS) {
      this.report({
        kind: "mission_stalled",
        t: state.t,
        detail: `no discovery, objective, extraction, kill or damage for ${STALL_LIMIT_MS} ms`,
        state: {
          units: state.units.filter(isAlive).map((u) => ({ id: u.id, ...unitSummary(u) })),
          objectives: state.objectives.map((o) => ({
            id: o.id,
            state: o.state,
            visible: o.visible,
            cell: o.targetCell,
          })),
          discovered,
          floors: this.map.cells.length,
          enemies: state.enemies.length,
        },
      });
    }
  }

  private checkWinnable(state: GameState): void {
    const living = state.units.filter(isAlive);
    for (const o of state.objectives) {
      // A VIP's death fails the escort and the mission runs on until the squad
      // is out (voidlock-xegcf)
      const vipDeath = o.kind === "Escort" && isVipLost(state);
      if (o.state === "Failed" && state.status === "Playing" && !vipDeath) {
        this.report({
          kind: "unwinnable",
          t: state.t,
          entity: o.id,
          detail: `objective ${o.id} failed but the mission continues`,
        });
      }
      const carriers = state.units.filter(
        (u) => u.state !== UnitState.Dead && u.carriedObjectiveId === o.id,
      );
      // A Recover objective is on the floor (it has a cell) or with one carrier
      if (o.state === "Pending" && o.kind === "Recover") {
        const places = carriers.length + (o.targetCell ? 1 : 0);
        if (places !== 1) {
          this.report({
            kind: "unwinnable",
            t: state.t,
            entity: o.id,
            detail: `objective ${o.id} exists ${carriers.length} times carried and ${o.targetCell ? 1 : 0} times on the floor`,
          });
        }
      }
      const orphaned =
        o.state === "Pending" &&
        o.kind === "Kill" &&
        !state.enemies.some((e) => e.id === o.targetEnemyId);
      // Two samples in a row: a single one can fall between the kill and the
      // objective update.
      if (orphaned && this.orphanedKills.has(o.id)) {
        this.report({
          kind: "unwinnable",
          t: state.t,
          entity: o.id,
          detail: `kill objective ${o.id} has no target`,
        });
      }
      if (orphaned) this.orphanedKills.add(o.id);
      this.checkAbandoned(state, o, living);
    }
    if (state.status === "Playing" && living.length === 0) {
      this.report({
        kind: "unwinnable",
        t: state.t,
        detail: "no active units but the mission is still Playing",
      });
    }
    if (
      state.status === "Playing" &&
      living.length > 0 &&
      living.every(
        (u) => u.archetypeId === "vip" && !isVipExtracting(u, state.map.extraction),
      )
    ) {
      this.report({
        kind: "unwinnable",
        t: state.t,
        detail: "only a VIP without an extraction channel on the exit is left but the mission continues",
      });
    }
  }

  /**
   * A carried objective that every soldier left is too loaded to take, while
   * nobody is leaving: without a new order the mission never ends.
   */
  private checkAbandoned(state: GameState, o: Objective, living: Unit[]): void {
    const soldiers = living.filter((u) => u.archetypeId !== "vip");
    const abandoned =
      state.status === "Playing" &&
      o.state === "Pending" &&
      !!o.carryRequired &&
      soldiers.length > 0 &&
      soldiers.every(
        (u) => u.carriedObjectiveId && u.carriedObjectiveId !== o.id,
      ) &&
      !soldiers.some(
        (u) =>
          u.activeCommand?.type === CommandType.EXTRACT ||
          u.channeling?.action === "Extract",
      );
    if (!abandoned) {
      this.abandonedSince.delete(o.id);
      return;
    }
    const since = this.abandonedSince.get(o.id) ?? state.t;
    this.abandonedSince.set(o.id, since);
    if (state.t - since > STALL_LIMIT_MS) {
      this.report({
        kind: "objective_abandoned",
        t: state.t,
        entity: o.id,
        detail: `no soldier left can carry ${o.id} and nobody leaves for ${state.t - since} ms`,
      });
    }
  }

  /** Speed drives movement and every timed action, so it must stay positive. */
  private checkStats(unit: Unit, t: number): void {
    const { channeling } = unit;
    const finiteTimer =
      !channeling ||
      (Number.isFinite(channeling.remaining) &&
        Number.isFinite(channeling.totalDuration));
    if (unit.stats.speed > 0 && finiteTimer) return;
    this.report({
      kind: "invalid_stats",
      t,
      entity: unit.id,
      detail: `speed ${unit.stats.speed}, channel ${channeling?.remaining ?? "none"}`,
      state: unitSummary(unit),
    });
  }

  /**
   * A soldier under agent control and an enemy that stay in sight and in range
   * of one another while neither moves and neither shoots.
   */
  private checkStandoff(state: GameState): void {
    const los = new LineOfSight(
      this.grid.getGraph(),
      new Map((state.map.doors ?? []).map((d) => [d.id, d])),
    );
    for (const unit of state.units) {
      const idle =
        isAlive(unit) &&
        unit.archetypeId !== "vip" &&
        unit.aiEnabled !== false &&
        unit.state !== UnitState.Channeling;
      for (const enemy of state.enemies) {
        const key = `${unit.id}:${enemy.id}`;
        const range = Math.max(unit.stats.attackRange, enemy.attackRange);
        if (
          !idle ||
          // Told to hold fire, so not shooting is what was asked
          unit.engagementPolicy === "IGNORE" ||
          enemy.hp <= 0 ||
          MathUtils.getDistance(unit.pos, enemy.pos) > range ||
          !los.hasLineOfSight(unit.pos, enemy.pos)
        ) {
          this.standoffSince.delete(key);
          continue;
        }
        const since = this.standoffSince.get(key) ?? state.t;
        const acted = [unit, enemy].some(
          (e) =>
            (this.tracks.get(e.id)?.displacedAt ?? state.t) > since ||
            (e.lastAttackTime ?? -1) > since,
        );
        this.standoffSince.set(key, acted ? state.t : since);
        if (!acted && state.t - since > STANDOFF_LIMIT_MS) {
          this.report({
            kind: "standoff",
            t: state.t,
            entity: unit.id,
            detail: `${unit.id} and ${enemy.id} see each other for ${state.t - since} ms without moving or shooting`,
            state: { unit: unitSummary(unit), enemy: enemySummary(enemy) },
          });
        }
      }
    }
  }

  public sample(state: GameState): void {
    const enemyVisible = state.enemies.some(
      (e) =>
        e.hp > 0 &&
        isCellVisible(state, Math.floor(e.pos.x), Math.floor(e.pos.y)),
    );

    for (const unit of state.units) {
      if (!isAlive(unit)) continue;
      const summary = unitSummary(unit);
      this.checkGeometry(unit, state, summary);
      this.checkStats(unit, state.t);
      const track = this.track(unit.id, unit.pos, state.t);
      const lockedInMelee = state.enemies.some(
        (e) => e.hp > 0 && MathUtils.sameCellPosition(e.pos, unit.pos),
      );
      const fighting =
        lockedInMelee ||
        this.attackedRecently(unit, unit.stats.fireRate, state.t);
      const channeling = unit.state === UnitState.Channeling;
      this.checkProgress(unit, {
        t: state.t,
        track,
        holding: fighting || channeling,
        summary,
      });
      this.checkIdle(unit, { state, track, enemyVisible });
      this.checkBackAndForth(unit, { state, track });
      this.checkLoop(unit, {
        t: state.t,
        track,
        busy: fighting || channeling || enemyVisible,
      });
    }

    for (const enemy of state.enemies) {
      if (enemy.hp <= 0) continue;
      const summary = enemySummary(enemy);
      this.checkGeometry(enemy, state, summary);
      const track = this.track(enemy.id, enemy.pos, state.t);
      const locked = state.units.some(
        (u) => isAlive(u) && MathUtils.sameCellPosition(u.pos, enemy.pos),
      );
      // An enemy without a path stands and attacks; one in range with a
      // cooldown pending is holding too.
      const inRange = state.units.some(
        (u) =>
          isAlive(u) &&
          MathUtils.getDistance(u.pos, enemy.pos) <= enemy.attackRange + 0.5,
      );
      this.checkProgress(enemy, {
        t: state.t,
        track,
        holding:
          locked ||
          (inRange && this.attackedRecently(enemy, enemy.fireRate, state.t)),
        summary,
      });
    }

    this.checkStandoff(state);
    this.checkWinnable(state);
    this.checkStall(state);
  }
}

const FORCE_INTERVAL_MS = 10_000;

/** Puts one more of a type at a vent every few seconds, up to a few alive. */
class ForcedSpawner {
  private nextAt = 0;
  private count = 0;
  private sentries = 0;
  private acted = new Set<string>();
  private windups = new Map<string, { enemyId: string; doorId: string }>();
  private breaches: BreachTally = {
    started: 0,
    destroyed: 0,
    openedBySoldier: 0,
    openedByAlien: 0,
    breacherDied: 0,
  };

  constructor(
    private type: EnemyType,
    private map: MapDefinition,
  ) {}

  public step(engine: CoreEngine): void {
    const state = engine.getRawState();
    for (const e of state.enemies) {
      if (e.type !== this.type) continue;
      if (e.ambush?.phase === "Pursuing") {
        this.acted.add(`${e.id}:${e.ambush.since}`);
      }
      if (e.aim) this.acted.add(`${e.id}:${e.aim.startedAt}`);
      if (e.healChannel) {
        this.acted.add(`${e.id}:${e.healChannel.startedAt}`);
      }
      if (e.breach) this.startWindup(e.id, e.breach);
      if (e.leech?.turretId) this.acted.add(`${e.id}:${e.leech.turretId}`);
    }
    this.endWindups(engine);

    const vents = this.map.spawnPoints ?? [];
    if (state.t < this.nextAt || vents.length === 0) return;
    this.nextAt += FORCE_INTERVAL_MS;
    if (this.type === EnemyType.SignalLeech) this.placeSentry(state);
    const rule = EnemyIntroductionRules[this.type];
    // Two alive, so that each also meets another of its kind, except where
    // the design allows only one
    const cap =
      this.type === EnemyType.BroodTender || this.type === EnemyType.Breacher
        ? 1
        : 2;
    const alive = state.enemies.filter((e) => e.type === this.type).length;
    if (alive >= cap) return;

    const vent = vents[this.count % vents.length];
    const jitter = MathUtils.getDeterministicJitter(this.count);
    engine.addEnemy(
      createEnemy({
        id: asEnemyId(`forced-${this.count++}`),
        type: this.type,
        pos: { x: vent.pos.x + 0.5 + jitter.x, y: vent.pos.y + 0.5 + jitter.y },
        jitter,
        difficulty: rule?.cost ?? 1,
      }),
    );
  }

  private startWindup(
    enemyId: string,
    breach: { doorId: string; startedAt: number },
  ): void {
    const key = `${enemyId}:${breach.startedAt}`;
    if (this.acted.has(key)) return;
    this.acted.add(key);
    this.breaches.started++;
    this.windups.set(key, { enemyId, doorId: breach.doorId });
  }

  private endWindups(engine: CoreEngine): void {
    const state = engine.getRawState();
    for (const [key, { enemyId, doorId }] of this.windups) {
      const enemy = state.enemies.find((e) => e.id === enemyId && e.hp > 0);
      if (enemy && `${enemyId}:${enemy.breach?.startedAt}` === key) continue;
      this.windups.delete(key);
      const door = engine.doors.get(doorId);
      if (door?.state === "Destroyed") {
        this.breaches.destroyed++;
      } else if (!enemy) {
        this.breaches.breacherDied++;
      } else if (
        state.units.some(
          (u) =>
            u.hp > 0 &&
            u.state !== UnitState.Extracted &&
            door?.segment.some((c) => MathUtils.sameCellPosition(u.pos, c)),
        )
      ) {
        this.breaches.openedBySoldier++;
      } else {
        this.breaches.openedByAlien++;
      }
    }
  }

  /** Something for the Leech to hunt: a sentry beside the squad. */
  private placeSentry(state: GameState): void {
    const holder = state.units.find(
      (u) => u.hp > 0 && u.state !== UnitState.Extracted,
    );
    if (!holder || state.turrets.length > 0 || this.sentries >= 3) return;
    const item = ItemLibrary["autocannon"];
    state.turrets = [
      {
        id: `forced-sentry-${this.sentries++}`,
        pos: cellCenter(MathUtils.toCellCoord(holder.pos)),
        hp: ITEMS.SENTRY_HP,
        maxHp: ITEMS.SENTRY_HP,
        damage: item.damage ?? ITEMS.SENTRY_DEFAULT_DAMAGE,
        fireRate: item.fireRate ?? ITEMS.SENTRY_DEFAULT_FIRE_RATE,
        accuracy: item.accuracy ?? ITEMS.SENTRY_DEFAULT_ACCURACY,
        attackRange: item.range ?? ITEMS.SENTRY_DEFAULT_RANGE,
        ownerId: holder.id,
      },
    ];
  }

  public tally(): ForcedTally {
    return {
      spawned: this.count,
      actions: this.acted.size,
      ...(this.type === EnemyType.Breacher ? { breaches: this.breaches } : {}),
    };
  }
}

export interface RunCaseOptions {
  maxSimMs?: number;
}

export function runCase(c: AuditCase, options: RunCaseOptions = {}): CaseResult {
  const replay = formatCase(c);
  const maxSimMs = options.maxSimMs ?? DEFAULT_MAX_SIM_MS;
  const fail = (kind: ViolationKind, error: unknown): CaseResult => ({
    case: replay,
    result: "NotStarted",
    ticks: 0,
    casualties: 0,
    violations: [
      {
        kind,
        replay,
        tick: 0,
        t: 0,
        detail: error instanceof Error ? error.message : String(error),
        stack: stackOf(error),
      },
    ],
  });

  let map: MapDefinition;
  try {
    map = buildMap(c);
  } catch (error) {
    return fail("map_generation_failure", error);
  }

  let engine: CoreEngine;
  try {
    engine = new CoreEngine(buildEngineConfig(c, map));
  } catch (error) {
    return fail("exception", error);
  }

  const monitor = new Monitor(replay, map);
  const player = c.player === "orders" ? new OrderPlayer(c.seed, c.prng) : null;
  let engineError: unknown;
  const originalError = Logger.error.bind(Logger);
  Logger.error = (message: string, ...args: unknown[]) => {
    engineError = args[0] ?? message;
  };

  // The prologue is authored and never gets the newer types
  const forced =
    c.force && c.mission !== MissionType.Prologue
      ? new ForcedSpawner(c.force, map)
      : null;

  let ticks = 0;
  try {
    engine.applyCommand({ type: CommandType.START_MISSION });
    monitor.checkReachability(engine.getRawState());
    const maxTicks = Math.floor(maxSimMs / TICK_MS);
    while (engine.getRawState().status === "Playing" && ticks < maxTicks) {
      const orders =
        c.mission === MissionType.Prologue
          ? prologueOrders(engine.getRawState())
          : (player?.orders(engine.getRawState()) ?? []);
      for (const cmd of orders) engine.applyCommand(cmd);
      forced?.step(engine);
      engine.update(TICK_MS);
      ticks++;
      if (ticks % SAMPLE_TICKS === 0) {
        monitor.sample(engine.getRawState());
      }
    }
  } catch (error) {
    engineError = error;
  } finally {
    Logger.error = originalError;
  }

  const state = engine.getRawState();
  let result: CaseResult["result"] =
    state.status === "Won" || state.status === "Lost" ? state.status : "Timeout";
  if (engineError !== undefined || state.status === "Error") {
    result = "Error";
    monitor.report({
      kind: "exception",
      t: state.t,
      detail:
        engineError instanceof Error
          ? engineError.message
          : String(engineError),
      stack: stackOf(engineError),
    });
  } else if (result === "Timeout") {
    monitor.report({
      kind: "timeout",
      t: state.t,
      detail: `still ${state.status} after ${maxSimMs} ms`,
      state: {
        units: state.units.filter(isAlive).map((u) => ({ id: u.id, ...unitSummary(u) })),
        objectives: state.objectives.map((o) => ({ id: o.id, state: o.state })),
      },
    });
  }

  return {
    case: replay,
    result,
    ticks,
    casualties: state.units.filter((u) => u.state === UnitState.Dead).length,
    violations: monitor.violations,
    ...(forced ? { forced: forced.tally() } : {}),
  };
}

/** Stack trimmed to repository paths so output does not depend on the checkout. */
function stackOf(error: unknown): string | undefined {
  if (!(error instanceof Error) || !error.stack) return undefined;
  return error.stack
    .split("\n")
    .filter((line) => !line.includes("node:"))
    .slice(0, 12)
    .map((line) => line.replace(/(file:\/\/)?\/[^ ()]*\/(src|tests)\//, "$2/"))
    .join("\n");
}

const MISSIONS: { mission: MissionType; node: AuditCase["node"] }[] = [
  { mission: MissionType.Default, node: "none" },
  { mission: MissionType.ExtractArtifacts, node: "none" },
  { mission: MissionType.RecoverIntel, node: "none" },
  { mission: MissionType.DestroyHive, node: "none" },
  { mission: MissionType.EscortVIP, node: "none" },
  { mission: MissionType.Default, node: "Combat" },
  { mission: MissionType.Default, node: "Elite" },
  { mission: MissionType.ExtractArtifacts, node: "Boss" },
];

export interface SweepOptions {
  seed: number;
  seeds: number;
  sizes: number[];
  squads: number[];
  generators: MapGeneratorType[];
  players: PlayerKind[];
}

export const DEFAULT_SWEEP: SweepOptions = {
  seed: 1,
  seeds: 1,
  sizes: [6, 8, 10, 12],
  squads: [1, 2, 4],
  generators: [
    MapGeneratorType.Procedural,
    MapGeneratorType.TreeShip,
    MapGeneratorType.DenseShip,
  ],
  players: ["ai", "orders"],
};

export function sweepCases(options: SweepOptions): AuditCase[] {
  const cases: AuditCase[] = [];
  let index = 0;
  for (const { mission, node } of MISSIONS) {
    for (const generator of options.generators) {
      for (const size of options.sizes) {
        for (const squad of options.squads) {
          for (const player of options.players) {
            for (let i = 0; i < options.seeds; i++) {
              // Distinct maps across the matrix, stable for a given base seed.
              const seed = options.seed + index * 101 + i;
              cases.push({ mission, node, generator, size, squad, seed, player, prng: PRNG_VERSION });
            }
          }
          index++;
        }
      }
    }
  }
  // The prologue has one authored map and a fixed squad.
  for (let i = 0; i < options.seeds * 4; i++) {
    cases.push({
      mission: MissionType.Prologue,
      node: "none",
      generator: MapGeneratorType.Static,
      size: 6,
      squad: 1,
      seed: options.seed + i,
      player: "ai",
      prng: PRNG_VERSION,
    });
  }
  return cases;
}

export function summarize(results: CaseResult[]): AuditSummary {
  const tally: Record<string, number> = {};
  const violationCounts: Record<string, number> = {};
  const casesAffected: Record<string, number> = {};
  const winRate: AuditSummary["winRate"] = {};
  const violations: Violation[] = [];
  for (const r of results) {
    tally[r.result] = (tally[r.result] ?? 0) + 1;
    const c = parseCase(r.case);
    if (c.player === "ai") {
      const key = c.node === "none" ? c.mission : `${c.mission}/${c.node}`;
      winRate[key] ??= { cases: 0, wins: 0 };
      winRate[key].cases++;
      if (r.result === "Won") winRate[key].wins++;
    }
    const kinds = new Set<string>();
    for (const v of r.violations) {
      violationCounts[v.kind] = (violationCounts[v.kind] ?? 0) + 1;
      kinds.add(v.kind);
      violations.push(v);
    }
    for (const kind of kinds) {
      casesAffected[kind] = (casesAffected[kind] ?? 0) + 1;
    }
  }
  const sorted = (record: Record<string, number>) =>
    Object.fromEntries(
      Object.entries(record).sort(([a], [b]) => a.localeCompare(b)),
    );
  return {
    cases: results.length,
    results: sorted(tally),
    violationCounts: sorted(violationCounts),
    casesAffected: sorted(casesAffected),
    winRate,
    violations,
    ...(results.some((r) => r.forced)
      ? {
          forced: {
            spawned: results.reduce((n, r) => n + (r.forced?.spawned ?? 0), 0),
            actions: results.reduce((n, r) => n + (r.forced?.actions ?? 0), 0),
            ...breachTotals(results),
          },
        }
      : {}),
  };
}

function breachTotals(results: CaseResult[]): { breaches?: BreachTally } {
  const tallies = results.flatMap((r) => r.forced?.breaches ?? []);
  if (tallies.length === 0) return {};
  const total = (key: keyof BreachTally) =>
    tallies.reduce((n, t) => n + t[key], 0);
  return {
    breaches: {
      started: total("started"),
      destroyed: total("destroyed"),
      openedBySoldier: total("openedBySoldier"),
      openedByAlien: total("openedByAlien"),
      breacherDied: total("breacherDied"),
    },
  };
}

function intList(raw: string | undefined, fallback: number[]): number[] {
  if (raw === undefined) return fallback;
  return raw.split("+").map((s) => {
    const n = parseInt(s, 10);
    if (!Number.isFinite(n) || n <= 0) throw new Error(`Invalid number: ${s}`);
    return n;
  });
}

function main(): void {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    options: {
      seed: { type: "string" },
      seeds: { type: "string" },
      sizes: { type: "string" },
      squads: { type: "string" },
      replay: { type: "string" },
      shard: { type: "string" },
      force: { type: "string" },
      sample: { type: "string" },
      out: { type: "string" },
      merge: { type: "boolean" },
      "max-minutes": { type: "string" },
    },
  });
  Logger.setLevel(LogLevel.ERROR);
  const maxSimMs = values["max-minutes"]
    ? Number(values["max-minutes"]) * 60 * 1000
    : undefined;

  if (values.merge) {
    // Positional arguments are the shard files, in shard order.
    const shards = positionals.map((file) => readShard(file));
    const merged: CaseResult[] = [];
    for (let i = 0; shards.some((s) => i < s.length); i++) {
      for (const shard of shards) if (i < shard.length) merged.push(shard[i]);
    }
    write(summarize(merged), values.out);
    return;
  }

  let cases: AuditCase[];
  if (values.replay) {
    cases = [parseCase(values.replay)];
  } else {
    cases = sweepCases({
      ...DEFAULT_SWEEP,
      seed: intList(values.seed, [DEFAULT_SWEEP.seed])[0],
      seeds: intList(values.seeds, [DEFAULT_SWEEP.seeds])[0],
      sizes: intList(values.sizes, DEFAULT_SWEEP.sizes),
      squads: intList(values.squads, DEFAULT_SWEEP.squads),
    });
    if (values.sample) {
      // An even spread of generated missions across the sweep
      const n = intList(values.sample, [60])[0];
      const all = cases.filter((c) => c.mission !== MissionType.Prologue);
      cases = Array.from(
        { length: Math.min(n, all.length) },
        (_, i) => all[Math.floor((i * all.length) / n)],
      );
    }
    if (values.force) {
      const force = Object.values(EnemyType).find((t) => t === values.force);
      if (!force) throw new Error(`Invalid --force: ${values.force}`);
      cases = cases.map((c) => ({ ...c, force }));
    }
    if (values.shard) {
      // "i/n": every n-th case starting at i, so a sweep can run in parallel.
      const [i, n] = values.shard.split("/").map(Number);
      if (!(n > 0 && i >= 0 && i < n)) {
        throw new Error(`Invalid --shard: ${values.shard}`);
      }
      cases = cases.filter((_, index) => index % n === i);
    }
  }

  const results = cases.map((c) => runCase(c, { maxSimMs }));
  // A shard writes raw case results, which --merge turns into the summary.
  write(values.shard ? results : summarize(results), values.out);
}

function readShard(file: string): CaseResult[] {
  const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
  if (!Array.isArray(parsed)) throw new Error(`Not a shard file: ${file}`);
  return parsed.filter(isCaseResult);
}

function isCaseResult(value: unknown): value is CaseResult {
  return (
    typeof value === "object" &&
    value !== null &&
    "case" in value &&
    "violations" in value
  );
}

function write(output: unknown, out: string | undefined): void {
  const json = `${JSON.stringify(output, null, 2)}\n`;
  if (out) {
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, json);
  } else {
    process.stdout.write(json);
  }
}

if (
  typeof process !== "undefined" &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main();
}
