import type {
  Enemy,
  GameState,
  MarksmanState,
  Unit,
  Vector2,
} from "@src/shared/types";
import { UnitState } from "@src/shared/types";
import type { LineOfSight } from "@src/engine/LineOfSight";
import { SwarmMeleeAI, type ThinkParams } from "./EnemyAI";
import { cellKey, parseCellKey, walkDistances } from "./walkDistances";
import { MARKSMAN } from "@src/engine/config/GameConstants";
import { MathUtils } from "@src/shared/utils/MathUtils";

/**
 * Holds a firing lane from a distance. It shows where it is aiming before it
 * shoots, loses the shot if the line of fire breaks, and moves rather than
 * fight up close.
 */
export class MarksmanAI extends SwarmMeleeAI {
  constructor() {
    super(12, 15);
  }

  public override think(params: ThinkParams): void {
    const { enemy, state, los } = params;
    if (enemy.hp <= 0) return;

    let mind: MarksmanState = enemy.marksman ?? {};
    if (mind.relocatingTo) {
      if (enemy.path && enemy.path.length > 0) {
        enemy.aim = undefined;
        return;
      }
      mind = { ...mind, relocatingTo: undefined };
    }
    enemy.marksman = mind;

    const seen = state.units.filter(
      (u) =>
        this.isTarget(u) &&
        MathUtils.getDistance(enemy.pos, u.pos) <= this.detectRange &&
        los.hasLineOfSight(enemy.pos, u.pos),
    );
    const nearest = this.detectTarget(enemy, state, los);

    const crowded =
      nearest &&
      MathUtils.getDistance(enemy.pos, nearest.pos) <= MARKSMAN.CROWDED_RANGE;
    if (crowded && this.relocate(params, mind, nearest.pos, seen)) return;

    if (enemy.aim) {
      const aimedAt = state.units.find((u) => u.id === enemy.aim?.targetId);
      if (aimedAt && this.hasShot(enemy, aimedAt, los)) {
        this.holdStill(enemy);
        return;
      }
      enemy.aim = undefined;
    }

    const lane = seen.filter((u) => this.hasShot(enemy, u, los));
    if (lane.length > 0) {
      this.lineUp(params, mind, lane);
    } else {
      this.seekLane(params, mind, nearest, seen);
    }
  }

  public fireTarget(enemy: Enemy, state: GameState): Unit | null {
    const aim = enemy.aim;
    if (!aim || state.t < aim.completesAt) return null;
    return state.units.find((u) => u.id === aim.targetId) ?? null;
  }

  public afterShot(enemy: Enemy, state: GameState): void {
    enemy.aim = undefined;
    enemy.lastAttackTime = state.t;
  }

  private isTarget(unit: Unit): boolean {
    return (
      unit.hp > 0 &&
      unit.state !== UnitState.Extracted &&
      unit.state !== UnitState.Dead
    );
  }

  private hasShot(enemy: Enemy, unit: Unit, los: LineOfSight): boolean {
    return (
      this.isTarget(unit) &&
      MathUtils.getDistance(enemy.pos, unit.pos) <= enemy.attackRange &&
      los.hasLineOfFire(enemy.pos, unit.pos)
    );
  }

  /** Waits for the weapon to be nearly ready, then starts to aim. */
  private lineUp(
    params: ThinkParams,
    mind: MarksmanState,
    lane: Unit[],
  ): void {
    const { enemy, state, prng } = params;
    this.holdStill(enemy);
    enemy.marksman = { ...mind, blockedSince: undefined };

    const readyIn =
      enemy.lastAttackTime === undefined
        ? 0
        : enemy.lastAttackTime + enemy.fireRate - state.t;
    if (readyIn > MARKSMAN.AIM_MS) return;

    const target = lane[prng.nextInt(0, lane.length - 1)];
    enemy.marksman.lastSeenCell = MathUtils.toCellCoord(target.pos);
    enemy.aim = {
      targetId: target.id,
      startedAt: state.t,
      completesAt: state.t + MARKSMAN.AIM_MS,
    };
  }

  /** No shot: waits a moment, then finds somewhere that has one. */
  private seekLane(
    params: ThinkParams,
    mind: MarksmanState,
    nearest: Unit | null,
    seen: Unit[],
  ): void {
    const { enemy, state, grid, pathfinder, prng } = params;
    const quarry = nearest
      ? nearest.pos
      : mind.lastSeenCell && MathUtils.getCellCenter(mind.lastSeenCell);
    if (!quarry) {
      this.roam(enemy, grid, pathfinder, prng);
      return;
    }

    const blockedSince = mind.blockedSince ?? state.t;
    if (state.t - blockedSince < MARKSMAN.BLOCKED_MS) {
      this.holdStill(enemy);
      enemy.marksman = { ...mind, blockedSince };
      return;
    }

    // A soldier it can no longer see gets one look, then is forgotten
    const rested = {
      ...mind,
      blockedSince: undefined,
      lastSeenCell: nearest ? MathUtils.toCellCoord(nearest.pos) : undefined,
    };
    enemy.marksman = rested;
    if (!this.relocate(params, rested, quarry, seen)) {
      this.walk(params, MathUtils.toCellCoord(quarry));
    }
  }

  /**
   * Sets off for the closest cell with a line of fire to `quarry` that keeps
   * its distance from every soldier in sight, or failing that for any cell
   * that keeps the distance. False when there is nowhere to go.
   */
  private relocate(
    params: ThinkParams,
    mind: MarksmanState,
    quarry: Vector2,
    seen: Unit[],
  ): boolean {
    const { enemy, grid, los, prng } = params;
    const doors = params.doors ?? new Map();
    const start = MathUtils.toCellCoord(enemy.pos);
    const clear = [
      ...walkDistances({
        grid,
        start,
        doors,
        maxSteps: MARKSMAN.SEARCH_STEPS,
      }),
    ]
      .filter(([id]) => id !== cellKey(start))
      .map(([id, steps]) => {
        const cell = parseCellKey(id);
        const at = MathUtils.getCellCenter(cell, enemy.visualJitter);
        return { cell, at, steps };
      })
      .filter(({ at }) =>
        seen.every(
          (u) =>
            MathUtils.getDistance(at, u.pos) >= MARKSMAN.MIN_SEPARATION,
        ),
      );
    const withShot = clear.filter(({ at }) => {
      const range = MathUtils.getDistance(at, quarry);
      return (
        range >= MARKSMAN.MIN_SEPARATION &&
        range <= enemy.attackRange &&
        los.hasLineOfFire(at, quarry)
      );
    });

    const spots = withShot.length > 0 ? withShot : clear;
    if (spots.length === 0) return false;
    const fewest = Math.min(...spots.map((s) => s.steps));
    const closest = spots.filter((s) => s.steps === fewest);
    const { cell } = closest[prng.nextInt(0, closest.length - 1)];

    enemy.aim = undefined;
    if (!this.walk(params, cell)) return false;
    enemy.marksman = { ...mind, blockedSince: undefined, relocatingTo: cell };
    return true;
  }

  private walk(params: ThinkParams, cell: Vector2): boolean {
    const { enemy, pathfinder } = params;
    const path = pathfinder.findPath(
      MathUtils.toCellCoord(enemy.pos),
      cell,
      true,
    );
    if (!path || path.length === 0) return false;
    enemy.path = path;
    enemy.targetPos = MathUtils.getCellCenter(path[0], enemy.visualJitter);
    return true;
  }

  private holdStill(enemy: Enemy): void {
    enemy.path = [];
    enemy.targetPos = undefined;
  }
}
