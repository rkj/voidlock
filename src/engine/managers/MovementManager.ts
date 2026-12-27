import type { IMovableEntity, Door } from "@src/shared/types";
import { UnitState } from "@src/shared/types";
import type { GameGrid } from "@src/engine/GameGrid";
import type { Pathfinder } from "@src/engine/Pathfinder";
import { SPEED_NORMALIZATION_CONST, MOVEMENT } from "@src/engine/config/GameConstants";
import { MathUtils } from "@src/shared/utils/MathUtils";

export class MovementManager {
  constructor(
    private gameGrid: GameGrid,
    private pathfinder: Pathfinder,
  ) {}

  /**
   * Handles movement for any movable entity (Units or Enemies).
   * Translates path data into position updates and handles door waiting.
   * A step that is not merely waiting on a door (a wall, a cell that is no
   * longer adjacent, a door the entity cannot unlock) is replanned.
   */
  public handleMovement<T extends IMovableEntity>(
    entity: T,
    speed: number,
    dt: number,
    doors: Map<string, Door>,
  ): T {
    if (!entity.targetPos) return entity;

    const dx = entity.targetPos.x - entity.pos.x;
    const dy = entity.targetPos.y - entity.pos.y;
    const dist = MathUtils.getDistance(entity.pos, entity.targetPos);
    const moveDist = ((speed / SPEED_NORMALIZATION_CONST) * dt) / 1000;

    const currentCell = MathUtils.toCellCoord(entity.pos);
    const nextCell = MathUtils.toCellCoord(entity.targetPos);

    if (this.isStepBlocked(currentCell, nextCell, doors)) {
      // Any door is worth waiting at, a locked one too: a soldier beside it
      // unlocks it
      const isDoor = this.gameGrid.canMove({
        fromX: currentCell.x,
        fromY: currentCell.y,
        toX: nextCell.x,
        toY: nextCell.y,
        doors,
        allowClosedDoors: true,
        canUnlock: true,
      });
      return isDoor
        ? this.applyDoorWait(entity)
        : this.replan(entity, currentCell);
    }

    if (dist <= moveDist + MOVEMENT.ARRIVAL_THRESHOLD) {
      return this.applyArrival(entity);
    }

    return this.applyPartialMove(entity, { dx, dy, dist, moveDist });
  }

  private isStepBlocked(
    currentCell: { x: number; y: number },
    nextCell: { x: number; y: number },
    doors: Map<string, Door>,
  ): boolean {
    if (currentCell.x === nextCell.x && currentCell.y === nextCell.y) return false;
    return !this.gameGrid.canMove({
      fromX: currentCell.x,
      fromY: currentCell.y,
      toX: nextCell.x,
      toY: nextCell.y,
      doors,
      allowClosedDoors: false,
    });
  }

  /**
   * Plans a new path to the old destination. Without one the movement is
   * dropped, so the owner can choose something else to do.
   */
  private replan<T extends IMovableEntity>(
    entity: T,
    currentCell: { x: number; y: number },
  ): T {
    const goal = entity.path?.[entity.path.length - 1] ?? entity.targetPos;
    const path = goal
      ? this.pathfinder.findPath(
          currentCell,
          MathUtils.toCellCoord(goal),
          true,
          "archetypeId" in entity,
        )
      : null;

    if (!path || path.length === 0) {
      return {
        ...entity,
        path: undefined,
        targetPos: undefined,
        state: UnitState.Idle,
      };
    }

    return {
      ...entity,
      path,
      targetPos: MathUtils.getCellCenter(path[0], entity.visualJitter),
      state: UnitState.Moving,
    };
  }

  private applyDoorWait<T extends IMovableEntity>(entity: T): T {
    if (entity.state === UnitState.WaitingForDoor) return entity;
    return { ...entity, state: UnitState.WaitingForDoor };
  }

  private applyArrival<T extends IMovableEntity>(entity: T): T {
    const nextPath = entity.path ? entity.path.slice(1) : [];

    // targetPos is guaranteed non-null since handleMovement guards for it at entry
    const arrivalPos = entity.targetPos ?? entity.pos;
    if (nextPath.length === 0) {
      return {
        ...entity,
        pos: { ...arrivalPos },
        path: undefined,
        targetPos: undefined,
        state: UnitState.Idle,
      };
    }

    return {
      ...entity,
      pos: { ...arrivalPos },
      path: nextPath,
      targetPos: MathUtils.getCellCenter(nextPath[0], entity.visualJitter),
    };
  }

  private applyPartialMove<T extends IMovableEntity>(
    entity: T,
    delta: { dx: number; dy: number; dist: number; moveDist: number },
  ): T {
    const { dx, dy, dist, moveDist } = delta;
    const newPos = {
      x: entity.pos.x + (dx / dist) * moveDist,
      y: entity.pos.y + (dy / dist) * moveDist,
    };

    return {
      ...entity,
      pos: newPos,
      state: UnitState.Moving,
    };
  }
}
