import type {
  GameState,
  Enemy,
  Unit,
  Grid,
  Door,
  Turret,
} from "@src/shared/types";
import { EnemyType } from "@src/shared/types";
import type { Pathfinder } from "@src/engine/Pathfinder";
import type { PRNG } from "@src/shared/PRNG";
import type { LineOfSight } from "@src/engine/LineOfSight";
import { MathUtils } from "@src/shared/utils/MathUtils";
import { isTargetable } from "@src/engine/ai/targeting";
import { AI } from "@src/engine/config/GameConstants";

export interface ThinkParams {
  enemy: Enemy;
  state: GameState;
  grid: Grid;
  pathfinder: Pathfinder;
  los: LineOfSight;
  prng: PRNG;
  doors?: Map<string, Door>;
  /** Gives an alien health back, once every alien has had its turn. */
  heal?: (targetId: Enemy["id"], amount: number) => void;
  /** Breaks a door for good. */
  destroyDoor?: (doorId: string) => void;
}

export interface IEnemyAI {
  think(params: ThinkParams): void;
  /**
   * For aliens that choose when to shoot: the soldier to shoot this tick, or
   * null to hold fire. Without it, or when it returns undefined, the usual
   * rule applies.
   */
  fireTarget?(enemy: Enemy, state: GameState): Unit | null | undefined;
  afterShot?(enemy: Enemy, state: GameState): void;
  /** The sentry to shoot this tick instead of a soldier, if any. */
  turretTarget?(enemy: Enemy, state: GameState): Turret | undefined;
}

export abstract class BaseEnemyAI implements IEnemyAI {
  constructor(
    protected detectRange: number,
    protected stickyRange: number,
  ) {}

  protected resolveStickyTarget(enemy: Enemy, state: GameState, los: LineOfSight): Unit | null {
    if (!enemy.forcedTargetId || !enemy.targetLockUntil || state.t >= enemy.targetLockUntil) {
      return null;
    }
    const sticky = state.units.find((u) => u.id === enemy.forcedTargetId);
    if (!sticky || !isTargetable(sticky)) {
      return null;
    }
    if (MathUtils.getDistance(enemy.pos, sticky.pos) <= this.stickyRange && los.hasLineOfSight(enemy.pos, sticky.pos)) {
      return sticky;
    }
    return null;
  }

  protected detectTarget(enemy: Enemy, state: GameState, los: LineOfSight): Unit | null {
    const visibleSoldiers = state.units.filter((u) => {
      const d = MathUtils.getDistance(enemy.pos, u.pos);
      return (
        isTargetable(u) &&
        d <= this.detectRange &&
        los.hasLineOfSight(enemy.pos, u.pos)
      );
    });

    let minDistance = Infinity;
    let targetSoldier: Unit | null = null;
    for (const u of visibleSoldiers) {
      const dist = MathUtils.getDistance(enemy.pos, u.pos);
      if (dist < minDistance) {
        minDistance = dist;
        targetSoldier = u;
      }
    }
    return targetSoldier;
  }

  protected roam(enemy: Enemy, grid: Grid, pathfinder: Pathfinder, prng: PRNG): void {
    if ((enemy.path && enemy.path.length > 0) || enemy.targetPos) return;
    const currentCell = MathUtils.toCellCoord(enemy.pos);
    const roamRadius = 10;
    let attempts = 0;
    while (attempts < 5) {
      const tx = prng.nextInt(
        Math.max(0, currentCell.x - roamRadius),
        Math.min(grid.width - 1, currentCell.x + roamRadius),
      );
      const ty = prng.nextInt(
        Math.max(0, currentCell.y - roamRadius),
        Math.min(grid.height - 1, currentCell.y + roamRadius),
      );
      if (grid.isWalkable(tx, ty) && (tx !== currentCell.x || ty !== currentCell.y)) {
        const path = pathfinder.findPath(currentCell, { x: tx, y: ty }, true);
        if (path && path.length > 0) {
          enemy.path = path;
          enemy.targetPos = MathUtils.getCellCenter(path[0], enemy.visualJitter);
          break;
        }
      }
      attempts++;
    }
  }

  public think(params: ThinkParams): void {
    const { enemy, state, grid, pathfinder, los, prng } = params;
    if (enemy.hp <= 0) return;

    const enemyIdNum = parseInt(enemy.id.replace(/\D/g, "")) || 0;
    const interval = 200; // ms
    const needsThink =
      !enemy.forcedTargetId ||
      !enemy.path ||
      enemy.path.length === 0 ||
      ((state.t + (enemyIdNum * 37) % interval) % interval < 16);

    if (!needsThink) {
      return;
    }

    let targetSoldier = this.resolveStickyTarget(enemy, state, los);

    if (!targetSoldier) {
      targetSoldier = this.detectTarget(enemy, state, los);
      if (targetSoldier) {
        enemy.forcedTargetId = targetSoldier.id;
        enemy.targetLockUntil = state.t + AI.TARGET_LOCK_DURATION;
      } else {
        enemy.forcedTargetId = undefined;
        enemy.targetLockUntil = undefined;
      }
    }

    if (targetSoldier) {
      this.handleEngage(enemy, targetSoldier, grid, pathfinder, state, los);
    } else if (enemy.type !== EnemyType.Tutorial) {
      // The tutorial's alien stays where the lesson put it (voidlock-2vv9u)
      this.roam(enemy, grid, pathfinder, prng);
    }
  }

  protected abstract handleEngage(
    enemy: Enemy,
    target: Unit,
    grid: Grid,
    pathfinder: Pathfinder,
    state: GameState,
    los: LineOfSight,
  ): void;
}

export class SwarmMeleeAI extends BaseEnemyAI {
  constructor(detectRange = 10, stickyRange = 12) {
    super(detectRange, stickyRange);
  }

  protected handleEngage(
    enemy: Enemy,
    target: Unit,
    _grid: Grid,
    pathfinder: Pathfinder,
    state: GameState,
  ): void {
    const targetPos = target.pos;
    const targetCell = { x: Math.floor(targetPos.x), y: Math.floor(targetPos.y) };

    // Check if the current path already leads to the target cell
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
      const path = pathfinder.findPath(
        { x: Math.floor(enemy.pos.x), y: Math.floor(enemy.pos.y) },
        targetCell,
        true,
      );
      if (path && path.length > 0) {
        enemy.path = path;
        enemy.targetPos = MathUtils.getCellCenter(path[0], enemy.visualJitter);
      }
    }
  }
}
