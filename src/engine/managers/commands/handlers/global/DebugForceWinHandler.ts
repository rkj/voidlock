import type {
  GameState,
  DebugForceWinCommand} from "@src/shared/types";
import {
  CommandType,
} from "@src/shared/types";
import type { IGlobalCommandHandler } from "@src/engine/managers/commands/IGlobalCommandHandler";

export class DebugForceWinHandler implements IGlobalCommandHandler<DebugForceWinCommand> {
  public readonly type = CommandType.DEBUG_FORCE_WIN;

  public handle(state: GameState, _cmd: DebugForceWinCommand): void {
    state.objectives = state.objectives.map((o) => ({
      ...o,
      state: "Completed" as const,
    }));
    state.status = "Won";
  }
}
