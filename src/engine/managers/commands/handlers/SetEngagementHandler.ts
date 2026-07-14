import type {
  Unit} from "@src/shared/types";
import {
  CommandType
} from "@src/shared/types";
import type { IUnitCommandHandler, CommandExecParams } from "@src/engine/managers/commands/IUnitCommandHandler";

export class SetEngagementHandler implements IUnitCommandHandler {
  public type = CommandType.SET_ENGAGEMENT;

  public execute({ unit, cmd }: CommandExecParams): Unit {
    if (cmd.type !== CommandType.SET_ENGAGEMENT) {
      throw new Error("SetEngagementHandler: Invalid command type");
    }
    const engagementCmd = cmd;
    const currentUnit = { ...unit };

    currentUnit.engagementPolicy = engagementCmd.mode;
    currentUnit.engagementPolicySource = "Manual";
    currentUnit.activeCommand = undefined;

    return currentUnit;
  }
}
