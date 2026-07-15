import { asItemId } from "@src/shared/types/ids";
import { describe, it, expect } from "vitest";
import { CoreEngine } from "@src/engine/CoreEngine";
import {
  CommandType,
  CellType,
  MapDefinition,
  UseItemCommand,
  BoundaryType,
} from "@src/shared/types";
import { isCellDiscovered } from "@src/shared/VisibilityUtils";

describe("Scanner Targeting Regression (voidlock-3dpu)", () => {
  it("should reveal FOW centered on target unit when targetUnitId is provided", () => {
    const mockMap: MapDefinition = {
      width: 3,
      height: 1,
      cells: [
        { x: 0, y: 0, type: CellType.Floor },
        { x: 1, y: 0, type: CellType.Floor },
        { x: 2, y: 0, type: CellType.Floor },
      ],
      squadSpawn: { x: 0, y: 0 },
      boundaries: [{ x1: 0, y1: 0, x2: 1, y2: 0, type: BoundaryType.Wall }],
    };

    const engine = new CoreEngine({
      map: mockMap,
      seed: 1,
      squadConfig: {
        soldiers: [{ archetypeId: "assault" }],
        inventory: { scanner: 1 },
      },
      agentControlEnabled: false,
      debugOverlayEnabled: false
    });

    // Run update to trigger initial visibility
    engine.update(16);

    const state = engine.getState();
    const soldier = state.units[0];
    expect(soldier).toBeDefined();

    // Initially, soldier at 0,0 should see 0,0 but not 1,0 because of the wall
    // Wait, if nothing is discovered, then something is wrong with LOS or VisibilityManager
    expect(isCellDiscovered(state, 0, 0)).toBe(true);
    expect(isCellDiscovered(state, 1, 0)).toBe(false);

    const cmd: UseItemCommand = {
      type: CommandType.USE_ITEM,
      unitIds: [], // Global command
      itemId: asItemId("scanner"),
      targetUnitId: soldier.id,
    };

    engine.applyCommand(cmd);

    const newState = engine.getState();
    expect(newState.squadInventory["scanner"]).toBe(0);
    expect(isCellDiscovered(newState, 1, 0)).toBe(true);
  });
});
