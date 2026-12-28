import { cellCenter } from "@src/shared/types/geometry";
import type {
  Vector2,
  Unit,
  Enemy,
  GameState,
  Door,
  AIPlan} from "@src/shared/types";
import {
  UnitState,
  CommandType
} from "@src/shared/types";
import type { BehaviorContext, AIContext } from "@src/engine/interfaces/AIContext";
import type { Behavior, BehaviorEvalParams, BehaviorResult } from "./Behavior";
import type { IDirector } from "@src/engine/interfaces/IDirector";
import { isCellVisible, isCellDiscovered } from "@src/shared/VisibilityUtils";
import { MathUtils } from "@src/shared/utils/MathUtils";
import type { LineOfSight } from "@src/engine/LineOfSight";
import type { GameGrid } from "@src/engine/GameGrid";
import { Logger } from "@src/shared/Logger";
import { calculateTravelTimeMs, walkableFrom } from "./BehaviorUtils";
import { AI } from "@src/engine/config/GameConstants";
import { holdFire, releaseHoldFire } from "@src/engine/ai/holdFire";

interface ThreatEntry {
  enemy: Enemy;
  distance: number;
}

interface SafetyActionParams {
  unit: Unit;
  state: GameState;
  doors: Map<string, Door>;
  context: BehaviorContext;
  director: IDirector | undefined;
  threats: ThreatEntry[];
  gameGrid: GameGrid;
  los: LineOfSight;
}

interface IssueMoveCommandParams {
  unit: Unit;
  target: Vector2;
  label: string;
  state: GameState;
  context: BehaviorContext;
  director: IDirector | undefined;
}

function issueMoveCommand({ unit, target, label, state, context, director }: IssueMoveCommandParams): Unit {
  return context.executeCommand({
    unit,
    cmd: { type: CommandType.MOVE_TO, unitIds: [unit.id], target: cellCenter(target), label },
    state,
    isManual: false,
    director,
  });
}

interface SetMovingPlanParams {
  unit: Unit;
  goal: Vector2;
  behavior: string;
  dist: number;
  state: GameState;
}

function setMovingPlan({ unit, goal, behavior, dist, state }: SetMovingPlanParams): void {
  if (unit.state === UnitState.Moving) {
    const travelTimeMs = calculateTravelTimeMs(unit, dist);
    unit.activePlan = {
      behavior,
      goal,
      committedUntil: state.t + Math.max(500, travelTimeMs),
      priority: 0,
    };
  }
}

function refreshPlanCommitment(unit: Unit, dist: number, state: GameState): void {
  if (unit.activePlan) {
    const travelTimeMs = calculateTravelTimeMs(unit, dist);
    unit.activePlan = { ...unit.activePlan, committedUntil: state.t + Math.max(500, travelTimeMs) };
  }
}

const occupiedBy = (threats: ThreatEntry[]) => (cell: Vector2) =>
  threats.some((t) => MathUtils.sameCellPosition(t.enemy.pos, cell));

const nearestThreatDistance = (pos: Vector2, threats: ThreatEntry[]) =>
  Math.min(...threats.map((t) => MathUtils.getDistance(pos, t.enemy.pos)));

/**
 * Seen floor the unit can walk to without crossing a threat, farther from the
 * nearest threat than where it stands (voidlock-k53o9).
 */
function collectSafeCells({ unit, state, doors, threats, gameGrid }: SafetyActionParams): Vector2[] {
  const here = nearestThreatDistance(unit.pos, threats);
  const blocked = occupiedBy(threats);
  return walkableFrom(gameGrid, MathUtils.toCellCoord(unit.pos), { doors, blocked })
    .slice(1)
    .filter(
      (cell) =>
        isCellDiscovered(state, cell.x, cell.y) &&
        nearestThreatDistance({ x: cell.x + 0.5, y: cell.y + 0.5 }, threats) > here,
    );
}

