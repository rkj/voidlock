import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { MissionType, UnitState } from "@src/shared/types";

function setup(missionType: MissionType) {
  return makeEngine({
    map: makeFloorMap(10, 10, {
      spawnPoints: [],
      squadSpawn: { x: 0, y: 0 },
      extraction: { x: 9, y: 9 },
      objectives: [
        { id: "artifact-1", kind: "Recover", targetCell: { x: 4, y: 4 } },
      ],
    }),
    squadConfig: { soldiers: [{ archetypeId: "assault" }], inventory: {} },
    missionType,
  });
}

describe("voidlock-jb45s [A52]: the last tick's events count", () => {
  it("credits an artifact extracted on the final tick", () => {
    const engine = setup(MissionType.Default);
    const unit = engine.getRawState().units[0];
    engine.updateUnit(unit.id, {
      pos: { x: 9.5, y: 9.5 },
      carriedObjectiveId: "artifact-1",
      state: UnitState.Channeling,
      channeling: { action: "Extract", remaining: 16, totalDuration: 5000 },
    });
    engine.update(16);

    const state = engine.getRawState();
    expect(state.status).toBe("Won");
    expect(state.objectives[0].scrapRewarded).toBe(true);
  });

  it("wins when the VIP is the last to extract", () => {
    const engine = setup(MissionType.EscortVIP);
    for (const objective of engine.getRawState().objectives) {
      if (objective.kind !== "Escort") {
        engine.updateObjective(objective.id, { state: "Completed" });
      }
    }
    for (const unit of engine.getRawState().units) {
      if (unit.archetypeId === "vip") {
        engine.updateUnit(unit.id, {
          pos: { x: 9.5, y: 9.5 },
          state: UnitState.Channeling,
          channeling: { action: "Extract", remaining: 16, totalDuration: 5000 },
        });
      } else {
        engine.updateUnit(unit.id, { state: UnitState.Extracted });
      }
    }
    engine.update(16);

    expect(engine.getRawState().status).toBe("Won");
  });
});
