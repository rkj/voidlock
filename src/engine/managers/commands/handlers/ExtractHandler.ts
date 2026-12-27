import { cellCenter } from "@src/shared/types/geometry";
import type { Unit } from "@src/shared/types";
import {
  CommandType,
  UnitState,
} from "@src/shared/types";
import type { IUnitCommandHandler, CommandExecParams } from "@src/engine/managers/commands/IUnitCommandHandler";
import { MathUtils } from "@src/shared/utils/MathUtils";

export class ExtractHandler implements IUnitCommandHandler {
  public type = CommandType.EXTRACT;

  public execute({ unit, cmd, state, isManual, registry, director }: CommandExecParams): Unit {
    let currentUnit = { ...unit };

    if (
      currentUnit.state !== UnitState.Extracted &&
      currentUnit.state !== UnitState.Dead
    ) {
      if (state.map.extraction) {
        currentUnit = registry.execute({
          unit: currentUnit,
          cmd: {
            type: CommandType.MOVE_TO,
            unitIds: [currentUnit.id],
            target: cellCenter(state.map.extraction),
            label: "Extracting",
          },
          state,
          isManual,
          director,
        });
        // MOVE_TO drops an unreachable order; keep this one only if the unit
        // is on its way or already there (voidlock-irq89).
        if (
          currentUnit.state === UnitState.Moving ||
          MathUtils.sameCellPosition(currentUnit.pos, state.map.extraction)
        ) {
          currentUnit.activeCommand = cmd;
        }
      }
    }

    return currentUnit;
  }
}