function handleRetreat(params: SafetyActionParams): BehaviorResult | null {
  const { unit, state, context, director } = params;
  const safeCells = collectSafeCells(params);
  if (safeCells.length === 0) return null;

  const filteredSafe = safeCells.filter(
    (cell) => !unit.positionHistory.some((h) => h.x === cell.x && h.y === cell.y),
  );
  const candidates = filteredSafe.length > 0 ? filteredSafe : safeCells;
  const closestSafe = candidates
    .map((cell) => ({
      ...cell,
      dist: MathUtils.getDistance(unit.pos, { x: cell.x + 0.5, y: cell.y + 0.5 }),
    }))
    .reduce((best, curr) => (curr.dist < best.dist ? curr : best));

  const isSameTarget =
    unit.state === UnitState.Moving &&
    unit.targetPos &&
    MathUtils.sameCellPosition(unit.targetPos, closestSafe);

  if (!isSameTarget) {
    let updated: Unit = holdFire(unit);
    updated = issueMoveCommand({ unit: updated, target: { x: closestSafe.x, y: closestSafe.y }, label: "Retreating", state, context, director });
    setMovingPlan({ unit: updated, goal: { x: closestSafe.x + 0.5, y: closestSafe.y + 0.5 }, behavior: "Retreating", dist: closestSafe.dist, state });
    return { unit: updated, handled: updated.state === UnitState.Moving };
  }

  refreshPlanCommitment(unit, closestSafe.dist, state);
  if (unit.activePlan) return { unit, handled: true };
  return { unit, handled: unit.state === UnitState.Moving };
}

interface CollectAvoidWaypointsParams {
  unit: Unit;
  state: GameState;
  doors: Map<string, Door>;
  threats: ThreatEntry[];
  primaryThreat: { pos: Vector2 };
  gameGrid: GameGrid;
  los: LineOfSight;
  N: number;
}

function collectAvoidWaypoints({
  unit,
  state,
  doors,
  threats,
  primaryThreat,
  gameGrid,
  los,
  N,
}: CollectAvoidWaypointsParams): { x: number; y: number; distToUnit: number; hasLOS: boolean }[] {
  const waypoints: { x: number; y: number; distToUnit: number; hasLOS: boolean }[] = [];

  const addWaypoint = (cx: number, cy: number) => {
    if (!gameGrid.isWalkable(cx, cy)) return;
    const cellPos = { x: cx + 0.5, y: cy + 0.5 };
    const isFarEnough = threats.every((t) => MathUtils.getDistance(cellPos, t.enemy.pos) >= N);
    if (!isFarEnough) return;
    waypoints.push({ x: cx, y: cy, distToUnit: MathUtils.getDistance(unit.pos, cellPos), hasLOS: los.hasLineOfSight(cellPos, primaryThreat.pos) });
  };

  for (const cell of walkableFrom(gameGrid, MathUtils.toCellCoord(unit.pos), { doors })) {
    if (isCellDiscovered(state, cell.x, cell.y)) addWaypoint(cell.x, cell.y);
  }
  return waypoints;
}

interface HandleKiteWithWaypointParams {
  unit: Unit;
  waypoint: { x: number; y: number };
  state: GameState;
  context: BehaviorContext;
  director: IDirector | undefined;
}

function handleKiteWithWaypoint({ unit, waypoint, state, context, director }: HandleKiteWithWaypointParams): BehaviorResult {
  const isSameTarget =
    unit.state === UnitState.Moving &&
    unit.targetPos &&
    MathUtils.sameCellPosition(unit.targetPos, waypoint);

  if (!isSameTarget) {
    const updated = issueMoveCommand({ unit, target: waypoint, label: "Kiting", state, context, director });
    const goalPos = { x: waypoint.x + 0.5, y: waypoint.y + 0.5 };
    const dist = MathUtils.getDistance(unit.pos, goalPos);
    setMovingPlan({ unit: updated, goal: goalPos, behavior: "Kiting", dist, state });
    return { unit: updated, handled: true };
  }

  const goalPos = { x: waypoint.x + 0.5, y: waypoint.y + 0.5 };
  refreshPlanCommitment(unit, MathUtils.getDistance(unit.pos, goalPos), state);
  return { unit, handled: true };
}

interface GetKiteNeighborCandidatesParams {
  unit: Unit;
  state: GameState;
  doors: Map<string, Door>;
  primaryThreat: { pos: Vector2 };
  currentDist: number;
  gameGrid: GameGrid;
  los: LineOfSight;
}

function getKiteNeighborCandidates({
  unit,
  state,
  doors,
  primaryThreat,
  currentDist,
  gameGrid,
  los,
}: GetKiteNeighborCandidatesParams): { pos: { x: number; y: number }; hasLOS: boolean; newDist: number }[] {
  const currentCell = MathUtils.toCellCoord(unit.pos);
  const neighborOffsets = [
    { dx: 1, dy: 0 }, { dx: -1, dy: 0 }, { dx: 0, dy: 1 }, { dx: 0, dy: -1 },
    { dx: 1, dy: 1 }, { dx: 1, dy: -1 }, { dx: -1, dy: 1 }, { dx: -1, dy: -1 },
  ];

  const neighbors = neighborOffsets
    .map((o) => ({ x: currentCell.x + o.dx, y: currentCell.y + o.dy }))
    .filter((n) =>
      n.x >= 0 && n.x < state.map.width && n.y >= 0 && n.y < state.map.height &&
      isCellDiscovered(state, n.x, n.y) &&
      gameGrid.isWalkable(n.x, n.y) &&
      gameGrid.canMove({ fromX: currentCell.x, fromY: currentCell.y, toX: n.x, toY: n.y, doors, allowClosedDoors: false }),
    );

  const scored = neighbors.map((n) => {
    const pos = { x: n.x + 0.5, y: n.y + 0.5 };
    return { pos: n, hasLOS: los.hasLineOfSight(pos, primaryThreat.pos), newDist: MathUtils.getDistance(pos, primaryThreat.pos) };
  });

  const better = scored.filter((c) => c.newDist > currentDist);
  const filtered = better.filter(
    (c) => !unit.positionHistory.some((h) => h.x === c.pos.x && h.y === c.pos.y),
  );
  return filtered.length > 0 ? filtered : better;
}

