import type { GameState, Unit } from "@src/shared/types";
import { MissionType, UnitState } from "@src/shared/types";
import { AI } from "@src/engine/config/GameConstants";

/** A soldier still on the mission; a VIP carries nothing and takes no jobs. */
export function isFieldSoldier(unit: Unit): boolean {
  return (
    unit.archetypeId !== "vip" &&
    unit.hp > 0 &&
    unit.state !== UnitState.Dead &&
    unit.state !== UnitState.Extracted
  );
}

export function isBadlyWounded(unit: Unit): boolean {
  return unit.hp < unit.maxHp * AI.LOW_HP_THRESHOLD;
}

const health = (unit: Unit) => unit.hp / unit.maxHp;

/**
 * Whom a badly wounded soldier acting on their own keeps to: the squadmates
 * who are still fit or, when nobody is, the least hurt one, who carries on for
 * the rest. Undefined for a soldier who does not fall back; empty when there
 * is no squadmate left, so they leave.
 */
export function fallBackTo(unit: Unit, state: GameState): Unit[] | undefined {
  if (
    !isFieldSoldier(unit) ||
    !isBadlyWounded(unit) ||
    unit.aiEnabled === false ||
    // The tutorial is one soldier following a script
    state.missionType === MissionType.Prologue
  ) {
    return undefined;
  }
  const squad = state.units.filter(isFieldSoldier);
  const others = squad.filter((u) => u.id !== unit.id);
  const fit = others.filter((u) => !isBadlyWounded(u));
  if (fit.length > 0 || others.length === 0) return fit;
  const leader = squad.reduce((best, u) =>
    health(u) > health(best) ? u : best,
  );
  return leader.id === unit.id ? undefined : [leader];
}
