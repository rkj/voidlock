import type { GameState, Command } from "@src/shared/types";

export interface IGlobalCommandHandler<T extends Command = Command> {
  type: T["type"];
  handle(state: GameState, cmd: T): void;
}
