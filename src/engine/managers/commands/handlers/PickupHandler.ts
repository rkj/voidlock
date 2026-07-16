import { cellCenter } from "@src/shared/types/geometry";
import type {
  Unit} from "@src/shared/types";
import {
  CommandType,
  UnitState
} from "@src/shared/types";
import type { IUnitCommandHandler, CommandExecParams } from "@src/engine/managers/commands/IUnitCommandHandler";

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
      const objective = state.objectives?.find((o) => o.id === pickupCmd.lootId);
      if (loot) {
        currentUnit = registry.execute({
          unit: currentUnit,
          cmd: {
            type: CommandType.MOVE_TO,
            unitIds: [currentUnit.id],
            target: cellCenter(loot.pos),
            label: pickupCmd.label || "Picking up",
          },
          state,
          isManual,
          director,
        });
        currentUnit.activeCommand = pickupCmd;
      } else if (objective?.targetCell) {
        currentUnit = registry.execute({
          unit: currentUnit,
          cmd: {
            type: CommandType.MOVE_TO,
            unitIds: [currentUnit.id],
            target: cellCenter(objective.targetCell),
            label: pickupCmd.label || "Recovering",
          },
          state,
          isManual,
          director,
        });
        currentUnit.activeCommand = pickupCmd;
      }
    }

    return currentUnit;
  }
}
