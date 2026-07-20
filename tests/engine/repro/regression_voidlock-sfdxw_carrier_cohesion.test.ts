import { describe, it, expect } from "vitest";
import { UnitState } from "@src/shared/types";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";

// voidlock-sfdxw: as soon as a unit picked up a carryRequired objective (or
// the map was fully discovered) the AI routed it to extraction immediately
// and alone — carriers died en route and dropped their objectives back open.
// Auto-extraction must wait until EVERY objective is completed or carried,
// so the whole squad heads out together.
describe("Regression voidlock-sfdxw: no solo extraction runs while objectives remain", () => {
  it("a carrier does not extract while other objectives are still open", () => {
    // Small, quickly-discovered map: two carry objectives. One unit picks
    // up the near one; the far one stays open, so nobody may extract yet.
    const engine = makeEngine({
      map: makeFloorMap(8, 8, {
        spawnPoints: [],
        extraction: { x: 0, y: 0 },
        squadSpawns: [{ x: 1, y: 1 }],
        objectives: [
          { id: "artifact-near", kind: "Recover", targetCell: { x: 2, y: 1 }, carryRequired: true },
          { id: "artifact-far", kind: "Recover", targetCell: { x: 7, y: 7 }, carryRequired: true },
        ],
      }),
      squadConfig: { soldiers: [{ archetypeId: "assault" }], inventory: {} },
    });

    const unit = () => engine.getState().units[0];

    // Let the AI run until it has picked up the near objective.
    for (let i = 0; i < 300 && unit().carriedObjectiveId === undefined; i++) {
      engine.update(100);
    }
    expect(unit().carriedObjectiveId).toBe("artifact-near");

    // Keep running: with "artifact-far" still pending, the carrier must NOT
    // extract. (It should go on to collect the far objective instead.)
    for (let i = 0; i < 100; i++) {
      engine.update(100);
      expect(unit().state).not.toBe(UnitState.Extracted);
    }
  });

  it("the squad extracts once every objective is completed or carried", () => {
    const engine = makeEngine({
      map: makeFloorMap(8, 8, {
        spawnPoints: [],
        extraction: { x: 0, y: 0 },
        squadSpawns: [{ x: 1, y: 1 }],
        objectives: [
          { id: "artifact-solo", kind: "Recover", targetCell: { x: 2, y: 1 }, carryRequired: true },
        ],
      }),
      squadConfig: { soldiers: [{ archetypeId: "assault" }], inventory: {} },
    });

    const unit = () => engine.getState().units[0];

    let extracted = false;
    for (let i = 0; i < 600 && !extracted; i++) {
      engine.update(100);
      extracted = unit().state === UnitState.Extracted;
    }
    expect(extracted).toBe(true);
    expect(engine.getState().status).toBe("Won");
  });
});
