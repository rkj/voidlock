import type { GameState, Command } from "@src/shared/types";

export interface Bot {
  act(state: GameState): Command | null;
}
