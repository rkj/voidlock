import { UnitState } from "@src/shared/types";
import type { BehaviorContext } from "@src/engine/interfaces/AIContext";
import type { Behavior, BehaviorEvalParams, BehaviorResult } from "./Behavior";
import type { LineOfSight } from "@src/engine/LineOfSight";
import type { VipAI } from "@src/engine/ai/VipAI";
import { MathUtils } from "@src/shared/utils/MathUtils";
import { AI } from "@src/engine/config/GameConstants";
import type { AIPlan } from "@src/shared/types";

export class VipBehavior implements Behavior<BehaviorContext> {
  public readonly name = "Vip";
  public readonly priority = -1;

  constructor(
    private vipAi: VipAI,
    private los: LineOfSight,
  ) {}

  public ownsPlan(_plan: AIPlan): boolean {
    return false;
  }

  public evaluate({
    unit,
    state,
    context,
    director,
  }: BehaviorEvalParams<BehaviorContext>): BehaviorResult {
    let currentUnit = { ...unit };
    if (currentUnit.archetypeId !== "vip")
      return { unit: currentUnit, handled: false };

    if (!currentUnit.aiEnabled) {
      const rescueSoldier = state.units.find((u) => {
        if (
          u.id === currentUnit.id ||
          u.archetypeId === "vip" ||
          u.hp <= 0 ||
          u.state === UnitState.Extracted
        )
          return false;
        const dist = MathUtils.getDistance(currentUnit.pos, u.pos);
        if (dist <= 1.5) return true;
        if (dist > AI.VIP_RESCUE_LOS_RANGE) return false;
        return this.los.hasLineOfSight(u.pos, currentUnit.pos);
      });
      if (rescueSoldier) {
        currentUnit = {
          ...currentUnit,
          aiEnabled: true,
          awaitingRescue: false,
        };
      }
    }

    if (
      currentUnit.aiEnabled &&
      currentUnit.state === UnitState.Idle &&
      currentUnit.commandQueue.length === 0
    ) {
      const vipCommand = this.vipAi.think(currentUnit, state);
      if (vipCommand) {
        currentUnit = context.executeCommand({
          unit: currentUnit,
          cmd: vipCommand,
          state,
          isManual: false,
          director,
        });

        if (currentUnit.state === UnitState.Moving && vipCommand.label) {
          currentUnit.activePlan = {
            behavior: vipCommand.label,
            goal: currentUnit.targetPos || currentUnit.pos,
            committedUntil: state.t + 1000,
            priority: 1, // VIP plans are high priority
          };
        }

        return { unit: currentUnit, handled: true };
      }
    }

    return { unit: currentUnit, handled: !currentUnit.aiEnabled }; // If not rescued, we consider it "handled" (no other logic should run)
  }
}
