import { cellCenter } from "@src/shared/types/geometry";
import {
  UnitState,
  CommandType
} from "@src/shared/types";
import type { Unit, GameState, Door, Enemy, AIPlan } from "@src/shared/types";
import type { BehaviorContext } from "@src/engine/interfaces/AIContext";
import type { Behavior, BehaviorEvalParams, BehaviorResult } from "./Behavior";
import type { GameGrid } from "@src/engine/GameGrid";
import { LineOfSight } from "@src/engine/LineOfSight";
import type { IDirector } from "@src/engine/interfaces/IDirector";
import { isCellVisible } from "@src/shared/VisibilityUtils";
import { MathUtils } from "@src/shared/utils/MathUtils";
import { calculateTravelTimeMs } from "./BehaviorUtils";
import { AI } from "@src/engine/config/GameConstants";

interface ProfileHandlerParams {
  currentUnit: Unit;
  state: GameState;
  doors: Map<string, Door>;
  director: IDirector | undefined;
  primaryThreat: Enemy;
  dist: number;
  context: BehaviorContext;
  gameGrid: GameGrid;
}

function moveTowardsTargetCell(
  params: ProfileHandlerParams,
  targetCell: { x: number; y: number },
  label: string,
): BehaviorResult {
  const { context, state, director } = params;
  let unit = params.currentUnit;

  if (
    unit.state !== UnitState.Moving ||
    !unit.targetPos ||
    !MathUtils.sameCellPosition(unit.targetPos, targetCell)
  ) {
    unit = context.executeCommand({
      unit,
      cmd: {
        type: CommandType.MOVE_TO,
        unitIds: [unit.id],
        target: cellCenter(targetCell),
        label,
      },
      state,
      isManual: false,
      director,
    });

    if (unit.state === UnitState.Moving) {
      const goalPos = { x: targetCell.x + 0.5, y: targetCell.y + 0.5 };
      const distToGoal = MathUtils.getDistance(unit.pos, goalPos);
      const travelTimeMs = calculateTravelTimeMs(unit, distToGoal);
      unit.activePlan = {
        behavior: label,
        goal: goalPos,
        committedUntil: state.t + Math.max(500, travelTimeMs),
        priority: 2,
      };
    }
    return { unit, handled: true };
  }

  if (unit.activePlan) {
    const goalPos = { x: targetCell.x + 0.5, y: targetCell.y + 0.5 };
    const distToGoal = MathUtils.getDistance(unit.pos, goalPos);
    const travelTimeMs = calculateTravelTimeMs(unit, distToGoal);
    unit.activePlan = {
      ...unit.activePlan,
      committedUntil: state.t + Math.max(500, travelTimeMs),
    };
    return { unit, handled: true };
  }

  return { unit, handled: false };
}

// The cell to advance to when engaging: a firing position at stopDist from
// the threat along the approach line, NOT the threat's own cell — walking a
// rifleman to point-blank hands melee enemies a free kill (voidlock-mlv6o).
// Falls back to the threat's cell when the firing position is unwalkable.
function firingPositionCell(
  params: ProfileHandlerParams,
  stopDist: number,
): { x: number; y: number } {
  const { currentUnit, primaryThreat, dist, gameGrid } = params;
  const len = Math.max(dist, 0.001);
  const stopPoint = {
    x: primaryThreat.pos.x + ((currentUnit.pos.x - primaryThreat.pos.x) / len) * stopDist,
    y: primaryThreat.pos.y + ((currentUnit.pos.y - primaryThreat.pos.y) / len) * stopDist,
  };
  const cell = { x: Math.floor(stopPoint.x), y: Math.floor(stopPoint.y) };
  if (gameGrid.isWalkable(cell.x, cell.y)) return cell;
  return {
    x: Math.floor(primaryThreat.pos.x),
    y: Math.floor(primaryThreat.pos.y),
  };
}

function effectiveStopDistance(unit: Unit): number {
  // Melee-armed units (short attackRange) still charge into contact.
  return Math.max(
    AI.RUSH_DISTANCE_THRESHOLD,
    unit.stats.attackRange * AI.RETREAT_DISTANCE_FACTOR,
  );
}

function handleRushProfile(params: ProfileHandlerParams): BehaviorResult | null {
  const { currentUnit, dist } = params;
  const stopDist = effectiveStopDistance(currentUnit);
  if (dist <= stopDist) return null;

  return moveTowardsTargetCell(
    params,
    firingPositionCell(params, stopDist),
    "Rushing",
  );
}

function handleRetreatProfile(params: ProfileHandlerParams): BehaviorResult | null {
  const { currentUnit, primaryThreat, dist, doors, gameGrid } = params;
  if (currentUnit.engagementPolicy === "AVOID") return null;
  if (dist >= currentUnit.stats.attackRange * AI.RETREAT_DISTANCE_FACTOR) return null;

  const currentCell = {
    x: Math.floor(currentUnit.pos.x),
    y: Math.floor(currentUnit.pos.y),
  };
  const neighbors = [
    { x: currentCell.x + 1, y: currentCell.y },
    { x: currentCell.x - 1, y: currentCell.y },
    { x: currentCell.x, y: currentCell.y + 1 },
    { x: currentCell.x, y: currentCell.y - 1 },
  ].filter(
    (n) =>
      gameGrid.isWalkable(n.x, n.y) &&
      gameGrid.canMove({
        fromX: currentCell.x,
        fromY: currentCell.y,
        toX: n.x,
        toY: n.y,
        doors,
        allowClosedDoors: false,
      }),
  );

  const bestRetreat = neighbors
    .map((n) => ({
      ...n,
      dist: MathUtils.getDistance(
        { x: n.x + 0.5, y: n.y + 0.5 },
        primaryThreat.pos,
      ),
    }))
    .reduce<{ x: number, y: number, dist: number } | undefined>((best, curr) => (!best || curr.dist > best.dist ? curr : best), undefined);

  if (!bestRetreat || bestRetreat.dist <= dist) return null;

  const targetCell = { x: bestRetreat.x, y: bestRetreat.y };
  return moveTowardsTargetCell(params, targetCell, "Retreating");
}

