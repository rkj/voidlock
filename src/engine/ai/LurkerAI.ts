import type {
  AmbushState,
  Enemy,
  Unit,
  Vector2,
} from "@src/shared/types";
import { UnitState } from "@src/shared/types";
import type { LineOfSight } from "@src/engine/LineOfSight";
import { SwarmMeleeAI, type ThinkParams } from "./EnemyAI";
import { findAmbushCell } from "./ambushCells";
import { LURKER } from "@src/engine/config/GameConstants";
import { MathUtils } from "@src/shared/utils/MathUtils";

/**
 * Lies in wait behind a door or in a corner, pounces on a soldier who comes
 * close, and goes back to lying in wait once they get away.
 */
export class LurkerAI extends SwarmMeleeAI {
  constructor() {
    super(LURKER.SPRING_RANGE, LURKER.ESCAPE_RANGE);
  }

  public override think(params: ThinkParams): void {
    const { enemy, state, los } = params;
    if (enemy.hp <= 0) return;

    const ambush = enemy.ambush;
    if (ambush?.phase === "Pursuing") {
      this.pursue(params, ambush);
      return;
    }

    const prey = this.detectTarget(enemy, state, los);
    if (prey) {
      this.pursue(params, {
        phase: "Pursuing",
        cell: ambush?.cell ?? MathUtils.toCellCoord(enemy.pos),
        since: state.t,
        targetId: prey.id,
        lastSeenAt: state.t,
        lastSeenCell: MathUtils.toCellCoord(prey.pos),
      });
      return;
    }

    if (!ambush) {
      this.settle(params, "Seeking");
    } else if (ambush.phase === "Waiting") {
      if (state.t - ambush.since >= LURKER.MAX_WAIT_MS) {
        this.settle(params, "Seeking", { leave: ambush.cell });
      } else {
        this.lieStill(enemy);
      }
    } else if (!enemy.path || enemy.path.length === 0) {
      if (MathUtils.sameCellPosition(enemy.pos, ambush.cell)) {
        enemy.ambush = { phase: "Waiting", cell: ambush.cell, since: state.t };
        this.lieStill(enemy);
      } else {
        // The route was dropped short of the cell
        this.settle(params, ambush.phase, { prefer: ambush.cell });
      }
    }
  }

  private pursue(params: ThinkParams, ambush: AmbushState): void {
    const { enemy, state, grid, pathfinder, los } = params;
    let target = state.units.find(
      (u) => u.id === ambush.targetId && this.isPrey(u),
    );
    let seen = target !== undefined && this.sees(enemy, target, los);
    if (!seen) {
      const other = this.detectTarget(enemy, state, los);
      if (other) {
        target = other;
        seen = true;
      }
    }

    const lastSeenAt = seen ? state.t : (ambush.lastSeenAt ?? ambush.since);
    const committed = state.t - ambush.since < LURKER.PURSUIT_COMMIT_MS;
    const escaped =
      !!target &&
      MathUtils.getDistance(enemy.pos, target.pos) > LURKER.ESCAPE_RANGE;
    const lost = state.t - lastSeenAt >= LURKER.LOST_SIGHT_MS;
    if (!target || (!committed && (escaped || lost))) {
      this.settle(params, "Returning", { prefer: ambush.cell });
      return;
    }

    enemy.ambush = {
      ...ambush,
      targetId: target.id,
      lastSeenAt,
      lastSeenCell: seen
        ? MathUtils.toCellCoord(target.pos)
        : ambush.lastSeenCell,
    };

    if (seen) {
      this.handleEngage(enemy, target, grid, pathfinder, state);
    } else if (ambush.lastSeenCell && !this.heading(enemy, ambush.lastSeenCell)) {
      this.walk(params, ambush.lastSeenCell);
    }
  }

  private isPrey(unit: Unit): boolean {
    return (
      unit.hp > 0 &&
      unit.state !== UnitState.Extracted &&
      unit.state !== UnitState.Dead
    );
  }

  private sees(enemy: Enemy, unit: Unit, los: LineOfSight): boolean {
    return (
      MathUtils.getDistance(enemy.pos, unit.pos) <= LURKER.ESCAPE_RANGE &&
      los.hasLineOfSight(enemy.pos, unit.pos)
    );
  }

  /** Picks an ambush cell and sets off for it; wanders if there is none. */
  private settle(
    params: ThinkParams,
    phase: "Seeking" | "Returning",
    options: { prefer?: Vector2; leave?: Vector2 } = {},
  ): void {
    const { enemy, state, grid, pathfinder, prng } = params;
    const cell = findAmbushCell(params, options);
    if (!cell) {
      enemy.ambush = undefined;
      this.roam(enemy, grid, pathfinder, prng);
      return;
    }
    enemy.ambush = { phase, cell, since: state.t };
    this.walk(params, cell);
  }

  private heading(enemy: Enemy, cell: Vector2): boolean {
    const last = enemy.path?.[enemy.path.length - 1];
    return last?.x === cell.x && last.y === cell.y;
  }

  private walk(params: ThinkParams, cell: Vector2): void {
    const { enemy, pathfinder } = params;
    const path = pathfinder.findPath(
      MathUtils.toCellCoord(enemy.pos),
      cell,
      true,
    );
    if (path && path.length > 0) {
      enemy.path = path;
      enemy.targetPos = MathUtils.getCellCenter(path[0], enemy.visualJitter);
    } else {
      this.lieStill(enemy);
    }
  }

  private lieStill(enemy: Enemy): void {
    enemy.path = [];
    enemy.targetPos = undefined;
  }
}
