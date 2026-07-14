import type { GameState, StartMissionCommand } from "@src/shared/types";
import { CommandType } from "@src/shared/types";
import type { IGlobalCommandHandler } from "@src/engine/managers/commands/IGlobalCommandHandler";

export class StartMissionHandler implements IGlobalCommandHandler<StartMissionCommand> {
  public readonly type = CommandType.START_MISSION;

  constructor() {}

  public handle(state: GameState, _cmd: StartMissionCommand): void {
    state.status = "Playing";
    // Ensure all units are marked as deployed
    state.units = state.units.map((u) => ({ ...u, isDeployed: true }));
  }
}