// Backing away from an enemy loses sight of it or leaves its distance, and
// walking on brings it back: without a memory the two repeat for ever
// (voidlock-r5vq0).
function handleBackOff(params: ProfileHandlerParams): BehaviorResult | null {
  const { currentUnit, primaryThreat, dist } = params;
  const done = currentUnit.backedOff?.[primaryThreat.id];
  if (done && dist > AI.BACK_OFF_AGAIN_RADIUS) return null;

  const result = handleRetreatProfile(params);
  if (result && !done) {
    result.unit = {
      ...result.unit,
      backedOff: { ...result.unit.backedOff, [primaryThreat.id]: false },
    };
  }
  return result;
}

function handleDefaultEngageProfile(params: ProfileHandlerParams): BehaviorResult | null {
  const { currentUnit, dist } = params;
  if (dist <= currentUnit.stats.attackRange) return null;

  return moveTowardsTargetCell(
    params,
    firingPositionCell(params, effectiveStopDistance(currentUnit)),
    "Engaging",
  );
}

export class CombatBehavior implements Behavior<BehaviorContext> {
  public readonly name = "Combat";
  public readonly priority = 2;
  constructor(private gameGrid: GameGrid) {}

  public ownsPlan(_plan: AIPlan): boolean {
    return false; // Combat should stay locked to prevent oscillation
  }

  public evaluate({
    unit,
    state,
    doors,
    context,
    director,
  }: BehaviorEvalParams<BehaviorContext>): BehaviorResult {
    const currentUnit = { ...unit };
    if (currentUnit.archetypeId === "vip")
      return { unit: currentUnit, handled: false };
    if (
      currentUnit.state !== UnitState.Idle &&
      currentUnit.state !== UnitState.Attacking &&
      !currentUnit.explorationTarget
    )
      return { unit: currentUnit, handled: false };
    if (currentUnit.commandQueue.length > 0)
      return { unit: currentUnit, handled: false };
    if (!context.agentControlEnabled || currentUnit.aiEnabled === false)
      return { unit: currentUnit, handled: false };

    if (currentUnit.activeCommand?.type === CommandType.EXTRACT ||
        currentUnit.activeCommand?.label === "Extracting") {
      return { unit: currentUnit, handled: false };
    }

    const visibleEnemies = state.enemies.filter(
      (enemy) =>
        enemy.hp > 0 &&
        isCellVisible(state, Math.floor(enemy.pos.x), Math.floor(enemy.pos.y)),
    );

    const threats = visibleEnemies
      .map((enemy) => ({
        enemy,
        distance: MathUtils.getDistance(currentUnit.pos, enemy.pos),
      }))
      .sort((a, b) => 1 / (b.distance + 1) - 1 / (a.distance + 1));

    if (threats.length === 0 || currentUnit.engagementPolicy === "IGNORE") {
      return { unit: currentUnit, handled: false };
    }

    const primaryThreat = threats[0].enemy;
    const dist = threats[0].distance;

    if (currentUnit.aiProfile === "STAND_GROUND") {
      return { unit: currentUnit, handled: false };
    }

    const handlerParams: ProfileHandlerParams = {
      currentUnit,
      state,
      doors,
      director,
      primaryThreat,
      dist,
      context,
      gameGrid: this.gameGrid,
    };

    let result: BehaviorResult | null = null;

    // Ranged units open distance from enemies that have closed to melee:
    // guns outrange claws, so backing off converts a losing brawl into free
    // shots (voidlock-mlv6o). STAND_GROUND holds position by design (it
    // returned above), and melee-armed units fight where they stand.
    if (
      dist < AI.MELEE_KITE_RADIUS &&
      currentUnit.stats.attackRange >= AI.MELEE_KITE_MIN_RANGE
    ) {
      result = handleBackOff(handlerParams);
      if (result) return result;
    }

    if (currentUnit.aiProfile === "RUSH") {
      result = handleRushProfile(handlerParams);
    } else if (currentUnit.aiProfile === "RETREAT") {
      result = handleBackOff(handlerParams);
    } else {
      result = handleDefaultEngageProfile(handlerParams);
    }

    if (result) {
      return result;
    }

    // Within range but nobody to hit from here: close in until there is a
    // line of fire instead of standing and watching (voidlock-yhmse)
    if (
      currentUnit.aiProfile !== "RETREAT" &&
      dist <= currentUnit.stats.attackRange &&
      !this.hasFiringLine(currentUnit, visibleEnemies, doors)
    ) {
      return moveTowardsTargetCell(
        handlerParams,
        MathUtils.toCellCoord(primaryThreat.pos),
        "Engaging",
      );
    }

    return { unit: currentUnit, handled: false };
  }

  private hasFiringLine(
    unit: Unit,
    enemies: Enemy[],
    doors: Map<string, Door>,
  ): boolean {
    const los = new LineOfSight(this.gameGrid.getGraph(), doors);
    return enemies.some((e) => los.hasLineOfFire(unit.pos, e.pos));
  }
}
