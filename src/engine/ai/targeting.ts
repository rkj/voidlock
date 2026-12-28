import type { Unit } from "@src/shared/types";
import { UnitState } from "@src/shared/types";

/**
 * Whether an alien may go for a unit: one still on the mission, and not a VIP
 * waiting for the first soldier to reach it.
 */
export function isTargetable(unit: Unit): boolean {
  return (
    unit.hp > 0 &&
    unit.state !== UnitState.Extracted &&
    unit.state !== UnitState.Dead &&
    !unit.awaitingRescue
  );
}
