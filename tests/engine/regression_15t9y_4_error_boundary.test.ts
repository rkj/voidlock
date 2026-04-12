import { describe, it, expect, beforeEach, vi } from "vitest";
import { CoreEngine } from "@src/engine/CoreEngine";
import { MissionManager } from "@src/engine/managers/MissionManager";
import {
  MapDefinition,
  CellType,
  SquadConfig,
} from "@src/shared/types";

describe("CoreEngine Error Boundary Regression", () => {
  const mockMap: MapDefinition = {
    width: 3,
    height: 3,
    cells: [
      { x: 0, y: 0, type: CellType.Floor },
      { x: 1, y: 0, type: CellType.Floor },
      { x: 2, y: 0, type: CellType.Floor },
      { x: 0, y: 1, type: CellType.Floor },
      { x: 1, y: 1, type: CellType.Floor },
      { x: 2, y: 1, type: CellType.Floor },
      { x: 0, y: 2, type: CellType.Floor },
      { x: 1, y: 2, type: CellType.Floor },
      { x: 2, y: 2, type: CellType.Floor },
    ],
    spawnPoints: [],
    extraction: { x: 0, y: 2 },
    objectives: [],
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should catch error in simulationStep and set status to 'Error'", () => {
    const defaultSquad: SquadConfig = {
      soldiers: [{ archetypeId: "assault" }],
      inventory: {},
    };
    const engine = new CoreEngine({
      map: mockMap,
      seed: 123,
      squadConfig: defaultSquad,
      agentControlEnabled: false,
    });

    // Spy on MissionManager.updateObjectives to throw an error
    vi.spyOn(MissionManager.prototype, "updateObjectives").mockImplementation(() => {
      throw new Error("Simulated Engine Crash");
    });

    // This should NOT throw now
    expect(() => engine.update(16)).not.toThrow();

    // The state status should be "Error"
    const state = engine.getState();
    expect(state.status).toBe("Error");
  });
});
