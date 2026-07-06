import { describe, it, expect, beforeEach } from "vitest";
import { CoreEngine } from "@src/engine/CoreEngine";
import {
  MapDefinition,
  CellType,
  SquadConfig,
} from "@src/shared/types";

describe("Regression voidlock-jk2x4: CoreEngine getState commandLog delta optimization", () => {
  let engine: CoreEngine;
  const map: MapDefinition = {
    width: 5,
    height: 5,
    cells: Array(25)
      .fill(null)
      .map((_, i) => ({
        x: i % 5,
        y: Math.floor(i / 5),
        type: CellType.Floor,
      })),
    spawnPoints: [],
    extraction: { x: 4, y: 4 },
    objectives: [],
  };

  beforeEach(() => {
    const squadConfig: SquadConfig = {
      soldiers: [{ archetypeId: "assault" }],
      inventory: {},
    };
    engine = new CoreEngine({
      map,
      seed: 123,
      squadConfig,
      skipDeployment: true,
    });
  });

  it("should only return commandLog on STATE_UPDATE when length has changed", () => {
    // 1. First getState call (with pruneForObservation = true)
    // Initial commandLog contains 1 command (START_MISSION due to skipDeployment = true)
    const state1 = engine.getState(true);
    expect(state1.commandLog).toBeDefined();
    expect(state1.commandLog?.length).toBe(1);

    // 2. Second call with no command changes should omit commandLog
    const state2 = engine.getState(true);
    expect(state2.commandLog).toBeUndefined();

    // 3. Manually push a command onto commandLog
    (engine as any).commandLog.push({ tick: 10, command: { type: "test" } as any });

    // 4. Third call after change should return commandLog again
    const state3 = engine.getState(true);
    expect(state3.commandLog).toBeDefined();
    expect(state3.commandLog?.length).toBe(2);

    // 5. Fourth call should omit it again
    const state4 = engine.getState(true);
    expect(state4.commandLog).toBeUndefined();
  });

  it("should always return commandLog when pruneForObservation = false", () => {
    const state1 = engine.getState(false);
    expect(state1.commandLog).toBeDefined();

    const state2 = engine.getState(false);
    expect(state2.commandLog).toBeDefined();
  });
});
