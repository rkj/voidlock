import type { GameState } from "@src/shared/types";
import { MathUtils } from "./MathUtils";

export class VisibilityUtils {
  public static markCellDiscovered(state: GameState, x: number, y: number): void {
    if (x < 0 || x >= state.map.width || y < 0 || y >= state.map.height) {
      return;
    }
    const key = MathUtils.cellKey({ x, y });

    // Check if cell is already discovered
    const alreadyDiscovered = state.discoveredCellsSet
      ? state.discoveredCellsSet.has(key)
      : state.discoveredCells.includes(key);

    if (!alreadyDiscovered) {
      state.discoveredCells.push(key);
      if (state.discoveredCellsSet) {
        state.discoveredCellsSet.add(key);
      }
      if (state.gridState) {
        state.gridState[y * state.map.width + x] |= 2;
      }
    }
  }
}