function handleKite(params: SafetyActionParams): BehaviorResult | null {
  const { unit, state, doors, context, director, threats, gameGrid, los } = params;
  const primaryThreat = threats[0].enemy;
  const N = 5;

  const candidateWaypoints = collectAvoidWaypoints({ unit, state, doors, threats, primaryThreat, gameGrid, los, N });

  if (candidateWaypoints.length > 0) {
    const filtered = candidateWaypoints.filter(
      (c) => !unit.positionHistory.some((h) => h.x === c.x && h.y === c.y),
    );
    const candidates = filtered.length > 0 ? filtered : candidateWaypoints;
    const sorted = candidates.sort((a, b) => {
      if (a.hasLOS && !b.hasLOS) return -1;
      if (!a.hasLOS && b.hasLOS) return 1;
      return a.distToUnit - b.distToUnit;
    });
    return handleKiteWithWaypoint({ unit, waypoint: { x: sorted[0].x, y: sorted[0].y }, state, context, director });
  }

  const dist = threats[0].distance;
  const finalCandidates = getKiteNeighborCandidates({ unit, state, doors, primaryThreat, currentDist: dist, gameGrid, los });
  const best = finalCandidates.sort((a, b) => {
    if (a.hasLOS && !b.hasLOS) return -1;
    if (!a.hasLOS && b.hasLOS) return 1;
    return b.newDist - a.newDist;
  })[0];

  if (!best || (!best.hasLOS && finalCandidates.some((c) => c.hasLOS))) return null;
  return handleKiteWithWaypoint({ unit, waypoint: best.pos, state, context, director });
}

function handleGroupUp(params: SafetyActionParams): BehaviorResult | null {
  const { unit, state, context, director, threats } = params;
  // The alien has dropped out of sight: the run is finished all the same
  if (threats.length === 0) return { unit, handled: true };
  const groupedFor = { ...unit.groupedFor };
  for (const t of threats) groupedFor[t.enemy.id] = true;

  const otherUnits = state.units.filter(
    (u) =>
      u.id !== unit.id &&
      u.hp > 0 &&
      u.state !== UnitState.Extracted &&
      u.state !== UnitState.Dead,
  );

  if (otherUnits.length === 0) return null;

  const closestAlly = otherUnits.reduce((prev, curr) => {
    const prevDistSq = MathUtils.getDistanceSquared(unit.pos, prev.pos);
    const currDistSq = MathUtils.getDistanceSquared(unit.pos, curr.pos);
    return currDistSq < prevDistSq ? curr : prev;
  });

  const isSameTarget =
    unit.state === UnitState.Moving &&
    unit.targetPos &&
    MathUtils.sameCellPosition(unit.targetPos, closestAlly.pos);

  if (!isSameTarget) {
    let updated: Unit = holdFire(unit);
    updated = issueMoveCommand({ unit: updated, target: MathUtils.toCellCoord(closestAlly.pos), label: "Grouping Up", state, context, director });
    const dist = MathUtils.getDistance(unit.pos, closestAlly.pos);
    setMovingPlan({ unit: updated, goal: { ...closestAlly.pos }, behavior: "Grouping", dist, state });
    return { unit: { ...updated, groupedFor }, handled: true };
  }

  const dist = MathUtils.getDistance(unit.pos, closestAlly.pos);
  refreshPlanCommitment(unit, dist, state);
  const grouped = { ...unit, groupedFor };
  if (grouped.activePlan) return { unit: grouped, handled: true };
  return { unit: grouped, handled: grouped.state === UnitState.Moving };
}

