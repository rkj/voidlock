import type {
  Vector2,
  GameState,
  Unit,
  Door} from "../../../shared/types";
import {
  UnitState
} from "../../../shared/types";
import type { GameGrid } from "../../GameGrid";
import { isCellDiscovered } from "../../../shared/VisibilityUtils";
import { MathUtils } from "../../../shared/utils/MathUtils";
import { SPEED_NORMALIZATION_CONST } from "../../config/GameConstants";

export function calculateTravelTimeMs(unit: Unit, distance: number): number {
  if (unit.stats.speed <= 0) return 0;
  return (distance * 1000 * SPEED_NORMALIZATION_CONST) / unit.stats.speed;
}

export function isMapFullyDiscovered(
  state: GameState,
  totalFloorCells: number,
  gameGrid: GameGrid,
): boolean {
  if (totalFloorCells <= 0) return false;
  if (state.gridState) {
    let discoveredFloors = 0;
    const width = state.map.width;
    const height = state.map.height;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (state.gridState[y * width + x] & 2 && gameGrid.isWalkable(x, y)) {
          discoveredFloors++;
        }
      }
    }
    return discoveredFloors >= totalFloorCells;
  }
  const discoveredFloors = state.discoveredCells.filter((key) => {
    const parts = key.split(",");
    const x = parseInt(parts[0]);
    const y = parseInt(parts[1]);
    return gameGrid.isWalkable(x, y);
  }).length;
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
      });
      if (canMove) {
        visited.add(nKey);
        queue.push({ x: n.x, y: n.y });
      }
    }
  }

  return fallbackCell;
}
