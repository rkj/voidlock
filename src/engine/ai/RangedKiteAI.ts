import type {
  Enemy,
  Unit,
  Vector2,
  Grid,
  GameState} from "@src/shared/types";
import type { LineOfSight } from "@src/engine/LineOfSight";
import { isTargetable } from "./targeting";
import type { Pathfinder } from "@src/engine/Pathfinder";
import { BaseEnemyAI } from "./EnemyAI";
import { MathUtils } from "@src/shared/utils/MathUtils";

export class RangedKiteAI extends BaseEnemyAI {
  constructor() {
    super(12, 15);
  }

  protected handleEngage(
    enemy: Enemy,
    target: Unit,
    grid: Grid,
    pathfinder: Pathfinder,
    state: GameState,
    los: LineOfSight,
  ): void {
    const dist = MathUtils.getDistance(enemy.pos, target.pos);
    const optimalRange = enemy.attackRange - 1;
    const fleeThreshold = 3;

    if (dist < fleeThreshold) {
      const fleeTarget = this.findFleeTarget(enemy, target.pos, grid, pathfinder);
      const path = fleeTarget
        ? pathfinder.findPath(
            MathUtils.toCellCoord(enemy.pos),
            MathUtils.toCellCoord(fleeTarget),
          )
        : null;
      if (path && path.length > 0) {
        enemy.path = path;
        enemy.targetPos = MathUtils.getCellCenter(path[0], enemy.visualJitter);
      } else {
        // Cornered: drop any older route and fight (voidlock-zbp59)
        this.halt(enemy);
      }
    } else if (
      dist > optimalRange ||
      // Sight through cover does not guarantee a shot. Advance along the
      // route when no soldier can be hit from this position.
      !state.units.some((unit) =>
        isTargetable(unit) &&
        MathUtils.getDistance(enemy.pos, unit.pos) <= enemy.attackRange + 0.5 &&
        los.hasLineOfFire(enemy.pos, unit.pos),
      )
    ) {
      const targetCell = MathUtils.toCellCoord(target.pos);
      // Check if current path already ends at target cell
      let pathEndsAtTarget = false;
      if (enemy.path && enemy.path.length > 0) {
        const lastCell = enemy.path[enemy.path.length - 1];
        if (lastCell.x === targetCell.x && lastCell.y === targetCell.y) {
          pathEndsAtTarget = true;
        }
      }

      const enemyIdNum = parseInt(enemy.id.replace(/\D/g, "")) || 0;
      const interval = 300; // ms
      const timeToRepath =
        !pathEndsAtTarget ||
        ((state.t + (enemyIdNum * 37) % interval) % interval < 16);

      if (timeToRepath) {
        const path = pathfinder.findPath(MathUtils.toCellCoord(enemy.pos), targetCell);
        if (path && path.length > 0) {
          enemy.path = path;
          enemy.targetPos = MathUtils.getCellCenter(path[0], enemy.visualJitter);
        }
      }
    } else {
      this.halt(enemy);
    }
  }

  private halt(enemy: Enemy): void {
    enemy.path = [];
    enemy.targetPos = undefined;
  }

  private findFleeTarget(
    enemy: Enemy,
    threat: Vector2,
    grid: Grid,
    pathfinder: Pathfinder,
  ): Vector2 | null {
    // Try random directions away from threat
    const start = enemy.pos;
    const candidates = [
      { x: start.x + 2, y: start.y },
      { x: start.x - 2, y: start.y },
      { x: start.x, y: start.y + 2 },
      { x: start.x, y: start.y - 2 },
      { x: start.x + 2, y: start.y + 2 }, // Diagonals
      { x: start.x - 2, y: start.y - 2 },
      { x: start.x + 2, y: start.y - 2 },
      { x: start.x - 2, y: start.y + 2 },
    ];

    let best: Vector2 | null = null;
    let maxDist = MathUtils.getDistance(start, threat);

    for (const c of candidates) {
      const cell = MathUtils.toCellCoord(c);
      if (grid.isWalkable(cell.x, cell.y)) {
        const dist = MathUtils.getDistance(c, threat);
        if (dist > maxDist) {
          // Ensure reachable
          const path = pathfinder.findPath(MathUtils.toCellCoord(start), cell);
          if (path) {
            maxDist = dist;
            best = MathUtils.getCellCenter(cell, enemy.visualJitter);
          }
        }
      }
    }
    return best;
  }
}