// A badly wounded soldier backs away from an alien once; after that only
// contact moves them, so seeing it again does not send them back and forth
// (voidlock-r5vq0, voidlock-op7lq).
function handleFlight(params: SafetyActionParams): BehaviorResult | null {
  const { threats } = params;
  if (params.unit.activeCommand?.label === "Retreating" && params.unit.targetPos) {
    return { unit: params.unit, handled: true };
  }
  // Fire is held only while getting away
  const unit = releaseHoldFire(params.unit);
  const flees = threats.some(
    (t) =>
      unit.backedOff?.[t.enemy.id] === undefined ||
      t.distance <= AI.BACK_OFF_AGAIN_RADIUS,
  );
  if (!flees) return { unit, handled: false };
  const result = handleRetreat({ ...params, unit });
  if (!result?.handled) return result;
  const backedOff = { ...result.unit.backedOff };
  for (const t of threats) backedOff[t.enemy.id] ??= false;
  return { ...result, unit: { ...result.unit, backedOff } };
}

export class SafetyBehavior implements Behavior<AIContext> {
  public readonly name = "Safety";
  public readonly priority = 0;
  constructor(private gameGrid: GameGrid, private los: LineOfSight) {}

  public ownsPlan(_plan: AIPlan): boolean {
    return false; // Safety should stay locked if it committed to something
  }

  public evaluate({
    unit,
    state,
    doors,
    context,
    director,
  }: BehaviorEvalParams<BehaviorContext>): BehaviorResult {
    let currentUnit = { ...unit };
    if (currentUnit.archetypeId === "vip")
      return { unit: currentUnit, handled: false };

    const visibleEnemies = state.enemies.filter((enemy) => {
      if (enemy.hp <= 0) return false;
      const cell = MathUtils.toCellCoord(enemy.pos);
      return isCellVisible(state, cell.x, cell.y);
    });

    const threats = visibleEnemies
      .map((enemy) => ({ enemy, distance: MathUtils.getDistance(currentUnit.pos, enemy.pos) }))
      .sort((a, b) => 1 / (b.distance + 1) - 1 / (a.distance + 1));

    const isLowHP = currentUnit.hp < currentUnit.maxHp * AI.LOW_HP_THRESHOLD;
    const nearbyAllies = state.units.filter(
      (u) =>
        u.id !== currentUnit.id &&
        u.hp > 0 &&
        u.state !== UnitState.Extracted &&
        u.state !== UnitState.Dead &&
        MathUtils.getDistance(currentUnit.pos, u.pos) <= AI.ISOLATION_RADIUS,
    );
    const isIsolated = nearbyAllies.length === 0 && threats.length > 0;
    // Alone, a soldier runs to the squad once for each alien and finishes the
    // run. Without the once, one who loses sight of it on the way walks back,
    // sees it and runs again for ever (voidlock-b32jc).
    const isRunningToSquad =
      currentUnit.activeCommand?.label === "Grouping Up" &&
      !!currentUnit.targetPos;
    const shouldGroupUp =
      nearbyAllies.length === 0 &&
      (isRunningToSquad ||
        threats.some((t) => !currentUnit.groupedFor?.[t.enemy.id]));
    const isAvoidMode = currentUnit.engagementPolicy === "AVOID" && threats.length > 0;

    Logger.debug(`SafetyBehavior: unit=${currentUnit.id}, threats=${threats.length}, isLowHP=${isLowHP}, isIsolated=${isIsolated}, isAvoidMode=${isAvoidMode}`);

    const actionParams: SafetyActionParams = {
      unit: currentUnit,
      state,
      doors,
      context,
      director,
      threats,
      gameGrid: this.gameGrid,
      los: this.los,
    };

    // Orders come first: a soldier who is extracting or held by the player is
    // left alone, except that AVOID still moves one with nothing to do
    // (docs/spec/ai.md, voidlock-k53o9)
    const command = currentUnit.activeCommand;
    const isExtracting =
      command?.type === CommandType.EXTRACT || command?.label === "Extracting";
    if (isExtracting || (currentUnit.aiEnabled === false && !(isAvoidMode && !command))) {
      return { unit: currentUnit, handled: false };
    }

    if (isLowHP && threats.length > 0) {
      const result = handleFlight(actionParams);
      if (result) return result;
    } else if (isAvoidMode) {
      const result = handleKite(actionParams);
      if (result) return result;
    } else if (shouldGroupUp) {
      const result = handleGroupUp(actionParams);
      if (result) return result;
    } else if (
      currentUnit.engagementPolicy === "IGNORE" &&
      currentUnit.engagementPolicySource === "Autonomous" &&
      currentUnit.state === UnitState.Idle &&
      currentUnit.commandQueue.length === 0
    ) {
      currentUnit = releaseHoldFire(currentUnit);
    }

    return { unit: currentUnit, handled: false };
  }
}
