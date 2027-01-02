import type {
  Vector2,
  GameState,
  Enemy,
  Unit,
  Door} from "@src/shared/types";
import {
  UnitState
} from "@src/shared/types";
import type { GameGrid } from "@src/engine/GameGrid";
import { isCellDiscovered, isCellVisible } from "@src/shared/VisibilityUtils";
import { MathUtils } from "@src/shared/utils/MathUtils";
import { AI, SPEED_NORMALIZATION_CONST } from "@src/engine/config/GameConstants";

/** An alien behind a wall must never delay a timed action (voidlock-9yy6r). */
export function isNearbyThreat(enemy: Enemy, unit: Unit, state: GameState): boolean {
  return (
    enemy.state !== UnitState.Dead &&
    MathUtils.getDistance(enemy.pos, unit.pos) < AI.CHANNEL_THREAT_RADIUS &&
    isCellVisible(state, Math.floor(enemy.pos.x), Math.floor(enemy.pos.y))
  );
}

export function hasExtractionThreat(unit: Unit, state: GameState): boolean {
  // A kill can precede enemy cleanup within the same tick.
  return state.enemies.some((enemy) => enemy.hp > 0 && isNearbyThreat(enemy, unit, state));
}

/**
 * The floor cells that can be walked to from `start`, nearest (in steps)
 * first. A closed door is passable if it is in `doors`, a locked one only with
 * `canUnlock` too. `blocked` cells are neither entered nor returned.
 */
export function walkableFrom(
  gameGrid: GameGrid,
  start: Vector2,
  options: {
    doors?: Map<string, Door>;
    canUnlock?: boolean;
    blocked?: (cell: Vector2) => boolean;
  } = {},
): Vector2[] {
  if (!gameGrid.isWalkable(start.x, start.y)) return [];
  const { doors, canUnlock, blocked } = options;
  const cells: Vector2[] = [{ x: start.x, y: start.y }];
  const seen = new Set<string>([`${start.x},${start.y}`]);
  for (let head = 0; head < cells.length; head++) {
    const { x, y } = cells[head];
    for (const next of [
      { x: x + 1, y },
      { x: x - 1, y },
      { x, y: y + 1 },
      { x, y: y - 1 },
    ]) {
      const key = `${next.x},${next.y}`;
      if (seen.has(key) || blocked?.(next)) continue;
      const passable = gameGrid.canMove({
        fromX: x,
        fromY: y,
        toX: next.x,
        toY: next.y,
        doors,
        allowClosedDoors: true,
        canUnlock,
      });
      if (!passable) continue;
      seen.add(key);
      cells.push(next);
    }
  }
  return cells;
}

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
  if (loot) return true;

  const objective = state.objectives?.find((o) => o.id === targetId);
  if (!objective || objective.state !== "Pending") return false;
  if (objective.kind !== "Recover") return false;
  if (isCarried(objective.id, state)) return false;
  return !(objective.carryRequired && unit.carriedObjectiveId);
}

export function isCarried(objectiveId: string, state: GameState): boolean {
  return state.units.some(
    (u) => u.state !== UnitState.Dead && u.carriedObjectiveId === objectiveId,
  );
}

/**
 * True while every objective is complete, carried by a living soldier, or is an
 * escort whose VIP is alive and rescued. False with no objectives, or with one
 * failed.
 */
export function objectivesSecured(state: GameState): boolean {
  const objectives = state.objectives ?? [];
  return (
    objectives.length > 0 &&
    objectives.every((o) => {
      if (o.state === "Completed") return true;
      if (o.state === "Failed") return false;
      if (o.kind === "Escort") {
        return state.units.some(
          (u) =>
            u.archetypeId === "vip" &&
            u.state !== UnitState.Dead &&
            !u.awaitingRescue,
        );
      }
      return o.kind === "Recover" && isCarried(o.id, state);
    })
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
 * True when an artifact is still on the floor and every soldier left already
 * carries one, so nobody can take it and the mission can no longer be won.
 */
export function cannotCarryRest(state: GameState): boolean {
  const soldiers = state.units.filter(
    (u) =>
      u.archetypeId !== "vip" &&
      u.hp > 0 &&
      u.state !== UnitState.Dead &&
      u.state !== UnitState.Extracted,
  );
  if (soldiers.length === 0 || soldiers.some((u) => !u.carriedObjectiveId)) {
    return false;
  }
  return (state.objectives ?? []).some(
    (o) => o.state === "Pending" && o.carryRequired && !isCarried(o.id, state),
  );
}

/** A living VIP with an extraction channel in progress on the exit. */
export function isVipExtracting(unit: Unit, extraction?: Vector2): boolean {
  return (
    unit.archetypeId === "vip" &&
    unit.hp > 0 &&
    unit.state === UnitState.Channeling &&
    unit.channeling?.action === "Extract" &&
    !!extraction &&
    MathUtils.sameCellPosition(unit.pos, extraction)
  );
}

/** True once a VIP has died, which loses the mission. */
export function isVipLost(state: GameState): boolean {
  return state.units.some(
    (u) => u.archetypeId === "vip" && u.state === UnitState.Dead,
  );
}

/**
 * True when the squad has nothing left to do on the map and can head to
 * extraction together: no VIP waits for rescue, and every other objective is
 * completed or being carried. A squad that cannot carry the rest leaves too,
 * whatever else is still open (voidlock-w4sqo), and so does a squad that has
 * lost its VIP (voidlock-xegcf).
 */
export function allObjectivesReady(state: GameState): boolean {
  if (isVipLost(state)) return true;
  if (state.units.some(isAwaitingRescue)) return false;
  if (cannotCarryRest(state)) return true;

  return (state.objectives ?? [])
    .filter((o) => o.kind !== "Escort")
    .every(
      (o) =>
        o.state === "Completed" ||
        (o.kind === "Recover" && isCarried(o.id, state)),
    );
}

/** True once every floor cell that can be walked to has been seen. */
export function isMapFullyDiscovered(
  state: GameState,
  totalFloorCells: number,
  floorCells: Vector2[],
): boolean {
  if (totalFloorCells <= 0) return false;
  const discovered = floorCells.filter((c) => isCellDiscovered(state, c.x, c.y));
  return discovered.length >= totalFloorCells;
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
