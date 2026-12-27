import type { Unit } from "@src/shared/types";
import { UnitState } from "@src/shared/types";

/**
 * Dead and extracted units take no orders: an order would set them back to an
 * active state (voidlock-dead-unit-orders-1pymp).
 */
export function isOnMission(unit: Unit): boolean {
  return unit.state !== UnitState.Dead && unit.state !== UnitState.Extracted;
}
