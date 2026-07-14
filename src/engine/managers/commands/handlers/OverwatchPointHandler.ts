import type {
  Unit} from "@src/shared/types";
import {
  CommandType,
  UnitState,
  AIProfile
} from "@src/shared/types";
import type { IUnitCommandHandler, CommandExecParams } from "@src/engine/managers/commands/IUnitCommandHandler";

export class OverwatchPointHandler implements IUnitCommandHandler {
  public type = CommandType.OVERWATCH_POINT;

  public execute({ unit, cmd, state, isManual, registry, director }: CommandExecParams): Unit {
    if (cmd.type !== CommandType.OVERWATCH_POINT) {
      throw new Error("OverwatchPointHandler: Invalid command type");
    }
    const overwatchCmd = cmd;
    let currentUnit = { ...unit };

    if (
      currentUnit.state !== UnitState.Extracted &&
      currentUnit.state !== UnitState.Dead
    ) {
      currentUnit.aiEnabled = false;
      currentUnit.aiProfile = AIProfile.STAND_GROUND;
      currentUnit = registry.execute({
        unit: currentUnit,
        cmd: {
          type: CommandType.MOVE_TO,
          unitIds: [currentUnit.id],
          target: overwatchCmd.target,
          label: "Overwatching",
        },
        state,
        isManual,
        director,
      });
      currentUnit.activeCommand = overwatchCmd;
    }

    return currentUnit;
  }
}
