import type { IMovableEntity, Door } from "@src/shared/types";
import { UnitState } from "@src/shared/types";
import type { GameGrid } from "@src/engine/GameGrid";
import { SPEED_NORMALIZATION_CONST, MOVEMENT } from "@src/engine/config/GameConstants";
import { MathUtils } from "@src/shared/utils/MathUtils";

export class MovementManager {
  constructor(private gameGrid: GameGrid) {}

  /**
   * Handles movement for any movable entity (Units or Enemies).
   * Translates path data into position updates and handles door waiting.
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

    if (this.isBlockedByDoor(currentCell, nextCell, doors)) {
      return this.applyDoorWait(entity);
    }

    if (dist <= moveDist + MOVEMENT.ARRIVAL_THRESHOLD) {
      return this.applyArrival(entity);
    }

    return this.applyPartialMove(entity, { dx, dy, dist, moveDist });
  }

  private isBlockedByDoor(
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
