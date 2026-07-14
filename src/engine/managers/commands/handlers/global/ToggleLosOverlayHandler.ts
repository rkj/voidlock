import type {
  GameState,
  ToggleLosOverlayCommand} from "@src/shared/types";
import {
  CommandType
} from "@src/shared/types";
import type { IGlobalCommandHandler } from "@src/engine/managers/commands/IGlobalCommandHandler";

export class ToggleLosOverlayHandler implements IGlobalCommandHandler<ToggleLosOverlayCommand> {
  public readonly type = CommandType.TOGGLE_LOS_OVERLAY;

  public handle(state: GameState, toggleCmd: ToggleLosOverlayCommand): void {
    state.settings = { ...state.settings, losOverlayEnabled: toggleCmd.enabled };
  }
}
