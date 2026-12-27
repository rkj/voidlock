import { cellCenter } from "@src/shared/types/geometry";
import type { Unit, Vector2 } from "@src/shared/types";
import { CommandType, UnitState } from "@src/shared/types";
import type { BehaviorContext } from "@src/engine/interfaces/AIContext";
import { MathUtils } from "@src/shared/utils/MathUtils";
import type { BehaviorEvalParams, BehaviorResult } from "./Behavior";

type Params = BehaviorEvalParams<BehaviorContext>;

/** Orders a soldier to extraction, once. */
export function headForExtraction({
  unit,
  state,
  context,
  director,
}: Params): BehaviorResult {
  if (unit.activeCommand?.type === CommandType.EXTRACT) {
    return { unit, handled: true };
  }
  const updated = context.executeCommand({
    unit: { ...unit, activePlan: undefined, explorationTarget: undefined },
    cmd: {
      type: CommandType.EXTRACT,
      unitIds: [unit.id],
      label: "Extracting",
    },
    state,
    isManual: false,
    director,
  });
  return { unit: updated, handled: !!updated.activeCommand };
}

/** Walks a soldier to a cell, without reissuing the order on every tick. */
export function walkTo(
  { unit, state, context, director }: Params,
  cell: Vector2,
  label: string,
): BehaviorResult {
  const cmd = unit.activeCommand;
  if (
    cmd?.type === CommandType.MOVE_TO &&
    cmd.label === label &&
    MathUtils.sameCellPosition(cmd.target, cell) &&
    unit.state !== UnitState.Idle
  ) {
    return { unit, handled: true };
  }
  const updated = context.executeCommand({
    unit: { ...unit, activePlan: undefined, explorationTarget: undefined },
    cmd: {
      type: CommandType.MOVE_TO,
      unitIds: [unit.id],
      target: cellCenter(cell),
      label,
    },
    state,
    isManual: false,
    director,
  });
  return { unit: updated, handled: true };
}

/** Stands still, unless already walking somewhere beside the group. */
export function holdWithGroup(
  unit: Unit,
  near: (pos: Vector2) => boolean,
): Unit {
  const walking =
    unit.state === UnitState.Moving || unit.state === UnitState.WaitingForDoor;
  if (!walking || (unit.targetPos && near(unit.targetPos))) return unit;
  return {
    ...unit,
    state: UnitState.Idle,
    path: undefined,
    targetPos: undefined,
    activeCommand: undefined,
    activePlan: undefined,
    explorationTarget: undefined,
  };
}
