import { CommandType, MissionType } from "@src/shared/types";
import type { Command, Enemy, GameState } from "@src/shared/types";

/**
 * The tutorial's Ignore lesson needs an alien to hold fire on, so the alien
 * cannot die before the player has ordered Ignore and then Engage
 * (voidlock-rfg9e). Until then its health stops at 1.
 */
export function healthAfterHit(
  target: { hp: number; awaitsOrder?: Enemy["awaitsOrder"] },
  damage: number,
): number {
  return Math.max(target.awaitsOrder ? 1 : 0, target.hp - damage);
}

/** Call with every order the engine takes, live or replayed. */
export function noteTutorialOrder(state: GameState, cmd: Command): void {
  if (state.missionType !== MissionType.Prologue) return;
  if (cmd.type !== CommandType.SET_ENGAGEMENT) return;
  for (const enemy of state.enemies) {
    if (enemy.awaitsOrder === "IGNORE" && cmd.mode === "IGNORE") {
      enemy.awaitsOrder = "ENGAGE";
    } else if (enemy.awaitsOrder === "ENGAGE" && cmd.mode === "ENGAGE") {
      delete enemy.awaitsOrder;
    }
  }
}
