import type {
  Vector2,
  GameState,
  Unit,
  Door} from "@src/shared/types";
import {
  UnitState
} from "@src/shared/types";
import type { GameGrid } from "@src/engine/GameGrid";
import { isCellDiscovered } from "@src/shared/VisibilityUtils";
import { MathUtils } from "@src/shared/utils/MathUtils";
import { SPEED_NORMALIZATION_CONST } from "@src/engine/config/GameConstants";

export function calculateTravelTimeMs(unit: Unit, distance: number): number {
  if (unit.stats.speed <= 0) return 0;
  return (distance * 1000 * SPEED_NORMALIZATION_CONST) / unit.stats.speed;
}

/**
 * True when this unit can still pick up or collect the loot item or objective
 * with this id. Kill and Escort objectives are never collected, and a unit
 * carries one objective at a time.
 */
export function canCollect(
  unit: Unit,
  targetId: string,
  state: GameState,
): boolean {
  const loot = state.loot?.find((l) => l.id === targetId);
  if (loot) return !(loot.objectiveId && unit.carriedObjectiveId);

  const objective = state.objectives?.find((o) => o.id === targetId);
  if (!objective || objective.state !== "Pending") return false;
  if (objective.kind !== "Recover") return false;
  if (isCarried(objective.id, state)) return false;
  return !(objective.carryRequired && unit.carriedObjectiveId);
}

function isCarried(objectiveId: string, state: GameState): boolean {
  return state.units.some(
    (u) => u.state !== UnitState.Dead && u.carriedObjectiveId === objectiveId,
  );
}

/** A VIP that no soldier has reached yet. */
export function isAwaitingRescue(unit: Unit): boolean {
  return (
    !!unit.awaitingRescue &&
    unit.state !== UnitState.Dead &&
    unit.state !== UnitState.Extracted
  );
}

/**
 * True when the squad has nothing left to do on the map and can head to
 * extraction together: no VIP waits for rescue, and every other objective is
 * completed, being carried, or out of reach because every soldier left already
 * carries something.
 */
export function allObjectivesReady(state: GameState): boolean {
  if (state.units.some(isAwaitingRescue)) return false;

  const soldiers = state.units.filter(
    (u) =>
      u.archetypeId !== "vip" &&
      u.hp > 0 &&
      u.state !== UnitState.Dead &&
      u.state !== UnitState.Extracted,
  );
  const handsFull =
    soldiers.length > 0 && soldiers.every((u) => u.carriedObjectiveId);

  return (state.objectives ?? [])
    .filter((o) => o.kind !== "Escort")
    .every((o) => {
      if (o.state === "Completed") return true;
      if (o.kind !== "Recover") return false;
      return isCarried(o.id, state) || (!!o.carryRequired && handsFull);
    });
}

export function isMapFullyDiscovered(
  state: GameState,
  totalFloorCells: number,
  gameGrid: GameGrid,
): boolean {
  if (totalFloorCells <= 0) return false;
  let discoveredFloors = 0;
  const width = state.map.width;
  const height = state.map.height;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (isCellDiscovered(state, x, y) && gameGrid.isWalkable(x, y)) {
        discoveredFloors++;
      }
    }
  }
  return discoveredFloors >= totalFloorCells;
}

export interface FindClosestUndiscoveredCellParams {
  unit: Unit;
  state: GameState;
  _gridState?: Uint8Array;
  doors: Map<string, Door>;
  gameGrid: GameGrid;
  explorationClaims?: Map<string, Vector2>;
}

export function findClosestUndiscoveredCell({
  unit,
  state,
  doors,
  gameGrid,
  explorationClaims,
}: FindClosestUndiscoveredCellParams): Vector2 | null {
  const startCell = MathUtils.toCellCoord(unit.pos);
  const positionHistory = unit.positionHistory || [];

  const claimedTargets: Vector2[] = [];
  if (explorationClaims) {
    for (const [uid, target] of explorationClaims) {
      if (uid !== unit.id) {
        claimedTargets.push(target);
      }
    }
  } else {
    state.units
      .filter((u) => u.id !== unit.id && u.explorationTarget)
      .forEach((u) => { if (u.explorationTarget) claimedTargets.push(u.explorationTarget); });
  }

  const otherUnitPositions = state.units
    .filter(
      (u) =>
        u.id !== unit.id &&
        u.hp > 0 &&
        u.state !== UnitState.Extracted &&
        u.state !== UnitState.Dead,
    )
    .map((u) => u.pos);

  const mapDim = Math.max(state.map.width, state.map.height);
  const avoidRadius = Math.max(0.5, Math.min(1.5, mapDim / 4));
  const unitAvoidRadius = Math.max(0.5, Math.min(1.5, mapDim / 6));

  const queue: { x: number; y: number }[] = [startCell];
  const visited = new Set<string>();
  visited.add(MathUtils.cellKey(unit.pos));

  let fallbackCell: Vector2 | null = null;
  let head = 0;

  while (head < queue.length) {
    const curr = queue[head++];

    if (!isCellDiscovered(state, curr.x, curr.y)) {
      const target = { x: curr.x + 0.5, y: curr.y + 0.5 };
      const isClaimed = claimedTargets.some(
        (claimed) => MathUtils.getDistance(target, claimed) < avoidRadius,
      );
      const tooCloseToUnit = otherUnitPositions.some(
        (pos) => MathUtils.getDistance(target, pos) < unitAvoidRadius,
      );
      const isRecentlyVisited = positionHistory.some(
        (h) => h.x === curr.x && h.y === curr.y
      );

      if (!isClaimed && !tooCloseToUnit && !isRecentlyVisited) {
        return { x: curr.x, y: curr.y };
      }

      if (!fallbackCell && !isRecentlyVisited) {
        fallbackCell = { x: curr.x, y: curr.y };
      }
    }

    const neighbors = [
      { x: curr.x + 1, y: curr.y },
      { x: curr.x - 1, y: curr.y },
      { x: curr.x, y: curr.y + 1 },
      { x: curr.x, y: curr.y - 1 },
    ];

    for (const n of neighbors) {
      if (n.x < 0 || n.x >= state.map.width || n.y < 0 || n.y >= state.map.height) continue;
      const nKey = `${n.x},${n.y}`;
      if (visited.has(nKey) || !gameGrid.isWalkable(n.x, n.y)) continue;
      const canMove = gameGrid.canMove({
        fromX: curr.x,
        fromY: curr.y,
        toX: n.x,
        toY: n.y,
        doors,
        allowClosedDoors: true,
        canUnlock: true,
      });
      if (canMove) {
        visited.add(nKey);
        queue.push({ x: n.x, y: n.y });
      }
    }
  }

  return fallbackCell;
}
