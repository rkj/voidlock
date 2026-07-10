import type { Command, GameState } from "@src/shared/types";
import type { IGlobalCommandHandler } from "./IGlobalCommandHandler";

function isCommandType<T extends Command>(cmd: Command, type: T["type"]): cmd is T {
  return cmd.type === type;
}

export class GlobalCommandRegistry {
  private handlers: Map<Command["type"], (state: GameState, cmd: Command) => void> = new Map();

  public register<T extends Command>(handler: IGlobalCommandHandler<T>): void {
    this.handlers.set(handler.type, (state: GameState, cmd: Command) => {
      if (isCommandType<T>(cmd, handler.type)) {
        handler.handle(state, cmd);
      }
    });
  }

  public handle(state: GameState, cmd: Command): boolean {
    const handler = this.handlers.get(cmd.type);
    if (handler) {
      handler(state, cmd);
      return true;
    }
    return false;
  }
}
