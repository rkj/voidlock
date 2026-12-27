import type { GameState, Objective, Unit } from "@src/shared/types";
import { MissionType, UnitState } from "@src/shared/types";

/** A soldier still on the mission; a VIP carries nothing and takes no jobs. */
export function isFieldSoldier(unit: Unit): boolean {
  return (
    unit.archetypeId !== "vip" &&
    unit.hp > 0 &&
    unit.state !== UnitState.Dead &&
    unit.state !== UnitState.Extracted
  );
}

export function isCarryingArtifact(unit: Unit, state: GameState): boolean {
  return (
    !!unit.carriedObjectiveId &&
    !!state.objectives?.some(
      (o) => o.id === unit.carriedObjectiveId && o.carryRequired,
    )
  );
}

/**
 * The carrier a Search & Recover squad keeps to on the way out: the slowest
 * one, so nobody is left walking alone.
 */
export function findAnchor(state: GameState): Unit | undefined {
  if (state.missionType !== MissionType.ExtractArtifacts) return undefined;
  let anchor: Unit | undefined;
  for (const unit of state.units) {
    if (!isFieldSoldier(unit) || !isCarryingArtifact(unit, state)) continue;
    if (!anchor || unit.stats.speed < anchor.stats.speed) anchor = unit;
  }
  return anchor;
}

/**
 * Whether a soldier may go for this objective on their own: the Heavy leaves
 * an artifact to any lighter soldier with free hands.
 */
export function mayFetch(
  unit: Unit,
  objective: Objective | undefined,
  state: GameState,
): boolean {
  if (!objective?.carryRequired || unit.archetypeId !== "heavy") return true;
  return !state.units.some(
    (u) =>
      u.archetypeId !== "heavy" &&
      isFieldSoldier(u) &&
      u.aiEnabled !== false &&
      !u.carriedObjectiveId,
  );
}

/**
 * A soldier to send for a data disk only when nobody better is free: one with
 * an artifact in hand, or the slowest of a squad that has faster members.
 */
export function isBurdenedOrSlowest(unit: Unit, state: GameState): boolean {
  if (unit.carriedObjectiveId) return true;
  const speeds = state.units.filter(isFieldSoldier).map((u) => u.stats.speed);
  return (
    unit.stats.speed <= Math.min(...speeds) &&
    unit.stats.speed < Math.max(...speeds)
  );
}
