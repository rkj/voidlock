import type { Door, Unit, Vector2 } from "@src/shared/types";
import { SwarmMeleeAI, type ThinkParams } from "./EnemyAI";
import { wantsToBreach } from "./breaching";
import { AI, BREACHER } from "@src/engine/config/GameConstants";
import { MathUtils } from "@src/shared/utils/MathUtils";
import { isTargetable } from "@src/engine/ai/targeting";

/**
 * Goes for the soldier who is nearest to walk to, seen or not. It does not open
 * the doors in the way: it winds up and breaks them for good.
 */
export class BreacherAI extends SwarmMeleeAI {
  public override think(params: ThinkParams): void {
    const { enemy, state, grid, pathfinder, prng } = params;
    if (enemy.hp <= 0) return;
    if (enemy.breach) {
      this.windUp(params);
      return;
    }

    const quarry = this.chooseQuarry(params);
    const goal = quarry && MathUtils.toCellCoord(quarry.pos);
    const path = goal && this.route(params, goal);
    enemy.breacher = { ...enemy.breacher, idle: path ? undefined : true };
    if (!goal || !path) {
      this.roam(enemy, grid, pathfinder, prng);
      return;
    }
    // In the soldier's cell already: nowhere to go
    if (path.length === 0) return this.holdStill(params);

    const here = MathUtils.toCellCoord(enemy.pos);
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

    const end = enemy.path?.[enemy.path.length - 1];
    if (!end || end.x !== goal.x || end.y !== goal.y) {
      enemy.path = path;
      enemy.targetPos = MathUtils.getCellCenter(path[0], enemy.visualJitter);
    }
  }

  /** It cannot shoot with its back into a door. */
  public fireTarget(enemy: ThinkParams["enemy"]): Unit | null | undefined {
    return enemy.breach ? null : undefined;
  }

  /**
   * Keeps its soldier for as long as other aliens keep theirs, then takes
   * whoever is nearest to walk to.
   */
  private chooseQuarry(params: ThinkParams): Unit | undefined {
    const { enemy, state, prng } = params;
    const held = state.units.find(
      (u) => u.id === enemy.forcedTargetId && isTargetable(u),
    );
    if (held && state.t < (enemy.targetLockUntil ?? 0)) return held;

    const reachable = state.units.filter(isTargetable).flatMap((unit) => {
      const path = this.route(params, MathUtils.toCellCoord(unit.pos));
      return path ? [{ unit, steps: path.length }] : [];
    });
    const fewest = Math.min(...reachable.map((r) => r.steps));
    const nearest = reachable.filter((r) => r.steps === fewest);
    const chosen =
      nearest.length > 1
        ? nearest[prng.nextInt(0, nearest.length - 1)]
        : nearest[0];

    enemy.forcedTargetId = chosen?.unit.id;
    enemy.targetLockUntil = chosen && state.t + AI.TARGET_LOCK_DURATION;
    return chosen?.unit;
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
   * The way to a cell, past locked doors since it can break them; while it is
   * recovering, a way round them if there is one. Null when there is none.
   */
  private route(params: ThinkParams, goal: Vector2): Vector2[] | null {
    const { enemy, state, pathfinder } = params;
    const here = MathUtils.toCellCoord(enemy.pos);
    const recovering = state.t < (enemy.breacher?.readyAt ?? 0);
    return (
      (recovering ? pathfinder.findPath(here, goal, true) : null) ??
      pathfinder.findPath(here, goal, true, true)
    );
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
