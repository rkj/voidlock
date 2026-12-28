import type {
  Enemy,
  GameState,
  Grid,
  LeechState,
  Turret,
  Unit,
} from "@src/shared/types";
import type { Pathfinder } from "@src/engine/Pathfinder";
import type { LineOfSight } from "@src/engine/LineOfSight";
import { SwarmMeleeAI, type ThinkParams } from "./EnemyAI";
import { LEECH } from "@src/engine/config/GameConstants";
import { MathUtils } from "@src/shared/utils/MathUtils";
import { isTargetable } from "@src/engine/ai/targeting";

/**
 * Hunts sentries. With none to hunt it harries the nearest soldier it can see
 * from the edge of its reach.
 */
export class LeechAI extends SwarmMeleeAI {
  private los?: LineOfSight;

  public override think(params: ThinkParams): void {
    const { enemy, state, los } = params;
    if (enemy.hp <= 0) return;
    this.los = los;

    const mind: LeechState = {
      ...enemy.leech,
      ignored: enemy.leech?.ignored?.filter((i) => i.until > state.t),
    };
    let turret = state.turrets.find((t) => t.id === mind.turretId && t.hp > 0);
    if (mind.turretId && !turret) {
      this.forget(enemy, mind);
    }
    turret ??= this.chooseTurret(params, mind);

    if (turret && this.hunt(params, mind, turret)) return;
    enemy.leech = mind;
    super.think(params);
  }

  public fireTarget(enemy: Enemy): Unit | null | undefined {
    return enemy.leech?.firing ? null : undefined;
  }

  public turretTarget(enemy: Enemy, state: GameState): Turret | undefined {
    if (!enemy.leech?.firing) return undefined;
    return state.turrets.find((t) => t.id === enemy.leech?.turretId);
  }

  /** Stops at the edge of its reach and does not close in. */
  protected override handleEngage(
    enemy: Enemy,
    target: Unit,
    grid: Grid,
    pathfinder: Pathfinder,
    state: GameState,
  ): void {
    if (this.inReach(enemy, target.pos)) {
      this.holdStill(enemy);
    } else {
      super.handleEngage(enemy, target, grid, pathfinder, state);
    }
  }

  /** The nearest sentry it can see and get to. */
  private chooseTurret(
    params: ThinkParams,
    mind: LeechState,
  ): Turret | undefined {
    const { enemy, state, los, prng } = params;
    const found = state.turrets.filter(
      (t) =>
        t.hp > 0 &&
        !mind.ignored?.some((i) => i.turretId === t.id) &&
        MathUtils.getDistance(enemy.pos, t.pos) <= LEECH.SEEK_RANGE &&
        los.hasLineOfSight(enemy.pos, t.pos) &&
        this.stepsTo(params, t) !== null,
    );
    if (found.length === 0) return undefined;
    const distance = (t: Turret) => MathUtils.getDistance(enemy.pos, t.pos);
    const nearest = Math.min(...found.map(distance));
    const closest = found.filter((t) => distance(t) - nearest < 0.25);
    return closest[prng.nextInt(0, closest.length - 1)];
  }

  /** False when it gives the sentry up. */
  private hunt(
    params: ThinkParams,
    mind: LeechState,
    turret: Turret,
  ): boolean {
    const { enemy, state, pathfinder, los } = params;
    const t = state.t;
    if (mind.turretId !== turret.id) {
      mind.turretId = turret.id;
      mind.seenAt = t;
      mind.progressAt = t;
      mind.bestSteps = undefined;
      enemy.path = [];
      enemy.targetPos = undefined;
    }

    const inReach = this.inReach(enemy, turret.pos);
    const steps = this.stepsTo(params, turret);
    if (los.hasLineOfSight(enemy.pos, turret.pos)) mind.seenAt = t;
    if (inReach || (steps !== null && steps < (mind.bestSteps ?? Infinity))) {
      mind.progressAt = t;
      mind.bestSteps = steps ?? mind.bestSteps;
    }
    if (
      t - (mind.seenAt ?? t) >= LEECH.ABANDON_MS ||
      t - (mind.progressAt ?? t) >= LEECH.ABANDON_MS
    ) {
      mind.ignored = [
        ...(mind.ignored ?? []),
        { turretId: turret.id, until: t + LEECH.IGNORE_MS },
      ];
      this.forget(enemy, mind);
      return false;
    }

    const cornered = state.units.some(
      (u) => isTargetable(u) && MathUtils.sameCellPosition(u.pos, enemy.pos),
    );
    mind.firing = inReach && !cornered;
    enemy.leech = mind;

    if (inReach) {
      this.holdStill(enemy);
    } else if (!enemy.path || enemy.path.length === 0) {
      const path = pathfinder.findPath(
        MathUtils.toCellCoord(enemy.pos),
        MathUtils.toCellCoord(turret.pos),
        true,
      );
      if (path && path.length > 0) {
        enemy.path = path;
        enemy.targetPos = MathUtils.getCellCenter(path[0], enemy.visualJitter);
      }
    }
    return true;
  }

  private forget(enemy: Enemy, mind: LeechState): void {
    mind.turretId = undefined;
    mind.firing = undefined;
    this.holdStill(enemy);
  }

  private inReach(enemy: Enemy, pos: Turret["pos"]): boolean {
    return (
      !!this.los &&
      MathUtils.getDistance(enemy.pos, pos) <= enemy.attackRange &&
      this.los.hasLineOfFire(enemy.pos, pos)
    );
  }

  /** Cells to walk to the sentry's, or null when there is no way. */
  private stepsTo(params: ThinkParams, turret: Turret): number | null {
    const from = MathUtils.toCellCoord(params.enemy.pos);
    const to = MathUtils.toCellCoord(turret.pos);
    if (from.x === to.x && from.y === to.y) return 0;
    const path = params.pathfinder.findPath(from, to, true);
    return path && path.length > 0 ? path.length : null;
  }

  private holdStill(enemy: Enemy): void {
    enemy.path = [];
    enemy.targetPos = undefined;
  }
}
