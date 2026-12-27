import type { AIPlan, Unit, Vector2 } from "@src/shared/types";
import type { BehaviorContext } from "@src/engine/interfaces/AIContext";
import type { GameGrid } from "@src/engine/GameGrid";
import { MathUtils } from "@src/shared/utils/MathUtils";
import { cellKey, walkDistances } from "@src/engine/ai/walkDistances";
import { findAnchor } from "@src/engine/ai/carryDuty";
import { fallBackTo } from "@src/engine/ai/woundedDuty";
import { AI } from "@src/engine/config/GameConstants";
import type { Behavior, BehaviorEvalParams, BehaviorResult } from "./Behavior";
import { headForExtraction, holdWithGroup, walkTo } from "./squadMoves";

type Params = BehaviorEvalParams<BehaviorContext>;

/**
 * A badly wounded soldier does not go on alone: they fall back to the nearest
 * squadmate and stay beside them, and leave the mission if none is left.
 */
export class WoundedBehavior implements Behavior<BehaviorContext> {
  public readonly name = "Wounded";
  public readonly priority = 1.7;

  constructor(private gameGrid: GameGrid) {}

  public ownsPlan(_plan: AIPlan): boolean {
    return false;
  }

  public evaluate(params: Params): BehaviorResult {
    const { unit, state, context } = params;
    const skip = { unit, handled: false };
    if (unit.commandQueue.length > 0 || !context.agentControlEnabled) {
      return skip;
    }
    const group = fallBackTo(unit, state);
    // The squad's escort keeps to a carrier, so the carrier does not turn back
    if (!group || findAnchor(state)?.id === unit.id) return skip;
    if (group.length === 0) {
      return state.map.extraction ? headForExtraction(params) : skip;
    }

    const fromUnit = this.stepsFrom(params, unit.pos);
    const mate = group.reduce((best: Unit, u) =>
      fromUnit(u.pos) < fromUnit(best.pos) ? u : best,
    );
    if (fromUnit(mate.pos) > AI.ESCORT_FOLLOW_DISTANCE) {
      return walkTo(params, MathUtils.toCellCoord(mate.pos), "Falling Back");
    }

    if (!unit.targetPos) return { unit, handled: true };
    const fromMate = this.stepsFrom(params, mate.pos);
    const near = (pos: Vector2) => fromMate(pos) <= AI.ESCORT_FOLLOW_DISTANCE;
    return { unit: holdWithGroup(unit, near), handled: true };
  }

  /** Walking distance in cells from one position to another. */
  private stepsFrom(
    { state, doors }: Params,
    from: Vector2,
  ): (to: Vector2) => number {
    const distances = walkDistances({
      grid: this.gameGrid,
      start: MathUtils.toCellCoord(from),
      doors,
      maxSteps: state.map.width * state.map.height,
    });
    return (to) =>
      distances.get(cellKey(MathUtils.toCellCoord(to))) ?? Infinity;
  }
}
