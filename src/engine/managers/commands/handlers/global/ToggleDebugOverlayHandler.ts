import type {
  GameState,
  ToggleDebugOverlayCommand} from "@src/shared/types";
import {
  CommandType
} from "@src/shared/types";
import type { IGlobalCommandHandler } from "@src/engine/managers/commands/IGlobalCommandHandler";

export class ToggleDebugOverlayHandler implements IGlobalCommandHandler<ToggleDebugOverlayCommand> {
  public readonly type = CommandType.TOGGLE_DEBUG_OVERLAY;

  public handle(state: GameState, toggleCmd: ToggleDebugOverlayCommand): void {
    state.settings = {
      ...state.settings,
      debugOverlayEnabled: toggleCmd.enabled,
    };
  }
}
