import { asItemId } from "@src/shared/types/ids";
import { describe, it, expect } from "vitest";
import { CoreEngine } from "@src/engine/CoreEngine";
import {
  CommandType,
  CellType,
  MapDefinition,
  UseItemCommand,
} from "@src/shared/types";
import { isCellDiscovered } from "@src/shared/VisibilityUtils";
import { asWorldPos } from "@src/shared/types/geometry";

describe("Scanner Item Regression", () => {
  const mockMap: MapDefinition = {
    width: 20,
    height: 20,
    cells: [],
    squadSpawn: { x: 1, y: 1 },
    walls: Array.from({ length: 20 }, (_, i) => ({
      p1: { x: 5, y: i },
      p2: { x: 5, y: i + 1 },
    })),
  };
  for (let y = 0; y < 20; y++) {
    for (let x = 0; x < 20; x++) {
      mockMap.cells.push({ x, y, type: CellType.Floor });
    }
  }

  it("should reveal FOW in a radius when scanner is used", () => {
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

    const target = asWorldPos({ x: 10, y: 10 });
    const units = engine.getState().units;
    const cmd: UseItemCommand = {
      type: CommandType.USE_ITEM,
      unitIds: [units[0].id],
      itemId: asItemId("scanner"),
      target,
    };

    expect(isCellDiscovered(engine.getState(), target.x, target.y)).toBe(false);

    engine.applyCommand(cmd);

    const state = engine.getState();
    expect(state.squadInventory["scanner"]).toBe(0);
    expect(isCellDiscovered(state, target.x, target.y)).toBe(true);
    // Check some points in radius
    expect(isCellDiscovered(state, target.x + 3, target.y)).toBe(true);
    expect(isCellDiscovered(state, target.x + 6, target.y)).toBe(false);
  });
});
