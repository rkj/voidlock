import type {
  GameState,
  DebugForceLoseCommand} from "@src/shared/types";
import {
  CommandType,
} from "@src/shared/types";
import type { IGlobalCommandHandler } from "@src/engine/managers/commands/IGlobalCommandHandler";

export class DebugForceLoseHandler implements IGlobalCommandHandler<DebugForceLoseCommand> {
  public readonly type = CommandType.DEBUG_FORCE_LOSE;

  public handle(state: GameState, _cmd: DebugForceLoseCommand): void {
    state.status = "Lost";
  }
}
