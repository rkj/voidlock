import type { DeathCause, Unit } from "@src/shared/types";

/**
 * Notes what took a soldier's last health, and when. Call after every blow to
 * a unit; the first cause stands.
 */
export function noteKill(unit: Unit, cause: DeathCause, t: number): void {
  if (unit.hp > 0 || unit.killedBy) return;
  unit.killedBy = cause;
  unit.diedAt = t;
}
