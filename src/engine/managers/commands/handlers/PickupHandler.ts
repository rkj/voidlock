import { cellCenter } from "@src/shared/types/geometry";
import type {
  Unit} from "@src/shared/types";
import {
  CommandType,
  UnitState
} from "@src/shared/types";
import type { IUnitCommandHandler, CommandExecParams } from "@src/engine/managers/commands/IUnitCommandHandler";
import { canCollect } from "@src/engine/ai/behaviors/BehaviorUtils";
import { MathUtils } from "@src/shared/utils/MathUtils";

export class PickupHandler implements IUnitCommandHandler {
  public type = CommandType.PICKUP;

  public execute({ unit, cmd, state, isManual, registry, director }: CommandExecParams): Unit {
    if (cmd.type !== CommandType.PICKUP) {
      throw new Error("PickupHandler: Invalid command type");
    }
    const pickupCmd = cmd;
    let currentUnit = { ...unit };

    if (
      currentUnit.state !== UnitState.Extracted &&
      currentUnit.state !== UnitState.Dead
    ) {
      const loot = state.loot?.find((l) => l.id === pickupCmd.lootId);
      const targetCell = state.objectives?.find(
        (o) => o.id === pickupCmd.lootId,
      )?.targetCell;
      const target = loot?.pos ?? targetCell;

      // Gone, already carried or not collectable: the order is over
      if (!target || !canCollect(currentUnit, pickupCmd.lootId, state)) {
        currentUnit.activeCommand = undefined;
        return currentUnit;
      }

      currentUnit = registry.execute({
        unit: currentUnit,
        cmd: {
          type: CommandType.MOVE_TO,
          unitIds: [currentUnit.id],
          target: cellCenter(target),
          label: pickupCmd.label || (loot ? "Picking up" : "Recovering"),
        },
        state,
        isManual,
        director,
      });
      // MOVE_TO drops an unreachable order; keep this one only if the unit is
      // on its way or already there (voidlock-irq89).
      if (
        currentUnit.state === UnitState.Moving ||
        MathUtils.sameCellPosition(currentUnit.pos, target)
      ) {
        currentUnit.activeCommand = pickupCmd;
      }
    }

    return currentUnit;
  }
}
