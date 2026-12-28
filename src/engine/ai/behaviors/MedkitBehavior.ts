import type { AIPlan, GameState, Unit } from "@src/shared/types";
import { CommandType, MissionType, UnitState } from "@src/shared/types";
import type { AIContext } from "@src/engine/interfaces/AIContext";
import { AI } from "@src/engine/config/GameConstants";
import { isCellVisible } from "@src/shared/VisibilityUtils";
import { MathUtils } from "@src/shared/utils/MathUtils";
import { asItemId } from "@src/shared/types/ids";
import { isBadlyWounded, isFieldSoldier } from "@src/engine/ai/woundedDuty";
import type { Behavior, BehaviorEvalParams, BehaviorResult } from "./Behavior";

/**
 * Whether the soldier's time is their own: acting on their own, or holding
 * where they were put. Healing moves nobody, so a hold allows it.
 */
function isFreeToHeal(unit: Unit): boolean {
  if (unit.commandQueue.length > 0) return false;
  const command = unit.activeCommand;
  if (command?.label === "Extracting") return false;
  return unit.aiEnabled !== false || !command;
}

function isAlienAtArmsLength(unit: Unit, state: GameState): boolean {
  return state.enemies.some((enemy) => {
    if (enemy.hp <= 0) return false;
    const cell = MathUtils.toCellCoord(enemy.pos);
    return (
      isCellVisible(state, cell.x, cell.y) &&
      MathUtils.getDistance(unit.pos, enemy.pos) <= AI.BACK_OFF_AGAIN_RADIUS
    );
  });
}

/**
 * A badly wounded soldier uses one of the squad's medkits on themselves, once
 * any retreat is over and no alien is on them (voidlock-sjzl8).
 */
export class MedkitBehavior implements Behavior<AIContext> {
  public readonly name = "Medkit";
  public readonly priority = 0.5;

  public ownsPlan(_plan: AIPlan): boolean {
    return false;
  }

  public evaluate({
    unit,
    state,
    context,
    director,
  }: BehaviorEvalParams<AIContext>): BehaviorResult {
    const skip = { unit, handled: false };
    const medkits = context.freeMedkits;
    if (
      !medkits ||
      medkits.count <= 0 ||
      !context.agentControlEnabled ||
      !isFieldSoldier(unit) ||
      !isBadlyWounded(unit) ||
      !isFreeToHeal(unit) ||
      // The tutorial teaches the medkit to the player
      state.missionType === MissionType.Prologue ||
      isAlienAtArmsLength(unit, state)
    ) {
      return skip;
    }

    const healing = context.executeCommand({
      unit: {
        ...unit,
        activePlan: undefined,
        explorationTarget: undefined,
        path: undefined,
        targetPos: undefined,
        state: UnitState.Idle,
      },
      cmd: {
        type: CommandType.USE_ITEM,
        unitIds: [unit.id],
        itemId: asItemId("medkit"),
      },
      state,
      isManual: false,
      director,
    });
    medkits.count -= 1;
    return { unit: healing, handled: true };
  }
}
