import { describe, it, expect } from "vitest";
import { MapDefinition } from "@src/shared/types";
import { makeCorridorMap } from "@tests/helpers/MapFactory";
import { makeEngine } from "@tests/helpers/EngineFactory";

describe("Auto Extraction Logic", () => {
  it("should proceed to extraction immediately when objectives are complete, ignoring unexplored areas", () => {
    // Map: 20x1 Corridor
    // S/E . . . . . . . . . . . . . . . . . . . U
    // S/E at 0,0. U (Undiscovered) at 19,0.

    const map: MapDefinition = makeCorridorMap(20, {
      spawnPoints: [{ id: "sp1", pos: { x: 0.5, y: 0.5 }, radius: 0 }],
      objectives: [], // No objectives = All complete
      extraction: { x: 0, y: 0 },
    });

    const engine = makeEngine({
      map,
      seed: 1,
      squadConfig: { soldiers: [{ archetypeId: "assault" }], inventory: {} },
      missionType: undefined
    });

    // Initial tick to spawn
    engine.update(100);

    const unit = engine.getState().units[0];

    // Verify initial state
    expect(unit).toBeDefined();
    // expect(unit.pos.x).toBeCloseTo(0.5, 1);

    // Run a few ticks.
    // If logic is OLD: Unit will see it's not fully discovered (x=19 is far), pick exploration target.
    // If logic is NEW: Unit sees objectives complete, picks Extraction (which is here).

    for (let i = 0; i < 10; i++) {
      engine.update(100);
    }

    const updatedUnit = engine.getState().units[0];

    if (updatedUnit.explorationTarget) {
      console.log("Exploration Target:", updatedUnit.explorationTarget);
    } else {
      console.log("No Exploration Target (Correct for Auto-Extraction)");
    }

    // If logic is working, we expect NO exploration target, because we are extracting.
    expect(updatedUnit.explorationTarget).toBeUndefined();

    // Also, if we were exploring, we would be moving East.
    // If we are extracting (and already there), we should be near 0.
    expect(updatedUnit.pos.x).toBeLessThan(2);
  });
});
