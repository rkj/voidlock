import type { BreacherState, Door, Unit, Vector2 } from "@src/shared/types";
import { SwarmMeleeAI, type ThinkParams } from "./EnemyAI";
import { wantsToBreach } from "./breaching";
import { BREACHER } from "@src/engine/config/GameConstants";
import { MathUtils } from "@src/shared/utils/MathUtils";
import { isTargetable } from "@src/engine/ai/targeting";

/**
 * Follows the squad through shut doors. It does not open the door in its way:
 * it winds up in plain view and breaks it for good.
 */
export class BreacherAI extends SwarmMeleeAI {
  public override think(params: ThinkParams): void {
    const { enemy, state, grid, pathfinder, los, prng } = params;
    if (enemy.hp <= 0) return;
    if (enemy.breach) {
      this.windUp(params);
      return;
    }

    const seen = this.detectTarget(enemy, state, los);
    if (seen) {
      enemy.breacher = {
        ...enemy.breacher,
        quarry: MathUtils.toCellCoord(seen.pos),
      };
    }

    const here = MathUtils.toCellCoord(enemy.pos);
    const mind: BreacherState = enemy.breacher ?? {};
    const path = mind.quarry && this.pathTo(params, mind.quarry);
    if (!path) {
      // In the soldier's cell already: nowhere to go
      if (seen) return this.holdStill(params);
      // Got there with nobody in sight, or there is no way there
      if (mind.quarry) enemy.breacher = { ...mind, quarry: undefined };
      this.roam(enemy, grid, pathfinder, prng);
      return;
    }

    const door = this.doorBetween(params, here, path[0]);
    if (door && this.isShut(door) && this.canStart(params, here)) {
      this.holdStill(params);
      enemy.breach = {
        doorId: door.id,
        startedAt: state.t,
        completesAt: state.t + BREACHER.WINDUP_MS,
      };
      return;
    }

    const goal = enemy.path?.[enemy.path.length - 1];
    if (!goal || goal.x !== mind.quarry?.x || goal.y !== mind.quarry.y) {
      enemy.path = path;
      enemy.targetPos = MathUtils.getCellCenter(path[0], enemy.visualJitter);
    }
  }

  /** It cannot shoot with its back into a door. */
  public fireTarget(enemy: ThinkParams["enemy"]): Unit | null | undefined {
    return enemy.breach ? null : undefined;
  }

  private windUp(params: ThinkParams): void {
    const { enemy, state, doors } = params;
    const breach = enemy.breach;
    if (!breach) return;
    this.holdStill(params);
    const door = doors?.get(breach.doorId);
    if (!door || !this.isShut(door)) {
      enemy.breach = undefined;
    } else if (state.t >= breach.completesAt) {
      params.destroyDoor?.(door.id);
      enemy.breach = undefined;
      enemy.breacher = {
        ...enemy.breacher,
        readyAt: state.t + BREACHER.COOLDOWN_MS,
      };
    }
  }

  /**
   * The way to the quarry, past locked doors since it can break them; while it
   * is recovering, a way round them if there is one. Null once it is there.
   */
  private pathTo(params: ThinkParams, quarry: Vector2): Vector2[] | null {
    const { enemy, state, pathfinder } = params;
    const here = MathUtils.toCellCoord(enemy.pos);
    const path =
      (!wantsToBreach(enemy, state.t) &&
        pathfinder.findPath(here, quarry, true)) ||
      pathfinder.findPath(here, quarry, true, true);
    return path && path.length > 0 ? path : null;
  }

  private doorBetween(
    params: ThinkParams,
    from: Vector2,
    to: Vector2,
  ): Door | undefined {
    return [...(params.doors?.values() ?? [])].find(
      (door) =>
        door.segment.some((c) => c.x === from.x && c.y === from.y) &&
        door.segment.some((c) => c.x === to.x && c.y === to.y),
    );
  }

  private isShut(door: Door): boolean {
    return (
      (door.state === "Closed" || door.state === "Locked") &&
      door.targetState !== "Open"
    );
  }

  private canStart(params: ThinkParams, here: Vector2): boolean {
    const { enemy, state } = params;
    return (
      wantsToBreach(enemy, state.t) &&
      !state.units.some(
        (u) => isTargetable(u) && MathUtils.sameCellPosition(u.pos, here),
      )
    );
  }

  private holdStill({ enemy }: ThinkParams): void {
    enemy.path = [];
    enemy.targetPos = undefined;
  }
}
