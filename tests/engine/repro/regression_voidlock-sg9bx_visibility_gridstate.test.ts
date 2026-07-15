import { describe, it, expect } from "vitest";
import {
  VISIBLE_BIT,
  DISCOVERED_BIT,
  isCellVisible,
  isCellDiscovered,
  markCellVisible,
  markCellDiscovered,
  getVisibleCellKeys,
  getDiscoveredCellKeys,
  countDiscoveredCells,
  rehydrateGridState,
} from "@src/shared/VisibilityUtils";
import { CoreEngine } from "@src/engine/CoreEngine";
import type { GameState, MapDefinition } from "@src/shared/types";
import { CellType } from "@src/shared/types";

function makeState(width: number, height: number): GameState {
  const state: Partial<GameState> = {
    map: { width, height, cells: [] } as unknown as MapDefinition,
    gridState: new Uint8Array(width * height),
  };
  return state as GameState;
}

describe("regression voidlock-sg9bx: gridState is the single visibility encoding", () => {
  it("mark/read helpers operate on gridState bits", () => {
    const state = makeState(4, 3);

    markCellDiscovered(state, 1, 2);
    expect(isCellDiscovered(state, 1, 2)).toBe(true);
    expect(isCellVisible(state, 1, 2)).toBe(false);
    expect(state.gridState[2 * 4 + 1]).toBe(DISCOVERED_BIT);

    markCellVisible(state, 3, 0);
    expect(isCellVisible(state, 3, 0)).toBe(true);
    // Visible implies discovered.
    expect(isCellDiscovered(state, 3, 0)).toBe(true);
    expect(state.gridState[3]).toBe(VISIBLE_BIT | DISCOVERED_BIT);

    // Out-of-bounds writes are ignored, reads are false.
    markCellVisible(state, -1, 0);
    markCellVisible(state, 4, 0);
    expect(isCellVisible(state, -1, 0)).toBe(false);
    expect(isCellVisible(state, 4, 0)).toBe(false);

    expect(getVisibleCellKeys(state)).toEqual(["3,0"]);
    expect(getDiscoveredCellKeys(state).sort()).toEqual(["1,2", "3,0"]);
    expect(countDiscoveredCells(state)).toBe(2);
  });

  describe("rehydrateGridState migration shim", () => {
    it("rebuilds from legacy visibleCells/discoveredCells string arrays", () => {
      const grid = rehydrateGridState(
        { visibleCells: ["1,0"], discoveredCells: ["1,0", "2,1"] },
        3,
        2,
      );
      expect(grid[0 * 3 + 1]).toBe(VISIBLE_BIT | DISCOVERED_BIT);
      expect(grid[1 * 3 + 2]).toBe(DISCOVERED_BIT);
      expect(grid[0]).toBe(0);
    });

    it("rebuilds from a JSON round-tripped Uint8Array (plain object)", () => {
      const original = new Uint8Array([3, 0, 2, 0, 0, 1]);
      const roundTripped: unknown = JSON.parse(JSON.stringify(original));
      const grid = rehydrateGridState(
        { gridState: roundTripped as Record<string, number> },
        3,
        2,
      );
      expect(Array.from(grid)).toEqual([3, 0, 2, 0, 0, 1]);
    });

    it("copies a real Uint8Array without sharing the buffer", () => {
      const original = new Uint8Array([1, 2, 3, 0]);
      const grid = rehydrateGridState({ gridState: original }, 2, 2);
      expect(Array.from(grid)).toEqual([1, 2, 3, 0]);
      grid[0] = 9;
      expect(original[0]).toBe(1);
    });
  });

  it("engine populates gridState and snapshots carry it (no string arrays)", () => {
    const cells = [];
    for (let y = 0; y < 6; y++) {
      for (let x = 0; x < 6; x++) {
        cells.push({ x, y, type: CellType.Floor });
      }
    }
    const map: MapDefinition = {
      width: 6,
      height: 6,
      cells,
      spawnPoints: [],
      extraction: undefined,
      objectives: [],
      squadSpawn: { x: 2, y: 2 },
    };

    const engine = new CoreEngine({
      map,
      seed: 42,
      squadConfig: { soldiers: [{ archetypeId: "assault" }], inventory: {} },
      agentControlEnabled: false,
      debugOverlayEnabled: false,
    });
    engine.update(100);

    const state = engine.getState();
    expect(state.gridState).toBeInstanceOf(Uint8Array);
    expect(state.gridState.length).toBe(36);
    // A unit is on the map: something must be visible.
    expect(getVisibleCellKeys(state).length).toBeGreaterThan(0);
    // The removed string encodings must not resurface on the wire.
    const raw = state as unknown as Record<string, unknown>;
    expect(raw.visibleCells).toBeUndefined();
    expect(raw.discoveredCells).toBeUndefined();
    expect(raw.visibleCellsSet).toBeUndefined();
    expect(raw.discoveredCellsSet).toBeUndefined();
  });
});
