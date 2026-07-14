import type {
  GameState,
  UndeployUnitCommand} from "@src/shared/types";
import {
  CommandType
} from "@src/shared/types";
import type { IGlobalCommandHandler } from "@src/engine/managers/commands/IGlobalCommandHandler";

export class UndeployUnitHandler implements IGlobalCommandHandler<UndeployUnitCommand> {
  public readonly type = CommandType.UNDEPLOY_UNIT;

  public handle(state: GameState, undeployCmd: UndeployUnitCommand): void {
    state.units = state.units.map((u) => {
      if (u.id === undeployCmd.unitId) {
        return { ...u, isDeployed: false };
      }
      return u;
    });
  }
}
